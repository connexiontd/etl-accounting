/**
 * SISTEMA DE SCORING MULTIDIMENSIONAL
 * Sistema de Conciliación Inteligente y Adaptable
 *
 * Algoritmo de 4 dimensiones:
 * - Monto: 40 puntos (coincidencia numérica)
 * - Nombre: 30 puntos (fuzzy matching de cliente)
 * - Fecha: 15 puntos (proximidad temporal)
 * - Método: 15 puntos (tipo de pago)
 *
 * Total: 100 puntos → normalizado a 0-1
 */

const levenshtein = require('fast-levenshtein');

/**
 * Calcula el score de coincidencia de monto (0-40 puntos)
 * @param {number} montoBs - Monto de la venta en Bs
 * @param {number} montoMovimiento - Monto del movimiento bancario en Bs
 * @returns {number} Score de 0 a 40
 */
function calcularScoreMonto(montoBs, montoMovimiento) {
  const diferencia = Math.abs(montoBs - montoMovimiento);

  // Diferencias exactas o muy pequeñas
  if (diferencia <= 0.5) return 40;
  if (diferencia <= 1.0) return 38;
  if (diferencia <= 2.0) return 36;
  if (diferencia <= 5.0) return 32;
  if (diferencia <= 10.0) return 28;
  if (diferencia <= 20.0) return 22;
  if (diferencia <= 50.0) return 15;
  if (diferencia <= 100.0) return 10;
  if (diferencia <= 200.0) return 5;

  // Caso especial: POS con 10% de tolerancia
  const porcentajeDiferencia = diferencia / Math.max(montoBs, montoMovimiento);
  if (porcentajeDiferencia <= 0.10) return 25; // 10% de tolerancia para POS

  return 0;
}

/**
 * Normaliza un nombre de cliente
 * @param {string} nombre - Nombre original
 * @returns {string} Nombre normalizado
 */
function normalizarNombre(nombre) {
  if (!nombre) return '';

  return nombre
    .toString()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Eliminar acentos
    .replace(/[^\w\s]/g, ' ') // Reemplazar caracteres especiales con espacio
    .replace(/\s+/g, ' ') // Unificar espacios múltiples
    .trim();
}

/**
 * Extrae el nombre del cliente desde la descripción bancaria
 * @param {string} descripcion - Descripción del movimiento bancario
 * @returns {string|null} Nombre detectado o null
 */
function extraerNombreDeDescripcion(descripcion) {
  if (!descripcion) return null;

  const desc = descripcion.toUpperCase();

  // Patrones comunes en descripciones bancarias (orden de prioridad)
  const patrones = [
    // Patrón 1: "DE: NOMBRE REF" o "DE: NOMBRE A:"
    /(?:DE:|FROM:|ORIGEN:)\s+([A-Z][A-Z\s&.,]{2,60}?)(?:\s+(?:REF|A:|TO:|CI|RIF|TRF|TDD|ZELLE))/i,

    // Patrón 2: "TRF CR INM ZELLE NOMBRE"
    /TRF\s+CR\s+INM\s+ZELLE\s+([A-Z][A-Z\s&.,]{2,60}?)(?:\s*$)/i,

    // Patrón 3: "ZELLE NOMBRE" (sin palabras clave después)
    /ZELLE\s+([A-Z][A-Z\s&.,]{2,60}?)(?:\s*$)/i,

    // Patrón 4: "PAGO MOVIL DE NOMBRE"
    /PAGO\s+(?:MOVIL|MOV)\s+(?:DE\s+)?([A-Z][A-Z\s&.,]{2,60}?)(?:\s*$)/i,

    // Patrón 5: "TDD COMPRA NOMBRE"
    /TDD\s+COMPRA\s+([A-Z][A-Z\s&.,]{2,60}?)(?:\s+(?:RIF|CI|TERMINAL))/i,

    // Patrón 6: Al inicio de la descripción
    /^([A-Z][A-Z\s&.,]{2,60}?)\s+(?:TRF|TDD|ZELLE|PAGO|RIF|CI)/i,
  ];

  for (const patron of patrones) {
    const match = descripcion.match(patron);
    if (match && match[1]) {
      let nombreExtraido = normalizarNombre(match[1].trim());

      // Limpiar palabras comunes al final
      nombreExtraido = nombreExtraido
        .replace(/\s+(RIF|CI|C\s*A|S\s*R\s*L|LTDA)$/i, '')
        .trim();

      if (nombreExtraido.length >= 3) {
        return nombreExtraido;
      }
    }
  }

  return null;
}

/**
 * Calcula similitud entre dos nombres usando Levenshtein + heurísticas
 * @param {string} nombre1 - Primer nombre (normalizado)
 * @param {string} nombre2 - Segundo nombre (normalizado)
 * @returns {number} Score de 0 a 1
 */
function calcularSimilitudNombre(nombre1, nombre2) {
  if (!nombre1 || !nombre2) return 0;

  const n1 = normalizarNombre(nombre1);
  const n2 = normalizarNombre(nombre2);

  // Coincidencia exacta
  if (n1 === n2) return 1.0;

  // Uno contiene al otro
  if (n1.includes(n2) || n2.includes(n1)) return 0.9;

  // Levenshtein normalizado
  const maxLen = Math.max(n1.length, n2.length);
  if (maxLen === 0) return 0;

  const distance = levenshtein.get(n1, n2);
  const similarity = 1 - (distance / maxLen);

  // Boost si las primeras 3 letras coinciden
  if (n1.substring(0, 3) === n2.substring(0, 3)) {
    return Math.min(1.0, similarity + 0.1);
  }

  // Boost si comparten palabras
  const palabras1 = n1.split(' ');
  const palabras2 = n2.split(' ');
  const palabrasComunes = palabras1.filter(p => palabras2.includes(p) && p.length > 2).length;

  if (palabrasComunes > 0) {
    return Math.min(1.0, similarity + (palabrasComunes * 0.05));
  }

  return similarity;
}

/**
 * Calcula el score de coincidencia de nombre (0-30 puntos)
 * @param {string} clienteVenta - Nombre del cliente en la venta
 * @param {string} descripcionBanco - Descripción del movimiento bancario
 * @returns {number} Score de 0 a 30
 */
function calcularScoreNombre(clienteVenta, descripcionBanco) {
  const nombreBanco = extraerNombreDeDescripcion(descripcionBanco);

  if (!nombreBanco) return 0;

  const similitud = calcularSimilitudNombre(clienteVenta, nombreBanco);

  return similitud * 30;
}

/**
 * Calcula el score de coincidencia de fecha (0-15 puntos)
 * @param {Date|string} fechaVenta - Fecha de la venta
 * @param {Date|string} fechaMovimiento - Fecha del movimiento bancario
 * @returns {number} Score de 0 a 15
 */
function calcularScoreFecha(fechaVenta, fechaMovimiento) {
  const fecha1 = new Date(fechaVenta);
  const fecha2 = new Date(fechaMovimiento);

  const diffMs = Math.abs(fecha1 - fecha2);
  const diffDias = diffMs / (1000 * 60 * 60 * 24);

  if (diffDias === 0) return 15; // Mismo día
  if (diffDias <= 1) return 12;  // 1 día de diferencia
  if (diffDias <= 2) return 10;  // 2 días
  if (diffDias <= 3) return 8;   // 3 días
  if (diffDias <= 5) return 6;   // 5 días
  if (diffDias <= 7) return 4;   // 1 semana
  if (diffDias <= 14) return 2;  // 2 semanas

  return 0;
}

/**
 * Detecta el método de pago desde la descripción bancaria
 * @param {string} descripcion - Descripción del movimiento
 * @returns {string} Método detectado: 'zelle', 'pos', 'transferencia', 'pago_movil', 'desconocido'
 */
function detectarMetodoPago(descripcion) {
  if (!descripcion) return 'desconocido';

  const desc = descripcion.toUpperCase();

  // Zelle
  if (/ZELLE|TRF\s*CR\s*INM|TRF\.?MB/i.test(desc)) {
    return 'zelle';
  }

  // POS (Punto de Venta)
  if (/TDD|TDC|PUNTO.*VENTA|POS|COMPRA/i.test(desc)) {
    return 'pos';
  }

  // Pago Móvil
  if (/PAGO\s*MOVIL|PM\s*REC|PAGO\s*MOV/i.test(desc)) {
    return 'pago_movil';
  }

  // Transferencia bancaria
  if (/TRANSF|TRF|ABONO/i.test(desc)) {
    return 'transferencia';
  }

  return 'desconocido';
}

/**
 * Calcula el score de coincidencia de método (0-15 puntos)
 * @param {string} metodoDeclarado - Método declarado en la venta
 * @param {string} descripcionBanco - Descripción del movimiento bancario
 * @returns {number} Score de 0 a 15
 */
function calcularScoreMetodo(metodoDeclarado, descripcionBanco) {
  const metodoDetectado = detectarMetodoPago(descripcionBanco);

  // Normalizar métodos
  const normalizarMetodo = (metodo) => {
    const m = (metodo || '').toLowerCase();
    if (m.includes('zelle')) return 'zelle';
    if (m.includes('pos') || m.includes('punto')) return 'pos';
    if (m.includes('transf')) return 'transferencia';
    if (m.includes('pago') && m.includes('mov')) return 'pago_movil';
    return m;
  };

  const metodoDec = normalizarMetodo(metodoDeclarado);
  const metodoDet = normalizarMetodo(metodoDetectado);

  // Coincidencia exacta
  if (metodoDec === metodoDet) return 15;

  // Coincidencias parciales
  if (metodoDec === 'transferencia' && (metodoDet === 'zelle' || metodoDet === 'pago_movil')) {
    return 10; // Son tipos de transferencia
  }

  if (metodoDetectado === 'desconocido') return 5; // No penalizar si no se pudo detectar

  return 0; // No coincide
}

/**
 * Calcula el score multidimensional completo
 * @param {Object} venta - Registro de venta
 * @param {Object} movimiento - Movimiento bancario
 * @returns {Object} { total: number, scores: Object, desglose: Object }
 */
function calcularScoreMultidimensional(venta, movimiento) {
  const scores = {
    monto: calcularScoreMonto(
      parseFloat(venta.monto_bs || venta.monto_normalizado_bs || 0),
      parseFloat(movimiento.monto_bs || movimiento.monto_normalizado_bs || 0)
    ),
    nombre: calcularScoreNombre(
      venta.cliente_normalizado || venta.cliente || venta.persona || '',
      movimiento.descripcion || ''
    ),
    fecha: calcularScoreFecha(
      venta.fecha || venta.fecha_normalizada,
      movimiento.fecha || movimiento.fecha_normalizada
    ),
    metodo: calcularScoreMetodo(
      venta.metodo_declarado || venta.type || '',
      movimiento.descripcion || ''
    )
  };

  const total = (scores.monto + scores.nombre + scores.fecha + scores.metodo) / 100;

  // Información adicional para auditoría
  const desglose = {
    monto_venta_bs: parseFloat(venta.monto_bs || 0),
    monto_movimiento_bs: parseFloat(movimiento.monto_bs || 0),
    diferencia_bs: Math.abs(
      parseFloat(venta.monto_bs || 0) - parseFloat(movimiento.monto_bs || 0)
    ),
    cliente_venta: venta.cliente_normalizado || venta.cliente || '',
    nombre_detectado_banco: extraerNombreDeDescripcion(movimiento.descripcion || ''),
    metodo_declarado: venta.metodo_declarado || venta.type || '',
    metodo_detectado: detectarMetodoPago(movimiento.descripcion || ''),
    dias_diferencia: Math.abs(
      (new Date(venta.fecha) - new Date(movimiento.fecha)) / (1000 * 60 * 60 * 24)
    )
  };

  return {
    total: Math.max(0, Math.min(1, total)), // Normalizado entre 0 y 1
    scores,
    desglose
  };
}

/**
 * Determina si un score es suficiente para conciliación automática
 * @param {number} score - Score total (0-1)
 * @returns {Object} { autoApprove: boolean, requiresReview: boolean, reason: string }
 */
function evaluarScore(score) {
  if (score >= 0.90) {
    return {
      autoApprove: true,
      requiresReview: false,
      reason: 'Alta confianza (≥90%)'
    };
  }

  if (score >= 0.75) {
    return {
      autoApprove: true,
      requiresReview: false,
      reason: 'Confianza buena (≥75%)'
    };
  }

  if (score >= 0.60) {
    return {
      autoApprove: false,
      requiresReview: true,
      reason: 'Confianza moderada (60-75%) - requiere revisión'
    };
  }

  return {
    autoApprove: false,
    requiresReview: false,
    reason: 'Confianza baja (<60%) - no conciliar'
  };
}

module.exports = {
  calcularScoreMultidimensional,
  evaluarScore,
  detectarMetodoPago,
  normalizarNombre,
  extraerNombreDeDescripcion,
  calcularSimilitudNombre,

  // Exportar funciones individuales para testing
  calcularScoreMonto,
  calcularScoreNombre,
  calcularScoreFecha,
  calcularScoreMetodo
};
