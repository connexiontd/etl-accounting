/**
 * Módulo de Normalización Agresiva
 * Garantiza que los datos salgan estandarizados sin importar cómo entren
 */

const logger = require('./logger');

/**
 * Helper function to convert Date to local YYYY-MM-DD string (without UTC conversion)
 */
function dateToLocalString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Normaliza una fecha a formato ISO (YYYY-MM-DD)
 * Maneja múltiples formatos de entrada
 * FIXED (2025-12-01): Usa timezone local en vez de UTC para evitar desfase de fechas
 */
function normalizeDate(dateInput) {
  if (!dateInput) return null;

  try {
    // Si ya es un objeto Date
    if (dateInput instanceof Date) {
      return dateToLocalString(dateInput);
    }

    let dateStr = dateInput.toString().trim();

    // Formato DD/MM/YYYY o DD-MM-YYYY
    const ddmmyyyyRegex = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/;
    const ddmmyyyyMatch = dateStr.match(ddmmyyyyRegex);
    if (ddmmyyyyMatch) {
      const [, day, month, year] = ddmmyyyyMatch;
      return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    }

    // Formato YYYY-MM-DD o YYYY/MM/DD (ya correcto o casi)
    const yyyymmddRegex = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/;
    const yyyymmddMatch = dateStr.match(yyyymmddRegex);
    if (yyyymmddMatch) {
      const [, year, month, day] = yyyymmddMatch;
      return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    }

    // Formato con nombre de mes en español (12-nov-2025)
    const monthNames = {
      'ene': '01', 'enero': '01',
      'feb': '02', 'febrero': '02',
      'mar': '03', 'marzo': '03',
      'abr': '04', 'abril': '04',
      'may': '05', 'mayo': '05',
      'jun': '06', 'junio': '06',
      'jul': '07', 'julio': '07',
      'ago': '08', 'agosto': '08',
      'sep': '09', 'septiembre': '09',
      'oct': '10', 'octubre': '10',
      'nov': '11', 'noviembre': '11',
      'dic': '12', 'diciembre': '12'
    };

    const monthNameRegex = /^(\d{1,2})[\/\-\s]([a-zA-ZáéíóúÁÉÍÓÚ]+)[\/\-\s](\d{4})$/;
    const monthNameMatch = dateStr.match(monthNameRegex);
    if (monthNameMatch) {
      const [, day, monthName, year] = monthNameMatch;
      const month = monthNames[monthName.toLowerCase()];
      if (month) {
        return `${year}-${month}-${day.padStart(2, '0')}`;
      }
    }

    // Número de serie de Excel (días desde 1900-01-01)
    const excelDate = parseFloat(dateStr);
    if (!isNaN(excelDate) && excelDate > 40000 && excelDate < 50000) {
      const date = new Date((excelDate - 25569) * 86400 * 1000);
      return dateToLocalString(date);
    }

    // Intentar con Date.parse como último recurso
    const parsedDate = new Date(dateStr);
    if (!isNaN(parsedDate.getTime())) {
      return dateToLocalString(parsedDate);
    }

    logger.warning('No se pudo normalizar fecha', { dateInput });
    return null;

  } catch (error) {
    logger.error('Error normalizando fecha', error, { dateInput });
    return null;
  }
}

/**
 * Normaliza un timestamp a formato DD/MM/YYYY HH:MM (Venezuela)
 */
function normalizeTimestamp(date = new Date()) {
  try {
    // Convertir a hora de Venezuela (UTC-4)
    const venezuelaDate = new Date(date.toLocaleString('en-US', {
      timeZone: 'America/Caracas'
    }));

    const day = venezuelaDate.getDate().toString().padStart(2, '0');
    const month = (venezuelaDate.getMonth() + 1).toString().padStart(2, '0');
    const year = venezuelaDate.getFullYear();
    const hours = venezuelaDate.getHours().toString().padStart(2, '0');
    const minutes = venezuelaDate.getMinutes().toString().padStart(2, '0');

    return `${day}/${month}/${year} ${hours}:${minutes}`;
  } catch (error) {
    logger.error('Error normalizando timestamp', error);
    const now = new Date();
    return `${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()} ${now.getHours()}:${now.getMinutes()}`;
  }
}

/**
 * Limpia y normaliza un monto numérico
 * Maneja separadores de miles y decimales en diferentes formatos
 */
function normalizeAmount(amountInput) {
  if (amountInput === null || amountInput === undefined || amountInput === '') {
    return null;
  }

  try {
    // Si ya es número, retornarlo
    if (typeof amountInput === 'number') {
      return parseFloat(amountInput.toFixed(2));
    }

    let amountStr = amountInput.toString().trim();

    // Remover símbolos de moneda y espacios
    amountStr = amountStr.replace(/[Bs\$€£¥₹]/gi, '').trim();

    // Remover palabras
    amountStr = amountStr.replace(/bolivares|dolares|dólares|usd|ves/gi, '').trim();

    // Detectar formato: si tiene coma como decimal y punto como miles
    // Ej: "1.234,56" → formato europeo
    const europeanFormat = /^\d{1,3}(\.\d{3})*(,\d+)?$/;
    if (europeanFormat.test(amountStr)) {
      amountStr = amountStr.replace(/\./g, '').replace(',', '.');
    }
    // Formato americano: "1,234.56"
    else {
      amountStr = amountStr.replace(/,/g, '');
    }

    // Remover cualquier caracter que no sea dígito, punto o signo negativo
    amountStr = amountStr.replace(/[^\d.\-]/g, '');

    const amount = parseFloat(amountStr);

    if (isNaN(amount)) {
      logger.warning('No se pudo normalizar monto', { amountInput });
      return null;
    }

    return parseFloat(amount.toFixed(2));

  } catch (error) {
    logger.error('Error normalizando monto', error, { amountInput });
    return null;
  }
}

/**
 * Normaliza código de moneda
 */
function normalizeCurrency(currencyInput) {
  if (!currencyInput) return null;

  const currencyStr = currencyInput.toString().toUpperCase().trim();

  // Mapeo de variaciones a códigos estándar
  const currencyMap = {
    'BS': 'VES',
    'BS.': 'VES',
    'BSF': 'VES',
    'VEF': 'VES',
    'VES': 'VES',
    'BOLIVARES': 'VES',
    'BOLÍVARES': 'VES',

    '$': 'USD',
    'USD': 'USD',
    'DOLARES': 'USD',
    'DÓLARES': 'USD',
    'DOLLAR': 'USD',
    'DOLLARS': 'USD',

    '€': 'EUR',
    'EUR': 'EUR',
    'EUROS': 'EUR'
  };

  for (const [key, value] of Object.entries(currencyMap)) {
    if (currencyStr.includes(key)) {
      return value;
    }
  }

  logger.warning('Moneda no reconocida, usando VES por defecto', { currencyInput });
  return 'VES';
}

/**
 * Normaliza nombres/texto
 * Capitaliza apropiadamente y limpia espacios
 */
function normalizeText(textInput) {
  if (!textInput) return '';

  try {
    let text = textInput.toString().trim();

    // Remover múltiples espacios
    text = text.replace(/\s+/g, ' ');

    // Capitalizar palabras importantes
    // Excepciones para palabras que deben estar en mayúsculas
    const upperWords = ['SENIAT', 'IVA', 'ISLR', 'POS', 'RIF', 'NRO', 'USD', 'VES', 'BCV'];
    const words = text.split(' ');

    const normalized = words.map(word => {
      const upperWord = word.toUpperCase();
      if (upperWords.includes(upperWord)) {
        return upperWord;
      }
      // Capitalizar primera letra
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    }).join(' ');

    return normalized;

  } catch (error) {
    logger.error('Error normalizando texto', error, { textInput });
    return textInput.toString().trim();
  }
}

/**
 * Normaliza nombre de organización/tienda
 */
function normalizeOrganization(orgInput) {
  if (!orgInput) return null;

  const orgMap = {
    // Ferreplastic variations
    'F. PLASTIC': 'Ferreplastic',
    'F.PLASTIC': 'Ferreplastic',
    'FPLASTIC': 'Ferreplastic',
    'FERREPLASTIC': 'Ferreplastic',
    'FERRE': 'Ferreplastic',
    'F': 'Ferreplastic',
    'A': 'Ferreplastic', // Código antiguo

    // Pinco Norte variations
    'P. NORTE': 'Pinco Norte',
    'P.NORTE': 'Pinco Norte',
    'PINCONORTE': 'Pinco Norte',
    'PINCO NORTE': 'Pinco Norte',
    'PINCO-NORTE': 'Pinco Norte',
    'PNORTE': 'Pinco Norte',
    'PUNTO NORTE': 'Pinco Norte',
    'PUNTO-NORTE': 'Pinco Norte',
    'B': 'Pinco Norte', // Código antiguo

    // Pinco Centro variations
    'P. CENTRO': 'Pinco Centro',
    'P.CENTRO': 'Pinco Centro',
    'PINCOCENTRO': 'Pinco Centro',
    'PINCO CENTRO': 'Pinco Centro',
    'PINCO-CENTRO': 'Pinco Centro',
    'PCENTRO': 'Pinco Centro',
    'PUNTO CENTRO': 'Pinco Centro',
    'PUNTO-CENTRO': 'Pinco Centro',
    'C': 'Pinco Centro', // Código antiguo

    // Pinco Sur variations
    'P. SUR': 'Pinco Sur',
    'P.SUR': 'Pinco Sur',
    'PINCOSUR': 'Pinco Sur',
    'PINCO SUR': 'Pinco Sur',
    'PINCO-SUR': 'Pinco Sur',
    'PSUR': 'Pinco Sur',
    'PUNTO SUR': 'Pinco Sur',
    'PUNTO-SUR': 'Pinco Sur',
    'D': 'Pinco Sur' // Código antiguo
  };

  const orgUpper = orgInput.toString().toUpperCase().trim().replace(/\s+/g, ' ');

  // Buscar coincidencia exacta primero
  if (orgMap[orgUpper]) {
    return orgMap[orgUpper];
  }

  // Buscar coincidencia parcial
  for (const [key, value] of Object.entries(orgMap)) {
    if (orgUpper.includes(key.replace(/\s/g, ''))) {
      return value;
    }
  }

  // Si no encuentra coincidencia, capitalizar apropiadamente
  return normalizeText(orgInput);
}

/**
 * Normaliza un beneficiario/descripción eliminando caracteres especiales
 * pero manteniendo la información relevante
 */
function normalizeBeneficiario(beneficiarioInput) {
  if (!beneficiarioInput) return '';

  let text = beneficiarioInput.toString().trim();

  // Remover múltiples espacios y tabs
  text = text.replace(/[\s\t]+/g, ' ');

  // Capitalizar apropiadamente
  text = normalizeText(text);

  return text;
}

/**
 * Normaliza un número de referencia/documento
 * Mantiene solo dígitos y guiones
 */
function normalizeReference(refInput) {
  if (!refInput) return '';

  let ref = refInput.toString().trim();

  // Mantener solo números y guiones
  ref = ref.replace(/[^\d\-]/g, '');

  return ref;
}

/**
 * Genera un UUID v4
 */
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

module.exports = {
  normalizeDate,
  normalizeTimestamp,
  normalizeAmount,
  normalizeCurrency,
  normalizeText,
  normalizeOrganization,
  normalizeBeneficiario,
  normalizeReference,
  generateUUID
};
