/**
 * Finalizer Worker
 *
 * Trigger: Pub/Sub topic 'data-classified'
 * (Antes era 'data-inserted', ahora recibe de classificationWorker)
 *
 * Responsabilidades:
 * 1. Marcar job como completado
 * 2. Cleanup opcional de archivos temporales
 * 3. OPCIONAL: Publicar evento 'job-completed' para Drive upload (best-effort)
 * 4. Actualizar job state con resultado final
 *
 * IMPORTANTE: Este worker NO sube a Google Drive directamente.
 * Solo publica un evento opcional que el driveUploader puede consumir.
 *
 * Pipeline actualizado:
 * firestoreInserter -> data-inserted -> classificationWorker -> data-classified -> finalizer
 *
 * Timeout: 30s
 * Memory: 256MB
 */

const { PubSub } = require('@google-cloud/pubsub');
const { Storage } = require('@google-cloud/storage');
const jobStateManager = require('../services/jobStateManager');
const logger = require('../utils/logger');
const config = require('../config');

const pubsub = new PubSub();
const storage = new Storage();

const JOB_COMPLETED_TOPIC = 'job-completed';

/**
 * Limpia archivos temporales (páginas divididas)
 */
async function cleanupTemporaryFiles(jobId) {
  try {
    const bucket = storage.bucket('etl-uploads-empresa');
    const [files] = await bucket.getFiles({
      prefix: `${jobId}/page-`
    });

    if (files.length === 0) {
      logger.info('No hay archivos temporales para limpiar');
      return 0;
    }

    logger.info(`Limpiando ${files.length} archivos temporales...`);

    for (const file of files) {
      await file.delete();
    }

    logger.success(`${files.length} archivos temporales eliminados`);
    return files.length;

  } catch (error) {
    logger.warning(`Error limpiando archivos temporales: ${error.message}`);
    // No es crítico, continuar
    return 0;
  }
}

/**
 * Publica evento opcional para Drive upload (best-effort)
 */
async function publishJobCompletedForDrive(jobId, jobState) {
  // Solo publicar si Drive está habilitado en config
  if (!config.ENABLE_DRIVE_UPLOAD) {
    logger.info('Drive upload deshabilitado en config, saltando evento job-completed');
    return;
  }

  try {
    const topic = pubsub.topic(JOB_COMPLETED_TOPIC);

    const message = {
      jobId,
      fileName: jobState.fileName,
      tipo: jobState.tipo,
      org: jobState.org,
      insertedRows: jobState.stages.insert?.insertedRows || 0
    };

    const messageId = await topic.publishMessage({
      json: message
    });

    logger.info(`Publicado job-completed para Drive (messageId: ${messageId})`);

  } catch (error) {
    logger.warning(`Error publicando evento job-completed: ${error.message}`);
    // No es crítico, el job ya se completó exitosamente
  }
}

/**
 * Calcula duración total del job
 */
function calculateJobDuration(jobState) {
  const start = new Date(jobState.createdAt);
  const end = new Date();
  const durationMs = end - start;
  const durationSeconds = Math.floor(durationMs / 1000);

  return `${durationSeconds}s`;
}

/**
 * Handler principal del worker
 */
async function finalizeJob(message) {
  const startTime = Date.now();

  // Parsear mensaje de Pub/Sub
  let data;
  if (message.json) {
    // Para testing local
    data = message.json;
  } else if (message.data) {
    // Para Pub/Sub real (base64-encoded)
    data = JSON.parse(Buffer.from(message.data, 'base64').toString());
  } else {
    throw new Error('Invalid message format: neither json nor data property found');
  }

  const { jobId, insertedCount, tableName } = data;

  logger.info(`[finalizer] Finalizando job ${jobId}`);
  logger.info(`Insertadas: ${insertedCount} transacciones en tabla '${tableName}'`);

  try {
    // Actualizar estado
    await jobStateManager.updateStage(jobId, 'finalize', 'in_progress');

    // Obtener estado completo del job
    const jobState = await jobStateManager.getJobState(jobId);

    // 1. Cleanup de archivos temporales (opcional, no crítico)
    const cleanedFiles = await cleanupTemporaryFiles(jobId);

    // 2. Calcular duración total
    const duration = calculateJobDuration(jobState);

    // 3. Preparar resultado final
    const finalResult = {
      totalInsertados: insertedCount,
      tableName,
      duration,
      cleanedFiles,
      stages: {
        split: jobState.stages.split.totalPages || 0,
        process: jobState.stages.process.processed || 0,
        aggregate: jobState.stages.aggregate.totalRows || 0,
        insert: insertedCount
      }
    };

    // 4. Marcar job como completado
    await jobStateManager.markCompleted(jobId, finalResult);

    logger.success(`Job ${jobId} marcado como completado`);
    logger.info(`Resultado final:`, finalResult);

    // 5. Actualizar stage finalize como completed
    await jobStateManager.updateStage(jobId, 'finalize', 'completed', {
      cleanedFiles,
      duration
    });

    // 6. OPCIONAL: Publicar evento para Drive upload (best-effort)
    await publishJobCompletedForDrive(jobId, jobState);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    logger.info(`[finalizer] Job ${jobId} finalizado en ${elapsed}s`);

  } catch (error) {
    logger.error(`[finalizer] Error finalizando job ${jobId}:`, error);

    await jobStateManager.addError(jobId, {
      message: error.message,
      stack: error.stack,
      stage: 'finalize'
    });

    throw error;
  }
}

/**
 * Cloud Functions entrypoint para Pub/Sub
 */
exports.handler = async (cloudEvent) => {
  try {
    let data;

    // Caso 1: Gen2 Eventarc con estructura completa
    if (cloudEvent.data && cloudEvent.data.message && cloudEvent.data.message.data) {
      const base64Data = cloudEvent.data.message.data;
      const jsonString = Buffer.from(base64Data, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[finalizer] Mensaje parseado desde cloudEvent.data.message.data`);
    }
    // Caso 2: Buffer directo
    else if (Buffer.isBuffer(cloudEvent.data)) {
      const base64String = cloudEvent.data.toString();
      const jsonString = Buffer.from(base64String, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[finalizer] Mensaje parseado desde Buffer`);
    }
    // Caso 3: String base64
    else if (typeof cloudEvent.data === 'string') {
      const jsonString = Buffer.from(cloudEvent.data, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[finalizer] Mensaje parseado desde string base64`);
    }
    // Caso 4: Objeto directo (testing)
    else if (cloudEvent.data && typeof cloudEvent.data === 'object') {
      data = cloudEvent.data;
      logger.info(`[finalizer] Mensaje parseado como objeto directo`);
    }
    else {
      throw new Error(`Unexpected cloudEvent format. cloudEvent.data type: ${typeof cloudEvent.data}`);
    }

    logger.info(`[finalizer] Data parseada:`, JSON.stringify(data, null, 2));

    const message = { json: data };
    await finalizeJob(message);
  } catch (error) {
    logger.error('[finalizer] Error fatal:', error);
    throw error; // Pub/Sub hará retry
  }
};

// Para testing local
if (require.main === module) {
  const testMessage = {
    json: {
      jobId: 'job_test_final',
      insertedCount: 45,
      tableName: 'banco'
    }
  };

  finalizeJob(testMessage)
    .then(() => console.log('Test completed'))
    .catch(err => console.error('Test failed:', err));
}
