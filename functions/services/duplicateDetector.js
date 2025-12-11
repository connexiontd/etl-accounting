/**
 * Detector de transacciones duplicadas
 */

const config = require('../config');
const logger = require('../utils/logger');
const helpers = require('../utils/helpers');

class DuplicateDetector {
  constructor() {
    this.confidenceThreshold = config.DUPLICATE_CONFIDENCE_THRESHOLD;
  }

  /**
   * Detecta duplicados entre transacciones nuevas y existentes
   */
  async detectDuplicates(newTransactions, existingTransactions) {
    try {
      logger.info('Iniciando detección de duplicados', {
        newCount: newTransactions.length,
        existingCount: existingTransactions.length
      });

      // DEBUG: Log de muestra de datos
      if (newTransactions.length > 0 && existingTransactions.length > 0) {
        logger.info('Muestra de transacción nueva (TODOS los campos)', {
          fecha: newTransactions[0].fecha,
          monto: newTransactions[0].monto,
          descripcion: newTransactions[0].descripcion?.substring(0, 50),
          allKeys: Object.keys(newTransactions[0]),
          sampleData: JSON.stringify(newTransactions[0]).substring(0, 500)
        });
        logger.info('Muestra de transacción existente (TODOS los campos)', {
          fecha: existingTransactions[0].fecha,
          monto: existingTransactions[0].monto,
          descripcion: existingTransactions[0].descripcion?.substring(0, 50),
          allKeys: Object.keys(existingTransactions[0]),
          sampleData: JSON.stringify(existingTransactions[0]).substring(0, 500)
        });
      }

      const results = [];

      for (let i = 0; i < newTransactions.length; i++) {
        const newTx = newTransactions[i];
        const duplicates = this.findDuplicatesForTransaction(newTx, existingTransactions);

        results.push({
          transaction: newTx,
          isDuplicate: duplicates.length > 0,
          duplicates: duplicates,
          confidence: duplicates.length > 0 ? Math.max(...duplicates.map(d => d.confidence)) : 0
        });
      }

      const duplicateCount = results.filter(r => r.isDuplicate).length;

      logger.success('Detección de duplicados completada', {
        total: results.length,
        duplicates: duplicateCount,
        unique: results.length - duplicateCount
      });

      return {
        results,
        stats: {
          total: results.length,
          duplicates: duplicateCount,
          unique: results.length - duplicateCount,
          duplicateRate: duplicateCount / results.length
        }
      };
    } catch (error) {
      logger.error('Error en detección de duplicados', error);
      throw error;
    }
  }

  /**
   * Encuentra duplicados potenciales para una transacción
   */
  findDuplicatesForTransaction(transaction, existingTransactions) {
    const duplicates = [];
    let maxConfidence = 0;
    let bestMatch = null;

    for (const existing of existingTransactions) {
      const comparison = this.compareTransactions(transaction, existing);

      // DEBUG: Log de la mejor comparación
      if (comparison.confidence > maxConfidence) {
        maxConfidence = comparison.confidence;
        bestMatch = {
          newTx: { fecha: transaction.fecha, monto: transaction.monto, descripcion: transaction.descripcion?.substring(0, 50) },
          existTx: { fecha: existing.fecha, monto: existing.monto, descripcion: existing.descripcion?.substring(0, 50) },
          confidence: comparison.confidence,
          threshold: this.confidenceThreshold,
          scores: comparison.scores
        };
      }

      if (comparison.confidence >= this.confidenceThreshold) {
        duplicates.push({
          existingTransaction: existing,
          confidence: comparison.confidence,
          matchedFields: comparison.matchedFields,
          differences: comparison.differences
        });
      }
    }

    // Log del mejor match para debugging
    if (bestMatch && maxConfidence < this.confidenceThreshold) {
      logger.warning('Mejor match NO alcanzó threshold', bestMatch);
    }

    // Ordenar por confianza descendente
    duplicates.sort((a, b) => b.confidence - a.confidence);

    return duplicates;
  }

  /**
   * Compara dos transacciones y calcula confianza de duplicación
   */
  compareTransactions(tx1, tx2) {
    const weights = {
      fecha: 0.3,
      monto: 0.35,
      descripcion: 0.2,
      referencia: 0.15
    };

    const scores = {};
    const matchedFields = [];
    const differences = {};

    // Comparar fecha
    if (tx1.fecha && tx2.fecha) {
      const date1 = new Date(tx1.fecha);
      const date2 = new Date(tx2.fecha);
      const daysDiff = Math.abs((date1 - date2) / (1000 * 60 * 60 * 24));

      if (daysDiff === 0) {
        scores.fecha = 1.0;
        matchedFields.push('fecha');
      } else if (daysDiff <= 1) {
        scores.fecha = 0.7;
      } else if (daysDiff <= 3) {
        scores.fecha = 0.3;
      } else {
        scores.fecha = 0.0;
      }

      differences.fecha = `${daysDiff} días de diferencia`;
    } else {
      scores.fecha = 0.0;
    }

    // Comparar monto
    if (tx1.monto !== undefined && tx2.monto !== undefined) {
      const monto1 = parseFloat(tx1.monto);
      const monto2 = parseFloat(tx2.monto);

      if (monto1 === monto2) {
        scores.monto = 1.0;
        matchedFields.push('monto');
      } else {
        const diff = Math.abs(monto1 - monto2);
        const percentDiff = diff / Math.max(Math.abs(monto1), Math.abs(monto2));

        if (percentDiff < 0.01) {
          scores.monto = 0.9;
        } else if (percentDiff < 0.05) {
          scores.monto = 0.6;
        } else {
          scores.monto = 0.0;
        }

        differences.monto = `Diferencia de ${helpers.formatCurrency(diff)}`;
      }
    } else {
      scores.monto = 0.0;
    }

    // Comparar descripción
    if (tx1.descripcion && tx2.descripcion) {
      const similarity = helpers.calculateSimilarity(tx1.descripcion, tx2.descripcion);
      scores.descripcion = similarity;

      if (similarity >= 0.9) {
        matchedFields.push('descripcion');
      }

      differences.descripcion = `Similitud: ${(similarity * 100).toFixed(1)}%`;
    } else {
      scores.descripcion = 0.0;
    }

    // Comparar referencia (si existe)
    if (tx1.referencia && tx2.referencia) {
      if (tx1.referencia === tx2.referencia) {
        scores.referencia = 1.0;
        matchedFields.push('referencia');
      } else {
        const similarity = helpers.calculateSimilarity(tx1.referencia, tx2.referencia);
        scores.referencia = similarity;
        differences.referencia = `Similitud: ${(similarity * 100).toFixed(1)}%`;
      }
    } else {
      scores.referencia = 0.0;
    }

    // Calcular confianza ponderada
    let confidence = 0;
    for (const field in weights) {
      confidence += (scores[field] || 0) * weights[field];
    }

    return {
      confidence: Math.round(confidence * 1000) / 1000,
      matchedFields,
      differences,
      scores
    };
  }

  /**
   * Filtra transacciones eliminando duplicados
   */
  filterDuplicates(detectionResults, keepFirst = true) {
    const unique = [];
    const duplicates = [];

    for (const result of detectionResults) {
      if (!result.isDuplicate) {
        unique.push(result.transaction);
      } else {
        duplicates.push({
          transaction: result.transaction,
          reason: `Duplicado con confianza ${(result.confidence * 100).toFixed(1)}%`,
          duplicateOf: result.duplicates[0].existingTransaction
        });
      }
    }

    logger.info('Transacciones filtradas', {
      unique: unique.length,
      duplicates: duplicates.length
    });

    return {
      unique,
      duplicates
    };
  }

  /**
   * Genera un reporte de duplicados
   */
  generateDuplicateReport(detectionResults) {
    const duplicates = detectionResults.filter(r => r.isDuplicate);

    if (duplicates.length === 0) {
      return {
        hasDuplicates: false,
        message: 'No se encontraron transacciones duplicadas'
      };
    }

    const report = {
      hasDuplicates: true,
      count: duplicates.length,
      details: duplicates.map(dup => {
        const bestMatch = dup.duplicates[0];

        return {
          transaction: {
            fecha: dup.transaction.fecha,
            descripcion: dup.transaction.descripcion,
            monto: dup.transaction.monto
          },
          duplicateOf: {
            fecha: bestMatch.existingTransaction.fecha,
            descripcion: bestMatch.existingTransaction.descripcion,
            monto: bestMatch.existingTransaction.monto,
            rowNumber: bestMatch.existingTransaction.__rowNumber
          },
          confidence: (bestMatch.confidence * 100).toFixed(1) + '%',
          matchedFields: bestMatch.matchedFields,
          differences: bestMatch.differences
        };
      })
    };

    return report;
  }

  /**
   * Detecta duplicados dentro del mismo conjunto de transacciones
   */
  detectInternalDuplicates(transactions) {
    const duplicatePairs = [];
    const processed = new Set();

    for (let i = 0; i < transactions.length; i++) {
      if (processed.has(i)) continue;

      for (let j = i + 1; j < transactions.length; j++) {
        if (processed.has(j)) continue;

        const comparison = this.compareTransactions(transactions[i], transactions[j]);

        if (comparison.confidence >= this.confidenceThreshold) {
          duplicatePairs.push({
            index1: i,
            index2: j,
            transaction1: transactions[i],
            transaction2: transactions[j],
            confidence: comparison.confidence,
            matchedFields: comparison.matchedFields
          });

          processed.add(j);
        }
      }
    }

    logger.info('Duplicados internos detectados', {
      pairs: duplicatePairs.length
    });

    return duplicatePairs;
  }

  /**
   * Genera un hash único para una transacción
   */
  generateTransactionHash(transaction) {
    const key = {
      fecha: transaction.fecha ? new Date(transaction.fecha).toISOString().split('T')[0] : '',
      monto: transaction.monto || 0,
      descripcion: helpers.normalizeText(transaction.descripcion || '')
    };

    return helpers.generateHash(key);
  }

  /**
   * Actualiza el umbral de confianza
   */
  setConfidenceThreshold(threshold) {
    if (threshold < 0 || threshold > 1) {
      throw new Error('El umbral debe estar entre 0 y 1');
    }

    this.confidenceThreshold = threshold;
    logger.info('Umbral de confianza actualizado', { threshold });
  }
}

// Export singleton
const duplicateDetector = new DuplicateDetector();

module.exports = duplicateDetector;
