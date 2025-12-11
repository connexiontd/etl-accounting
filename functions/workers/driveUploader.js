/**
 * Drive Uploader Worker (OPCIONAL - BEST-EFFORT)
 *
 * Trigger: Pub/Sub topic 'job-completed'
 *
 * Responsabilidades:
 * 1. Subir archivo original a Google Drive
 * 2. Este worker es OPCIONAL y está FUERA del flujo crítico
 * 3. Si falla, el job sigue siendo considerado exitoso
 * 4. NO actualiza el job state como failed si Drive falla
 *
 * IMPORTANTE: Este worker corre DESPUÉS de que el job ya se marcó como completado.
 * Su fallo NO afecta el éxito del job principal.
 *
 * Timeout: 120s (puede tomar tiempo subir archivos grandes)
 * Memory: 512MB
 */

const { Storage } = require('@google-cloud/storage');
const googleDriveService = require('../services/googleDriveService');
const logger = require('../utils/logger');

const storage = new Storage();

/**
 * Descarga archivo original desde GCS
 */
async function downloadOriginalFile(fileName, org) {
  try {
    const bucket = storage.bucket('etl-uploads-empresa');
    const file = bucket.file(fileName);

    const [exists] = await file.exists();
    if (!exists) {
      throw new Error(`Archivo original no encontrado: ${fileName}`);
    }

    logger.info(`Descargando archivo original desde GCS: ${fileName}...`);
    const [buffer] = await file.download();

    logger.info(`Archivo descargado: ${(buffer.length / 1024 / 1024).toFixed(2)} MB`);
    return buffer;

  } catch (error) {
    logger.error(`Error descargando archivo original:`, error);
    throw error;
  }
}

/**
 * Sube archivo a Google Drive
 */
async function uploadToDrive(fileBuffer, fileName, tipo, org) {
  try {
    logger.info(`Subiendo archivo a Google Drive...`);
    logger.info(`Archivo: ${fileName}, Tipo: ${tipo}, Org: ${org}`);

    const result = await googleDriveService.uploadFromBuffer(
      fileBuffer,
      fileName,
      tipo,
      org
    );

    logger.success(`Archivo subido exitosamente a Drive: ${result.fileId}`);
    logger.info(`URL: ${result.webViewLink}`);

    return result;

  } catch (error) {
    logger.error(`Error subiendo a Drive:`, error);
    throw error;
  }
}

/**
 * Handler principal del worker
 */
async function uploadFileToDrive(message) {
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

  const { jobId, fileName, tipo, org, insertedRows } = data;

  logger.info(`[driveUploader] Intentando subir archivo a Drive para job ${jobId}`);
  logger.info(`Archivo: ${fileName}, Tipo: ${tipo}, Org: ${org}`);
  logger.info(`El job ya completó exitosamente con ${insertedRows} rows insertadas`);

  try {
    // 1. Descargar archivo original desde GCS
    const fileBuffer = await downloadOriginalFile(fileName, org);

    // 2. Subir a Google Drive
    const driveResult = await uploadToDrive(fileBuffer, fileName, tipo, org);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    logger.success(`[driveUploader] Archivo subido a Drive en ${elapsed}s`);
    logger.info(`Drive File ID: ${driveResult.fileId}`);

  } catch (error) {
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);

    logger.warning(`[driveUploader] Drive upload falló después de ${elapsed}s`);
    logger.warning(`Error: ${error.message}`);
    logger.warning(`IMPORTANTE: El job ${jobId} sigue siendo considerado exitoso.`);
    logger.warning(`Las ${insertedRows} transacciones YA fueron insertadas en BigQuery.`);

    // NO hacer throw - queremos que el mensaje sea acknowledged sin retry
    // El job principal ya se completó exitosamente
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
      logger.info(`[driveUploader] Mensaje parseado desde cloudEvent.data.message.data`);
    }
    // Caso 2: Buffer directo
    else if (Buffer.isBuffer(cloudEvent.data)) {
      const base64String = cloudEvent.data.toString();
      const jsonString = Buffer.from(base64String, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[driveUploader] Mensaje parseado desde Buffer`);
    }
    // Caso 3: String base64
    else if (typeof cloudEvent.data === 'string') {
      const jsonString = Buffer.from(cloudEvent.data, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[driveUploader] Mensaje parseado desde string base64`);
    }
    // Caso 4: Objeto directo (testing)
    else if (cloudEvent.data && typeof cloudEvent.data === 'object') {
      data = cloudEvent.data;
      logger.info(`[driveUploader] Mensaje parseado como objeto directo`);
    }
    else {
      throw new Error(`Unexpected cloudEvent format. cloudEvent.data type: ${typeof cloudEvent.data}`);
    }

    logger.info(`[driveUploader] Data parseada:`, JSON.stringify(data, null, 2));

    const message = { json: data };
    await uploadFileToDrive(message);
  } catch (error) {
    // Log el error pero NO hacer throw
    // Queremos que el mensaje sea acknowledged incluso si falla
    logger.error('[driveUploader] Error en Drive upload (no crítico):', error);
  }
};

// Para testing local
if (require.main === module) {
  const testMessage = {
    json: {
      jobId: 'job_test_drive',
      fileName: 'test.pdf',
      tipo: 'BANCO',
      org: 'empresa',
      insertedRows: 45
    }
  };

  uploadFileToDrive(testMessage)
    .then(() => console.log('Test completed'))
    .catch(err => console.error('Test failed:', err));
}
