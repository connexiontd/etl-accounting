/**
 * Classification Worker
 *
 * Trigger: Pub/Sub topic 'data-inserted'
 *
 * Responsabilidades:
 * 1. Recibir notificación de datos insertados
 * 2. Si es tipo BANCO, clasificar movimientos nuevos
 * 3. Enriquecer con beneficiarios conocidos
 * 4. Aprender patrones nuevos automáticamente
 * 5. Publicar evento 'data-classified' para finalizer
 *
 * Timeout: 300s (clasificación puede tomar tiempo con IA)
 * Memory: 512MB
 */

const { PubSub } = require('@google-cloud/pubsub');
const { Firestore } = require('@google-cloud/firestore');
const jobStateManager = require('../services/jobStateManager');
const bankMovementClassifier = require('../services/bankMovementClassifier');
const logger = require('../utils/logger');

const pubsub = new PubSub();
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

const DATA_CLASSIFIED_TOPIC = 'data-classified';
const BATCH_SIZE = 50; // Clasificar en batches para evitar timeouts

/**
 * Obtiene movimientos sin clasificar del job actual
 * Busca por lote (batch) que coincida con el jobId
 */
async function getUnclassifiedMovements(jobId, tableName, limit = 500) {
  logger.info(`Buscando movimientos sin clasificar para job ${jobId}...`);

  // Los movimientos insertados tienen el lote = jobId o similar
  // Buscar por fecha de inserción reciente y sin clasificación
  const snapshot = await firestore.collection(tableName)
    .where('lote', '==', jobId)
    .limit(limit)
    .get();

  if (snapshot.empty) {
    // Fallback: buscar por movimientos sin clasificación recientes
    logger.info('No encontrados por lote, buscando por falta de clasificación...');
    const fallbackSnapshot = await firestore.collection(tableName)
      .where('clasificacion', '==', null)
      .limit(limit)
      .get();

    if (fallbackSnapshot.empty) {
      // Segundo fallback: buscar donde clasificacion no existe
      const allRecent = await firestore.collection(tableName)
        .orderBy('created_at', 'desc')
        .limit(limit)
        .get();

      const unclassified = [];
      allRecent.forEach(doc => {
        const data = doc.data();
        if (!data.clasificacion) {
          unclassified.push({ id: doc.id, ...data });
        }
      });

      logger.info(`Encontrados ${unclassified.length} movimientos sin clasificar (fallback 2)`);
      return unclassified;
    }

    const movements = [];
    fallbackSnapshot.forEach(doc => movements.push({ id: doc.id, ...doc.data() }));
    logger.info(`Encontrados ${movements.length} movimientos sin clasificar (fallback 1)`);
    return movements;
  }

  const movements = [];
  snapshot.forEach(doc => movements.push({ id: doc.id, ...doc.data() }));
  logger.info(`Encontrados ${movements.length} movimientos del lote ${jobId}`);
  return movements;
}

/**
 * Clasifica un lote de movimientos
 */
async function classifyBatch(movements) {
  const results = {
    classified: 0,
    errors: 0,
    byType: {}
  };

  for (const mov of movements) {
    try {
      // Clasificar el movimiento
      const clasificacion = await bankMovementClassifier.clasificar(mov);

      if (clasificacion) {
        // Actualizar en Firestore
        await firestore.collection('banco').doc(mov.id).update({
          clasificacion: {
            tipo: clasificacion.tipo,
            subtipo: clasificacion.subtipo || null,
            metodo: clasificacion.metodo,
            confianza: clasificacion.confianza || 0.95,
            patronUsado: clasificacion.patronUsado || null,
            fechaClasificacion: new Date().toISOString()
          }
        });

        results.classified++;
        results.byType[clasificacion.tipo] = (results.byType[clasificacion.tipo] || 0) + 1;
      }
    } catch (error) {
      logger.error(`Error clasificando movimiento ${mov.id}:`, error.message);
      results.errors++;
    }
  }

  return results;
}

/**
 * Publica evento 'data-classified'
 * Mantiene compatibilidad con finalizer (insertedCount, tableName)
 */
async function publishDataClassified(jobId, classificationResults, tableName, insertedCount) {
  const topic = pubsub.topic(DATA_CLASSIFIED_TOPIC);

  const message = {
    jobId,
    tableName,
    insertedCount: insertedCount || 0,
    classification: classificationResults
  };

  const messageId = await topic.publishMessage({
    json: message
  });

  logger.info(`Publicado data-classified para job ${jobId} (messageId: ${messageId})`);
}

/**
 * Handler principal del worker
 */
async function classifyData(message) {
  const startTime = Date.now();

  // Parsear mensaje
  let data;
  if (message.json) {
    data = message.json;
  } else if (message.data) {
    data = JSON.parse(Buffer.from(message.data, 'base64').toString());
  } else {
    throw new Error('Invalid message format');
  }

  const { jobId, insertedCount, tableName } = data;

  logger.info(`[classificationWorker] Procesando job ${jobId}`);
  logger.info(`Tabla: ${tableName}, Registros insertados: ${insertedCount}`);

  // Solo clasificar si es tabla 'banco'
  if (tableName !== 'banco') {
    logger.info(`Tabla ${tableName} no requiere clasificación bancaria. Pasando al siguiente paso.`);
    await publishDataClassified(jobId, { skipped: true, reason: 'not_banco' }, tableName, insertedCount);
    return;
  }

  try {
    // Actualizar estado
    await jobStateManager.updateStage(jobId, 'classification', 'in_progress', {
      totalToClassify: insertedCount
    });

    // 1. Obtener movimientos sin clasificar
    const movements = await getUnclassifiedMovements(jobId, tableName, insertedCount + 100);

    if (movements.length === 0) {
      logger.info('No hay movimientos para clasificar');
      await jobStateManager.updateStage(jobId, 'classification', 'completed', {
        classified: 0,
        message: 'No movements to classify'
      });
      await publishDataClassified(jobId, { classified: 0 }, tableName, insertedCount);
      return;
    }

    logger.info(`Clasificando ${movements.length} movimientos...`);

    // 2. Clasificar en batches
    let totalResults = {
      classified: 0,
      errors: 0,
      byType: {}
    };

    for (let i = 0; i < movements.length; i += BATCH_SIZE) {
      const batch = movements.slice(i, i + BATCH_SIZE);
      const batchNum = Math.floor(i / BATCH_SIZE) + 1;
      const totalBatches = Math.ceil(movements.length / BATCH_SIZE);

      logger.info(`Procesando batch ${batchNum}/${totalBatches} (${batch.length} movimientos)...`);

      const batchResults = await classifyBatch(batch);

      totalResults.classified += batchResults.classified;
      totalResults.errors += batchResults.errors;

      // Merge byType
      for (const [type, count] of Object.entries(batchResults.byType)) {
        totalResults.byType[type] = (totalResults.byType[type] || 0) + count;
      }

      logger.info(`Batch ${batchNum} completado: ${batchResults.classified} clasificados, ${batchResults.errors} errores`);
    }

    // 3. Actualizar estado final
    await jobStateManager.updateStage(jobId, 'classification', 'completed', {
      classified: totalResults.classified,
      errors: totalResults.errors,
      byType: totalResults.byType
    });

    // 4. Publicar evento para finalizer
    await publishDataClassified(jobId, totalResults, tableName, insertedCount);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    logger.success(`[classificationWorker] Job ${jobId} completado en ${elapsed}s`);
    logger.info(`Resultados: ${totalResults.classified} clasificados, ${totalResults.errors} errores`);
    logger.info(`Por tipo: ${JSON.stringify(totalResults.byType)}`);

  } catch (error) {
    logger.error(`[classificationWorker] Error clasificando job ${jobId}:`, error);

    await jobStateManager.addError(jobId, {
      message: error.message,
      stack: error.stack,
      stage: 'classification'
    });

    // Aún así publicar para que el pipeline continúe
    await publishDataClassified(jobId, {
      error: error.message,
      classified: 0
    }, tableName, insertedCount);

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
      logger.info(`[classificationWorker] Mensaje parseado desde cloudEvent.data.message.data`);
    }
    // Caso 2: Buffer directo
    else if (Buffer.isBuffer(cloudEvent.data)) {
      const base64String = cloudEvent.data.toString();
      const jsonString = Buffer.from(base64String, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[classificationWorker] Mensaje parseado desde Buffer`);
    }
    // Caso 3: String base64
    else if (typeof cloudEvent.data === 'string') {
      const jsonString = Buffer.from(cloudEvent.data, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[classificationWorker] Mensaje parseado desde string base64`);
    }
    // Caso 4: Objeto directo (testing)
    else if (cloudEvent.data && typeof cloudEvent.data === 'object') {
      data = cloudEvent.data;
      logger.info(`[classificationWorker] Mensaje parseado como objeto directo`);
    }
    else {
      throw new Error(`Unexpected cloudEvent format. cloudEvent.data type: ${typeof cloudEvent.data}`);
    }

    logger.info(`[classificationWorker] Data parseada:`, JSON.stringify(data, null, 2));

    const message = { json: data };
    await classifyData(message);
  } catch (error) {
    logger.error('[classificationWorker] Error fatal:', error);
    throw error;
  }
};

// Para testing local
if (require.main === module) {
  const testMessage = {
    json: {
      jobId: 'job_test_classification',
      insertedCount: 10,
      tableName: 'banco'
    }
  };

  classifyData(testMessage)
    .then(() => console.log('Test completed'))
    .catch(err => console.error('Test failed:', err));
}
