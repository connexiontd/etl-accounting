/**
 * Cloud Function principal del sistema ETL de contabilidad
 * ARQUITECTURA: Pipeline Asíncrono con Workers (Pub/Sub)
 *
 * Este archivo solo maneja el routing HTTP inicial.
 * El procesamiento real se hace en workers independientes.
 */

const functions = require('@google-cloud/functions-framework');
const logger = require('./utils/logger');
const asyncUploadHandler = require('./handlers/asyncUploadHandler');

/**
 * Maneja mensajes de Pub/Sub recibidos vía HTTP Push
 * Detecta el topic y delega al worker correspondiente
 */
async function handlePubSubMessage(req, res) {
  try {
    // Extraer información del mensaje Pub/Sub
    const queryTopic = req.query.__GCP_CloudEventsMode || '';
    const body = req.body || {};

    // Determinar el topic del mensaje - múltiples estrategias
    let topic = '';

    // Estrategia 1: Desde el query string (formato: CUSTOM_PUBSUB_projects/.../topics/TOPIC_NAME)
    if (queryTopic.includes('topics/')) {
      topic = queryTopic.split('topics/').pop();
    }

    // Estrategia 2: Desde el subscription name
    if (!topic && body.subscription) {
      // Buscar el topic en el nombre de la subscription
      const subName = body.subscription.toLowerCase();
      if (subName.includes('page-ready') || subName.includes('pageprocessor')) {
        topic = 'page-ready';
      } else if (subName.includes('file-uploaded') || subName.includes('fileprocessor')) {
        topic = 'file-uploaded';
      } else if (subName.includes('all-pages-done') || subName.includes('dataaggregator')) {
        topic = 'all-pages-done';
      } else if (subName.includes('data-ready') || subName.includes('firestoreinserter')) {
        topic = 'data-ready-for-insert';
      } else if (subName.includes('data-inserted') || subName.includes('classification')) {
        topic = 'data-inserted';
      } else if (subName.includes('data-classified') || subName.includes('finalizer')) {
        topic = 'data-classified';
      } else if (subName.includes('job-completed') || subName.includes('driveuploader')) {
        topic = 'job-completed';
      }
    }

    // Estrategia 3: Detectar por el servicio que recibe (basado en la URL)
    if (!topic) {
      const host = req.headers.host || '';
      if (host.includes('pageprocessor')) topic = 'page-ready';
      else if (host.includes('fileprocessor')) topic = 'file-uploaded';
      else if (host.includes('dataaggregator')) topic = 'all-pages-done';
      else if (host.includes('firestoreinserter')) topic = 'data-ready-for-insert';
      else if (host.includes('classification')) topic = 'data-inserted';
      else if (host.includes('finalizer')) topic = 'data-classified';
      else if (host.includes('driveuploader')) topic = 'job-completed';
    }

    logger.info('Procesando mensaje Pub/Sub', { topic, hasMessage: !!body.message, host: req.headers.host });

    // Construir cloudEvent simulado
    const cloudEvent = {
      data: body.message ? {
        message: body.message
      } : body,
      type: `google.cloud.pubsub.topic.v1.messagePublished`,
      source: topic
    };

    // Si el mensaje tiene data en base64, decodificarlo
    if (body.message && body.message.data) {
      try {
        const decodedData = Buffer.from(body.message.data, 'base64').toString('utf-8');
        cloudEvent.data.message.decodedData = JSON.parse(decodedData);
      } catch (e) {
        logger.warning('No se pudo decodificar mensaje Pub/Sub data', { error: e.message });
      }
    }

    // Delegar al worker según el topic
    let worker;
    if (topic.includes('page-ready')) {
      worker = require('./workers/pageProcessor');
    } else if (topic.includes('file-uploaded')) {
      worker = require('./workers/fileProcessor');
    } else if (topic.includes('all-pages-done')) {
      worker = require('./workers/dataAggregator');
    } else if (topic.includes('data-ready-for-insert')) {
      worker = require('./workers/firestoreInserter');
    } else if (topic.includes('data-inserted')) {
      worker = require('./workers/classificationWorker');
    } else if (topic.includes('data-classified')) {
      worker = require('./workers/finalizer');
    } else if (topic.includes('job-completed')) {
      worker = require('./workers/driveUploader');
    } else {
      logger.warning('Topic no reconocido', { topic });
      return res.status(200).json({ success: true, message: 'Topic no manejado' });
    }

    // Ejecutar worker
    await worker.handler(cloudEvent);
    return res.status(200).json({ success: true });

  } catch (error) {
    logger.error('Error procesando mensaje Pub/Sub', { error: error.message, stack: error.stack });
    // Retornar 200 para evitar reintentos infinitos
    return res.status(200).json({ success: false, error: error.message });
  }
}

/**
 * Función HTTP principal - ASYNC ONLY
 * Endpoints:
 * - POST /async - Subir archivo para procesamiento asíncrono
 * - GET /status/:jobId - Consultar estado de un job
 */
functions.http('processAccountingETL', async (req, res) => {
  // CORS
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(204).send('');
  }

  const path = req.path || req.url || '/';

  logger.info(`Request recibido: ${req.method} ${path}`);

  try {
    // GET /status/:jobId - Obtener estado de un job
    if (req.method === 'GET' && path.match(/^\/status\/[a-zA-Z0-9_-]+$/)) {
      const jobId = path.split('/').pop();
      req.params = { jobId };
      return asyncUploadHandler.handleGetJobStatus(req, res);
    }

    // POST /detect-filename - Detectar tienda y tipo desde filename
    if (req.method === 'POST' && path === '/detect-filename') {
      const filenameDetectionHandler = require('./handlers/filenameDetectionHandler');
      return filenameDetectionHandler.handleDetectFilename(req, res);
    }

    // POST /async - Upload asíncrono
    if (req.method === 'POST' && path === '/async') {
      return asyncUploadHandler.handleAsyncUpload(req, res);
    }

    // POST / (raíz) - Detectar si es Pub/Sub o redirigir a /async
    if (req.method === 'POST' && path === '/') {
      // Detectar mensajes de Pub/Sub (Cloud Events)
      const isPubSub = req.query.__GCP_CloudEventsMode ||
                       req.headers['ce-type'] ||
                       (req.body && req.body.message && req.body.subscription);

      if (isPubSub) {
        logger.info('Mensaje Pub/Sub detectado, delegando a worker');
        return handlePubSubMessage(req, res);
      }

      logger.info('Redirigiendo POST / a /async');
      return asyncUploadHandler.handleAsyncUpload(req, res);
    }

    // Ruta no encontrada
    return res.status(404).json({
      success: false,
      error: 'Ruta no encontrada',
      message: 'Endpoints disponibles: POST /async, GET /status/:jobId, POST /detect-filename',
      availableEndpoints: [
        'POST /async - Subir archivo para procesamiento asíncrono',
        'GET /status/:jobId - Consultar estado de un job',
        'POST /detect-filename - Detectar tienda y tipo desde filename'
      ]
    });

  } catch (error) {
    logger.error('Error en processAccountingETL', { error: error.message, stack: error.stack });
    return res.status(500).json({
      success: false,
      error: error.message || 'Error interno del servidor'
    });
  }
});

// ==================== WORKERS ASÍNCRONOS ====================
// Estos workers son Cloud Functions independientes triggered por Pub/Sub

/**
 * Worker 1: fileProcessor
 * Trigger: file-uploaded topic
 * Función: Dividir PDF en páginas y publicar page-ready events
 */
functions.cloudEvent('fileProcessor', async (cloudEvent) => {
  const worker = require('./workers/fileProcessor');
  return worker.handler(cloudEvent);
});

/**
 * Worker 2: pageProcessor
 * Trigger: page-ready topic
 * Función: Procesar cada página con Claude Vision API
 */
functions.cloudEvent('pageProcessor', async (cloudEvent) => {
  const worker = require('./workers/pageProcessor');
  return worker.handler(cloudEvent);
});

/**
 * Worker 3: dataAggregator
 * Trigger: all-pages-done topic
 * Función: Combinar y deduplicar todos los resultados
 */
functions.cloudEvent('dataAggregator', async (cloudEvent) => {
  const worker = require('./workers/dataAggregator');
  return worker.handler(cloudEvent);
});

/**
 * Worker 4: firestoreInserter
 * Trigger: data-ready-for-insert topic
 * Función: Insertar datos en Firestore
 */
functions.cloudEvent('firestoreInserter', async (cloudEvent) => {
  const worker = require('./workers/firestoreInserter');
  return worker.handler(cloudEvent);
});

/**
 * Worker 5: classificationWorker
 * Trigger: data-inserted topic
 * Función: Clasificar movimientos bancarios automáticamente
 */
functions.cloudEvent('classificationWorker', async (cloudEvent) => {
  const worker = require('./workers/classificationWorker');
  return worker.handler(cloudEvent);
});

/**
 * Worker 6: finalizer
 * Trigger: data-classified topic (después de clasificación)
 * Función: Cleanup y marcar job como completado
 */
functions.cloudEvent('finalizer', async (cloudEvent) => {
  const worker = require('./workers/finalizer');
  return worker.handler(cloudEvent);
});

/**
 * Worker 7: driveUploader (OPCIONAL)
 * Trigger: job-completed topic
 * Función: Subir archivo a Google Drive (best-effort)
 */
functions.cloudEvent('driveUploader', async (cloudEvent) => {
  const worker = require('./workers/driveUploader');
  return worker.handler(cloudEvent);
});

// ==================== OTRAS CLOUD FUNCTIONS ====================
// Estas son funciones HTTP independientes que NO son parte del pipeline de upload

/**
 * Autenticación - JWT Login
 */
functions.http('authLogin', async (req, res) => {
  const authFunction = require('./auth-function');
  return authFunction.authLogin(req, res);
});

/**
 * Autenticación - JWT Verify
 */
functions.http('authVerify', async (req, res) => {
  const authFunction = require('./auth-function');
  return authFunction.authVerify(req, res);
});


/**
 * Reconciliación bancaria
 */
functions.http('reconcileBankTransactions', async (req, res) => {
  const reconciliation = require('./reconciliation-function');
  return reconciliation.reconcileBankTransactions(req, res);
});

/**
 * Dashboard de reconciliación - API
 */
functions.http('dashboardReconciliacion', async (req, res) => {
  const dashboard = require('./dashboard-reconciliacion');
  return dashboard.handler(req, res);
});

/**
 * File Detection Learning System - API
 * Endpoints:
 * - GET /api/learnings - Obtener todos los aprendizajes
 * - POST /api/learning - Guardar nuevo aprendizaje
 */
functions.http('fileDetectionLearning', async (req, res) => {
  const learningHandler = require('./handlers/learningHandler');
  return learningHandler(req, res);
});

/**
 * Dashboard POS - Conciliación de Puntos de Venta
 * Endpoints:
 * - GET /dashboardPOS?fecha=YYYY-MM-DD&periodo=7 - Obtener datos
 * - POST /dashboardPOS/excluir - Excluir registro con aprendizaje
 * - POST /dashboardPOS/conciliar - Crear conciliación
 * - GET /dashboardPOS/conciliaciones - Ver conciliaciones existentes
 * - DELETE /dashboardPOS/conciliacion/:id - Eliminar una conciliación
 */
functions.http('dashboardPOS', async (req, res) => {
  const dashboardPOS = require('./dashboardPOS');
  return dashboardPOS.dashboardPOS(req, res);
});

/**
 * Dashboard de Clasificación de Movimientos Bancarios
 * Endpoints:
 * - GET ?action=getData - Obtener movimientos con clasificaciones
 * - GET ?action=getFilters - Obtener bancos y titulares disponibles
 * - GET ?action=getDiagnostic&id=xxx - Diagnóstico de un movimiento
 * - GET ?action=getStats - Estadísticas de clasificación
 * - GET ?action=getKB - Obtener Knowledge Base
 * - POST /classify - Clasificar movimientos pendientes (batch)
 * - POST /reclassify - Reclasificar un movimiento manualmente
 * - POST /learn - Guardar patrón aprendido
 */
functions.http('dashboardBankClassification', async (req, res) => {
  const dashboard = require('./dashboardBankClassification');
  return dashboard.handler(req, res);
});

/**
 * Dashboard de Gestión de Datos (Auditoría)
 * Endpoints:
 * - GET ?action=getStats - Estadísticas de todas las colecciones
 * - GET ?action=getData - Datos paginados con filtros
 * - GET ?action=getFilters - Opciones de filtro dinámicas
 * - GET ?action=getDocument - Un documento específico
 * - POST action=update - Actualizar un documento
 * - POST action=bulkUpdate - Actualizar múltiples documentos
 * - POST action=delete - Eliminar un documento
 * - POST action=bulkDelete - Eliminar múltiples documentos
 *
 * === CONCILIACIONES POS ===
 * - GET ?action=getConciliaciones - Lista de conciliaciones con filtros
 *     Filtros: fechaDesde, fechaHasta, estado, tienda, banco, limit, offset
 * - GET ?action=getConciliacionDetalle&id=XXX - Detalle con sublistas de banco/ventas
 * - POST action=deleteConciliacion&id=XXX - Eliminar y liberar movimientos
 */
functions.http('dashboardDataManager', async (req, res) => {
  const cors = require('cors')({ origin: true });
  return cors(req, res, async () => {
    try {
      const { method } = req;
      const action = req.query.action || req.body?.action;
      const { Firestore } = require('@google-cloud/firestore');
      const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

      const COLLECTIONS = ['banco', 'venta', 'pos', 'transacciones'];
      const EMPRESAS = [
        { id: 'empresa', nombre: 'Ferreplastic' },
        { id: 'p.norte', nombre: 'Pinco Norte' },
        { id: 'silvia', nombre: 'Silvia' },
        { id: 'ferre', nombre: 'Ferre' },
        { id: 'otro', nombre: 'Otro' }
      ];

      if (method === 'GET') {
        if (action === 'getStats') {
          const stats = { collections: {}, total: 0 };
          for (const col of COLLECTIONS) {
            const snapshot = await firestore.collection(col).count().get();
            stats.collections[col] = snapshot.data().count;
            stats.total += snapshot.data().count;
          }
          return res.json({ success: true, stats });
        }
        if (action === 'getData') {
          const { collection = 'banco', limit = 50, offset = 0, fechaDesde, fechaHasta, empresa } = req.query;
          if (!COLLECTIONS.includes(collection)) {
            return res.status(400).json({ error: 'Colección no válida' });
          }
          let query = firestore.collection(collection);
          if (fechaDesde) query = query.where('fecha', '>=', fechaDesde);
          if (fechaHasta) query = query.where('fecha', '<=', fechaHasta);
          if (empresa && empresa !== 'todos') query = query.where('org', '==', empresa);
          query = query.orderBy('fecha', 'desc').limit(parseInt(limit)).offset(parseInt(offset));
          const snapshot = await query.get();
          const data = [];
          snapshot.forEach(doc => data.push({ id: doc.id, ...doc.data() }));
          const totalSnap = await firestore.collection(collection).count().get();
          return res.json({ success: true, data, total: totalSnap.data().count });
        }
        if (action === 'getFilters') {
          const { collection = 'banco' } = req.query;
          const empresasSet = new Set(), tiposSet = new Set();
          const snap = await firestore.collection(collection).select('org', 'tipo_doc', 'tipo').limit(1000).get();
          snap.forEach(doc => {
            const d = doc.data();
            if (d.org) empresasSet.add(d.org);
            if (d.tipo_doc) tiposSet.add(d.tipo_doc);
            if (d.tipo) tiposSet.add(d.tipo);
          });
          return res.json({ success: true, filters: { empresas: [...empresasSet], tipos: [...tiposSet] }});
        }

        if (action === 'getLotes') {
          const { collection = 'venta' } = req.query;
          if (!COLLECTIONS.includes(collection)) {
            return res.status(400).json({ error: 'Colección no válida' });
          }
          const snapshot = await firestore.collection(collection)
            .select('lote', 'org', 'created_at', 'fecha', 'source_file', 'source_page', 'job_id')
            .orderBy('created_at', 'desc')
            .limit(5000)
            .get();

          // Agrupar por source_file (nombre real del archivo) en lugar de lote genérico
          const archivosMap = new Map();
          snapshot.forEach(doc => {
            const data = doc.data();
            // Priorizar source_file sobre lote para trazabilidad real
            const sourceFile = data.source_file || data.lote || 'sin_archivo';

            if (!archivosMap.has(sourceFile)) {
              archivosMap.set(sourceFile, {
                source_file: sourceFile,
                lote: data.lote || 'sin_lote', // Mantener lote para compatibilidad
                org: data.org || 'sin_asignar',
                count: 0,
                fechaMin: null,
                fechaMax: null,
                createdAt: data.created_at,
                job_id: data.job_id || null,
                pages: new Set() // Para PDFs: rastrear páginas únicas
              });
            }
            const info = archivosMap.get(sourceFile);
            info.count++;

            // Rastrear páginas para PDFs
            if (data.source_page) {
              info.pages.add(data.source_page);
            }

            if (data.fecha) {
              if (!info.fechaMin || data.fecha < info.fechaMin) info.fechaMin = data.fecha;
              if (!info.fechaMax || data.fecha > info.fechaMax) info.fechaMax = data.fecha;
            }
          });

          // Convertir Set de páginas a array y contar
          const archivos = Array.from(archivosMap.values())
            .map(a => ({
              ...a,
              totalPages: a.pages.size,
              pages: Array.from(a.pages).sort((x, y) => x - y)
            }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

          return res.json({ success: true, archivos, total: archivos.length, collection, empresas: EMPRESAS });
        }

        // Obtener registros de un archivo específico (con paginación por página)
        if (action === 'getRecordsByFile') {
          const { collection = 'venta', source_file, source_page } = req.query;
          if (!COLLECTIONS.includes(collection)) {
            return res.status(400).json({ error: 'Colección no válida' });
          }
          if (!source_file) {
            return res.status(400).json({ error: 'Se requiere source_file' });
          }

          let query = firestore.collection(collection).where('source_file', '==', source_file);
          if (source_page) {
            query = query.where('source_page', '==', parseInt(source_page));
          }

          const snapshot = await query.limit(500).get();
          const registros = [];
          snapshot.forEach(doc => {
            registros.push({ id: doc.id, ...doc.data() });
          });

          return res.json({
            success: true,
            registros,
            total: registros.length,
            source_file,
            source_page: source_page ? parseInt(source_page) : null
          });
        }

        // === CONCILIACIONES POS ===
        if (action === 'getConciliaciones') {
          const { fechaDesde, fechaHasta, estado, tienda, banco, limit = 50, offset = 0 } = req.query;
          let query = firestore.collection('pos_conciliaciones');

          // Filtros (aplicados en memoria por limitaciones de Firestore)
          const snapshot = await query.orderBy('fechaCreacion', 'desc').limit(500).get();
          let conciliaciones = [];

          snapshot.forEach(doc => {
            const data = doc.data();
            // Convertir timestamp a fecha string para filtros
            let fechaCreacion = null;
            if (data.fechaCreacion) {
              if (typeof data.fechaCreacion.toDate === 'function') {
                fechaCreacion = data.fechaCreacion.toDate().toISOString().split('T')[0];
              } else if (data.fechaCreacion._seconds) {
                fechaCreacion = new Date(data.fechaCreacion._seconds * 1000).toISOString().split('T')[0];
              }
            }

            // Aplicar filtros
            if (fechaDesde && fechaCreacion && fechaCreacion < fechaDesde) return;
            if (fechaHasta && fechaCreacion && fechaCreacion > fechaHasta) return;
            if (estado && estado !== 'todos' && data.estado !== estado) return;
            if (tienda && tienda !== 'todos') {
              const tiendas = data.detalles?.tiendasIncluidas || [];
              if (!tiendas.includes(tienda)) return;
            }
            if (banco && banco !== 'todos') {
              const bancos = data.detalles?.bancosIncluidos || [];
              if (!bancos.includes(banco)) return;
            }

            conciliaciones.push({
              id: doc.id,
              fechaCreacion,
              tipo: data.tipo,
              usuario: data.usuario,
              ventasDesde: data.ventasDesde,
              ventasHasta: data.ventasHasta,
              totalVentas: data.totalVentas,
              totalBanco: data.totalBanco,
              diferencia: data.diferencia,
              diferenciaPorcentaje: data.diferenciaPorcentaje,
              estado: data.estado,
              movimientosBloqueados: data.movimientosBloqueados || false,
              detalles: data.detalles,
              cantidadBanco: (data.bancoIds || []).length,
              cantidadVentas: (data.ventasIds || []).length
            });
          });

          // Paginación en memoria
          const total = conciliaciones.length;
          const paginadas = conciliaciones.slice(parseInt(offset), parseInt(offset) + parseInt(limit));

          // Obtener opciones de filtros
          const estadosSet = new Set();
          const tiendasSet = new Set();
          const bancosSet = new Set();
          snapshot.forEach(doc => {
            const d = doc.data();
            if (d.estado) estadosSet.add(d.estado);
            (d.detalles?.tiendasIncluidas || []).forEach(t => tiendasSet.add(t));
            (d.detalles?.bancosIncluidos || []).forEach(b => bancosSet.add(b));
          });

          return res.json({
            success: true,
            data: paginadas,
            total,
            filters: {
              estados: [...estadosSet],
              tiendas: [...tiendasSet],
              bancos: [...bancosSet]
            }
          });
        }

        if (action === 'getConciliacionDetalle') {
          const { id } = req.query;
          if (!id) {
            return res.status(400).json({ error: 'Se requiere id de conciliación' });
          }

          const doc = await firestore.collection('pos_conciliaciones').doc(id).get();
          if (!doc.exists) {
            return res.status(404).json({ error: 'Conciliación no encontrada' });
          }

          const data = doc.data();

          // Obtener detalles de movimientos bancarios
          const bancoDetalles = [];
          for (const bancoId of (data.bancoIds || [])) {
            const bancoDoc = await firestore.collection('banco').doc(bancoId).get();
            if (bancoDoc.exists) {
              const b = bancoDoc.data();
              bancoDetalles.push({
                id: bancoId,
                fecha: b.fecha,
                descripcion: b.descripcion,
                monto_bs: b.monto_bs || b.monto_orig,
                banco: b.banco
              });
            }
          }

          // Obtener detalles de ventas POS
          const ventasDetalles = [];
          for (const ventaId of (data.ventasIds || [])) {
            const ventaDoc = await firestore.collection('pos').doc(ventaId).get();
            if (ventaDoc.exists) {
              const v = ventaDoc.data();
              ventasDetalles.push({
                id: ventaId,
                fecha: v.fecha,
                lote: v.lote,
                monto_bs: v.monto_bs,
                org: v.org,
                tipo: v.tipo
              });
            }
          }

          return res.json({
            success: true,
            conciliacion: {
              id: doc.id,
              ...data,
              fechaCreacion: data.fechaCreacion?.toDate?.() || data.fechaCreacion
            },
            detalles: {
              banco: bancoDetalles,
              ventas: ventasDetalles
            }
          });
        }
      }
      if (method === 'POST') {
        if (action === 'update') {
          const { collection, id, updates } = req.body;
          if (!COLLECTIONS.includes(collection)) {
            return res.status(400).json({ error: 'Colección no válida' });
          }
          const allowed = ['org', 'tipo_doc', 'tipo', 'descripcion', 'banco', 'tienda'];
          const safe = {};
          for (const [k, v] of Object.entries(updates)) if (allowed.includes(k)) safe[k] = v;
          safe.updated_at = new Date().toISOString();
          await firestore.collection(collection).doc(id).update(safe);
          return res.json({ success: true });
        }
        if (action === 'delete') {
          const { collection, id } = req.body;
          if (!COLLECTIONS.includes(collection)) {
            return res.status(400).json({ error: 'Colección no válida' });
          }
          await firestore.collection(collection).doc(id).delete();
          return res.json({ success: true });
        }
        if (action === 'bulkDelete') {
          const { collection, ids } = req.body;
          if (!COLLECTIONS.includes(collection)) {
            return res.status(400).json({ error: 'Colección no válida' });
          }
          const batch = firestore.batch();
          ids.forEach(id => batch.delete(firestore.collection(collection).doc(id)));
          await batch.commit();
          return res.json({ success: true, count: ids.length });
        }
        if (action === 'bulkUpdate') {
          const { collection, ids, updates } = req.body;
          if (!COLLECTIONS.includes(collection)) {
            return res.status(400).json({ error: 'Colección no válida' });
          }
          const batch = firestore.batch();
          const allowed = ['org', 'tipo_doc'];
          const safe = {};
          for (const [k, v] of Object.entries(updates)) if (allowed.includes(k)) safe[k] = v;
          safe.updated_at = new Date().toISOString();
          ids.forEach(id => batch.update(firestore.collection(collection).doc(id), safe));
          await batch.commit();
          return res.json({ success: true, count: ids.length });
        }

        if (action === 'updateLote') {
          const { collection, lote, source_file, newOrg } = req.body;
          // Soportar tanto source_file (nuevo) como lote (legacy)
          const searchField = source_file ? 'source_file' : 'lote';
          const searchValue = source_file || lote;

          if (!collection || !searchValue || !newOrg) {
            return res.status(400).json({ error: 'Se requiere collection, (source_file o lote) y newOrg' });
          }
          if (!COLLECTIONS.includes(collection)) {
            return res.status(400).json({ error: 'Colección no válida' });
          }
          const validOrgs = EMPRESAS.map(e => e.id);
          if (!validOrgs.includes(newOrg)) {
            return res.status(400).json({ error: `Empresa no válida. Opciones: ${validOrgs.join(', ')}` });
          }
          const snapshot = await firestore.collection(collection).where(searchField, '==', searchValue).get();
          if (snapshot.empty) {
            return res.status(404).json({ error: `No se encontraron documentos con ${searchField}: ${searchValue}` });
          }
          const totalDocs = snapshot.size;
          const timestamp = new Date().toISOString();
          const BATCH_SIZE = 500;
          let processed = 0;
          const docs = snapshot.docs;
          for (let i = 0; i < docs.length; i += BATCH_SIZE) {
            const batch = firestore.batch();
            const chunk = docs.slice(i, i + BATCH_SIZE);
            for (const doc of chunk) {
              batch.update(doc.ref, { org: newOrg, updated_at: timestamp, updated_by: 'dashboard_lote_update' });
            }
            await batch.commit();
            processed += chunk.length;
          }
          return res.json({
            success: true,
            message: `Archivo actualizado: ${totalDocs} registros cambiados a empresa "${newOrg}"`,
            source_file: source_file || null,
            lote: lote || null,
            newOrg,
            count: totalDocs
          });
        }

        // === ELIMINAR CONCILIACIÓN (libera movimientos) ===
        if (action === 'deleteConciliacion') {
          const { id } = req.body;
          if (!id) {
            return res.status(400).json({ error: 'Se requiere id de conciliación' });
          }

          const docRef = firestore.collection('pos_conciliaciones').doc(id);
          const doc = await docRef.get();

          if (!doc.exists) {
            return res.status(404).json({ error: 'Conciliación no encontrada' });
          }

          const data = doc.data();
          let liberados = 0;

          // Si los movimientos estaban bloqueados, liberarlos
          if (data.movimientosBloqueados) {
            const batch = firestore.batch();

            // Liberar movimientos bancarios
            for (const bancoId of (data.bancoIds || [])) {
              const ref = firestore.collection('banco').doc(bancoId);
              batch.update(ref, {
                pos_conciliado: false,
                pos_conciliacion_id: null,
                pos_conciliado_at: null
              });
              liberados++;
            }

            // Liberar ventas POS
            for (const ventaId of (data.ventasIds || [])) {
              const ref = firestore.collection('pos').doc(ventaId);
              batch.update(ref, {
                pos_conciliado: false,
                pos_conciliacion_id: null,
                pos_conciliado_at: null
              });
              liberados++;
            }

            await batch.commit();
          }

          // Eliminar la conciliación
          await docRef.delete();

          return res.json({
            success: true,
            message: 'Conciliación eliminada',
            movimientosLiberados: liberados
          });
        }
      }
      return res.status(400).json({ error: 'Acción no válida' });
    } catch (error) {
      console.error('Error dashboardDataManager:', error);
      return res.status(500).json({ success: false, error: error.message });
    }
  });
});


// ==================== BCV RATE RECORDER ====================

/**
 * BCV Rate Recorder - HTTP endpoint
 * Para consultas manuales y testing
 * Endpoints:
 * - POST / - Registrar tasa ahora
 * - GET ?action=latest - Última tasa
 * - GET ?action=history - Historial
 * - GET ?action=getByDate&fecha=YYYY-MM-DD - Tasa por fecha
 */
functions.http('bcvRateRecorder', async (req, res) => {
  const bcvRecorder = require('./bcvRateRecorder');
  return bcvRecorder.httpHandler(req, res);
});

/**
 * BCV Rate Scheduler - Pub/Sub trigger
 * Ejecutado por Cloud Scheduler:
 * - 9:00 AM Venezuela (13:00 UTC)
 * - 4:30 PM Venezuela (20:30 UTC)
 */
functions.cloudEvent('bcvRateScheduler', async (cloudEvent) => {
  const bcvRecorder = require('./bcvRateRecorder');
  return bcvRecorder.pubsubHandler(cloudEvent);
});

// ==================== LOG ====================
logger.info('🚀 Sistema ETL inicializado con arquitectura ASYNC (Pipeline de Workers)');
logger.info('📋 Endpoints disponibles:');
logger.info('   - POST /async - Upload asíncrono');
logger.info('   - GET /status/:jobId - Estado de job');
logger.info('🔧 Workers registrados: fileProcessor, pageProcessor, dataAggregator, firestoreInserter, classificationWorker, finalizer, driveUploader');
