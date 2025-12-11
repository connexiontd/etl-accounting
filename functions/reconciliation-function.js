/**
 * Cloud Function para Reconciliación Bancaria MANUAL
 *
 * NUEVO (2025-11-27): Rediseñado completamente con filosofía modular
 * - Modo MANUAL (espera trigger del dashboard)
 * - 6 etapas progresivas de matching
 * - Integración con Claude Opus 4.5 para casos complejos
 * - Reconciliación de gastos con caja y banco
 * - Reporte de progreso en tiempo real vía Pub/Sub
 *
 * Endpoint: reconcileBankTransactions
 * Método: POST
 */

const { PubSub } = require('@google-cloud/pubsub');
const config = require('./config');
const logger = require('./utils/logger');
const helpers = require('./utils/helpers');
const crypto = require('crypto');

// Nuevos servicios modulares
const reconciliationStages = require('./services/reconciliationStages');
const aiReconciliationService = require('./services/aiReconciliationService');
const expenseReconciliationService = require('./services/expenseReconciliationService');
const multipleInvoicesService = require('./services/multipleInvoicesService');
const deepseekReviewService = require('./services/deepseekReviewService');
const posReconciliationService = require('./services/posReconciliationService');
const firestoreService = require('./services/firestoreService');

class ReconciliationOrchestrator {
  constructor() {
    this.firestore = null;
    this.pubsub = null;
    this.progressTopic = 'reconciliation-progress';
  }

  /**
   * Guarda los resultados de reconciliación en Firestore
   * Actualiza los documentos de banco con sus asociaciones
   * @param {Object} result - Resultado completo de la reconciliación
   * @returns {Object} Resumen de guardado
   */
  /**
   * Elimina valores undefined de un objeto (Firestore no los acepta)
   */
  cleanUndefined(obj) {
    if (obj === null || obj === undefined) return null;
    if (typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(item => this.cleanUndefined(item));

    const cleaned = {};
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined) {
        cleaned[key] = this.cleanUndefined(value);
      }
    }
    return cleaned;
  }

  async saveResults(result) {
    logger.info('[ReconciliationOrchestrator] Guardando resultados de conciliación');

    const { Firestore } = require('@google-cloud/firestore');
    const db = new Firestore({ projectId: config.BIGQUERY?.PROJECT_ID || 'gen-lang-client-0842380904' });

    const savedMatches = [];
    const savedInternas = [];
    const errors = [];

    // 1. Guardar matches de etapas numéricas
    for (const stage of result.stages || []) {
      for (const match of stage.matchDetails || []) {
        try {
          const bancoId = match.movimiento?.id || match.movimiento?.uuid;
          if (!bancoId) continue;

          const asociacion = this.cleanUndefined({
            tabla: 'venta',
            documento_id: match.venta?.id || match.venta?.uuid || null,
            tipo_asociacion: 'cobro_cliente',
            nivel_confianza: stage.id <= 2 ? 'alta' : (stage.id <= 4 ? 'media' : 'baja'),
            color_confianza: stage.id <= 2 ? 'green' : (stage.id <= 4 ? 'yellow' : 'orange'),
            metodo_matching: `etapa_${stage.id}`,
            motivo: `${stage.name} - diferencia ${match.diferencia?.toFixed(2) || '0'} Bs`,
            detalles: {
              factura: match.venta?.factura || match.venta?.numero_factura || match.venta?.num_factura || null,
              cliente: match.venta?.cliente || null,
              monto_bs: match.venta?.monto_bs || null,
              descripcion: match.venta?.descripcion || null
            },
            created_at: new Date().toISOString()
          });

          // Actualizar documento de banco con la asociación
          await db.collection('banco').doc(bancoId).update({
            asociaciones: Firestore.FieldValue.arrayUnion(asociacion),
            reconciliado: true,
            reconciliado_at: new Date().toISOString()
          });

          savedMatches.push({ bancoId, ventaId: asociacion.documento_id });
        } catch (error) {
          errors.push({ type: 'stage_match', error: error.message });
        }
      }
    }

    // 2. Guardar matches de IA
    if (result.ai?.matches) {
      for (const match of result.ai.matches) {
        try {
          const bancoId = match.movimiento?.id || match.movimiento?.uuid;
          if (!bancoId) continue;

          const asociacion = this.cleanUndefined({
            tabla: match.venta ? 'venta' : 'transaccion',
            documento_id: match.venta?.id || match.transaccion?.id || null,
            tipo_asociacion: match.venta ? 'cobro_cliente' : 'gasto',
            nivel_confianza: match.confianza || 'media',
            color_confianza: match.confianza === 'alta' ? 'green' : 'yellow',
            metodo_matching: 'ia_claude',
            motivo: match.razon || 'Análisis con IA',
            detalles: match.venta || match.transaccion || null,
            created_at: new Date().toISOString()
          });

          await db.collection('banco').doc(bancoId).update({
            asociaciones: Firestore.FieldValue.arrayUnion(asociacion),
            reconciliado: true,
            reconciliado_at: new Date().toISOString()
          });

          savedMatches.push({ bancoId, tipo: 'ia' });
        } catch (error) {
          errors.push({ type: 'ai_match', error: error.message });
        }
      }
    }

    // 3. Marcar transferencias internas
    if (result.summary?.clasificacionBanco?.internas > 0) {
      try {
        // Las transferencias internas ya fueron clasificadas en clasificarMovimientosBanco
        // Buscar y marcar documentos que contienen el RIF de la empresa
        const rifEmpresa = 'J405523050';
        const bancoSnap = await db.collection('banco')
          .where('fecha', '>=', result.fecha || result.fechaInicio)
          .where('fecha', '<=', result.fechaFin || result.fecha)
          .get();

        for (const doc of bancoSnap.docs) {
          const data = doc.data();
          const desc = (data.descripcion || '').toUpperCase();
          if (desc.includes(rifEmpresa)) {
            await doc.ref.update({
              es_transferencia_interna: true,
              updated_at: new Date().toISOString()
            });
            savedInternas.push(doc.id);
          }
        }
      } catch (error) {
        errors.push({ type: 'internas', error: error.message });
      }
    }

    const saveResult = {
      matchesGuardados: savedMatches.length,
      transferenciasInternas: savedInternas.length,
      errores: errors.length,
      detallesErrores: errors.length > 0 ? errors.slice(0, 5) : undefined
    };

    logger.info('[ReconciliationOrchestrator] Resultados guardados', saveResult);

    return saveResult;
  }

  /**
   * Inicializa clientes de GCP
   */
  async initialize() {
    await firestoreService.initialize();
    this.firestore = firestoreService;

    this.pubsub = new PubSub({
      projectId: config.BIGQUERY?.PROJECT_ID || 'gen-lang-client-0842380904'
    });

    logger.info('[ReconciliationOrchestrator] Clientes Firestore inicializados');
  }

  /**
   * Genera hash MD5 para detectar duplicados
   * @param {String} data - Datos concatenados para hashear
   * @returns {String} Hash MD5
   */
  generateHash(data) {
    return crypto.createHash('md5').update(data.toString()).digest('hex');
  }

  /**
   * Elimina duplicados de ventas (factura + monto + fecha)
   * @param {Array} ventas - Array de ventas
   * @returns {Object} { unique, duplicates }
   */
  removeDuplicateVentas(ventas) {
    const seen = new Map();
    const unique = [];
    const duplicates = [];

    ventas.forEach(venta => {
      const factura = venta.factura || venta.numero_factura || '';
      const monto = parseFloat(venta.monto_bs || venta.monto || 0).toFixed(2);

      // Manejar fecha de manera segura
      let fecha = '';
      if (venta.fecha) {
        try {
          const date = new Date(venta.fecha);
          if (!isNaN(date.getTime())) {
            fecha = date.toISOString().split('T')[0];
          }
        } catch (e) {
          fecha = '';
        }
      }

      const hashKey = this.generateHash(`${factura}-${monto}-${fecha}`);

      if (seen.has(hashKey)) {
        duplicates.push({ ...venta, duplicate_of: seen.get(hashKey).id });
      } else {
        seen.set(hashKey, venta);
        unique.push(venta);
      }
    });

    return { unique, duplicates };
  }

  /**
   * Elimina duplicados de movimientos bancarios (monto + ref + fecha)
   * @param {Array} movimientos - Array de movimientos bancarios
   * @returns {Object} { unique, duplicates }
   */
  removeDuplicateBanco(movimientos) {
    const seen = new Map();
    const unique = [];
    const duplicates = [];

    movimientos.forEach(mov => {
      // FIXED (2025-12-01): Use monto_bs first, then monto_orig, then monto
      const monto = parseFloat(mov.monto_bs || mov.monto_orig || mov.monto || 0).toFixed(2);
      const ref = mov.referencia || mov.ref || mov.numero_referencia || '';

      // Manejar fecha de manera segura
      let fecha = '';
      if (mov.fecha) {
        try {
          const date = new Date(mov.fecha);
          if (!isNaN(date.getTime())) {
            fecha = date.toISOString().split('T')[0];
          }
        } catch (e) {
          fecha = '';
        }
      }

      const hashKey = this.generateHash(`${monto}-${ref}-${fecha}`);

      if (seen.has(hashKey)) {
        duplicates.push({ ...mov, duplicate_of: seen.get(hashKey).id });
      } else {
        seen.set(hashKey, mov);
        unique.push(mov);
      }
    });

    return { unique, duplicates };
  }

  /**
   * Elimina duplicados de POS (fecha + monto + lote)
   * @param {Array} pos - Array de transacciones POS
   * @returns {Object} { unique, duplicates }
   */
  removeDuplicatePOS(pos) {
    const seen = new Map();
    const unique = [];
    const duplicates = [];

    pos.forEach(p => {
      // Manejar fecha de manera segura
      let fecha = '';
      if (p.fecha) {
        try {
          const date = new Date(p.fecha);
          if (!isNaN(date.getTime())) {
            fecha = date.toISOString().split('T')[0];
          }
        } catch (e) {
          fecha = '';
        }
      }

      const monto = parseFloat(p.monto_bs || p.monto || 0).toFixed(2);
      const lote = p.lote || p.numero_lote || '';

      const hashKey = this.generateHash(`${fecha}-${monto}-${lote}`);

      if (seen.has(hashKey)) {
        duplicates.push({ ...p, duplicate_of: seen.get(hashKey).id });
      } else {
        seen.set(hashKey, p);
        unique.push(p);
      }
    });

    return { unique, duplicates };
  }

  /**
   * Elimina duplicados de transacciones (monto + fecha + destinatario + metodo_pago)
   * @param {Array} transacciones - Array de transacciones
   * @returns {Object} { unique, duplicates }
   */
  removeDuplicateTransacciones(transacciones) {
    const seen = new Map();
    const unique = [];
    const duplicates = [];

    transacciones.forEach(trans => {
      const monto = parseFloat(trans.monto || trans.monto_bs || 0).toFixed(2);

      // Manejar fecha de manera segura
      let fecha = '';
      if (trans.fecha) {
        try {
          const date = new Date(trans.fecha);
          if (!isNaN(date.getTime())) {
            fecha = date.toISOString().split('T')[0];
          }
        } catch (e) {
          // Si la fecha es inválida, usar string vacío
          fecha = '';
        }
      }

      const destinatario = trans.destinatario || trans.beneficiario || '';
      const metodoPago = trans.metodo_pago || trans.metodo || '';

      const hashKey = this.generateHash(`${monto}-${fecha}-${destinatario}-${metodoPago}`);

      if (seen.has(hashKey)) {
        duplicates.push({ ...trans, duplicate_of: seen.get(hashKey).id });
      } else {
        seen.set(hashKey, trans);
        unique.push(trans);
      }
    });

    return { unique, duplicates };
  }

  /**
   * Publica progreso en Pub/Sub para frontend
   * @param {String} executionId - ID de ejecución
   * @param {Object} progress - Datos de progreso
   */
  async publishProgress(executionId, progress) {
    if (!this.pubsub) return;

    try {
      const message = JSON.stringify({
        executionId,
        timestamp: new Date().toISOString(),
        ...progress
      });

      await this.pubsub.topic(this.progressTopic).publishMessage({
        data: Buffer.from(message)
      });

      logger.debug('[ReconciliationOrchestrator] Progreso publicado', progress);
    } catch (error) {
      logger.warning('[ReconciliationOrchestrator] Error publicando progreso', {
        error: error.message
      });
      // No fallar si falla la publicación de progreso
    }
  }

  /**
   * Carga datos desde Firestore
   * @param {Object} params - Parámetros de consulta
   * @returns {Object} Datos cargados
   */
  async loadData(params = {}) {
    const { fechaInicio, fechaFin, fecha, tienda, limit = 5000 } = params;

    // Soporte para rango de fechas o fecha única
    const startDate = fechaInicio || fecha;
    const endDate = fechaFin || fecha;

    logger.info('[ReconciliationOrchestrator] Cargando datos de Firestore', {
      fechaInicio: startDate,
      fechaFin: endDate,
      tienda,
      limit
    });

    // Construir filtros para Firestore
    const filters = {};
    if (tienda) {
      filters.org = tienda.toLowerCase();
    }

    // Para fecha, filtraremos después ya que Firestore no soporta queries complejas con LIKE
    // NO usamos orderBy para evitar necesitar índices compuestos - ordenamos en memoria después
    const options = {
      limit
      // orderBy removido para evitar FAILED_PRECONDITION por falta de índices
    };

    // Cargar datos de cada colección
    const [bancoRows, ventaRows, posRows, transaccionRows] = await Promise.all([
      this.firestore.query('banco', filters, options).catch(err => {
        logger.warning('[ReconciliationOrchestrator] Error cargando banco', { error: err.message });
        return [];
      }),
      this.firestore.query('venta', filters, options).catch(err => {
        logger.warning('[ReconciliationOrchestrator] Error cargando venta', { error: err.message });
        return [];
      }),
      this.firestore.query('pos', filters, options).catch(err => {
        logger.warning('[ReconciliationOrchestrator] Error cargando pos', { error: err.message });
        return [];
      }),
      this.firestore.query('transacciones', filters, options).catch(err => {
        logger.warning('[ReconciliationOrchestrator] Error cargando transacciones', { error: err.message });
        return [];
      })
    ]);

    // Filtrar por rango de fechas
    const filterByDateRange = (rows, start, end) => {
      if (!start) return rows;
      return rows.filter(row => {
        if (!row.fecha) return false;
        const rowDate = row.fecha.substring(0, 10);
        return rowDate >= start && rowDate <= (end || start);
      });
    };

    const filteredBanco = filterByDateRange(bancoRows, startDate, endDate);
    const filteredVenta = filterByDateRange(ventaRows, startDate, endDate);
    const filteredPos = filterByDateRange(posRows, startDate, endDate);
    const filteredTrans = filterByDateRange(transaccionRows, startDate, endDate);

    // Ordenar en memoria por fecha (ya que no usamos orderBy en query para evitar índices)
    const sortByFecha = (a, b) => (b.fecha || '').localeCompare(a.fecha || '');
    filteredBanco.sort(sortByFecha);
    filteredVenta.sort(sortByFecha);
    filteredPos.sort(sortByFecha);
    filteredTrans.sort(sortByFecha);

    logger.info('[ReconciliationOrchestrator] Datos cargados', {
      banco: filteredBanco.length,
      venta: filteredVenta.length,
      pos: filteredPos.length,
      transacciones: filteredTrans.length
    });

    // Detección y eliminación de duplicados
    logger.info('[ReconciliationOrchestrator] Ejecutando detección de duplicados');

    const ventaDedup = this.removeDuplicateVentas(filteredVenta);
    const bancoDedup = this.removeDuplicateBanco(filteredBanco);
    const posDedup = this.removeDuplicatePOS(filteredPos);
    const transDedup = this.removeDuplicateTransacciones(filteredTrans);

    const duplicatesFound = {
      ventas: ventaDedup.duplicates.length,
      banco: bancoDedup.duplicates.length,
      pos: posDedup.duplicates.length,
      transacciones: transDedup.duplicates.length
    };

    logger.info('[ReconciliationOrchestrator] Duplicados detectados y removidos', duplicatesFound);

    // Log de duplicados encontrados para auditoría
    if (duplicatesFound.ventas > 0) {
      logger.warning('[ReconciliationOrchestrator] Ventas duplicadas encontradas', {
        count: duplicatesFound.ventas,
        duplicates: ventaDedup.duplicates.map(d => ({
          factura: d.factura,
          monto: d.monto_bs,
          fecha: d.fecha
        }))
      });
    }

    if (duplicatesFound.banco > 0) {
      logger.warning('[ReconciliationOrchestrator] Movimientos bancarios duplicados encontrados', {
        count: duplicatesFound.banco,
        duplicates: bancoDedup.duplicates.map(d => ({
          ref: d.referencia,
          monto: d.monto,
          fecha: d.fecha
        }))
      });
    }

    return {
      banco: bancoDedup.unique,
      ventas: ventaDedup.unique,
      pos: posDedup.unique,
      transacciones: transDedup.unique,
      duplicates: duplicatesFound
    };
  }

  /**
   * Clasifica movimientos bancarios por tipo
   * @param {Array} banco - Movimientos bancarios
   * @param {String} rifEmpresa - RIF de la empresa para detectar transferencias internas
   * @returns {Object} { entrantes, salientes, internas, otros }
   */
  clasificarMovimientosBanco(banco, rifEmpresa = 'J405523050') {
    const entrantes = [];    // TRF CR = Transferencias de Crédito (cobros de clientes)
    const salientes = [];    // TRF.MB, TRF DB = Transferencias de Débito (pagos)
    const internas = [];     // Transferencias con RIF de la empresa
    const lotesPOS = [];     // TDC, TDB = Lotes de punto de venta
    const otros = [];        // Otros movimientos

    for (const mov of banco) {
      const desc = (mov.descripcion || '').toUpperCase();

      // Detectar transferencias internas (contienen RIF de la empresa)
      if (desc.includes(rifEmpresa)) {
        internas.push(mov);
        continue;
      }

      // TRF CR = Transferencias de Crédito (entradas - cobros)
      if (desc.startsWith('TRF CR')) {
        entrantes.push(mov);
        continue;
      }

      // TRF.MB, TRF DB, TRF.OB = Transferencias salientes (pagos)
      if (desc.startsWith('TRF.MB') || desc.startsWith('TRF DB') || desc.startsWith('TRF.OB')) {
        salientes.push(mov);
        continue;
      }

      // TDC, TDB = Lotes de punto de venta
      if (desc.startsWith('TDC ') || desc.startsWith('TDB ')) {
        lotesPOS.push(mov);
        continue;
      }

      // Otros (Pago Móvil, comisiones, etc.)
      otros.push(mov);
    }

    logger.info('[ReconciliationOrchestrator] Movimientos bancarios clasificados', {
      entrantes: entrantes.length,
      salientes: salientes.length,
      internas: internas.length,
      lotesPOS: lotesPOS.length,
      otros: otros.length
    });

    return { entrantes, salientes, internas, lotesPOS, otros };
  }

  /**
   * Ejecuta el proceso completo de reconciliación
   * @param {Object} data - Datos cargados
   * @param {Object} context - Contexto de ejecución
   * @returns {Object} Resultado completo
   */
  async reconcile(data, context) {
    const { fecha, tienda, executionId } = context;

    logger.info('[ReconciliationOrchestrator] Iniciando reconciliación', {
      executionId,
      fecha,
      tienda
    });

    const result = {
      executionId,
      fecha,
      tienda,
      stages: [],
      gastos: null,
      ai: null,
      summary: {}
    };

    // ==========================================
    // FILTRAR VENTAS POR MÉTODO DE PAGO
    // ==========================================
    // Solo conciliar con banco: TRANSFERENCIA, PAGO_MOVIL
    // POS → se concilia en Dashboard POS
    // ZELLE → TODO: Conciliar con Bank of America (método pendiente de implementar)
    //         Las ventas ZELLE se relacionan 1:1 con depósitos en cuenta Bank of America
    //         Ver documentación: docs/METODOS-PAGO-CONCILIACION.md
    // ==========================================
    const metodosParaBanco = ['TRANSFERENCIA', 'PAGO_MOVIL', 'PAGO MOVIL'];
    const ventasParaBanco = data.ventas.filter(v => {
      const metodo = (v.metodo_pago || v.metodoPago || '').toUpperCase();
      return metodosParaBanco.includes(metodo);
    });

    const ventasPOS = data.ventas.filter(v => {
      const metodo = (v.metodo_pago || v.metodoPago || '').toUpperCase();
      return metodo === 'POS';
    });

    const ventasZelle = data.ventas.filter(v => {
      const metodo = (v.metodo_pago || v.metodoPago || '').toUpperCase();
      return metodo === 'ZELLE';
    });

    logger.info('[ReconciliationOrchestrator] Ventas filtradas por método de pago', {
      total: data.ventas.length,
      paraBanco: ventasParaBanco.length,
      POS: ventasPOS.length,
      ZELLE: ventasZelle.length
    });

    const todasVentas = ventasParaBanco; // Solo ventas de transferencia/pago móvil

    // Clasificar movimientos bancarios por tipo
    const bancoClasificado = this.clasificarMovimientosBanco(data.banco);

    await this.publishProgress(executionId, {
      estado: 'iniciando',
      etapa: 'Preparando datos',
      progreso: 0
    });

    // ==========================================
    // FASE 1: CONCILIAR VENTAS con TRANSFERENCIAS ENTRANTES (TRF CR)
    // ==========================================
    await this.publishProgress(executionId, {
      estado: 'procesando',
      etapa: 'Conciliando ventas con transferencias entrantes',
      progreso: 10
    });

    // Solo comparar ventas con transferencias entrantes (cobros de clientes)
    const movimientosParaVentas = bancoClasificado.entrantes;

    logger.info('[ReconciliationOrchestrator] Conciliando ventas', {
      ventas: todasVentas.length,
      movimientosEntrantes: movimientosParaVentas.length
    });

    const stagesResult = await reconciliationStages.reconcileAllStages(
      todasVentas,
      movimientosParaVentas,
      async (progress) => {
        await this.publishProgress(executionId, {
          estado: 'procesando',
          etapa: `Etapa ${progress.etapa}: ${progress.nombre}`,
          progreso: 10 + (progress.progreso * 0.4) // 10-50%
        });
      }
    );

    result.stages = stagesResult.stages;

    logger.info('[ReconciliationOrchestrator] Etapas numéricas completadas', {
      matches: stagesResult.totalMatches,
      pendientes: stagesResult.ventasPendientes.length
    });

    // ==========================================
    // FASE 2: CONCILIAR TRANSACCIONES con BANCO (salientes + otros)
    // ==========================================
    await this.publishProgress(executionId, {
      estado: 'procesando',
      etapa: 'Conciliando transacciones con banco',
      progreso: 55
    });

    // Usar movimientos salientes + otros para transacciones
    const movimientosParaTransacciones = [
      ...bancoClasificado.salientes,
      ...bancoClasificado.otros
    ];

    logger.info('[ReconciliationOrchestrator] Conciliando transacciones', {
      transacciones: data.transacciones.length,
      movimientosSalientes: bancoClasificado.salientes.length,
      movimientosOtros: bancoClasificado.otros.length
    });

    const gastosResult = await expenseReconciliationService.reconcileExpenses(
      data.transacciones,
      bancoClasificado.salientes,
      bancoClasificado.otros
    );

    result.gastos = gastosResult;

    logger.info('[ReconciliationOrchestrator] Transacciones conciliadas', {
      total: gastosResult.total,
      conciliados: gastosResult.conciliados,
      pendientes: gastosResult.pendientes
    });

    // ==========================================
    // FASE 3: IA con Claude Opus 4.5 (Casos complejos)
    // ==========================================
    await this.publishProgress(executionId, {
      estado: 'procesando',
      etapa: 'Análisis profundo con IA',
      progreso: 70
    });

    const aiResult = await aiReconciliationService.reconcileWithAI(
      stagesResult.ventasPendientes,
      stagesResult.movimientosPendientes,
      { fecha, tienda }
    );

    result.ai = {
      matches: aiResult.matches.length,
      transferenciasInternas: aiResult.transferenciasInternas.length,
      tokensUsed: aiResult.tokensUsed
    };

    logger.info('[ReconciliationOrchestrator] IA completada', {
      matches: aiResult.matches.length,
      transferencias: aiResult.transferenciasInternas.length,
      tokens: aiResult.tokensUsed
    });

    // ==========================================
    // FASE 4: MÚLTIPLES FACTURAS POR CLIENTE
    // ==========================================
    await this.publishProgress(executionId, {
      estado: 'procesando',
      etapa: 'Analizando múltiples facturas por cliente',
      progreso: 75
    });

    // Calcular qué ventas están realmente pendientes después de IA
    const ventasPendientesPostIA = stagesResult.ventasPendientes.filter(
      v => !aiResult.matches.some(m => m.venta && m.venta.id === v.id)
    );

    // Buscar matches de múltiples facturas
    const multipleInvoicesResult = multipleInvoicesService.findMultipleInvoiceMatches(
      ventasPendientesPostIA,
      stagesResult.movimientosPendientes,
      [] // TODO: Pasar movimientos ya conciliados para detectar candidatos
    );

    result.multipleInvoices = {
      matches: multipleInvoicesResult.matches.length,
      movimientosCandidatos: multipleInvoicesResult.movimientosCandidatos.length,
      clientesAnalizados: multipleInvoicesResult.resumen.clientesAnalizados
    };

    logger.info('[ReconciliationOrchestrator] Múltiples facturas completado', {
      matches: multipleInvoicesResult.matches.length,
      candidatos: multipleInvoicesResult.movimientosCandidatos.length,
      clientes: multipleInvoicesResult.resumen.clientesAnalizados
    });

    // Aplicar los matches de múltiples facturas
    const reConResult = multipleInvoicesService.applyMultipleInvoiceMatches(
      multipleInvoicesResult.matches,
      ventasPendientesPostIA,
      stagesResult.movimientosPendientes
    );

    // ==========================================
    // NOTA: POS se concilia APARTE en Dashboard POS
    // Porque POS requiere analizar TODAS las tiendas juntas
    // Los lotes TDC/TDB no se procesan aquí
    // ==========================================

    // Solo reportar los lotes POS encontrados (sin conciliar)
    result.pos = {
      enabled: false,
      mensaje: 'POS se concilia en Dashboard POS (todas las tiendas)',
      totalLotes: bancoClasificado.lotesPOS.length,
      montoTotalLotes: bancoClasificado.lotesPOS.reduce((sum, l) => sum + (parseFloat(l.monto_bs) || 0), 0)
    };

    logger.info('[ReconciliationOrchestrator] POS no conciliado (usar Dashboard POS)', {
      totalLotes: result.pos.totalLotes,
      montoTotal: result.pos.montoTotalLotes
    });

    // ==========================================
    // FASE 5: RESUMEN FINAL
    // ==========================================
    await this.publishProgress(executionId, {
      estado: 'procesando',
      etapa: 'Generando resumen',
      progreso: 90
    });

    const totalConciliados = stagesResult.totalMatches + aiResult.matches.length + multipleInvoicesResult.matches.length;
    const ventasPendientes = reConResult.ventasPendientes;

    result.summary = {
      totalVentas: todasVentas.length,
      ventasFiltradas: {
        total: data.ventas.length,
        incluidasEnConciliacion: ventasParaBanco.length,
        excluidasPOS: ventasPOS.length,
        excluidasZelle: ventasZelle.length,
        nota: 'POS→Dashboard POS, ZELLE→Bank of America (pendiente)'
      },
      totalMovimientos: data.banco.length,
      clasificacionBanco: {
        entrantes: bancoClasificado.entrantes.length,
        salientes: bancoClasificado.salientes.length,
        internas: bancoClasificado.internas.length,
        lotesPOS: bancoClasificado.lotesPOS.length,
        otros: bancoClasificado.otros.length
      },
      conciliados: {
        etapas: stagesResult.totalMatches,
        ia: aiResult.matches.length,
        multiplesFacturas: multipleInvoicesResult.matches.length,
        total: totalConciliados
      },
      pendientes: {
        ventas: ventasPendientes.length,
        movimientos: reConResult.movimientosPendientes.length
      },
      gastos: {
        total: gastosResult.total || 0,
        efectivo: gastosResult.porMetodo?.efectivo?.reconciliados || 0,
        banco: gastosResult.porMetodo?.banco?.reconciliados || 0
      },
      duplicados: data.duplicates,
      transferenciasInternas: bancoClasificado.internas.length,
      multiplesFacturas: {
        matches: multipleInvoicesResult.matches.length,
        clientesAnalizados: multipleInvoicesResult.resumen.clientesAnalizados,
        candidatosAlternativos: multipleInvoicesResult.movimientosCandidatos.length
      },
      lotesPOS: {
        enabled: false,
        mensaje: 'POS se concilia en Dashboard POS separado',
        totalLotes: bancoClasificado.lotesPOS.length,
        montoTotalLotes: result.pos.montoTotalLotes
      },
      tasaConciliacion: todasVentas.length > 0
        ? ((totalConciliados / todasVentas.length) * 100).toFixed(2) + '%'
        : '0.00%'
    };

    // ==========================================
    // FASE 6: REVISIÓN FINAL CON DEEPSEEK
    // ==========================================
    await this.publishProgress(executionId, {
      estado: 'procesando',
      etapa: 'Revisión final con IA (Deepseek)',
      progreso: 95
    });

    const deepseekReview = await deepseekReviewService.reviewReconciliation(result);

    result.deepseekReview = deepseekReview;

    if (deepseekReview.enabled) {
      logger.info('[ReconciliationOrchestrator] Revisión Deepseek completada', {
        scoreGeneral: deepseekReview.scoreGeneral,
        problemas: deepseekReview.problemas?.length || 0,
        dudosas: deepseekReview.asociacionesDudosas?.length || 0,
        tokens: deepseekReview.tokensUsed
      });

      // Agregar al resumen
      result.summary.deepseekReview = {
        scoreGeneral: deepseekReview.scoreGeneral,
        problemas: deepseekReview.problemas?.length || 0,
        asociacionesDudosas: deepseekReview.asociacionesDudosas?.length || 0,
        recomendaciones: deepseekReview.recomendaciones?.length || 0
      };
    } else {
      logger.warning('[ReconciliationOrchestrator] Revisión Deepseek deshabilitada');
    }

    await this.publishProgress(executionId, {
      estado: 'completado',
      etapa: 'Reconciliación finalizada',
      progreso: 100,
      summary: result.summary
    });

    logger.success('[ReconciliationOrchestrator] Reconciliación completada', result.summary);

    return result;
  }
}

/**
 * Función HTTP principal (Cloud Function)
 */
async function reconcileBankTransactions(req, res) {
  // CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).send('');
  }

  const startTime = Date.now();
  const executionId = helpers.generateExecutionId();

  logger.setExecutionContext(executionId);

  try {
    // Extraer parámetros - Soporte para rango de fechas
    const fechaInicio = req.body?.fechaInicio || req.query?.fechaInicio;
    const fechaFin = req.body?.fechaFin || req.query?.fechaFin;
    const fecha = req.body?.fecha || req.query?.fecha; // Compatibilidad con fecha única
    const tienda = req.body?.tienda || req.query?.tienda;
    const testMode = req.body?.testMode === true;

    // Determinar fechas a usar
    const startDate = fechaInicio || fecha;
    const endDate = fechaFin || fechaInicio || fecha;

    logger.info('[reconcileBankTransactions] Solicitud recibida', {
      executionId,
      fechaInicio: startDate,
      fechaFin: endDate,
      tienda,
      testMode
    });

    // Validar parámetros requeridos
    if (!startDate) {
      return res.status(400).json({
        success: false,
        error: 'Parámetro "fechaInicio" o "fecha" es requerido (formato: YYYY-MM-DD)'
      });
    }

    // Inicializar orchestrator
    const orchestrator = new ReconciliationOrchestrator();
    await orchestrator.initialize();

    // Cargar datos con rango de fechas
    const data = await orchestrator.loadData({ fechaInicio: startDate, fechaFin: endDate, tienda });

    if (data.banco.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'No hay movimientos bancarios para reconciliar',
        executionId,
        fechaInicio: startDate,
        fechaFin: endDate,
        tienda,
        summary: {
          totalVentas: data.ventas.length + data.pos.length,
          totalMovimientos: 0
        }
      });
    }

    // Ejecutar reconciliación
    const result = await orchestrator.reconcile(data, {
      fecha: startDate, // Compatibilidad
      fechaInicio: startDate,
      fechaFin: endDate,
      tienda,
      executionId
    });

    // Guardar resultados en Firestore si no es test mode
    let saveResult = null;
    if (!testMode) {
      logger.info('[reconcileBankTransactions] Guardando resultados en Firestore');
      saveResult = await orchestrator.saveResults(result);
    }

    const duration = `${((Date.now() - startTime) / 1000).toFixed(2)}s`;

    res.status(200).json({
      success: true,
      executionId,
      fechaInicio: startDate,
      fechaFin: endDate,
      tienda,
      testMode,
      duration,
      summary: result.summary,
      saved: saveResult,
      details: {
        stages: result.stages.map(s => ({
          id: s.id,
          name: s.name,
          matches: s.matches
        })),
        gastos: result.gastos ? {
          total: result.gastos.totalGastos,
          porMetodo: result.gastos.porMetodo
        } : null,
        ai: result.ai,
        pos: result.pos
      }
    });

  } catch (error) {
    logger.error('[reconcileBankTransactions] Error', {
      error: error.message,
      stack: error.stack
    });

    const duration = `${((Date.now() - startTime) / 1000).toFixed(2)}s`;

    res.status(500).json({
      success: false,
      executionId,
      duration,
      error: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
}

module.exports = {
  reconcileBankTransactions,
  ReconciliationOrchestrator
};
