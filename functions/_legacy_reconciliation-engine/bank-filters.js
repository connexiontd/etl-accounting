/**
 * FILTROS Y EXCLUSIONES INTELIGENTES PARA MOVIMIENTOS BANCARIOS
 * Filtra comisiones, mantenimientos y otros movimientos irrelevantes
 */

/**
 * Detecta si una descripción es una comisión
 */
function esComision(descripcion) {
  if (!descripcion) return false;

  const desc = descripcion.toUpperCase();

  return (
    /^COM\.|^COMISION|COM\.\s*(PAGO|TRF|CREDITO|BANESCO|ZELLE)/i.test(desc) ||
    /N\/D\s*(COM\.|ISLR|IVA)/i.test(desc) ||
    /COM\.\s*(TRF|CREDITO|PAGO\s*MOVIL)/i.test(desc) ||
    /COMISION\s+(BANCARIA|POR|DE)/i.test(desc)
  );
}

/**
 * Detecta si es un mantenimiento de servicio
 */
function esMantenimiento(descripcion) {
  if (!descripcion) return false;

  const desc = descripcion.toUpperCase();

  return (
    /SERV\s*MTTO\.?\s*POS/i.test(desc) ||
    /MANTENIMIENTO/i.test(desc) ||
    /CARGO\s+POR\s+SERVICIO/i.test(desc) ||
    /MENSUALIDAD/i.test(desc)
  );
}

/**
 * Detecta si es una transferencia interna (entre cuentas propias)
 */
function esTransferenciaInterna(descripcion, organization) {
  if (!descripcion) return false;

  const desc = descripcion.toUpperCase();
  const org = (organization || '').toUpperCase();

  // Si la descripción menciona "FERREPLASTIC" o la organización
  const mencionaEmpresa = (
    /FERREPLASTIC|FERRE-PLASTIC|FERRE\s*PLASTIC/i.test(desc) ||
    (org && desc.includes(org))
  );

  // Y es una transferencia
  const esTransferencia = /TRF|TRANSF/i.test(desc);

  return mencionaEmpresa && esTransferencia;
}

/**
 * Detecta si es un gasto no operacional (retiros, débitos automáticos, etc.)
 */
function esGastoNoOperacional(descripcion, monto) {
  if (!descripcion) return false;

  const desc = descripcion.toUpperCase();
  const montoNum = parseFloat(monto);

  // Retiros de efectivo
  if (/RETIRO|CAJERO|ATM|EXTRACCION/i.test(desc)) {
    return true;
  }

  // Débitos automáticos de servicios
  if (/DEBITO\s+AUTOMATICO|DOM\.?\s*AUT|D\.A\./i.test(desc)) {
    return true;
  }

  // Pagos de nómina (si hay montos negativos grandes)
  if (/NOMINA|SUELDO|SALARIO/i.test(desc) && montoNum < 0) {
    return true;
  }

  // Impuestos
  if (/ISLR|IVA|IGTF|IMPUESTO/i.test(desc)) {
    return true;
  }

  return false;
}

/**
 * Detecta si es una nota de crédito
 */
function esNotaCredito(descripcion) {
  if (!descripcion) return false;
  return /N\/C|NOTA\s+DE\s+CREDITO/i.test(descripcion);
}

/**
 * Detecta si es una nota de débito
 */
function esNotaDebito(descripcion) {
  if (!descripcion) return false;
  return /N\/D|NOTA\s+DE\s+DEBITO/i.test(descripcion);
}

/**
 * Detecta si es una liquidación de POS/TDD (agrupación diaria)
 */
function esLiquidacionPOS(descripcion) {
  if (!descripcion) return false;

  const desc = descripcion.toUpperCase();

  return (
    /LIQUIDACION\s+(MAESTRO|CREDITO|TDD|TDC)/i.test(desc) ||
    /TDB\s+CAPIT\./i.test(desc) ||
    /TMD.*L\.\d+/i.test(desc) // TMD L.27, TMD L.28, etc.
  );
}

/**
 * Detecta si la descripción es solo un número (líneas inválidas)
 */
function esSoloNumero(descripcion) {
  if (!descripcion) return true;
  return /^\d+$/.test(descripcion.trim());
}

/**
 * Detecta si la descripción es muy corta o vacía
 */
function esDescripcionInvalida(descripcion) {
  if (!descripcion) return true;
  const trimmed = descripcion.trim();
  return trimmed.length < 5;
}

/**
 * Clasifica un movimiento bancario según su tipo
 */
function clasificarMovimiento(movimiento) {
  const { descripcion, monto_bs, org } = movimiento;

  return {
    es_comision: esComision(descripcion),
    es_mantenimiento: esMantenimiento(descripcion),
    es_transferencia_interna: esTransferenciaInterna(descripcion, org),
    es_gasto_no_operacional: esGastoNoOperacional(descripcion, monto_bs),
    es_nota_credito: esNotaCredito(descripcion),
    es_nota_debito: esNotaDebito(descripcion),
    es_liquidacion_pos: esLiquidacionPOS(descripcion),
    es_invalido: esSoloNumero(descripcion) || esDescripcionInvalida(descripcion)
  };
}

/**
 * Determina si un movimiento debe ser excluido de la conciliación
 */
function debeExcluir(movimiento) {
  const clasificacion = clasificarMovimiento(movimiento);

  return (
    clasificacion.es_comision ||
    clasificacion.es_mantenimiento ||
    clasificacion.es_gasto_no_operacional ||
    clasificacion.es_invalido
  );
}

/**
 * Filtra una lista de movimientos bancarios, excluyendo los irrelevantes
 */
function filtrarMovimientos(movimientos) {
  const resultado = {
    incluidos: [],
    excluidos: [],
    estadisticas: {
      total: movimientos.length,
      comisiones: 0,
      mantenimientos: 0,
      transferencias_internas: 0,
      gastos_no_operacionales: 0,
      invalidos: 0,
      liquidaciones_pos: 0
    }
  };

  for (const mov of movimientos) {
    const clasificacion = clasificarMovimiento(mov);

    if (debeExcluir(mov)) {
      resultado.excluidos.push({
        ...mov,
        razon_exclusion: obtenerRazonExclusion(clasificacion)
      });

      // Actualizar estadísticas
      if (clasificacion.es_comision) resultado.estadisticas.comisiones++;
      if (clasificacion.es_mantenimiento) resultado.estadisticas.mantenimientos++;
      if (clasificacion.es_gasto_no_operacional) resultado.estadisticas.gastos_no_operacionales++;
      if (clasificacion.es_invalido) resultado.estadisticas.invalidos++;

    } else {
      // Agregar clasificación al movimiento incluido
      resultado.incluidos.push({
        ...mov,
        clasificacion
      });

      // Contar liquidaciones POS (no se excluyen, pero se marcan)
      if (clasificacion.es_liquidacion_pos) resultado.estadisticas.liquidaciones_pos++;
      if (clasificacion.es_transferencia_interna) resultado.estadisticas.transferencias_internas++;
    }
  }

  return resultado;
}

/**
 * Obtiene la razón de exclusión en texto legible
 */
function obtenerRazonExclusion(clasificacion) {
  if (clasificacion.es_comision) return 'Comisión bancaria';
  if (clasificacion.es_mantenimiento) return 'Mantenimiento de servicio';
  if (clasificacion.es_gasto_no_operacional) return 'Gasto no operacional';
  if (clasificacion.es_invalido) return 'Descripción inválida';
  return 'Desconocido';
}

/**
 * Genera un reporte de filtrado
 */
function generarReporteFiltrado(resultado) {
  const { incluidos, excluidos, estadisticas } = resultado;

  const porcentajeExcluidos = (excluidos.length / estadisticas.total * 100).toFixed(1);

  return `
REPORTE DE FILTRADO DE MOVIMIENTOS BANCARIOS
============================================

Total de movimientos: ${estadisticas.total}
Incluidos en conciliación: ${incluidos.length}
Excluidos: ${excluidos.length} (${porcentajeExcluidos}%)

DETALLE DE EXCLUSIONES:
  • Comisiones: ${estadisticas.comisiones}
  • Mantenimientos: ${estadisticas.mantenimientos}
  • Gastos no operacionales: ${estadisticas.gastos_no_operacionales}
  • Descripciones inválidas: ${estadisticas.invalidos}

MOVIMIENTOS INCLUIDOS:
  • Transferencias internas: ${estadisticas.transferencias_internas}
  • Liquidaciones POS: ${estadisticas.liquidaciones_pos}
  • Otros movimientos: ${incluidos.length - estadisticas.transferencias_internas - estadisticas.liquidaciones_pos}
  `.trim();
}

module.exports = {
  // Funciones de detección
  esComision,
  esMantenimiento,
  esTransferenciaInterna,
  esGastoNoOperacional,
  esNotaCredito,
  esNotaDebito,
  esLiquidacionPOS,
  esSoloNumero,
  esDescripcionInvalida,

  // Funciones principales
  clasificarMovimiento,
  debeExcluir,
  filtrarMovimientos,
  generarReporteFiltrado
};
