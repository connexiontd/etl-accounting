/**
 * File Content Extractor Service
 *
 * Extrae contenido de diferentes tipos de archivos:
 * - PDF: Usa PDF.js para extraer páginas
 * - XLS/XLSX: Usa xlsx para leer hojas y convertir a texto
 * - CSV: Lee y parsea el contenido
 * - Imágenes: Retorna el buffer para enviar a Claude Vision
 */

const XLSX = require('xlsx');
const { parse } = require('csv-parse/sync');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const logger = require('../utils/logger');

// URL del servicio de conversión de Excel (Cloud Run)
const EXCEL_CONVERTER_URL = process.env.EXCEL_CONVERTER_URL || 'https://excel-converter-116783101141.us-central1.run.app';

/**
 * Normaliza números con formato europeo/venezolano a formato estándar
 * Aplica: replace(replace(valor, ".", ""), ",", ".")
 *
 * "25.071,36" → "25071.36"
 * "1.199.375,98" → "1199375.98"
 * "-74.898,00" → "-74898.00"
 * "500,00" → "500.00"
 */
function normalizeEuropeanNumber(value) {
  if (typeof value !== 'string') return value;

  // Limpiar el valor
  let cleaned = value.trim();

  // Quitar signo "+" al inicio (mantener "-")
  if (cleaned.startsWith('+')) {
    cleaned = cleaned.substring(1);
  }

  // Patrón para detectar número con formato europeo:
  // - Puede empezar con signo negativo
  // - Tiene dígitos, opcionalmente con puntos como separadores de miles
  // - Termina con coma y 1-2 dígitos decimales
  const europeanPattern = /^-?\d{1,3}(\.\d{3})*(,\d{1,2})?$|^-?\d+(,\d{1,2})$/;

  if (europeanPattern.test(cleaned)) {
    // Aplicar la transformación estilo Make:
    // 1. Quitar puntos (separador de miles)
    // 2. Reemplazar coma por punto (separador decimal)
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    return normalized;
  }

  return value;
}

/**
 * Normaliza todos los valores numéricos en una fila
 */
function normalizeRow(row) {
  return row.map(cell => {
    if (cell === null || cell === undefined) return '';
    return normalizeEuropeanNumber(String(cell));
  });
}

/**
 * Detecta el tipo de archivo basado en extensión y/o magic bytes
 */
function detectFileType(fileName, buffer) {
  const ext = fileName.toLowerCase().split('.').pop();

  // Check magic bytes para mayor seguridad
  const magic = buffer.slice(0, 4).toString('hex');

  // PDF
  if (ext === 'pdf' || buffer.slice(0, 5).toString() === '%PDF-') {
    return 'pdf';
  }

  // XLS (old format)
  if (ext === 'xls' || magic.startsWith('d0cf11e0')) {
    return 'xls';
  }

  // XLSX (zip-based)
  if (ext === 'xlsx' || magic === '504b0304') {
    return 'xlsx';
  }

  // CSV
  if (ext === 'csv') {
    return 'csv';
  }

  // Imágenes
  if (ext === 'jpg' || ext === 'jpeg' || magic.startsWith('ffd8ff')) {
    return 'jpeg';
  }

  if (ext === 'png' || magic === '89504e47') {
    return 'png';
  }

  if (ext === 'gif' || magic.startsWith('474946')) {
    return 'gif';
  }

  if (ext === 'webp') {
    return 'webp';
  }

  return 'unknown';
}

/**
 * Convierte XLS/XLSX a CSV usando el servicio de conversión (Cloud Run)
 * o LibreOffice local como fallback
 *
 * @param {Buffer} buffer - Contenido del archivo Excel
 * @param {string} fileName - Nombre del archivo
 * @returns {Promise<string|null>} Contenido CSV o null si falla
 */
async function convertWithLibreOffice(buffer, fileName) {
  // MÉTODO 1: Intentar con el servicio de conversión (Cloud Run)
  try {
    const csvContent = await callConverterService(buffer, fileName);
    if (csvContent) {
      logger.info(`Conversión via API exitosa: ${fileName}`);
      return csvContent;
    }
  } catch (error) {
    logger.warn(`Servicio de conversión no disponible: ${error.message}`);
  }

  // MÉTODO 2: Fallback a LibreOffice local
  return convertWithLibreOfficeLocal(buffer, fileName);
}

/**
 * Llama al servicio de conversión Excel -> CSV (Cloud Run)
 */
function callConverterService(buffer, fileName) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({
      fileData: buffer.toString('base64'),
      fileName: fileName
    });

    const url = new URL(`${EXCEL_CONVERTER_URL}/convert`);

    const options = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      },
      timeout: 60000
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const result = JSON.parse(data);
          if (result.success && result.csvContent) {
            resolve(result.csvContent);
          } else {
            reject(new Error(result.error || 'Conversión falló'));
          }
        } catch (e) {
          reject(new Error(`Error parseando respuesta: ${e.message}`));
        }
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Timeout'));
    });

    req.write(postData);
    req.end();
  });
}

/**
 * Convierte XLS/XLSX a CSV usando LibreOffice LOCAL (fallback)
 */
function convertWithLibreOfficeLocal(buffer, fileName) {
  const tmpDir = os.tmpdir();
  const uniqueId = Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  const inputPath = path.join(tmpDir, `input_${uniqueId}_${fileName}`);
  const outputDir = path.join(tmpDir, `output_${uniqueId}`);

  try {
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(inputPath, buffer);

    const cmd = `libreoffice --headless --convert-to csv --outdir "${outputDir}" "${inputPath}" 2>/dev/null`;
    execSync(cmd, { timeout: 30000 });

    const files = fs.readdirSync(outputDir).filter(f => f.endsWith('.csv'));
    if (files.length > 0) {
      const csvContent = fs.readFileSync(path.join(outputDir, files[0]), 'utf-8');
      logger.info(`LibreOffice local conversión exitosa: ${fileName}`);
      return csvContent;
    }

    return null;
  } catch (error) {
    logger.warn(`LibreOffice local no disponible: ${error.message}`);
    return null;
  } finally {
    try {
      if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
      if (fs.existsSync(outputDir)) {
        fs.readdirSync(outputDir).forEach(f => fs.unlinkSync(path.join(outputDir, f)));
        fs.rmdirSync(outputDir);
      }
    } catch (e) {
      // Ignorar errores de limpieza
    }
  }
}

/**
 * Convierte un array de arrays a formato CSV
 */
function arrayToCSV(data) {
  return data.map(row => {
    return row.map(cell => {
      const str = String(cell === null || cell === undefined ? '' : cell);
      // Escapar celdas que contienen comas, comillas o saltos de línea
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return '"' + str.replace(/"/g, '""') + '"';
      }
      return str;
    }).join(',');
  }).join('\n');
}

/**
 * Extrae contenido de archivo Excel (XLS/XLSX)
 * Retorna un array de "páginas" (una por hoja)
 *
 * ESTRATEGIA:
 * 1. Intentar con servicio de conversión o LibreOffice local (formato europeo correcto)
 * 2. Si falla, usar XLSX con normalización de números
 */
async function extractExcelContent(buffer, fileName) {
  try {
    // MÉTODO 1: Intentar con servicio de conversión / LibreOffice
    const libreOfficeCsv = await convertWithLibreOffice(buffer, fileName);

    if (libreOfficeCsv) {
      // LibreOffice genera CSV con formato europeo, normalizar
      const records = parse(libreOfficeCsv, {
        skip_empty_lines: true,
        relax_column_count: true,
        relax_quotes: true
      });

      const normalizedData = records.map(row => normalizeRow(row));
      const normalizedCsv = arrayToCSV(normalizedData);

      logger.info(`Excel extraído via LibreOffice: ${records.length} filas, ${fileName}`);

      return [{
        pageNumber: 1,
        sheetName: 'Sheet1',
        content: normalizedCsv,
        rowCount: records.length,
        format: 'excel-sheet-libreoffice'
      }];
    }

    // MÉTODO 2: Fallback a XLSX (si LibreOffice no está disponible)
    logger.info(`Usando XLSX fallback para: ${fileName}`);
    const workbook = XLSX.read(buffer, { type: 'buffer', raw: false });
    const pages = [];

    workbook.SheetNames.forEach((sheetName, index) => {
      const sheet = workbook.Sheets[sheetName];

      const jsonData = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        raw: false,
        defval: ''
      });

      const normalizedData = jsonData.map(row => normalizeRow(row));
      const csvContent = arrayToCSV(normalizedData);

      pages.push({
        pageNumber: index + 1,
        sheetName,
        content: csvContent,
        rowCount: jsonData.length,
        format: 'excel-sheet-xlsx'
      });

      logger.info(`Hoja Excel "${sheetName}": ${jsonData.length} filas (XLSX fallback)`);
    });

    logger.info(`Excel extraído via XLSX: ${pages.length} hojas, ${fileName}`);
    return pages;

  } catch (error) {
    logger.error('Error extrayendo contenido de Excel:', error);
    throw new Error(`Error leyendo Excel: ${error.message}`);
  }
}

/**
 * Extrae contenido de archivo CSV
 * Retorna un array con una "página" (el CSV completo)
 *
 * IMPORTANTE: Normaliza números con formato europeo/venezolano
 */
function extractCSVContent(buffer, fileName) {
  try {
    const content = buffer.toString('utf-8');

    // Parsear para validar y contar filas
    const records = parse(content, {
      skip_empty_lines: true,
      relax_column_count: true
    });

    // Normalizar números europeos en cada fila
    const normalizedRecords = records.map(row => normalizeRow(row));

    // Regenerar CSV con datos normalizados
    const normalizedContent = arrayToCSV(normalizedRecords);

    logger.info(`CSV parseado: ${records.length} filas (números normalizados), ${fileName}`);

    return [{
      pageNumber: 1,
      content: normalizedContent,
      rowCount: records.length,
      format: 'csv'
    }];

  } catch (error) {
    logger.error('Error extrayendo contenido de CSV:', error);
    throw new Error(`Error leyendo CSV: ${error.message}`);
  }
}

/**
 * Prepara imagen para Claude Vision
 * Retorna un array con una "página" (la imagen)
 */
function extractImageContent(buffer, fileName, imageType) {
  try {
    const base64 = buffer.toString('base64');

    // Mapear tipos a media types de Claude
    const mediaTypeMap = {
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'gif': 'image/gif',
      'webp': 'image/webp'
    };

    const mediaType = mediaTypeMap[imageType] || 'image/jpeg';

    logger.info(`Imagen preparada: ${(buffer.length / 1024).toFixed(2)} KB, tipo: ${mediaType}, ${fileName}`);

    return [{
      pageNumber: 1,
      content: base64,
      mediaType: mediaType,
      format: 'image',
      sizeKB: Math.round(buffer.length / 1024)
    }];

  } catch (error) {
    logger.error('Error preparando imagen:', error);
    throw new Error(`Error procesando imagen: ${error.message}`);
  }
}

/**
 * Función principal que extrae contenido según el tipo de archivo
 *
 * @param {Buffer} buffer - Contenido del archivo
 * @param {string} fileName - Nombre del archivo
 * @returns {Promise<Array>} Array de "páginas" con contenido extraído
 */
async function extractFileContent(buffer, fileName) {
  const fileType = detectFileType(fileName, buffer);

  logger.info(`Tipo de archivo detectado: ${fileType} (${fileName})`);

  switch (fileType) {
    case 'xls':
    case 'xlsx':
      return extractExcelContent(buffer, fileName);

    case 'csv':
      return extractCSVContent(buffer, fileName);

    case 'jpeg':
    case 'png':
    case 'gif':
    case 'webp':
      return extractImageContent(buffer, fileName, fileType);

    case 'pdf':
      // PDF se maneja con el flujo existente (PDF.js)
      throw new Error('PDF debe ser procesado con el flujo de PDF.js existente');

    case 'unknown':
    default:
      throw new Error(`Tipo de archivo no soportado: ${fileName}`);
  }
}

module.exports = {
  detectFileType,
  extractFileContent,
  extractExcelContent,
  extractCSVContent,
  extractImageContent,
  normalizeEuropeanNumber  // Exportado para testing
};
