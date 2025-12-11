const { Logging } = require('@google-cloud/logging');

/**
 * StructuredLogger - Utilidad para logging estructurado en Cloud Logging
 *
 * Permite registrar eventos con diferentes niveles de severidad
 * y metadatos estructurados para facilitar el monitoreo en tiempo real.
 */
class StructuredLogger {
  constructor(serviceName = 'etl-system-events') {
    this.logging = new Logging();
    this.log = this.logging.log(serviceName);
    this.serviceName = serviceName;
  }

  /**
   * Registra un evento en Cloud Logging
   * @param {string} event - Tipo de evento (ETL_STARTED, ETL_PROCESSING, etc.)
   * @param {string} severity - Nivel de severidad (DEBUG, INFO, WARNING, ERROR, CRITICAL)
   * @param {object} metadata - Metadatos adicionales del evento
   */
  async logEvent(event, severity = 'INFO', metadata = {}) {
    try {
      const entry = this.log.entry(
        {
          severity,
          resource: {
            type: 'cloud_function',
            labels: {
              function_name: metadata.functionName || 'unknown',
              region: 'us-central1'
            }
          },
          labels: {
            event_type: event,
            service: metadata.service || 'etl-system',
            org: metadata.org || 'unknown',
            file_name: metadata.fileName || 'unknown'
          }
        },
        {
          timestamp: new Date().toISOString(),
          event,
          ...metadata
        }
      );

      await this.log.write(entry);
    } catch (error) {
      console.error('[StructuredLogger] Error writing log:', error);
      // No lanzar error para evitar interrumpir el flujo principal
    }
  }

  /**
   * Registra un evento de inicio de ETL
   */
  async logETLStarted(fileName, sheetName, org, persona = 'unknown') {
    await this.logEvent('ETL_STARTED', 'INFO', {
      fileName,
      sheetName,
      org,
      persona,
      message: `Iniciando procesamiento de ${fileName}`
    });
  }

  /**
   * Registra progreso del procesamiento
   */
  async logETLProcessing(fileName, progress, recordsProcessed = 0) {
    await this.logEvent('ETL_PROCESSING', 'INFO', {
      fileName,
      progress,
      recordsProcessed,
      message: `Procesando ${fileName} - ${progress}`
    });
  }

  /**
   * Registra finalización exitosa
   */
  async logETLCompleted(fileName, duration, recordsProcessed, details = {}) {
    await this.logEvent('ETL_COMPLETED', 'INFO', {
      fileName,
      duration,
      recordsProcessed,
      success: true,
      ...details,
      message: `Completado: ${fileName} - ${recordsProcessed} registros en ${duration}`
    });
  }

  /**
   * Registra error en el procesamiento
   */
  async logETLFailed(fileName, error, details = {}) {
    await this.logEvent('ETL_FAILED', 'ERROR', {
      fileName,
      error: error.message || error,
      stack: error.stack,
      success: false,
      ...details,
      message: `Error procesando ${fileName}: ${error.message || error}`
    });
  }

  /**
   * Registra inicio de reconciliación bancaria
   */
  async logReconciliationStarted(org, dateRange) {
    await this.logEvent('RECONCILIATION_STARTED', 'INFO', {
      org,
      dateRange,
      message: `Iniciando reconciliación bancaria para ${org}`
    });
  }

  /**
   * Registra finalización de reconciliación
   */
  async logReconciliationCompleted(org, matched, unmatched, duration) {
    await this.logEvent('RECONCILIATION_COMPLETED', 'INFO', {
      org,
      matched,
      unmatched,
      duration,
      message: `Reconciliación completada: ${matched} coincidencias, ${unmatched} sin coincidencia`
    });
  }

  /**
   * Registra carga de archivo
   */
  async logFileUploaded(fileName, fileSize, fileType, driveUrl = null) {
    await this.logEvent('FILE_UPLOADED', 'INFO', {
      fileName,
      fileSize,
      fileType,
      driveUrl,
      message: `Archivo cargado: ${fileName} (${fileSize} bytes)`
    });
  }

  /**
   * Registra eventos del sistema
   */
  async logSystemEvent(eventName, severity = 'INFO', details = {}) {
    await this.logEvent(eventName, severity, {
      ...details,
      message: details.message || eventName
    });
  }
}

module.exports = StructuredLogger;
