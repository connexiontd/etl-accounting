/**
 * Servicio para procesar y transformar transacciones
 * Actualizado con estructura correcta de todas las hojas
 */

const config = require('../config');
const logger = require('../utils/logger');
const normalizer = require('../utils/normalizer');
const helpers = require('../utils/helpers');

class TransactionProcessor {
  constructor() {
    this.processingRules = {};
  }

  /**
   * Construye filas para Google Sheets según el tipo de hoja
   * @param {Array} transactions - Transacciones procesadas
   * @param {string} sheetType - Tipo de hoja (BANCO, TRANSACCIONES, etc.)
   * @param {Object} metadata - Metadata adicional (lote, org, persona, url, tasaBCV)
   * @returns {Array} Array de arrays para Google Sheets
   */
  buildSheetRows(transactions, sheetType, metadata = {}) {
    try {
      logger.info('Construyendo filas para sheet', {
        sheetType,
        transactionCount: transactions.length
      });

      const rows = [];
      const timestamp = normalizer.normalizeTimestamp();

      for (const tx of transactions) {
        let row;

        switch (sheetType) {
          case config.SHEETS.BANCO:
            row = this.buildBancoRow(tx, metadata, timestamp);
            break;

          case config.SHEETS.TRANSACCIONES:
            row = this.buildTransaccionesRow(tx, metadata, timestamp);
            break;

          case config.SHEETS.VENTA:
            row = this.buildVentaRow(tx, metadata, timestamp);
            break;

          case config.SHEETS.POS:
            row = this.buildPOSRow(tx, metadata, timestamp);
            break;

          case config.SHEETS.CONTROL_CAJA:
            row = this.buildControlCajaRow(tx, metadata, timestamp);
            break;

          default:
            logger.warning('Tipo de hoja desconocido', { sheetType });
            continue;
        }

        if (row) {
          rows.push(row);
        }
      }

      logger.success('Filas construidas', {
        sheetType,
        rowCount: rows.length
      });

      return rows;

    } catch (error) {
      logger.error('Error construyendo filas', error, { sheetType });
      throw error;
    }
  }

  /**
   * Construye una fila para BANCO (17 columnas: A-Q)
   */
  buildBancoRow(tx, metadata, timestamp) {
    const {
      lote = '',
      org = '',
      persona = '',
      url = '',
      tasaBCV = 0
    } = metadata;

    // Calcular montos en Bs y USD
    const montoOrig = tx.monto || 0;
    const moneda = normalizer.normalizeCurrency(tx.moneda || 'VES');
    let montoBs = 0;
    let montoUsd = 0;

    if (moneda === 'VES') {
      montoBs = montoOrig;
      montoUsd = tasaBCV > 0 ? montoOrig / tasaBCV : 0;
    } else if (moneda === 'USD') {
      montoUsd = montoOrig;
      montoBs = montoOrig * tasaBCV;
    }

    const uuid = normalizer.generateUUID();
    const excUrl = `=HYPERLINK("#gid=LOG_GID_ID&range=B:B", "${uuid}")`;

    return [
      timestamp,                          // A: MT
      tx.fecha || '',                     // B: FECHA
      tx.banco || tx.plataforma || '',    // C: BANCO/PLAT
      montoOrig,                          // D: MONTO ORIG
      moneda,                             // E: MONEDA
      montoBs,                            // F: MONTO BS
      montoUsd,                           // G: MONTO USD
      tx.descripcion || '',               // H: DESCRIPCION
      tx.referencia || '',                // I: REF
      lote,                               // J: LOTE
      org,                                // K: ORG
      tasaBCV,                            // L: TASA DIA
      metadata.modo || 'BCV',             // M: MODO (EUR/BCV/Manual)
      excUrl,                             // N: EXC (link to LOG)
      url,                                // O: TR_URL
      uuid,                               // P: UUID
      persona                             // Q: PERSONA
    ];
  }

  /**
   * Construye una fila para TRANSACCIONES (18 columnas: A-S)
   */
  buildTransaccionesRow(tx, metadata, timestamp) {
    const {
      lote = '',
      org = '',
      persona = '',
      url = '',
      tasaBCV = 0
    } = metadata;

    // Si no tiene categorización, intentar extraerla
    const codOp = tx.codOp || '';
    const tipoOpCod = tx.tipoOpCod || '';
    const tipoOp = tx.tipoOp || '';

    // Calcular montos en Bs y $
    const montoBs = tx.montoBs || tx.monto || 0;
    const montoUsd = tasaBCV > 0 ? montoBs / tasaBCV : (tx.montoUsd || 0);

    const uuid = normalizer.generateUUID();
    const excUrl = `=HYPERLINK("#gid=LOG_GID_ID&range=B:B", "${uuid}")`;

    return [
      timestamp,                          // A: MT
      tx.fecha || '',                     // B: FECHA
      codOp,                              // C: Cod_OP
      tipoOpCod,                          // D: Tipo_OP_COD (NUEVO!)
      tipoOp,                             // E: Tipo_OP
      tx.documento || '',                 // F: Documento
      tx.orden || '',                     // G: Orden
      tx.cc || '',                        // H: CC (Centro de Costo)
      tx.beneficiario || tx.descripcion || '', // I: Beneficiario
      montoBs,                            // J: Monto Bs
      montoUsd,                           // K: Monto $
      tasaBCV,                            // L: Tasa
      'BCV',                              // M: Tipo_Tasa
      excUrl,                             // N: EXC_URL
      lote,                               // O: LOTE
      url,                                // P: TR_URL
      org,                                // Q: ORG
      uuid,                               // R: UUID
      persona                             // S: PERSONA
    ];
  }

  /**
   * Construye una fila para VENTA (13 columnas estimadas)
   */
  buildVentaRow(tx, metadata, timestamp) {
    const {
      lote = '',
      org = '',
      persona = '',
      url = ''
    } = metadata;

    const uuid = normalizer.generateUUID();

    return [
      timestamp,                          // A: MT
      tx.fecha || '',                     // B: FECHA
      tx.tienda || org,                   // C: TIENDA
      tx.numeroFactura || '',             // D: NUMERO FACTURA
      tx.cliente || '',                   // E: CLIENTE
      tx.monto || 0,                      // F: MONTO
      tx.metodoPago || '',                // G: METODO PAGO
      tx.moneda || 'VES',                 // H: MONEDA
      lote,                               // I: LOTE
      url,                                // J: TR_URL
      org,                                // K: ORG
      uuid,                               // L: UUID
      persona                             // M: PERSONA
    ];
  }

  /**
   * Construye una fila para POS (14 columnas estimadas)
   */
  buildPOSRow(tx, metadata, timestamp) {
    const {
      lote = '',
      org = '',
      persona = '',
      url = ''
    } = metadata;

    const uuid = normalizer.generateUUID();

    return [
      timestamp,                          // A: MT
      tx.fecha || '',                     // B: FECHA
      tx.hora || '',                      // C: HORA
      tx.tienda || org,                   // D: TIENDA
      tx.terminal || '',                  // E: TERMINAL
      tx.numeroTransaccion || '',         // F: NUMERO TRANSACCION
      tx.tipoTarjeta || '',               // G: TIPO TARJETA
      tx.monto || 0,                      // H: MONTO
      tx.comision || 0,                   // I: COMISION
      tx.montoNeto || 0,                  // J: MONTO NETO
      lote,                               // K: LOTE
      url,                                // L: TR_URL
      uuid,                               // M: UUID
      persona                             // N: PERSONA
    ];
  }

  /**
   * Construye una fila para CONTROL_CAJA (11 columnas)
   */
  buildControlCajaRow(tx, metadata, timestamp) {
    const {
      lote = '',
      org = '',
      persona = '',
      url = ''
    } = metadata;

    return [
      tx.fecha || '',                     // A: FECHA
      tx.tienda || org,                   // B: TIENDA
      tx.concepto || '',                  // C: CONCEPTO
      tx.monto || 0,                      // D: MONTO
      tx.tipo || 'ENTRADA',               // E: TIPO
      tx.responsable || persona,          // F: RESPONSABLE
      tx.observaciones || '',             // G: OBSERVACIONES
      lote,                               // H: LOTE
      url,                                // I: TR_URL
      timestamp,                          // J: MT
      normalizer.generateUUID()           // K: UUID
    ];
  }

  /**
   * Normaliza array de transacciones (limpieza y validación)
   */
  normalizeTransactions(transactions) {
    return transactions.map(tx => {
      const normalized = { ...tx };

      // Normalizar fecha
      if (normalized.fecha) {
        normalized.fecha = normalizer.normalizeDate(normalized.fecha);
      }

      // Normalizar monto
      if (normalized.monto !== undefined) {
        normalized.monto = normalizer.normalizeAmount(normalized.monto);
      }

      // Normalizar moneda
      if (normalized.moneda) {
        normalized.moneda = normalizer.normalizeCurrency(normalized.moneda);
      }

      // Normalizar descripción/beneficiario
      if (normalized.descripcion) {
        normalized.descripcion = normalizer.normalizeText(normalized.descripcion);
      }

      if (normalized.beneficiario) {
        normalized.beneficiario = normalizer.normalizeBeneficiario(normalized.beneficiario);
      }

      // Normalizar referencia/documento
      if (normalized.referencia) {
        normalized.referencia = normalizer.normalizeReference(normalized.referencia);
      }

      if (normalized.documento) {
        normalized.documento = normalizer.normalizeReference(normalized.documento);
      }

      // Normalizar organización
      if (normalized.org || normalized.tienda) {
        const orgValue = normalized.org || normalized.tienda;
        normalized.org = normalizer.normalizeOrganization(orgValue);
        if (!normalized.tienda) normalized.tienda = normalized.org;
      }

      return normalized;
    });
  }

  /**
   * Valida que las transacciones tengan los campos mínimos requeridos
   */
  validateTransactions(transactions, sheetType) {
    const results = {
      valid: [],
      invalid: []
    };

    const requiredFields = this.getRequiredFields(sheetType);

    for (let i = 0; i < transactions.length; i++) {
      const tx = transactions[i];
      const missing = [];

      for (const field of requiredFields) {
        if (!tx[field] && tx[field] !== 0) {
          missing.push(field);
        }
      }

      if (missing.length === 0) {
        results.valid.push(tx);
      } else {
        results.invalid.push({
          index: i,
          transaction: tx,
          missingFields: missing
        });

        logger.warning('Transacción inválida', {
          index: i,
          missingFields: missing
        });
      }
    }

    logger.info('Validación completada', {
      valid: results.valid.length,
      invalid: results.invalid.length
    });

    return results;
  }

  /**
   * Retorna campos requeridos según tipo de hoja
   */
  getRequiredFields(sheetType) {
    const required = {
      [config.SHEETS.BANCO]: ['fecha', 'monto', 'descripcion'],
      [config.SHEETS.TRANSACCIONES]: ['fecha', 'monto', 'beneficiario'],
      [config.SHEETS.VENTA]: ['fecha', 'monto'],
      [config.SHEETS.POS]: ['fecha', 'monto'],
      [config.SHEETS.CONTROL_CAJA]: ['fecha', 'monto', 'concepto']
    };

    return required[sheetType] || ['fecha', 'monto'];
  }

  /**
   * Calcula estadísticas de las transacciones
   */
  calculateStats(transactions) {
    if (!transactions || transactions.length === 0) {
      return {
        count: 0,
        totalAmount: 0,
        avgAmount: 0,
        minAmount: 0,
        maxAmount: 0
      };
    }

    const amounts = transactions
      .map(t => t.monto || 0)
      .filter(m => typeof m === 'number' && !isNaN(m));

    if (amounts.length === 0) {
      return {
        count: transactions.length,
        totalAmount: 0,
        avgAmount: 0,
        minAmount: 0,
        maxAmount: 0
      };
    }

    const totalAmount = amounts.reduce((sum, amt) => sum + amt, 0);
    const avgAmount = totalAmount / amounts.length;
    const minAmount = Math.min(...amounts);
    const maxAmount = Math.max(...amounts);

    return {
      count: transactions.length,
      totalAmount,
      avgAmount,
      minAmount,
      maxAmount
    };
  }
}

// Export singleton
const transactionProcessor = new TransactionProcessor();

module.exports = transactionProcessor;
