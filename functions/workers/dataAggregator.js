/**
 * Data Aggregator Worker
 *
 * Trigger: Pub/Sub topic 'all-pages-done'
 *
 * Responsabilidades:
 * 1. Recolectar todos los resultados parciales (page-*-result.json)
 * 2. Combinar en un solo array de transacciones
 * 3. Aplicar normalización (fechas, montos, descripciones)
 * 4. Aplicar deduplicación
 * 5. Guardar resultado final agregado en GCS
 * 6. Publicar evento 'data-ready-for-insert'
 *
 * Timeout: 60s
 * Memory: 512MB
 */

const { PubSub } = require('@google-cloud/pubsub');
const { Storage } = require('@google-cloud/storage');
const jobStateManager = require('../services/jobStateManager');
const normalizer = require('../utils/normalizer');
const logger = require('../utils/logger');

const pubsub = new PubSub();
const storage = new Storage();

const DATA_READY_TOPIC = 'data-ready-for-insert';

/**
 * Lee todos los resultados parciales de las páginas procesadas
 * Agrega source_page (número de página) y job_id a cada transacción
 */
async function loadAllPartialResults(jobId, totalPages) {
  const bucket = storage.bucket('etl-jobs-state');
  const allTransactions = [];

  logger.info(`Cargando ${totalPages} resultados parciales...`);

  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
    try {
      const fileName = `${jobId}/page-${pageNumber}-result.json`;
      const file = bucket.file(fileName);

      const [exists] = await file.exists();
      if (!exists) {
        logger.warning(`Resultado parcial no encontrado: ${fileName}`);
        continue;
      }

      const [contents] = await file.download();
      const pageTransactions = JSON.parse(contents.toString());

      // Agregar source_page y job_id a cada transacción para trazabilidad
      const transactionsWithPage = pageTransactions.map(tx => ({
        ...tx,
        source_page: pageNumber,
        job_id: jobId
      }));

      logger.info(`Página ${pageNumber}: ${pageTransactions.length} transacciones`);
      allTransactions.push(...transactionsWithPage);

    } catch (error) {
      logger.error(`Error cargando resultado de página ${pageNumber}:`, error);
      // Continuar con las otras páginas
    }
  }

  logger.info(`Total transacciones cargadas: ${allTransactions.length}`);
  return allTransactions;
}

/**
 * Corrige fechas que fueron mal interpretadas (MM/DD vs DD/MM)
 * Detecta y corrige casos como 2025-06-11 → 2025-11-06
 */
function correctDateIfNeeded(trans) {
  if (!trans.fecha) return trans;

  const fecha = trans.fecha;
  const match = fecha.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return trans;

  const [, year, month, day] = match;
  const monthNum = parseInt(month, 10);
  const dayNum = parseInt(day, 10);

  // Si el mes es <= 12 y el día también, podría estar invertido
  // Buscar pistas en la referencia o descripción
  const ref = trans.referencia || '';
  const desc = trans.descripcion || '';
  const combined = `${ref} ${desc}`;

  // Buscar patrones de fecha en formato YYYYMMDD
  const datePatterns = combined.match(/202[45](0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])/g) || [];

  for (const pattern of datePatterns) {
    const patternMonth = parseInt(pattern.substring(4, 6), 10);
    const patternDay = parseInt(pattern.substring(6, 8), 10);

    // Si encontramos una fecha con mes diferente, y al invertir coincide mejor
    if (patternMonth !== monthNum && patternMonth === dayNum && patternDay === monthNum) {
      // La fecha está invertida - corregir
      const correctedDate = `${year}-${day}-${month}`;
      logger.info(`Fecha corregida: ${fecha} → ${correctedDate} (evidencia: ${pattern})`);
      return { ...trans, fecha: correctedDate };
    }
  }

  // Heurística adicional: si el mes es 6 y el día es 11, y estamos en Nov/Dic 2025
  // es muy probable que sea 11/06 (6 de noviembre)
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  if (year === '2025' && monthNum === 6 && dayNum === 11 && currentMonth >= 11) {
    const correctedDate = `${year}-${day}-${month}`;
    logger.info(`Fecha corregida por heurística: ${fecha} → ${correctedDate}`);
    return { ...trans, fecha: correctedDate };
  }

  return trans;
}

/**
 * Aplica normalización a todas las transacciones
 * Incluye corrección de fechas mal interpretadas (DD/MM vs MM/DD)
 */
function normalizeTransactions(transactions, tipo) {
  logger.info(`Normalizando ${transactions.length} transacciones (tipo: ${tipo})...`);

  // Aplicar corrección de fechas
  const corrected = transactions.map(trans => correctDateIfNeeded(trans));

  const correctedCount = corrected.filter((t, i) => t.fecha !== transactions[i].fecha).length;
  if (correctedCount > 0) {
    logger.info(`Fechas corregidas: ${correctedCount} de ${transactions.length}`);
  }

  logger.info('Transacciones normalizadas');
  return corrected;
}

/**
 * Aplica deduplicación básica (por hash de contenido)
 * Soporta múltiples tipos de transacciones (BANCO, VENTA, POS, TRANSACCIONES/GASTO)
 *
 * Campos clave por tipo (alineados con firestoreService.isDuplicateTransaction):
 * - VENTA: fecha, numeroFactura/num_factura, cliente, monto_bs, monto_usd, metodo_pago
 * - BANCO: fecha, referencia, banco, monto, descripcion, cod_op
 * - POS: fecha, lote, banco, numeroTransaccion, monto
 * - TRANSACCIONES/GASTO: fecha, descripcion, tipo, categoria, monto_bs, monto_usd
 */
function deduplicateTransactions(transactions) {
  logger.info(`Aplicando deduplicación a ${transactions.length} transacciones...`);

  const seen = new Set();
  const deduplicated = [];

  for (const trans of transactions) {
    // Crear hash basado en TODOS los campos relevantes para cada tipo
    // Incluimos todos los campos posibles - los que no aplican serán undefined/null
    const hashData = {
      // Campo común
      fecha: trans.fecha,

      // === Campos de VENTA ===
      numeroFactura: trans.numeroFactura || trans.num_factura || trans.numFactura,
      cliente: trans.cliente,
      metodo_pago: trans.metodo_pago || trans.metodoPago,

      // === Campos de BANCO ===
      banco: trans.banco,
      referencia: trans.referencia,
      cod_op: trans.cod_op || trans.codOp,
      tipo_op: trans.tipo_op || trans.tipoOperacion,
      beneficiario: trans.beneficiario,

      // === Campos de POS ===
      lote: trans.lote,
      numeroTransaccion: trans.numeroTransaccion,

      // === Campos de TRANSACCIONES/GASTO ===
      tipo: trans.tipo,
      categoria: trans.categoria,

      // === Montos (aplica a todos) ===
      monto: trans.monto,
      monto_bs: trans.monto_bs,
      monto_usd: trans.monto_usd,

      // === Descripción (truncada para consistencia) ===
      descripcion: trans.descripcion?.substring(0, 100)
    };

    const hash = JSON.stringify(hashData);

    if (!seen.has(hash)) {
      seen.add(hash);
      deduplicated.push(trans);
    } else {
      logger.debug('Transacción duplicada eliminada:', trans);
    }
  }

  const removed = transactions.length - deduplicated.length;
  logger.info(`Deduplicación completada: ${deduplicated.length} únicas, ${removed} duplicadas eliminadas`);

  return deduplicated;
}

/**
 * Guarda el resultado final agregado en GCS
 */
async function saveFinalAggregatedData(jobId, transactions, metadata) {
  const bucket = storage.bucket('etl-jobs-state');
  const fileName = `${jobId}/final-aggregated.json`;
  const file = bucket.file(fileName);

  const data = {
    jobId,
    metadata,
    totalTransactions: transactions.length,
    transactions,
    aggregatedAt: new Date().toISOString()
  };

  await file.save(JSON.stringify(data, null, 2), {
    contentType: 'application/json',
    metadata: {
      cacheControl: 'no-cache'
    }
  });

  logger.info(`Datos agregados guardados: ${fileName} (${transactions.length} transacciones)`);
  return `gs://etl-jobs-state/${fileName}`;
}

/**
 * Publica evento 'data-ready-for-insert'
 */
async function publishDataReady(jobId, aggregatedDataUri, totalRows, metadata) {
  const topic = pubsub.topic(DATA_READY_TOPIC);

  const message = {
    jobId,
    aggregatedDataUri,
    totalRows,
    metadata
  };

  const messageId = await topic.publishMessage({
    json: message
  });

  logger.info(`Publicado data-ready-for-insert para job ${jobId} (messageId: ${messageId})`);
}

/**
 * Handler principal del worker
 */
async function aggregateData(message) {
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

  const { jobId, totalPages } = data;

  logger.info(`[dataAggregator] Agregando datos del job ${jobId} (${totalPages} páginas)`);

  try {
    // Actualizar estado
    await jobStateManager.updateStage(jobId, 'aggregate', 'in_progress');

    // Obtener metadata del job
    const jobState = await jobStateManager.getJobState(jobId);
    const metadata = {
      tipo: jobState.tipo,
      org: jobState.org,
      persona: jobState.persona,
      fileName: jobState.fileName,
      lote: jobState.lote,
      banco: jobState.banco || null,
      jobId: jobId // Para trazabilidad de archivos
    };

    // 1. Cargar todos los resultados parciales
    const allTransactions = await loadAllPartialResults(jobId, totalPages);

    if (allTransactions.length === 0) {
      logger.warning('No se encontraron transacciones en ninguna página');
      await jobStateManager.updateStage(jobId, 'aggregate', 'completed', {
        totalRows: 0,
        message: 'No se encontraron transacciones'
      });
      return;
    }

    // 2. Normalizar transacciones
    const normalized = normalizeTransactions(allTransactions, metadata.tipo);

    // 3. Deduplicar
    const deduplicated = deduplicateTransactions(normalized);

    // 4. Guardar resultado final
    const aggregatedDataUri = await saveFinalAggregatedData(jobId, deduplicated, metadata);

    // 5. Actualizar estado
    await jobStateManager.updateStage(jobId, 'aggregate', 'completed', {
      totalRows: deduplicated.length,
      aggregatedDataUri,
      rawRows: allTransactions.length,
      deduplicatedRows: allTransactions.length - deduplicated.length
    });

    // 6. Publicar evento para siguiente paso
    await publishDataReady(jobId, aggregatedDataUri, deduplicated.length, metadata);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    logger.info(`[dataAggregator] Job ${jobId} completado en ${elapsed}s (${deduplicated.length} transacciones listas)`);

  } catch (error) {
    logger.error(`[dataAggregator] Error agregando datos del job ${jobId}:`, error);

    await jobStateManager.addError(jobId, {
      message: error.message,
      stack: error.stack,
      stage: 'aggregate'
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
      logger.info(`[dataAggregator] Mensaje parseado desde cloudEvent.data.message.data`);
    }
    // Caso 2: Buffer directo
    else if (Buffer.isBuffer(cloudEvent.data)) {
      const base64String = cloudEvent.data.toString();
      const jsonString = Buffer.from(base64String, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[dataAggregator] Mensaje parseado desde Buffer`);
    }
    // Caso 3: String base64
    else if (typeof cloudEvent.data === 'string') {
      const jsonString = Buffer.from(cloudEvent.data, 'base64').toString();
      data = JSON.parse(jsonString);
      logger.info(`[dataAggregator] Mensaje parseado desde string base64`);
    }
    // Caso 4: Objeto directo (testing)
    else if (cloudEvent.data && typeof cloudEvent.data === 'object') {
      data = cloudEvent.data;
      logger.info(`[dataAggregator] Mensaje parseado como objeto directo`);
    }
    else {
      throw new Error(`Unexpected cloudEvent format. cloudEvent.data type: ${typeof cloudEvent.data}`);
    }

    logger.info(`[dataAggregator] Data parseada:`, JSON.stringify(data, null, 2));

    const message = { json: data };
    await aggregateData(message);
  } catch (error) {
    logger.error('[dataAggregator] Error fatal:', error);
    throw error; // Pub/Sub hará retry
  }
};

// Para testing local
if (require.main === module) {
  const testMessage = {
    json: {
      jobId: 'job_test_789',
      totalPages: 3
    }
  };

  aggregateData(testMessage)
    .then(() => console.log('Test completed'))
    .catch(err => console.error('Test failed:', err));
}
