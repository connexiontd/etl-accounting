/**
 * Filename Detection Handler
 *
 * Uses Claude Haiku 3.5 to detect tienda and tipo from filename only.
 * Fast and cost-effective AI inference for automatic form filling.
 *
 * Endpoint: POST /detect-filename
 * Body: { filename: string }
 * Response: { success: boolean, detection: { tienda, tipo, confidence, reasoning } }
 */

const Anthropic = require('@anthropic-ai/sdk');
const logger = require('../utils/logger');
const helpers = require('../utils/helpers');

// Initialize Anthropic client
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
});

// Valid values
const VALID_TIENDAS = ['F. Plastic', 'P. Norte', 'P. Centro', 'P. Sur'];
const VALID_TIPOS = ['banco', 'pos', 'venta', 'transacciones'];

/**
 * Build the detection prompt for Claude Haiku
 */
function buildDetectionPrompt(filename) {
  return `Analiza este nombre de archivo y detecta la tienda y tipo de documento.

**NOMBRE DEL ARCHIVO:**
${filename}

**TIENDAS VÁLIDAS:**
- F. Plastic (Ferreplastic, Ferre, FP)
- P. Norte (Plaza Norte, PN, Norte)
- P. Centro (Plaza Centro, PC, Centro)
- P. Sur (Plaza Sur, PS, Sur)

**TIPOS VÁLIDOS:**
- banco (extractos bancarios, banesco, mercantil, BOD, provincial, movimientos bancarios)
- pos (punto de venta, terminales POS, transacciones POS, datafonos)
- venta (ventas, facturas, tickets, recibos)
- transacciones (transacciones generales, movimientos, registros)

**INSTRUCCIONES:**
1. Analiza SOLO el nombre del archivo, NO el contenido
2. Busca pistas en el nombre: nombres de tiendas, palabras clave, códigos
3. Identifica la tienda más probable basándote en las pistas
4. Identifica el tipo de documento más probable
5. Asigna un nivel de confianza (0.0 a 1.0)

**EJEMPLOS:**
- "banesco_ferre_2024.pdf" → tienda: "F. Plastic", tipo: "banco", confianza: 0.95
- "POS_plaza_norte_enero.xlsx" → tienda: "P. Norte", tipo: "pos", confianza: 0.9
- "ventas_centro_2024.csv" → tienda: "P. Centro", tipo: "venta", confianza: 0.85
- "movimientos_sur.pdf" → tienda: "P. Sur", tipo: "transacciones", confianza: 0.75

**FORMATO DE RESPUESTA (JSON):**
{
  "tienda": "F. Plastic",
  "tipo": "banco",
  "confidence": 0.9,
  "reasoning": "El archivo contiene 'banesco' y 'ferre', indicando un extracto bancario de Ferreplastic"
}

Responde SOLO con el JSON, sin texto adicional.`;
}

/**
 * Parse Haiku response and validate
 */
function parseHaikuResponse(responseText) {
  try {
    // Try to extract JSON from response
    let jsonText = responseText.trim();

    // Remove markdown code blocks if present
    if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    }

    const parsed = JSON.parse(jsonText);

    // Validate required fields
    if (!parsed.tienda || !parsed.tipo) {
      throw new Error('Missing required fields: tienda or tipo');
    }

    // Validate tienda
    if (!VALID_TIENDAS.includes(parsed.tienda)) {
      logger.warn(`Invalid tienda detected: ${parsed.tienda}, using F. Plastic as fallback`);
      parsed.tienda = 'F. Plastic';
    }

    // Validate tipo
    if (!VALID_TIPOS.includes(parsed.tipo.toLowerCase())) {
      logger.warn(`Invalid tipo detected: ${parsed.tipo}, using transacciones as fallback`);
      parsed.tipo = 'transacciones';
    }

    // Normalize tipo to lowercase
    parsed.tipo = parsed.tipo.toLowerCase();

    // Ensure confidence is between 0 and 1
    if (parsed.confidence !== undefined) {
      parsed.confidence = Math.max(0, Math.min(1, parsed.confidence));
    } else {
      parsed.confidence = 0.5; // Default confidence
    }

    return parsed;

  } catch (error) {
    logger.error('Error parsing Haiku response:', error);
    throw new Error(`Failed to parse Haiku response: ${error.message}`);
  }
}

/**
 * Call Claude Haiku to detect filename metadata
 */
async function detectWithHaiku(filename) {
  try {
    const prompt = buildDetectionPrompt(filename);

    logger.info(`Calling Haiku for filename: ${filename}`);

    const response = await anthropic.messages.create({
      model: 'claude-3-5-haiku-20241022',
      max_tokens: 500,
      temperature: 0.3, // Low temperature for consistent structured output
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ]
    });

    // Extract text from response
    const responseText = response.content[0].text;

    logger.info('Haiku response:', responseText);

    // Parse and validate
    const detection = parseHaikuResponse(responseText);

    logger.info('Parsed detection:', detection);

    return detection;

  } catch (error) {
    logger.error('Error calling Haiku API:', error);
    throw error;
  }
}

/**
 * Handler for POST /detect-filename
 */
async function handleDetectFilename(req, res) {
  const executionId = helpers.generateExecutionId();
  const startTime = Date.now();

  logger.info(`[${executionId}] POST /detect-filename - Start`);

  try {
    // Validate request body
    if (!req.body || !req.body.filename) {
      return res.status(400).json({
        success: false,
        error: 'Se requiere el campo "filename" en el body',
        executionId
      });
    }

    const { filename } = req.body;

    if (typeof filename !== 'string' || filename.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: 'El campo "filename" debe ser un string no vacío',
        executionId
      });
    }

    logger.info(`[${executionId}] Detecting filename: ${filename}`);

    // Call Haiku
    const detection = await detectWithHaiku(filename);

    const duration = Date.now() - startTime;
    logger.info(`[${executionId}] POST /detect-filename - Success (${duration}ms)`);

    return res.status(200).json({
      success: true,
      detection,
      executionId,
      duration_ms: duration
    });

  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error(`[${executionId}] POST /detect-filename - Error (${duration}ms):`, error);

    return res.status(500).json({
      success: false,
      error: 'Error al detectar metadata del archivo',
      details: error.message,
      executionId,
      duration_ms: duration
    });
  }
}

module.exports = {
  handleDetectFilename
};
