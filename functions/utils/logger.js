/**
 * Sistema de logging con múltiples niveles y persistencia
 */

const { google } = require('googleapis');
const config = require('../config');

class Logger {
  constructor() {
    this.logs = [];
    this.executionId = null;
    this.trelloCardId = null;
  }

  setExecutionContext(executionId, trelloCardId) {
    this.executionId = executionId;
    this.trelloCardId = trelloCardId;
  }

  log(level, message, data = {}) {
    const logEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      executionId: this.executionId,
      trelloCardId: this.trelloCardId,
      ...data
    };

    this.logs.push(logEntry);

    // Console output con colores
    const colors = {
      INFO: '\x1b[36m',    // Cyan
      SUCCESS: '\x1b[32m', // Green
      WARNING: '\x1b[33m', // Yellow
      ERROR: '\x1b[31m',   // Red
      DEBUG: '\x1b[90m'    // Gray
    };

    const reset = '\x1b[0m';
    const color = colors[level] || '';

    console.log(`${color}[${level}]${reset} ${message}`, data);

    return logEntry;
  }

  info(message, data = {}) {
    return this.log('INFO', message, data);
  }

  success(message, data = {}) {
    return this.log('SUCCESS', message, data);
  }

  warning(message, data = {}) {
    return this.log('WARNING', message, data);
  }

  error(message, error = null, data = {}) {
    const errorData = {
      ...data,
      error: error ? {
        message: error.message,
        stack: error.stack,
        name: error.name
      } : null
    };
    return this.log('ERROR', message, errorData);
  }

  debug(message, data = {}) {
    if (process.env.DEBUG === 'true') {
      return this.log('DEBUG', message, data);
    }
  }

  /**
   * Guarda los logs en Google Drive
   */
  async saveLogs() {
    try {
      const auth = new google.auth.GoogleAuth({
        scopes: ['https://www.googleapis.com/auth/drive.file']
      });

      const drive = google.drive({ version: 'v3', auth });

      const logContent = JSON.stringify(this.logs, null, 2);
      const fileName = `log_${this.executionId}_${Date.now()}.json`;

      const fileMetadata = {
        name: fileName,
        parents: [config.LOG_FOLDER_ID],
        mimeType: 'application/json'
      };

      const media = {
        mimeType: 'application/json',
        body: logContent
      };

      const file = await drive.files.create({
        requestBody: fileMetadata,
        media: media,
        fields: 'id,name,webViewLink'
      });

      this.info('Logs guardados en Drive', {
        fileId: file.data.id,
        fileName: file.data.name,
        link: file.data.webViewLink
      });

      return file.data;
    } catch (error) {
      console.error('Error guardando logs:', error);
      throw error;
    }
  }

  /**
   * Obtiene un resumen de los logs por nivel
   */
  getSummary() {
    const summary = {
      total: this.logs.length,
      byLevel: {}
    };

    this.logs.forEach(log => {
      summary.byLevel[log.level] = (summary.byLevel[log.level] || 0) + 1;
    });

    return summary;
  }

  /**
   * Limpia los logs
   */
  clear() {
    this.logs = [];
  }
}

// Singleton instance
const logger = new Logger();

module.exports = logger;
