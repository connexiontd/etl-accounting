/**
 * Parser para Documentos Estructurados del Sistema
 * Extrae transacciones de documentos ya categorizados sin necesitar Claude
 */

const XLSX = require('xlsx');
const logger = require('../utils/logger');
const normalizer = require('../utils/normalizer');
const documentDetector = require('../utils/documentDetector');

class SystemDocumentParser {
  /**
   * Parsea un documento del sistema y extrae transacciones
   * @param {Buffer} fileBuffer - Buffer del archivo
   * @param {string} fileName - Nombre del archivo
   * @returns {Object} { transactions, categories, stats }
   */
  async parseDocument(fileBuffer, fileName) {
    try {
      logger.info('Parseando documento del sistema', { fileName });

      // Leer archivo Excel
      const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];

      // Convertir a array de arrays
      const data = XLSX.utils.sheet_to_json(worksheet, {
        header: 1,
        defval: '',
        raw: false
      });

      logger.info('Archivo Excel leído', {
        sheets: workbook.SheetNames.length,
        rows: data.length
      });

      // Extraer transacciones
      const result = this.extractTransactions(data, fileName);

      logger.success('Documento del sistema parseado', {
        transactions: result.transactions.length,
        categories: result.categories.length
      });

      return result;

    } catch (error) {
      logger.error('Error parseando documento del sistema', error, { fileName });
      throw error;
    }
  }

  /**
   * Extrae transacciones del array de datos
   */
  extractTransactions(data, fileName) {
    const transactions = [];
    const categories = [];
    let currentCategory = null;
    let headerRow = null;

    // Buscar la fila de encabezados
    for (let i = 0; i < Math.min(10, data.length); i++) {
      const row = data[i];
      const rowText = row.join(' ').toUpperCase();

      if (rowText.includes('FECHA') && rowText.includes('TIPO') && rowText.includes('BENEFICIARIO')) {
        headerRow = i;
        logger.info('Fila de encabezados encontrada', { row: i + 1 });
        break;
      }
    }

    if (headerRow === null) {
      logger.warning('No se encontró fila de encabezados, usando detección automática');
      headerRow = 0;
    }

    // Procesar filas
    for (let i = headerRow + 1; i < data.length; i++) {
      const row = data[i];

      // Saltar filas vacías
      if (!row || row.length === 0 || row.every(cell => !cell)) {
        continue;
      }

      const firstCell = row[0] ? row[0].toString().trim() : '';

      // Detectar línea de categoría: "006 - GASTOS ORGANISMOS PUBLICOS"
      const categoryMatch = firstCell.match(/^([A-Z0-9]{2,4})\s*-\s*(.+)$/);
      if (categoryMatch) {
        const [, code, description] = categoryMatch;
        currentCategory = {
          code: code.trim(),
          description: description.trim()
        };
        categories.push(currentCategory);
        logger.info('Categoría encontrada', currentCategory);
        continue;
      }

      // Detectar línea de total (saltar)
      if (firstCell.toUpperCase().includes('TOTAL')) {
        continue;
      }

      // Intentar parsear como transacción
      const transaction = this.parseTransactionRow(row, currentCategory);
      if (transaction) {
        transactions.push(transaction);
      }
    }

    return {
      transactions,
      categories,
      stats: {
        totalRows: data.length,
        transactionsFound: transactions.length,
        categoriesFound: categories.length
      }
    };
  }

  /**
   * Parsea una fila como transacción
   */
  parseTransactionRow(row, currentCategory) {
    try {
      // Formato esperado: [Fecha, Tipo, Nro.Doc, Beneficiario, Débito, Crédito]
      // O: [Fecha, Tipo, Nro.Doc, Beneficiario, Monto]

      if (row.length < 4) {
        return null;
      }

      const fecha = row[0] ? row[0].toString().trim() : '';
      const tipo = row[1] ? row[1].toString().trim() : '';
      const documento = row[2] ? row[2].toString().trim() : '';
      const beneficiario = row[3] ? row[3].toString().trim() : '';

      // Validar que al menos tenga fecha y beneficiario
      if (!fecha || !beneficiario) {
        return null;
      }

      // Validar que fecha sea válida (número o fecha)
      const fechaNormalizada = normalizer.normalizeDate(fecha);
      if (!fechaNormalizada) {
        return null; // No es una fila de transacción
      }

      // Monto puede estar en diferentes columnas según el formato
      // Buscar en columnas 4, 5, 6, 7 (débito/crédito)
      let monto = 0;
      for (let colIndex = 4; colIndex < Math.min(8, row.length); colIndex++) {
        if (row[colIndex]) {
          const amount = normalizer.normalizeAmount(row[colIndex]);
          if (amount && amount > 0) {
            monto = amount;
            break;
          }
        }
      }

      if (monto === 0) {
        return null; // Sin monto válido
      }

      // Construir transacción
      const transaction = {
        fecha: fechaNormalizada,
        codOp: tipo.toUpperCase(),
        tipoOpCod: currentCategory ? currentCategory.code : '',
        tipoOp: currentCategory ? currentCategory.description : '',
        documento: normalizer.normalizeReference(documento),
        beneficiario: normalizer.normalizeBeneficiario(beneficiario),
        monto: monto,
        // Campos opcionales
        orden: '',
        cc: ''
      };

      return transaction;

    } catch (error) {
      logger.error('Error parseando fila de transacción', error, { row });
      return null;
    }
  }

  /**
   * Convierte transacciones parseadas a formato estándar para procesamiento
   */
  convertToStandardFormat(parsedTransactions) {
    return parsedTransactions.map(tx => ({
      fecha: tx.fecha,
      descripcion: tx.beneficiario,
      monto: tx.monto,
      tipo: 'EGRESO', // Documentos de gastos son siempre egresos
      // Campos específicos de transacciones
      codOp: tx.codOp,
      tipoOpCod: tx.tipoOpCod,
      tipoOp: tx.tipoOp,
      documento: tx.documento,
      beneficiario: tx.beneficiario,
      orden: tx.orden,
      cc: tx.cc
    }));
  }
}

// Export singleton
const systemDocumentParser = new SystemDocumentParser();

module.exports = systemDocumentParser;
