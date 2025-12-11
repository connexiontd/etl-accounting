/**
 * POS Reconciliation Service
 * Concilia lotes de POS (TDC/TDB) del banco con ventas pendientes
 *
 * Estructura de lotes POS en banco:
 * - TDC = Tarjeta de Crédito (ej: "TDC 0052450906 L.000536 20251122 000536")
 * - TDB = Tarjeta de Débito/Capital (ej: "TDB CAPIT. 0052450906 L.000536 30687")
 *
 * Los lotes TDC y TDB con el mismo número L.XXXXXX corresponden al mismo día de ventas.
 * TDC tiene fecha explícita (20251122), TDB usa código 30687.
 */

const logger = require('../utils/logger');

class POSReconciliationService {
  constructor() {
    this.enabled = true;
    // Patrones para identificar movimientos POS
    this.patterns = {
      TDC: /^TDC\s+(\d+)\s+L\.(\d+)\s+(\d{8})/i,  // TDC {terminal} L.{lote} {fecha}
      TDB: /^TDB\s+CAPIT\.\s+(\d+)\s+L\.(\d+)/i    // TDB CAPIT. {terminal} L.{lote}
    };
    // Tolerancia para comparación de totales (10%)
    this.tolerancia = 0.10;
  }

  /**
   * Extrae y agrupa los lotes POS del banco
   * @param {Array} movimientosBanco - Movimientos del banco
   * @returns {Object} Lotes agrupados por número de lote
   */
  extractPOSBatches(movimientosBanco) {
    const lotes = {};

    for (const mov of movimientosBanco) {
      const desc = (mov.descripcion || '').trim();
      const monto = parseFloat(mov.monto_bs) || parseFloat(mov.monto_orig) || parseFloat(mov.monto) || 0;

      // Intentar match TDC
      let match = desc.match(this.patterns.TDC);
      if (match) {
        const terminal = match[1];
        const loteNum = match[2];
        const fechaLote = this.parseFechaLote(match[3]);
        const key = `${terminal}_${loteNum}`;

        if (!lotes[key]) {
          lotes[key] = {
            terminal,
            loteNum,
            fechaLote,
            fechaBanco: mov.fecha,
            movimientos: [],
            totalTDC: 0,
            totalTDB: 0,
            totalGeneral: 0
          };
        }
        lotes[key].movimientos.push({ ...mov, tipo: 'TDC', monto });
        lotes[key].totalTDC += monto;
        lotes[key].totalGeneral += monto;
        continue;
      }

      // Intentar match TDB
      match = desc.match(this.patterns.TDB);
      if (match) {
        const terminal = match[1];
        const loteNum = match[2];
        const key = `${terminal}_${loteNum}`;

        if (!lotes[key]) {
          lotes[key] = {
            terminal,
            loteNum,
            fechaLote: null,  // TDB no tiene fecha explícita
            fechaBanco: mov.fecha,
            movimientos: [],
            totalTDC: 0,
            totalTDB: 0,
            totalGeneral: 0
          };
        }
        lotes[key].movimientos.push({ ...mov, tipo: 'TDB', monto });
        lotes[key].totalTDB += monto;
        lotes[key].totalGeneral += monto;
      }
    }

    return lotes;
  }

  /**
   * Convierte fecha de lote (YYYYMMDD) a objeto Date
   * @param {string} fechaStr - Fecha en formato YYYYMMDD
   * @returns {Date|null} Fecha parseada o null
   */
  parseFechaLote(fechaStr) {
    if (!fechaStr || fechaStr.length !== 8) return null;
    const year = parseInt(fechaStr.substring(0, 4));
    const month = parseInt(fechaStr.substring(4, 6)) - 1;
    const day = parseInt(fechaStr.substring(6, 8));
    return new Date(year, month, day);
  }

  /**
   * Agrupa ventas pendientes por fecha
   * @param {Array} ventasPendientes - Ventas sin conciliar
   * @returns {Object} Ventas agrupadas por fecha
   */
  groupVentasByDate(ventasPendientes) {
    const grupos = {};

    for (const venta of ventasPendientes) {
      // Handle date objects
      let fechaStr = venta.fecha;
      if (fechaStr && typeof fechaStr === 'object' && fechaStr.value) {
        fechaStr = fechaStr.value;
      }
      if (!fechaStr) continue;

      // Normalizar fecha a YYYY-MM-DD
      const fecha = fechaStr.toString().substring(0, 10);

      if (!grupos[fecha]) {
        grupos[fecha] = {
          ventas: [],
          total: 0,
          count: 0
        };
      }
      const monto = parseFloat(venta.monto_bs) || parseFloat(venta.monto) || parseFloat(venta.total) || 0;
      grupos[fecha].ventas.push(venta);
      grupos[fecha].total += monto;
      grupos[fecha].count++;
    }

    return grupos;
  }

  /**
   * Intenta encontrar coincidencias entre lotes POS y ventas pendientes
   * @param {Object} lotes - Lotes POS extraídos del banco
   * @param {Array} ventasPendientes - Ventas sin conciliar
   * @returns {Object} Resultado con matches potenciales y candidatos
   */
  findPotentialMatches(lotes, ventasPendientes) {
    const ventasPorFecha = this.groupVentasByDate(ventasPendientes);
    const matches = [];
    const candidatos = [];

    for (const [key, lote] of Object.entries(lotes)) {
      // Determinar fecha a buscar
      let fechaBusqueda = null;
      if (lote.fechaLote) {
        fechaBusqueda = lote.fechaLote.toISOString().substring(0, 10);
      } else if (lote.fechaBanco) {
        // Handle date object
        let fechaStr = lote.fechaBanco;
        if (typeof fechaStr === 'object' && fechaStr.value) {
          fechaStr = fechaStr.value;
        }
        // Buscar un día antes (los lotes se depositan al día siguiente)
        const fecha = new Date(fechaStr);
        fecha.setDate(fecha.getDate() - 1);
        fechaBusqueda = fecha.toISOString().substring(0, 10);
      }

      const candidato = {
        loteKey: key,
        terminal: lote.terminal,
        loteNum: lote.loteNum,
        fechaLote: lote.fechaLote ? lote.fechaLote.toISOString().substring(0, 10) : null,
        fechaBanco: lote.fechaBanco,
        totalTDC: lote.totalTDC,
        totalTDB: lote.totalTDB,
        totalLote: lote.totalGeneral,
        ventasEncontradas: null,
        totalVentas: null,
        diferencia: null,
        diferenciaPercent: null,
        estado: 'pendiente'
      };

      // Buscar ventas de esa fecha
      if (fechaBusqueda && ventasPorFecha[fechaBusqueda]) {
        const grupo = ventasPorFecha[fechaBusqueda];
        candidato.ventasEncontradas = grupo.count;
        candidato.totalVentas = grupo.total;
        candidato.diferencia = Math.abs(lote.totalGeneral - grupo.total);
        candidato.diferenciaPercent = grupo.total > 0
          ? (candidato.diferencia / grupo.total) * 100
          : 100;

        // Verificar si está dentro de tolerancia
        if (candidato.diferenciaPercent <= this.tolerancia * 100) {
          candidato.estado = 'posible_match';
          matches.push({
            lote: candidato,
            ventas: grupo.ventas,
            confianza: 100 - candidato.diferenciaPercent
          });
        } else {
          candidato.estado = 'diferencia_alta';
        }
      } else {
        candidato.estado = 'sin_ventas_fecha';
      }

      candidatos.push(candidato);
    }

    return {
      matches,
      candidatos,
      resumen: {
        totalLotes: Object.keys(lotes).length,
        lotesConMatch: matches.length,
        lotesSinMatch: candidatos.filter(c => c.estado !== 'posible_match').length,
        montoTotalLotes: candidatos.reduce((sum, c) => sum + c.totalLote, 0)
      }
    };
  }

  /**
   * Ejecuta la conciliación POS completa
   * @param {Array} movimientosBanco - Movimientos del banco (todos, no solo TDC/TDB)
   * @param {Array} ventasPendientes - Ventas pendientes de conciliar
   * @returns {Object} Resultado de la conciliación
   */
  reconcilePOS(movimientosBanco, ventasPendientes) {
    logger.info('[POSReconciliation] Iniciando análisis de lotes POS', {
      movimientos: movimientosBanco.length,
      ventasPendientes: ventasPendientes.length
    });

    // 1. Extraer lotes POS del banco
    const lotes = this.extractPOSBatches(movimientosBanco);
    const numLotes = Object.keys(lotes).length;

    if (numLotes === 0) {
      logger.info('[POSReconciliation] No se encontraron lotes POS en movimientos bancarios');
      return {
        enabled: this.enabled,
        lotes: {},
        matches: [],
        candidatos: [],
        resumen: {
          totalLotes: 0,
          lotesConMatch: 0,
          lotesSinMatch: 0,
          montoTotalLotes: 0
        }
      };
    }

    logger.info(`[POSReconciliation] Encontrados ${numLotes} lotes POS`);

    // 2. Buscar matches con ventas pendientes
    const resultado = this.findPotentialMatches(lotes, ventasPendientes);

    logger.info('[POSReconciliation] Análisis completado', resultado.resumen);

    return {
      enabled: this.enabled,
      lotes,
      ...resultado
    };
  }

  /**
   * Genera un reporte detallado de los lotes POS
   * @param {Object} resultado - Resultado de reconcilePOS
   * @returns {Object} Reporte formateado
   */
  generateReport(resultado) {
    const report = {
      fecha: new Date().toISOString(),
      resumen: resultado.resumen,
      lotesDetalle: [],
      matchesPotenciales: []
    };

    // Detalles de cada lote
    for (const candidato of resultado.candidatos) {
      report.lotesDetalle.push({
        lote: `L.${candidato.loteNum}`,
        terminal: candidato.terminal,
        fecha: candidato.fechaLote || candidato.fechaBanco,
        tarjetaCredito: candidato.totalTDC,
        tarjetaDebito: candidato.totalTDB,
        total: candidato.totalLote,
        estado: candidato.estado,
        ventasDelDia: candidato.ventasEncontradas,
        totalVentas: candidato.totalVentas,
        diferencia: candidato.diferencia,
        diferenciaPercent: candidato.diferenciaPercent
          ? `${candidato.diferenciaPercent.toFixed(2)}%`
          : null
      });
    }

    // Matches potenciales con alta confianza
    for (const match of resultado.matches) {
      report.matchesPotenciales.push({
        lote: `L.${match.lote.loteNum}`,
        montoLote: match.lote.totalLote,
        ventasAsociadas: match.ventas.length,
        totalVentas: match.lote.totalVentas,
        confianza: `${match.confianza.toFixed(2)}%`
      });
    }

    return report;
  }
}

module.exports = new POSReconciliationService();
