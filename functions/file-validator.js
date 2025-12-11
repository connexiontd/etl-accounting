/**
 * VALIDADOR DE NOMBRES DE ARCHIVO CON IA
 * Valida que los archivos incluyan banco y titular antes de procesarlos
 * Usa Claude Haiku (más rápida y económica: ~$0.0001 por validación)
 */

/**
 * MIGRADO: 2025-12-02 - De BigQuery a Firestore
 */
const Anthropic = require('@anthropic-ai/sdk');
const firestoreService = require('./services/firestoreService');
const { v4: uuidv4 } = require('uuid');

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
});

/**
 * Lista de bancos venezolanos conocidos
 */
const BANCOS_CONOCIDOS = [
  'banesco',
  'banco de venezuela',
  'bdv',
  'mercantil',
  'provincial',
  'bancaribe',
  'venezuela',
  'exterior',
  'bicentenario',
  'tesoro',
  'bnc',
  'banco nacional de credito',
  'bancreer',
  'banco del caribe',
  'sofitasa',
  'plaza',
  'activo',
  'caroni',
  'fondo comun',
  'mi banco',
  'del sur',
  'bancamiga',
  '100% banco'
];

/**
 * Valida el nombre de un archivo usando Claude Haiku
 * @param {string} filename - Nombre del archivo (con o sin extensión)
 * @returns {Promise<Object>} Resultado de la validación
 */
async function validarNombreArchivo(filename) {
  console.log(`[FILE-VALIDATOR] Validando: ${filename}`);

  const prompt = `Analiza el siguiente nombre de archivo bancario de Venezuela y extrae información clave.

NOMBRE DEL ARCHIVO: "${filename}"

INSTRUCCIONES:
1. Identifica si hay un BANCO VENEZOLANO mencionado (Banesco, BNC, Bancreer, Mercantil, Provincial, etc.)
2. Identifica si hay un TITULAR mencionado (nombre de persona, empresa, o cédula como V12345678)
3. Determina si el nombre es SUFICIENTEMENTE DESCRIPTIVO para saber de qué banco y titular es

BANCOS VENEZOLANOS COMUNES:
Banesco, Banco de Venezuela (BDV), Mercantil, Provincial, BNC (Banco Nacional de Crédito), Bancreer, Bancaribe, Venezuela, Exterior, Bicentenario, Tesoro, Sofitasa, Plaza, Activo, Caroni, Fondo Común, Mi Banco, Del Sur, Bancamiga, 100% Banco

CRITERIOS DE VALIDACIÓN:
- ✅ VÁLIDO: Tiene banco Y titular claramente identificables
- ❌ INVÁLIDO: Falta banco O falta titular O es muy genérico

EJEMPLOS VÁLIDOS:
- "BanescoAlfredo_2025-11-25.xlsx" → Banco: Banesco, Titular: Alfredo
- "Bancreer-Silvia-Estado-Cuenta.pdf" → Banco: Bancreer, Titular: Silvia
- "BNC-Ferreplastic-20251125.xls" → Banco: BNC, Titular: Ferreplastic
- "Mercantil V12345678 Oct2025.pdf" → Banco: Mercantil, Titular: V12345678

EJEMPLOS INVÁLIDOS:
- "estado_cuenta.pdf" → Sin banco ni titular
- "Banesco.xlsx" → Solo banco, falta titular
- "Juan Perez.pdf" → Solo titular, falta banco
- "documento.xls" → Muy genérico

Responde SOLO con JSON válido (sin markdown, sin explicaciones adicionales):
{
  "banco": "nombre del banco detectado o null",
  "titular": "nombre del titular detectado o null",
  "es_valido": true o false,
  "confianza": 0.0 a 1.0,
  "razon": "explicación breve si no es válido, o 'OK' si es válido"
}`;

  try {
    const message = await anthropic.messages.create({
      model: 'claude-3-5-haiku-20241022', // Haiku 3.5 es más rápida y económica
      max_tokens: 300,
      temperature: 0.1, // Baja temperatura para respuestas más consistentes
      messages: [{
        role: 'user',
        content: prompt
      }]
    });

    const responseText = message.content[0].text.trim();
    console.log(`[FILE-VALIDATOR] IA Response: ${responseText}`);

    // Parsear respuesta JSON
    let resultado;
    try {
      // Intentar extraer JSON si viene con markdown
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      const jsonText = jsonMatch ? jsonMatch[0] : responseText;
      resultado = JSON.parse(jsonText);
    } catch (parseError) {
      console.error('[FILE-VALIDATOR] Error parseando JSON:', parseError);
      resultado = {
        banco: null,
        titular: null,
        es_valido: false,
        confianza: 0,
        razon: 'Error procesando respuesta de IA'
      };
    }

    // Validación adicional: verificar que el banco esté en la lista conocida
    if (resultado.banco) {
      const bancoNormalizado = resultado.banco.toLowerCase();
      const bancoConocido = BANCOS_CONOCIDOS.some(b =>
        bancoNormalizado.includes(b) || b.includes(bancoNormalizado)
      );

      if (!bancoConocido) {
        console.warn(`[FILE-VALIDATOR] Banco "${resultado.banco}" no está en la lista conocida`);
        resultado.confianza = Math.max(0, resultado.confianza - 0.2);
      }
    }

    console.log(`[FILE-VALIDATOR] Resultado: ${resultado.es_valido ? '✅ VÁLIDO' : '❌ INVÁLIDO'}`);
    console.log(`[FILE-VALIDATOR] Banco: ${resultado.banco}, Titular: ${resultado.titular}`);

    return {
      success: true,
      ...resultado,
      filename_original: filename
    };

  } catch (error) {
    console.error('[FILE-VALIDATOR] Error llamando a Anthropic API:', error);
    return {
      success: false,
      banco: null,
      titular: null,
      es_valido: false,
      confianza: 0,
      razon: `Error de validación: ${error.message}`,
      filename_original: filename
    };
  }
}

/**
 * Guarda el resultado de validación en Firestore
 * @param {Object} validacion - Resultado de la validación
 * @param {string} uploadedBy - Usuario que subió el archivo
 * @returns {Promise<void>}
 */
async function guardarValidacion(validacion, uploadedBy = 'system') {
  try {
    await firestoreService.initialize();
    const db = firestoreService.getDb();

    await db.collection('archivo_validaciones').doc(uuidv4()).set({
      archivo_nombre_original: validacion.filename_original,
      banco_detectado: validacion.banco,
      titular_detectado: validacion.titular,
      validacion_exitosa: validacion.es_valido,
      confianza: validacion.confianza,
      razon_rechazo: validacion.razon,
      uploaded_by: uploadedBy,
      validated_at: new Date()
    });

    console.log('[FILE-VALIDATOR] Validación guardada en Firestore');
  } catch (error) {
    console.error('[FILE-VALIDATOR] Error guardando validación:', error);
    // No fallar el proceso si no se puede guardar
  }
}

/**
 * Obtiene ejemplos de nombres correctos según el tipo de archivo
 * @param {string} extension - Extensión del archivo
 * @returns {Array<string>} Lista de ejemplos
 */
function obtenerEjemplosNombresCorrectos(extension = 'xlsx') {
  return [
    `BanescoAlfredo_2025-11-25.${extension}`,
    `Bancreer-Silvia-Estado-Cuenta-Oct.${extension}`,
    `BNC-Ferreplastic-20251125.${extension}`,
    `MercantilV12345678_EstadoCuenta.${extension}`,
    `ProvincialJuanPerez_Nov2025.${extension}`,
    `BancaribeSRA_MovimientosBancarios.${extension}`
  ];
}

/**
 * Genera un mensaje de error amigable para el usuario
 * @param {Object} validacion - Resultado de la validación
 * @returns {Object} Mensaje estructurado para el frontend
 */
function generarMensajeError(validacion) {
  const extension = validacion.filename_original.split('.').pop() || 'xlsx';
  const ejemplos = obtenerEjemplosNombresCorrectos(extension);

  let mensaje = '❌ **El nombre del archivo no es válido**\n\n';

  if (!validacion.banco && !validacion.titular) {
    mensaje += '⚠️ El archivo debe incluir tanto el **nombre del banco** como el **titular**.\n\n';
  } else if (!validacion.banco) {
    mensaje += '⚠️ El archivo debe incluir el **nombre del banco** (Banesco, BNC, Bancreer, etc.).\n\n';
  } else if (!validacion.titular) {
    mensaje += '⚠️ El archivo debe incluir el **nombre del titular** (nombre de persona, empresa o cédula).\n\n';
  }

  mensaje += `💡 **Razón:** ${validacion.razon}\n\n`;
  mensaje += '✅ **Ejemplos de nombres correctos:**\n';
  ejemplos.forEach(ej => {
    mensaje += `   • ${ej}\n`;
  });

  return {
    tipo: 'error',
    titulo: 'Nombre de archivo inválido',
    mensaje: mensaje,
    ejemplos: ejemplos,
    puede_reintentar: true
  };
}

/**
 * Middleware para Express: valida el nombre del archivo antes de procesarlo
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 * @param {Function} next - Express next middleware
 */
async function middlewareValidacion(req, res, next) {
  const filename = req.file?.originalname || req.body?.filename;

  if (!filename) {
    return res.status(400).json({
      error: 'No se proporcionó nombre de archivo',
      success: false
    });
  }

  // Validar con IA
  const validacion = await validarNombreArchivo(filename);

  // Guardar en Firestore (sin bloquear)
  guardarValidacion(validacion, req.user?.email || 'unknown').catch(err => {
    console.error('Error guardando validación:', err);
  });

  // Si no es válido, rechazar
  if (!validacion.es_valido || validacion.confianza < 0.6) {
    const mensajeError = generarMensajeError(validacion);

    return res.status(400).json({
      success: false,
      validacion_fallida: true,
      ...mensajeError,
      detalles: validacion
    });
  }

  // Si es válido, agregar info al request y continuar
  req.fileValidation = validacion;
  next();
}

/**
 * Endpoint standalone para validar un nombre de archivo
 */
async function endpointValidacion(req, res) {
  const { filename } = req.body;

  if (!filename) {
    return res.status(400).json({
      error: 'Falta parámetro: filename',
      success: false
    });
  }

  const validacion = await validarNombreArchivo(filename);

  // Guardar en BigQuery
  await guardarValidacion(validacion, req.user?.email || 'unknown').catch(err => {
    console.error('Error guardando validación:', err);
  });

  if (!validacion.es_valido || validacion.confianza < 0.6) {
    const mensajeError = generarMensajeError(validacion);
    return res.status(400).json({
      success: false,
      validacion_fallida: true,
      ...mensajeError,
      detalles: validacion
    });
  }

  return res.json({
    success: true,
    validacion_exitosa: true,
    mensaje: '✅ Nombre de archivo válido',
    banco: validacion.banco,
    titular: validacion.titular,
    confianza: validacion.confianza
  });
}

module.exports = {
  validarNombreArchivo,
  guardarValidacion,
  middlewareValidacion,
  endpointValidacion,
  obtenerEjemplosNombresCorrectos,
  generarMensajeError,
  BANCOS_CONOCIDOS
};
