/**
 * Servicio de Clasificación Inteligente de Archivos
 * Usa Claude AI para determinar el tipo de archivo, banco, tienda automáticamente
 */

const Anthropic = require('@anthropic-ai/sdk');
const config = require('../config');
const logger = require('../utils/logger');

class FileClassifierService {
  constructor() {
    this.client = null;
  }

  /**
   * Inicializa el cliente de Claude
   */
  initialize() {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error('ANTHROPIC_API_KEY no está configurada');
    }

    this.client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
      timeout: 60000, // 1 minuto para clasificación rápida
      maxRetries: 2
    });

    logger.info('🤖 FileClassifier inicializado con Claude');
  }

  /**
   * Clasifica un archivo basándose en su nombre
   * Detecta: tipo (BANCO/POS/VENTA/GASTO), banco, tienda/org
   */
  async classifyByFileName(fileName) {
    try {
      if (!this.client) {
        this.initialize();
      }

      logger.info('🔍 Clasificando archivo por nombre', { fileName });

      const prompt = `Analiza este nombre de archivo y clasifícalo:

NOMBRE DEL ARCHIVO: "${fileName}"

Debes identificar:

1. **TIPO DE DOCUMENTO** (elige UNO):
   - BANCO: Si es un estado de cuenta bancario (ej: "banesco", "provincial", "mercantil", "venezuela", "bicentenario")
   - POS: Si es de punto de venta (ej: "pos", "datafast", "credicard", "biopago")
   - VENTA: Si es reporte de ventas (ej: "ventas", "sales", "ingresos")
   - GASTO: Si es de gastos/egresos (ej: "gastos", "egresos", "expenses", "compras")
   - TRANSACCIONES: Si dice explícitamente transacciones o es genérico

2. **BANCO/PROVEEDOR** (si aplica):
   - BANESCO, PROVINCIAL, MERCANTIL, VENEZUELA, BICENTENARIO, ZELLE, PAYPAL, etc.
   - Si no hay banco mencionado, retorna "N/A"

3. **TIENDA/ORGANIZACIÓN**:
   - Si menciona "FERRE" o "FERREPLASTIC" → "F. Plastic"
   - Si menciona "PV" → "PV"
   - Si menciona "SILVIA" o es personal → "Personal - Silvia"
   - Si no se puede determinar → "F. Plastic" (por defecto)

4. **CÓDIGO DE TIENDA**:
   - "A" para F. Plastic
   - "B" para PV
   - "C" para otros

**IMPORTANTE:**
- Analiza el nombre completo buscando palabras clave
- Ignora extensiones (.pdf, .xlsx, etc)
- Si hay espacios o guiones bajos, considera todas las palabras
- Prioriza las palabras más relevantes

**FORMATO DE RESPUESTA (JSON válido):**
\`\`\`json
{
  "tipo": "BANCO|POS|VENTA|GASTO|TRANSACCIONES",
  "banco": "NOMBRE DEL BANCO o N/A",
  "organizacion": "F. Plastic|PV|Personal - Silvia",
  "codigoTienda": "A|B|C",
  "confianza": 0.95,
  "razonamiento": "Breve explicación de por qué se clasificó así"
}
\`\`\`

Responde SOLO con el JSON, sin texto adicional.`;

      const message = await this.client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 500,
        temperature: 0.3, // Baja temperatura para respuestas consistentes
        messages: [
          {
            role: 'user',
            content: prompt
          }
        ]
      });

      const responseText = message.content[0].text.trim();

      // Extraer JSON de la respuesta (puede venir con ```json o sin ellos)
      let jsonText = responseText;
      const jsonMatch = responseText.match(/```json\s*([\s\S]*?)\s*```/);
      if (jsonMatch) {
        jsonText = jsonMatch[1];
      }

      const classification = JSON.parse(jsonText);

      logger.success('✅ Archivo clasificado', {
        fileName,
        tipo: classification.tipo,
        banco: classification.banco,
        org: classification.organizacion,
        confianza: classification.confianza
      });

      return {
        success: true,
        classification: {
          tipo: classification.tipo,
          banco: classification.banco === 'N/A' ? null : classification.banco,
          organizacion: classification.organizacion,
          codigoTienda: classification.codigoTienda,
          sheetName: this.mapTipoToSheet(classification.tipo),
          confianza: classification.confianza,
          razonamiento: classification.razonamiento
        },
        tokensUsed: message.usage.input_tokens + message.usage.output_tokens
      };

    } catch (error) {
      logger.error('❌ Error clasificando archivo', {
        fileName,
        error: error.message
      });

      // Fallback: clasificación básica sin IA
      return this.fallbackClassification(fileName);
    }
  }

  /**
   * Mapea el tipo detectado al nombre de hoja de Google Sheets
   */
  mapTipoToSheet(tipo) {
    const mapping = {
      'BANCO': 'BANCO',
      'POS': 'POS',
      'VENTA': 'TRANSACCIONES',
      'GASTO': 'TRANSACCIONES',
      'TRANSACCIONES': 'TRANSACCIONES'
    };

    return mapping[tipo] || 'TRANSACCIONES';
  }

  /**
   * Clasificación de respaldo cuando Claude no está disponible
   * Usa reglas simples basadas en palabras clave
   * MEJORADO: Maneja nombres complejos y con múltiples keywords
   */
  fallbackClassification(fileName) {
    const lowerName = fileName.toLowerCase();

    // Valores por defecto seguros (siempre devuelve algo válido)
    let tipo = 'TRANSACCIONES';  // Por defecto si no se detecta nada específico
    let banco = null;
    let organizacion = 'F. Plastic';  // Por defecto más común
    let codigoTienda = 'A';

    logger.info('🔍 Iniciando clasificación fallback', { fileName, lowerName });

    // PASO 1: Detectar tipo (priorizar en orden)
    // Prioridad: BANCO > POS > VENTA > GASTO > TRANSACCIONES (default)

    // BANCO - Buscar nombres de bancos
    if (lowerName.includes('banesco') || lowerName.includes('provincial') ||
        lowerName.includes('mercantil') || lowerName.includes('venezuela') ||
        lowerName.includes('bicentenario')) {
      tipo = 'BANCO';
      logger.info('  ✓ Tipo detectado: BANCO');
    }
    // POS - Buscar keywords de punto de venta
    else if (lowerName.includes('pos') || lowerName.includes('datafast') ||
             lowerName.includes('credicard') || lowerName.includes('biopago')) {
      tipo = 'POS';
      logger.info('  ✓ Tipo detectado: POS');
    }
    // VENTA - Buscar keywords de ventas (plural y singular)
    else if (lowerName.includes('venta') || lowerName.includes('sales') ||
             lowerName.includes('ingreso')) {
      tipo = 'VENTA';
      logger.info('  ✓ Tipo detectado: VENTA');
    }
    // GASTO - Buscar keywords de gastos
    else if (lowerName.includes('gasto') || lowerName.includes('egreso') ||
             lowerName.includes('compra') || lowerName.includes('expense')) {
      tipo = 'GASTO';
      logger.info('  ✓ Tipo detectado: GASTO');
    }
    else {
      logger.info('  ⚠️ No se detectó tipo específico, usando TRANSACCIONES por defecto');
    }

    // PASO 2: Detectar banco/proveedor
    if (lowerName.includes('banesco')) banco = 'BANESCO';
    else if (lowerName.includes('provincial')) banco = 'PROVINCIAL';
    else if (lowerName.includes('mercantil')) banco = 'MERCANTIL';
    else if (lowerName.includes('venezuela')) banco = 'VENEZUELA';
    else if (lowerName.includes('bicentenario')) banco = 'BICENTENARIO';
    else if (lowerName.includes('zelle')) banco = 'ZELLE';
    else if (lowerName.includes('paypal')) banco = 'PAYPAL';
    else if (lowerName.includes('datafast')) banco = 'DATAFAST';

    if (banco) {
      logger.info('  ✓ Banco detectado:', banco);
    } else {
      logger.info('  ⚠️ No se detectó banco');
    }

    // PASO 3: Detectar organización (orden: PV primero, luego SILVIA, default FERRE)
    // IMPORTANTE: Revisar PV primero porque es más específico
    if (lowerName.includes(' pv') || lowerName.includes('_pv') ||
        lowerName.includes('pv.') || lowerName.includes('pv ')) {
      organizacion = 'PV';
      codigoTienda = 'B';
      logger.info('  ✓ Organización detectada: PV (tienda B)');
    }
    else if (lowerName.includes('silvia') || lowerName.includes('personal')) {
      organizacion = 'Personal - Silvia';
      codigoTienda = 'C';
      logger.info('  ✓ Organización detectada: Personal - Silvia (tienda C)');
    }
    else if (lowerName.includes('ferre') || lowerName.includes('plastic')) {
      organizacion = 'F. Plastic';
      codigoTienda = 'A';
      logger.info('  ✓ Organización detectada: F. Plastic (tienda A)');
    }
    else {
      // Default: F. Plastic es la más común
      logger.info('  ⚠️ No se detectó organización, usando F. Plastic por defecto');
    }

    const sheetName = this.mapTipoToSheet(tipo);

    logger.info('✅ Clasificación fallback completada', {
      fileName,
      tipo,
      banco: banco || 'N/A',
      organizacion,
      codigoTienda,
      sheetName
    });

    return {
      success: true,
      classification: {
        tipo,
        banco,
        organizacion,
        codigoTienda,
        sheetName,
        confianza: 0.7,
        razonamiento: `Clasificación automática basada en reglas (fallback sin IA). Detectado: tipo=${tipo}, banco=${banco || 'N/A'}, org=${organizacion}`,
        usedFallback: true
      },
      tokensUsed: 0
    };
  }

  /**
   * Genera un nombre de archivo inteligente para Google Drive
   * Formato: [TIPO]_[BANCO]_[FECHA]_[ORG].extension
   */
  generateSmartFileName(classification, originalName, extractedDate = null) {
    const { tipo, banco, organizacion } = classification;
    const ext = originalName.split('.').pop();

    // Usar fecha actual si no se proporciona
    const date = extractedDate || new Date().toISOString().split('T')[0];

    // Simplificar nombres de org
    const orgCode = organizacion.includes('Plastic') ? 'FERRE' :
                    organizacion.includes('PV') ? 'PV' : 'PERSONAL';

    // Construir nombre
    let parts = [tipo];

    if (banco) {
      parts.push(banco);
    }

    parts.push(date);
    parts.push(orgCode);

    return `${parts.join('_')}.${ext}`;
  }
}

module.exports = new FileClassifierService();
