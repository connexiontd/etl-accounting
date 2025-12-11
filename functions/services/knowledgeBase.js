/**
 * Knowledge Base para Reconciliacion Bancaria
 *
 * Contiene patrones, reglas y configuraciones aprendidas
 *
 * SECURITY: All inputs are validated and sanitized
 * PERFORMANCE: Uses singleton pattern for efficiency
 */

const config = require('../config');

// Input validation utilities
const validateString = (input, maxLength = 1000) => {
  if (typeof input !== 'string') return false;
  if (input.length > maxLength) return false;
  return true;
};

const sanitizeString = (input) => {
  if (typeof input !== 'string') return '';
  // Remove potential injection characters (backslash at end to avoid regex error)
  return input.replace(/[<>'"`;\\]/g, '').trim();
};

class KnowledgeBase {
  constructor() {
    this.version = '1.0.0';
    this.lastUpdate = new Date().toISOString();

    // Patrones de descripción bancaria
    this.patterns = {
      pos: [
        {
          banco: 'banesco',
          patterns: [
            /TDB\s+CAPIT/i,
            /TMD\s+\d+/i,
            /Liquidacion\s+(Maestro|Visa|Mastercard)/i,
            /POS\s+\d+/i
          ],
          ejemplos: [
            'TDB CAPIT. 0052892175 L.000044 30687',
            'TMD 0052892175 L.44 20251107 44'
          ],
          confianza: 0.95
        },
        {
          banco: 'bnc',
          patterns: [
            /TDD/i,
            /TDC/i,
            /Tarjeta\s+de\s+(debito|credito)/i
          ],
          confianza: 0.90
        },
        {
          banco: 'bancrecer',
          patterns: [
            /Liquidacion\s+POS/i,
            /Punto\s+venta/i
          ],
          confianza: 0.90
        }
      ],

      pagoMovil: [
        {
          patterns: [
            /Pago\s+Movil/i,
            /Banesco\s+Pago\s+Movil/i
          ],
          confianza: 0.98
        }
      ],

      transferencia: [
        {
          patterns: [
            /TRF\s+CR\s+INM/i,
            /Transferencia/i,
            /TRANS\./i
          ],
          confianza: 0.95
        }
      ],

      comision: [
        {
          patterns: [
            /COM\./i,
            /Comision/i,
            /Cargo\s+por/i,
            /Retencion/i,
            /IVA/i,
            /IGTF/i
          ],
          confianza: 0.90
        }
      ],

      transferenciaInterna: [
        {
          patterns: [
            /Traspaso/i,
            /Entre\s+cuentas/i
          ],
          confianza: 0.85
        }
      ]
    };

    // Comisiones conocidas por banco y tipo de tarjeta
    this.comisiones = {
      banesco: {
        debito_nacional: { porcentaje: 0.015, fijo: 0 },       // 1.5%
        credito_nacional: { porcentaje: 0.03, fijo: 0 },       // 3%
        debito_internacional: { porcentaje: 0.025, fijo: 2 }   // 2.5% + $2
      },
      bnc: {
        debito_nacional: { porcentaje: 0.018, fijo: 0 },
        credito_nacional: { porcentaje: 0.032, fijo: 0 }
      },
      bancrecer: {
        debito_nacional: { porcentaje: 0.016, fijo: 0 },
        credito_nacional: { porcentaje: 0.031, fijo: 0 }
      }
    };

    // Redes de tarjetas
    this.redesTarjetas = {
      maestro: { tipo: 'debito', alcance: 'nacional', pais: 'venezuela' },
      visa: { tipo: 'ambos', alcance: 'internacional' },
      mastercard: { tipo: 'ambos', alcance: 'internacional' }
    };

    // Tolerancias por tipo de matching
    // AJUSTADAS 2025-11-27: Valores según especificaciones del usuario
    this.tolerancias = {
      monto_absoluto_bs: 20,           // Máximo 20 Bs de diferencia
      monto_absoluto_usd: 3,           // O máximo $3 USD
      dias_antes: 3,                   // Buscar hasta 3 días antes
      dias_despues: 7,                 // Buscar hasta 7 días después
      porcentaje_max: 0.05,            // Máximo 5% para ventas/transferencias
      porcentaje_max_pos: 0.10         // Máximo 10% para POS (mayor tolerancia por comisiones)
    };

    // Umbrales de confianza
    this.umbralesConfianza = {
      verde: 0.70,      // >= 0.70 = VERDE
      amarillo: 0.55,   // 0.55 - 0.69 = AMARILLO (ajustado para menos falsos positivos)
      rojo: 0.0         // < 0.55 = ROJO
    };

    // Patrones aprendidos (se actualiza dinámicamente)
    this.patronesAprendidos = [];
  }

  /**
   * Detecta el tipo de transaccion bancaria
   * @param {string} descripcion - Descripcion de la transaccion
   * @returns {Object} Tipo detectado con nivel de confianza
   */
  detectarTipoTransaccion(descripcion) {
    // Input validation
    if (!descripcion || !validateString(descripcion, 2000)) {
      return { tipo: 'DESCONOCIDO', confianza: 0, patron: null };
    }

    // Sanitize input before processing
    const sanitizedDesc = sanitizeString(descripcion);

    // Probar cada tipo de patron
    try {
      for (const [tipo, configs] of Object.entries(this.patterns)) {
        for (const patternConfig of configs) {
          for (const pattern of patternConfig.patterns) {
            if (pattern.test(sanitizedDesc)) {
              return {
                tipo: tipo.toUpperCase(),
                confianza: patternConfig.confianza,
                patron: pattern.toString(),
                banco: patternConfig.banco || 'generico'
              };
            }
          }
        }
      }
    } catch (error) {
      console.error('[KnowledgeBase] Error detecting transaction type:', error);
      return { tipo: 'DESCONOCIDO', confianza: 0, patron: null, error: 'Processing error' };
    }

    return { tipo: 'DESCONOCIDO', confianza: 0, patron: null };
  }

  /**
   * Extrae numero de lote de descripcion POS
   * @param {string} descripcion - Descripcion de la transaccion
   * @returns {string|null} Numero de lote o null
   */
  extraerLote(descripcion) {
    // Input validation
    if (!descripcion || !validateString(descripcion, 2000)) return null;

    const sanitizedDesc = sanitizeString(descripcion);

    // Patrones de lote AMPLIADOS para soportar más formatos
    // ACTUALIZADO 2025-11-27: Más patrones para mejor detección
    const patterns = [
      /L\.0*(\d+)/i,                    // L.000044 -> extrae sin ceros a la izquierda
      /L\.(\d+)/i,                      // L.44
      /LOTE\s*[:#]?\s*0*(\d+)/i,        // LOTE 44, LOTE: 44, LOTE #44
      /L\s+0*(\d+)/i,                   // L 44, L 044
      /\s0*(\d{2,6})\s*$/,              // Número al final de la descripción (2-6 dígitos)
      /LOT\s*0*(\d+)/i,                 // LOT44, LOT 44
      /BATCH\s*[:#]?\s*0*(\d+)/i,       // BATCH 44 (inglés)
      /(\d{2,6})\s+\d{8}/i              // Lote seguido de fecha: 44 20251107
    ];

    try {
      for (const pattern of patterns) {
        const match = sanitizedDesc.match(pattern);
        if (match && match[1]) {
          // Validate extracted number
          const loteNum = match[1];
          if (/^\d{1,10}$/.test(loteNum)) {
            return loteNum;
          }
        }
      }
    } catch (error) {
      console.error('[KnowledgeBase] Error extracting lote:', error);
    }

    return null;
  }

  /**
   * Calcula comision esperada para transaccion POS
   * @param {number} monto - Monto de la transaccion
   * @param {string} banco - Nombre del banco
   * @param {string} tipoTarjeta - Tipo de tarjeta
   * @returns {number} Comision calculada
   */
  calcularComisionEsperada(monto, banco, tipoTarjeta = 'debito_nacional') {
    // Input validation
    if (typeof monto !== 'number' || isNaN(monto) || monto < 0) {
      console.warn('[KnowledgeBase] Invalid monto for commission calculation');
      return 0;
    }

    if (!banco || !validateString(banco, 100)) {
      return monto * 0.02; // Default 2%
    }

    const bancoLower = sanitizeString(banco).toLowerCase();
    const comisionConfig = this.comisiones[bancoLower];

    if (!comisionConfig) {
      // Comision promedio si no conocemos el banco
      return monto * 0.02; // 2%
    }

    // Validate tipoTarjeta
    const validTipos = ['debito_nacional', 'credito_nacional', 'debito_internacional'];
    const tipoSanitized = validTipos.includes(tipoTarjeta) ? tipoTarjeta : 'debito_nacional';

    const configComision = comisionConfig[tipoSanitized] || comisionConfig.debito_nacional;
    return (monto * configComision.porcentaje) + configComision.fijo;
  }

  /**
   * Determina color de confianza
   */
  getColorConfianza(confianza) {
    if (confianza >= this.umbralesConfianza.verde) return 'VERDE';
    if (confianza >= this.umbralesConfianza.amarillo) return 'AMARILLO';
    return 'ROJO';
  }

  /**
   * Aprende un nuevo patrón (para futuro)
   */
  aprenderPatron(patron, tipo, confianza) {
    this.patronesAprendidos.push({
      patron,
      tipo,
      confianza,
      vecesVisto: 1,
      ultimaVez: new Date().toISOString()
    });
  }

  /**
   * Exporta KB para guardar
   */
  export() {
    return {
      version: this.version,
      lastUpdate: this.lastUpdate,
      patterns: this.patterns,
      comisiones: this.comisiones,
      redesTarjetas: this.redesTarjetas,
      tolerancias: this.tolerancias,
      umbralesConfianza: this.umbralesConfianza,
      patronesAprendidos: this.patronesAprendidos
    };
  }

  /**
   * Importa KB guardada
   */
  import(data) {
    if (data.version) this.version = data.version;
    if (data.patterns) this.patterns = data.patterns;
    if (data.comisiones) this.comisiones = data.comisiones;
    if (data.redesTarjetas) this.redesTarjetas = data.redesTarjetas;
    if (data.tolerancias) this.tolerancias = data.tolerancias;
    if (data.umbralesConfianza) this.umbralesConfianza = data.umbralesConfianza;
    if (data.patronesAprendidos) this.patronesAprendidos = data.patronesAprendidos;

    this.lastUpdate = new Date().toISOString();
  }
}

// Singleton
let instance = null;

function getKnowledgeBase() {
  if (!instance) {
    instance = new KnowledgeBase();
  }
  return instance;
}

module.exports = {
  KnowledgeBase,
  getKnowledgeBase
};
