/**
 * Convertidor simple de archivos a texto para Claude
 * CSV y Excel → Texto que Claude puede leer
 */

const XLSX = require('xlsx');
const logger = require('../utils/logger');

class FileConverter {

  /**
   * Convierte CSV a texto legible
   * Claude puede leerlo directamente como está
   */
  convertCSVToText(csvContent) {
    // CSV ya ES texto, solo lo retornamos
    logger.info('CSV convertido a texto (ya es texto)');
    return csvContent;
  }

  /**
   * Convierte Excel (XLS/XLSX) a texto CSV
   * Luego Claude lo puede leer
   */
  convertExcelToText(excelBuffer) {
    try {
      // Leer el archivo Excel
      const workbook = XLSX.read(excelBuffer, { type: 'buffer' });

      // Obtener la primera hoja
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];

      // Convertir a CSV (texto)
      const csvText = XLSX.utils.sheet_to_csv(worksheet);

      logger.info('Excel convertido a CSV', {
        sheet: firstSheetName,
        length: csvText.length
      });

      return csvText;
    } catch (error) {
      logger.error('Error convirtiendo Excel a texto', error);
      throw error;
    }
  }

  /**
   * Convierte Excel a JSON (alternativa)
   * Para cuando queremos estructura más clara
   */
  convertExcelToJSON(excelBuffer) {
    try {
      const workbook = XLSX.read(excelBuffer, { type: 'buffer' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];

      // Convertir a JSON
      const jsonData = XLSX.utils.sheet_to_json(worksheet);

      // Convertir JSON a texto legible
      const textData = JSON.stringify(jsonData, null, 2);

      logger.info('Excel convertido a JSON', {
        sheet: firstSheetName,
        rows: jsonData.length
      });

      return textData;
    } catch (error) {
      logger.error('Error convirtiendo Excel a JSON', error);
      throw error;
    }
  }

  /**
   * Función principal: detecta y convierte cualquier formato a texto
   */
  async convertToText(fileBuffer, fileName) {
    const ext = fileName.toLowerCase().split('.').pop();

    switch(ext) {
      case 'csv':
        return this.convertCSVToText(fileBuffer.toString('utf-8'));

      case 'xls':
      case 'xlsx':
        return this.convertExcelToText(fileBuffer);

      default:
        throw new Error(`Formato no soportado: ${ext}`);
    }
  }
}

// Export singleton
const fileConverter = new FileConverter();

module.exports = fileConverter;
