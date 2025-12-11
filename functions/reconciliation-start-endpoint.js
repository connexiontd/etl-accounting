/**
 * ENDPOINT: /api/reconciliation/start
 *
 * Inicia el proceso de conciliación automática para una fecha/tienda específica.
 * Retorna un execution_id y URL para conectar SSE y recibir progreso en tiempo real.
 *
 * MIGRADO: 2025-12-02 - De BigQuery a Firestore
 *
 * MÉTODOS: POST
 *
 * BODY:
 * {
 *   "fecha": "2025-11-27",
 *   "store": "P.Norte",
 *   "auto_aprobar": true
 * }
 *
 * RESPONSE:
 * {
 *   "success": true,
 *   "execution_id": "uuid-v4",
 *   "sse_url": "/api/reconciliation/progress/{execution_id}",
 *   "mensaje": "Conciliación iniciada exitosamente"
 * }
 */

const { v4: uuidv4 } = require('uuid');
const firestoreService = require('./services/firestoreService');
const reconciliationStages = require('./services/reconciliationStages');
const { EventEmitter } = require('events');

// Almacenamiento en memoria para SSE connections y event emitters
// En producción, usar Redis o similar
const activeExecutions = new Map();

/**
 * Verifica si hay datos disponibles para conciliar usando Firestore
 */
async function verificarDatosDisponibles(fecha, store) {
  try {
    await firestoreService.initialize();
    const db = firestoreService.getDb();

    // Query ventas pendientes
    let ventasQuery = db.collection('venta')
      .where('fecha', '==', fecha);

    if (store) {
      ventasQuery = ventasQuery.where('org', '==', store.toLowerCase());
    }

    const ventasSnapshot = await ventasQuery.get();
    const ventasPendientes = ventasSnapshot.size;

    // Query movimientos bancarios pendientes
    let movimientosQuery = db.collection('banco')
      .where('fecha', '==', fecha);

    if (store) {
      // Note: Firestore doesn't filter by store for banco as it's multi-org
    }

    const movimientosSnapshot = await movimientosQuery.get();
    const movimientosPendientes = movimientosSnapshot.size;

    // Query última conciliación
    let conciliacionesQuery = db.collection('conciliaciones')
      .where('fecha', '==', fecha)
      .orderBy('timestamp_conciliacion', 'desc')
      .limit(1);

    if (store) {
      conciliacionesQuery = conciliacionesQuery.where('store', '==', store.toLowerCase());
    }

    const conciliacionesSnapshot = await conciliacionesQuery.get();
    let ultimaConciliacion = null;
    if (!conciliacionesSnapshot.empty) {
      const doc = conciliacionesSnapshot.docs[0];
      const data = doc.data();
      ultimaConciliacion = data.timestamp_conciliacion?.toDate?.() || data.timestamp_conciliacion;
    }

    return {
      tiene_datos: ventasPendientes > 0 && movimientosPendientes > 0,
      ventas_pendientes: ventasPendientes,
      movimientos_pendientes: movimientosPendientes,
      ultima_conciliacion: ultimaConciliacion
    };

  } catch (error) {
    console.error('[CHECK-AVAILABILITY] Error:', error);
    throw new Error(`Error verificando datos: ${error.message}`);
  }
}

/**
 * Endpoint para verificar disponibilidad de datos
 */
async function checkAvailability(req, res) {
  try {
    const { fecha, store } = req.body;

    if (!fecha || !store) {
      return res.status(400).json({
        error: 'Faltan parámetros: fecha y store son requeridos'
      });
    }

    const disponibilidad = await verificarDatosDisponibles(fecha, store);

    return res.status(200).json(disponibilidad);

  } catch (error) {
    console.error('[CHECK-AVAILABILITY] Error:', error);
    return res.status(500).json({
      error: error.message
    });
  }
}

/**
 * Endpoint principal para iniciar conciliación
 */
async function startReconciliation(req, res) {
  try {
    const { fecha, store, auto_aprobar = true } = req.body;

    // Validación
    if (!fecha || !store) {
      return res.status(400).json({
        error: 'Faltan parámetros: fecha y store son requeridos'
      });
    }

    // Validar formato de fecha
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      return res.status(400).json({
        error: 'Formato de fecha inválido. Use YYYY-MM-DD'
      });
    }

    // Verificar que no haya una ejecución activa para esta fecha/tienda
    const executionKey = `${fecha}_${store}`;
    if (activeExecutions.has(executionKey)) {
      const existing = activeExecutions.get(executionKey);
      if (existing.status === 'running') {
        return res.status(409).json({
          error: 'Ya hay una conciliación en progreso para esta fecha/tienda',
          execution_id: existing.execution_id
        });
      }
    }

    // Verificar datos disponibles
    const disponibilidad = await verificarDatosDisponibles(fecha, store);
    if (!disponibilidad.tiene_datos) {
      return res.status(400).json({
        error: 'No hay datos disponibles para conciliar',
        detalles: disponibilidad
      });
    }

    // Generar execution_id único
    const executionId = uuidv4();

    // Crear EventEmitter para SSE
    const eventEmitter = new EventEmitter();

    // Guardar en memoria
    activeExecutions.set(executionKey, {
      execution_id: executionId,
      fecha,
      store,
      status: 'running',
      started_at: new Date().toISOString(),
      event_emitter: eventEmitter,
      sse_clients: []
    });

    console.log(`[START-RECONCILIATION] Iniciando conciliación: ${executionId}`);
    console.log(`[START-RECONCILIATION] Fecha: ${fecha}, Store: ${store}`);
    console.log(`[START-RECONCILIATION] Ventas: ${disponibilidad.ventas_pendientes}, Movimientos: ${disponibilidad.movimientos_pendientes}`);

    // Responder inmediatamente
    res.status(200).json({
      success: true,
      execution_id: executionId,
      sse_url: `/api/reconciliation/progress/${executionId}`,
      mensaje: 'Conciliación iniciada exitosamente',
      datos_disponibles: disponibilidad
    });

    // Ejecutar conciliación en background
    executeConciliationInBackground(executionId, fecha, store, auto_aprobar, eventEmitter, executionKey);

  } catch (error) {
    console.error('[START-RECONCILIATION] Error:', error);
    return res.status(500).json({
      error: error.message
    });
  }
}

/**
 * Ejecuta la conciliación en segundo plano usando Firestore
 */
async function executeConciliationInBackground(executionId, fecha, store, auto_aprobar, eventEmitter, executionKey) {
  let matchesEncontrados = 0;

  try {
    // Emitir evento de inicio
    eventEmitter.emit('progress', {
      type: 'started',
      execution_id: executionId,
      fecha,
      store,
      timestamp: new Date().toISOString()
    });

    await firestoreService.initialize();
    const db = firestoreService.getDb();

    // Cargar datos desde Firestore
    console.log(`[EXECUTE-BACKGROUND] Cargando datos de Firestore para ${fecha}/${store}...`);

    // Cargar ventas
    let ventasQuery = db.collection('venta')
      .where('fecha', '==', fecha);
    if (store) {
      ventasQuery = ventasQuery.where('org', '==', store.toLowerCase());
    }
    const ventasSnapshot = await ventasQuery.get();
    const ventas = [];
    ventasSnapshot.forEach(doc => {
      ventas.push({ uuid: doc.id, ...doc.data() });
    });

    // Cargar movimientos bancarios
    let movimientosQuery = db.collection('banco')
      .where('fecha', '==', fecha);
    const movimientosSnapshot = await movimientosQuery.get();
    const movimientosBanco = [];
    movimientosSnapshot.forEach(doc => {
      movimientosBanco.push({ uuid: doc.id, ...doc.data() });
    });

    console.log(`[EXECUTE-BACKGROUND] Cargados: ${ventas.length} ventas, ${movimientosBanco.length} movimientos`);

    // Callback de progreso para SSE
    const progressCallback = async (data) => {
      eventEmitter.emit('progress', {
        type: 'progress',
        execution_id: executionId,
        ...data,
        matches_encontrados: matchesEncontrados,
        timestamp: new Date().toISOString()
      });
    };

    // Ejecutar conciliación por etapas
    const resultados = await reconciliationStages.reconcileAllStages(
      ventas,
      movimientosBanco,
      progressCallback
    );

    matchesEncontrados = resultados.totalMatches;

    // Guardar resultados en Firestore si auto_aprobar está activo
    if (auto_aprobar && resultados.stages) {
      console.log(`[EXECUTE-BACKGROUND] Guardando ${matchesEncontrados} matches en Firestore...`);

      const batch = db.batch();
      let batchCount = 0;

      for (const stage of resultados.stages) {
        for (const match of stage.matchDetails || []) {
          // Actualizar movimiento bancario con la asociación
          if (match.movimiento?.uuid) {
            const bancoRef = db.collection('banco').doc(match.movimiento.uuid);
            batch.update(bancoRef, {
              asociaciones: [{
                tabla: 'venta',
                doc_id: match.venta?.uuid,
                tipo_asociacion: 'automatica',
                nivel_confianza: match.score,
                metodo_matching: `etapa_${match.etapa}`,
                motivo: match.nombreEtapa,
                diferencia: match.diferencia,
                detalles: {
                  descripcion: match.venta?.descripcion,
                  factura: match.venta?.num_factura,
                  monto_bs: match.venta?.monto_bs
                }
              }],
              updated_at: new Date()
            });
            batchCount++;
          }

          // Commit batch cada 500 operaciones
          if (batchCount >= 500) {
            await batch.commit();
            batchCount = 0;
          }
        }
      }

      // Commit remaining operations
      if (batchCount > 0) {
        await batch.commit();
      }

      // Guardar registro de conciliación
      await db.collection('conciliaciones').add({
        execution_id: executionId,
        fecha,
        store: store?.toLowerCase(),
        timestamp_conciliacion: new Date(),
        total_matches: matchesEncontrados,
        ventas_procesadas: ventas.length,
        movimientos_procesados: movimientosBanco.length,
        ventas_pendientes: resultados.ventasPendientes?.length || 0,
        movimientos_pendientes: resultados.movimientosPendientes?.length || 0,
        tasa_conciliacion: resultados.summary?.tasaConciliacion,
        etapas: resultados.stages?.map(s => ({
          id: s.id,
          name: s.name,
          matches: s.matches
        }))
      });
    }

    // Emitir evento de finalización
    eventEmitter.emit('progress', {
      type: 'completed',
      execution_id: executionId,
      resultados: {
        totalMatches: matchesEncontrados,
        ventasPendientes: resultados.ventasPendientes?.length || 0,
        movimientosPendientes: resultados.movimientosPendientes?.length || 0,
        tasaConciliacion: resultados.summary?.tasaConciliacion
      },
      timestamp: new Date().toISOString()
    });

    // Actualizar estado
    const execution = activeExecutions.get(executionKey);
    if (execution) {
      execution.status = 'completed';
      execution.completed_at = new Date().toISOString();
      execution.resultados = resultados;
    }

    console.log(`[EXECUTE-BACKGROUND] Conciliación completada: ${executionId}`);

    // Limpiar después de 5 minutos
    setTimeout(() => {
      activeExecutions.delete(executionKey);
      console.log(`[EXECUTE-BACKGROUND] Limpieza de ejecución: ${executionId}`);
    }, 5 * 60 * 1000);

  } catch (error) {
    console.error(`[EXECUTE-BACKGROUND] Error en conciliación ${executionId}:`, error);

    // Emitir evento de error
    eventEmitter.emit('progress', {
      type: 'error',
      execution_id: executionId,
      error: error.message,
      timestamp: new Date().toISOString()
    });

    // Actualizar estado
    const execution = activeExecutions.get(executionKey);
    if (execution) {
      execution.status = 'failed';
      execution.completed_at = new Date().toISOString();
      execution.error = error.message;
    }
  }
}

/**
 * Endpoint SSE para recibir progreso en tiempo real
 */
function progressStream(req, res) {
  const { executionId } = req.params;

  // Buscar la ejecución
  let execution = null;
  for (const [key, exec] of activeExecutions.entries()) {
    if (exec.execution_id === executionId) {
      execution = exec;
      break;
    }
  }

  if (!execution) {
    return res.status(404).json({
      error: 'Ejecución no encontrada'
    });
  }

  // Configurar SSE
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*'
  });

  // Enviar evento inicial
  res.write(`data: ${JSON.stringify({
    type: 'connected',
    execution_id: executionId,
    status: execution.status
  })}\n\n`);

  // Listener para eventos de progreso
  const progressListener = (data) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  execution.event_emitter.on('progress', progressListener);
  execution.sse_clients.push(res);

  console.log(`[SSE] Cliente conectado: ${executionId}, Total clientes: ${execution.sse_clients.length}`);

  // Cleanup cuando el cliente se desconecta
  req.on('close', () => {
    execution.event_emitter.removeListener('progress', progressListener);
    const index = execution.sse_clients.indexOf(res);
    if (index > -1) {
      execution.sse_clients.splice(index, 1);
    }
    console.log(`[SSE] Cliente desconectado: ${executionId}, Clientes restantes: ${execution.sse_clients.length}`);
  });
}

/**
 * Endpoint para obtener estado de una ejecución
 */
function getExecutionStatus(req, res) {
  const { executionId } = req.params;

  let execution = null;
  for (const [key, exec] of activeExecutions.entries()) {
    if (exec.execution_id === executionId) {
      execution = exec;
      break;
    }
  }

  if (!execution) {
    return res.status(404).json({
      error: 'Ejecución no encontrada'
    });
  }

  return res.status(200).json({
    execution_id: execution.execution_id,
    fecha: execution.fecha,
    store: execution.store,
    status: execution.status,
    started_at: execution.started_at,
    completed_at: execution.completed_at,
    resultados: execution.resultados,
    error: execution.error
  });
}

module.exports = {
  startReconciliation,
  checkAvailability,
  progressStream,
  getExecutionStatus,

  // Para testing
  activeExecutions,
  verificarDatosDisponibles
};
