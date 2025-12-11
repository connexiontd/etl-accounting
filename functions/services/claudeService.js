/**
 * Servicio para procesar PDFs usando Claude API
 */

const Anthropic = require('@anthropic-ai/sdk');
const axios = require('axios');
const config = require('../config');
const logger = require('../utils/logger');
const { retryWithBackoff } = require('../utils/helpers');
const kbService = require('./knowledgeBaseService');

class ClaudeService {
  constructor() {
    this.client = null;
  }

  /**
   * Inicializa el cliente de Claude
   */
  initialize() {
    // TEMPORARY FIX: Leer API key desde env o usar fallback hardcodeado
    const apiKey = process.env.ANTHROPIC_API_KEY || 'process.env.CLAUDE_API_KEY';

    if (!apiKey) {
      throw new Error('ANTHROPIC_API_KEY no está configurada');
    }

    this.client = new Anthropic({
      apiKey: apiKey,
      timeout: 300000, // 5 minutes (300,000ms) for all requests
      maxRetries: 2
    });

    logger.info('Cliente de Claude inicializado con timeout de 5 minutos');
  }

  /**
   * Descarga un archivo desde una URL
   */
  async downloadFile(url) {
    try {
      logger.info('Descargando archivo', { url });

      const response = await axios({
        method: 'GET',
        url: url,
        responseType: 'arraybuffer',
        timeout: config.TIMEOUTS.FILE_DOWNLOAD
      });

      const buffer = Buffer.from(response.data);
      const base64 = buffer.toString('base64');

      logger.success('Archivo descargado', {
        size: buffer.length,
        contentType: response.headers['content-type']
      });

      return {
        data: base64,
        mimeType: response.headers['content-type'] || 'application/pdf'
      };
    } catch (error) {
      logger.error('Error descargando archivo', error);
      throw error;
    }
  }

  /**
   * Extrae transacciones de texto estructurado (CSV, Excel convertido)
   */
  async extractTransactionsFromText(textData, sheetType, storeCode = null) {
    try {
      if (!this.client) this.initialize();

      const prompt = this.buildExtractionPrompt(sheetType, storeCode);

      logger.info('Procesando texto con Claude', {
        sheetType,
        storeCode,
        textLength: textData.length
      });

      const message = await retryWithBackoff(async () => {
        return await this.client.messages.create({
          model: config.CLAUDE.MODEL,
          max_tokens: config.CLAUDE.MAX_TOKENS,
          temperature: config.CLAUDE.TEMPERATURE,
          messages: [
            {
              role: 'user',
              content: `${prompt}\n\nDATA:\n${textData}`
            }
          ]
        });
      }, 3, 2000);

      const responseText = message.content[0].text;
      const transactions = this.parseClaudeResponse(responseText);

      logger.success('Transacciones extraídas de texto', {
        count: transactions.length,
        usage: message.usage
      });

      return {
        transactions,
        usage: message.usage,
        rawResponse: responseText
      };
    } catch (error) {
      logger.error('Error extrayendo transacciones de texto', error);
      throw error;
    }
  }

  /**
   * Detecta el mime type de un buffer basado en su contenido (magic numbers)
   */
  detectMimeType(buffer) {
    // Leer primeros bytes
    const header = buffer.toString('hex', 0, 8);

    // JPEG: FF D8 FF
    if (header.startsWith('ffd8ff')) {
      return 'image/jpeg';
    }

    // PNG: 89 50 4E 47
    if (header.startsWith('89504e47')) {
      return 'image/png';
    }

    // PDF: 25 50 44 46 (%PDF)
    if (buffer.toString('utf8', 0, 4) === '%PDF') {
      return 'application/pdf';
    }

    // Default a PDF si no se detecta
    logger.warning('No se pudo detectar mime type, asumiendo PDF', { header });
    return 'application/pdf';
  }

  /**
   * Extrae transacciones de un PDF/imagen bancaria usando Claude
   */
  async extractTransactionsFromPDF(pdfData, sheetType, storeCode = null) {
    try {
      if (!this.client) this.initialize();

      let pdfContent;
      let mimeType = 'application/pdf';

      // Si pdfData es una URL, descargar
      if (typeof pdfData === 'string' && pdfData.startsWith('http')) {
        const downloaded = await this.downloadFile(pdfData);
        pdfContent = downloaded.data;
        mimeType = downloaded.mimeType;
      } else if (typeof pdfData === 'string') {
        // Ya es base64
        pdfContent = pdfData;
      } else if (Buffer.isBuffer(pdfData)) {
        // Detectar mime type del buffer
        mimeType = this.detectMimeType(pdfData);
        pdfContent = pdfData.toString('base64');
      } else {
        throw new Error('Formato de datos inválido');
      }

      const prompt = this.buildExtractionPrompt(sheetType, storeCode);

      logger.info('Procesando documento/imagen con Claude', {
        sheetType,
        storeCode,
        mimeType,
        contentSize: pdfContent.length
      });

      // Determinar el tipo de contenido según el mime type
      const isImage = mimeType.startsWith('image/');
      const contentType = isImage ? 'image' : 'document';

      logger.info('Tipo de contenido detectado', {
        mimeType,
        contentType,
        isImage
      });

      // Intentar con Sonnet primero
      let message;
      let usedModel = config.CLAUDE.MODEL;

      try {
        message = await retryWithBackoff(async () => {
          return await this.client.messages.create({
            model: config.CLAUDE.MODEL,
            max_tokens: config.CLAUDE.MAX_TOKENS,
            temperature: config.CLAUDE.TEMPERATURE,
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: contentType,
                    source: {
                      type: 'base64',
                      media_type: mimeType,
                      data: pdfContent
                    }
                  },
                  {
                    type: 'text',
                    text: prompt
                  }
                ]
              }
            ]
          });
        }, 3, 2000);
      } catch (sonnetError) {
        // Si falla por límite de tokens y el fallback está habilitado, reintentar con Opus
        const isTokenLimitError =
          sonnetError.message?.includes('max_tokens') ||
          sonnetError.message?.includes('output limit') ||
          (sonnetError.error?.type === 'invalid_request_error' &&
           sonnetError.error?.message?.includes('max_tokens'));

        if (isTokenLimitError && config.CLAUDE.RETRY_WITH_OPUS_ON_TOKEN_LIMIT) {
          logger.warning('⚠️  Sonnet alcanzó límite de tokens, reintentando con Opus 4.5...', {
            originalError: sonnetError.message
          });

          message = await retryWithBackoff(async () => {
            return await this.client.messages.create({
              model: config.CLAUDE.FALLBACK_MODEL,
              max_tokens: config.CLAUDE.MAX_TOKENS,
              temperature: config.CLAUDE.TEMPERATURE,
              messages: [
                {
                  role: 'user',
                  content: [
                    {
                      type: contentType,
                      source: {
                        type: 'base64',
                        media_type: mimeType,
                        data: pdfContent
                      }
                    },
                    {
                      type: 'text',
                      text: prompt
                    }
                  ]
                }
              ]
            });
          }, 3, 2000);

          usedModel = config.CLAUDE.FALLBACK_MODEL;
          logger.success('✅ Procesado exitosamente con Opus 4.5 como fallback');
        } else {
          // Si no es error de tokens o el fallback está deshabilitado, relanzar error
          throw sonnetError;
        }
      }

      // Extraer el JSON de la respuesta
      const responseText = message.content[0].text;
      const transactions = this.parseClaudeResponse(responseText);

      logger.success('Transacciones extraídas', {
        count: transactions.length,
        usage: message.usage,
        model: usedModel
      });

      return {
        transactions,
        usage: message.usage,
        rawResponse: responseText,
        model: usedModel,
        usedFallback: usedModel !== config.CLAUDE.MODEL
      };
    } catch (error) {
      logger.error('Error extrayendo transacciones con Claude', error);
      throw error;
    }
  }

  /**
   * Construye el prompt según el tipo de hoja
   */
  buildExtractionPrompt(sheetType, storeCode) {
    const basePrompt = `Analiza este extracto bancario en PDF y extrae todas las transacciones en formato JSON.

IMPORTANTE: Responde ÚNICAMENTE con un array JSON válido, sin texto adicional antes o después.

`;

    const sheetPrompts = {
      BANCO: `
Extrae las transacciones bancarias con el siguiente formato:
[
  {
    "fecha": "YYYY-MM-DD",
    "descripcion": "Descripción de la transacción",
    "monto": -1234.56,
    "saldo": 5678.90,
    "referencia": "Número de referencia si existe"
  }
]

IMPORTANTE: Los estados de cuenta bancarios SOLO tienen montos en BOLÍVARES (Bs).
NO existen columnas de USD en documentos bancarios reales.

Reglas:
- Fecha en formato ISO (YYYY-MM-DD)
- CRÍTICO FECHAS: Este es un documento VENEZOLANO. Las fechas SIEMPRE son DD/MM/YYYY.
  NUNCA interpretar como formato estadounidense (MM/DD/YYYY).
  - "6/11/2025", "06/11/2025", "6/11/25", "11/6/25" = 6 de NOVIEMBRE 2025 = "2025-11-06"
  - Si ves "11/6" debe ser 6 de noviembre, NO 11 de junio
  - El mes de NOVIEMBRE (11) es más probable que JUNIO (6) para documentos recientes

CRÍTICO - FORMATO DE MONTOS (Venezuela/Europa):
- El punto (.) es separador de MILES, NO decimal
- La coma (,) es separador DECIMAL
- El signo "-" al inicio indica valor NEGATIVO (débito/egreso)
- SIEMPRE preservar el signo negativo si aparece
- El monto SIEMPRE es en Bolívares (Bs)

Ejemplos de conversión:
- "-1.199.375,98" → -1199375.98 (NEGATIVO)
- "1.199.375,98" → 1199375.98 (POSITIVO)
- "-74.898,00" → -74898.00 (NEGATIVO)
- "500,00" → 500.00 (POSITIVO)

IMPORTANTE: Si el documento muestra un monto con "-" al inicio, el valor JSON DEBE ser negativo.

- Ignorar totales y subtotales
- Si no hay referencia, usar null
`,

      VENTA: `
Extrae las transacciones de ventas con el siguiente formato:
[
  {
    "fecha": "YYYY-MM-DD",
    "tienda": "${storeCode || 'CODIGO'}",
    "numeroFactura": "Número de factura",
    "cliente": "Nombre del cliente",
    "monto_bs": 1234.56,
    "monto_usd": 45.67,
    "metodoPago": "EFECTIVO/TARJETA/TRANSFERENCIA/POS",
    "descripcion": "Descripción del producto/servicio si está disponible"
  }
]

Reglas:
- Tienda: ${storeCode ? `usar "${storeCode}"` : 'extraer del documento'}
- CRÍTICO FECHAS: Este es un documento VENEZOLANO. Las fechas SIEMPRE son DD/MM/YYYY.
  NUNCA interpretar como formato estadounidense. "6/11" o "11/6" = 6 de NOVIEMBRE = "2025-11-06"
- IMPORTANTE: En Venezuela las ventas se registran en DOLARES (USD)
- monto_usd: El monto en dólares (moneda principal de venta)
- monto_bs: El equivalente en bolívares si aparece, o null si no está
- Método de pago: EFECTIVO, TARJETA, TRANSFERENCIA, POS, ZELLE, PAGO_MOVIL
- Si solo aparece un monto, asumir que es en USD y poner monto_bs como null
`,

      TRANSACCIONES: `
Extrae todas las transacciones financieras con el siguiente formato:
[
  {
    "fecha": "YYYY-MM-DD",
    "descripcion": "Descripción completa",
    "monto_bs": 1234.56,
    "monto_usd": 45.67,
    "categoria": "Categoría si está especificada",
    "cuenta": "Cuenta bancaria o método",
    "tipo": "INGRESO/EGRESO",
    "observaciones": "Notas adicionales"
  }
]

Reglas:
- CRÍTICO FECHAS: Este es un documento VENEZOLANO. Las fechas SIEMPRE son DD/MM/YYYY.
  NUNCA interpretar como formato estadounidense. "6/11" o "11/6" = 6 de NOVIEMBRE = "2025-11-06"

IMPORTANTE - MONEDA DE LOS MONTOS:
- Los archivos "GASTOS-VENTAS" o "TRANSACCIONES" tienen columnas Débito/Crédito en BOLÍVARES (Bs)
- Estos archivos registran el VALOR en Bs, incluso para transacciones en efectivo dólares (DL)
- Si el documento tiene columnas "Débito" y "Crédito" sin especificar USD, son BOLÍVARES
- Si solo aparece un monto y no hay indicación de USD, asumir que es en Bs:
  - monto_bs: El valor de la columna
  - monto_usd: null (calcular después con tasa BCV)
- Solo poner monto_usd si el documento EXPLÍCITAMENTE tiene una columna de dólares
`,

      POS: `
Extrae las transacciones del punto de venta (POS) con el siguiente formato:
[
  {
    "fecha": "YYYY-MM-DD",
    "hora": "HH:MM:SS",
    "tienda": "${storeCode || 'CODIGO'}",
    "terminal": "ID del terminal",
    "numeroTransaccion": "Número de transacción",
    "tipoTarjeta": "VISA/MASTERCARD/AMEX",
    "monto": 1234.56,
    "comision": 12.34,
    "montoNeto": 1222.22
  }
]

Reglas:
- CRÍTICO FECHAS: Este es un documento VENEZOLANO. Las fechas SIEMPRE son DD/MM/YYYY.
  NUNCA interpretar como formato estadounidense. "6/11" o "11/6" = 6 de NOVIEMBRE = "2025-11-06"
`,

      CAJA: `
Extrae los movimientos de caja con el siguiente formato:
[
  {
    "fecha": "YYYY-MM-DD",
    "tienda": "${storeCode || 'CODIGO'}",
    "concepto": "Concepto del movimiento",
    "monto": 1234.56,
    "tipo": "ENTRADA/SALIDA",
    "responsable": "Nombre del responsable",
    "observaciones": "Detalles adicionales"
  }
]

Reglas:
- CRÍTICO FECHAS: Este es un documento VENEZOLANO. Las fechas SIEMPRE son DD/MM/YYYY.
  NUNCA interpretar como formato estadounidense. "6/11" o "11/6" = 6 de NOVIEMBRE = "2025-11-06"
`
    };

    const specificPrompt = sheetPrompts[sheetType] || sheetPrompts.TRANSACCIONES;

    return basePrompt + specificPrompt + `

CRÍTICO:
- Responde SOLO con el array JSON, sin markdown, sin explicaciones
- Asegúrate de que el JSON sea válido
- Si no encuentras transacciones, devuelve un array vacío: []
- Verifica que todos los montos sean números válidos
- Las fechas deben ser válidas y en formato ISO`;
  }

  /**
   * Parsea la respuesta de Claude y extrae el JSON
   */
  parseClaudeResponse(responseText) {
    try {
      // Limpiar markdown code blocks (```json ... ```)
      let cleanText = responseText.trim();

      // Remover ```json al inicio y ``` al final
      if (cleanText.startsWith('```json')) {
        cleanText = cleanText.replace(/^```json\s*/, '');
      } else if (cleanText.startsWith('```')) {
        cleanText = cleanText.replace(/^```\s*/, '');
      }

      if (cleanText.endsWith('```')) {
        cleanText = cleanText.replace(/\s*```$/, '');
      }

      // Intentar parsear directamente
      let parsed = JSON.parse(cleanText);
      if (Array.isArray(parsed)) return parsed;

      // Si no es un array, intentar extraer el JSON del texto
      const jsonMatch = cleanText.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
        if (Array.isArray(parsed)) return parsed;
      }

      throw new Error('No se pudo extraer un array JSON válido');
    } catch (error) {
      logger.error('Error parseando respuesta de Claude', error, {
        responseText: responseText.substring(0, 500)
      });

      // Intentar extraer con regex más agresivo
      try {
        const jsonMatch = responseText.match(/\[\s*\{[\s\S]*\}\s*\]/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (Array.isArray(parsed)) {
            logger.warning('JSON extraído con regex alternativo');
            return parsed;
          }
        }
      } catch (secondError) {
        // Si todo falla, retornar array vacío
        logger.warning('No se pudo parsear la respuesta, retornando array vacío');
        return [];
      }

      return [];
    }
  }

  /**
   * Analiza y clasifica una transacción usando Claude
   */
  async classifyTransaction(transaction, existingCategories = []) {
    try {
      if (!this.client) this.initialize();

      const prompt = `Analiza esta transacción y sugiere la categoría contable más apropiada.

Transacción:
${JSON.stringify(transaction, null, 2)}

${existingCategories.length > 0 ? `Categorías existentes en el sistema:
${existingCategories.join(', ')}

Usa una de estas categorías si es apropiado, o sugiere una nueva si ninguna aplica.` : ''}

Responde SOLO con un JSON en este formato:
{
  "categoria": "Categoría sugerida",
  "subcategoria": "Subcategoría si aplica",
  "confianza": 0.95,
  "razonamiento": "Breve explicación de por qué esta categoría"
}`;

      const message = await this.client.messages.create({
        model: config.CLAUDE.MODEL,
        max_tokens: 1000,
        temperature: 0.3,
        messages: [
          {
            role: 'user',
            content: prompt
          }
        ]
      });

      const responseText = message.content[0].text;
      const classification = JSON.parse(responseText);

      logger.info('Transacción clasificada', {
        categoria: classification.categoria,
        confianza: classification.confianza
      });

      return classification;
    } catch (error) {
      logger.error('Error clasificando transacción', error);
      return {
        categoria: 'Sin Clasificar',
        subcategoria: null,
        confianza: 0,
        razonamiento: 'Error en la clasificación'
      };
    }
  }

  /**
   * Categoriza transacción con sistema híbrido (KB primero, luego Claude)
   * @param {Object} transaction - Transacción a categorizar
   * @param {string} targetSheet - Hoja destino (TRANSACCIONES, BANCO, etc.)
   * @returns {Object} { codOp, tipoOpCod, tipoOp, usedKB, usedClaude, confidence, reasoning, tokensUsed }
   */
  async categorizeTransaction(transaction, targetSheet = 'TRANSACCIONES') {
    try {
      logger.info('Categorizando transacción', {
        descripcion: transaction.descripcion || transaction.beneficiario,
        sheet: targetSheet
      });

      // Paso 1: Buscar en Knowledge Base
      const kbResult = await kbService.findBestMatch(transaction, targetSheet);

      // Si KB tiene match con suficiente confianza, usar KB
      if (!kbResult.shouldUseClaude && kbResult.pattern) {
        logger.success('Usando categorización de KB', {
          patron: kbResult.pattern.patron,
          similarity: (kbResult.similarity * 100).toFixed(1) + '%'
        });

        // Registrar uso del patrón
        await kbService.recordPatternUsage(kbResult.pattern.id);

        return {
          codOp: kbResult.pattern.codOp,
          tipoOpCod: kbResult.pattern.tipoOpCod,
          tipoOp: kbResult.pattern.tipoOp,
          beneficiario: kbResult.pattern.beneficiario || transaction.beneficiario || transaction.descripcion,
          usedKB: true,
          usedClaude: false,
          confidence: kbResult.similarity,
          reasoning: `Match con patrón conocido: ${kbResult.pattern.patron}`,
          tokensUsed: 0,
          patternId: kbResult.pattern.id
        };
      }

      // Paso 2: Si KB no es suficiente, usar Claude
      logger.info('KB no tiene match suficiente, usando Claude', {
        similarity: kbResult.pattern ? (kbResult.similarity * 100).toFixed(1) + '%' : 'N/A'
      });

      if (!this.client) this.initialize();

      const prompt = this.buildCategorizationPrompt(transaction, kbResult.pattern);

      const message = await retryWithBackoff(async () => {
        return await this.client.messages.create({
          model: config.CLAUDE.MODEL,
          max_tokens: 1500,
          temperature: 0.2, // Baja temperatura para categorización consistente
          messages: [
            {
              role: 'user',
              content: prompt
            }
          ]
        });
      }, 3, 2000);

      const responseText = message.content[0].text;
      const categorization = this.parseCategorizationResponse(responseText);

      logger.success('Claude categorizó transacción', {
        tipoOp: categorization.tipoOp,
        confidence: categorization.confidence
      });

      // Paso 3: Si Claude tiene alta confianza (≥85%), aprender el patrón
      if (categorization.confidence >= 0.85) {
        await this.learnPattern(transaction, categorization, targetSheet);
      }

      return {
        ...categorization,
        usedKB: false,
        usedClaude: true,
        tokensUsed: message.usage.input_tokens + message.usage.output_tokens
      };

    } catch (error) {
      logger.error('Error categorizando transacción', error);
      return {
        codOp: '',
        tipoOpCod: '',
        tipoOp: 'SIN CLASIFICAR',
        beneficiario: transaction.beneficiario || transaction.descripcion || '',
        usedKB: false,
        usedClaude: false,
        confidence: 0,
        reasoning: `Error: ${error.message}`,
        tokensUsed: 0
      };
    }
  }

  /**
   * Construye prompt para categorización inteligente
   */
  buildCategorizationPrompt(transaction, similarPattern = null) {
    const basePrompt = `Analiza esta transacción y determina su categorización contable.

TRANSACCIÓN:
Fecha: ${transaction.fecha}
Descripción/Beneficiario: ${transaction.descripcion || transaction.beneficiario}
Monto: ${transaction.monto}
${transaction.documento ? `Documento: ${transaction.documento}` : ''}

CATEGORÍAS DEL SISTEMA:
Las transacciones se clasifican con estos códigos:

GASTOS:
- 006: GASTOS ORGANISMOS PUBLICOS (SENIAT, impuestos, gobierno)
- 010: GASTOS SERVICIOS (honorarios profesionales, servicios contratados)
- 003: GASTOS SUMINISTROS (papelería, materiales, suministros)
- 005: RETIRO (retiros de efectivo, retiros bancarios)

OPERACIONES BANCARIAS:
- PV: PUNTO DE VENTA (Banesco, Bancrecer, pagos con tarjeta)
- CP: C/P BS EFECTIVO (cuentas por pagar en bolívares)
- DL: DOLARES EFECTIVO (operaciones en dólares)
- EF: BOLIVARES EFECTIVO (operaciones en bolívares)
- TB: TRANSFERENCIA BANCARIA (transferencias entre cuentas)

CLIENTES Y VENTAS:
- 11: RETENCION A CLIENTES (devoluciones, retenciones)

${similarPattern ? `\nPATRÓN SIMILAR ENCONTRADO (${(similarPattern.similarity * 100).toFixed(0)}% similaridad):
Patrón: ${similarPattern.patron}
Código: ${similarPattern.codOp}
Categoría: ${similarPattern.tipoOpCod} - ${similarPattern.tipoOp}

Considera este patrón pero decide independientemente si es el correcto.` : ''}

IMPORTANTE:
- Cod_OP: Código de operación (TB, PV, DL, EF, etc.) - tipo de transacción
- Tipo_OP_COD: Código de categoría (006, 010, PV, etc.) - clasificación principal
- Tipo_OP: Descripción completa de la categoría
- Razona CUIDADOSAMENTE basándote en el beneficiario y descripción
- Si mencionan SENIAT, IVA, ISLR → usar 006 GASTOS ORGANISMOS PUBLICOS
- Si mencionan bancos (Banesco, Bancrecer) → usar PV PUNTO DE VENTA
- Si mencionan honorarios, servicios → usar 010 GASTOS SERVICIOS

Responde SOLO con JSON en este formato:
{
  "codOp": "TB",
  "tipoOpCod": "006",
  "tipoOp": "GASTOS ORGANISMOS PUBLICOS",
  "beneficiario": "Nombre normalizado del beneficiario",
  "confidence": 0.95,
  "reasoning": "Explicación de por qué elegiste esta categoría"
}`;

    return basePrompt;
  }

  /**
   * Parsea respuesta de categorización de Claude
   */
  parseCategorizationResponse(responseText) {
    try {
      // Limpiar markdown code fences si existen
      let cleanText = responseText.trim();

      // Remover ```json y ``` si están presentes
      if (cleanText.startsWith('```json')) {
        cleanText = cleanText.replace(/^```json\s*/, '').replace(/\s*```$/, '');
      } else if (cleanText.startsWith('```')) {
        cleanText = cleanText.replace(/^```\s*/, '').replace(/\s*```$/, '');
      }

      // Intentar parsear JSON
      let parsed = JSON.parse(cleanText);

      // Validar campos requeridos
      if (!parsed.tipoOp || !parsed.confidence) {
        throw new Error('Respuesta incompleta de Claude');
      }

      return {
        codOp: parsed.codOp || '',
        tipoOpCod: parsed.tipoOpCod || '',
        tipoOp: parsed.tipoOp || 'SIN CLASIFICAR',
        beneficiario: parsed.beneficiario || '',
        confidence: parseFloat(parsed.confidence) || 0,
        reasoning: parsed.reasoning || 'Sin explicación'
      };

    } catch (error) {
      logger.error('Error parseando respuesta de categorización', error);

      // Intentar extraer JSON con regex
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          return {
            codOp: parsed.codOp || '',
            tipoOpCod: parsed.tipoOpCod || '',
            tipoOp: parsed.tipoOp || 'SIN CLASIFICAR',
            beneficiario: parsed.beneficiario || '',
            confidence: parseFloat(parsed.confidence) || 0,
            reasoning: parsed.reasoning || 'Sin explicación'
          };
        } catch (e) {
          // Continuar al fallback
        }
      }

      // Fallback
      return {
        codOp: '',
        tipoOpCod: '',
        tipoOp: 'SIN CLASIFICAR',
        beneficiario: '',
        confidence: 0,
        reasoning: 'No se pudo parsear respuesta'
      };
    }
  }

  /**
   * Aprende un nuevo patrón y lo guarda en KB
   */
  async learnPattern(transaction, categorization, targetSheet) {
    try {
      // Extraer patrón clave del beneficiario/descripción
      const text = transaction.beneficiario || transaction.descripcion || '';

      // Normalizar y extraer palabras clave (primeras 2-3 palabras significativas)
      const words = text.split(/\s+/).filter(w => w.length > 2);
      const patron = words.slice(0, 3).join(' ').toUpperCase();

      if (!patron) {
        logger.warning('No se pudo extraer patrón para aprender');
        return;
      }

      logger.info('Aprendiendo nuevo patrón', { patron, tipoOp: categorization.tipoOp });

      await kbService.addPattern({
        patron: patron,
        codOp: categorization.codOp,
        tipoOpCod: categorization.tipoOpCod,
        tipoOp: categorization.tipoOp,
        beneficiario: categorization.beneficiario,
        confianza: Math.round(categorization.confidence * 100),
        sheet: targetSheet,
        notas: `Aprendido de: ${text}`
      });

      logger.success('Patrón aprendido y guardado en KB', { patron });

    } catch (error) {
      logger.error('Error aprendiendo patrón', error);
      // No fallar el proceso principal si el aprendizaje falla
    }
  }

  /**
   * Extrae transacciones de una imagen usando Claude Vision
   *
   * @param {string} imageBase64 - Imagen codificada en base64
   * @param {string} mediaType - Tipo de medio (image/jpeg, image/png, etc.)
   * @param {string} sheetType - Tipo de documento (BANCO, GASTO, FACTURA)
   * @returns {Promise<Object>} - { transactions: [...], warnings: [...] }
   */
  async extractTransactionsFromImage(imageBase64, mediaType, sheetType) {
    if (!this.client) {
      this.initialize();
    }

    logger.info(`Procesando imagen con Claude Vision (tipo: ${sheetType})...`);

    const prompt = `Analiza esta imagen de un documento financiero de tipo ${sheetType}.

Extrae TODAS las transacciones visibles en la imagen con la siguiente estructura:

Para BANCO:
- fecha: Fecha de la transacción (formato: YYYY-MM-DD)
- descripcion: Descripción de la transacción
- monto: Monto de la transacción (número, sin comas ni símbolos)
- moneda: Código de moneda (USD, MXN, etc.)
- tipo: "INGRESO" o "EGRESO"
- referencia: Número de referencia si está disponible
- balance: Balance después de la transacción (si está disponible)

Para GASTO o FACTURA:
- fecha: Fecha de la compra
- descripcion: Descripción del producto/servicio
- monto: Monto total
- moneda: Código de moneda
- proveedor: Nombre del proveedor/vendedor
- categoria: Categoría del gasto

IMPORTANTE: Retorna un array JSON con todas las transacciones encontradas.`;

    try {
      const response = await this.client.messages.create({
        model: config.CLAUDE_MODEL,
        max_tokens: 8000,
        temperature: 0.2,
        messages: [{
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: mediaType,
                data: imageBase64
              }
            },
            {
              type: 'text',
              text: prompt
            }
          ]
        }]
      });

      const result = response.content[0].text;
      logger.info('Respuesta de Claude Vision recibida');

      // Parsear respuesta JSON
      const jsonMatch = result.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        logger.warning('No se encontró JSON en la respuesta de Claude Vision');
        return { transactions: [], warnings: ['No se pudo extraer datos de la imagen'] };
      }

      const transactions = JSON.parse(jsonMatch[0]);
      logger.info(`Claude Vision extrajo ${transactions.length} transacciones de la imagen`);

      return {
        transactions,
        warnings: []
      };

    } catch (error) {
      logger.error('Error llamando a Claude Vision API:', error);
      throw new Error(`Error procesando imagen con Claude: ${error.message}`);
    }
  }
}

// Export singleton
const claudeService = new ClaudeService();

module.exports = claudeService;
