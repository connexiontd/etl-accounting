/**
 * File Processor Worker
 *
 * Trigger: Pub/Sub topic 'file-uploaded'
 *
 * Responsabilidades:
 * 1. Recibir notificación de archivo subido
 * 2. Intentar dividir PDF por páginas
 * 3. Si falla división, usar fallback (PDF completo)
 * 4. Publicar eventos 'page-ready' para cada página
 * 5. Actualizar job state
 *
 * Timeout: 60s
 * Memory: 512MB
 */

const { PubSub } = require('@google-cloud/pubsub');
const { Storage } = require('@google-cloud/storage');
const jobStateManager = require('../services/jobStateManager');
const logger = require('../utils/logger');
const pdfLib = require('pdf-lib');
const fileContentExtractor = require('../services/fileContentExtractor');

const pubsub = new PubSub();
const storage = new Storage();

const PAGE_READY_TOPIC = 'page-ready';

/**
 * Intenta dividir un PDF en páginas individuales
 * Retorna array de buffers (uno por página) o null si falla
 */
async function splitPdfIntoPages(pdfBuffer) {
  try {
    const pdfDoc = await pdfLib.PDFDocument.load(pdfBuffer);
    const totalPages = pdfDoc.getPageCount();

    logger.info(`PDF tiene ${totalPages} páginas`);

    // Si solo tiene 1 página, no hace falta dividir
    if (totalPages === 1) {
      return { pages: [pdfBuffer], totalPages: 1, splitMethod: 'single-page' };
    }

    // Dividir en páginas individuales
    const pages = [];
    for (let i = 0; i < totalPages; i++) {
      const singlePageDoc = await pdfLib.PDFDocument.create();
      const [copiedPage] = await singlePageDoc.copyPages(pdfDoc, [i]);
      singlePageDoc.addPage(copiedPage);

      const pdfBytes = await singlePageDoc.save();
      pages.push(Buffer.from(pdfBytes));
    }

    logger.info(`PDF dividido exitosamente en ${pages.length} páginas`);
    return { pages, totalPages, splitMethod: 'page-by-page' };

  } catch (error) {
    logger.warning(`Error al dividir PDF: ${error.message}`);
    return null;
  }
}

/**
 * Sube una página individual a GCS
 */
async function uploadPageToGCS(jobId, pageNumber, pageBuffer) {
  const bucket = storage.bucket('etl-uploads-empresa');
  const fileName = `${jobId}/page-${pageNumber}.pdf`;
  const file = bucket.file(fileName);

  await file.save(pageBuffer, {
    contentType: 'application/pdf',
    metadata: {
      cacheControl: 'no-cache'
    }
  });

  return `gs://etl-uploads-empresa/${fileName}`;
}

/**
 * Sube contenido extraído (texto o imagen) a GCS como JSON
 * Para XLS/XLSX/CSV/imágenes
 */
async function uploadExtractedContentToGCS(jobId, pageNumber, pageData) {
  const bucket = storage.bucket('etl-uploads-empresa');
  const fileName = `${jobId}/page-${pageNumber}.json`;
  const file = bucket.file(fileName);

  // Guardar como JSON para que pageProcessor lo pueda leer
  await file.save(JSON.stringify(pageData, null, 2), {
    contentType: 'application/json',
    metadata: {
      cacheControl: 'no-cache'
    }
  });

  return `gs://etl-uploads-empresa/${fileName}`;
}

/**
 * Publica evento page-ready para una página
 */
async function publishPageReady(jobId, pageNumber, totalPages, pageGcsUri, metadata, splitMethod) {
  const topic = pubsub.topic(PAGE_READY_TOPIC);

  const message = {
    jobId,
    pageNumber,
    totalPages,
    pageGcsUri,
    tipo: metadata.tipo,
    org: metadata.org,
    persona: metadata.persona,
    fileName: metadata.fileName,
    splitMethod
  };

  const messageId = await topic.publishMessage({
    json: message
  });

  logger.info(`Publicado page-ready para página ${pageNumber}/${totalPages} (messageId: ${messageId})`);
}

/**
 * Handler principal del worker
 */
async function processFile(message) {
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

  const { jobId, fileGcsUri, metadata } = data;

  logger.info(`[fileProcessor] Procesando job ${jobId}`);
  logger.info(`File URI: ${fileGcsUri}`);
  logger.info(`Tipo de archivo: ${metadata.fileName}`);

  try {
    // Actualizar estado
    await jobStateManager.updateStage(jobId, 'split', 'in_progress', {
      fileGcsUri
    });

    // Descargar archivo de GCS
    const bucket = storage.bucket('etl-uploads-empresa');
    const fileName = fileGcsUri.replace('gs://etl-uploads-empresa/', '');
    const file = bucket.file(fileName);

    logger.info(`Descargando archivo desde GCS...`);
    const [fileBuffer] = await file.download();
    logger.info(`Archivo descargado: ${(fileBuffer.length / 1024).toFixed(2)} KB`);

    // Detectar tipo de archivo
    const fileType = fileContentExtractor.detectFileType(metadata.fileName, fileBuffer);
    logger.info(`Tipo detectado: ${fileType}`);

    // RUTA 1: PDF - usar flujo existente
    if (fileType === 'pdf') {
      // Intentar dividir PDF
      const splitResult = await splitPdfIntoPages(fileBuffer);

      if (splitResult && splitResult.pages) {
        // CASO 1A: División PDF exitosa
        const { pages, totalPages, splitMethod } = splitResult;

        logger.info(`División exitosa: ${totalPages} páginas`);

        await jobStateManager.updateStage(jobId, 'split', 'completed', {
          totalPages,
          splitMethod
        });

        await jobStateManager.updateStage(jobId, 'process', 'in_progress', {
          processed: 0,
          total: totalPages
        });

        // Subir cada página a GCS y publicar evento
        for (let i = 0; i < pages.length; i++) {
          const pageNumber = i + 1;
          const pageGcsUri = await uploadPageToGCS(jobId, pageNumber, pages[i]);

          logger.info(`Página ${pageNumber}/${totalPages} subida a ${pageGcsUri}`);

          await publishPageReady(jobId, pageNumber, totalPages, pageGcsUri, metadata, splitMethod);
        }

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
        logger.info(`[fileProcessor] Job ${jobId} completado en ${elapsed}s (${totalPages} páginas PDF)`);

      } else {
        // CASO 1B: Fallback PDF - procesar documento completo
        logger.warning(`No se pudo dividir PDF. Usando fallback: procesar documento completo`);

        await jobStateManager.updateStage(jobId, 'split', 'completed', {
          totalPages: 1,
          splitMethod: 'fallback-full-document'
        });

        await jobStateManager.updateStage(jobId, 'process', 'in_progress', {
          processed: 0,
          total: 1
        });

        await publishPageReady(jobId, 1, 1, fileGcsUri, metadata, 'fallback-full-document');

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
        logger.info(`[fileProcessor] Job ${jobId} completado en ${elapsed}s (PDF fallback mode)`);
      }
    }
    // RUTA 2: XLS/XLSX/CSV/Imágenes - usar fileContentExtractor
    else if (['xls', 'xlsx', 'csv', 'jpeg', 'png', 'gif', 'webp'].includes(fileType)) {
      logger.info(`Extrayendo contenido de archivo tipo: ${fileType}`);

      // Extraer contenido (retorna array de "páginas")
      const extractedPages = await fileContentExtractor.extractFileContent(fileBuffer, metadata.fileName);
      const totalPages = extractedPages.length;

      logger.info(`Contenido extraído: ${totalPages} ${fileType === 'xlsx' || fileType === 'xls' ? 'hojas' : 'páginas'}`);

      await jobStateManager.updateStage(jobId, 'split', 'completed', {
        totalPages,
        splitMethod: `content-extraction-${fileType}`,
        fileType
      });

      await jobStateManager.updateStage(jobId, 'process', 'in_progress', {
        processed: 0,
        total: totalPages
      });

      // Subir cada "página" extraída a GCS y publicar evento
      for (let i = 0; i < extractedPages.length; i++) {
        const pageNumber = i + 1;
        const pageData = extractedPages[i];

        // Subir como JSON (incluye content, format, metadata)
        const pageGcsUri = await uploadExtractedContentToGCS(jobId, pageNumber, pageData);

        logger.info(`${fileType.toUpperCase()} página ${pageNumber}/${totalPages} subida a ${pageGcsUri}`);

        await publishPageReady(jobId, pageNumber, totalPages, pageGcsUri, metadata, `content-extraction-${fileType}`);
      }

      const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
      logger.info(`[fileProcessor] Job ${jobId} completado en ${elapsed}s (${totalPages} ${fileType} páginas)`);
    }
    // RUTA 3: Tipo no soportado
    else {
      throw new Error(`Tipo de archivo no soportado: ${fileType} (${metadata.fileName})`);
    }

  } catch (error) {
    logger.error(`[fileProcessor] Error procesando job ${jobId}:`, error);

    await jobStateManager.addError(jobId, {
      message: error.message,
      stack: error.stack,
      stage: 'split'
    });

    throw error;
  }
}

/**
 * Cloud Functions entrypoint para Pub/Sub
 */
exports.handler = async (cloudEvent) => {
  try {
    // Para Gen2 con Pub/Sub via Eventarc, el formato es:
    // cloudEvent.data.message.data = base64-encoded JSON string

    let data;

    // Caso 1: Gen2 Eventarc con estructura completa
    if (cloudEvent.data && cloudEvent.data.message && cloudEvent.data.message.data) {
      const base64Data = cloudEvent.data.message.data;
      const jsonString = Buffer.from(base64Data, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[fileProcessor] Mensaje parseado desde cloudEvent.data.message.data`);
    }
    // Caso 2: Buffer directo
    else if (Buffer.isBuffer(cloudEvent.data)) {
      const base64String = cloudEvent.data.toString();
      const jsonString = Buffer.from(base64String, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[fileProcessor] Mensaje parseado desde Buffer`);
    }
    // Caso 3: String base64
    else if (typeof cloudEvent.data === 'string') {
      const jsonString = Buffer.from(cloudEvent.data, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[fileProcessor] Mensaje parseado desde string base64`);
    }
    // Caso 4: Objeto directo (testing)
    else if (cloudEvent.data && typeof cloudEvent.data === 'object') {
      data = cloudEvent.data;
      logger.info(`[fileProcessor] Mensaje parseado como objeto directo`);
    }
    else {
      throw new Error(`Unexpected cloudEvent format. cloudEvent.data type: ${typeof cloudEvent.data}`);
    }

    logger.info(`[fileProcessor] Data parseada:`, JSON.stringify(data, null, 2));

    const message = { json: data };
    await processFile(message);
  } catch (error) {
    logger.error('[fileProcessor] Error fatal:', error);
    throw error; // Pub/Sub hará retry
  }
};

// Para testing local
if (require.main === module) {
  const testMessage = {
    json: {
      jobId: 'job_test_123',
      fileGcsUri: 'gs://etl-uploads-empresa/test.pdf',
      metadata: {
        fileName: 'test.pdf',
        tipo: 'BANCO',
        org: 'empresa',
        persona: 'Test User'
      }
    }
  };

  processFile(testMessage)
    .then(() => console.log('Test completed'))
    .catch(err => console.error('Test failed:', err));
}
