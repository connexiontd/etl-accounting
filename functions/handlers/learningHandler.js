/**
 * Learning Handler
 *
 * Handler para gestionar aprendizajes de detección de archivos.
 * Almacena y recupera patrones aprendidos (filename → tienda + tipo)
 * desde Cloud Storage JSON.
 *
 * Endpoints:
 * - GET /api/learnings → Obtener todos los aprendizajes
 * - POST /api/learning → Guardar nuevo aprendizaje
 */

const { Storage } = require('@google-cloud/storage');
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');
const helpers = require('../utils/helpers');

const storage = new Storage();

const BUCKET_NAME = 'etl-uploads-empresa';
const LEARNINGS_FILE_PATH = 'config/file-detection-learnings.json';

/**
 * Lee el archivo de aprendizajes desde GCS
 */
async function readLearningsFromGCS() {
  try {
    const bucket = storage.bucket(BUCKET_NAME);
    const file = bucket.file(LEARNINGS_FILE_PATH);

    const [exists] = await file.exists();
    if (!exists) {
      logger.info('Learnings file does not exist, creating new one');
      return {
        learnings: [],
        version: '1.0',
        last_updated: null
      };
    }

    const [contents] = await file.download();
    const learningsData = JSON.parse(contents.toString());

    logger.info(`Loaded ${learningsData.learnings.length} learnings from GCS`);
    return learningsData;
  } catch (error) {
    logger.error('Error reading learnings from GCS:', error);
    throw new Error(`Failed to read learnings: ${error.message}`);
  }
}

/**
 * Escribe el archivo de aprendizajes a GCS
 */
async function writeLearningsToGCS(learningsData) {
  try {
    const bucket = storage.bucket(BUCKET_NAME);
    const file = bucket.file(LEARNINGS_FILE_PATH);

    // Actualizar timestamp
    learningsData.last_updated = new Date().toISOString();

    const contents = JSON.stringify(learningsData, null, 2);
    await file.save(contents, {
      contentType: 'application/json',
      metadata: {
        cacheControl: 'no-cache'
      }
    });

    logger.info(`Saved ${learningsData.learnings.length} learnings to GCS`);
    return learningsData;
  } catch (error) {
    logger.error('Error writing learnings to GCS:', error);
    throw new Error(`Failed to write learnings: ${error.message}`);
  }
}

/**
 * Valida el payload para guardar un aprendizaje
 */
function validateLearningPayload(body) {
  const errors = [];

  if (!body.filename || typeof body.filename !== 'string') {
    errors.push('Se requiere filename (string)');
  }

  if (!body.tienda || typeof body.tienda !== 'string') {
    errors.push('Se requiere tienda (string)');
  }

  const validTiendas = ['F. Plastic', 'P. Norte', 'P. Centro', 'P. Sur', 'seleccionar'];
  if (body.tienda && !validTiendas.includes(body.tienda)) {
    errors.push(`tienda debe ser uno de: ${validTiendas.join(', ')}`);
  }

  if (!body.tipo || typeof body.tipo !== 'string') {
    errors.push('Se requiere tipo (string)');
  }

  const validTipos = ['banco', 'pos', 'venta', 'transacciones', 'seleccionar'];
  if (body.tipo && !validTipos.includes(body.tipo.toLowerCase())) {
    errors.push(`tipo debe ser uno de: ${validTipos.join(', ')}`);
  }

  return errors;
}

/**
 * GET /api/learnings
 * Obtiene todos los aprendizajes
 */
async function handleGetLearnings(req, res) {
  const executionId = helpers.generateExecutionId();
  const startTime = Date.now();

  logger.info(`[${executionId}] GET /api/learnings - Start`);

  try {
    const learningsData = await readLearningsFromGCS();

    const duration = Date.now() - startTime;
    logger.info(`[${executionId}] GET /api/learnings - Success (${duration}ms)`);

    return res.status(200).json({
      success: true,
      learnings: learningsData.learnings,
      version: learningsData.version,
      last_updated: learningsData.last_updated,
      count: learningsData.learnings.length
    });

  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error(`[${executionId}] GET /api/learnings - Error (${duration}ms):`, error);

    return res.status(500).json({
      success: false,
      error: 'Error al obtener aprendizajes',
      details: error.message,
      executionId
    });
  }
}

/**
 * POST /api/learning
 * Guarda un nuevo aprendizaje
 */
async function handlePostLearning(req, res) {
  const executionId = helpers.generateExecutionId();
  const startTime = Date.now();

  logger.info(`[${executionId}] POST /api/learning - Start`);

  try {
    // Validar payload
    const validationErrors = validateLearningPayload(req.body);
    if (validationErrors.length > 0) {
      logger.warn(`[${executionId}] Validation errors:`, validationErrors);
      return res.status(400).json({
        success: false,
        error: 'Payload inválido',
        details: validationErrors,
        executionId
      });
    }

    const { filename, tienda, tipo, user } = req.body;

    // Leer aprendizajes actuales
    const learningsData = await readLearningsFromGCS();

    // Verificar si ya existe un aprendizaje para este filename
    const existingIndex = learningsData.learnings.findIndex(
      l => l.filename === filename
    );

    const learning = {
      id: uuidv4(),
      filename,
      tienda,
      tipo: tipo.toLowerCase(),
      approved_at: new Date().toISOString(),
      user: user || 'unknown'
    };

    if (existingIndex >= 0) {
      // Actualizar aprendizaje existente
      logger.info(`[${executionId}] Updating existing learning for: ${filename}`);
      learningsData.learnings[existingIndex] = learning;
    } else {
      // Añadir nuevo aprendizaje
      logger.info(`[${executionId}] Adding new learning for: ${filename}`);
      learningsData.learnings.push(learning);
    }

    // Guardar en GCS
    await writeLearningsToGCS(learningsData);

    const duration = Date.now() - startTime;
    logger.info(`[${executionId}] POST /api/learning - Success (${duration}ms)`);

    return res.status(200).json({
      success: true,
      learning,
      total_learnings: learningsData.learnings.length,
      executionId
    });

  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error(`[${executionId}] POST /api/learning - Error (${duration}ms):`, error);

    return res.status(500).json({
      success: false,
      error: 'Error al guardar aprendizaje',
      details: error.message,
      executionId
    });
  }
}

/**
 * Router principal
 */
async function learningHandler(req, res) {
  // CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  // Handle preflight
  if (req.method === 'OPTIONS') {
    return res.status(204).send('');
  }

  try {
    if (req.method === 'GET' && req.path === '/api/learnings') {
      return await handleGetLearnings(req, res);
    }

    if (req.method === 'POST' && req.path === '/api/learning') {
      return await handlePostLearning(req, res);
    }

    // Ruta no encontrada
    return res.status(404).json({
      success: false,
      error: 'Endpoint no encontrado',
      available_endpoints: [
        'GET /api/learnings',
        'POST /api/learning'
      ]
    });

  } catch (error) {
    logger.error('Unhandled error in learningHandler:', error);
    return res.status(500).json({
      success: false,
      error: 'Error interno del servidor',
      details: error.message
    });
  }
}

module.exports = learningHandler;
