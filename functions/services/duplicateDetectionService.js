/**
 * Servicio de Detección de Duplicados con IA
 *
 * MIGRADO: 2025-12-02 - De BigQuery a Firestore
 *
 * Implementa un sistema híbrido de detección de duplicados:
 * 1. Nivel determinístico (rápido, sin costo)
 * 2. Análisis con IA Claude (casos ambiguos)
 * 3. Colección de conflictos (casos que requieren revisión manual)
 */

const Anthropic = require('@anthropic-ai/sdk');
const firestoreService = require('./firestoreService');
const config = require('../config');
const logger = require('../utils/logger');

class DuplicateDetectionService {
  constructor() {
    this.anthropic = null;
    this.firestore = null;
    this.initialized = false;
  }

  /**
   * Inicializa el servicio
   */
  async initialize() {
    try {
      // Inicializar Claude AI
      this.anthropic = new Anthropic({
        apiKey: process.env.ANTHROPIC_API_KEY
      });

      // Inicializar Firestore
      await firestoreService.initialize();
      this.firestore = firestoreService.getDb();

      this.initialized = true;
      logger.info('Servicio de detección de duplicados inicializado con Firestore');

      return true;
    } catch (error) {
      logger.error('Error inicializando servicio de duplicados', error);
      throw error;
    }
  }

  /**
   * Busca duplicados potenciales en Firestore para un nuevo registro
   * @param {string} sheetName - Nombre de la hoja (colección)
   * @param {Object} newRecord - Nuevo registro a verificar
   * @param {string} executionId - ID de ejecución
   * @returns {Array} Lista de registros similares existentes
   */
  async findPotentialDuplicates(sheetName, newRecord, executionId) {
    try {
      if (!this.initialized) await this.initialize();

      const collectionName = sheetName.toLowerCase();
      const uniqueFields = config.UNIQUE_FIELDS[sheetName];

      if (!uniqueFields || uniqueFields.length === 0) {
        logger.warning(`No hay campos únicos definidos para ${sheetName}`);
        return [];
      }

      // En Firestore no podemos hacer queries OR complejas como en BigQuery
      // Estrategia: buscar por el campo más selectivo primero
      const potentialMatches = [];

      for (const field of uniqueFields) {
        const sanitizedField = this.sanitizeFieldName(field);
        const value = newRecord[sanitizedField];

        if (value === undefined || value === null) continue;

        let query = this.firestore.collection(collectionName);

        // Para fechas, buscar en el mismo día
        if (field.toLowerCase().includes('fecha')) {
          // Buscar documentos con la misma fecha
          query = query.where(sanitizedField, '==', value);
        }
        // Para montos, buscar exacto (la tolerancia se aplica en el análisis posterior)
        else if (field.toLowerCase().includes('monto') || field.toLowerCase().includes('amount')) {
          const numValue = parseFloat(value) || 0;
          const tolerance = config.DUPLICATE_DETECTION.AMOUNT_TOLERANCE || 0.01;
          const minValue = numValue * (1 - tolerance);
          const maxValue = numValue * (1 + tolerance);
          // Firestore requiere queries con índice para rangos complejos
          // Usamos >= y <= en queries separadas
          query = query
            .where(sanitizedField, '>=', minValue)
            .where(sanitizedField, '<=', maxValue);
        }
        // Para otros campos, buscar exacto
        else {
          const strValue = String(value).toLowerCase();
          query = query.where(sanitizedField, '==', strValue);
        }

        try {
          const snapshot = await query.limit(50).get();
          snapshot.forEach(doc => {
            const data = doc.data();
            // Evitar duplicados en los resultados
            if (!potentialMatches.some(m => m.uuid === doc.id)) {
              potentialMatches.push({
                uuid: doc.id,
                ...data
              });
            }
          });
        } catch (queryError) {
          // Si la query falla (ej: índice faltante), continuar con el siguiente campo
          logger.warning(`Query fallida para campo ${field}: ${queryError.message}`);
        }

        // Si ya encontramos suficientes matches, parar
        if (potentialMatches.length >= 50) break;
      }

      logger.info(`Encontrados ${potentialMatches.length} duplicados potenciales para ${sheetName}`, {
        sheetName,
        newRecord: this.maskSensitiveData(newRecord),
        foundCount: potentialMatches.length
      });

      return potentialMatches;

    } catch (error) {
      logger.error('Error buscando duplicados potenciales en Firestore', error);
      // No es crítico, retornar array vacío para continuar
      return [];
    }
  }

  /**
   * Detecta si un registro es duplicado usando detección determinística
   * @param {string} sheetName - Nombre de la hoja
   * @param {Object} newRecord - Nuevo registro
   * @param {Object} existingRecord - Registro existente
   * @returns {Object} Resultado de la detección
   */
  deterministicDuplicateCheck(sheetName, newRecord, existingRecord) {
    try {
      const uniqueFields = config.UNIQUE_FIELDS[sheetName];

      if (!uniqueFields || uniqueFields.length === 0) {
        return {
          isDuplicate: false,
          confidence: 0,
          method: 'no_unique_fields'
        };
      }

      let exactMatches = 0;
      let similarMatches = 0;
      let totalFields = uniqueFields.length;

      const fieldScores = {};

      for (const field of uniqueFields) {
        const sanitizedField = this.sanitizeFieldName(field);
        const newValue = newRecord[sanitizedField];
        const existingValue = existingRecord[sanitizedField];

        const similarity = this.calculateSimilarity(newValue, existingValue, field);
        fieldScores[field] = similarity;

        if (similarity >= 0.99) {
          exactMatches++;
        } else if (similarity >= config.DUPLICATE_DETECTION.EXACT_MATCH_THRESHOLD) {
          similarMatches++;
        }
      }

      // Calcular score global
      const avgSimilarity = Object.values(fieldScores).reduce((a, b) => a + b, 0) / totalFields;

      // Decisión determinística
      let isDuplicate = false;
      let confidence = avgSimilarity;
      let method = 'deterministic';

      // Duplicado exacto: todos los campos coinciden casi perfectamente
      if (exactMatches === totalFields) {
        isDuplicate = true;
        confidence = 0.99;
        method = 'exact_match';
      }
      // Duplicado muy probable: mayoría de campos coinciden
      else if ((exactMatches + similarMatches) >= totalFields && avgSimilarity >= config.DUPLICATE_DETECTION.EXACT_MATCH_THRESHOLD) {
        isDuplicate = true;
        confidence = avgSimilarity;
        method = 'high_similarity';
      }
      // Caso ambiguo: requiere análisis IA
      else if (avgSimilarity >= config.DUPLICATE_DETECTION.AI_ANALYSIS_THRESHOLD) {
        return {
          isDuplicate: null, // null = requiere análisis IA
          confidence: avgSimilarity,
          method: 'ambiguous_requires_ai',
          fieldScores
        };
      }

      return {
        isDuplicate,
        confidence,
        method,
        fieldScores
      };

    } catch (error) {
      logger.error('Error en detección determinística', error);
      return {
        isDuplicate: false,
        confidence: 0,
        method: 'error',
        error: error.message
      };
    }
  }

  /**
   * Analiza duplicados ambiguos usando Claude AI
   * @param {string} sheetName - Nombre de la hoja
   * @param {Object} newRecord - Nuevo registro
   * @param {Object} existingRecord - Registro existente
   * @param {Object} deterministicResult - Resultado del análisis determinístico
   * @returns {Object} Decisión de IA
   */
  async analyzeWithAI(sheetName, newRecord, existingRecord, deterministicResult) {
    try {
      if (!this.initialized) await this.initialize();

      const uniqueFields = config.UNIQUE_FIELDS[sheetName];

      const prompt = `Eres un experto en análisis de datos contables. Necesito que analices si dos registros son duplicados o transacciones diferentes.

**Contexto:**
- Tipo de hoja: ${sheetName}
- Campos clave para unicidad: ${uniqueFields.join(', ')}
- Similarity score determinístico: ${(deterministicResult.confidence * 100).toFixed(1)}%

**REGISTRO NUEVO:**
${JSON.stringify(this.maskSensitiveData(newRecord), null, 2)}

**REGISTRO EXISTENTE:**
${JSON.stringify(this.maskSensitiveData(existingRecord), null, 2)}

**Scores por campo:**
${JSON.stringify(deterministicResult.fieldScores, null, 2)}

**Tu tarea:**
1. Analiza si son el mismo registro (duplicado) o transacciones diferentes
2. Considera que pequeñas diferencias en montos o fechas pueden ser errores de captura
3. Considera el contexto de negocio (ej: dos ventas el mismo día pueden ser legítimas)

**Responde SOLO con un JSON válido en este formato:**
{
  "decision": "SKIP" | "INSERT" | "REPLACE" | "MERGE" | "REVIEW",
  "confidence": 0.0-1.0,
  "reasoning": "explicación detallada de tu decisión",
  "key_differences": ["lista de diferencias importantes"],
  "business_context": "contexto de negocio relevante"
}

**Decisiones:**
- SKIP: Es un duplicado, no insertar el nuevo registro
- INSERT: Son transacciones diferentes, insertar ambos
- REPLACE: El nuevo registro es una corrección del existente
- MERGE: Combinar información de ambos registros
- REVIEW: Caso muy ambiguo, requiere revisión manual`;

      const message = await this.anthropic.messages.create({
        model: config.CLAUDE.MODEL,
        max_tokens: 2000,
        temperature: 0.3,
        messages: [{
          role: 'user',
          content: prompt
        }]
      });

      const responseText = message.content[0].text;

      // Extraer JSON de la respuesta
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('Respuesta de IA no contiene JSON válido');
      }

      const aiDecision = JSON.parse(jsonMatch[0]);

      // Validar decisión
      const validDecisions = ['SKIP', 'INSERT', 'REPLACE', 'MERGE', 'REVIEW'];
      if (!validDecisions.includes(aiDecision.decision)) {
        throw new Error(`Decisión inválida: ${aiDecision.decision}`);
      }

      if (aiDecision.confidence < 0 || aiDecision.confidence > 1) {
        throw new Error(`Confidence inválido: ${aiDecision.confidence}`);
      }

      logger.info('Análisis IA completado', {
        sheetName,
        decision: aiDecision.decision,
        confidence: aiDecision.confidence,
        reasoning: aiDecision.reasoning
      });

      return {
        success: true,
        ...aiDecision,
        method: 'ai_analysis'
      };

    } catch (error) {
      logger.error('Error en análisis con IA', error);

      // Fallback: marcar para revisión manual
      return {
        success: false,
        decision: 'REVIEW',
        confidence: 0,
        reasoning: `Error en análisis IA: ${error.message}`,
        method: 'ai_error',
        error: error.message
      };
    }
  }

  /**
   * Procesa un registro y determina si es duplicado
   * @param {string} sheetName - Nombre de la hoja
   * @param {Object} newRecord - Nuevo registro
   * @param {Array} existingRecords - Registros existentes similares
   * @param {string} executionId - ID de ejecución
   * @returns {Object} Decisión final
   */
  async processDuplicateCheck(sheetName, newRecord, existingRecords, executionId) {
    try {
      // Si no hay registros existentes, no es duplicado
      if (!existingRecords || existingRecords.length === 0) {
        return {
          isDuplicate: false,
          action: 'INSERT',
          confidence: 1.0,
          method: 'no_existing_records',
          reasoning: 'No existen registros similares'
        };
      }

      // Analizar contra cada registro existente
      let bestMatch = null;
      let highestSimilarity = 0;

      for (const existingRecord of existingRecords) {
        const deterministicResult = this.deterministicDuplicateCheck(
          sheetName,
          newRecord,
          existingRecord
        );

        if (deterministicResult.confidence > highestSimilarity) {
          highestSimilarity = deterministicResult.confidence;
          bestMatch = {
            existingRecord,
            deterministicResult
          };
        }
      }

      if (!bestMatch) {
        return {
          isDuplicate: false,
          action: 'INSERT',
          confidence: 1.0,
          method: 'no_match',
          reasoning: 'No se encontraron coincidencias'
        };
      }

      // Caso 1: Decisión determinística clara (duplicado exacto)
      if (bestMatch.deterministicResult.isDuplicate === true) {
        await this.logDecision(
          sheetName,
          newRecord,
          bestMatch.existingRecord,
          'SKIP',
          bestMatch.deterministicResult.confidence,
          'Duplicado exacto detectado determinísticamente',
          bestMatch.deterministicResult,
          executionId
        );

        return {
          isDuplicate: true,
          action: 'SKIP',
          confidence: bestMatch.deterministicResult.confidence,
          method: bestMatch.deterministicResult.method,
          reasoning: 'Duplicado exacto',
          existingRecord: bestMatch.existingRecord
        };
      }

      // Caso 2: Claramente NO es duplicado
      if (bestMatch.deterministicResult.isDuplicate === false &&
          bestMatch.deterministicResult.confidence < config.DUPLICATE_DETECTION.AI_ANALYSIS_THRESHOLD) {
        return {
          isDuplicate: false,
          action: 'INSERT',
          confidence: 1 - bestMatch.deterministicResult.confidence,
          method: bestMatch.deterministicResult.method,
          reasoning: 'Registros suficientemente diferentes'
        };
      }

      // Caso 3: Caso ambiguo - requiere análisis IA
      logger.info('Caso ambiguo detectado, analizando con IA', {
        sheetName,
        similarity: bestMatch.deterministicResult.confidence
      });

      const aiDecision = await this.analyzeWithAI(
        sheetName,
        newRecord,
        bestMatch.existingRecord,
        bestMatch.deterministicResult
      );

      // Log de decisión de IA
      await this.logDecision(
        sheetName,
        newRecord,
        bestMatch.existingRecord,
        aiDecision.decision,
        aiDecision.confidence,
        aiDecision.reasoning,
        {
          ...bestMatch.deterministicResult,
          aiAnalysis: aiDecision
        },
        executionId
      );

      // Si la confianza de IA es baja, marcar para revisión
      if (aiDecision.confidence < config.DUPLICATE_DETECTION.AI_CONFIDENCE_THRESHOLD) {
        await this.createConflict(
          sheetName,
          newRecord,
          bestMatch.existingRecord,
          aiDecision,
          executionId
        );

        return {
          isDuplicate: null,
          action: 'REVIEW',
          confidence: aiDecision.confidence,
          method: 'ai_low_confidence',
          reasoning: aiDecision.reasoning,
          aiDecision
        };
      }

      // Ejecutar decisión de IA
      const actionMap = {
        'SKIP': { isDuplicate: true, action: 'SKIP' },
        'INSERT': { isDuplicate: false, action: 'INSERT' },
        'REPLACE': { isDuplicate: true, action: 'REPLACE' },
        'MERGE': { isDuplicate: true, action: 'MERGE' },
        'REVIEW': { isDuplicate: null, action: 'REVIEW' }
      };

      const result = actionMap[aiDecision.decision] || { isDuplicate: null, action: 'REVIEW' };

      return {
        ...result,
        confidence: aiDecision.confidence,
        method: 'ai_decision',
        reasoning: aiDecision.reasoning,
        aiDecision,
        existingRecord: bestMatch.existingRecord
      };

    } catch (error) {
      logger.error('Error procesando verificación de duplicados', error);

      // En caso de error, ser conservador: marcar para revisión
      return {
        isDuplicate: null,
        action: 'REVIEW',
        confidence: 0,
        method: 'error',
        reasoning: `Error: ${error.message}`,
        error: error.message
      };
    }
  }

  /**
   * Calcula similarity entre dos valores
   * @param {*} value1 - Primer valor
   * @param {*} value2 - Segundo valor
   * @param {string} fieldName - Nombre del campo
   * @returns {number} Score de similarity (0-1)
   */
  calculateSimilarity(value1, value2, fieldName) {
    // Valores nulos o undefined
    if (value1 === null || value1 === undefined || value2 === null || value2 === undefined) {
      return value1 === value2 ? 1 : 0;
    }

    // Convertir a string para comparación
    const str1 = String(value1).toLowerCase().trim();
    const str2 = String(value2).toLowerCase().trim();

    // Exactamente iguales
    if (str1 === str2) {
      return 1.0;
    }

    // Para fechas
    if (fieldName.toLowerCase().includes('fecha') || fieldName.toLowerCase().includes('date')) {
      const date1 = new Date(value1);
      const date2 = new Date(value2);

      if (!isNaN(date1) && !isNaN(date2)) {
        const diffDays = Math.abs(date1 - date2) / (1000 * 60 * 60 * 24);
        if (diffDays <= config.DUPLICATE_DETECTION.DATE_TOLERANCE_DAYS) {
          return 1 - (diffDays / config.DUPLICATE_DETECTION.DATE_TOLERANCE_DAYS) * 0.1;
        }
        return 0;
      }
    }

    // Para números/montos
    if (!isNaN(value1) && !isNaN(value2)) {
      const num1 = parseFloat(value1);
      const num2 = parseFloat(value2);

      if (num1 === 0 && num2 === 0) return 1.0;
      if (num1 === 0 || num2 === 0) return 0;

      const diff = Math.abs(num1 - num2);
      const avg = (Math.abs(num1) + Math.abs(num2)) / 2;
      const percentDiff = diff / avg;

      if (percentDiff <= config.DUPLICATE_DETECTION.AMOUNT_TOLERANCE) {
        return 1 - (percentDiff / config.DUPLICATE_DETECTION.AMOUNT_TOLERANCE) * 0.1;
      }

      return Math.max(0, 1 - percentDiff);
    }

    // Para strings: Levenshtein distance normalizado
    return this.levenshteinSimilarity(str1, str2);
  }

  /**
   * Calcula similarity usando distancia de Levenshtein
   * @param {string} str1 - Primera string
   * @param {string} str2 - Segunda string
   * @returns {number} Score (0-1)
   */
  levenshteinSimilarity(str1, str2) {
    const len1 = str1.length;
    const len2 = str2.length;

    if (len1 === 0 || len2 === 0) {
      return 0;
    }

    const matrix = Array(len1 + 1).fill(null).map(() => Array(len2 + 1).fill(0));

    for (let i = 0; i <= len1; i++) matrix[i][0] = i;
    for (let j = 0; j <= len2; j++) matrix[0][j] = j;

    for (let i = 1; i <= len1; i++) {
      for (let j = 1; j <= len2; j++) {
        const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
        matrix[i][j] = Math.min(
          matrix[i - 1][j] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j - 1] + cost
        );
      }
    }

    const distance = matrix[len1][len2];
    const maxLen = Math.max(len1, len2);

    return 1 - (distance / maxLen);
  }

  /**
   * Sanitiza nombre de campo
   */
  sanitizeFieldName(name) {
    return name.toString()
      .toLowerCase()
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/^[0-9]/, 'col_$&')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
  }

  /**
   * Enmascara datos sensibles para logging
   */
  maskSensitiveData(record) {
    const masked = { ...record };

    // Campos a enmascarar parcialmente
    const sensitiveFields = ['referencia', 'num_factura', 'cliente', 'nombre'];

    for (const field of sensitiveFields) {
      if (masked[field] && typeof masked[field] === 'string') {
        const value = masked[field];
        if (value.length > 4) {
          masked[field] = value.substring(0, 4) + '***' + value.substring(value.length - 2);
        }
      }
    }

    // Remover campos de metadata innecesarios para análisis
    delete masked.backup_date;
    delete masked.backup_execution_id;
    delete masked.row_number;

    return masked;
  }

  /**
   * Registra una decisión de duplicados en Firestore
   */
  async logDecision(sheetName, newRecord, existingRecord, decision, confidence, reasoning, analysis, executionId) {
    try {
      if (!this.initialized) await this.initialize();

      await this.firestore.collection('duplicate_decisions').add({
        sheetName,
        decision,
        confidence,
        reasoning: reasoning ? reasoning.substring(0, 500) : null,
        analysis: analysis || null,
        newRecordId: newRecord?.uuid || null,
        existingRecordId: existingRecord?.uuid || null,
        executionId,
        created_at: new Date()
      });

      logger.info('Decisión de duplicado registrada en Firestore', {
        sheetName,
        decision,
        confidence,
        executionId
      });
    } catch (error) {
      logger.error('Error logging decisión de duplicado', error);
    }
  }

  /**
   * Crea un registro de conflicto para revisión manual en Firestore
   */
  async createConflict(sheetName, newRecord, existingRecord, aiDecision, executionId) {
    try {
      if (!this.initialized) await this.initialize();

      await this.firestore.collection('duplicate_conflicts').add({
        sheetName,
        status: 'pending_review',
        aiConfidence: aiDecision?.confidence || 0,
        aiDecision: aiDecision?.decision || 'REVIEW',
        aiReasoning: aiDecision?.reasoning || null,
        newRecord: this.maskSensitiveData(newRecord),
        existingRecord: this.maskSensitiveData(existingRecord),
        executionId,
        created_at: new Date(),
        resolved_at: null,
        resolved_by: null,
        resolution: null
      });

      logger.warning('Conflicto de duplicado creado para revisión manual en Firestore', {
        sheetName,
        aiConfidence: aiDecision?.confidence,
        executionId
      });
    } catch (error) {
      logger.error('Error creando conflicto de duplicado', error);
    }
  }
}

module.exports = new DuplicateDetectionService();
