/**
 * Job State Manager
 *
 * Gestiona el estado de los jobs ETL usando archivos JSON en Google Cloud Storage.
 * Cada job tiene un archivo JSON en gs://etl-jobs-state/{jobId}.json con su estado completo.
 *
 * Estructura de estado:
 * {
 *   jobId: string,
 *   status: 'pending' | 'processing' | 'completed' | 'failed',
 *   fileName: string,
 *   fileSize: number,
 *   tipo: string,
 *   org: string,
 *   persona: string,
 *   createdAt: ISO timestamp,
 *   updatedAt: ISO timestamp,
 *   stages: {
 *     upload: { status, startTime, endTime, data },
 *     split: { status, startTime, endTime, totalPages, data },
 *     process: { status, startTime, endTime, processed, total, data },
 *     aggregate: { status, startTime, endTime, totalRows, data },
 *     insert: { status, startTime, endTime, insertedRows, data },
 *     classification: { status, startTime, endTime, classified, errors, byType },
 *     finalize: { status, startTime, endTime, data }
 *   },
 *   errors: [],
 *   result: {}
 * }
 */

const { Storage } = require('@google-cloud/storage');
const storage = new Storage();

const STATE_BUCKET = 'etl-jobs-state';

/**
 * Genera un jobId único basado en timestamp + random
 */
function generateJobId() {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 10);
  return `job_${timestamp}_${random}`;
}

/**
 * Crea un nuevo job con estado inicial
 */
async function createJob(metadata) {
  const jobId = generateJobId();

  const initialState = {
    jobId,
    status: 'pending',
    fileName: metadata.fileName || 'unknown',
    fileSize: metadata.fileSize || 0,
    tipo: metadata.tipo || '',
    org: metadata.org || '',
    persona: metadata.persona || '',
    lote: metadata.lote || '',
    banco: metadata.banco || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    stages: {
      upload: { status: 'pending' },
      split: { status: 'pending' },
      process: { status: 'pending' },
      aggregate: { status: 'pending' },
      insert: { status: 'pending' },
      classification: { status: 'pending' },
      finalize: { status: 'pending' }
    },
    errors: [],
    result: null
  };

  await saveState(jobId, initialState);

  return jobId;
}

/**
 * Obtiene el estado actual de un job
 */
async function getJobState(jobId) {
  try {
    const bucket = storage.bucket(STATE_BUCKET);
    const file = bucket.file(`${jobId}.json`);

    const [exists] = await file.exists();
    if (!exists) {
      throw new Error(`Job ${jobId} not found`);
    }

    const [contents] = await file.download();
    return JSON.parse(contents.toString());
  } catch (error) {
    if (error.code === 404) {
      throw new Error(`Job ${jobId} not found`);
    }
    throw error;
  }
}

/**
 * Guarda el estado completo de un job con retry para rate limits
 */
async function saveState(jobId, state, retries = 3) {
  const bucket = storage.bucket(STATE_BUCKET);
  const file = bucket.file(`${jobId}.json`);

  // Actualizar timestamp
  state.updatedAt = new Date().toISOString();

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await file.save(JSON.stringify(state, null, 2), {
        contentType: 'application/json',
        metadata: {
          cacheControl: 'no-cache'
        },
        resumable: false // Evita uploads resumables para archivos pequeños
      });
      return; // Éxito
    } catch (error) {
      const is429 = error.code === 429 || (error.message && error.message.includes('429'));

      if (is429 && attempt < retries) {
        // Backoff exponencial: 1s, 2s, 4s
        const delay = Math.pow(2, attempt - 1) * 1000;
        console.log(`[jobStateManager] Rate limit (429), retry ${attempt}/${retries} en ${delay}ms`);
        await new Promise(resolve => setTimeout(resolve, delay));
      } else {
        throw error;
      }
    }
  }
}

/**
 * Actualiza campos específicos del estado (merge parcial)
 */
async function updateJob(jobId, updates) {
  const currentState = await getJobState(jobId);
  const updatedState = { ...currentState, ...updates };
  await saveState(jobId, updatedState);
  return updatedState;
}

/**
 * Actualiza el estado de un stage específico
 * Si el stage no existe, lo crea automáticamente (para jobs antiguos)
 */
async function updateStage(jobId, stageName, status, data = {}) {
  const currentState = await getJobState(jobId);

  // Auto-crear stage si no existe (compatibilidad con jobs antiguos)
  if (!currentState.stages[stageName]) {
    console.log(`[jobStateManager] Auto-creando stage '${stageName}' para job ${jobId}`);
    currentState.stages[stageName] = { status: 'pending' };
  }

  const stageUpdate = {
    status,
    ...data
  };

  // Agregar timestamps según el status
  if (status === 'in_progress' && !currentState.stages[stageName].startTime) {
    stageUpdate.startTime = new Date().toISOString();
  }

  if (status === 'completed' || status === 'failed') {
    stageUpdate.endTime = new Date().toISOString();
  }

  currentState.stages[stageName] = {
    ...currentState.stages[stageName],
    ...stageUpdate
  };

  // Actualizar status global si el stage falló
  if (status === 'failed') {
    currentState.status = 'failed';
  } else if (status === 'in_progress' && currentState.status === 'pending') {
    currentState.status = 'processing';
  }

  await saveState(jobId, currentState);
  return currentState;
}

/**
 * Agrega un error al log de errores del job
 */
async function addError(jobId, error) {
  const currentState = await getJobState(jobId);

  const errorEntry = {
    timestamp: new Date().toISOString(),
    message: error.message || String(error),
    stack: error.stack || null,
    stage: error.stage || 'unknown'
  };

  currentState.errors.push(errorEntry);
  currentState.status = 'failed';

  await saveState(jobId, currentState);
  return currentState;
}

/**
 * Marca un job como completado con resultado final
 */
async function markCompleted(jobId, result = {}) {
  const currentState = await getJobState(jobId);

  currentState.status = 'completed';
  currentState.result = result;
  currentState.completedAt = new Date().toISOString();

  await saveState(jobId, currentState);
  return currentState;
}

/**
 * Marca un job como fallido
 */
async function markFailed(jobId, error) {
  await addError(jobId, error);
  const currentState = await getJobState(jobId);
  return currentState;
}

/**
 * Obtiene el progreso del procesamiento de páginas
 */
async function getProcessingProgress(jobId) {
  const state = await getJobState(jobId);

  if (!state.stages.process || !state.stages.split) {
    return { processed: 0, total: 0, percentage: 0 };
  }

  const processed = state.stages.process.processed || 0;
  const total = state.stages.split.totalPages || 1;
  const percentage = Math.round((processed / total) * 100);

  return { processed, total, percentage };
}

/**
 * Incrementa el contador de páginas procesadas
 */
async function incrementProcessedPages(jobId) {
  const currentState = await getJobState(jobId);

  const processed = (currentState.stages.process.processed || 0) + 1;
  const total = currentState.stages.split.totalPages || 1;

  currentState.stages.process.processed = processed;

  // Si terminamos todas las páginas, marcar stage como completed
  if (processed >= total) {
    currentState.stages.process.status = 'completed';
    currentState.stages.process.endTime = new Date().toISOString();
  }

  await saveState(jobId, currentState);
  return currentState;
}

/**
 * Lista todos los jobs (útil para debugging)
 */
async function listJobs(limit = 100) {
  const bucket = storage.bucket(STATE_BUCKET);
  const [files] = await bucket.getFiles({ maxResults: limit });

  const jobs = [];
  for (const file of files) {
    if (file.name.endsWith('.json')) {
      const [contents] = await file.download();
      const state = JSON.parse(contents.toString());
      jobs.push({
        jobId: state.jobId,
        status: state.status,
        fileName: state.fileName,
        createdAt: state.createdAt,
        updatedAt: state.updatedAt
      });
    }
  }

  // Ordenar por fecha de creación (más recientes primero)
  jobs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  return jobs;
}

/**
 * Elimina el estado de un job (cleanup)
 */
async function deleteJob(jobId) {
  const bucket = storage.bucket(STATE_BUCKET);
  const file = bucket.file(`${jobId}.json`);

  await file.delete();
}

/**
 * Detecta páginas que no tienen resultado (atascadas)
 * Retorna lista de números de página que necesitan re-procesamiento
 */
async function checkMissingPages(jobId) {
  const state = await getJobState(jobId);

  // Solo verificar si está en proceso y no ha completado
  if (state.status !== 'processing') {
    return { missingPages: [], totalPages: 0 };
  }

  const totalPages = state.stages.split?.totalPages || 0;
  if (totalPages === 0) {
    return { missingPages: [], totalPages: 0 };
  }

  // Listar archivos de resultado en GCS
  const uploadsBucket = storage.bucket('etl-uploads-empresa');
  const [files] = await uploadsBucket.getFiles({ prefix: `${jobId}/` });

  // Encontrar páginas que tienen resultado
  const completedPages = new Set();
  for (const file of files) {
    const match = file.name.match(/page-(\d+)-result\.json$/);
    if (match) {
      completedPages.add(parseInt(match[1]));
    }
  }

  // Identificar páginas faltantes
  const missingPages = [];
  for (let i = 1; i <= totalPages; i++) {
    if (!completedPages.has(i)) {
      missingPages.push(i);
    }
  }

  return { missingPages, totalPages, completedPages: completedPages.size };
}

/**
 * Verifica si un job está atascado (sin progreso por más de X minutos)
 */
async function isJobStuck(jobId, stuckThresholdMinutes = 2) {
  const state = await getJobState(jobId);

  if (state.status !== 'processing') {
    return false;
  }

  // Verificar tiempo desde última actualización
  const lastUpdate = new Date(state.updatedAt);
  const now = new Date();
  const minutesSinceUpdate = (now - lastUpdate) / (1000 * 60);

  return minutesSinceUpdate > stuckThresholdMinutes;
}

/**
 * Registra un intento de recuperación para evitar loops
 */
async function recordRecoveryAttempt(jobId, recoveredPages) {
  const state = await getJobState(jobId);

  if (!state.recoveryAttempts) {
    state.recoveryAttempts = [];
  }

  state.recoveryAttempts.push({
    timestamp: new Date().toISOString(),
    recoveredPages
  });

  // Limitar a últimos 5 intentos
  if (state.recoveryAttempts.length > 5) {
    state.recoveryAttempts = state.recoveryAttempts.slice(-5);
  }

  await saveState(jobId, state);
  return state;
}

/**
 * Verifica si se puede hacer recovery (evita loops)
 * Retorna true si no se ha hecho recovery recientemente
 */
async function canAttemptRecovery(jobId, cooldownMinutes = 1) {
  const state = await getJobState(jobId);

  if (!state.recoveryAttempts || state.recoveryAttempts.length === 0) {
    return true;
  }

  const lastAttempt = state.recoveryAttempts[state.recoveryAttempts.length - 1];
  const lastAttemptTime = new Date(lastAttempt.timestamp);
  const now = new Date();
  const minutesSinceLastAttempt = (now - lastAttemptTime) / (1000 * 60);

  return minutesSinceLastAttempt > cooldownMinutes;
}

module.exports = {
  generateJobId,
  createJob,
  getJobState,
  updateJob,
  updateStage,
  addError,
  markCompleted,
  markFailed,
  getProcessingProgress,
  incrementProcessedPages,
  listJobs,
  deleteJob,
  checkMissingPages,
  isJobStuck,
  recordRecoveryAttempt,
  canAttemptRecovery
};
