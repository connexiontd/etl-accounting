/**
 * Page Processor Worker
 *
 * Trigger: Pub/Sub topic 'page-ready'
 *
 * Responsabilidades:
 * 1. Recibir notificación de página lista para procesar
 * 2. Descargar página desde GCS
 * 3. Procesar con Claude API (extraer transacciones)
 * 4. Guardar resultado parcial en GCS
 * 5. Incrementar contador de páginas procesadas
 * 6. Si es la última página, publicar evento 'all-pages-done'
 *
 * Paralelización: Este worker se ejecuta concurrentemente (hasta 10 instancias)
 * Timeout: 180s
 * Memory: 1GB
 */

const { PubSub } = require('@google-cloud/pubsub');
const { Storage } = require('@google-cloud/storage');
const jobStateManager = require('../services/jobStateManager');
const claudeService = require('../services/claudeService');
const logger = require('../utils/logger');

const pubsub = new PubSub();
const storage = new Storage();

const ALL_PAGES_DONE_TOPIC = 'all-pages-done';

/**
 * Descarga una página desde GCS
 */
async function downloadPageFromGCS(pageGcsUri) {
  const gcsPath = pageGcsUri.replace('gs://', '');
  const [bucketName, ...filePathParts] = gcsPath.split('/');
  const filePath = filePathParts.join('/');

  const bucket = storage.bucket(bucketName);
  const file = bucket.file(filePath);

  const [buffer] = await file.download();
  return buffer;
}

/**
 * Guarda el resultado parcial (transacciones de una página) en GCS
 */
async function savePartialResult(jobId, pageNumber, transactions) {
  const bucket = storage.bucket('etl-jobs-state');
  const fileName = `${jobId}/page-${pageNumber}-result.json`;
  const file = bucket.file(fileName);

  await file.save(JSON.stringify(transactions, null, 2), {
    contentType: 'application/json',
    metadata: {
      cacheControl: 'no-cache'
    }
  });

  logger.info(`Resultado parcial guardado: ${fileName} (${transactions.length} transacciones)`);
  return `gs://etl-jobs-state/${fileName}`;
}

/**
 * Verifica si ya se completaron todas las páginas
 */
async function checkIfAllPagesCompleted(jobId) {
  const state = await jobStateManager.getJobState(jobId);
  const processed = state.stages.process.processed || 0;
  const total = state.stages.split.totalPages || 1;

  logger.info(`Progreso: ${processed}/${total} páginas procesadas`);

  return processed >= total;
}

/**
 * Publica evento 'all-pages-done' cuando todas las páginas están listas
 */
async function publishAllPagesDone(jobId, totalPages) {
  const topic = pubsub.topic(ALL_PAGES_DONE_TOPIC);

  const message = {
    jobId,
    totalPages
  };

  const messageId = await topic.publishMessage({
    json: message
  });

  logger.info(`Publicado all-pages-done para job ${jobId} (messageId: ${messageId})`);
}

/**
 * Handler principal del worker
 */
async function processPage(message) {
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

  const {
    jobId,
    pageNumber,
    totalPages,
    pageGcsUri,
    tipo,
    org,
    persona,
    fileName,
    splitMethod
  } = data;

  logger.info(`[pageProcessor] Procesando página ${pageNumber}/${totalPages} del job ${jobId}`);
  logger.info(`Page URI: ${pageGcsUri}`);
  logger.info(`Tipo: ${tipo}, Org: ${org}, Persona: ${persona}`);

  try {
    // 1. Descargar página desde GCS
    logger.info('Descargando página desde GCS...');
    const pageBuffer = await downloadPageFromGCS(pageGcsUri);
    const pageSizeKB = (pageBuffer.length / 1024).toFixed(2);
    logger.info(`Página descargada: ${pageSizeKB} KB`);

    let transactions = [];

    // 2. Determinar tipo de contenido (PDF vs contenido extraído)
    if (pageGcsUri.endsWith('.json')) {
      // RUTA A: Contenido extraído (XLS/XLSX/CSV/imagen)
      logger.info(`Procesando contenido extraído (${splitMethod})...`);

      const pageData = JSON.parse(pageBuffer.toString('utf-8'));
      const { format, content, mediaType } = pageData;

      logger.info(`Formato: ${format}, Tipo: ${mediaType || 'text'}`);

      if (format === 'image') {
        // Procesar imagen con Claude Vision
        logger.info('Enviando imagen a Claude Vision...');
        const claudeResult = await claudeService.extractTransactionsFromImage(
          content,  // base64
          mediaType,
          tipo
        );
        transactions = claudeResult.transactions || [];
        logger.info(`Claude Vision extrajo ${transactions.length} transacciones de la imagen`);
      } else {
        // Procesar texto (CSV/Excel) con Claude API
        logger.info('Enviando contenido de texto a Claude...');
        const claudeResult = await claudeService.extractTransactionsFromText(
          content,  // texto CSV o sheet
          tipo,
          pageData.sheetName || fileName
        );
        transactions = claudeResult.transactions || [];
        logger.info(`Claude extrajo ${transactions.length} transacciones del contenido de texto`);
      }
    } else {
      // RUTA B: PDF (flujo existente)
      logger.info(`Enviando página PDF a Claude (${splitMethod})...`);
      const pdfBase64 = pageBuffer.toString('base64');

      const claudeResult = await claudeService.extractTransactionsFromPDF(
        pdfBase64,
        tipo,
        null // storeCode (no necesario para BANCO)
      );

      transactions = claudeResult.transactions || [];
      logger.info(`Claude extrajo ${transactions.length} transacciones de la página PDF ${pageNumber}`);
    }

    // 3. Guardar resultado parcial en GCS
    const resultUri = await savePartialResult(jobId, pageNumber, transactions);

    // 4. Incrementar contador de páginas procesadas
    await jobStateManager.incrementProcessedPages(jobId);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    logger.info(`[pageProcessor] Página ${pageNumber}/${totalPages} completada en ${elapsed}s`);

    // 5. Verificar si todas las páginas están completas
    const allCompleted = await checkIfAllPagesCompleted(jobId);

    if (allCompleted) {
      logger.info(`✅ Todas las ${totalPages} páginas completadas para job ${jobId}`);
      await publishAllPagesDone(jobId, totalPages);
    }

  } catch (error) {
    logger.error(`[pageProcessor] Error procesando página ${pageNumber} del job ${jobId}:`, error);

    // Registrar error pero NO marcar el job como failed todavía
    // (puede que otras páginas sí funcionen)
    await jobStateManager.addError(jobId, {
      message: `Error en página ${pageNumber}: ${error.message}`,
      stack: error.stack,
      stage: 'process',
      pageNumber
    });

    // Re-throw para que Pub/Sub haga retry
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
      logger.info(`[pageProcessor] Mensaje parseado desde cloudEvent.data.message.data`);
    }
    // Caso 2: Buffer directo
    else if (Buffer.isBuffer(cloudEvent.data)) {
      const base64String = cloudEvent.data.toString();
      const jsonString = Buffer.from(base64String, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[pageProcessor] Mensaje parseado desde Buffer`);
    }
    // Caso 3: String base64
    else if (typeof cloudEvent.data === 'string') {
      const jsonString = Buffer.from(cloudEvent.data, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[pageProcessor] Mensaje parseado desde string base64`);
    }
    // Caso 4: Objeto directo (testing)
    else if (cloudEvent.data && typeof cloudEvent.data === 'object') {
      data = cloudEvent.data;
      logger.info(`[pageProcessor] Mensaje parseado como objeto directo`);
    }
    else {
      throw new Error(`Unexpected cloudEvent format. cloudEvent.data type: ${typeof cloudEvent.data}`);
    }

    logger.info(`[pageProcessor] Data parseada:`, JSON.stringify(data, null, 2));

    const message = { json: data };
    await processPage(message);
  } catch (error) {
    logger.error('[pageProcessor] Error fatal:', error);
    throw error; // Pub/Sub hará retry
  }
};

// Para testing local
if (require.main === module) {
  const testMessage = {
    json: {
      jobId: 'job_test_456',
      pageNumber: 1,
      totalPages: 3,
      pageGcsUri: 'gs://etl-uploads-empresa/job_test_456/page-1.pdf',
      tipo: 'BANCO',
      org: 'empresa',
      persona: 'Test User',
      fileName: 'test.pdf',
      splitMethod: 'page-by-page'
    }
  };

  processPage(testMessage)
    .then(() => console.log('Test completed'))
    .catch(err => console.error('Test failed:', err));
}
