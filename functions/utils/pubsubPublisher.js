/**
 * Pub/Sub Publisher para eventos del sistema
 * Publica eventos a los topics del Monitor System
 */

const { PubSub } = require('@google-cloud/pubsub');
const logger = require('./logger');

// Cliente Pub/Sub (singleton)
let pubsubClient = null;

/**
 * Obtener o crear cliente Pub/Sub
 */
function getPubSubClient() {
  if (!pubsubClient) {
    pubsubClient = new PubSub({
      projectId: process.env.GCP_PROJECT_ID || 'gen-lang-client-0842380904'
    });
  }
  return pubsubClient;
}

/**
 * Normalizar nombres de propiedades a snake_case (estándar PostgreSQL)
 * @param {object} obj - Objeto a normalizar
 * @returns {object} - Objeto normalizado
 */
function normalizeToSnakeCase(obj) {
  if (!obj || typeof obj !== 'object') return obj;

  const normalized = {};
  for (const [key, value] of Object.entries(obj)) {
    // Convertir camelCase a snake_case
    const snakeKey = key.replace(/([A-Z])/g, '_$1').toLowerCase();

    // Recursivamente normalizar objetos anidados
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      normalized[snakeKey] = normalizeToSnakeCase(value);
    } else {
      normalized[snakeKey] = value;
    }
  }
  return normalized;
}

/**
 * Publicar evento a Pub/Sub
 * @param {string} topicName - Nombre del topic ('etl-events' o 'reconciliation-events')
 * @param {object} eventData - Datos del evento
 */
async function publishEvent(topicName, eventData) {
  try {
    const client = getPubSubClient();
    const topic = client.topic(topicName);

    // Normalizar a snake_case antes de enviar
    const normalizedData = normalizeToSnakeCase(eventData);

    // Agregar timestamp si no existe
    if (!normalizedData.timestamp) {
      normalizedData.timestamp = new Date().toISOString();
    }

    // Convertir a JSON string
    const dataBuffer = Buffer.from(JSON.stringify(normalizedData));

    // Publicar mensaje
    const messageId = await topic.publishMessage({ data: dataBuffer });

    logger.info(`[PUBSUB] Evento publicado a ${topicName}`, {
      messageId,
      event_type: normalizedData.event_type,
      job_id: normalizedData.job_id
    });

    return messageId;
  } catch (error) {
    logger.error(`[PUBSUB] Error publicando evento a ${topicName}`, error);
    // No lanzar el error para no interrumpir el flujo principal
    return null;
  }
}

/**
 * Publicar evento ETL
 */
async function publishETLEvent(eventType, data) {
  return publishEvent('etl-events', {
    eventType,
    source: 'processAccountingETL',
    ...data
  });
}

/**
 * Publicar evento de reconciliación
 */
async function publishReconciliationEvent(eventType, data) {
  return publishEvent('reconciliation-events', {
    eventType,
    source: 'reconcileBankTransactions',
    ...data
  });
}

/**
 * Helpers para eventos ETL comunes
 */
const ETLEvents = {
  /**
   * ETL iniciado
   */
  started: (jobId, metadata = {}) => {
    return publishETLEvent('etl.started', {
      jobId,
      status: 'started',
      progress: 0,
      message: 'ETL process started',
      metadata
    });
  },

  /**
   * Progreso de ETL
   */
  progress: (jobId, progress, message, metadata = {}) => {
    return publishETLEvent('etl.progress', {
      jobId,
      status: 'progress',
      progress,
      message,
      metadata
    });
  },

  /**
   * ETL completado
   */
  completed: (jobId, stats, metadata = {}) => {
    return publishETLEvent('etl.completed', {
      jobId,
      status: 'completed',
      progress: 100,
      message: 'ETL process completed successfully',
      stats,
      metadata
    });
  },

  /**
   * ETL fallido
   */
  failed: (jobId, error, metadata = {}) => {
    return publishETLEvent('etl.failed', {
      jobId,
      status: 'failed',
      message: error.message || 'ETL process failed',
      error: {
        message: error.message,
        stack: error.stack
      },
      metadata
    });
  }
};

/**
 * Helpers para eventos de reconciliación
 */
const ReconciliationEvents = {
  /**
   * Reconciliación disparada automáticamente
   */
  triggered: (metadata = {}) => {
    return publishReconciliationEvent('reconciliation.triggered', {
      message: 'Automatic reconciliation triggered',
      metadata
    });
  },

  /**
   * Reconciliación iniciada
   */
  started: (jobId, metadata = {}) => {
    return publishReconciliationEvent('reconciliation.started', {
      jobId,
      status: 'started',
      message: 'Reconciliation process started',
      metadata
    });
  },

  /**
   * Progreso de reconciliación
   */
  progress: (jobId, progress, message, metadata = {}) => {
    return publishReconciliationEvent('reconciliation.progress', {
      jobId,
      status: 'progress',
      progress,
      message,
      metadata
    });
  },

  /**
   * Reconciliación completada
   */
  completed: (jobId, stats, metadata = {}) => {
    return publishReconciliationEvent('reconciliation.completed', {
      jobId,
      status: 'completed',
      message: 'Reconciliation completed successfully',
      stats,
      metadata
    });
  }
};

module.exports = {
  publishEvent,
  publishETLEvent,
  publishReconciliationEvent,
  ETLEvents,
  ReconciliationEvents
};
