/**
 * Document Orchestrator
 * Coordina todo el flujo de procesamiento de documentos
 * Detecta tipo, procesa, categoriza, normaliza y escribe a Google Sheets
 */

const logger = require('../utils/logger');
const normalizer = require('../utils/normalizer');
const documentDetector = require('../utils/documentDetector');
const systemDocumentParser = require('./systemDocumentParser');
const claudeService = require('./claudeService');
const kbService = require('./knowledgeBaseService');
const transactionProcessor = require('./transactionProcessor');
// MIGRACIÓN: Firestore en lugar de BigQuery (2025-12-02)
const firestoreService = require('./firestoreService');
const duplicateDetector = require('./duplicateDetector');
const pdfPageSplitter = require('./pdfPageSplitter');
const googleDriveService = require('./googleDriveService');
const config = require('../config');

class DocumentOrchestrator {
  /**
   * Procesa un documento completo
   * @param {Buffer} fileBuffer - Buffer del archivo
   * @param {string} fileName - Nombre del archivo
   * @param {Object} options - Opciones de procesamiento
   * @returns {Object} Resultado del procesamiento
   */
  async processDocument(fileBuffer, fileName, options = {}) {
    const startTime = Date.now();

    try {
      logger.info('Iniciando procesamiento de documento', {
        fileName,
        fileSize: fileBuffer.length,
        targetSheet: options.targetSheet
      });

      // Paso 1: Verificar si es un PDF y dividirlo por páginas
      const fileType = this.getFileType(fileName);
      // DESACTIVADO: No dividir PDFs en páginas individuales
      const shouldSplitPDF = false; // fileType === 'PDF' && options.splitPages !== false;

      if (shouldSplitPDF && pdfPageSplitter.isPDF(fileBuffer)) {
        logger.info('PDF detectado, dividiendo por páginas...');
        return await this.processPDFByPages(fileBuffer, fileName, options);
      }

      // Paso 2: Detectar tipo de documento (SISTEMA vs EXTERNO)
      // Si es una página de un split, forzar uso de Claude
      let documentType;
      if (options.isPageFromSplit) {
        documentType = 'EXTERNO';
        logger.info('Página de split detectada - forzando uso de Claude', {
          pageNumber: options.pageNumber,
          totalPages: options.totalPages
        });
      } else {
        const textPreview = await this.extractTextPreview(fileBuffer, fileName);
        documentType = documentDetector.detectDocumentType(fileName, textPreview);
        logger.info('Tipo de documento detectado', { documentType });
      }

      let transactions = [];
      let categories = [];
      let usedClaude = false;
      let usedKB = false;
      let tokensUsed = 0;
      let claudeDecisions = 0;

      // Paso 3: Extraer transacciones según tipo de documento
      if (documentType === 'SISTEMA') {
        // Documentos del sistema: parsing directo (gratis!)
        const result = await systemDocumentParser.parseDocument(fileBuffer, fileName);
        transactions = result.transactions;
        categories = result.categories;

        logger.success('Documento SISTEMA procesado sin Claude', {
          transactions: transactions.length,
          categories: categories.length
        });

      } else {
        // Documentos externos: usar Claude para extracción
        usedClaude = true;

        logger.info('🤖 Llamando a Claude para extraer transacciones', {
          fileName,
          fileSize: fileBuffer.length,
          targetSheet: options.targetSheet,
          isPageFromSplit: options.isPageFromSplit || false,
          pageNumber: options.pageNumber
        });

        const extractionResult = await this.extractWithClaude(
          fileBuffer,
          fileName,
          options.targetSheet
        );

        transactions = extractionResult.transactions;
        tokensUsed += extractionResult.tokensUsed;

        logger.success('✅ Claude procesó el documento', {
          transactions: transactions.length,
          tokensUsed: extractionResult.tokensUsed
        });
      }

      // Paso 3: Normalizar transacciones
      transactions = transactionProcessor.normalizeTransactions(transactions);

      logger.info('Transacciones normalizadas', { count: transactions.length });

      // Paso 4: Detectar y filtrar duplicados
      // NOTA: La deduplicación ahora se maneja directamente en BigQuery
      let duplicateCount = 0;
      let duplicateDetails = [];

      logger.info('Deduplicación se hará en BigQuery durante inserción');

      // Paso 5: Categorizar si es necesario (solo para TRANSACCIONES)
      if (options.targetSheet === config.SHEETS.TRANSACCIONES) {
        const categorizationResult = await this.categorizeTransactions(transactions);

        transactions = categorizationResult.transactions;
        usedKB = categorizationResult.usedKB;
        usedClaude = usedClaude || categorizationResult.usedClaude;
        tokensUsed += categorizationResult.tokensUsed;
        claudeDecisions = categorizationResult.claudeDecisions;

        logger.success('Transacciones categorizadas', {
          usedKB: categorizationResult.kbMatches,
          usedClaude: categorizationResult.claudeDecisions,
          tokensUsed: categorizationResult.tokensUsed
        });
      }

      // Paso 6: Validar transacciones
      const validationResult = transactionProcessor.validateTransactions(
        transactions,
        options.targetSheet
      );

      const validTransactions = validationResult.valid;
      const invalidCount = validationResult.invalid.length;

      if (invalidCount > 0) {
        logger.warning('Transacciones inválidas encontradas', { count: invalidCount });
      }

      // Paso 7: Obtener tasa BCV
      const tasaBCV = await firestoreService.getExchangeRate();

      logger.info('Tasa BCV obtenida', { tasa: tasaBCV });

      // Paso 8: Preparar metadata
      const metadata = {
        lote: options.lote || normalizer.generateUUID(),
        org: options.org || '',
        persona: options.persona || '',
        url: options.url || '',
        tasaBCV: tasaBCV,
        modo: 'BCV'
      };

      logger.info('Metadata preparada', { lote: metadata.lote });

      // Paso 9: Escribir a BigQuery (con deduplicación automática)
      let insertResult = { inserted: 0, duplicates: 0, errors: 0 };

      if (validTransactions.length > 0 && !options.dryRun) {
        insertResult = await firestoreService.insertTransactions(
          options.targetSheet,
          validTransactions,
          metadata
        );

        duplicateCount = insertResult.duplicates;
        duplicateDetails = insertResult.duplicateDetails || [];

        logger.success('✅ Transacciones escritas a BigQuery', {
          table: firestoreService.getTableName(options.targetSheet),
          inserted: insertResult.inserted,
          duplicates: insertResult.duplicates,
          errors: insertResult.errors
        });
      }

      // Paso 9.5: Subir archivo a Google Drive
      let driveFileInfo = null;
      if (!options.dryRun && options.gcsUri && options.org) {
        try {
          logger.info('📤 Subiendo archivo a Google Drive', {
            gcsUri: options.gcsUri,
            organization: options.org,
            sheetType: options.targetSheet
          });

          driveFileInfo = await googleDriveService.uploadFromGCSToDrive(
            options.gcsUri,
            options.org,
            options.targetSheet,
            {
              lote: metadata.lote,
              fileName: fileName,
              transactionsProcessed: validTransactions.length,
              transactionsWritten: insertResult.inserted,
              transactionsDuplicated: insertResult.duplicates,
              processedAt: new Date().toISOString()
            }
          );

          logger.success('✅ Archivo subido a Google Drive', {
            fileId: driveFileInfo.fileId,
            fileName: driveFileInfo.fileName,
            link: driveFileInfo.webViewLink
          });

          // Actualizar metadata con link de Drive
          metadata.driveFileId = driveFileInfo.fileId;
          metadata.driveLink = driveFileInfo.webViewLink;

        } catch (error) {
          logger.error('❌ Error subiendo a Google Drive (continuando sin Drive)', error);
          // No fallar el proceso completo si falla el upload a Drive
        }
      }

      // Paso 10: Registrar en LOG
      const duration = Date.now() - startTime;

      if (!options.dryRun) {
        // TODO: Implementar writeLog persistente
        logger.info('📋 Log entry', {
          lote: metadata.lote,
          tipo: documentType,
          table: firestoreService.getTableName(options.targetSheet),
          archivo: fileName,
          txEscritas: insertResult.inserted,
          txDuplicadas: duplicateCount,
          duracion: duration
        });
      }

      // Retornar resultado
      return {
        success: true,
        documentType,
        stats: {
          totalExtracted: transactions.length,
          totalProcessed: validTransactions.length,
          totalWritten: insertResult.inserted,
          totalDuplicates: duplicateCount,
          totalInvalid: invalidCount,
          categoriesFound: categories.length
        },
        usage: {
          usedClaude,
          usedKB,
          tokensUsed,
          claudeDecisions,
          cost: (tokensUsed / 1000000) * 3 // $3 per million tokens
        },
        performance: {
          duration,
          transactionsPerSecond: validTransactions.length / (duration / 1000)
        },
        metadata: {
          lote: metadata.lote,
          org: metadata.org,
          tasaBCV: metadata.tasaBCV,
          driveFileId: metadata.driveFileId || null,
          driveLink: metadata.driveLink || null
        },
        drive: driveFileInfo ? {
          uploaded: true,
          fileId: driveFileInfo.fileId,
          fileName: driveFileInfo.fileName,
          webViewLink: driveFileInfo.webViewLink,
          folderId: driveFileInfo.folderId
        } : {
          uploaded: false,
          reason: !options.gcsUri ? 'No GCS URI provided' : !options.org ? 'No organization provided' : 'Drive upload disabled'
        }
      };

    } catch (error) {
      const duration = Date.now() - startTime;

      logger.error('Error procesando documento', error, { fileName });

      // Log error
      if (!options.dryRun) {
        await this.writeLog({
          lote: options.lote || normalizer.generateUUID(),
          tipo: 'DESCONOCIDO',
          sheet: options.targetSheet || '',
          archivo: fileName,
          tipoDoc: this.getFileType(fileName),
          filasInicio: 0,
          filasFin: 0,
          txExtraidas: 0,
          txProcesadas: 0,
          txDuplicadas: 0,
          txEscritas: 0,
          kbUsado: false,
          claudeDecisiones: 0,
          errores: 1,
          tokensIn: 0,
          tokensOut: 0,
          duracion: duration,
          org: options.org || '',
          responsable: options.persona || '',
          ip: options.ip || '',
          pais: options.country || '',
          trUrl: options.url || '',
          estado: 'ERROR',
          errorMsg: error.message
        });
      }

      throw error;
    }
  }

  /**
   * Extrae vista previa de texto del archivo
   */
  async extractTextPreview(fileBuffer, fileName) {
    try {
      const fileType = this.getFileType(fileName);

      if (fileType === 'Excel') {
        const XLSX = require('xlsx');
        const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const csv = XLSX.utils.sheet_to_csv(worksheet, { FS: ' ', RS: '\n' });

        // Primeras 500 caracteres
        return csv.substring(0, 500);
      }

      // Para PDFs, retornar vacío (detectaremos por nombre)
      return '';

    } catch (error) {
      logger.error('Error extrayendo vista previa', error);
      return '';
    }
  }

  /**
   * Valida que un buffer sea realmente un PDF válido
   */
  validatePDF(fileBuffer) {
    try {
      // PDF debe tener al menos 8 bytes
      if (fileBuffer.length < 8) {
        return false;
      }

      // PDF debe empezar con "%PDF-" (magic number)
      const header = fileBuffer.toString('utf8', 0, 5);
      return header === '%PDF-';
    } catch (error) {
      logger.error('Error validando PDF', error);
      return false;
    }
  }

  /**
   * Extrae transacciones usando Claude
   */
  async extractWithClaude(fileBuffer, fileName, sheetType) {
    const fileType = this.getFileType(fileName);

    if (fileType === 'PDF' || fileType === 'Image') {
      // Validar que realmente sea un PDF
      if (fileType === 'PDF' && !this.validatePDF(fileBuffer)) {
        const actualHeader = fileBuffer.length >= 8
          ? fileBuffer.toString('utf8', 0, Math.min(8, fileBuffer.length))
          : '(vacío)';

        throw new Error(
          `El archivo "${fileName}" tiene extensión .pdf pero no es un PDF válido. ` +
          `Header encontrado: "${actualHeader}". ` +
          `Posibles causas: archivo corrupto, Excel renombrado, o descarga incompleta desde Tally.`
        );
      }

      // Usar extracción de PDF
      return await claudeService.extractTransactionsFromPDF(fileBuffer, sheetType);

    } else if (fileType === 'Excel' || fileType === 'CSV') {
      // Convertir a texto y extraer
      const XLSX = require('xlsx');
      const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(worksheet);

      return await claudeService.extractTransactionsFromText(csv, sheetType);

    } else {
      throw new Error(`Tipo de archivo no soportado: ${fileType}`);
    }
  }

  /**
   * Categoriza transacciones usando KB + Claude
   */
  async categorizeTransactions(transactions) {
    let kbMatches = 0;
    let claudeDecisions = 0;
    let tokensUsed = 0;
    const categorized = [];

    for (const tx of transactions) {
      // Si ya tiene categorización, no hacer nada
      if (tx.codOp && tx.tipoOp) {
        categorized.push(tx);
        continue;
      }

      // Categorizar con sistema híbrido
      const result = await claudeService.categorizeTransaction(tx, config.SHEETS.TRANSACCIONES);

      // Actualizar transacción con categorización
      const categorizedTx = {
        ...tx,
        codOp: result.codOp,
        tipoOpCod: result.tipoOpCod,
        tipoOp: result.tipoOp,
        beneficiario: result.beneficiario || tx.beneficiario || tx.descripcion
      };

      categorized.push(categorizedTx);

      // Contadores
      if (result.usedKB) kbMatches++;
      if (result.usedClaude) claudeDecisions++;
      tokensUsed += result.tokensUsed || 0;
    }

    return {
      transactions: categorized,
      usedKB: kbMatches > 0,
      usedClaude: claudeDecisions > 0,
      kbMatches,
      claudeDecisions,
      tokensUsed
    };
  }

  /**
   * Escribe entrada en LOG
   */
  async writeLog(logData) {
    try {
      const timestamp = normalizer.normalizeTimestamp();
      const idLog = normalizer.generateUUID();

      const logRow = [
        timestamp,                        // A: MT
        idLog,                            // B: ID_LOG
        logData.lote,                     // C: LOTE
        logData.tipo,                     // D: TIPO (SISTEMA/EXTERNO)
        logData.sheet,                    // E: SHEET
        logData.archivo,                  // F: ARCHIVO
        logData.tipoDoc,                  // G: TIPO_DOC (PDF/Excel/CSV)
        logData.filasInicio,              // H: FILAS_INICIO
        logData.filasFin,                 // I: FILAS_FIN
        logData.txExtraidas,              // J: TX_EXTRAIDAS
        logData.txProcesadas,             // K: TX_PROCESADAS
        logData.txDuplicadas,             // L: TX_DUPLICADAS
        logData.txEscritas,               // M: TX_ESCRITAS
        logData.kbUsado ? 'SÍ' : 'NO',    // N: KB_USADO
        logData.claudeDecisiones,         // O: CLAUDE_DECISIONES
        logData.errores,                  // P: ERRORES
        logData.tokensIn,                 // Q: TOKENS_IN
        logData.tokensOut,                // R: TOKENS_OUT
        logData.duracion,                 // S: DURACION (ms)
        logData.org,                      // T: ORG
        logData.responsable,              // U: RESPONSABLE
        logData.ip,                       // V: IP
        logData.pais,                     // W: PAIS
        logData.trUrl,                    // X: TR_URL
        logData.estado,                   // Y: ESTADO
        logData.errorMsg                  // Z: ERROR_MSG
      ];

      await sheetsService.appendRow(config.SHEETS.LOG, logRow);

      logger.success('Entrada de LOG escrita', { idLog });

    } catch (error) {
      logger.error('Error escribiendo LOG', error);
      // No fallar el proceso principal si falla el logging
    }
  }

  /**
   * Determina tipo de archivo por extensión
   */
  getFileType(fileName) {
    const ext = fileName.split('.').pop().toLowerCase();

    const typeMap = {
      'pdf': 'PDF',
      'xls': 'Excel',
      'xlsx': 'Excel',
      'csv': 'CSV',
      'png': 'Image',
      'jpg': 'Image',
      'jpeg': 'Image'
    };

    return typeMap[ext] || 'Desconocido';
  }

  /**
   * Procesa un PDF dividiéndolo por páginas
   * @param {Buffer} fileBuffer - Buffer del PDF completo
   * @param {string} fileName - Nombre del archivo
   * @param {Object} options - Opciones de procesamiento
   * @returns {Object} Resultado del procesamiento agregado
   */
  async processPDFByPages(fileBuffer, fileName, options = {}) {
    const overallStartTime = Date.now();

    try {
      // Dividir el PDF en páginas
      const pages = await pdfPageSplitter.splitPDF(fileBuffer, fileName);

      logger.info('📄 PDF dividido en páginas', {
        fileName,
        totalPages: pages.length,
        targetSheet: options.targetSheet,
        pagesDetail: pages.map(p => ({
          pageNum: p.pageNumber,
          bufferSize: p.buffer?.length || 0,
          hasBuffer: !!p.buffer
        }))
      });

      if (pages.length === 0) {
        logger.warning('⚠️ PDF split retornó 0 páginas - posible problema en pdfPageSplitter');
        throw new Error('PDF split falló: 0 páginas generadas');
      }

      // Estadísticas agregadas
      let aggregatedStats = {
        totalExtracted: 0,
        totalProcessed: 0,
        totalWritten: 0,
        totalDuplicates: 0,
        totalInvalid: 0,
        categoriesFound: 0,
        pagesProcessed: 0,
        pagesWithErrors: 0
      };

      let aggregatedUsage = {
        usedClaude: false,
        usedKB: false,
        tokensUsed: 0,
        claudeDecisions: 0,
        cost: 0
      };

      const pageResults = [];
      const pageErrors = [];

      // Procesar cada página individualmente
      for (const page of pages) {
        try {
          logger.info(`Procesando página ${page.pageNumber}/${page.totalPages}`, {
            fileName: page.fileName,
            size: page.buffer.length
          });

          // Crear opciones específicas para esta página
          const pageOptions = {
            ...options,
            splitPages: false, // Evitar recursión
            pageNumber: page.pageNumber,
            totalPages: page.totalPages,
            isPageFromSplit: true
          };

          // Procesar esta página como un documento individual
          logger.info(`🔄 Iniciando procesamiento de página ${page.pageNumber}/${page.totalPages}`);

          const pageResult = await this.processDocument(
            page.buffer,
            page.fileName,
            pageOptions
          );

          logger.info(`📊 Resultado de página ${page.pageNumber}/${page.totalPages}:`, {
            extracted: pageResult.stats.totalExtracted,
            processed: pageResult.stats.totalProcessed,
            written: pageResult.stats.totalWritten,
            usedClaude: pageResult.usage.usedClaude,
            tokensUsed: pageResult.usage.tokensUsed
          });

          // Agregar a estadísticas totales
          aggregatedStats.totalExtracted += pageResult.stats.totalExtracted;
          aggregatedStats.totalProcessed += pageResult.stats.totalProcessed;
          aggregatedStats.totalWritten += pageResult.stats.totalWritten;
          aggregatedStats.totalDuplicates += pageResult.stats.totalDuplicates;
          aggregatedStats.totalInvalid += pageResult.stats.totalInvalid;
          aggregatedStats.categoriesFound += pageResult.stats.categoriesFound;
          aggregatedStats.pagesProcessed++;

          aggregatedUsage.usedClaude = aggregatedUsage.usedClaude || pageResult.usage.usedClaude;
          aggregatedUsage.usedKB = aggregatedUsage.usedKB || pageResult.usage.usedKB;
          aggregatedUsage.tokensUsed += pageResult.usage.tokensUsed;
          aggregatedUsage.claudeDecisions += pageResult.usage.claudeDecisions;
          aggregatedUsage.cost += pageResult.usage.cost;

          pageResults.push({
            pageNumber: page.pageNumber,
            success: true,
            stats: pageResult.stats
          });

          logger.success(`Página ${page.pageNumber}/${page.totalPages} procesada exitosamente`, {
            extracted: pageResult.stats.totalExtracted,
            written: pageResult.stats.totalWritten
          });

        } catch (error) {
          aggregatedStats.pagesWithErrors++;
          pageErrors.push({
            pageNumber: page.pageNumber,
            error: error.message
          });

          logger.error(`Error procesando página ${page.pageNumber}/${page.totalPages}`, error);

          // Continuar con la siguiente página
          continue;
        }
      }

      const duration = Date.now() - overallStartTime;

      logger.success('PDF procesado por páginas completado', {
        fileName,
        totalPages: pages.length,
        pagesProcessed: aggregatedStats.pagesProcessed,
        pagesWithErrors: aggregatedStats.pagesWithErrors,
        totalWritten: aggregatedStats.totalWritten,
        duration: `${(duration / 1000).toFixed(2)}s`
      });

      // Registrar en LOG (resumen del PDF completo)
      if (!options.dryRun && !options.isPageFromSplit) {
        await this.writeLog({
          lote: options.lote || normalizer.generateUUID(),
          tipo: 'EXTERNO_PDF_MULTIPAGINA',
          sheet: options.targetSheet,
          archivo: fileName,
          tipoDoc: 'PDF',
          filasInicio: aggregatedStats.totalExtracted,
          filasFin: aggregatedStats.totalProcessed,
          txExtraidas: aggregatedStats.totalExtracted,
          txProcesadas: aggregatedStats.totalProcessed,
          txDuplicadas: aggregatedStats.totalDuplicates,
          txEscritas: aggregatedStats.totalWritten,
          kbUsado: aggregatedUsage.usedKB,
          claudeDecisiones: aggregatedUsage.claudeDecisions,
          errores: aggregatedStats.totalInvalid + aggregatedStats.pagesWithErrors,
          tokensIn: Math.round(aggregatedUsage.tokensUsed * 0.6),
          tokensOut: Math.round(aggregatedUsage.tokensUsed * 0.4),
          duracion: duration,
          org: options.org || '',
          responsable: options.persona || '',
          ip: options.ip || '',
          pais: options.country || '',
          trUrl: options.url || '',
          estado: aggregatedStats.pagesWithErrors > 0 ? 'PARCIAL' : 'COMPLETO',
          errorMsg: aggregatedStats.pagesWithErrors > 0
            ? `${aggregatedStats.pagesWithErrors} páginas con errores`
            : ''
        });
      }

      // Retornar resultado agregado
      return {
        success: true,
        documentType: 'EXTERNO_PDF_MULTIPAGINA',
        pdfProcessing: {
          totalPages: pages.length,
          pagesProcessed: aggregatedStats.pagesProcessed,
          pagesWithErrors: aggregatedStats.pagesWithErrors,
          pageResults,
          pageErrors
        },
        stats: aggregatedStats,
        usage: aggregatedUsage,
        performance: {
          duration,
          transactionsPerSecond: aggregatedStats.totalProcessed / (duration / 1000),
          pagesPerSecond: aggregatedStats.pagesProcessed / (duration / 1000)
        },
        metadata: {
          lote: options.lote || normalizer.generateUUID(),
          org: options.org,
          tasaBCV: null // Se obtendrá en cada página
        }
      };

    } catch (error) {
      logger.error('Error procesando PDF por páginas', error);
      throw error;
    }
  }
}

// Export singleton
const documentOrchestrator = new DocumentOrchestrator();

module.exports = documentOrchestrator;
