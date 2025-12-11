/**
 * Firestore Inserter Worker
 *
 * Trigger: Pub/Sub topic 'data-ready-for-insert'
 *
 * Responsabilidades:
 * 1. Descargar datos agregados desde GCS
 * 2. Insertar en Firestore en batches de 500 rows
 * 3. Manejar errores de inserción
 * 4. Actualizar job state con resultado
 * 5. Publicar evento 'data-inserted'
 *
 * Timeout: 120s
 * Memory: 512MB
 *
 * Operaciones instantáneas con Firestore
 */

const { PubSub } = require('@google-cloud/pubsub');
const { Storage } = require('@google-cloud/storage');
const jobStateManager = require('../services/jobStateManager');
const firestoreService = require('../services/firestoreService');
const logger = require('../utils/logger');

const pubsub = new PubSub();
const storage = new Storage();

const DATA_INSERTED_TOPIC = 'data-inserted';
const BATCH_SIZE = 500;

/**
 * Descarga los datos agregados desde GCS
 */
async function downloadAggregatedData(aggregatedDataUri) {
  const gcsPath = aggregatedDataUri.replace('gs://', '');
  const [bucketName, ...filePathParts] = gcsPath.split('/');
  const filePath = filePathParts.join('/');

  const bucket = storage.bucket(bucketName);
  const file = bucket.file(filePath);

  logger.info(`Descargando datos agregados desde ${aggregatedDataUri}...`);
  const [buffer] = await file.download();
  const data = JSON.parse(buffer.toString());

  logger.info(`Datos cargados: ${data.transactions.length} transacciones`);
  return data;
}

/**
 * Determina la tabla destino basado en el tipo de documento
 */
function getTargetTable(tipo) {
  const tableMap = {
    'BANCO': 'banco',
    'VENTA': 'venta',
    'POS': 'pos',
    'GASTO': 'transacciones' // gastos van a transacciones
  };

  return tableMap[tipo] || 'transacciones';
}

/**
 * Inserta transacciones en Firestore en batches
 * NOTA: firestoreService.insertTransactions ya maneja el mapping de campos,
 * NO pre-procesar aquí para evitar conflictos de schema
 */
async function insertInBatches(tableName, transactions, metadata) {
  const totalRows = transactions.length;
  let insertedCount = 0;
  const errors = [];

  logger.info(`Insertando ${totalRows} transacciones en tabla '${tableName}' (batches de ${BATCH_SIZE})...`);

  // Dividir en batches para inserción eficiente
  for (let i = 0; i < transactions.length; i += BATCH_SIZE) {
    const batch = transactions.slice(i, i + BATCH_SIZE);
    const batchNumber = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(transactions.length / BATCH_SIZE);

    try {
      logger.info(`Insertando batch ${batchNumber}/${totalBatches} (${batch.length} rows)...`);

      // firestoreService.insertTransactions maneja:
      // - Deduplicación
      // - Mapping correcto de campos
      // - Inserción en batches
      await firestoreService.insertTransactions(tableName, batch, metadata);

      insertedCount += batch.length;
      logger.success(`Batch ${batchNumber}/${totalBatches} insertado exitosamente`);

    } catch (error) {
      logger.error(`Error insertando batch ${batchNumber}/${totalBatches}:`, error);
      errors.push({
        batchNumber,
        error: error.message,
        rowCount: batch.length
      });
      // Continuar con el siguiente batch
    }
  }

  return { insertedCount, totalRows, errors };
}

/**
 * Publica evento 'data-inserted'
 */
async function publishDataInserted(jobId, insertedCount, tableName) {
  const topic = pubsub.topic(DATA_INSERTED_TOPIC);

  const message = {
    jobId,
    insertedCount,
    tableName
  };

  const messageId = await topic.publishMessage({
    json: message
  });

  logger.info(`Publicado data-inserted para job ${jobId} (messageId: ${messageId})`);
}

/**
 * Handler principal del worker
 */
async function insertData(message) {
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

  const { jobId, aggregatedDataUri, totalRows, metadata } = data;

  logger.info(`[firestoreInserter] Insertando datos del job ${jobId}`);
  logger.info(`Total rows a insertar: ${totalRows}`);
  logger.info(`Tipo: ${metadata.tipo}`);

  try {
    // Actualizar estado
    await jobStateManager.updateStage(jobId, 'insert', 'in_progress', {
      totalRows
    });

    // 1. Descargar datos agregados
    const aggregatedData = await downloadAggregatedData(aggregatedDataUri);

    // 2. Determinar tabla destino
    const tableName = getTargetTable(metadata.tipo);
    logger.info(`Tabla destino: ${tableName}`);

    // 3. Insertar en batches
    const result = await insertInBatches(tableName, aggregatedData.transactions, metadata);

    const { insertedCount, errors } = result;

    // 4. Actualizar estado
    if (errors.length > 0) {
      logger.warning(`Inserción completada con errores: ${insertedCount}/${totalRows} insertadas`);

      await jobStateManager.updateStage(jobId, 'insert', 'completed', {
        insertedRows: insertedCount,
        totalRows,
        failedRows: totalRows - insertedCount,
        tableName,
        errors: errors.map(e => e.error)
      });

      // Agregar errores al job
      for (const err of errors) {
        await jobStateManager.addError(jobId, {
          message: `Error en batch ${err.batchNumber}: ${err.error}`,
          stage: 'insert'
        });
      }
    } else {
      logger.success(`Inserción completada: ${insertedCount}/${totalRows} transacciones`);

      await jobStateManager.updateStage(jobId, 'insert', 'completed', {
        insertedRows: insertedCount,
        totalRows,
        tableName
      });
    }

    // 5. Publicar evento para siguiente paso
    await publishDataInserted(jobId, insertedCount, tableName);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    logger.info(`[firestoreInserter] Job ${jobId} completado en ${elapsed}s (${insertedCount} rows insertadas)`);

  } catch (error) {
    logger.error(`[firestoreInserter] Error insertando datos del job ${jobId}:`, error);

    await jobStateManager.addError(jobId, {
      message: error.message,
      stack: error.stack,
      stage: 'insert'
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
      logger.info(`[firestoreInserter] Mensaje parseado desde cloudEvent.data.message.data`);
    }
    // Caso 2: Buffer directo
    else if (Buffer.isBuffer(cloudEvent.data)) {
      const base64String = cloudEvent.data.toString();
      const jsonString = Buffer.from(base64String, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[firestoreInserter] Mensaje parseado desde Buffer`);
    }
    // Caso 3: String base64
    else if (typeof cloudEvent.data === 'string') {
      const jsonString = Buffer.from(cloudEvent.data, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[firestoreInserter] Mensaje parseado desde string base64`);
    }
    // Caso 4: Objeto directo (testing)
    else if (cloudEvent.data && typeof cloudEvent.data === 'object') {
      data = cloudEvent.data;
      logger.info(`[firestoreInserter] Mensaje parseado como objeto directo`);
    }
    else {
      throw new Error(`Unexpected cloudEvent format. cloudEvent.data type: ${typeof cloudEvent.data}`);
    }

    logger.info(`[firestoreInserter] Data parseada:`, JSON.stringify(data, null, 2));

    const message = { json: data };
    await insertData(message);
  } catch (error) {
    logger.error('[firestoreInserter] Error fatal:', error);
    throw error; // Pub/Sub hará retry
  }
};

// Para testing local
if (require.main === module) {
  const testMessage = {
    json: {
      jobId: 'job_test_999',
      aggregatedDataUri: 'gs://etl-jobs-state/job_test_999/final-aggregated.json',
      totalRows: 45,
      metadata: {
        tipo: 'BANCO',
        org: 'empresa',
        persona: 'Test User',
        fileName: 'test.pdf',
        lote: 'TEST_BATCH'
      }
    }
  };

  insertData(testMessage)
    .then(() => console.log('Test completed'))
    .catch(err => console.error('Test failed:', err));
}
