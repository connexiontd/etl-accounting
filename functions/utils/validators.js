/**
 * Validadores para el sistema ETL
 */

const config = require('../config');

/**
 * Valida que un archivo sea PDF
 */
function isValidPDF(file) {
  if (!file) return false;

  const mimeType = file.mimeType || file.type;
  const name = file.name || file.filename;

  return (
    mimeType === 'application/pdf' ||
    (name && name.toLowerCase().endsWith('.pdf'))
  );
}

/**
 * Valida un código de tienda
 */
function isValidStoreCode(code) {
  if (!code) return false;
  const upperCode = code.toString().toUpperCase();
  return Object.keys(config.TIENDAS).includes(upperCode);
}

/**
 * Obtiene el nombre de la tienda desde el código
 */
function getStoreName(code) {
  if (!isValidStoreCode(code)) {
    throw new Error(`Código de tienda inválido: ${code}`);
  }
  return config.TIENDAS[code.toString().toUpperCase()];
}

/**
 * Valida un nombre de hoja
 */
function isValidSheetName(sheetName) {
  if (!sheetName) return false;
  return Object.values(config.SHEETS).includes(sheetName);
}

/**
 * Valida formato de fecha
 */
function isValidDate(dateString) {
  if (!dateString) return false;
  const date = new Date(dateString);
  return date instanceof Date && !isNaN(date);
}

/**
 * Valida formato de monto
 */
function isValidAmount(amount) {
  if (amount === null || amount === undefined) return false;
  const num = parseFloat(amount);
  return !isNaN(num) && isFinite(num);
}

/**
 * Valida una transacción
 */
function validateTransaction(transaction) {
  const errors = [];

  if (!transaction) {
    errors.push('Transacción no puede ser null o undefined');
    return { valid: false, errors };
  }

  if (!isValidDate(transaction.fecha)) {
    errors.push('Fecha inválida o faltante');
  }

  if (!isValidAmount(transaction.monto)) {
    errors.push('Monto inválido o faltante');
  }

  if (!transaction.descripcion || transaction.descripcion.trim() === '') {
    errors.push('Descripción faltante');
  }

  if (transaction.tienda && !isValidStoreCode(transaction.tienda)) {
    errors.push(`Código de tienda inválido: ${transaction.tienda}`);
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Valida un array de transacciones
 */
function validateTransactions(transactions) {
  if (!Array.isArray(transactions)) {
    return {
      valid: false,
      errors: ['Las transacciones deben ser un array'],
      results: []
    };
  }

  const results = transactions.map((transaction, index) => {
    const validation = validateTransaction(transaction);
    return {
      index,
      ...validation,
      transaction
    };
  });

  const allValid = results.every(r => r.valid);
  const errors = results
    .filter(r => !r.valid)
    .map(r => `Transacción ${r.index}: ${r.errors.join(', ')}`);

  return {
    valid: allValid,
    errors,
    results
  };
}

/**
 * Valida parámetros de entrada del webhook
 */
function validateWebhookInput(input) {
  const errors = [];

  if (!input) {
    errors.push('Input no puede ser null o undefined');
    return { valid: false, errors };
  }

  // Si es un cierre diario, validar campos específicos
  if (input.tipo === 'CIERRE_DIARIO') {
    return validateCierreDiario(input);
  }

  // Si es clasificación bancaria, validar campos específicos
  if (input.tipo === 'CLASIFICAR_BANCO') {
    if (!input.fecha || !isValidDate(input.fecha)) {
      errors.push('Se requiere una fecha válida para clasificación bancaria');
    }
    return {
      valid: errors.length === 0,
      errors
    };
  }

  // Validación para procesamiento de archivos
  if (!input.fileUrl && !input.fileData) {
    errors.push('Se requiere fileUrl o fileData');
  }

  if (!input.sheetName || !isValidSheetName(input.sheetName)) {
    errors.push(`Nombre de hoja inválido: ${input.sheetName}`);
  }

  if (input.storeCode && !isValidStoreCode(input.storeCode)) {
    errors.push(`Código de tienda inválido: ${input.storeCode}`);
  }

  // Validar metadata opcional
  if (input.metadata) {
    const metaValidation = validateMetadata(input.metadata);
    if (!metaValidation.valid) {
      errors.push(...metaValidation.errors);
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Valida metadata de procesamiento
 */
function validateMetadata(metadata) {
  const errors = [];

  if (typeof metadata !== 'object' || metadata === null) {
    errors.push('Metadata debe ser un objeto');
    return { valid: false, errors };
  }

  if (metadata.responsable && typeof metadata.responsable !== 'string') {
    errors.push('Responsable debe ser texto');
  }

  if (metadata.fechaCierre && !isValidDate(metadata.fechaCierre)) {
    errors.push('Fecha de cierre inválida');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Valida datos de cierre diario
 */
function validateCierreDiario(input) {
  const errors = [];

  // Validar que tenga storeCode O org
  if (!input.storeCode && !input.org) {
    errors.push('Se requiere storeCode o org');
  }

  // Si tiene storeCode, validar que sea válido
  if (input.storeCode && !isValidStoreCode(input.storeCode)) {
    errors.push(`Código de tienda inválido: ${input.storeCode}`);
  }

  // Si tiene org, validar que sea string
  if (input.org && typeof input.org !== 'string') {
    errors.push('org debe ser texto');
  }

  if (!input.responsable || typeof input.responsable !== 'string') {
    errors.push('Responsable es requerido y debe ser texto');
  }

  if (!isValidAmount(input.cajaBs)) {
    errors.push('Monto en bolívares (cajaBs) es requerido y debe ser numérico');
  }

  if (!isValidAmount(input.cajaUSD)) {
    errors.push('Monto en dólares (cajaUSD) es requerido y debe ser numérico');
  }

  if (!input.fecha || !isValidDate(input.fecha)) {
    errors.push('Fecha es requerida y debe ser válida');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

module.exports = {
  isValidPDF,
  isValidStoreCode,
  getStoreName,
  isValidSheetName,
  isValidDate,
  isValidAmount,
  validateTransaction,
  validateTransactions,
  validateWebhookInput,
  validateMetadata,
  validateCierreDiario
};
