/**
 * Clasificador Automático de Operaciones Bancarias - Versión Simple
 * Se ejecuta automáticamente con trigger basado en tiempo
 */

const CLOUD_FUNCTION_URL = 'https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL';

/**
 * Función principal que se ejecuta automáticamente (trigger de tiempo)
 * Clasifica transacciones del día anterior
 */
function clasificarTransaccionesDiario() {
  const ayer = new Date();
  ayer.setDate(ayer.getDate() - 1);
  const fecha = Utilities.formatDate(ayer, Session.getScriptTimeZone(), 'yyyy-MM-dd');

  try {
    Logger.log(`Iniciando clasificación automática para: ${fecha}`);

    const payload = {
      tipo: 'CLASIFICAR_BANCO',
      fecha: fecha
    };

    const options = {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    };

    const response = UrlFetchApp.fetch(CLOUD_FUNCTION_URL, options);
    const result = JSON.parse(response.getContentText());

    if (response.getResponseCode() === 200 && result.success) {
      Logger.log(`✅ Clasificación exitosa: ${result.classified}/${result.total} transacciones`);
      Logger.log(`Errores: ${result.errors}`);
      if (result.stats) {
        Logger.log(`Desde KB: ${result.stats.fromKB}, Desde Claude: ${result.stats.fromClaude}, Nuevos patrones: ${result.stats.newPatterns}`);
      }

      // Enviar email de confirmación
      enviarNotificacion(fecha, result, false);
    } else {
      throw new Error(result.error || 'Error desconocido');
    }

  } catch (error) {
    Logger.log(`❌ Error: ${error.message}`);

    // Enviar email de error
    enviarNotificacion(fecha, null, error.message);
  }
}

/**
 * Envía notificación por email (opcional)
 */
function enviarNotificacion(fecha, result, error) {
  try {
    const email = Session.getActiveUser().getEmail();

    if (error) {
      const subject = `❌ Error en clasificación bancaria - ${fecha}`;
      const body = `Error en la clasificación automática:\n\nFecha: ${fecha}\nError: ${error}`;
      MailApp.sendEmail(email, subject, body);
    } else {
      const subject = `✅ Clasificación bancaria completada - ${fecha}`;
      let body = `Clasificación exitosa:\n\nFecha: ${fecha}\nTotal: ${result.total}\nClasificadas: ${result.classified}\nErrores: ${result.errors}`;

      // Añadir estadísticas del KB si están disponibles
      if (result.stats) {
        body += `\n\n📊 Estadísticas:\n`;
        body += `- Desde Knowledge Base: ${result.stats.fromKB}\n`;
        body += `- Desde Claude AI: ${result.stats.fromClaude}\n`;
        body += `- Movimientos Internos: ${result.stats.movInternos}\n`;
        body += `- Nuevos patrones aprendidos: ${result.stats.newPatterns}`;
      }

      MailApp.sendEmail(email, subject, body);
    }
  } catch (e) {
    Logger.log(`No se pudo enviar email: ${e.message}`);
  }
}

/**
 * Configurar trigger automático (ejecutar una sola vez manualmente)
 * Se ejecutará todos los días a las 23:59
 */
function configurarTrigger() {
  // Eliminar triggers existentes
  const triggers = ScriptApp.getProjectTriggers();
  for (const trigger of triggers) {
    if (trigger.getHandlerFunction() === 'clasificarTransaccionesDiario') {
      ScriptApp.deleteTrigger(trigger);
    }
  }

  // Crear nuevo trigger para las 23:59
  ScriptApp.newTrigger('clasificarTransaccionesDiario')
    .timeBased()
    .atHour(23)
    .nearMinute(59)
    .everyDays(1)
    .create();

  Logger.log('✅ Trigger configurado para ejecutar diariamente a las 23:59');
}
