/**
 * DETECTOR DE MEJORAS EN ASOCIACIONES
 * Sistema de Conciliación Inteligente y Adaptable
 *
 * Detecta cuando nuevos registros tienen mejor score que asociaciones existentes
 * Implementa lógica de "como lo haría una persona normal"
 */

const { calcularScoreMultidimensional } = require('./scoring');
const { BigQuery } = require('@google-cloud/bigquery');

const bigquery = new BigQuery();
const DATASET = 'empresa_accounting';

/**
 * Obtiene todas las ventas (pendientes y conciliadas) para una fecha/tienda
 * @param {Date} fecha - Fecha de conciliación
 * @param {string} store - Tienda/organización
 * @returns {Promise<Object>} { pendientes, conciliadas }
 */
async function obtenerVentas(fecha, store) {
  const query = `
    SELECT
      *,
      CAST(monto_bs AS FLOAT64) as monto_normalizado_bs,
      CAST(monto_usd AS FLOAT64) as monto_normalizado_usd,
      DATE(fecha) as fecha_normalizada
    FROM \`${DATASET}.venta_backup\`
    WHERE backup_date = @fecha
      AND org = @store
    ORDER BY estado_reconciliacion, fecha
  `;

  const options = {
    query,
    params: { fecha: fecha, store: store },
    location: 'us-central1'
  };

  const [rows] = await bigquery.query(options);

  return {
    pendientes: rows.filter(r => r.estado_reconciliacion === 'pendiente'),
    conciliadas: rows.filter(r => r.estado_reconciliacion === 'conciliado')
  };
}

/**
 * Obtiene todos los movimientos bancarios (pendientes y conciliados)
 * @param {Date} fecha - Fecha de conciliación
 * @param {string} store - Tienda/organización
 * @returns {Promise<Object>} { pendientes, conciliados }
 */
async function obtenerMovimientos(fecha, store) {
  const query = `
    SELECT
      *,
      CAST(monto_bs AS FLOAT64) as monto_normalizado_bs,
      CAST(monto_usd AS FLOAT64) as monto_normalizado_usd,
      DATE(fecha) as fecha_normalizada
    FROM \`${DATASET}.banco_backup\`
    WHERE backup_date = @fecha
      AND org = @store
      AND es_transferencia_interna = FALSE
      AND es_comision = FALSE
      AND es_gasto_no_operacional = FALSE
    ORDER BY estado_reconciliacion, fecha
  `;

  const options = {
    query,
    params: { fecha: fecha, store: store },
    location: 'us-central1'
  };

  const [rows] = await bigquery.query(options);

  return {
    pendientes: rows.filter(r => r.estado_reconciliacion === 'pendiente'),
    conciliados: rows.filter(r => r.estado_reconciliacion === 'conciliado')
  };
}

/**
 * Obtiene la asociación existente para un movimiento conciliado
 * @param {string} movimientoId - ID del movimiento bancario
 * @returns {Promise<Object|null>} Asociación o null
 */
async function obtenerAsociacionExistente(movimientoId) {
  const query = `
    SELECT *
    FROM \`${DATASET}.conciliaciones\`
    WHERE movimiento_id = @movimiento_id
      AND estado IN ('conciliado', 'revision_manual')
      AND (superseded_at IS NULL OR superseded_at < TIMESTAMP('2000-01-01'))
    ORDER BY created_at DESC
    LIMIT 1
  `;

  const options = {
    query,
    params: { movimiento_id: movimientoId },
    location: 'us-central1'
  };

  const [rows] = await bigquery.query(options);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Obtiene la venta asociada a una conciliación
 * @param {string} ventaId - ID de la venta
 * @returns {Promise<Object|null>} Venta o null
 */
async function obtenerVenta(ventaId) {
  const query = `
    SELECT *,
      CAST(monto_bs AS FLOAT64) as monto_normalizado_bs,
      CAST(monto_usd AS FLOAT64) as monto_normalizado_usd
    FROM \`${DATASET}.venta_backup\`
    WHERE uuid_ve = @venta_id
    LIMIT 1
  `;

  const options = {
    query,
    params: { venta_id: ventaId },
    location: 'us-central1'
  };

  const [rows] = await bigquery.query(options);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Calcula el umbral de mejora requerido según la confianza anterior
 * @param {number} scoreAnterior - Score de la asociación anterior (0-1)
 * @returns {number} Umbral requerido (0-1)
 */
function calcularUmbralMejora(scoreAnterior) {
  // Si el score anterior era bajo, ser más permisivo
  if (scoreAnterior < 0.75) {
    return 0.05; // 5% de mejora
  }

  // Si el score anterior era alto, ser más conservador
  return 0.10; // 10% de mejora
}

/**
 * Detecta posibles mejoras comparando ventas pendientes con movimientos conciliados
 * @param {Date} fecha - Fecha de conciliación
 * @param {string} store - Tienda
 * @param {string} executionId - ID de ejecución
 * @returns {Promise<Array>} Lista de mejoras detectadas
 */
async function detectarMejoras(fecha, store, executionId) {
  console.log(`[MEJORAS] Detectando mejoras para ${store} en ${fecha}`);

  const { pendientes: ventasPendientes, conciliadas: ventasConciliadas } = await obtenerVentas(fecha, store);
  const { pendientes: movimientosPendientes, conciliados: movimientosConciliados } = await obtenerMovimientos(fecha, store);

  const mejoras = [];

  console.log(`[MEJORAS] Evaluando ${ventasPendientes.length} ventas pendientes contra ${movimientosConciliados.length} movimientos conciliados`);

  // ESCENARIO 1: Ventas pendientes pueden tener mejor match con movimientos YA conciliados
  for (const venta of ventasPendientes) {
    for (const movimiento of movimientosConciliados) {
      // Calcular score entre venta pendiente y movimiento conciliado
      const nuevoScore = calcularScoreMultidimensional(venta, movimiento);

      if (nuevoScore.total < 0.60) continue; // No considerar scores bajos

      // Obtener asociación actual del movimiento
      const asociacionActual = await obtenerAsociacionExistente(movimiento.uuid || movimiento.row_number);

      if (!asociacionActual) continue;

      // Obtener la venta anterior asociada
      const ventaAnteriorId = asociacionActual.registros_asociados?.[0];
      if (!ventaAnteriorId) continue;

      const ventaAnterior = await obtenerVenta(ventaAnteriorId);
      if (!ventaAnterior) continue;

      // Calcular score de la asociación anterior
      const scoreAnterior = asociacionActual.confidence || 0;

      // Calcular mejora
      const mejora = nuevoScore.total - scoreAnterior;
      const umbral = calcularUmbralMejora(scoreAnterior);

      if (mejora > umbral) {
        console.log(`[MEJORAS] ✓ Mejora detectada: +${(mejora * 100).toFixed(1)}% (umbral: ${(umbral * 100).toFixed(0)}%)`);

        mejoras.push({
          tipo: 'venta_pendiente_mejor_match',
          execution_id: executionId,
          movimiento_id: movimiento.uuid || movimiento.row_number,
          venta_anterior_id: ventaAnteriorId,
          venta_nueva_id: venta.uuid_ve || venta.row_number,
          score_anterior: scoreAnterior,
          score_nuevo: nuevoScore.total,
          mejora: mejora,
          mejora_porcentaje: (mejora / scoreAnterior) * 100,
          umbral_requerido: umbral,
          razon: `Venta pendiente "${venta.cliente || venta.persona}" (${venta.numero_factura || venta.factura}) tiene mejor match (+${(mejora * 100).toFixed(1)}%) que venta actual "${ventaAnterior.cliente || ventaAnterior.persona}"`,
          desglose: nuevoScore.desglose,
          asociacion_anterior_id: asociacionActual.id
        });
      }
    }
  }

  // ESCENARIO 2: Movimientos pendientes pueden liberar ventas con mejor match
  for (const movimiento of movimientosPendientes) {
    for (const venta of ventasConciliadas) {
      const scoreMovPend = calcularScoreMultidimensional(venta, movimiento);

      if (scoreMovPend.total < 0.60) continue;

      // Obtener asociación actual de la venta
      const query = `
        SELECT *
        FROM \`${DATASET}.conciliaciones\`
        WHERE @venta_id IN UNNEST(registros_asociados)
          AND estado IN ('conciliado', 'revision_manual')
          AND (superseded_at IS NULL OR superseded_at < TIMESTAMP('2000-01-01'))
        ORDER BY created_at DESC
        LIMIT 1
      `;

      const [rows] = await bigquery.query({
        query,
        params: { venta_id: venta.uuid_ve || venta.row_number },
        location: 'us-central1'
      });

      if (rows.length === 0) continue;

      const asociacionActual = rows[0];
      const scoreAnterior = asociacionActual.confidence || 0;
      const mejora = scoreMovPend.total - scoreAnterior;
      const umbral = calcularUmbralMejora(scoreAnterior);

      if (mejora > umbral) {
        console.log(`[MEJORAS] ✓ Movimiento pendiente puede liberar venta con mejor match: +${(mejora * 100).toFixed(1)}%`);

        mejoras.push({
          tipo: 'movimiento_pendiente_libera_venta',
          execution_id: executionId,
          movimiento_id: movimiento.uuid || movimiento.row_number,
          movimiento_anterior_id: asociacionActual.movimiento_id,
          venta_id: venta.uuid_ve || venta.row_number,
          score_anterior: scoreAnterior,
          score_nuevo: scoreMovPend.total,
          mejora: mejora,
          mejora_porcentaje: (mejora / scoreAnterior) * 100,
          umbral_requerido: umbral,
          razon: `Movimiento pendiente "${movimiento.descripcion?.substring(0, 50)}" tiene mejor match (+${(mejora * 100).toFixed(1)}%) con venta conciliada`,
          desglose: scoreMovPend.desglose,
          asociacion_anterior_id: asociacionActual.id
        });
      }
    }
  }

  console.log(`[MEJORAS] ${mejoras.length} mejoras detectadas`);
  return mejoras;
}

/**
 * Filtra mejoras para evitar conflictos
 * Si hay múltiples mejoras para el mismo movimiento, mantiene la mejor
 * @param {Array} mejoras - Lista de mejoras
 * @returns {Array} Mejoras filtradas
 */
function filtrarMejoras(mejoras) {
  const mejoresPorMovimiento = {};

  for (const mejora of mejoras) {
    const movId = mejora.movimiento_id;

    if (!mejoresPorMovimiento[movId] || mejora.score_nuevo > mejoresPorMovimiento[movId].score_nuevo) {
      mejoresPorMovimiento[movId] = mejora;
    }
  }

  return Object.values(mejoresPorMovimiento);
}

module.exports = {
  detectarMejoras,
  filtrarMejoras,
  calcularUmbralMejora,
  obtenerVentas,
  obtenerMovimientos,
  obtenerAsociacionExistente
};
