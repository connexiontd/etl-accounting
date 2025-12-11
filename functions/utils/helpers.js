/**
 * Funciones helper generales
 */

const crypto = require('crypto');

/**
 * Genera un ID único para la ejecución
 */
function generateExecutionId() {
  const timestamp = Date.now();
  const random = crypto.randomBytes(4).toString('hex');
  return `exec_${timestamp}_${random}`;
}

/**
 * Espera un número de milisegundos
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Retry con backoff exponencial
 */
async function retryWithBackoff(fn, maxRetries = 3, initialDelay = 1000) {
  let lastError;

  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      if (i < maxRetries - 1) {
        const delay = initialDelay * Math.pow(2, i);
        console.log(`Reintento ${i + 1}/${maxRetries} después de ${delay}ms...`);
        await sleep(delay);
      }
    }
  }

  throw lastError;
}

/**
 * Formatea un monto como moneda
 */
function formatCurrency(amount, currency = 'USD') {
  const num = parseFloat(amount);
  if (isNaN(num)) return 'N/A';

  return new Intl.NumberFormat('es-CR', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(num);
}

/**
 * Formatea una fecha
 */
function formatDate(date, format = 'dd/MM/yyyy') {
  const d = new Date(date);
  if (isNaN(d.getTime())) return 'Fecha inválida';

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  return format
    .replace('dd', day)
    .replace('MM', month)
    .replace('yyyy', year);
}

/**
 * Normaliza texto (remueve acentos, minúsculas, etc.)
 */
function normalizeText(text) {
  if (!text) return '';

  return text
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Calcula similitud entre dos strings (Levenshtein distance)
 */
function calculateSimilarity(str1, str2) {
  const s1 = normalizeText(str1);
  const s2 = normalizeText(str2);

  if (s1 === s2) return 1;
  if (s1.length === 0 || s2.length === 0) return 0;

  const matrix = [];

  for (let i = 0; i <= s2.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= s1.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= s2.length; i++) {
    for (let j = 1; j <= s1.length; j++) {
      if (s2.charAt(i - 1) === s1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  const maxLength = Math.max(s1.length, s2.length);
  const distance = matrix[s2.length][s1.length];

  return 1 - (distance / maxLength);
}

/**
 * Agrupa un array por una propiedad
 */
function groupBy(array, key) {
  return array.reduce((result, item) => {
    const group = item[key];
    if (!result[group]) {
      result[group] = [];
    }
    result[group].push(item);
    return result;
  }, {});
}

/**
 * Genera un hash de un objeto para comparación
 */
function generateHash(obj) {
  const str = JSON.stringify(obj, Object.keys(obj).sort());
  return crypto.createHash('sha256').update(str).digest('hex');
}

/**
 * Limpia y normaliza un monto extraído de texto
 */
function cleanAmount(amountStr) {
  if (typeof amountStr === 'number') return amountStr;

  const cleaned = amountStr
    .toString()
    .replace(/[^\d,.-]/g, '')
    .replace(/,/g, '.');

  return parseFloat(cleaned);
}

/**
 * Valida y limpia una fecha extraída
 */
function cleanDate(dateStr) {
  if (dateStr instanceof Date) return dateStr;

  const date = new Date(dateStr);

  if (isNaN(date.getTime())) {
    // Intentar formatos comunes
    const formats = [
      /(\d{2})\/(\d{2})\/(\d{4})/,  // DD/MM/YYYY
      /(\d{4})-(\d{2})-(\d{2})/      // YYYY-MM-DD
    ];

    for (const format of formats) {
      const match = dateStr.match(format);
      if (match) {
        if (format === formats[0]) {
          return new Date(`${match[3]}-${match[2]}-${match[1]}`);
        } else {
          return new Date(dateStr);
        }
      }
    }

    throw new Error(`Formato de fecha inválido: ${dateStr}`);
  }

  return date;
}

/**
 * Chunk array en partes más pequeñas
 */
function chunkArray(array, size) {
  const chunks = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

/**
 * Obtiene estadísticas de un array de números
 */
function getStats(numbers) {
  if (!numbers || numbers.length === 0) {
    return { count: 0, sum: 0, avg: 0, min: 0, max: 0 };
  }

  const sum = numbers.reduce((a, b) => a + b, 0);
  const avg = sum / numbers.length;
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);

  return {
    count: numbers.length,
    sum,
    avg,
    min,
    max
  };
}

module.exports = {
  generateExecutionId,
  sleep,
  retryWithBackoff,
  formatCurrency,
  formatDate,
  normalizeText,
  calculateSimilarity,
  groupBy,
  generateHash,
  cleanAmount,
  cleanDate,
  chunkArray,
  getStats
};
