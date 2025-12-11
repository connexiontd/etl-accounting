/**
 * Corrector de Formatos - Versión Simple
 * Se ejecuta automáticamente con trigger basado en tiempo (6am diario)
 */

/**
 * Convierte número de serie de Excel a fecha yyyy-MM-dd
 */
function convertirNumeroAFecha(numeroSerie) {
  if (typeof numeroSerie !== 'number' || numeroSerie < 1 || numeroSerie > 100000) {
    return numeroSerie;
  }

  try {
    const fechaBase = new Date(1899, 11, 30);
    const milisegundosPorDia = 24 * 60 * 60 * 1000;
    const fechaResultado = new Date(fechaBase.getTime() + numeroSerie * milisegundosPorDia);

    const anio = fechaResultado.getFullYear();
    if (anio < 2020 || anio > 2030) {
      return numeroSerie;
    }

    return Utilities.formatDate(fechaResultado, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  } catch (e) {
    return numeroSerie;
  }
}

/**
 * Normaliza formato de fecha
 */
function normalizarFecha(valor) {
  if (!valor) return valor;

  if (typeof valor === 'number') {
    return convertirNumeroAFecha(valor);
  }

  if (valor instanceof Date) {
    return Utilities.formatDate(valor, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }

  if (typeof valor === 'string') {
    const valorTrim = valor.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(valorTrim)) {
      return valorTrim;
    }

    try {
      const fecha = new Date(valorTrim);
      if (!isNaN(fecha.getTime())) {
        return Utilities.formatDate(fecha, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      }
    } catch (e) {
      // No se pudo parsear
    }
  }

  return valor;
}

/**
 * Corrige fechas en una hoja específica
 */
function corregirFechasEnHoja(nombreHoja) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = ss.getSheetByName(nombreHoja);

  if (!hoja) {
    Logger.log(`Hoja ${nombreHoja} no encontrada`);
    return 0;
  }

  const dataRange = hoja.getDataRange();
  const valores = dataRange.getValues();

  if (valores.length <= 1) {
    Logger.log(`${nombreHoja}: Sin datos`);
    return 0;
  }

  const headers = valores[0];
  let columnaIndex = headers.findIndex(h =>
    h && (h.toString().toUpperCase() === 'FECHA' || h.toString().toUpperCase() === 'MT')
  );

  if (columnaIndex === -1) {
    columnaIndex = 0;
  }

  let corregidas = 0;

  for (let i = 1; i < valores.length; i++) {
    const valorOriginal = valores[i][columnaIndex];
    const valorCorregido = normalizarFecha(valorOriginal);

    if (valorOriginal !== valorCorregido) {
      valores[i][columnaIndex] = valorCorregido;
      corregidas++;
    }
  }

  if (corregidas > 0) {
    dataRange.setValues(valores);
    Logger.log(`${nombreHoja}: ${corregidas} fechas corregidas`);
  }

  return corregidas;
}

/**
 * Función principal que se ejecuta automáticamente (trigger de tiempo)
 * Corrige formatos de fechas en todas las hojas cada día a las 6am
 */
function corregirFormatosDiario() {
  try {
    Logger.log('Iniciando corrección automática de fechas...');

    const hojas = ['BANCO', 'POS', 'VENTA', 'TRANSACCIONES'];
    let totalCorregidas = 0;
    const detalles = [];

    for (const hoja of hojas) {
      const corregidas = corregirFechasEnHoja(hoja);
      totalCorregidas += corregidas;
      if (corregidas > 0) {
        detalles.push(`${hoja}: ${corregidas} fechas`);
      }
    }

    Logger.log(`✅ Total: ${totalCorregidas} fechas corregidas`);

    // Enviar notificación por email
    enviarNotificacion(totalCorregidas, detalles, false);

  } catch (error) {
    Logger.log(`❌ Error: ${error.message}`);
    enviarNotificacion(0, [], error.message);
  }
}

/**
 * Envía notificación por email (opcional)
 */
function enviarNotificacion(totalCorregidas, detalles, error) {
  try {
    const email = Session.getActiveUser().getEmail();
    const fecha = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');

    if (error) {
      const subject = `❌ Error en corrector de formatos - ${fecha}`;
      const body = `Error en la corrección automática:\n\nFecha: ${fecha}\nError: ${error}`;
      MailApp.sendEmail(email, subject, body);
    } else {
      const subject = `✅ Corrector de formatos completado - ${fecha}`;
      const detalleTexto = detalles.length > 0 ? `\n\nDetalles:\n${detalles.join('\n')}` : '\n\nNo se encontraron fechas para corregir.';
      const body = `Corrección exitosa:\n\nFecha: ${fecha}\nTotal corregidas: ${totalCorregidas}${detalleTexto}`;
      MailApp.sendEmail(email, subject, body);
    }
  } catch (e) {
    Logger.log(`No se pudo enviar email: ${e.message}`);
  }
}

/**
 * Configurar trigger automático (ejecutar una sola vez manualmente)
 * Se ejecutará todos los días a las 6:00 AM
 */
function configurarTrigger() {
  // Eliminar triggers existentes
  const triggers = ScriptApp.getProjectTriggers();
  for (const trigger of triggers) {
    if (trigger.getHandlerFunction() === 'corregirFormatosDiario') {
      ScriptApp.deleteTrigger(trigger);
    }
  }

  // Crear nuevo trigger para las 6:00 AM
  ScriptApp.newTrigger('corregirFormatosDiario')
    .timeBased()
    .atHour(6)
    .everyDays(1)
    .create();

  Logger.log('✅ Trigger configurado para ejecutar diariamente a las 6:00 AM');
}

/**
 * Corrige fechas en todas las hojas principales
 * Versión manual (por si se necesita ejecutar fuera del horario)
 */
function corregirTodasLasFechas() {
  Logger.log('Iniciando corrección manual de fechas...');

  const hojas = ['BANCO', 'POS', 'VENTA', 'TRANSACCIONES'];
  let totalCorregidas = 0;

  for (const hoja of hojas) {
    const corregidas = corregirFechasEnHoja(hoja);
    totalCorregidas += corregidas;
  }

  Logger.log(`✅ Total: ${totalCorregidas} fechas corregidas`);
  return totalCorregidas;
}

/**
 * Corrige solo la hoja BANCO
 */
function corregirFechasBanco() {
  Logger.log('Corrigiendo fechas en BANCO...');
  const corregidas = corregirFechasEnHoja('BANCO');
  Logger.log(`✅ ${corregidas} fechas corregidas en BANCO`);
  return corregidas;
}
