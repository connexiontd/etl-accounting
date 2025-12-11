/**
 * Corrector de Formatos en Google Sheets
 * Convierte fechas numéricas de Excel a formato yyyy-MM-dd
 * y corrige otros problemas de formato comunes
 */

/**
 * Agrega opciones al menú personalizado
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('🔧 Corrector de Formatos')
    .addItem('📅 Corregir fechas en BANCO', 'corregirFechasBanco')
    .addItem('📅 Corregir fechas en POS', 'corregirFechasPOS')
    .addItem('📅 Corregir fechas en VENTA', 'corregirFechasVenta')
    .addItem('📅 Corregir fechas en TRANSACCIONES', 'corregirFechasTransacciones')
    .addSeparator()
    .addItem('🔄 Corregir todas las hojas', 'corregirTodasLasHojas')
    .addSeparator()
    .addItem('💰 Corregir formatos de montos', 'corregirFormatosMontos')
    .addToUi();
}

/**
 * Convierte número de serie de Excel a fecha yyyy-MM-dd
 * Excel almacena fechas como número de días desde 1900-01-01
 */
function convertirNumeroAFecha(numeroSerie) {
  if (typeof numeroSerie !== 'number') {
    return numeroSerie; // No es un número, devolver tal cual
  }

  // Números muy grandes o muy pequeños probablemente no son fechas
  if (numeroSerie < 1 || numeroSerie > 100000) {
    return numeroSerie;
  }

  try {
    // Excel fecha base es 1899-12-30 (bug histórico de Excel)
    const fechaBase = new Date(1899, 11, 30);
    const milisegundosPorDia = 24 * 60 * 60 * 1000;
    const fechaResultado = new Date(fechaBase.getTime() + numeroSerie * milisegundosPorDia);

    // Verificar que la fecha sea razonable (entre 2020 y 2030)
    const anio = fechaResultado.getFullYear();
    if (anio < 2020 || anio > 2030) {
      return numeroSerie; // No parece una fecha válida
    }

    return Utilities.formatDate(fechaResultado, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  } catch (e) {
    Logger.log(`Error convirtiendo ${numeroSerie}: ${e.message}`);
    return numeroSerie;
  }
}

/**
 * Normaliza formato de fecha
 */
function normalizarFecha(valor) {
  if (!valor) return valor;

  // Si es un número (formato de Excel)
  if (typeof valor === 'number') {
    return convertirNumeroAFecha(valor);
  }

  // Si es un objeto Date
  if (valor instanceof Date) {
    return Utilities.formatDate(valor, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }

  // Si es string, intentar parsear
  if (typeof valor === 'string') {
    const valorTrim = valor.trim();

    // Ya está en formato correcto
    if (/^\d{4}-\d{2}-\d{2}$/.test(valorTrim)) {
      return valorTrim;
    }

    // Intentar parsear otros formatos comunes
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
function corregirFechasEnHoja(nombreHoja, columnaFecha) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = ss.getSheetByName(nombreHoja);

  if (!hoja) {
    Logger.log(`Hoja ${nombreHoja} no encontrada`);
    return { corregidas: 0, error: `Hoja ${nombreHoja} no encontrada` };
  }

  const ui = SpreadsheetApp.getUi();

  try {
    const dataRange = hoja.getDataRange();
    const valores = dataRange.getValues();

    if (valores.length <= 1) {
      ui.alert('Sin datos', `La hoja ${nombreHoja} no tiene datos para corregir.`, ui.ButtonSet.OK);
      return { corregidas: 0 };
    }

    // Encontrar índice de columna FECHA
    const headers = valores[0];
    let columnaIndex = headers.findIndex(h =>
      h && (h.toString().toUpperCase() === 'FECHA' || h.toString().toUpperCase() === 'MT')
    );

    if (columnaIndex === -1) {
      columnaIndex = 0; // Si no encuentra, asumir primera columna
    }

    let corregidas = 0;
    const cambios = [];

    // Empezar desde fila 2 (índice 1) para saltar headers
    for (let i = 1; i < valores.length; i++) {
      const valorOriginal = valores[i][columnaIndex];
      const valorCorregido = normalizarFecha(valorOriginal);

      if (valorOriginal !== valorCorregido) {
        valores[i][columnaIndex] = valorCorregido;
        corregidas++;
        cambios.push({
          fila: i + 1,
          original: valorOriginal,
          corregido: valorCorregido
        });
      }
    }

    if (corregidas > 0) {
      // Escribir cambios
      dataRange.setValues(valores);

      // Log de cambios
      Logger.log(`${nombreHoja}: ${corregidas} fechas corregidas`);
      cambios.slice(0, 5).forEach(c => {
        Logger.log(`  Fila ${c.fila}: ${c.original} -> ${c.corregido}`);
      });
      if (cambios.length > 5) {
        Logger.log(`  ... y ${cambios.length - 5} más`);
      }

      ui.alert(
        '✅ Corrección completada',
        `Se corrigieron ${corregidas} fechas en la hoja ${nombreHoja}.`,
        ui.ButtonSet.OK
      );
    } else {
      ui.alert(
        'ℹ️ Sin cambios',
        `No se encontraron fechas para corregir en ${nombreHoja}.`,
        ui.ButtonSet.OK
      );
    }

    return { corregidas, cambios };

  } catch (error) {
    Logger.log(`Error corrigiendo fechas en ${nombreHoja}:`, error);
    ui.alert(
      '❌ Error',
      `Error corrigiendo fechas en ${nombreHoja}:\n\n${error.message}`,
      ui.ButtonSet.OK
    );
    return { corregidas: 0, error: error.message };
  }
}

/**
 * Funciones específicas por hoja
 */
function corregirFechasBanco() {
  corregirFechasEnHoja('BANCO', 'FECHA');
}

function corregirFechasPOS() {
  corregirFechasEnHoja('POS', 'FECHA');
}

function corregirFechasVenta() {
  corregirFechasEnHoja('VENTA', 'FECHA');
}

function corregirFechasTransacciones() {
  corregirFechasEnHoja('TRANSACCIONES', 'FECHA');
}

/**
 * Corrige fechas en todas las hojas principales
 */
function corregirTodasLasHojas() {
  const ui = SpreadsheetApp.getUi();

  const response = ui.alert(
    'Confirmar corrección',
    '¿Deseas corregir las fechas en TODAS las hojas (BANCO, POS, VENTA, TRANSACCIONES)?',
    ui.ButtonSet.YES_NO
  );

  if (response !== ui.Button.YES) {
    return;
  }

  Logger.log('Iniciando corrección de todas las hojas...');

  const hojas = ['BANCO', 'POS', 'VENTA', 'TRANSACCIONES'];
  let totalCorregidas = 0;

  for (const hoja of hojas) {
    const resultado = corregirFechasEnHoja(hoja, 'FECHA');
    if (resultado.corregidas) {
      totalCorregidas += resultado.corregidas;
    }
  }

  ui.alert(
    '✅ Corrección completa',
    `Se corrigieron ${totalCorregidas} fechas en total.\n\nRevisa los logs para más detalles.`,
    ui.ButtonSet.OK
  );

  Logger.log(`Corrección completa: ${totalCorregidas} fechas corregidas en total`);
}

/**
 * Corrige formatos de montos (elimina caracteres no numéricos, normaliza decimales)
 */
function corregirFormatosMontos() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const response = ui.alert(
    'Corregir montos',
    'Esto normalizará los formatos de montos en todas las columnas de montos.\n\n¿Continuar?',
    ui.ButtonSet.YES_NO
  );

  if (response !== ui.Button.YES) {
    return;
  }

  try {
    const hojas = ['BANCO', 'POS', 'VENTA', 'TRANSACCIONES'];
    let totalCorregidos = 0;

    for (const nombreHoja of hojas) {
      const hoja = ss.getSheetByName(nombreHoja);
      if (!hoja) continue;

      const dataRange = hoja.getDataRange();
      const valores = dataRange.getValues();

      if (valores.length <= 1) continue;

      const headers = valores[0];

      // Encontrar columnas de montos
      const columnasMontos = [];
      headers.forEach((header, index) => {
        const headerStr = header.toString().toUpperCase();
        if (headerStr.includes('MONTO') || headerStr.includes('PRECIO') || headerStr.includes('TOTAL')) {
          columnasMontos.push(index);
        }
      });

      if (columnasMontos.length === 0) continue;

      let corregidos = 0;

      // Corregir cada fila
      for (let i = 1; i < valores.length; i++) {
        for (const colIndex of columnasMontos) {
          const valorOriginal = valores[i][colIndex];

          if (typeof valorOriginal === 'string') {
            // Eliminar caracteres no numéricos excepto punto y coma
            let valorLimpio = valorOriginal.replace(/[^\d.,-]/g, '');

            // Reemplazar coma por punto si es separador decimal
            if (valorLimpio.includes(',') && !valorLimpio.includes('.')) {
              valorLimpio = valorLimpio.replace(',', '.');
            }

            const numero = parseFloat(valorLimpio);

            if (!isNaN(numero) && numero !== parseFloat(valorOriginal)) {
              valores[i][colIndex] = numero;
              corregidos++;
            }
          }
        }
      }

      if (corregidos > 0) {
        dataRange.setValues(valores);
        totalCorregidos += corregidos;
        Logger.log(`${nombreHoja}: ${corregidos} montos corregidos`);
      }
    }

    if (totalCorregidos > 0) {
      ui.alert(
        '✅ Montos corregidos',
        `Se corrigieron ${totalCorregidos} valores de montos.`,
        ui.ButtonSet.OK
      );
    } else {
      ui.alert(
        'ℹ️ Sin cambios',
        'No se encontraron montos para corregir.',
        ui.ButtonSet.OK
      );
    }

  } catch (error) {
    Logger.log('Error corrigiendo montos:', error);
    ui.alert(
      '❌ Error',
      `Error corrigiendo montos:\n\n${error.message}`,
      ui.ButtonSet.OK
    );
  }
}

/**
 * Test de conversión de fechas
 */
function testConversionFechas() {
  const testValues = [
    45976,  // Número de Excel
    '2025-11-20',  // Ya correcto
    new Date(2025, 10, 20),  // Objeto Date
    '20/11/2025',  // Formato diferente
    'texto',  // No fecha
    null,
    undefined
  ];

  Logger.log('=== Test de conversión de fechas ===');
  testValues.forEach(val => {
    const resultado = normalizarFecha(val);
    Logger.log(`${val} (${typeof val}) -> ${resultado}`);
  });
}
