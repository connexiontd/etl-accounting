/**
 * Clasificador de operaciones bancarias usando Knowledge Base separado
 * Categorías: POS, COMISIONES, TRANSFERENCIAS, MOV_INTERNOS (y nuevas si es necesario)
 */

const Anthropic = require('@anthropic-ai/sdk');
const config = require('../config');
const logger = require('../utils/logger');
const knowledgeBaseService = require('./knowledgeBaseService');

class BankOperationClassifier {
  constructor() {
    this.client = new Anthropic({
      apiKey: config.ANTHROPIC_API_KEY
    });
    this.model = 'claude-3-haiku-20240307'; // Modelo barato
    this.stats = {
      fromKB: 0,
      fromClaude: 0,
      newPatterns: 0
    };
  }

  /**
   * Inicializa el Knowledge Base (carga patrones existentes)
   */
  async initializeKnowledgeBase() {
    try {
      const patterns = await knowledgeBaseService.loadKnowledgeBase();
      logger.info('Knowledge Base cargado para clasificación bancaria', {
        totalPatterns: patterns.length,
        bankPatterns: patterns.filter(p => p.sheet === 'BANCO' || !p.sheet).length
      });
      return true;
    } catch (error) {
      logger.warning('Error cargando KB, continuando sin KB', error);
      return false;
    }
  }

  /**
   * Detecta movimientos internos entre transacciones
   * Criterios:
   * - Mismo número de referencia
   * - Montos opuestos (uno positivo, otro negativo)
   * - Mismo día (o muy cerca si es muy obvio)
   */
  detectMovimientosInternos(transactions) {
    const movInternosMap = new Map(); // ref -> list of transactions

    // Agrupar por referencia
    for (const tx of transactions) {
      if (!tx.referencia || tx.referencia.trim() === '') continue;

      const ref = tx.referencia.trim();
      if (!movInternosMap.has(ref)) {
        movInternosMap.set(ref, []);
      }
      movInternosMap.get(ref).push(tx);
    }

    const movInternosIndices = new Set();

    // Analizar cada grupo de referencias
    for (const [ref, txGroup] of movInternosMap.entries()) {
      if (txGroup.length < 2) continue;

      // Buscar pares con montos opuestos
      for (let i = 0; i < txGroup.length; i++) {
        for (let j = i + 1; j < txGroup.length; j++) {
          const tx1 = txGroup[i];
          const tx2 = txGroup[j];

          const monto1 = parseFloat(tx1.montoBs || tx1.montoUsd || 0);
          const monto2 = parseFloat(tx2.montoBs || tx2.montoUsd || 0);

          // Verificar montos opuestos (uno positivo, otro negativo)
          const sumAbsoluta = Math.abs(monto1) + Math.abs(monto2);
          const sumAlgebrica = monto1 + monto2;

          // Si la suma algebraica es ~0 y la suma absoluta no es 0, son opuestos
          if (sumAbsoluta > 0 && Math.abs(sumAlgebrica) < 0.01) {
            // Verificar fechas
            const fecha1 = new Date(tx1.fecha);
            const fecha2 = new Date(tx2.fecha);
            const daysDiff = Math.abs((fecha1 - fecha2) / (1000 * 60 * 60 * 24));

            // Mismo día O muy obvio (mismo ref + montos opuestos)
            if (daysDiff <= 1 || (daysDiff <= 7 && Math.abs(monto1) === Math.abs(monto2))) {
              movInternosIndices.add(tx1.__originalIndex);
              movInternosIndices.add(tx2.__originalIndex);

              logger.info('Movimiento interno detectado', {
                ref,
                monto1,
                monto2,
                fecha1: tx1.fecha,
                fecha2: tx2.fecha,
                daysDiff
              });
            }
          }
        }
      }
    }

    return movInternosIndices;
  }

  /**
   * Clasifica una transacción bancaria usando KB + Claude
   */
  async classifyTransaction(transaction, useKB = true) {
    try {
      let classification = null;
      let usedKB = false;

      // Paso 1: Buscar en Knowledge Base
      if (useKB) {
        const match = await knowledgeBaseService.findBestMatch(transaction, 'BANCO');

        if (match && !match.shouldUseClaude) {
          // Usar clasificación del KB
          classification = match.pattern.tipoOp || match.pattern.tipoOpCod;
          usedKB = true;
          this.stats.fromKB++;

          logger.info('Clasificación desde KB', {
            patron: match.pattern.patron,
            classification,
            similarity: (match.similarity * 100).toFixed(1) + '%'
          });

          // Registrar uso del patrón
          await knowledgeBaseService.recordPatternUsage(match.pattern.id);

          return classification.toUpperCase();
        }
      }

      // Paso 2: Clasificar con Claude
      const prompt = this.buildClassificationPrompt(transaction);

      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: 100,
        messages: [{
          role: 'user',
          content: prompt
        }]
      });

      classification = response.content[0].text.trim().toUpperCase();
      this.stats.fromClaude++;

      logger.info('Clasificación desde Claude', {
        classification,
        descripcion: transaction.descripcion?.substring(0, 50)
      });

      // Paso 3: Guardar nuevo patrón en KB para aprendizaje
      if (useKB && classification !== 'PENDIENTE_X_CLASIFICAR') {
        const patternData = {
          patron: transaction.descripcion || transaction.beneficiario || 'Sin descripción',
          tipoOp: classification,
          beneficiario: transaction.beneficiario || '',
          sheet: 'BANCO',
          confianza: 85,
          notas: 'Aprendido de clasificación bancaria'
        };

        const added = await knowledgeBaseService.addPattern(patternData);
        if (added) {
          this.stats.newPatterns++;
          logger.success('Nuevo patrón añadido al KB', {
            patron: patternData.patron.substring(0, 50),
            tipoOp: classification
          });
        }
      }

      // Validar que la clasificación es una categoría válida
      const validCategories = ['POS', 'COMISIONES', 'TRANSFERENCIAS', 'MOV_INTERNOS'];

      // Si no es una categoría conocida pero Claude la sugiere, permitirla
      if (!validCategories.includes(classification) && classification.length > 0) {
        logger.info('Nueva categoría creada', { category: classification });
      }

      return classification;

    } catch (error) {
      logger.error('Error clasificando transacción', error);
      return 'PENDIENTE_X_CLASIFICAR';
    }
  }

  /**
   * Construye el prompt para clasificación
   */
  buildClassificationPrompt(transaction) {
    return `Clasifica esta operación bancaria en UNA de estas categorías:
- POS: Puntos de venta (débito/crédito en comercios)
- COMISIONES: Comisiones bancarias (mensual, transferencias, etc.)
- TRANSFERENCIAS: Transferencias bancarias o pago móvil
- MOV_INTERNOS: Movimientos entre cuentas de la empresa
- Si no encaja en ninguna, sugiere una nueva categoría específica en MAYÚSCULAS

Datos de la transacción:
Fecha: ${transaction.fecha}
Descripción: ${transaction.descripcion || 'N/A'}
Monto Bs: ${transaction.montoBs || 'N/A'}
Monto USD: ${transaction.montoUsd || 'N/A'}
Referencia: ${transaction.referencia || 'N/A'}
Tipo Operación: ${transaction.tipoOp || 'N/A'}
Beneficiario: ${transaction.beneficiario || 'N/A'}

Responde SOLO con el nombre de la categoría en MAYÚSCULAS, sin explicaciones.`;
  }

  /**
   * Clasifica todas las transacciones bancarias de un día
   */
  async classifyDayTransactions(transactions) {
    try {
      if (!transactions || transactions.length === 0) {
        return {
          success: true,
          classified: 0,
          total: 0,
          results: [],
          stats: {
            fromKB: 0,
            fromClaude: 0,
            newPatterns: 0,
            movInternos: 0
          }
        };
      }

      // Resetear estadísticas
      this.stats = {
        fromKB: 0,
        fromClaude: 0,
        newPatterns: 0
      };

      logger.info('Iniciando clasificación bancaria', {
        total: transactions.length
      });

      // Agregar índice original para tracking
      transactions.forEach((tx, idx) => {
        tx.__originalIndex = idx;
      });

      // Paso 1: Detectar movimientos internos
      const movInternosIndices = this.detectMovimientosInternos(transactions);

      logger.info('Movimientos internos detectados', {
        count: movInternosIndices.size
      });

      // Paso 2: Clasificar el resto con KB/Claude
      const results = [];
      let classified = 0;
      let errors = 0;

      for (let i = 0; i < transactions.length; i++) {
        const tx = transactions[i];

        let classification;

        // Si es movimiento interno, marcar directamente
        if (movInternosIndices.has(i)) {
          classification = 'MOV_INTERNOS';
        } else {
          // Clasificar con KB/Claude
          classification = await this.classifyTransaction(tx, true);
        }

        results.push({
          rowNumber: tx.__rowNumber,
          fecha: tx.fecha,
          descripcion: tx.descripcion?.substring(0, 50),
          classification
        });

        if (classification !== 'PENDIENTE_X_CLASIFICAR') {
          classified++;
        } else {
          errors++;
        }
      }

      const finalStats = {
        fromKB: this.stats.fromKB,
        fromClaude: this.stats.fromClaude,
        newPatterns: this.stats.newPatterns,
        movInternos: movInternosIndices.size
      };

      logger.success('Clasificación completada', {
        total: transactions.length,
        classified,
        errors,
        stats: finalStats
      });

      return {
        success: true,
        total: transactions.length,
        classified,
        errors,
        results,
        stats: finalStats
      };

    } catch (error) {
      logger.error('Error en clasificación de día', error);
      throw error;
    }
  }
}

// Export singleton
const bankOperationClassifier = new BankOperationClassifier();

module.exports = bankOperationClassifier;
