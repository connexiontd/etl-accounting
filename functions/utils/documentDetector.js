/**
 * Detector de Tipo de Documento
 * Identifica si un documento es del SISTEMA (ya categorizado) o EXTERNO (necesita categorización)
 */

const logger = require('./logger');

/**
 * Detecta el tipo de documento basándose en nombre y contenido
 * @param {string} fileName - Nombre del archivo
 * @param {string} textPreview - Vista previa del contenido (primeras líneas)
 * @returns {string} 'SISTEMA' o 'EXTERNO'
 */
function detectDocumentType(fileName, textPreview = '') {
  try {
    const fileNameUpper = fileName.toUpperCase();
    const contentUpper = textPreview.toUpperCase();

    logger.info('Detectando tipo de documento', { fileName });

    // Patrones de documentos del SISTEMA
    // NOTA: Solo documentos que YA vienen categorizados del sistema interno
    const sistemaPatterns = [
      // Nombres de archivo específicos del sistema
      'TRANSACCIONES POR CONCEPTOS',
      'REPORTE',
      'CONTPAQ',
      'SISTEMA',

      // Contenido característico del sistema interno
      'INVERSIONES VH',
      'TRANSACCIONES POR CONCEPTOS',
      'DESDE:',
      'HASTA:',
      'TIPO_OP',
      'COD_OP'
    ];

    // Patrones de documentos EXTERNOS
    const externoPatterns = [
      // Bancos
      'BANCRECER',
      'BANESCO',
      'BANCO UNIVERSAL',
      'ESTADO DE CUENTA',
      'EXTRACTO',
      'MOVIMIENTOS',

      // Patrones de extractos
      'SALDO ANTERIOR',
      'SALDO ACTUAL',
      'FECHA DE CORTE'
    ];

    // Verificar patrones de SISTEMA
    for (const pattern of sistemaPatterns) {
      if (fileNameUpper.includes(pattern) || contentUpper.includes(pattern)) {
        logger.info('Documento detectado como SISTEMA', {
          fileName,
          pattern
        });
        return 'SISTEMA';
      }
    }

    // Verificar patrones de EXTERNO
    for (const pattern of externoPatterns) {
      if (fileNameUpper.includes(pattern) || contentUpper.includes(pattern)) {
        logger.info('Documento detectado como EXTERNO', {
          fileName,
          pattern
        });
        return 'EXTERNO';
      }
    }

    // Por defecto, si no se puede determinar, considerar EXTERNO
    // (es más seguro que Claude categorice que asumir que ya está categorizado)
    logger.warning('No se pudo determinar tipo de documento, asumiendo EXTERNO', {
      fileName
    });
    return 'EXTERNO';

  } catch (error) {
    logger.error('Error detectando tipo de documento', error, { fileName });
    return 'EXTERNO'; // Default seguro
  }
}

/**
 * Analiza si un documento Excel/CSV tiene estructura de sistema
 * @param {Array} headers - Array de encabezados de la primera fila
 * @param {Array} sampleRows - Primeras filas de datos
 * @returns {boolean} true si es documento del sistema
 */
function hasSystemStructure(headers, sampleRows = []) {
  if (!headers || headers.length === 0) {
    return false;
  }

  const headersUpper = headers.map(h => h.toString().toUpperCase());

  // Headers característicos de documentos del sistema
  const systemHeaders = [
    'TIPO_OP',
    'COD_OP',
    'TIPO',
    'NRO. DOC',
    'BENEFICIARIO',
    'DÉBITO',
    'CRÉDITO'
  ];

  // Si tiene al menos 3 de estos headers, es sistema
  let matchCount = 0;
  for (const header of systemHeaders) {
    if (headersUpper.some(h => h.includes(header))) {
      matchCount++;
    }
  }

  const isSystem = matchCount >= 3;

  logger.info('Análisis de estructura', {
    headersCount: headers.length,
    systemHeadersFound: matchCount,
    isSystem
  });

  return isSystem;
}

/**
 * Detecta categorías en un documento del sistema
 * @param {string} textContent - Contenido completo del documento
 * @returns {Array} Array de categorías encontradas
 */
function extractCategories(textContent) {
  const categories = [];
  const lines = textContent.split('\n');

  // Patrón para líneas de categoría: "006 - GASTOS ORGANISMOS PUBLICOS"
  const categoryPattern = /^([A-Z0-9]{2,4})\s*-\s*(.+)$/;

  for (const line of lines) {
    const trimmed = line.trim();
    const match = trimmed.match(categoryPattern);

    if (match) {
      const [, code, description] = match;
      categories.push({
        code: code.trim(),
        description: description.trim(),
        fullText: trimmed
      });
    }
  }

  if (categories.length > 0) {
    logger.info('Categorías extraídas del documento', {
      count: categories.length,
      categories: categories.map(c => c.code)
    });
  }

  return categories;
}

module.exports = {
  detectDocumentType,
  hasSystemStructure,
  extractCategories
};
