/**
 * MÓDULO DE MATCH POR FACTURA EXACTA
 *
 * Si el número de factura coincide exactamente, el match es automático (Score = 100%)
 * Prioridad máxima sobre otros métodos de scoring
 */

const { BigQuery } = require('@google-cloud/bigquery');
const bigquery = new BigQuery();
const DATASET = 'empresa_accounting';

/**
 * Extrae número de factura de una descripción bancaria
 * Formatos soportados:
 * - FACT-12345678
 * - FACTURA 12345678
 * - F12345678
 * - FC-12345678
 * - NRO FACT: 12345678
 * - #12345678
 */
function extractNumeroFactura(descripcion) {
  if (!descripcion) return null;

  const texto = descripcion.toUpperCase();

  // Patrones de búsqueda (orden de prioridad)
  const patterns = [
    // "FACT-12345678" o "FACTURA-12345678" (capturar TODO incluyendo prefijo FACT)
    /FACT(?:URA)?[-:\s]*([A-Z]*\d{6,10})/i,

    // "F12345678" o "FC12345678" (capturar F o FC + números)
    /\b(F[C]?\d{6,10})\b/i,

    // "NRO FACT: 12345678" o "NUMERO FACTURA: 12345678"
    /N(?:RO|UMERO)?\s*FACT(?:URA)?[:.\s]*([A-Z]?\d{6,10})/i,

    // "#12345678" (solo si tiene 6+ dígitos)
    /#([A-Z]?\d{6,10})/i,

    // "REF: 12345678" o "REFERENCIA: 12345678"
    /REF(?:ERENCIA)?[:.\s]*([A-Z]?\d{6,10})/i,

    // Patrón genérico: 8-10 dígitos seguidos (sin letras antes)
    /\b(\d{8,10})\b/i
  ];

  for (const pattern of patterns) {
    const match = texto.match(pattern);
    if (match && match[1]) {
      // Normalizar el número (remover caracteres especiales, uppercase)
      return normalizarNumeroFactura(match[1]);
    }
  }

  return null;
}

/**
 * Normaliza un número de factura
 * "F-12345678" → "F12345678"
 * "f12345678" → "F12345678"
 */
function normalizarNumeroFactura(numeroFactura) {
  if (!numeroFactura) return null;

  return numeroFactura
    .replace(/[-\.\s]/g, '')  // Remover guiones, puntos, espacios
    .toUpperCase()
    .trim();
}

/**
 * Valida formato de número de factura
 * Debe tener entre 6 y 10 dígitos (opcionalmente con letra al inicio)
 */
function validarNumeroFactura(numeroFactura) {
  if (!numeroFactura) return false;

  const normalizado = normalizarNumeroFactura(numeroFactura);

  // Debe tener entre 6 y 11 caracteres (letra opcional + 6-10 dígitos)
  if (normalizado.length < 6 || normalizado.length > 11) return false;

  // Si empieza con letra, validar que sea solo una
  if (/^[A-Z]/.test(normalizado)) {
    // Letra + al menos 6 dígitos
    return /^[A-Z]\d{6,10}$/.test(normalizado);
  }

  // Solo dígitos: al menos 6
  return /^\d{6,10}$/.test(normalizado);
}

/**
 * Busca una venta por número de factura en BigQuery
 */
async function buscarVentaPorFactura(numeroFactura, fecha, store) {
  if (!validarNumeroFactura(numeroFactura)) {
    return null;
  }

  const facturaNormalizada = normalizarNumeroFactura(numeroFactura);

  const query = `
    SELECT *
    FROM \`${DATASET}.venta_backup\`
    WHERE numero_factura = @numero_factura
      AND backup_date = @fecha
      AND org = @store
      AND (estado_reconciliacion IS NULL OR estado_reconciliacion = 'pendiente')
    LIMIT 1
  `;

  try {
    const [rows] = await bigquery.query({
      query,
      params: {
        numero_factura: facturaNormalizada,
        fecha,
        store
      },
      location: 'us-central1'
    });

    return rows.length > 0 ? rows[0] : null;
  } catch (error) {
    console.error('[INVOICE-MATCHER] Error buscando por factura:', error.message);
    return null;
  }
}

/**
 * Busca ventas por número de factura con rango de fechas
 * (Útil si la factura fue emitida un día pero pagada otro)
 */
async function buscarVentaPorFacturaRango(numeroFactura, fechaCentro, store, diasRango = 3) {
  if (!validarNumeroFactura(numeroFactura)) {
    return [];
  }

  const facturaNormalizada = normalizarNumeroFactura(numeroFactura);

  const query = `
    SELECT *
    FROM \`${DATASET}.venta_backup\`
    WHERE numero_factura = @numero_factura
      AND backup_date BETWEEN DATE_SUB(@fecha, INTERVAL @dias DAY)
                          AND DATE_ADD(@fecha, INTERVAL @dias DAY)
      AND org = @store
      AND (estado_reconciliacion IS NULL OR estado_reconciliacion = 'pendiente')
    ORDER BY ABS(DATE_DIFF(backup_date, @fecha, DAY)) ASC
    LIMIT 5
  `;

  try {
    const [rows] = await bigquery.query({
      query,
      params: {
        numero_factura: facturaNormalizada,
        fecha: fechaCentro,
        dias: diasRango,
        store
      },
      location: 'us-central1'
    });

    return rows;
  } catch (error) {
    console.error('[INVOICE-MATCHER] Error buscando por factura con rango:', error.message);
    return [];
  }
}

/**
 * Calcula score cuando hay match por factura
 * Si la factura coincide → Score automático = 100%
 */
function calcularScorePorFactura(venta, movimiento) {
  // Extraer factura del movimiento
  const facturaMovimiento = extractNumeroFactura(movimiento.descripcion);
  const facturaVenta = venta.numero_factura;

  if (!facturaMovimiento || !facturaVenta) {
    return null; // No hay factura para comparar
  }

  // Normalizar ambas
  const factura1 = normalizarNumeroFactura(facturaMovimiento);
  const factura2 = normalizarNumeroFactura(facturaVenta);

  // Si coinciden exactamente → Score perfecto
  if (factura1 === factura2) {
    return {
      total: 1.0,
      metodo: 'factura_exacta',
      factura_movimiento: factura1,
      factura_venta: factura2,
      facturas_coinciden: true,
      confianza: 'muy_alta',
      desglose: {
        factura_match: 100,
        monto: validarMontoSimilar(venta.monto_bs, movimiento.monto_bs) ? 100 : 0
      }
    };
  }

  return null; // No coinciden
}

/**
 * Valida que los montos sean similares (dentro de ±5%)
 * Usado como validación adicional cuando hay match por factura
 */
function validarMontoSimilar(montoVenta, montoMovimiento, toleranciaPorcentaje = 0.05) {
  const monto1 = parseFloat(montoVenta || 0);
  const monto2 = parseFloat(montoMovimiento || 0);

  if (monto1 === 0 || monto2 === 0) return false;

  const diferencia = Math.abs(monto1 - monto2);
  const tolerancia = monto1 * toleranciaPorcentaje;

  return diferencia <= tolerancia;
}

/**
 * Procesa un movimiento bancario buscando factura y match
 */
async function procesarMovimientoConFactura(movimiento, fecha, store, usarRango = false) {
  // 1. Extraer factura del movimiento bancario
  const facturaDetectada = extractNumeroFactura(movimiento.descripcion);

  if (!facturaDetectada) {
    return {
      tiene_factura: false,
      factura: null,
      venta_encontrada: null
    };
  }

  // 2. Buscar venta con esa factura
  let venta;
  if (usarRango) {
    const ventas = await buscarVentaPorFacturaRango(facturaDetectada, fecha, store, 3);
    venta = ventas.length > 0 ? ventas[0] : null;
  } else {
    venta = await buscarVentaPorFactura(facturaDetectada, fecha, store);
  }

  // 3. Si hay match, calcular score
  let score = null;
  if (venta) {
    score = calcularScorePorFactura(venta, movimiento);
  }

  return {
    tiene_factura: true,
    factura: facturaDetectada,
    venta_encontrada: venta,
    score: score,
    match_perfecto: score !== null && score.total === 1.0
  };
}

/**
 * Enriquece un score base con información de factura
 * Si hay match por factura, REEMPLAZA el score base con score perfecto
 */
function enriquecerScoreConFactura(scoreBase, venta, movimiento) {
  const scorePorFactura = calcularScorePorFactura(venta, movimiento);

  // Si hay match perfecto por factura → REEMPLAZAR score base
  if (scorePorFactura && scorePorFactura.total === 1.0) {
    return {
      ...scorePorFactura,
      score_base_reemplazado: scoreBase.total,
      metodo_original: scoreBase.metodo || 'multidimensional',
      prioridad: 'factura_exacta'
    };
  }

  // Si no hay match por factura → retornar score base sin cambios
  return {
    ...scoreBase,
    tiene_factura: false
  };
}

/**
 * Genera un reporte de matching por factura
 */
function generarReporteFacturas(movimientos, resultados) {
  const stats = {
    total_movimientos: movimientos.length,
    con_factura: 0,
    sin_factura: 0,
    facturas_con_match: 0,
    facturas_sin_match: 0,
    match_perfecto: 0,
    match_con_diferencia_monto: 0
  };

  resultados.forEach(r => {
    if (r.tiene_factura) {
      stats.con_factura++;
      if (r.venta_encontrada) {
        stats.facturas_con_match++;
        if (r.match_perfecto) {
          stats.match_perfecto++;
        } else {
          stats.match_con_diferencia_monto++;
        }
      } else {
        stats.facturas_sin_match++;
      }
    } else {
      stats.sin_factura++;
    }
  });

  const porcentajeConFactura = (stats.con_factura / stats.total_movimientos * 100).toFixed(1);
  const tasaMatch = stats.con_factura > 0
    ? (stats.facturas_con_match / stats.con_factura * 100).toFixed(1)
    : 0;

  return `
REPORTE DE MATCH POR FACTURA EXACTA
====================================

Total de movimientos: ${stats.total_movimientos}
Con factura detectada: ${stats.con_factura} (${porcentajeConFactura}%)
Sin factura: ${stats.sin_factura}

MATCHES POR FACTURA:
  • Facturas con ventas encontradas: ${stats.facturas_con_match}
  • Facturas sin ventas: ${stats.facturas_sin_match}
  • Matches perfectos (100%): ${stats.match_perfecto}
  • Matches con diferencia de monto: ${stats.match_con_diferencia_monto}
  • Tasa de match: ${tasaMatch}%
  `.trim();
}

module.exports = {
  // Funciones de extracción
  extractNumeroFactura,
  normalizarNumeroFactura,
  validarNumeroFactura,

  // Funciones de búsqueda
  buscarVentaPorFactura,
  buscarVentaPorFacturaRango,

  // Funciones de scoring
  calcularScorePorFactura,
  validarMontoSimilar,
  enriquecerScoreConFactura,

  // Funciones de procesamiento
  procesarMovimientoConFactura,
  generarReporteFacturas
};
