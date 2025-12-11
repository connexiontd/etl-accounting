/**
 * Clasificador Automático de Operaciones Bancarias
 * Se ejecuta diariamente a las 23:59 para clasificar transacciones del día
 */

const CLOUD_FUNCTION_URL = 'https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL';

/**
 * Crea el menú personalizado al abrir la hoja
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('🏦 Clasificador Bancario')
    .addItem('📊 Clasificar transacciones de hoy', 'clasificarHoy')
    .addItem('📅 Clasificar fecha específica...', 'clasificarFechaEspecifica')
    .addItem('⚙️ Configurar trigger automático', 'configurarTriggerAutomatico')
    .addToUi();
}

/**
 * Clasifica las transacciones bancarias de hoy
 */
function clasificarHoy() {
  const hoy = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  clasificarTransaccionesBanco(hoy);
}

/**
 * Muestra diálogo para clasificar fecha específica
 */
function clasificarFechaEspecifica() {
  const ui = SpreadsheetApp.getUi();
  const response = ui.prompt(
    'Clasificar fecha específica',
    'Ingresa la fecha en formato YYYY-MM-DD (ej: 2025-11-20):',
    ui.ButtonSet.OK_CANCEL
  );

  if (response.getSelectedButton() === ui.Button.OK) {
    const fecha = response.getResponseText();

    // Validar formato de fecha
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      ui.alert('Error', 'Formato de fecha inválido. Use YYYY-MM-DD', ui.ButtonSet.OK);
      return;
    }

    clasificarTransaccionesBanco(fecha);
  }
}

/**
 * Función principal que llama al Cloud Function para clasificar
 */
function clasificarTransaccionesBanco(fecha) {
  const ui = SpreadsheetApp.getUi();

  try {
    Logger.log(`Iniciando clasificación para fecha: ${fecha}`);

    // Mostrar mensaje de inicio
    ui.alert('Clasificación iniciada', `Clasificando transacciones del ${fecha}...`, ui.ButtonSet.OK);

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

    Logger.log('Respuesta de Cloud Function:', result);

    if (response.getResponseCode() === 200 && result.success) {
      const mensaje = `✅ Clasificación completada exitosamente

Fecha: ${fecha}
Total transacciones: ${result.total}
Clasificadas: ${result.classified}
Errores: ${result.errors}

La columna "Tipo_OPB" ha sido actualizada.`;

      ui.alert('✅ Clasificación exitosa', mensaje, ui.ButtonSet.OK);
    } else {
      throw new Error(result.error || 'Error desconocido');
    }

  } catch (error) {
    Logger.log('Error en clasificación:', error);
    ui.alert(
      '❌ Error',
      `No se pudo completar la clasificación:\n\n${error.message}`,
      ui.ButtonSet.OK
    );
  }
}

/**
 * Función que se ejecuta automáticamente (configurada con trigger)
 */
function clasificacionAutomaticaDiaria() {
  const ayer = new Date();
  ayer.setDate(ayer.getDate() - 1); // Clasificar el día anterior
  const fecha = Utilities.formatDate(ayer, Session.getScriptTimeZone(), 'yyyy-MM-dd');

  try {
    Logger.log(`[AUTO] Iniciando clasificación automática para: ${fecha}`);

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
      Logger.log(`[AUTO] Clasificación exitosa: ${result.classified}/${result.total} transacciones`);

      // Enviar email de confirmación (opcional)
      enviarEmailConfirmacion(fecha, result);
    } else {
      throw new Error(result.error || 'Error desconocido');
    }

  } catch (error) {
    Logger.log(`[AUTO] Error en clasificación automática: ${error.message}`);

    // Enviar email de error
    enviarEmailError(fecha, error.message);
  }
}

/**
 * Envía email de confirmación (opcional)
 */
function enviarEmailConfirmacion(fecha, result) {
  const email = Session.getActiveUser().getEmail();

  const subject = `✅ Clasificación bancaria completada - ${fecha}`;
  const body = `La clasificación automática de operaciones bancarias se completó exitosamente.

Fecha: ${fecha}
Total transacciones: ${result.total}
Clasificadas: ${result.classified}
Errores: ${result.errors}

Este es un mensaje automático generado por el Clasificador Bancario.`;

  try {
    MailApp.sendEmail(email, subject, body);
    Logger.log(`Email de confirmación enviado a: ${email}`);
  } catch (e) {
    Logger.log(`No se pudo enviar email: ${e.message}`);
  }
}

/**
 * Envía email de error
 */
function enviarEmailError(fecha, errorMsg) {
  const email = Session.getActiveUser().getEmail();

  const subject = `❌ Error en clasificación bancaria - ${fecha}`;
  const body = `Hubo un error en la clasificación automática de operaciones bancarias.

Fecha: ${fecha}
Error: ${errorMsg}

Por favor revisa los logs y ejecuta la clasificación manualmente si es necesario.`;

  try {
    MailApp.sendEmail(email, subject, body);
    Logger.log(`Email de error enviado a: ${email}`);
  } catch (e) {
    Logger.log(`No se pudo enviar email de error: ${e.message}`);
  }
}

/**
 * Configura el trigger automático para ejecutar a las 23:59
 */
function configurarTriggerAutomatico() {
  const ui = SpreadsheetApp.getUi();

  try {
    // Eliminar triggers existentes de esta función
    const triggers = ScriptApp.getProjectTriggers();
    for (const trigger of triggers) {
      if (trigger.getHandlerFunction() === 'clasificacionAutomaticaDiaria') {
        ScriptApp.deleteTrigger(trigger);
      }
    }

    // Crear nuevo trigger para las 23:59
    ScriptApp.newTrigger('clasificacionAutomaticaDiaria')
      .timeBased()
      .atHour(23)
      .nearMinute(59)
      .everyDays(1)
      .create();

    ui.alert(
      '✅ Trigger configurado',
      'La clasificación automática se ejecutará todos los días a las 23:59.\n\nClasificará las transacciones del día anterior.',
      ui.ButtonSet.OK
    );

    Logger.log('Trigger automático configurado exitosamente');

  } catch (error) {
    Logger.log('Error configurando trigger:', error);
    ui.alert(
      '❌ Error',
      `No se pudo configurar el trigger automático:\n\n${error.message}`,
      ui.ButtonSet.OK
    );
  }
}

/**
 * Elimina todos los triggers automáticos
 */
function eliminarTriggersAutomaticos() {
  const triggers = ScriptApp.getProjectTriggers();
  let count = 0;

  for (const trigger of triggers) {
    if (trigger.getHandlerFunction() === 'clasificacionAutomaticaDiaria') {
      ScriptApp.deleteTrigger(trigger);
      count++;
    }
  }

  Logger.log(`${count} trigger(s) eliminado(s)`);
  return count;
}
