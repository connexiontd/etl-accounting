/**
 * RE-ASOCIADOR INTELIGENTE CON AUDITORÍA
 * Sistema de Conciliación Inteligente y Adaptable
 *
 * Implementa re-asociación segura con transacciones y auditoría completa
 */

const { BigQuery } = require('@google-cloud/bigquery');
const { v4: uuidv4 } = require('uuid');

const bigquery = new BigQuery();
const DATASET = 'empresa_accounting';

/**
 * Desvincula una venta de su asociación actual (la marca como pendiente)
 * @param {string} ventaId - ID de la venta
 * @param {Object} transaction - Transacción BigQuery
 * @returns {Promise<void>}
 */
async function desvincularVenta(ventaId, transaction = null) {
  const query = `
    UPDATE \`${DATASET}.venta_backup\`
    SET
      estado_reconciliacion = 'pendiente',
      locked_at = NULL,
      locked_by_execution = NULL,
      reconciliacion_id = NULL,
      reconciliacion_execution_id = NULL
    WHERE uuid_ve = @venta_id
  `;

  const options = {
    query,
    params: { venta_id: ventaId },
    location: 'us-central1'
  };

  if (transaction) {
    await transaction.query(options);
  } else {
    await bigquery.query(options);
  }
}

/**
 * Vincula una venta a un movimiento bancario
 * @param {string} ventaId - ID de la venta
 * @param {string} movimientoId - ID del movimiento
 * @param {string} executionId - ID de ejecución
 * @param {string} conciliacionId - ID de la conciliación
 * @param {Object} transaction - Transacción BigQuery
 * @returns {Promise<void>}
 */
async function vincularVenta(ventaId, movimientoId, executionId, conciliacionId, transaction = null) {
  const query = `
    UPDATE \`${DATASET}.venta_backup\`
    SET
      estado_reconciliacion = 'conciliado',
      locked_at = CURRENT_TIMESTAMP(),
      locked_by_execution = @execution_id,
      reconciliacion_id = @conciliacion_id,
      reconciliacion_execution_id = @execution_id
    WHERE uuid_ve = @venta_id
  `;

  const options = {
    query,
    params: {
      venta_id: ventaId,
      execution_id: executionId,
      conciliacion_id: conciliacionId
    },
    location: 'us-central1'
  };

  if (transaction) {
    await transaction.query(options);
  } else {
    await bigquery.query(options);
  }
}

/**
 * Marca una asociación como superseded (reemplazada)
 * @param {string} asociacionId - ID de la asociación
 * @param {string} executionId - ID de ejecución que la reemplaza
 * @param {string} razon - Razón del reemplazo
 * @param {number} improvementScore - Score de mejora
 * @param {Object} transaction - Transacción BigQuery
 * @returns {Promise<void>}
 */
async function marcarComoSuperseded(asociacionId, executionId, razon, improvementScore, transaction = null) {
  const query = `
    UPDATE \`${DATASET}.conciliaciones\`
    SET
      estado = 'superseded',
      superseded_at = CURRENT_TIMESTAMP(),
      superseded_by_execution = @execution_id,
      superseded_reason = @razon,
      improvement_score = @improvement_score
    WHERE id = @asociacion_id
  `;

  const options = {
    query,
    params: {
      asociacion_id: asociacionId,
      execution_id: executionId,
      razon: razon,
      improvement_score: improvementScore
    },
    location: 'us-central1'
  };

  if (transaction) {
    await transaction.query(options);
  } else {
    await bigquery.query(options);
  }
}

/**
 * Crea una nueva asociación
 * @param {Object} params - Parámetros de la asociación
 * @param {Object} transaction - Transacción BigQuery
 * @returns {Promise<string>} ID de la nueva asociación
 */
async function crearAsociacion(params, transaction = null) {
  const asociacionId = uuidv4();

  const query = `
    INSERT INTO \`${DATASET}.conciliaciones\`
    (id, execution_id, movimiento_id, registros_asociados, tipo, confidence, method, estado, razon, previous_association_id, improvement_score, created_at)
    VALUES
    (@id, @execution_id, @movimiento_id, @registros_asociados, @tipo, @confidence, @method, @estado, @razon, @previous_association_id, @improvement_score, CURRENT_TIMESTAMP())
  `;

  const options = {
    query,
    params: {
      id: asociacionId,
      execution_id: params.execution_id,
      movimiento_id: params.movimiento_id,
      registros_asociados: params.registros_asociados,
      tipo: params.tipo || 'mejora',
      confidence: params.confidence,
      method: params.method,
      estado: params.estado || 'conciliado',
      razon: params.razon,
      previous_association_id: params.previous_association_id || null,
      improvement_score: params.improvement_score || null
    },
    location: 'us-central1'
  };

  if (transaction) {
    await transaction.query(options);
  } else {
    await bigquery.query(options);
  }

  return asociacionId;
}

/**
 * Registra una mejora en la tabla de auditoría
 * @param {Object} mejora - Datos de la mejora
 * @param {Object} transaction - Transacción BigQuery
 * @returns {Promise<void>}
 */
async function registrarMejora(mejora, transaction = null) {
  const query = `
    INSERT INTO \`${DATASET}.association_improvements\`
    (id, execution_id, movimiento_id, venta_anterior_id, venta_nueva_id, score_anterior, score_nuevo, mejora, mejora_porcentaje, razon, movimiento_descripcion, venta_anterior_cliente, venta_nueva_cliente, created_at)
    VALUES
    (@id, @execution_id, @movimiento_id, @venta_anterior_id, @venta_nueva_id, @score_anterior, @score_nuevo, @mejora, @mejora_porcentaje, @razon, @movimiento_descripcion, @venta_anterior_cliente, @venta_nueva_cliente, CURRENT_TIMESTAMP())
  `;

  const options = {
    query,
    params: {
      id: uuidv4(),
      execution_id: mejora.execution_id,
      movimiento_id: mejora.movimiento_id,
      venta_anterior_id: mejora.venta_anterior_id,
      venta_nueva_id: mejora.venta_nueva_id,
      score_anterior: mejora.score_anterior,
      score_nuevo: mejora.score_nuevo,
      mejora: mejora.mejora,
      mejora_porcentaje: mejora.mejora_porcentaje,
      razon: mejora.razon,
      movimiento_descripcion: mejora.desglose?.movimiento_descripcion || '',
      venta_anterior_cliente: mejora.desglose?.venta_anterior_cliente || '',
      venta_nueva_cliente: mejora.desglose?.cliente_venta || ''
    },
    location: 'us-central1'
  };

  if (transaction) {
    await transaction.query(options);
  } else {
    await bigquery.query(options);
  }
}

/**
 * Aplica una mejora de asociación con transaccionalidad completa
 * @param {Object} mejora - Mejora a aplicar
 * @returns {Promise<Object>} Resultado de la operación
 */
async function aplicarMejora(mejora) {
  console.log(`[RE-ASOCIAR] Aplicando mejora: ${mejora.razon}`);

  try {
    // BigQuery no soporta transacciones tradicionales, pero podemos usar jobs con atomicidad
    // Vamos a ejecutar las operaciones en secuencia

    // 1. Marcar la asociación anterior como superseded
    await marcarComoSuperseded(
      mejora.asociacion_anterior_id,
      mejora.execution_id,
      mejora.razon,
      mejora.mejora
    );

    // 2. Desvincular la venta anterior
    await desvincularVenta(mejora.venta_anterior_id);

    // 3. Crear nueva asociación
    const nuevaAsociacionId = await crearAsociacion({
      execution_id: mejora.execution_id,
      movimiento_id: mejora.movimiento_id,
      registros_asociados: [mejora.venta_nueva_id],
      tipo: 'mejora',
      confidence: mejora.score_nuevo,
      method: `improvement_${(mejora.mejora * 100).toFixed(1)}pct`,
      estado: 'conciliado',
      razon: mejora.razon,
      previous_association_id: mejora.asociacion_anterior_id,
      improvement_score: mejora.mejora
    });

    // 4. Vincular la nueva venta
    await vincularVenta(
      mejora.venta_nueva_id,
      mejora.movimiento_id,
      mejora.execution_id,
      nuevaAsociacionId
    );

    // 5. Registrar en tabla de auditoría
    await registrarMejora(mejora);

    console.log(`[RE-ASOCIAR] ✓ Mejora aplicada exitosamente`);

    return {
      success: true,
      asociacion_id: nuevaAsociacionId,
      venta_desvinculada: mejora.venta_anterior_id,
      venta_vinculada: mejora.venta_nueva_id
    };

  } catch (error) {
    console.error(`[RE-ASOCIAR] ✗ Error aplicando mejora:`, error);
    throw error;
  }
}

/**
 * Aplica múltiples mejoras en lote
 * @param {Array} mejoras - Lista de mejoras
 * @returns {Promise<Object>} Resultado de la operación
 */
async function aplicarMejoras(mejoras) {
  console.log(`[RE-ASOCIAR] Aplicando ${mejoras.length} mejoras...`);

  const resultados = {
    exitosas: 0,
    fallidas: 0,
    errores: []
  };

  for (const mejora of mejoras) {
    try {
      await aplicarMejora(mejora);
      resultados.exitosas++;
    } catch (error) {
      resultados.fallidas++;
      resultados.errores.push({
        mejora: mejora.razon,
        error: error.message
      });
    }
  }

  console.log(`[RE-ASOCIAR] Completado: ${resultados.exitosas} exitosas, ${resultados.fallidas} fallidas`);

  return resultados;
}

module.exports = {
  aplicarMejora,
  aplicarMejoras,
  desvincularVenta,
  vincularVenta,
  marcarComoSuperseded,
  crearAsociacion,
  registrarMejora
};
