/**
 * ENDPOINT PARA VALIDACIÓN DE NOMBRES DE ARCHIVO
 * Se puede integrar al index.js principal o usar como Cloud Function independiente
 */

const functions = require('@google-cloud/functions-framework');
const {
  validarNombreArchivo,
  guardarValidacion,
  generarMensajeError
} = require('./file-validator');

/**
 * Cloud Function HTTP para validar nombres de archivo
 *
 * Request Body:
 * {
 *   "filename": "BanescoAlfredo_2025-11-25.xlsx",
 *   "user_email": "admin@empresa.com" (opcional)
 * }
 *
 * Response (éxito):
 * {
 *   "success": true,
 *   "validacion_exitosa": true,
 *   "mensaje": "✅ Nombre de archivo válido",
 *   "banco": "Banesco",
 *   "titular": "Alfredo",
 *   "confianza": 0.9
 * }
 *
 * Response (fallo):
 * {
 *   "success": false,
 *   "validacion_fallida": true,
 *   "tipo": "error",
 *   "titulo": "Nombre de archivo inválido",
 *   "mensaje": "...",
 *   "ejemplos": ["...", "..."],
 *   "puede_reintentar": true,
 *   "detalles": { ... }
 * }
 */
functions.http('validateFilename', async (req, res) => {
  // Configurar CORS
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');

  // Handle preflight
  if (req.method === 'OPTIONS') {
    return res.status(204).send('');
  }

  // Solo aceptar POST
  if (req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      error: 'Método no permitido. Use POST.'
    });
  }

  const { filename, user_email } = req.body;

  // Validar parámetros
  if (!filename) {
    return res.status(400).json({
      success: false,
      error: 'Falta parámetro requerido: filename'
    });
  }

  console.log(`[VALIDATE-ENDPOINT] Validando: ${filename}`);

  try {
    // Validar con IA
    const validacion = await validarNombreArchivo(filename);

    // Guardar en Firestore (sin bloquear la respuesta)
    guardarValidacion(validacion, user_email || 'unknown').catch(err => {
      console.error('[VALIDATE-ENDPOINT] Error guardando validación:', err);
    });

    // Si no es válido o confianza es baja, rechazar
    if (!validacion.es_valido || validacion.confianza < 0.6) {
      const mensajeError = generarMensajeError(validacion);

      console.log(`[VALIDATE-ENDPOINT] ❌ Validación fallida: ${validacion.razon}`);

      return res.status(400).json({
        success: false,
        validacion_fallida: true,
        ...mensajeError,
        detalles: validacion
      });
    }

    // Validación exitosa
    console.log(`[VALIDATE-ENDPOINT] ✅ Validación exitosa: ${validacion.banco} - ${validacion.titular}`);

    return res.json({
      success: true,
      validacion_exitosa: true,
      mensaje: '✅ Nombre de archivo válido',
      banco: validacion.banco,
      titular: validacion.titular,
      confianza: validacion.confianza,
      filename_original: filename
    });

  } catch (error) {
    console.error('[VALIDATE-ENDPOINT] Error:', error);

    return res.status(500).json({
      success: false,
      error: 'Error interno del servidor',
      mensaje: error.message
    });
  }
});

// Exportar también para uso directo en otros módulos
module.exports = {
  validateFilename: functions.http
};
