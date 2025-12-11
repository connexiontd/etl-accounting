/**
 * MÓDULO DE CROSS-REFERENCE POR CÉDULA
 *
 * Extrae números de cédula de descripciones bancarias y busca clientes
 * para mejorar la precisión del matching
 */

const { BigQuery } = require('@google-cloud/bigquery');
const bigquery = new BigQuery();
const DATASET = 'empresa_accounting';

/**
 * Extrae cédula de una descripción bancaria
 * Formatos soportados:
 * - V12345678
 * - V-12345678
 * - V-12.345.678
 * - J30123456 (empresas)
 * - E98765432 (extranjeros)
 */
function extractCedula(descripcion) {
  if (!descripcion) return null;

  const texto = descripcion.toUpperCase();

  // Patrones de búsqueda
  const patterns = [
    // Formato con guiones y puntos: V-12.345.678 o J-30.123.456
    /[VJE]-?\d{1,2}\.?\d{3}\.?\d{3}/g,

    // Formato simple: V12345678 o J30123456
    /[VJE]\d{7,8}/g,

    // Formato con espacios: V 12345678
    /[VJE]\s+\d{7,8}/g
  ];

  for (const pattern of patterns) {
    const matches = texto.match(pattern);
    if (matches && matches.length > 0) {
      // Tomar la primera coincidencia y normalizarla
      return normalizarCedula(matches[0]);
    }
  }

  return null;
}

/**
 * Normaliza una cédula removiendo caracteres especiales
 * "V-12.345.678" → "V12345678"
 */
function normalizarCedula(cedula) {
  if (!cedula) return null;

  // Remover guiones, puntos y espacios
  return cedula
    .replace(/[-\.\s]/g, '')
    .toUpperCase()
    .trim();
}

/**
 * Valida formato de cédula venezolana
 */
function validarCedula(cedula) {
  if (!cedula) return false;

  const normalizada = normalizarCedula(cedula);

  // Debe empezar con V, J o E
  if (!/^[VJE]/.test(normalizada)) return false;

  // Debe tener entre 8 y 10 caracteres (letra + 7-9 dígitos)
  if (normalizada.length < 8 || normalizada.length > 10) return false;

  // El resto debe ser solo números
  const numeros = normalizada.substring(1);
  if (!/^\d+$/.test(numeros)) return false;

  return true;
}

/**
 * Busca una venta por cédula en BigQuery
 */
async function buscarVentaPorCedula(cedula, fecha, store) {
  if (!validarCedula(cedula)) {
    return null;
  }

  const cedulaNormalizada = normalizarCedula(cedula);

  const query = `
    SELECT *
    FROM \`${DATASET}.venta_backup\`
    WHERE cedula = @cedula
      AND backup_date = @fecha
      AND org = @store
      AND (estado_reconciliacion IS NULL OR estado_reconciliacion = 'pendiente')
    ORDER BY monto_bs DESC
    LIMIT 5
  `;

  try {
    const [rows] = await bigquery.query({
      query,
      params: {
        cedula: cedulaNormalizada,
        fecha,
        store
      },
      location: 'us-central1'
    });

    return rows.length > 0 ? rows : null;
  } catch (error) {
    console.error('[CEDULA-MATCHER] Error buscando por cédula:', error.message);
    return null;
  }
}

/**
 * Busca múltiples ventas por cédula (para casos de varias compras el mismo día)
 */
async function buscarVentasPorCedula(cedula, fecha, store) {
  if (!validarCedula(cedula)) {
    return [];
  }

  const cedulaNormalizada = normalizarCedula(cedula);

  const query = `
    SELECT *
    FROM \`${DATASET}.venta_backup\`
    WHERE cedula = @cedula
      AND backup_date = @fecha
      AND org = @store
      AND (estado_reconciliacion IS NULL OR estado_reconciliacion = 'pendiente')
    ORDER BY monto_bs DESC
  `;

  try {
    const [rows] = await bigquery.query({
      query,
      params: {
        cedula: cedulaNormalizada,
        fecha,
        store
      },
      location: 'us-central1'
    });

    return rows;
  } catch (error) {
    console.error('[CEDULA-MATCHER] Error buscando ventas por cédula:', error.message);
    return [];
  }
}

/**
 * Intenta encontrar la mejor venta por cédula considerando el monto
 */
function encontrarMejorVentaPorCedula(ventas, montoMovimiento, tolerancia = 2.0) {
  if (!ventas || ventas.length === 0) return null;

  const montoMov = parseFloat(montoMovimiento);

  // Buscar venta con monto más cercano
  let mejorVenta = null;
  let menorDiferencia = Infinity;

  for (const venta of ventas) {
    const montoVenta = parseFloat(venta.monto_bs || 0);
    const diferencia = Math.abs(montoVenta - montoMov);

    if (diferencia <= tolerancia && diferencia < menorDiferencia) {
      menorDiferencia = diferencia;
      mejorVenta = venta;
    }
  }

  return mejorVenta;
}

/**
 * Calcula bonus de score por coincidencia de cédula
 */
function calcularBonusCedula(cedulaVenta, cedulaBanco) {
  if (!cedulaVenta || !cedulaBanco) return 0;

  const cedula1 = normalizarCedula(cedulaVenta);
  const cedula2 = normalizarCedula(cedulaBanco);

  // Si coinciden exactamente → +15 puntos
  if (cedula1 === cedula2) {
    return 15;
  }

  // Si difieren solo en el tipo (V vs J) pero números iguales → +10 puntos
  // (puede ser error de tipeo)
  if (cedula1.substring(1) === cedula2.substring(1)) {
    return 10;
  }

  return 0;
}

/**
 * Procesa un movimiento bancario buscando cédula y matches potenciales
 */
async function procesarMovimientoConCedula(movimiento, fecha, store, toleranciaMonto = 2.0) {
  // 1. Extraer cédula del movimiento bancario
  const cedulaDetectada = extractCedula(movimiento.descripcion);

  if (!cedulaDetectada) {
    return {
      tiene_cedula: false,
      cedula: null,
      ventas_encontradas: []
    };
  }

  // 2. Buscar ventas con esa cédula
  const ventas = await buscarVentasPorCedula(cedulaDetectada, fecha, store);

  // 3. Encontrar mejor match por monto
  const mejorVenta = encontrarMejorVentaPorCedula(ventas, movimiento.monto_bs, toleranciaMonto);

  return {
    tiene_cedula: true,
    cedula: cedulaDetectada,
    ventas_encontradas: ventas,
    mejor_venta: mejorVenta,
    total_ventas: ventas.length
  };
}

/**
 * Enriquece un score existente con información de cédula
 */
function enriquecerScoreConCedula(scoreBase, venta, movimiento) {
  // Extraer cédula del movimiento
  const cedulaBanco = extractCedula(movimiento.descripcion);
  const cedulaVenta = venta.cedula;

  if (!cedulaBanco || !cedulaVenta) {
    return {
      ...scoreBase,
      tiene_cedula: false,
      bonus_cedula: 0
    };
  }

  // Calcular bonus
  const bonus = calcularBonusCedula(cedulaVenta, cedulaBanco);

  // Ajustar score total
  const scoreConBonus = Math.min(1.0, scoreBase.total + (bonus / 100));

  return {
    ...scoreBase,
    tiene_cedula: true,
    cedula_venta: normalizarCedula(cedulaVenta),
    cedula_banco: normalizarCedula(cedulaBanco),
    cedulas_coinciden: bonus >= 15,
    bonus_cedula: bonus,
    total: scoreConBonus,
    desglose: {
      ...scoreBase.desglose,
      bonus_cedula: bonus
    }
  };
}

/**
 * Genera un reporte de matching por cédula
 */
function generarReporteCedulas(movimientos, resultados) {
  const stats = {
    total_movimientos: movimientos.length,
    con_cedula: 0,
    sin_cedula: 0,
    cedulas_con_match: 0,
    cedulas_sin_match: 0,
    cedulas_multiples_ventas: 0
  };

  resultados.forEach(r => {
    if (r.tiene_cedula) {
      stats.con_cedula++;
      if (r.ventas_encontradas.length > 0) {
        stats.cedulas_con_match++;
      } else {
        stats.cedulas_sin_match++;
      }
      if (r.ventas_encontradas.length > 1) {
        stats.cedulas_multiples_ventas++;
      }
    } else {
      stats.sin_cedula++;
    }
  });

  const porcentajeConCedula = (stats.con_cedula / stats.total_movimientos * 100).toFixed(1);
  const tasaMatch = stats.con_cedula > 0
    ? (stats.cedulas_con_match / stats.con_cedula * 100).toFixed(1)
    : 0;

  return `
REPORTE DE CROSS-REFERENCE POR CÉDULA
======================================

Total de movimientos: ${stats.total_movimientos}
Con cédula detectada: ${stats.con_cedula} (${porcentajeConCedula}%)
Sin cédula: ${stats.sin_cedula}

MATCHES POR CÉDULA:
  • Cédulas con ventas encontradas: ${stats.cedulas_con_match}
  • Cédulas sin ventas: ${stats.cedulas_sin_match}
  • Cédulas con múltiples ventas: ${stats.cedulas_multiples_ventas}
  • Tasa de match: ${tasaMatch}%
  `.trim();
}

module.exports = {
  // Funciones de extracción
  extractCedula,
  normalizarCedula,
  validarCedula,

  // Funciones de búsqueda
  buscarVentaPorCedula,
  buscarVentasPorCedula,
  encontrarMejorVentaPorCedula,

  // Funciones de scoring
  calcularBonusCedula,
  enriquecerScoreConCedula,

  // Funciones de procesamiento
  procesarMovimientoConCedula,
  generarReporteCedulas
};
