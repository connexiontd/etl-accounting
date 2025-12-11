/**
 * Función onOpen combinada - REEMPLAZA las dos funciones onOpen anteriores
 * Esta es la ÚNICA función onOpen que debe existir en el proyecto
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();

  // Menú del Clasificador Bancario
  ui.createMenu('🏦 Clasificador Bancario')
    .addItem('📊 Clasificar transacciones de hoy', 'clasificarHoy')
    .addItem('📅 Clasificar fecha específica...', 'clasificarFechaEspecifica')
    .addItem('⚙️ Configurar trigger automático', 'configurarTriggerAutomatico')
    .addToUi();

  // Menú del Corrector de Formatos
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
