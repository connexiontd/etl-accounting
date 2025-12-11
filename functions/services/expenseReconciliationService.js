/**
 * Expense Reconciliation Service
 * Concilia transacciones (EGRESO/INGRESO) con movimientos bancarios
 */

const logger = require('../utils/logger');

class ExpenseReconciliationService {
  constructor() {
    this.enabled = true;
    // Tolerancias para matching de transacciones
    this.tolerancias = [0.5, 1, 2, 5, 10, 20];
  }

  /**
   * Concilia transacciones con movimientos bancarios
   * @param {Array} transacciones - Transacciones de la tabla transacciones
   * @param {Array} movimientosSalientes - Transferencias salientes del banco (TRF.MB, etc.)
   * @param {Array} movimientosOtros - Otros movimientos (Pago Móvil, comisiones, etc.)
   * @param {Object} options - Opciones adicionales
   * @returns {Object} Resultado de la conciliación
   */
  async reconcileExpenses(transacciones, movimientosSalientes = [], movimientosOtros = [], options = {}) {
    if (!transacciones || transacciones.length === 0) {
      return this.emptyResult();
    }

    logger.info('[ExpenseReconciliationService] Iniciando conciliación de transacciones', {
      transacciones: transacciones.length,
      movimientosSalientes: movimientosSalientes.length,
      movimientosOtros: movimientosOtros.length
    });

    const result = {
      total: transacciones.length,
      conciliados: 0,
      pendientes: 0,
      matches: [],
      porTipo: {
        EGRESO: { total: 0, conciliados: 0, montoTotal: 0 },
        INGRESO: { total: 0, conciliados: 0, montoTotal: 0 }
      },
      porMetodo: {
        efectivo: { total: 0, reconciliados: 0, montoTotal: 0 },
        banco: { total: 0, reconciliados: 0, montoTotal: 0 },
        noIdentificado: { total: 0, montoTotal: 0 }
      }
    };

    // Combinar movimientos disponibles para matching
    const todosMovimientos = [...movimientosSalientes, ...movimientosOtros];
    const movimientosUsados = new Set();

    // Procesar cada transacción
    for (const trans of transacciones) {
      const tipo = (trans.tipo || '').toUpperCase();
      const montoTrans = parseFloat(trans.monto_bs) || 0;

      // Contabilizar por tipo
      if (tipo === 'EGRESO') {
        result.porTipo.EGRESO.total++;
        result.porTipo.EGRESO.montoTotal += montoTrans;
      } else if (tipo === 'INGRESO') {
        result.porTipo.INGRESO.total++;
        result.porTipo.INGRESO.montoTotal += montoTrans;
      }

      // Si no tiene monto, no se puede conciliar
      if (!montoTrans) {
        result.porMetodo.noIdentificado.total++;
        continue;
      }

      // Buscar match en movimientos bancarios
      const match = this.findBestMatch(trans, todosMovimientos, movimientosUsados);

      if (match) {
        movimientosUsados.add(match.movimiento.uuid || match.movimiento.referencia);
        result.matches.push({
          transaccion: {
            uuid: trans.uuid,
            descripcion: trans.descripcion,
            monto: montoTrans,
            tipo: tipo
          },
          movimiento: {
            uuid: match.movimiento.uuid,
            descripcion: match.movimiento.descripcion,
            monto: match.montoMovimiento,
            referencia: match.movimiento.referencia
          },
          diferencia: match.diferencia,
          tolerancia: match.tolerancia
        });

        result.conciliados++;
        result.porMetodo.banco.total++;
        result.porMetodo.banco.reconciliados++;
        result.porMetodo.banco.montoTotal += montoTrans;

        if (tipo === 'EGRESO') {
          result.porTipo.EGRESO.conciliados++;
        } else if (tipo === 'INGRESO') {
          result.porTipo.INGRESO.conciliados++;
        }
      } else {
        result.pendientes++;
        result.porMetodo.noIdentificado.total++;
        result.porMetodo.noIdentificado.montoTotal += montoTrans;
      }
    }

    logger.info('[ExpenseReconciliationService] Conciliación completada', {
      total: result.total,
      conciliados: result.conciliados,
      pendientes: result.pendientes
    });

    return result;
  }

  /**
   * Busca el mejor match para una transacción
   * @param {Object} trans - Transacción
   * @param {Array} movimientos - Movimientos bancarios disponibles
   * @param {Set} usados - IDs de movimientos ya usados
   * @returns {Object|null} Match encontrado o null
   */
  findBestMatch(trans, movimientos, usados) {
    const montoTrans = parseFloat(trans.monto_bs) || 0;
    if (!montoTrans) return null;

    let bestMatch = null;

    for (const tolerancia of this.tolerancias) {
      for (const mov of movimientos) {
        const movId = mov.uuid || mov.referencia;
        if (usados.has(movId)) continue;

        const montoMov = parseFloat(mov.monto_bs) || parseFloat(mov.monto_orig) || parseFloat(mov.monto) || 0;
        if (!montoMov) continue;

        const diferencia = Math.abs(montoTrans - montoMov);

        if (diferencia <= tolerancia) {
          // Verificar si hay coincidencia de texto (opcional pero mejora la confianza)
          const textScore = this.calculateTextScore(trans, mov);

          if (!bestMatch || diferencia < bestMatch.diferencia ||
              (diferencia === bestMatch.diferencia && textScore > bestMatch.textScore)) {
            bestMatch = {
              movimiento: mov,
              montoMovimiento: montoMov,
              diferencia,
              tolerancia,
              textScore
            };
          }

          // Si encontramos match exacto, retornar inmediatamente
          if (diferencia <= 0.5) {
            return bestMatch;
          }
        }
      }

      // Si encontramos un match en esta tolerancia, retornar
      if (bestMatch) {
        return bestMatch;
      }
    }

    return bestMatch;
  }

  /**
   * Calcula un score de similitud de texto entre transacción y movimiento
   * @param {Object} trans - Transacción
   * @param {Object} mov - Movimiento bancario
   * @returns {Number} Score entre 0 y 1
   */
  calculateTextScore(trans, mov) {
    const textTrans = [
      trans.descripcion,
      trans.referencia,
      trans.categoria
    ].filter(Boolean).join(' ').toLowerCase();

    const textMov = [
      mov.descripcion,
      mov.referencia,
      mov.beneficiario
    ].filter(Boolean).join(' ').toLowerCase();

    if (!textTrans || !textMov) return 0;

    // Extraer palabras significativas (más de 3 caracteres)
    const palabrasTrans = textTrans.match(/\b\w{4,}\b/g) || [];
    const palabrasMov = textMov.match(/\b\w{4,}\b/g) || [];

    if (palabrasTrans.length === 0) return 0;

    // Contar palabras coincidentes
    const coincidencias = palabrasTrans.filter(p => palabrasMov.includes(p)).length;

    return coincidencias / palabrasTrans.length;
  }

  /**
   * Retorna resultado vacío
   */
  emptyResult() {
    return {
      total: 0,
      conciliados: 0,
      pendientes: 0,
      matches: [],
      porTipo: {
        EGRESO: { total: 0, conciliados: 0, montoTotal: 0 },
        INGRESO: { total: 0, conciliados: 0, montoTotal: 0 }
      },
      porMetodo: {
        efectivo: { total: 0, reconciliados: 0, montoTotal: 0 },
        banco: { total: 0, reconciliados: 0, montoTotal: 0 },
        noIdentificado: { total: 0, montoTotal: 0 }
      }
    };
  }
}

module.exports = new ExpenseReconciliationService();
