const { Logging } = require('@google-cloud/logging');
const { MetricServiceClient } = require('@google-cloud/monitoring');
const firestoreService = require('./services/firestoreService');

/**
 * systemStatus - Cloud Function para monitoreo del sistema en tiempo real
 *
 * MIGRADO: 2025-12-02 - De BigQuery a Firestore
 *
 * Retorna:
 * - Eventos recientes del sistema (Cloud Logging)
 * - Métricas del servidor (Cloud Monitoring)
 * - Jobs procesados recientemente (Firestore)
 * - Estado de salud de las funciones (Health checks)
 */
exports.systemStatus = async (req, res) => {
  // CORS headers
  res.set('Access-Control-Allow-Origin', '*');

  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).send('');
  }

  try {
    console.log('[systemStatus] Iniciando consulta de estado del sistema...');

    // Consultar todas las fuentes en paralelo
    const [events, metrics, jobs, health] = await Promise.all([
      getRecentEvents(),
      getSystemMetrics(),
      getRecentJobs(),
      getSystemHealth()
    ]);

    const response = {
      timestamp: new Date().toISOString(),
      status: health.overallStatus,
      events,
      metrics,
      jobs,
      health
    };

    console.log('[systemStatus] Respuesta generada:', {
      eventsCount: events.length,
      metricsAvailable: !!metrics,
      jobsCount: jobs.length,
      healthStatus: health.overallStatus
    });

    res.json(response);
  } catch (error) {
    console.error('[systemStatus] Error:', error);
    res.status(500).json({
      error: error.message,
      timestamp: new Date().toISOString(),
      status: 'error'
    });
  }
};

/**
 * Obtiene los eventos recientes del sistema desde Cloud Logging
 */
async function getRecentEvents() {
  try {
    const logging = new Logging();
    const log = logging.log('etl-system-events');

    const [entries] = await log.getEntries({
      pageSize: 30,
      orderBy: 'timestamp desc',
      filter: 'severity >= INFO'
    });

    return entries.map(entry => ({
      timestamp: entry.metadata.timestamp,
      event: entry.data.event || 'UNKNOWN_EVENT',
      severity: entry.metadata.severity,
      message: entry.data.message || 'No message',
      fileName: entry.data.fileName,
      org: entry.data.org,
      details: {
        duration: entry.data.duration,
        recordsProcessed: entry.data.recordsProcessed,
        success: entry.data.success,
        error: entry.data.error
      }
    }));
  } catch (error) {
    console.error('[getRecentEvents] Error:', error);
    return []; // Retornar array vacío en caso de error
  }
}

/**
 * Obtiene métricas del sistema desde Cloud Monitoring
 */
async function getSystemMetrics() {
  try {
    const client = new MetricServiceClient();
    const projectId = process.env.GCP_PROJECT_ID;

    if (!projectId) {
      console.error('[getSystemMetrics] GCP_PROJECT_ID no está configurado');
      return {
        cpu: 0,
        memory: 0,
        requests: 0,
        activeInstances: 0,
        timestamp: new Date().toISOString(),
        error: 'GCP_PROJECT_ID not configured'
      };
    }

    const now = Date.now() / 1000;
    const fiveMinutesAgo = now - 300;

    // Query execution times (como proxy de CPU usage)
    const [executionTimes] = await client.listTimeSeries({
      name: `projects/${projectId}`,
      filter: 'metric.type="cloudfunctions.googleapis.com/function/execution_times"',
      interval: {
        endTime: { seconds: Math.floor(now) },
        startTime: { seconds: Math.floor(fiveMinutesAgo) }
      },
      view: 'FULL'
    });

    // Query active instances
    const [instances] = await client.listTimeSeries({
      name: `projects/${projectId}`,
      filter: 'metric.type="cloudfunctions.googleapis.com/function/active_instances"',
      interval: {
        endTime: { seconds: Math.floor(now) },
        startTime: { seconds: Math.floor(fiveMinutesAgo) }
      },
      view: 'FULL'
    });

    // Calcular promedios
    const avgExecutionTime = calculateAverage(executionTimes);
    const activeInstancesCount = calculateSum(instances);
    const requestsCount = executionTimes.length;

    return {
      cpu: Math.min(avgExecutionTime / 10, 100), // Convertir a porcentaje (estimado)
      memory: 0, // TODO: Implementar query de memoria
      requests: requestsCount,
      activeInstances: activeInstancesCount,
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    console.error('[getSystemMetrics] Error:', error);
    return {
      cpu: 0,
      memory: 0,
      requests: 0,
      activeInstances: 0,
      timestamp: new Date().toISOString(),
      error: error.message
    };
  }
}

/**
 * Obtiene los jobs procesados recientemente desde Firestore
 */
async function getRecentJobs() {
  try {
    await firestoreService.initialize();
    const db = firestoreService.getDb();

    // Get jobs from the last 24 hours
    const oneDayAgo = new Date();
    oneDayAgo.setHours(oneDayAgo.getHours() - 24);

    const snapshot = await db.collection('processing_history')
      .where('timestamp', '>=', oneDayAgo)
      .orderBy('timestamp', 'desc')
      .limit(50)
      .get();

    const jobs = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      jobs.push({
        timestamp: data.timestamp?.toDate?.() || data.timestamp,
        fileName: data.fileName,
        sheetName: data.sheetName,
        org: data.org,
        status: data.status,
        duration: data.duration,
        recordsProcessed: data.recordsProcessed
      });
    });

    return jobs;
  } catch (error) {
    console.error('[getRecentJobs] Error:', error);
    return [];
  }
}

/**
 * Verifica el estado de salud de las Cloud Functions principales
 */
async function getSystemHealth() {
  const functions = [
    {
      name: 'processAccountingETL',
      url: 'https://processaccountingetl-l42a6rdlyq-uc.a.run.app'
    },
    {
      name: 'reconcileBankTransactions',
      url: 'https://reconcilebanktransactions-l42a6rdlyq-uc.a.run.app'
    },
    {
      name: 'dashboardReconciliacion',
      url: 'https://dashboardreconciliacion-l42a6rdlyq-uc.a.run.app'
    }
  ];

  const healthChecks = await Promise.all(
    functions.map(async (func) => {
      try {
        // Intentar hacer una request simple
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        const response = await fetch(func.url, {
          method: 'GET',
          signal: controller.signal
        });

        clearTimeout(timeoutId);

        return {
          function: func.name,
          status: response.status < 500 ? 'healthy' : 'unhealthy',
          statusCode: response.status,
          responseTime: '< 5s'
        };
      } catch (error) {
        return {
          function: func.name,
          status: 'unhealthy',
          error: error.message,
          responseTime: 'timeout'
        };
      }
    })
  );

  const allHealthy = healthChecks.every(h => h.status === 'healthy');
  const someHealthy = healthChecks.some(h => h.status === 'healthy');

  return {
    overallStatus: allHealthy ? 'healthy' : someHealthy ? 'degraded' : 'unhealthy',
    functions: healthChecks,
    lastCheck: new Date().toISOString()
  };
}

/**
 * Calcula el promedio de valores en time series
 */
function calculateAverage(timeSeries) {
  if (!timeSeries || timeSeries.length === 0) return 0;

  let sum = 0;
  let count = 0;

  for (const series of timeSeries) {
    if (series.points && series.points.length > 0) {
      for (const point of series.points) {
        if (point.value && point.value.doubleValue !== undefined) {
          sum += point.value.doubleValue;
          count++;
        }
      }
    }
  }

  return count > 0 ? sum / count : 0;
}

/**
 * Calcula la suma de valores en time series
 */
function calculateSum(timeSeries) {
  if (!timeSeries || timeSeries.length === 0) return 0;

  let sum = 0;

  for (const series of timeSeries) {
    if (series.points && series.points.length > 0) {
      for (const point of series.points) {
        if (point.value && point.value.int64Value !== undefined) {
          sum += parseInt(point.value.int64Value);
        } else if (point.value && point.value.doubleValue !== undefined) {
          sum += point.value.doubleValue;
        }
      }
    }
  }

  return sum;
}
