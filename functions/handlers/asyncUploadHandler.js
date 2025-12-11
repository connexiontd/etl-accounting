/**
 * Async Upload Handler
 *
 * Handler HTTP que responde inmediatamente con jobId y dispara procesamiento asíncrono.
 *
 * Flow:
 * 1. Validar payload
 * 2. Subir archivo a GCS
 * 3. Crear job con jobStateManager
 * 4. Publicar evento 'file-uploaded' a Pub/Sub
 * 5. Responder inmediatamente con jobId (<1s)
 */

const { PubSub } = require('@google-cloud/pubsub');
const { Storage } = require('@google-cloud/storage');
const jobStateManager = require('../services/jobStateManager');
const logger = require('../utils/logger');
const helpers = require('../utils/helpers');

const pubsub = new PubSub();
const storage = new Storage();

const FILE_UPLOADED_TOPIC = 'file-uploaded';
const PAGE_READY_TOPIC = 'page-ready';

/**
 * Valida el payload de entrada
 */
function validatePayload(body) {
  const errors = [];

  // Validar que exista fileData o fileUrl
  if (!body.fileData && !body.fileUrl) {
    errors.push('Se requiere fileData o fileUrl');
  }

  // Validar fileName
  if (!body.fileName) {
    errors.push('Se requiere fileName');
  }

  // Validar tipo
  if (!body.tipo) {
    errors.push('Se requiere tipo (BANCO, VENTA, POS, GASTO)');
  }

  const validTypes = ['BANCO', 'VENTA', 'POS', 'GASTO'];
  if (body.tipo && !validTypes.includes(body.tipo)) {
    errors.push(`tipo debe ser uno de: ${validTypes.join(', ')}`);
  }

  return errors;
}

/**
 * Sube archivo a GCS
 */
async function uploadFileToGCS(fileData, fileName, jobId) {
  try {
    const bucket = storage.bucket('etl-uploads-empresa');
    const gcsFileName = `${jobId}/${fileName}`;
    const file = bucket.file(gcsFileName);

    // Convertir base64 a buffer si es necesario
    const fileBuffer = Buffer.isBuffer(fileData)
      ? fileData
      : Buffer.from(fileData, 'base64');

    logger.info(`Subiendo archivo a GCS: ${gcsFileName} (${(fileBuffer.length / 1024).toFixed(2)} KB)`);

    await file.save(fileBuffer, {
      contentType: 'application/pdf',
      metadata: {
        cacheControl: 'no-cache',
        jobId
      }
    });

    const gcsUri = `gs://etl-uploads-empresa/${gcsFileName}`;
    logger.success(`Archivo subido a GCS: ${gcsUri}`);

    return { gcsUri, fileSize: fileBuffer.length };

  } catch (error) {
    logger.error('Error subiendo archivo a GCS:', error);
    throw new Error(`Error subiendo archivo: ${error.message}`);
  }
}

/**
 * Publica evento 'file-uploaded' a Pub/Sub
 */
async function publishFileUploaded(jobId, gcsUri, metadata) {
  try {
    const topic = pubsub.topic(FILE_UPLOADED_TOPIC);

    const message = {
      jobId,
      fileGcsUri: gcsUri,
      metadata: {
        fileName: metadata.fileName,
        fileSize: metadata.fileSize,
        tipo: metadata.tipo,
        org: metadata.org || 'empresa',
        persona: metadata.persona || 'Sistema',
        lote: metadata.lote || `BATCH_${new Date().toISOString().split('T')[0]}`,
        banco: metadata.banco || null // Banco para archivos tipo BANCO
      }
    };

    const messageId = await topic.publishMessage({
      json: message
    });

    logger.info(`Publicado file-uploaded para job ${jobId} (messageId: ${messageId})`);

  } catch (error) {
    logger.error('Error publicando evento file-uploaded:', error);
    throw new Error(`Error publicando evento: ${error.message}`);
  }
}

/**
 * Handler principal para upload asíncrono
 */
async function handleAsyncUpload(req, res) {
  const startTime = Date.now();

  logger.info('[asyncUploadHandler] Nueva request de upload async');

  try {
    // 1. Validar payload
    const validationErrors = validatePayload(req.body);
    if (validationErrors.length > 0) {
      logger.warning('Validación fallida:', validationErrors);
      return res.status(400).json({
        success: false,
        error: 'Entrada inválida',
        details: validationErrors
      });
    }

    const { fileData, fileUrl, fileName, tipo, org, persona, lote, mimeType, banco } = req.body;

    // Log si viene banco
    if (banco) {
      logger.info(`[asyncUploadHandler] Banco especificado: ${banco}`);
    }

    // 2. Crear job inmediatamente
    const jobId = await jobStateManager.createJob({
      fileName,
      fileSize: fileData ? Buffer.from(fileData, 'base64').length : 0,
      tipo,
      org: org || 'empresa',
      persona: persona || 'Sistema',
      lote: lote || `BATCH_${new Date().toISOString().split('T')[0]}`,
      banco: banco || null // Nuevo campo para banco
    });

    logger.info(`Job creado: ${jobId}`);

    // 3. Subir archivo a GCS
    let gcsUri;
    let fileSize;

    if (fileData) {
      const uploadResult = await uploadFileToGCS(fileData, fileName, jobId);
      gcsUri = uploadResult.gcsUri;
      fileSize = uploadResult.fileSize;
    } else if (fileUrl) {
      // TODO: Descargar desde fileUrl y subir a GCS
      throw new Error('fileUrl no implementado aún - use fileData');
    }

    // 4. Actualizar job con GCS URI
    await jobStateManager.updateStage(jobId, 'upload', 'completed', {
      gcsUri,
      fileSize
    });

    // 5. Publicar evento para iniciar procesamiento
    await publishFileUploaded(jobId, gcsUri, {
      fileName,
      fileSize,
      tipo,
      org,
      persona,
      lote,
      banco // Incluir banco en metadatos
    });

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);

    // 6. Responder inmediatamente con jobId
    logger.success(`[asyncUploadHandler] Job ${jobId} iniciado en ${elapsed}s`);

    return res.status(202).json({
      success: true,
      jobId,
      message: 'Archivo recibido y procesamiento iniciado',
      statusUrl: `/status/${jobId}`,
      estimatedTime: '2-5 minutos'
    });

  } catch (error) {
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);

    logger.error(`[asyncUploadHandler] Error después de ${elapsed}s:`, error);

    return res.status(500).json({
      success: false,
      error: error.message,
      duration: `${elapsed}s`
    });
  }
}

/**
 * Re-publica mensaje page-ready para recuperar página atascada
 */
async function republishPageReady(jobId, pageNumber, jobState) {
  const topic = pubsub.topic(PAGE_READY_TOPIC);
  const totalPages = jobState.stages.split?.totalPages || 1;
  const splitMethod = jobState.stages.split?.splitMethod || 'recovery';

  // Determinar URI de la página
  const pageGcsUri = `gs://etl-uploads-empresa/${jobId}/page-${pageNumber}.pdf`;

  const message = {
    jobId,
    pageNumber,
    totalPages,
    pageGcsUri,
    tipo: jobState.tipo,
    org: jobState.org || 'empresa',
    persona: jobState.persona || 'Sistema',
    fileName: jobState.fileName,
    splitMethod,
    isRecovery: true // Marcar como recovery para logs
  };

  const messageId = await topic.publishMessage({
    json: message
  });

  logger.info(`[RECOVERY] Re-publicado page-ready para página ${pageNumber}/${totalPages} (messageId: ${messageId})`);
  return messageId;
}

/**
 * Intenta recuperar páginas atascadas de un job
 */
async function attemptRecovery(jobId, jobState) {
  // Verificar si podemos hacer recovery (cooldown)
  const canRecover = await jobStateManager.canAttemptRecovery(jobId, 1);
  if (!canRecover) {
    logger.info(`[RECOVERY] Job ${jobId}: cooldown activo, saltando recovery`);
    return { recovered: false, reason: 'cooldown' };
  }

  // Verificar si está atascado
  const isStuck = await jobStateManager.isJobStuck(jobId, 2);
  if (!isStuck) {
    return { recovered: false, reason: 'not_stuck' };
  }

  // Verificar páginas faltantes
  const { missingPages, totalPages, completedPages } = await jobStateManager.checkMissingPages(jobId);

  if (missingPages.length === 0) {
    logger.info(`[RECOVERY] Job ${jobId}: No hay páginas faltantes`);
    return { recovered: false, reason: 'no_missing_pages' };
  }

  logger.warning(`[RECOVERY] Job ${jobId} ATASCADO: ${missingPages.length} páginas faltantes de ${totalPages}`);
  logger.warning(`[RECOVERY] Páginas faltantes: ${missingPages.join(', ')}`);

  // Re-publicar mensajes para páginas faltantes
  const recoveredPages = [];
  for (const pageNum of missingPages) {
    try {
      await republishPageReady(jobId, pageNum, jobState);
      recoveredPages.push(pageNum);
    } catch (error) {
      logger.error(`[RECOVERY] Error re-publicando página ${pageNum}:`, error.message);
    }
  }

  // Registrar intento de recovery
  await jobStateManager.recordRecoveryAttempt(jobId, recoveredPages);

  logger.success(`[RECOVERY] Job ${jobId}: ${recoveredPages.length} páginas recuperadas`);

  return {
    recovered: true,
    recoveredPages,
    missingPages,
    totalPages,
    completedPages
  };
}

/**
 * Handler para obtener estado de un job
 */
async function handleGetJobStatus(req, res) {
  const { jobId } = req.params;

  logger.info(`[getJobStatus] Consultando estado del job ${jobId}`);

  try {
    const jobState = await jobStateManager.getJobState(jobId);

    // Calcular progreso general
    const progress = calculateOverallProgress(jobState);

    // AUTO-RECOVERY: Si el job está en processing, verificar si está atascado
    let recoveryInfo = null;
    if (jobState.status === 'processing') {
      try {
        recoveryInfo = await attemptRecovery(jobId, jobState);
        if (recoveryInfo.recovered) {
          logger.info(`[getJobStatus] Auto-recovery ejecutado para job ${jobId}`);
        }
      } catch (recoveryError) {
        logger.error(`[getJobStatus] Error en auto-recovery:`, recoveryError.message);
      }
    }

    return res.status(200).json({
      success: true,
      jobId: jobState.jobId,
      status: jobState.status,
      fileName: jobState.fileName,
      tipo: jobState.tipo,
      progress,
      stages: jobState.stages,
      errors: jobState.errors,
      result: jobState.result,
      createdAt: jobState.createdAt,
      updatedAt: jobState.updatedAt,
      completedAt: jobState.completedAt,
      recovery: recoveryInfo // Incluir info de recovery si ocurrió
    });

  } catch (error) {
    logger.error(`[getJobStatus] Error obteniendo estado:`, error);

    if (error.message.includes('not found')) {
      return res.status(404).json({
        success: false,
        error: `Job ${jobId} no encontrado`
      });
    }

    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Calcula progreso general del job (0-100%)
 */
function calculateOverallProgress(jobState) {
  const stageWeights = {
    upload: 5,
    split: 10,
    process: 60,  // El más pesado
    aggregate: 10,
    insert: 10,
    finalize: 5
  };

  let totalProgress = 0;

  for (const [stageName, weight] of Object.entries(stageWeights)) {
    const stage = jobState.stages[stageName];

    if (stage.status === 'completed') {
      totalProgress += weight;
    } else if (stage.status === 'in_progress') {
      // Para process, calcular progreso parcial basado en páginas
      if (stageName === 'process' && stage.processed && stage.total) {
        const stageProgress = (stage.processed / stage.total) * weight;
        totalProgress += stageProgress;
      } else {
        // Para otros stages in_progress, asumir 50% completado
        totalProgress += weight * 0.5;
      }
    }
  }

  return Math.round(totalProgress);
}

module.exports = {
  handleAsyncUpload,
  handleGetJobStatus
};
