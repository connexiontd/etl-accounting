/**
 * SERVICIO: Conciliación por Etapas Progresivas
 *
 * Implementa 6 etapas secuenciales de matching de transacciones:
 * 1. ±0.5 Bs
 * 2. ±1 Bs
 * 3. ±2 Bs
 * 4. ±10 Bs
 * 5. ±20 Bs
 * 6. ±10% (solo para POS)
 *
 * Cada etapa solo procesa transacciones no conciliadas de etapas anteriores.
 * Esto maximiza la precisión y evita duplicados.
 */

const logger = require('../utils/logger');

class ReconciliationStages {
  constructor() {
    // Definición de las 6 etapas con sus tolerancias
    this.stages = [
      { id: 1, name: 'Exactos ±0.5 Bs', tolerance: 0.5, type: 'absolute' },
      { id: 2, name: 'Cercanos ±1 Bs', tolerance: 1.0, type: 'absolute' },
      { id: 3, name: 'Similares ±2 Bs', tolerance: 2.0, type: 'absolute' },
      { id: 4, name: 'Aproximados ±10 Bs', tolerance: 10.0, type: 'absolute' },
      { id: 5, name: 'Amplios ±20 Bs', tolerance: 20.0, type: 'absolute' },
      { id: 6, name: 'POS ±10%', tolerance: 0.10, type: 'percentage' }
    ];
  }

  /**
   * Ejecuta todas las etapas de conciliación secuencialmente
   * @param {Array} ventas - Transacciones de venta
   * @param {Array} movimientosBanco - Movimientos bancarios
   * @param {Function} progressCallback - Callback para reportar progreso
   * @returns {Object} Resultado con matches y pendientes por etapa
   */
  async reconcileAllStages(ventas, movimientosBanco, progressCallback = null) {
    logger.info('[ReconciliationStages] Iniciando conciliación por etapas', {
      totalVentas: ventas.length,
      totalMovimientos: movimientosBanco.length
    });

    const results = {
      stages: [],
      totalMatches: 0,
      ventasPendientes: [...ventas],
      movimientosPendientes: [...movimientosBanco],
      summary: {}
    };

    // UUIDs de transacciones ya conciliadas para evitar duplicados
    const ventasConciliadasIds = new Set();
    const movimientosConciliadosIds = new Set();

    // Ejecutar cada etapa secuencialmente
    for (const stage of this.stages) {
      logger.info(`[ReconciliationStages] Iniciando etapa ${stage.id}: ${stage.name}`);

      // Reportar progreso
      if (progressCallback) {
        await progressCallback({
          etapa: stage.id,
          nombre: stage.name,
          progreso: Math.round((stage.id / this.stages.length) * 100)
        });
      }

      // Filtrar solo pendientes (usar uuid o id)
      const ventasPendientes = results.ventasPendientes.filter(
        v => !ventasConciliadasIds.has(v.uuid || v.id)
      );
      const movimientosPendientes = results.movimientosPendientes.filter(
        m => !movimientosConciliadosIds.has(m.uuid || m.id)
      );

      // Ejecutar etapa
      const stageResult = await this.executeStage(
        stage,
        ventasPendientes,
        movimientosPendientes
      );

      // Registrar UUIDs/IDs conciliados
      stageResult.matches.forEach(match => {
        ventasConciliadasIds.add(match.venta.uuid || match.venta.id);
        movimientosConciliadosIds.add(match.movimiento.uuid || match.movimiento.id);
      });

      results.stages.push({
        ...stage,
        matches: stageResult.matches.length,
        matchDetails: stageResult.matches
      });

      results.totalMatches += stageResult.matches.length;

      logger.info(`[ReconciliationStages] Etapa ${stage.id} completada`, {
        matches: stageResult.matches.length,
        ventasPendientes: ventasPendientes.length - stageResult.matches.length,
        movimientosPendientes: movimientosPendientes.length - stageResult.matches.length
      });
    }

    // Actualizar pendientes finales (usar uuid o id)
    results.ventasPendientes = ventas.filter(
      v => !ventasConciliadasIds.has(v.uuid || v.id)
    );
    results.movimientosPendientes = movimientosBanco.filter(
      m => !movimientosConciliadosIds.has(m.uuid || m.id)
    );

    // Generar resumen
    results.summary = {
      totalVentas: ventas.length,
      totalMovimientos: movimientosBanco.length,
      totalConciliados: results.totalMatches,
      ventasPendientes: results.ventasPendientes.length,
      movimientosPendientes: results.movimientosPendientes.length,
      tasaConciliacion: (results.totalMatches / ventas.length * 100).toFixed(2) + '%'
    };

    logger.info('[ReconciliationStages] Conciliación por etapas completada', results.summary);

    return results;
  }

  /**
   * Ejecuta una etapa específica de conciliación
   * @param {Object} stage - Definición de la etapa
   * @param {Array} ventas - Ventas pendientes
   * @param {Array} movimientos - Movimientos pendientes
   * @returns {Object} Matches encontrados en esta etapa
   */
  async executeStage(stage, ventas, movimientos) {
    const matches = [];

    for (const venta of ventas) {
      // Para etapa 6 (POS ±10%), solo procesar si es POS
      if (stage.id === 6 && !this.isPOSTransaction(venta)) {
        continue;
      }

      // Buscar match en movimientos
      const match = this.findBestMatch(venta, movimientos, stage);

      if (match) {
        matches.push({
          venta,
          movimiento: match.movimiento,
          diferencia: match.diferencia,
          score: match.score,
          etapa: stage.id,
          nombreEtapa: stage.name
        });

        // Remover movimiento de candidatos para esta etapa (usar uuid o id)
        const matchId = match.movimiento.uuid || match.movimiento.id;
        movimientos = movimientos.filter(m => (m.uuid || m.id) !== matchId);
      }
    }

    return { matches };
  }

  /**
   * Encuentra el mejor match para una venta dentro de una etapa
   * @param {Object} venta - Transacción de venta
   * @param {Array} movimientos - Movimientos candidatos
   * @param {Object} stage - Definición de la etapa
   * @returns {Object|null} Mejor match o null
   */
  findBestMatch(venta, movimientos, stage) {
    // FIXED (2025-12-01): Use fallback chain for venta monto
    const montoVenta = parseFloat(venta.monto_bs) || parseFloat(venta.monto) || parseFloat(venta.total) || 0;
    let bestMatch = null;
    let bestScore = 0;

    for (const movimiento of movimientos) {
      // FIXED (2025-12-01): Use fallback chain for movimiento monto (monto_bs, monto_orig, monto)
      const montoMovimiento = parseFloat(movimiento.monto_bs) || parseFloat(movimiento.monto_orig) || parseFloat(movimiento.monto) || 0;

      // Calcular diferencia
      const diferencia = Math.abs(montoVenta - montoMovimiento);

      // Verificar tolerancia según tipo de etapa
      let withinTolerance = false;

      if (stage.type === 'absolute') {
        // Tolerancia absoluta (±X Bs)
        withinTolerance = diferencia <= stage.tolerance;
      } else if (stage.type === 'percentage') {
        // Tolerancia porcentual (±X%)
        const toleranciaAbsoluta = montoVenta * stage.tolerance;
        withinTolerance = diferencia <= toleranciaAbsoluta;
      }

      if (!withinTolerance) continue;

      // Calcular score (mientras menor la diferencia, mejor el score)
      const score = this.calculateMatchScore(venta, movimiento, diferencia);

      if (score > bestScore) {
        bestScore = score;
        bestMatch = {
          movimiento,
          diferencia,
          score
        };
      }
    }

    return bestMatch;
  }

  /**
   * Calcula un score de calidad del match
   * @param {Object} venta - Venta
   * @param {Object} movimiento - Movimiento bancario
   * @param {Number} diferencia - Diferencia en montos
   * @returns {Number} Score entre 0 y 1
   */
  calculateMatchScore(venta, movimiento, diferencia) {
    let score = 0;

    try {
      // 1. Score por diferencia de monto (40% del score total)
      const montoVenta = parseFloat(venta.monto_bs) || parseFloat(venta.monto) || parseFloat(venta.total) || 0;
      const scoreMontoBase = montoVenta > 0 ? (1 - (diferencia / montoVenta)) : 0;
      score += Math.max(0, scoreMontoBase) * 0.4;

      // 2. Score por coincidencia de fecha (30% del score)
      // Handle date objects - they may have a .value property
      let fechaVenta = null;
      let fechaMovimiento = null;

      if (venta.fecha) {
        const fechaStr = venta.fecha.value || venta.fecha;
        fechaVenta = new Date(fechaStr);
      }

      if (movimiento.fecha) {
        const fechaStr = movimiento.fecha.value || movimiento.fecha;
        fechaMovimiento = new Date(fechaStr);
      }

      if (fechaVenta && fechaMovimiento && !isNaN(fechaVenta.getTime()) && !isNaN(fechaMovimiento.getTime())) {
        const diasDiferencia = Math.abs(
          (fechaVenta - fechaMovimiento) / (1000 * 60 * 60 * 24)
        );
        const scoreFecha = Math.max(0, 1 - (diasDiferencia / 7)); // Decae en 7 días
        score += scoreFecha * 0.3;
      }

      // 3. Score por coincidencia de texto (20% del score)
      const textScore = this.calculateTextSimilarity(venta, movimiento);
      score += (textScore || 0) * 0.2;

      // 4. Score por coincidencia de método de pago (10% del score)
      if (venta.metodo_pago && movimiento.tipo) {
        const metodosEquivalentes = {
          'ZELLE': ['ZELLE', 'TRANSFERENCIA'],
          'TRANSFERENCIA': ['TRANSFERENCIA', 'TRF'],
          'POS': ['POS', 'PUNTO DE VENTA', 'TDC'],
          'PAGO_MOVIL': ['PAGO MOVIL', 'PM', 'C2P']
        };

        const metodosVenta = metodosEquivalentes[(venta.metodo_pago || '').toUpperCase()] || [];
        if (metodosVenta.some(m => (movimiento.tipo || '').toUpperCase().includes(m))) {
          score += 0.1;
        }
      }
    } catch (err) {
      logger.warning('[ReconciliationStages] Error calculating score:', { error: err.message });
      return 0.1; // Return minimum positive score on error
    }

    // Ensure we return a valid number
    const finalScore = Math.min(1, Math.max(0, score || 0.1));
    return isNaN(finalScore) ? 0.1 : finalScore;
  }

  /**
   * Calcula similitud de texto entre venta y movimiento
   * @param {Object} venta - Venta
   * @param {Object} movimiento - Movimiento
   * @returns {Number} Score entre 0 y 1
   */
  calculateTextSimilarity(venta, movimiento) {
    const textVenta = [
      venta.cliente,
      venta.descripcion,
      venta.num_factura,
      venta.referencia
    ].filter(Boolean).join(' ').toLowerCase();

    const textMovimiento = [
      movimiento.descripcion,
      movimiento.referencia,
      movimiento.beneficiario
    ].filter(Boolean).join(' ').toLowerCase();

    if (!textVenta || !textMovimiento) return 0;

    // Extraer números (referencias, facturas, cédulas)
    const numerosVenta = textVenta.match(/\d+/g) || [];
    const numerosMovimiento = textMovimiento.match(/\d+/g) || [];

    // Score por números coincidentes
    const coincidencias = numerosVenta.filter(n =>
      numerosMovimiento.includes(n)
    ).length;

    return numerosVenta.length > 0
      ? Math.min(1, coincidencias / numerosVenta.length)
      : 0;
  }

  /**
   * Determina si una transacción es de tipo POS
   * @param {Object} transaction - Transacción
   * @returns {Boolean} True si es POS
   */
  isPOSTransaction(transaction) {
    const metodoPago = (transaction.metodo_pago || '').toUpperCase();
    const descripcion = (transaction.descripcion || '').toUpperCase();
    const tipo = (transaction.tipo || '').toUpperCase();

    const posKeywords = ['POS', 'PUNTO DE VENTA', 'TDC', 'TARJETA'];

    return posKeywords.some(keyword =>
      metodoPago.includes(keyword) ||
      descripcion.includes(keyword) ||
      tipo.includes(keyword)
    );
  }
}

module.exports = new ReconciliationStages();
