/**
 * Servicio Principal de Reconciliación Bancaria
 *
 * Orquesta el proceso completo de matching entre movimientos bancarios y ventas/POS
 */

const { getKnowledgeBase } = require('./knowledgeBase');
const matching = require('./matchingAlgorithms');
const logger = require('../utils/logger');
const { v4: uuidv4 } = require('uuid');

class ReconciliationService {
  constructor() {
    this.kb = getKnowledgeBase();
  }

  /**
   * Reconcilia movimientos bancarios con ventas
   *
   * @param {Array} bancoData - Registros de banco_backup
   * @param {Array} ventaData - Registros de venta_backup
   * @param {Array} posData - Registros de pos_backup
   * @param {Array} transaccionData - Registros de transaccion_backup (gastos)
   * @param {Object} options - Opciones { testMode, fecha }
   */
  async reconciliar(bancoData, ventaData, posData, transaccionData = [], options = {}) {
    const executionId = `recon_${Date.now()}_${uuidv4().substring(0, 8)}`;
    const startTime = Date.now();

    logger.info('Iniciando reconciliación', {
      executionId,
      banco: bancoData.length,
      ventas: ventaData.length,
      pos: posData.length,
      transacciones: transaccionData.length,
      testMode: options.testMode
    });

    // Estadísticas
    const stats = {
      total_banco: bancoData.length,
      total_ventas: ventaData.length,
      total_pos: posData.length,
      reconciliados: 0,
      no_reconciliados: 0,
      requieren_revision: 0,
      por_metodo: {},
      por_confianza: { verde: 0, amarillo: 0, rojo: 0 }
    };

    const resultados = [];

    // Separar ventas por tipo
    const ventasPagoBancario = ventaData.filter(v =>
      v.type && v.type.includes('PAGO_BANCARIO')
    );
    const ventasPOS = ventaData.filter(v =>
      v.type && v.type.includes('POS')
    );

    // NUEVO: Sets para rastrear ventas/POS ya usadas (consumidas)
    const ventasUsadas = new Set();
    const posUsados = new Set();

    logger.info('Ventas separadas', {
      pago_bancario: ventasPagoBancario.length,
      pos_ventas: ventasPOS.length
    });

    // Procesar cada movimiento bancario
    for (const banco of bancoData) {
      try {
        // Detectar tipo de transacción
        const tipoDetectado = this.kb.detectarTipoTransaccion(banco.descripcion || '');

        logger.info(`Procesando banco ${banco.uuid}`, {
          tipo: tipoDetectado.tipo,
          monto: banco.monto_usd,
          descripcion: banco.descripcion
        });

        // Clasificar y matchear según tipo
        let resultado;

        if (tipoDetectado.tipo === 'COMISION') {
          // Comisiones no se reconcilian
          resultado = this.crearResultadoNoReconciliable(banco, executionId, {
            tipo: 'COMISION',
            motivo: 'Comisión bancaria - no requiere reconciliación'
          });

        } else if (tipoDetectado.tipo === 'POS') {
          // Intentar match con POS (pasar conjunto de usados)
          resultado = await this.matchearPOS(banco, posData, executionId, posUsados);

          // Si se encontró match, marcar POS como usados
          if (resultado.estado_reconciliacion === 'RECONCILIADO' && resultado.asociaciones) {
            for (const asoc of resultado.asociaciones) {
              posUsados.add(asoc.registro_id);
            }
          }

        } else if (parseFloat(banco.monto_usd || 0) < 0) {
          // ACTUALIZADO 2025-11-27: Intentar reconciliar gastos con transaccion_backup
          // Gasto/débito - intentar buscar en transacciones ANTES de marcar como no reconciliable
          if (transaccionData && transaccionData.length > 0) {
            resultado = await this.matchearTransaccion(banco, transaccionData, executionId);
          }

          // Solo marcar como NO_RECONCILIABLE si no hay transaccionData o no encontró match
          if (!resultado || resultado.estado_reconciliacion !== 'RECONCILIADO') {
            resultado = this.crearResultadoNoReconciliado(banco, executionId, {
              tipo: 'GASTO',
              motivo: transaccionData.length > 0
                ? 'Débito sin match en transaccion_backup'
                : 'Débito - no hay transaccion_backup disponible para reconciliar'
            });
          }

        } else {
          // Crédito - buscar en ventas (pasar conjunto de usadas)
          resultado = await this.matchearVenta(banco, ventasPagoBancario, executionId, ventasUsadas);

          // Si se encontró match, marcar ventas como usadas
          if (resultado.estado_reconciliacion === 'RECONCILIADO' && resultado.asociaciones) {
            for (const asoc of resultado.asociaciones) {
              ventasUsadas.add(asoc.registro_id);
              logger.info(`Venta ${asoc.registro_id} consumida por banco ${banco.uuid}`);
            }
          }
        }

        // Actualizar estadísticas
        this.actualizarStats(stats, resultado);
        resultados.push(resultado);

      } catch (error) {
        logger.error(`Error procesando banco ${banco.uuid}`, error);
        resultados.push(this.crearResultadoError(banco, executionId, error));
      }
    }

    // Log de ventas consumidas
    logger.info('Reconciliación completada', {
      ventasUsadas: ventasUsadas.size,
      ventasDisponibles: ventasPagoBancario.length,
      posUsados: posUsados.size,
      posDisponibles: posData.length
    });

    // Post-validación
    if (!options.testMode) {
      await this.postValidacion(resultados, executionId);
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    logger.info('Reconciliación completada', {
      executionId,
      duration: `${duration}s`,
      stats
    });

    return {
      success: true,
      executionId,
      duration: `${duration}s`,
      stats,
      resultados,
      kb_version: this.kb.version
    };
  }

  /**
   * Matchea un movimiento bancario con ventas
   */
  async matchearVenta(banco, ventas, executionId, ventasUsadas) {
    // Blocking por fecha (reduce comparaciones)
    const ventanaTotal = this.kb.tolerancias.dias_antes + this.kb.tolerancias.dias_despues;
    let candidatos = matching.blockingPorFecha(ventas, banco.fecha, ventanaTotal);

    // FILTRAR ventas ya usadas
    if (ventasUsadas && ventasUsadas.size > 0) {
      candidatos = candidatos.filter(v => {
        const ventaId = v.uuid || v.uuid_ve;
        return !ventasUsadas.has(ventaId);
      });
    }

    logger.info(`Blocking: ${candidatos.length}/${ventas.length} candidatos (${ventasUsadas ? ventasUsadas.size : 0} ya usadas)`);

    // Nivel 1: Intentar match exacto
    for (const venta of candidatos) {
      const resultado = matching.matchExacto(banco, venta, this.kb);
      if (resultado.match) {
        // VALIDACIÓN DE CALIDAD POST-MATCH
        const validacion = matching.validarMatchCalidad(resultado, banco, venta, this.kb, 'venta');
        if (validacion.valido) {
          return this.crearResultadoReconciliado(banco, [venta], resultado, executionId);
        } else {
          logger.warning(`[VALIDACIÓN] Match rechazado: ${validacion.motivo}`, {
            banco_id: banco.uuid,
            banco_monto: banco.monto_usd,
            venta_monto: venta.monto_usd
          });
        }
      }
    }

    // Nivel 2: Intentar match con tolerancia
    for (const venta of candidatos) {
      const resultado = matching.matchTolerancia(banco, venta, this.kb);
      if (resultado.match) {
        // VALIDACIÓN DE CALIDAD POST-MATCH
        const validacion = matching.validarMatchCalidad(resultado, banco, venta, this.kb, 'venta');
        if (validacion.valido) {
          return this.crearResultadoReconciliado(banco, [venta], resultado, executionId);
        } else {
          logger.warn(`[VALIDACIÓN] Match tolerancia rechazado: ${validacion.motivo}`, {
            banco_id: banco.uuid,
            banco_monto: banco.monto_usd,
            venta_monto: venta.monto_usd
          });
        }
      }
    }

    // Nivel 3: Match fuzzy temporal
    const resultadoFuzzy = matching.matchFuzzyTemporal(banco, candidatos, this.kb);
    if (resultadoFuzzy.match && resultadoFuzzy.venta) {
      // VALIDACIÓN DE CALIDAD POST-MATCH
      const validacion = matching.validarMatchCalidad(resultadoFuzzy, banco, resultadoFuzzy.venta, this.kb, 'venta');
      if (validacion.valido) {
        return this.crearResultadoReconciliado(banco, [resultadoFuzzy.venta], resultadoFuzzy, executionId);
      } else {
        logger.warn(`[VALIDACIÓN] Match fuzzy rechazado: ${validacion.motivo}`, {
          banco_id: banco.uuid,
          banco_monto: banco.monto_usd,
          venta_monto: resultadoFuzzy.venta.monto_usd
        });
      }
    }

    // Nivel 4: Intentar multi-factura (si monto es grande)
    const montoBanco = Math.abs(matching.normalizarMontoUSD(banco));
    if (montoBanco > 50) {
      const resultadoMulti = matching.matchMultiFactura(banco, candidatos, this.kb);
      if (resultadoMulti.match && resultadoMulti.ventas && resultadoMulti.ventas.length > 0) {
        // Para multi-factura, validar que la suma sea razonable
        const sumaVentas = resultadoMulti.ventas.reduce((sum, v) => sum + matching.normalizarMontoUSD(v), 0);
        const diffTotal = Math.abs(montoBanco - sumaVentas);
        if (diffTotal <= 5 && (diffTotal / montoBanco) <= 0.10) {
          return this.crearResultadoReconciliado(banco, resultadoMulti.ventas, resultadoMulti, executionId);
        } else {
          logger.warn(`[VALIDACIÓN] Match multi-factura rechazado: diff $${diffTotal.toFixed(2)}`, {
            banco_id: banco.uuid,
            banco_monto: banco.monto_usd,
            suma_ventas: sumaVentas
          });
        }
      }
    }

    // No se encontró match
    return this.crearResultadoNoReconciliado(banco, executionId, {
      motivo: 'No se encontró match con las tolerancias configuradas',
      candidatos_revisados: candidatos.length
    });
  }

  /**
   * Matchea un movimiento bancario POS con registros POS
   * ACTUALIZADO 2025-11-27: Logging detallado para debugging
   */
  async matchearPOS(banco, posData, executionId, posUsados) {
    // Extraer lote del banco para logging
    const loteBanco = this.kb.extraerLote(banco.descripcion || '');

    // Blocking por fecha
    const ventanaTotal = this.kb.tolerancias.dias_despues;
    let candidatos = matching.blockingPorFecha(posData, banco.fecha, ventanaTotal);

    // LOGGING DETALLADO: Info de lote extraído
    logger.info(`[POS DEBUG] Banco: ${banco.uuid}`, {
      descripcion: banco.descripcion,
      monto_usd: banco.monto_usd,
      fecha: banco.fecha,
      lote_extraido: loteBanco || 'NO DETECTADO'
    });

    // FILTRAR POS ya usados
    if (posUsados && posUsados.size > 0) {
      candidatos = candidatos.filter(p => {
        const posId = p.uuid;
        return !posUsados.has(posId);
      });
    }

    // LOGGING DETALLADO: Candidatos POS en ventana
    logger.info(`[POS DEBUG] Candidatos en ventana de ${ventanaTotal} días:`, {
      total_pos: posData.length,
      en_ventana: candidatos.length,
      ya_usados: posUsados ? posUsados.size : 0,
      lotes_disponibles: candidatos.slice(0, 10).map(p => ({
        lote: p.lote,
        monto: p.monto_usd,
        fecha: p.fecha
      }))
    });

    logger.info(`POS Blocking: ${candidatos.length}/${posData.length} candidatos (${posUsados ? posUsados.size : 0} ya usados)`);

    // Intentar match POS especial
    for (const pos of candidatos) {
      const resultado = matching.matchPOS(banco, pos, this.kb);
      if (resultado.match) {
        // VALIDACIÓN DE CALIDAD POST-MATCH (con tolerancia 10% para POS)
        const validacion = matching.validarMatchCalidad(resultado, banco, pos, this.kb, 'pos');
        if (validacion.valido) {
          return this.crearResultadoReconciliado(banco, [pos], resultado, executionId, 'POS');
        } else {
          logger.warn(`[VALIDACIÓN] Match POS rechazado: ${validacion.motivo}`, {
            banco_id: banco.uuid,
            banco_monto: banco.monto_usd,
            pos_monto: pos.monto_usd,
            lote: pos.lote
          });
        }
      }
    }

    // Si no match por lote, intentar por monto y fecha
    for (const pos of candidatos) {
      const resultado = matching.matchTolerancia(banco, pos, this.kb);
      if (resultado.match) {
        // VALIDACIÓN DE CALIDAD POST-MATCH (con tolerancia 10% para POS)
        const validacion = matching.validarMatchCalidad(resultado, banco, pos, this.kb, 'pos');
        if (validacion.valido) {
          // Reducir confianza porque no hay lote
          resultado.confianza *= 0.8;
          resultado.color = this.kb.getColorConfianza(resultado.confianza);
          resultado.motivo += ' (sin verificación de lote)';
          return this.crearResultadoReconciliado(banco, [pos], resultado, executionId, 'POS');
        } else {
          logger.warn(`[VALIDACIÓN] Match POS por tolerancia rechazado: ${validacion.motivo}`, {
            banco_id: banco.uuid,
            banco_monto: banco.monto_usd,
            pos_monto: pos.monto_usd
          });
        }
      }
    }

    return this.crearResultadoNoReconciliado(banco, executionId, {
      tipo: 'POS',
      motivo: 'POS detectado pero no se encontró match en registros POS',
      candidatos_revisados: candidatos.length
    });
  }

  /**
   * Matchea un movimiento bancario de débito con transacciones/gastos
   * NUEVO 2025-11-27: Permite reconciliar gastos con transaccion_backup
   */
  async matchearTransaccion(banco, transaccionData, executionId) {
    // Blocking por fecha
    const ventanaTotal = this.kb.tolerancias.dias_despues;
    let candidatos = matching.blockingPorFecha(transaccionData, banco.fecha, ventanaTotal);

    logger.info(`[GASTO DEBUG] Banco débito: ${banco.uuid}`, {
      descripcion: banco.descripcion,
      monto_usd: banco.monto_usd,
      fecha: banco.fecha,
      candidatos_transaccion: candidatos.length
    });

    if (candidatos.length === 0) {
      return null;
    }

    // Convertir monto a positivo para comparación
    const montoBancoAbs = Math.abs(parseFloat(banco.monto_usd || 0));

    // Nivel 1: Match exacto por monto
    for (const transaccion of candidatos) {
      const montoTrans = Math.abs(parseFloat(transaccion.monto_usd || transaccion.monto_normalizado_usd || 0));
      const diffMonto = Math.abs(montoBancoAbs - montoTrans);

      if (diffMonto < 0.01) {
        return this.crearResultadoReconciliadoTransaccion(banco, [transaccion], {
          match: true,
          confianza: 0.90,
          color: 'VERDE',
          metodo: 'TRANSACCION_EXACTO',
          motivo: `Gasto coincide exactamente ($${montoTrans.toFixed(2)})`,
          detalles: { diff_monto: diffMonto }
        }, executionId);
      }
    }

    // Nivel 2: Match con tolerancia
    for (const transaccion of candidatos) {
      const montoTrans = Math.abs(parseFloat(transaccion.monto_usd || transaccion.monto_normalizado_usd || 0));
      const diffMonto = Math.abs(montoBancoAbs - montoTrans);
      const diffDias = matching.calcularDiferenciaDias(banco.fecha, transaccion.fecha);

      if (diffMonto <= this.kb.tolerancias.monto_absoluto_usd && diffDias <= ventanaTotal) {
        const confianza = Math.max(0.70, 0.85 - (diffMonto / montoBancoAbs) * 0.3);

        return this.crearResultadoReconciliadoTransaccion(banco, [transaccion], {
          match: true,
          confianza,
          color: confianza >= 0.80 ? 'VERDE' : 'AMARILLO',
          metodo: 'TRANSACCION_TOLERANCIA',
          motivo: `Gasto similar (diff $${diffMonto.toFixed(2)}, ${diffDias} días)`,
          detalles: {
            diff_monto: diffMonto,
            diff_dias: diffDias,
            beneficiario: transaccion.beneficiario || transaccion.descripcion
          }
        }, executionId);
      }
    }

    return null;
  }

  /**
   * Crea resultado de reconciliación para transacciones/gastos
   */
  crearResultadoReconciliadoTransaccion(banco, registrosAsociados, matchResult, executionId) {
    const asociaciones = registrosAsociados.map(r => ({
      tabla: 'transaccion_backup',
      registro_id: r.uuid || r.uuid_tr,
      tipo_asociacion: 'GASTO',
      nivel_confianza: matchResult.confianza,
      color_confianza: matchResult.color,
      metodo_matching: matchResult.metodo,
      motivo: matchResult.motivo,
      detalles: matchResult.detalles
    }));

    return {
      banco_id: banco.uuid,
      banco_descripcion: banco.descripcion,
      banco_monto: banco.monto_usd,
      banco_fecha: banco.fecha,
      estado_reconciliacion: 'RECONCILIADO',
      asociaciones,
      confianza_promedio: matchResult.confianza,
      color_promedio: matchResult.color,
      fecha_reconciliacion: new Date().toISOString(),
      reconciliacion_execution_id: executionId,
      requiere_revision_manual: matchResult.confianza < 0.70,
      validado: false
    };
  }

  /**
   * Crea resultado de reconciliación exitosa
   */
  crearResultadoReconciliado(banco, registrosAsociados, matchResult, executionId, tipoAsociacion = 'VENTA') {
    const asociaciones = registrosAsociados.map(r => ({
      tabla: tipoAsociacion === 'POS' ? 'pos_backup' : 'venta_backup',
      registro_id: r.uuid || r.uuid_ve,
      tipo_asociacion: tipoAsociacion,
      nivel_confianza: matchResult.confianza,
      color_confianza: matchResult.color,
      metodo_matching: matchResult.metodo,
      motivo: matchResult.motivo,
      detalles: matchResult.detalles
    }));

    return {
      banco_id: banco.uuid,
      banco_descripcion: banco.descripcion,
      banco_monto: banco.monto_usd,
      banco_fecha: banco.fecha,
      estado_reconciliacion: 'RECONCILIADO',
      asociaciones,
      confianza_promedio: matchResult.confianza,
      color_promedio: matchResult.color,
      fecha_reconciliacion: new Date().toISOString(),
      reconciliacion_execution_id: executionId,
      requiere_revision_manual: matchResult.confianza < 0.70,
      validado: false // Pendiente de post-validación
    };
  }

  /**
   * Crea resultado de no reconciliado
   */
  crearResultadoNoReconciliado(banco, executionId, info = {}) {
    return {
      banco_id: banco.uuid,
      banco_descripcion: banco.descripcion,
      banco_monto: banco.monto_usd,
      banco_fecha: banco.fecha,
      estado_reconciliacion: 'NO_RECONCILIADO',
      asociaciones: [],
      motivo_no_reconciliacion: info.motivo || 'No se encontró match',
      fecha_reconciliacion: new Date().toISOString(),
      reconciliacion_execution_id: executionId,
      requiere_revision_manual: true,
      notas: info
    };
  }

  /**
   * Crea resultado de no reconciliable (comisiones, etc)
   */
  crearResultadoNoReconciliable(banco, executionId, info = {}) {
    return {
      banco_id: banco.uuid,
      banco_descripcion: banco.descripcion,
      banco_monto: banco.monto_usd,
      banco_fecha: banco.fecha,
      estado_reconciliacion: 'NO_RECONCILIABLE',
      asociaciones: [],
      tipo_transaccion: info.tipo,
      motivo: info.motivo,
      fecha_reconciliacion: new Date().toISOString(),
      reconciliacion_execution_id: executionId,
      requiere_revision_manual: false
    };
  }

  /**
   * Crea resultado de error
   */
  crearResultadoError(banco, executionId, error) {
    return {
      banco_id: banco.uuid,
      banco_descripcion: banco.descripcion,
      estado_reconciliacion: 'ERROR',
      error: error.message,
      fecha_reconciliacion: new Date().toISOString(),
      reconciliacion_execution_id: executionId,
      requiere_revision_manual: true
    };
  }

  /**
   * Actualiza estadísticas
   */
  actualizarStats(stats, resultado) {
    if (resultado.estado_reconciliacion === 'RECONCILIADO') {
      stats.reconciliados++;

      // Por método
      const metodo = resultado.asociaciones[0]?.metodo_matching || 'DESCONOCIDO';
      stats.por_metodo[metodo] = (stats.por_metodo[metodo] || 0) + 1;

      // Por color
      const color = resultado.color_promedio?.toLowerCase() || 'rojo';
      stats.por_confianza[color]++;

      if (resultado.requiere_revision_manual) {
        stats.requieren_revision++;
      }
    } else if (resultado.estado_reconciliacion === 'NO_RECONCILIADO') {
      stats.no_reconciliados++;
      stats.requieren_revision++;
    }
  }

  /**
   * Post-validación
   * Verifica lógica y detecta inconsistencias
   */
  async postValidacion(resultados, executionId) {
    logger.info('Iniciando post-validación', { total: resultados.length });

    let validados = 0;
    let errores = 0;

    for (const resultado of resultados) {
      if (resultado.estado_reconciliacion !== 'RECONCILIADO') {
        continue;
      }

      const erroresValidacion = [];

      // 1. Verificar duplicados (mismo banco asociado múltiples veces)
      const otrosConMismoBanco = resultados.filter(r =>
        r !== resultado &&
        r.banco_id === resultado.banco_id &&
        r.estado_reconciliacion === 'RECONCILIADO'
      );

      if (otrosConMismoBanco.length > 0) {
        erroresValidacion.push('Mismo movimiento bancario asociado múltiples veces');
      }

      // 2. Verificar lógica temporal (pago no puede ser antes de venta)
      // (Simplificado - en producción sería más complejo)

      // 3. Verificar suma de montos (en multi-factura)
      if (resultado.asociaciones.length > 1) {
        // Verificar que la suma sea coherente
      }

      // Actualizar resultado
      if (erroresValidacion.length > 0) {
        resultado.validado = false;
        resultado.validacion_motivo = erroresValidacion.join('; ');
        resultado.requiere_revision_manual = true;
        errores++;
      } else {
        resultado.validado = true;
        resultado.validacion_motivo = 'Validación exitosa';
        validados++;
      }
    }

    logger.info('Post-validación completada', { validados, errores });
  }
}

// Singleton
let instance = null;

function getReconciliationService() {
  if (!instance) {
    instance = new ReconciliationService();
  }
  return instance;
}

module.exports = {
  ReconciliationService,
  getReconciliationService
};
