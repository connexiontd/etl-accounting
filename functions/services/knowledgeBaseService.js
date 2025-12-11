/**
 * Knowledge Base Service
 * Busca patrones similares para categorización automática
 * Usa distancia de Levenshtein para matching difuso
 */

const logger = require('../utils/logger');
// DESACTIVADO: Knowledge Base ya no usa Sheets
// const sheetsService = require('./sheetsService');
const normalizer = require('../utils/normalizer');
const config = require('../config');

class KnowledgeBaseService {
  constructor() {
    this.cache = null;
    this.cacheTimestamp = null;
    this.CACHE_TTL = 5 * 60 * 1000; // 5 minutos
  }

  /**
   * Carga Knowledge Base desde Google Sheets con cache
   */
  async loadKnowledgeBase(forceRefresh = false) {
    try {
      // DESACTIVADO: Knowledge Base sin Sheets
      logger.warning('Knowledge Base desactivado temporalmente');
      return [];

      if (!rows || rows.length < 2) {
        logger.warning('Knowledge Base vacía o no disponible');
        return [];
      }

      // Primera fila son headers
      const headers = rows[0];
      const patterns = [];

      // Procesar filas (skip header)
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];

        const pattern = {
          id: row[0] || '',
          patron: row[1] || '',
          codOp: row[2] || '',
          tipoOpCod: row[3] || '',
          tipoOp: row[4] || '',
          beneficiario: row[5] || '',
          confianza: parseFloat(row[6]) || 85,
          creadoPor: row[7] || '',
          fechaCreacion: row[8] || '',
          vecesUsado: parseInt(row[9]) || 0,
          ultimaVez: row[10] || '',
          sheet: row[11] || '',
          notas: row[12] || '',
          activo: row[13] !== 'FALSE', // Cualquier cosa que no sea "FALSE" es TRUE
          timestamp: row[14] || ''
        };

        // Solo incluir patrones activos
        if (pattern.activo && pattern.patron) {
          patterns.push(pattern);
        }
      }

      this.cache = patterns;
      this.cacheTimestamp = now;

      logger.success('Knowledge Base cargada', {
        totalPatterns: patterns.length,
        activePatterns: patterns.filter(p => p.activo).length
      });

      return patterns;

    } catch (error) {
      logger.error('Error cargando Knowledge Base', error);
      // Si hay error pero tenemos cache, usarlo
      if (this.cache) {
        logger.warning('Usando cache desactualizado por error');
        return this.cache;
      }
      return [];
    }
  }

  /**
   * Busca el mejor match en Knowledge Base para una transacción
   * @param {Object} transaction - Transacción a categorizar
   * @param {string} targetSheet - Hoja destino (BANCO, VENTA, TRANSACCIONES, etc.)
   * @returns {Object|null} { pattern, similarity, shouldUseClaude }
   */
  async findBestMatch(transaction, targetSheet) {
    try {
      const patterns = await this.loadKnowledgeBase();

      if (patterns.length === 0) {
        logger.info('Knowledge Base vacía, se requiere Claude');
        return {
          pattern: null,
          similarity: 0,
          shouldUseClaude: true
        };
      }

      // Normalizar descripción/beneficiario de la transacción
      const searchText = this.normalizeSearchText(
        transaction.descripcion || transaction.beneficiario || ''
      );

      if (!searchText) {
        logger.warning('Transacción sin texto para buscar');
        return {
          pattern: null,
          similarity: 0,
          shouldUseClaude: true
        };
      }

      logger.info('Buscando match en KB', { searchText, targetSheet });

      // Filtrar patrones por sheet si aplica
      let relevantPatterns = patterns;
      if (targetSheet) {
        relevantPatterns = patterns.filter(p =>
          !p.sheet || p.sheet === '' || p.sheet === targetSheet
        );
      }

      // Buscar mejor match
      let bestMatch = null;
      let bestSimilarity = 0;

      for (const pattern of relevantPatterns) {
        const patternText = this.normalizeSearchText(pattern.patron);

        // Calcular similaridad
        const similarity = this.calculateSimilarity(searchText, patternText);

        if (similarity > bestSimilarity) {
          bestSimilarity = similarity;
          bestMatch = pattern;
        }

        // Si encontramos match perfecto, no seguir buscando
        if (similarity >= 0.95) {
          break;
        }
      }

      // Determinar si usar Claude o KB
      const threshold = bestMatch ? bestMatch.confianza / 100 : 0.85;
      const shouldUseClaude = bestSimilarity < threshold;

      logger.info('Mejor match encontrado', {
        pattern: bestMatch ? bestMatch.patron : 'NINGUNO',
        similarity: (bestSimilarity * 100).toFixed(1) + '%',
        threshold: (threshold * 100).toFixed(0) + '%',
        shouldUseClaude
      });

      return {
        pattern: bestMatch,
        similarity: bestSimilarity,
        shouldUseClaude
      };

    } catch (error) {
      logger.error('Error buscando en Knowledge Base', error);
      // En caso de error, usar Claude por seguridad
      return {
        pattern: null,
        similarity: 0,
        shouldUseClaude: true
      };
    }
  }

  /**
   * Normaliza texto para búsqueda (minúsculas, sin acentos, sin espacios extra)
   */
  normalizeSearchText(text) {
    if (!text) return '';

    return text
      .toString()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Remover acentos
      .replace(/[^a-z0-9\s]/g, ' ') // Solo letras, números y espacios
      .replace(/\s+/g, ' ') // Normalizar espacios
      .trim();
  }

  /**
   * Calcula similaridad entre dos strings usando múltiples estrategias
   * @returns {number} Similaridad de 0 a 1
   */
  calculateSimilarity(str1, str2) {
    if (str1 === str2) return 1.0;
    if (!str1 || !str2) return 0.0;

    // Si uno contiene al otro completamente, alta similaridad
    if (str1.includes(str2) || str2.includes(str1)) {
      const minLen = Math.min(str1.length, str2.length);
      const maxLen = Math.max(str1.length, str2.length);
      return 0.85 + (0.15 * minLen / maxLen); // 0.85-1.0
    }

    // Estrategia 1: Similaridad basada en palabras (mejor para diferentes órdenes)
    const words1 = str1.split(/\s+/).filter(w => w.length > 0);
    const words2 = str2.split(/\s+/).filter(w => w.length > 0);

    if (words1.length > 0 && words2.length > 0) {
      // Contar palabras comunes
      let commonWords = 0;
      const words2Set = new Set(words2);

      for (const word of words1) {
        if (words2Set.has(word)) {
          commonWords++;
        }
      }

      const maxWords = Math.max(words1.length, words2.length);
      const wordSimilarity = commonWords / maxWords;

      // Si hay buena coincidencia de palabras (≥70%), priorizar esto
      if (wordSimilarity >= 0.7) {
        return wordSimilarity;
      }
    }

    // Estrategia 2: Distancia de Levenshtein (mejor para typos y variaciones pequeñas)
    const distance = this.levenshteinDistance(str1, str2);
    const maxLen = Math.max(str1.length, str2.length);

    if (maxLen === 0) return 1.0;

    const levenshteinSimilarity = 1 - (distance / maxLen);

    // Si tenemos ambas métricas, usar el máximo (más generoso)
    if (words1.length > 0 && words2.length > 0) {
      const wordSimilarity = this.calculateWordSimilarity(words1, words2);
      return Math.max(wordSimilarity, levenshteinSimilarity);
    }

    return levenshteinSimilarity;
  }

  /**
   * Calcula similaridad basada en palabras comunes
   */
  calculateWordSimilarity(words1, words2) {
    if (words1.length === 0 || words2.length === 0) return 0;

    let commonWords = 0;
    const words2Set = new Set(words2);

    for (const word of words1) {
      if (words2Set.has(word)) {
        commonWords++;
      }
    }

    const maxWords = Math.max(words1.length, words2.length);
    return commonWords / maxWords;
  }

  /**
   * Calcula distancia de Levenshtein entre dos strings
   */
  levenshteinDistance(str1, str2) {
    const len1 = str1.length;
    const len2 = str2.length;
    const matrix = [];

    // Inicializar matriz
    for (let i = 0; i <= len1; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= len2; j++) {
      matrix[0][j] = j;
    }

    // Calcular distancias
    for (let i = 1; i <= len1; i++) {
      for (let j = 1; j <= len2; j++) {
        if (str1[i - 1] === str2[j - 1]) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1, // Sustitución
            matrix[i][j - 1] + 1,     // Inserción
            matrix[i - 1][j] + 1      // Eliminación
          );
        }
      }
    }

    return matrix[len1][len2];
  }

  /**
   * Registra uso de un patrón (actualiza stats en KB)
   * DESACTIVADO: Knowledge Base sin Sheets
   */
  async recordPatternUsage(patternId) {
    logger.warning('recordPatternUsage desactivado - Knowledge Base sin Sheets');
    return;
  }

  /**
   * Añade un nuevo patrón aprendido por Claude
   * DESACTIVADO: Knowledge Base sin Sheets
   */
  async addPattern(patternData) {
    logger.warning('addPattern desactivado - Knowledge Base sin Sheets');
    return false;
  }

  /**
   * Limpia el cache (útil para testing)
   */
  clearCache() {
    this.cache = null;
    this.cacheTimestamp = null;
    logger.info('Cache de Knowledge Base limpiado');
  }
}

// Export singleton
const knowledgeBaseService = new KnowledgeBaseService();

module.exports = knowledgeBaseService;
