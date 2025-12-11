/**
 * POS Detection Service
 * Servicio para detectar y clasificar movimientos POS en estados bancarios
 *
 * Patrones detectados:
 * - TDC: Tarjeta de Crédito (ej: "TDC 0052450906 L.000536 20251122 000536")
 * - TDB CAPIT.: Tarjeta de Débito (ej: "TDB CAPIT. 0052450906 L.000536 30687")
 * - TMD: Terminal Deposit (ej: "TMD 0052450906 L.000536 12345")
 */

const logger = require('../utils/logger');

class POSDetectionService {
  constructor() {
    // Patrones para identificar movimientos POS
    this.patterns = {
      TDC: /^TDC\s+(\d+)\s+L\.(\d+)\s+(\d{8})/i,      // TDC {terminal} L.{lote} {fecha}
      TDB: /^TDB\s+CAPIT\.\s*(\d+)\s+L\.(\d+)/i,      // TDB CAPIT. {terminal} L.{lote}
      TMD: /^TMD\s+(\d+)\s+L\.(\d+)/i                  // TMD {terminal} L.{lote}
    };

    // Patrones de comisiones POS a ignorar
    this.comisionPatterns = [
      /SERV\s+MTTO\.\s*POS\/NATIVA/i,
      /COMISION\s+POS/i,
      /IVA\s+COMISION\s+POS/i,
      /CARGO\s+POS/i
    ];

    // Tolerancia para match (10%)
    this.tolerancia = 0.10;
  }

  /**
   * Detecta si un movimiento es de tipo POS
   * @param {string} descripcion - Descripción del movimiento bancario
   * @returns {Object} { esPOS: boolean, tipo: string|null }
   */
  esPOS(descripcion) {
    if (!descripcion) return { esPOS: false, tipo: null };

    const desc = descripcion.trim();

    for (const [tipo, regex] of Object.entries(this.patterns)) {
      if (regex.test(desc)) {
        return { esPOS: true, tipo };
      }
    }

    return { esPOS: false, tipo: null };
  }

  /**
   * Verifica si un movimiento es una comisión POS a ignorar
   * @param {string} descripcion - Descripción del movimiento
   * @returns {boolean}
   */
  esComision(descripcion) {
    if (!descripcion) return false;
    return this.comisionPatterns.some(pattern => pattern.test(descripcion));
  }

  /**
   * Extrae información detallada del lote POS
   * @param {string} descripcion - Descripción del movimiento
   * @returns {Object|null} Info del lote o null si no es POS
   */
  extraerInfoLote(descripcion) {
    if (!descripcion) return null;

    const desc = descripcion.trim();

    for (const [tipo, regex] of Object.entries(this.patterns)) {
      const match = desc.match(regex);
      if (match) {
        return {
          tipo,
          terminal: match[1],
          loteNum: match[2],
          fechaLote: tipo === 'TDC' && match[3] ? this.parseFechaLote(match[3]) : null,
          descripcionOriginal: descripcion
        };
      }
    }

    return null;
  }

  /**
   * Convierte fecha de lote (YYYYMMDD) a formato ISO
   * @param {string} fechaStr - Fecha en formato YYYYMMDD
   * @returns {string} Fecha en formato YYYY-MM-DD
   */
  parseFechaLote(fechaStr) {
    if (!fechaStr || fechaStr.length !== 8) return null;
    return `${fechaStr.slice(0, 4)}-${fechaStr.slice(4, 6)}-${fechaStr.slice(6, 8)}`;
  }

  /**
   * Agrupa movimientos POS por lote
   * @param {Array} movimientos - Movimientos bancarios
   * @param {Set} exclusiones - IDs de movimientos excluidos
   * @returns {Object} Lotes agrupados por terminal_lote
   */
  agruparPorLote(movimientos, exclusiones = new Set()) {
    const lotes = {};
    const comisionesIgnoradas = [];

    for (const mov of movimientos) {
      const descripcion = mov.descripcion || '';

      // Verificar si está excluido
      if (exclusiones.has(mov.id) || exclusiones.has(this.generarIdMovimiento(mov))) {
        continue;
      }

      // Verificar si es comisión
      if (this.esComision(descripcion)) {
        comisionesIgnoradas.push({
          descripcion,
          monto: parseFloat(mov.monto_bs) || parseFloat(mov.monto) || 0,
          fecha: mov.fecha
        });
        continue;
      }

      // Extraer info del lote
      const info = this.extraerInfoLote(descripcion);
      if (!info) continue;

      const key = `${info.terminal}_${info.loteNum}`;
      const monto = parseFloat(mov.monto_bs) || parseFloat(mov.monto) || 0;

      if (!lotes[key]) {
        lotes[key] = {
          terminal: info.terminal,
          loteNum: info.loteNum,
          fechaLote: info.fechaLote,
          fechaDeposito: mov.fecha,
          banco: mov.banco || mov.cuenta_banco || 'desconocido',
          movimientos: [],
          totales: { TDC: 0, TDB: 0, TMD: 0, total: 0 }
        };
      }

      // Agregar movimiento al lote
      lotes[key].movimientos.push({
        id: mov.id || this.generarIdMovimiento(mov),
        tipo: info.tipo,
        descripcion: info.descripcionOriginal,
        monto,
        fecha: mov.fecha,
        excluido: false
      });

      // Actualizar totales
      lotes[key].totales[info.tipo] += monto;
      lotes[key].totales.total += monto;

      // Tomar fecha del lote si está disponible
      if (info.fechaLote && !lotes[key].fechaLote) {
        lotes[key].fechaLote = info.fechaLote;
      }
    }

    return { lotes, comisionesIgnoradas };
  }

  /**
   * Genera un ID único para un movimiento
   * @param {Object} mov - Movimiento
   * @returns {string} ID único
   */
  generarIdMovimiento(mov) {
    const crypto = require('crypto');
    const data = `${mov.descripcion || ''}_${mov.monto_bs || mov.monto || ''}_${mov.fecha || ''}`;
    return crypto.createHash('md5').update(data).digest('hex');
  }

  /**
   * Agrupa movimientos POS por banco
   * @param {Array} movimientos - Movimientos bancarios
   * @param {Set} exclusiones - IDs excluidos
   * @returns {Array} Bancos con sus lotes
   */
  agruparPorBanco(movimientos, exclusiones = new Set()) {
    // Primero agrupar por banco
    const porBanco = {};

    for (const mov of movimientos) {
      const banco = mov.banco || mov.cuenta_banco || mov.org || 'desconocido';
      if (!porBanco[banco]) {
        porBanco[banco] = [];
      }
      porBanco[banco].push(mov);
    }

    // Luego procesar lotes por cada banco
    const resultado = [];

    for (const [banco, movsBanco] of Object.entries(porBanco)) {
      const { lotes, comisionesIgnoradas } = this.agruparPorLote(movsBanco, exclusiones);

      // Extraer terminal del primer lote
      const primerLote = Object.values(lotes)[0];
      const terminal = primerLote ? primerLote.terminal : null;

      // Calcular total del banco
      let totalBanco = 0;
      const lotesArray = Object.entries(lotes).map(([key, lote]) => {
        totalBanco += lote.totales.total;
        return {
          loteKey: key,
          ...lote
        };
      });

      if (lotesArray.length > 0 || comisionesIgnoradas.length > 0) {
        resultado.push({
          banco,
          terminal,
          total: totalBanco,
          lotes: lotesArray,
          comisionesIgnoradas,
          totalComisiones: comisionesIgnoradas.reduce((sum, c) => sum + c.monto, 0)
        });
      }
    }

    return resultado;
  }

  /**
   * Agrupa ventas POS por tienda
   * @param {Array} ventas - Ventas (todas son POS si vienen de pos table)
   * @returns {Array} Tiendas con sus ventas
   */
  agruparVentasPorTienda(ventas) {
    const porTienda = {};

    for (const venta of ventas) {
      const tienda = venta.org || venta.tienda || 'desconocida';
      const fecha = this.normalizarFecha(venta.fecha);
      const monto = parseFloat(venta.monto_bs) || parseFloat(venta.monto) || parseFloat(venta.total) || 0;

      if (!porTienda[tienda]) {
        porTienda[tienda] = {
          tienda,
          totalVentasPOS: 0,
          cantidadVentas: 0,
          porFecha: {}
        };
      }

      porTienda[tienda].totalVentasPOS += monto;
      porTienda[tienda].cantidadVentas++;

      if (!porTienda[tienda].porFecha[fecha]) {
        porTienda[tienda].porFecha[fecha] = { total: 0, cantidad: 0 };
      }
      porTienda[tienda].porFecha[fecha].total += monto;
      porTienda[tienda].porFecha[fecha].cantidad++;
    }

    // Convertir a array con porFecha como array ordenado
    return Object.values(porTienda).map(tienda => ({
      ...tienda,
      porFecha: Object.entries(tienda.porFecha)
        .map(([fecha, datos]) => ({ fecha, ...datos }))
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
    }));
  }

  /**
   * Normaliza una fecha a formato YYYY-MM-DD
   * @param {*} fecha - Fecha en varios formatos
   * @returns {string}
   */
  normalizarFecha(fecha) {
    if (!fecha) return 'sin-fecha';

    // Handle Firestore Timestamp
    if (fecha.toDate) {
      fecha = fecha.toDate();
    }

    // Handle date object with value
    if (typeof fecha === 'object' && fecha.value) {
      fecha = fecha.value;
    }

    // Handle Date object
    if (fecha instanceof Date) {
      return fecha.toISOString().substring(0, 10);
    }

    // Handle string
    if (typeof fecha === 'string') {
      return fecha.substring(0, 10);
    }

    return 'sin-fecha';
  }

  /**
   * Calcula el resumen de conciliación POS
   * @param {number} totalBancos - Total POS en bancos
   * @param {number} totalVentas - Total ventas POS
   * @returns {Object} Resumen con diferencia y estado
   */
  calcularResumen(totalBancos, totalVentas) {
    const diferencia = totalBancos - totalVentas;
    const diferenciaPorcentaje = totalVentas > 0
      ? Math.abs(diferencia / totalVentas) * 100
      : (totalBancos > 0 ? 100 : 0);

    let estado;
    if (totalBancos === 0 && totalVentas === 0) {
      estado = 'sin_datos';
    } else if (diferenciaPorcentaje <= this.tolerancia * 100) {
      estado = 'match';
    } else {
      estado = 'diferencia_alta';
    }

    return {
      totalBancosPOS: totalBancos,
      totalVentasPOS: totalVentas,
      diferencia,
      diferenciaPorcentaje: Math.round(diferenciaPorcentaje * 100) / 100,
      estado,
      tolerancia: this.tolerancia * 100
    };
  }
}

module.exports = new POSDetectionService();
