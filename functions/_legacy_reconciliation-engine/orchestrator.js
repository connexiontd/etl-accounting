/**
 * ORQUESTADOR DE CONCILIACIÓN POR ETAPAS
 * Sistema de Conciliación Inteligente y Adaptable
 *
 * Implementa las 7 etapas de conciliación de forma secuencial y excluyente
 */

const { BigQuery } = require('@google-cloud/bigquery');
const { v4: uuidv4 } = require('uuid');
const { calcularScoreMultidimensional, evaluarScore } = require('./scoring');
const { detectarMejoras, filtrarMejoras } = require('./improvement-detector');
const { aplicarMejoras } = require('./re-associator');

const bigquery = new BigQuery();
const DATASET = 'empresa_accounting';

/**
 * Configuración de las 7 etapas de conciliación
 */
const ETAPAS_CONCILIACION = [
  {
    numero: 1,
    nombre: 'Diferencia ±0.5 Bs',
    tolerancia_bs: 0.5,
    score_minimo: 0.90,
    auto_aprobar: true
  },
  {
    numero: 2,
    nombre: 'Diferencia ±1 Bs',
    tolerancia_bs: 1.0,
    score_minimo: 0.85,
    auto_aprobar: true
  },
  {
    numero: 3,
    nombre: 'Diferencia ±2 Bs',
    tolerancia_bs: 2.0,
    score_minimo: 0.80,
    auto_aprobar: true
  },
  {
    numero: 4,
    nombre: 'Diferencia ±10 Bs',
    tolerancia_bs: 10.0,
    score_minimo: 0.75,
    auto_aprobar: true
  },
  {
    numero: 5,
    nombre: 'Diferencia ±20 Bs',
    tolerancia_bs: 20.0,
    score_minimo: 0.70,
    auto_aprobar: false // Requiere revisión
  },
  {
    numero: 6,
    nombre: 'POS con 10% tolerancia',
    tolerancia_porcentaje: 0.10,
    score_minimo: 0.65,
    auto_aprobar: false,
    solo_pos: true
  },
  {
    numero: 7,
    nombre: 'Análisis con IA',
    usar_ia: true,
    score_minimo: 0.60,
    auto_aprobar: false
  }
];

/**
 * Obtiene ventas pendientes de conciliación
 */
async function obtenerVentasPendientes(fecha, store) {
  const query = `
    SELECT
      *,
      CAST(monto_bs AS FLOAT64) as monto_normalizado_bs,
      CAST(monto_usd AS FLOAT64) as monto_normalizado_usd,
      DATE(fecha) as fecha_normalizada
    FROM \`${DATASET}.venta_backup\`
    WHERE backup_date = @fecha
      AND org = @store
      AND (estado_reconciliacion IS NULL OR estado_reconciliacion = 'pendiente')
    ORDER BY monto_bs DESC
  `;

  const [rows] = await bigquery.query({
    query,
    params: { fecha, store },
    location: 'us-central1'
  });

  return rows;
}

/**
 * Obtiene movimientos bancarios pendientes
 */
async function obtenerMovimientosPendientes(fecha, store) {
  const query = `
    SELECT
      *,
      CAST(monto_bs AS FLOAT64) as monto_normalizado_bs,
      CAST(monto_usd AS FLOAT64) as monto_normalizado_usd,
      DATE(fecha) as fecha_normalizada
    FROM \`${DATASET}.banco_backup\`
    WHERE backup_date = @fecha
      AND org = @store
      AND (estado_reconciliacion IS NULL OR estado_reconciliacion = 'pendiente')
      AND (es_transferencia_interna IS NULL OR es_transferencia_interna = FALSE)
      AND (es_comision IS NULL OR es_comision = FALSE)
      AND (es_gasto_no_operacional IS NULL OR es_gasto_no_operacional = FALSE)
    ORDER BY monto_bs DESC
  `;

  const [rows] = await bigquery.query({
    query,
    params: { fecha, store },
    location: 'us-central1'
  });

  return rows;
}

/**
 * Filtra candidatos por tolerancia de monto
 */
function filtrarPorTolerancia(venta, movimientos, etapa) {
  return movimientos.filter(mov => {
    const montoBs = parseFloat(venta.monto_bs || venta.monto_normalizado_bs || 0);
    const montoMovBs = parseFloat(mov.monto_bs || mov.monto_normalizado_bs || 0);
    const diferencia = Math.abs(montoBs - montoMovBs);

    // Etapa con tolerancia en Bs
    if (etapa.tolerancia_bs) {
      return diferencia <= etapa.tolerancia_bs;
    }

    // Etapa POS con tolerancia porcentual
    if (etapa.tolerancia_porcentaje) {
      const tolerancia = montoBs * etapa.tolerancia_porcentaje;
      return diferencia <= tolerancia;
    }

    return true; // Sin filtro de monto (ej: etapa IA)
  });
}

/**
 * Concilia una etapa específica
 */
async function conciliarEtapa(etapa, ventas, movimientos, executionId, eventEmitter) {
  console.log(`\n[ETAPA ${etapa.numero}] ${etapa.nombre}`);
  console.log(`[ETAPA ${etapa.numero}] Ventas disponibles: ${ventas.length}`);
  console.log(`[ETAPA ${etapa.numero}] Movimientos disponibles: ${movimientos.length}`);

  // Emitir evento: etapa iniciada
  if (eventEmitter) {
    eventEmitter.emit('stage_started', {
      stage: etapa.numero,
      name: etapa.nombre
    });
  }

  const matches = [];
  let contador = 0;

  for (const venta of ventas) {
    // Filtro especial: Solo POS en etapa 6
    if (etapa.solo_pos) {
      const metodoPOS = /pos|punto.*venta|tdd|tdc/i.test(venta.metodo_declarado || venta.type || '');
      if (!metodoPOS) continue;
    }

    // Filtrar movimientos por tolerancia
    const candidatos = filtrarPorTolerancia(venta, movimientos, etapa);

    if (candidatos.length === 0) continue;

    // Calcular scores para todos los candidatos
    const scoresConCandidatos = candidatos.map(mov => ({
      movimiento: mov,
      score: calcularScoreMultidimensional(venta, mov)
    }));

    // Ordenar por score descendente
    scoresConCandidatos.sort((a, b) => b.score.total - a.score.total);

    // Mejor candidato
    const mejor = scoresConCandidatos[0];

    // Verificar si cumple score mínimo
    if (mejor.score.total < etapa.score_minimo) {
      continue;
    }

    // Evaluar si se debe auto-aprobar
    const evaluacion = evaluarScore(mejor.score.total);

    // Si requiere revisión y la etapa no auto-aprueba, marcarlo
    const requiereRevision = !etapa.auto_aprobar || evaluacion.requiresReview;

    matches.push({
      venta_id: venta.uuid_ve || venta.row_number,
      movimiento_id: mejor.movimiento.uuid || mejor.movimiento.row_number,
      score: mejor.score.total,
      method: `etapa_${etapa.numero}`,
      estado: requiereRevision ? 'revision_manual' : 'conciliado',
      confidence: mejor.score.total,
      desglose: mejor.score.desglose,
      requiere_revision_manual: requiereRevision,
      razon: requiereRevision
        ? `Score ${(mejor.score.total * 100).toFixed(1)}% requiere revisión`
        : `Conciliado automáticamente (Score ${(mejor.score.total * 100).toFixed(1)}%)`
    });

    contador++;

    // Emitir evento cada 10 matches
    if (eventEmitter && contador % 10 === 0) {
      eventEmitter.emit('match_found', {
        stage: etapa.numero,
        count: contador,
        total: ventas.length
      });
    }
  }

  console.log(`[ETAPA ${etapa.numero}] Matches encontrados: ${matches.length}`);

  // Emitir evento: etapa completada
  if (eventEmitter) {
    eventEmitter.emit('stage_completed', {
      stage: etapa.numero,
      matches: matches.length
    });
  }

  return matches;
}

/**
 * Guarda una asociación en BigQuery
 */
async function guardarAsociacion(match, executionId) {
  const asociacionId = uuidv4();

  const query = `
    INSERT INTO \`${DATASET}.conciliaciones\`
    (id, execution_id, movimiento_id, registros_asociados, tipo, confidence, method, estado, razon, created_at)
    VALUES
    (@id, @execution_id, @movimiento_id, @registros_asociados, @tipo, @confidence, @method, @estado, @razon, CURRENT_TIMESTAMP())
  `;

  await bigquery.query({
    query,
    params: {
      id: asociacionId,
      execution_id: executionId,
      movimiento_id: match.movimiento_id,
      registros_asociados: [match.venta_id],
      tipo: 'conciliacion_automatica',
      confidence: match.confidence,
      method: match.method,
      estado: match.estado,
      razon: match.razon
    },
    location: 'us-central1'
  });

  return asociacionId;
}

/**
 * Marca venta como conciliada
 */
async function marcarVentaConciliada(ventaId, movimientoId, executionId, asociacionId, estado) {
  const query = `
    UPDATE \`${DATASET}.venta_backup\`
    SET
      estado_reconciliacion = @estado,
      locked_at = CURRENT_TIMESTAMP(),
      locked_by_execution = @execution_id,
      reconciliacion_id = @asociacion_id,
      reconciliacion_execution_id = @execution_id
    WHERE uuid_ve = @venta_id OR CAST(row_number AS STRING) = @venta_id
  `;

  await bigquery.query({
    query,
    params: {
      venta_id: ventaId,
      estado: estado,
      execution_id: executionId,
      asociacion_id: asociacionId
    },
    location: 'us-central1'
  });
}

/**
 * Marca movimiento como conciliado
 */
async function marcarMovimientoConciliado(movimientoId, ventaId, executionId, asociacionId, estado) {
  const query = `
    UPDATE \`${DATASET}.banco_backup\`
    SET
      estado_reconciliacion = @estado,
      locked_at = CURRENT_TIMESTAMP(),
      locked_by_execution = @execution_id,
      reconciliacion_id = @asociacion_id,
      reconciliacion_execution_id = @execution_id
    WHERE uuid = @movimiento_id OR CAST(row_number AS STRING) = @movimiento_id
  `;

  await bigquery.query({
    query,
    params: {
      movimiento_id: movimientoId,
      estado: estado,
      execution_id: executionId,
      asociacion_id: asociacionId
    },
    location: 'us-central1'
  });
}

/**
 * Aplica los matches encontrados (guarda asociaciones)
 */
async function aplicarMatches(matches, executionId) {
  console.log(`\n[ORCHESTRATOR] Aplicando ${matches.length} asociaciones...`);

  let exitosas = 0;
  let fallidas = 0;

  for (const match of matches) {
    try {
      // 1. Guardar asociación
      const asociacionId = await guardarAsociacion(match, executionId);

      // 2. Marcar venta como conciliada
      await marcarVentaConciliada(
        match.venta_id,
        match.movimiento_id,
        executionId,
        asociacionId,
        match.estado
      );

      // 3. Marcar movimiento como conciliado
      await marcarMovimientoConciliado(
        match.movimiento_id,
        match.venta_id,
        executionId,
        asociacionId,
        match.estado
      );

      exitosas++;

    } catch (error) {
      console.error(`[ORCHESTRATOR] Error aplicando match:`, error);
      fallidas++;
    }
  }

  console.log(`[ORCHESTRATOR] Asociaciones aplicadas: ${exitosas} exitosas, ${fallidas} fallidas`);

  return { exitosas, fallidas };
}

/**
 * Elimina registros ya conciliados de las listas
 */
function eliminarConciliados(ventas, movimientos, matchesAplicados) {
  const ventasIds = new Set(matchesAplicados.map(m => m.venta_id));
  const movimientosIds = new Set(matchesAplicados.map(m => m.movimiento_id));

  return {
    ventas: ventas.filter(v => !ventasIds.has(v.uuid_ve || v.row_number)),
    movimientos: movimientos.filter(m => !movimientosIds.has(m.uuid || m.row_number))
  };
}

/**
 * Proceso principal de conciliación por etapas
 */
async function conciliarPorEtapas(fecha, store, executionId, eventEmitter = null) {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`INICIANDO CONCILIACIÓN POR ETAPAS`);
  console.log(`Fecha: ${fecha}, Store: ${store}, Execution: ${executionId}`);
  console.log(`${'='.repeat(80)}`);

  const startTime = Date.now();
  const resultados = {
    execution_id: executionId,
    fecha_conciliacion: fecha,
    store: store,
    etapas: [],
    total_matches: 0,
    total_requieren_revision: 0,
    mejoras_aplicadas: 0,
    duracion_segundos: 0
  };

  try {
    // 1. Obtener datos pendientes
    let ventas = await obtenerVentasPendientes(fecha, store);
    let movimientos = await obtenerMovimientosPendientes(fecha, store);

    console.log(`\n[ORCHESTRATOR] Datos iniciales:`);
    console.log(`  - Ventas pendientes: ${ventas.length}`);
    console.log(`  - Movimientos pendientes: ${movimientos.length}`);

    // 2. Conciliar etapa por etapa (EXCLUYENTE)
    for (const etapa of ETAPAS_CONCILIACION) {
      if (ventas.length === 0 || movimientos.length === 0) {
        console.log(`[ETAPA ${etapa.numero}] Sin registros pendientes, saltando...`);
        continue;
      }

      // Conciliar etapa
      const matches = await conciliarEtapa(etapa, ventas, movimientos, executionId, eventEmitter);

      if (matches.length > 0) {
        // Aplicar matches
        const resultado = await aplicarMatches(matches, executionId);

        // Eliminar conciliados de las listas (EXCLUYENTE)
        const actualizado = eliminarConciliados(ventas, movimientos, matches);
        ventas = actualizado.ventas;
        movimientos = actualizado.movimientos;

        // Registrar estadísticas
        resultados.etapas.push({
          numero: etapa.numero,
          nombre: etapa.nombre,
          matches: matches.length,
          exitosas: resultado.exitosas,
          fallidas: resultado.fallidas,
          requieren_revision: matches.filter(m => m.requiere_revision_manual).length
        });

        resultados.total_matches += resultado.exitosas;
        resultados.total_requieren_revision += matches.filter(m => m.requiere_revision_manual).length;
      }
    }

    // 3. Detectar y aplicar mejoras
    console.log(`\n[ORCHESTRATOR] Detectando mejoras en asociaciones...`);
    const mejoras = await detectarMejoras(fecha, store, executionId);
    const mejorasFiltradas = filtrarMejoras(mejoras);

    if (mejorasFiltradas.length > 0) {
      console.log(`[ORCHESTRATOR] Aplicando ${mejorasFiltradas.length} mejoras...`);
      const resultadoMejoras = await aplicarMejoras(mejorasFiltradas);
      resultados.mejoras_aplicadas = resultadoMejoras.exitosas;
    }

    // 4. Calcular duración
    resultados.duracion_segundos = Math.floor((Date.now() - startTime) / 1000);
    resultados.total_pendientes = ventas.length + movimientos.length;

    console.log(`\n${'='.repeat(80)}`);
    console.log(`CONCILIACIÓN COMPLETADA`);
    console.log(`Duración: ${resultados.duracion_segundos}s`);
    console.log(`Total conciliado: ${resultados.total_matches}`);
    console.log(`Requieren revisión: ${resultados.total_requieren_revision}`);
    console.log(`Mejoras aplicadas: ${resultados.mejoras_aplicadas}`);
    console.log(`Pendientes: ${resultados.total_pendientes}`);
    console.log(`${'='.repeat(80)}`);

    // Emitir evento: completado
    if (eventEmitter) {
      eventEmitter.emit('completed', resultados);
    }

    return resultados;

  } catch (error) {
    console.error(`[ORCHESTRATOR] Error en conciliación:`, error);

    // Emitir evento: error
    if (eventEmitter) {
      eventEmitter.emit('error', { message: error.message });
    }

    throw error;
  }
}

module.exports = {
  conciliarPorEtapas,
  ETAPAS_CONCILIACION,
  obtenerVentasPendientes,
  obtenerMovimientosPendientes
};
