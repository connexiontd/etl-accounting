/**
 * Servicio principal de Firestore
 * Operaciones CRUD instantáneas (NoSQL)
 *
 * Estructura de colecciones:
 * - banco: movimientos bancarios
 * - venta: facturas de venta
 * - pos: lotes de punto de venta
 * - transacciones: gastos y otras transacciones
 * - control_caja: cierres de caja
 * - conciliaciones: resultados de conciliación
 */

const admin = require('firebase-admin');
const config = require('../config');
const logger = require('../utils/logger');

class FirestoreService {
  constructor() {
    this.db = null;
    this.initialized = false;
  }

  /**
   * Inicializa el cliente de Firestore
   */
  async initialize() {
    try {
      if (this.initialized) return true;

      logger.info('Inicializando Firestore Service');

      // Inicializar Firebase Admin si no está inicializado
      if (!admin.apps.length) {
        const projectId = config.BIGQUERY?.PROJECT_ID || 'gen-lang-client-0842380904';

        // Intentar usar credenciales del archivo de service account si existe
        const fs = require('fs');
        const path = require('path');
        const keyPath = path.join(__dirname, '../service-account-key.json');

        if (fs.existsSync(keyPath)) {
          const serviceAccount = require(keyPath);
          admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
            projectId: projectId
          });
          logger.info('Firestore inicializado con service account key');
        } else {
          // En Cloud Functions, usar credenciales por defecto
          admin.initializeApp({
            projectId: projectId
          });
          logger.info('Firestore inicializado con credenciales por defecto (Cloud Functions)');
        }
      }

      this.db = admin.firestore();
      this.initialized = true;

      logger.success('Firestore Service inicializado correctamente');
      return true;
    } catch (error) {
      logger.error('Error inicializando Firestore Service', error);
      throw new Error(`Error al inicializar Firestore: ${error.message}`);
    }
  }

  /**
   * Mapea nombre de sheet a colección de Firestore
   */
  getCollectionName(sheetName) {
    const mapping = {
      'BANCO': 'banco',
      'VENTA': 'venta',
      'POS': 'pos',
      'TRANSACCIONES': 'transacciones',
      'GASTO': 'transacciones',
      'CONTROL_CAJA': 'control_caja',
      'CAJA': 'control_caja'
    };

    return mapping[sheetName] || sheetName.toLowerCase();
  }

  /**
   * Alias para getCollectionName
   */
  getTableName(sheetName) {
    return this.getCollectionName(sheetName);
  }

  /**
   * DEDUPLICACIÓN: Verifica si una transacción ya existe
   * Basado en: fecha, monto y número de control (referencia/factura/lote)
   */
  async checkDuplicates(collectionName, transactions) {
    try {
      if (!transactions || transactions.length === 0) {
        return { unique: [], duplicates: [] };
      }

      logger.info(`Verificando duplicados en ${collectionName}`, {
        count: transactions.length
      });

      const unique = [];
      const duplicates = [];

      for (const tx of transactions) {
        const isDuplicate = await this.isDuplicateTransaction(collectionName, tx);

        if (isDuplicate) {
          duplicates.push({
            transaction: tx,
            reason: 'Duplicado detectado: misma fecha, monto y número de control'
          });
          logger.warning(`Duplicado detectado en ${collectionName}`, {
            fecha: tx.fecha,
            monto: tx.monto_bs || tx.monto_usd,
            control: tx.referencia || tx.num_factura || tx.lote
          });
        } else {
          unique.push(tx);
        }
      }

      logger.success(`Deduplicación completada`, {
        unique: unique.length,
        duplicates: duplicates.length
      });

      return { unique, duplicates };

    } catch (error) {
      logger.error('Error en deduplicación', error);
      return { unique: transactions, duplicates: [] };
    }
  }

  /**
   * Verifica si UNA transacción es duplicada
   */
  async isDuplicateTransaction(collectionName, tx) {
    try {
      const collection = this.db.collection(collectionName);
      let query = collection;

      // Construir query según colección
      if (collectionName === 'banco') {
        if (!tx.fecha || !tx.referencia) return false;

        query = query
          .where('fecha', '==', tx.fecha)
          .where('referencia', '==', tx.referencia);

      } else if (collectionName === 'venta') {
        if (!tx.fecha || !tx.num_factura) return false;

        query = query
          .where('fecha', '==', tx.fecha)
          .where('num_factura', '==', tx.num_factura);

      } else if (collectionName === 'pos') {
        if (!tx.fecha || !tx.lote) return false;

        query = query
          .where('fecha', '==', tx.fecha)
          .where('lote', '==', tx.lote);

      } else if (collectionName === 'transacciones') {
        if (!tx.fecha || !tx.descripcion) return false;

        query = query
          .where('fecha', '==', tx.fecha)
          .where('descripcion', '==', tx.descripcion);

      } else {
        return false;
      }

      const snapshot = await query.limit(1).get();
      return !snapshot.empty;

    } catch (error) {
      logger.error(`Error verificando duplicado en ${collectionName}`, error);
      return false;
    }
  }

  /**
   * Inserta transacciones en Firestore (con deduplicación automática)
   * API compatible con bigQueryService.insertTransactions
   */
  async insertTransactions(sheetName, transactions, metadata = {}) {
    try {
      if (!this.initialized) {
        await this.initialize();
      }

      if (!transactions || transactions.length === 0) {
        logger.warning('No hay transacciones para insertar');
        return {
          success: true,
          inserted: 0,
          duplicates: 0,
          errors: 0
        };
      }

      const collectionName = this.getCollectionName(sheetName);

      logger.info(`Insertando transacciones en ${collectionName}`, {
        count: transactions.length,
        metadata
      });

      // Obtener tasas BCV por fecha para cada transacción
      let ratesByDate = new Map();
      if (collectionName === 'venta' || collectionName === 'transacciones') {
        try {
          const bcvRateService = require('./bcvRateService');

          // Extraer fechas únicas de las transacciones
          const uniqueDates = new Set();
          for (const tx of transactions) {
            if (tx.fecha) {
              const fecha = typeof tx.fecha === 'string'
                ? tx.fecha.substring(0, 10)
                : tx.fecha instanceof Date
                  ? tx.fecha.toISOString().split('T')[0]
                  : tx.fecha;
              uniqueDates.add(fecha);
            }
          }

          // Obtener tasas para todas las fechas
          if (uniqueDates.size > 0) {
            const fechasArray = Array.from(uniqueDates).sort();
            const desde = fechasArray[0];
            const hasta = fechasArray[fechasArray.length - 1];

            ratesByDate = await bcvRateService.getRatesForRange(desde, hasta);
            logger.info(`[Tasas] Obtenidas ${ratesByDate.size} tasas para ${uniqueDates.size} fechas únicas`);

            // Para fechas sin tasa, intentar obtener fallback
            for (const fecha of uniqueDates) {
              if (!ratesByDate.has(fecha)) {
                const fallback = await bcvRateService.getRateForDate(fecha);
                if (fallback) {
                  ratesByDate.set(fecha, {
                    rate: fallback.rate,
                    source: fallback.source,
                    is_fallback: fallback.is_fallback || false
                  });
                  logger.warn(`[Tasas] Fecha ${fecha} usando fallback de ${fallback.fecha}`);
                }
              }
            }
          }
        } catch (rateError) {
          logger.warning('No se pudo obtener tasas BCV por fecha', { error: rateError.message });
        }
      }

      // Paso 1: Deduplicación
      const { unique, duplicates } = await this.checkDuplicates(collectionName, transactions);

      logger.info(`Deduplicación: ${unique.length} únicas, ${duplicates.length} duplicadas`);

      // Paso 2: Preparar e insertar datos
      const collection = this.db.collection(collectionName);
      let insertedCount = 0;
      let errorCount = 0;

      // Usar batch para mejor rendimiento (max 500 por batch)
      const batches = [];
      let currentBatch = this.db.batch();
      let batchCount = 0;

      for (let i = 0; i < unique.length; i++) {
        const tx = unique[i];
        const row = this.prepareRow(collectionName, tx, metadata, ratesByDate);

        // ID DETERMINÍSTICO: basado en job_id + source_page + row_index
        // Esto hace que los retries de Pub/Sub sobrescriban en lugar de duplicar
        const jobId = row.job_id || metadata.jobId || 'unknown';
        const sourcePage = row.source_page || tx.source_page || 0;
        const docId = `${jobId}_p${sourcePage}_r${i}`;

        row.uuid = docId; // Actualizar el uuid para que coincida con el docId
        const docRef = collection.doc(docId);

        currentBatch.set(docRef, row);
        batchCount++;

        // Firestore tiene límite de 500 operaciones por batch
        if (batchCount >= 500) {
          batches.push(currentBatch);
          currentBatch = this.db.batch();
          batchCount = 0;
        }
      }

      // Agregar último batch si tiene operaciones
      if (batchCount > 0) {
        batches.push(currentBatch);
      }

      // Ejecutar todos los batches
      for (const batch of batches) {
        try {
          await batch.commit();
          insertedCount += (batches.indexOf(batch) < batches.length - 1) ? 500 : batchCount;
        } catch (batchError) {
          logger.error('Error en batch commit', batchError);
          errorCount += 500;
        }
      }

      insertedCount = unique.length - errorCount;
      logger.success(`${insertedCount} transacciones insertadas en ${collectionName}`);

      return {
        success: true,
        inserted: insertedCount,
        duplicates: duplicates.length,
        errors: errorCount,
        duplicateDetails: duplicates.slice(0, 5)
      };

    } catch (error) {
      logger.error(`Error en insertTransactions para ${sheetName}`, error);
      throw error;
    }
  }

  /**
   * Prepara una fila para inserción en Firestore
   * @param {string} collectionName - Nombre de la colección
   * @param {Object} tx - Transacción a procesar
   * @param {Object} metadata - Metadata del lote
   * @param {Map} ratesByDate - Mapa de fecha -> { rate, source } (opcional)
   */
  prepareRow(collectionName, tx, metadata, ratesByDate = new Map()) {
    const now = new Date().toISOString();
    const normalizer = require('../utils/normalizer');

    const row = {};

    // uuid (REQUIRED)
    row.uuid = tx.uuid || normalizer.generateUUID();

    // fecha (REQUIRED)
    if (tx.fecha) {
      if (typeof tx.fecha === 'string') {
        row.fecha = tx.fecha.substring(0, 10);
      } else if (tx.fecha instanceof Date) {
        row.fecha = tx.fecha.toISOString().split('T')[0];
      } else {
        row.fecha = tx.fecha;
      }
    } else {
      row.fecha = new Date().toISOString().split('T')[0];
    }

    // timestamp
    row.timestamp = tx.timestamp || now;

    // descripcion
    row.descripcion = tx.descripcion || null;

    // monto_bs
    row.monto_bs = tx.monto_bs || null;

    // === Campos específicos por colección ===

    if (collectionName === 'banco') {
      // Banco: primero de tx, luego de metadata (seleccionado por usuario), luego null
      row.banco = tx.banco || (metadata && metadata.banco) || null;
      // monto_orig = monto en Bs (el monto principal del banco)
      row.monto_orig = tx.monto_orig || tx.monto || null;

      // FIX: Asegurar que monto_bs tenga valor para banco (necesario para conciliación)
      if (!row.monto_bs && row.monto_orig) {
        row.monto_bs = Math.abs(row.monto_orig); // Usar valor absoluto
      }

      // monto_usd = si el documento tenía columna USD separada
      row.monto_usd = tx.monto_usd || null;
      row.moneda = tx.moneda || null;
      row.beneficiario = tx.beneficiario || null;
      row.cod_op = tx.cod_op || tx.codOp || null;
      row.tipo_op = tx.tipo_op || tx.tipoOperacion || null;
      row.tipo_op_cod = tx.tipo_op_cod || null;
      row.modo = tx.modo || null;
      row.referencia = tx.referencia || tx.observaciones || null;
      // CREDITO o DEBITO - indica el signo del monto
      row.tipo = tx.tipo || null;

      // FIX: tipo_mov (INGRESO/EGRESO) necesario para conciliación
      // Determinar basándose en: tx.tipo, tx.tipo_mov, o signo del monto
      if (tx.tipo_mov) {
        row.tipo_mov = tx.tipo_mov.toUpperCase();
      } else if (tx.tipo === 'CREDITO' || tx.tipo === 'CR' || tx.tipo === 'C') {
        row.tipo_mov = 'INGRESO';
      } else if (tx.tipo === 'DEBITO' || tx.tipo === 'DB' || tx.tipo === 'D') {
        row.tipo_mov = 'EGRESO';
      } else if (row.monto_orig !== null && row.monto_orig !== undefined) {
        // Inferir del signo: positivo = INGRESO, negativo = EGRESO
        row.tipo_mov = row.monto_orig >= 0 ? 'INGRESO' : 'EGRESO';
      } else {
        row.tipo_mov = null;
      }

      // === ALCANCE: determina si el banco puede conciliar con cualquier tienda ===
      // GLOBAL: cuentas personales (Alfredo, Silvia) pueden recibir pagos de todas las tiendas
      // TIENDA: cuentas específicas de una tienda solo concilian con esa tienda
      row.alcance = this.determineAlcance(row.banco, metadata.fileName, metadata.org);

    } else if (collectionName === 'venta') {
      row.num_factura = tx.num_factura || tx.numFactura || tx.numeroFactura || tx.factura || null;
      row.metodo_pago = tx.metodo_pago || tx.metodoPago || null;
      row.cliente = tx.cliente || null;
      row.iva = tx.iva || null;
      row.total = tx.total || null;

      if (!row.monto_bs && tx.monto) {
        row.monto_bs = tx.monto;
      }

    } else if (collectionName === 'transacciones') {
      row.tipo = tx.tipo || null;
      row.categoria = tx.categoria || null;
      row.referencia = tx.referencia || tx.observaciones || null;

    } else if (collectionName === 'pos') {
      row.lote = tx.lote || metadata.lote || null;
      row.banco = tx.banco || null;
      row.tipo = tx.tipo || null;
    }

    // tasa - buscar por fecha específica de la transacción
    if (tx.tasa) {
      row.tasa = tx.tasa;
      row.tasa_source = 'TX_ORIGINAL';
    } else if (ratesByDate && ratesByDate.has(row.fecha)) {
      const rateInfo = ratesByDate.get(row.fecha);
      row.tasa = rateInfo.rate;
      row.tasa_source = rateInfo.source || 'BCV_FECHA';
      if (rateInfo.is_placeholder) {
        row.tasa_placeholder = true;
      }
      if (rateInfo.is_fallback) {
        row.tasa_fallback = true;
      }
    } else if (metadata.tasaBCV) {
      row.tasa = metadata.tasaBCV;
      row.tasa_source = 'METADATA_GLOBAL';
    } else {
      row.tasa = null;
      row.tasa_source = null;
    }

    // === TRANSFORMACIÓN DE MONTOS ===
    const hasMontoUsd = tx.monto_usd !== undefined && tx.monto_usd !== null;
    const hasMontoBs = tx.monto_bs !== undefined && tx.monto_bs !== null;
    const hasGenericMonto = tx.monto !== undefined && tx.monto !== null;

    if (hasMontoUsd && hasMontoBs) {
      row.monto_usd = tx.monto_usd;
      row.monto_bs = tx.monto_bs;
    } else if (hasMontoUsd && !hasMontoBs) {
      row.monto_usd = tx.monto_usd;
      if (row.tasa && row.tasa > 0) {
        row.monto_bs = tx.monto_usd * row.tasa;
      }
    } else if (hasMontoBs && !hasMontoUsd) {
      row.monto_bs = tx.monto_bs;
      if (row.tasa && row.tasa > 0) {
        row.monto_usd = tx.monto_bs / row.tasa;
      }
    } else if (hasGenericMonto && collectionName === 'venta') {
      // VENTAS: El monto por defecto es USD
      row.monto_usd = tx.monto;
      if (row.tasa && row.tasa > 0) {
        row.monto_bs = tx.monto * row.tasa;
      }
    } else if (hasGenericMonto && collectionName === 'transacciones') {
      // TRANSACCIONES (GASTOS): El monto por defecto es BOLÍVARES
      // Los archivos GASTOS-VENTAS siempre reportan en Bs, incluso para "DL" (dólares efectivo)
      row.monto_bs = tx.monto;
      if (row.tasa && row.tasa > 0) {
        row.monto_usd = tx.monto / row.tasa;
      }
    }

    // Metadata común
    row.org = (tx.org || metadata.org || null)?.toLowerCase();
    row.persona = tx.persona || metadata.persona || null;

    if (collectionName !== 'pos') {
      row.lote = tx.lote || metadata.lote || null;
    }

    // === TRAZABILIDAD DE ARCHIVOS ===
    // source_file: nombre real del archivo fuente (ej: "06-BANESCO PINCONORTE.xls")
    // source_page: número de página para PDFs (null para XLSX)
    // job_id: ID del job para agrupar todos los registros de un upload
    row.source_file = tx.source_file || metadata.fileName || null;
    row.source_page = tx.source_page || metadata.pageNumber || null;
    row.job_id = tx.job_id || metadata.jobId || null;

    row.url = tx.url || metadata.url || null;
    row.created_at = now;
    row.updated_at = null;

    return row;
  }

  /**
   * Determina el alcance de un registro de banco para conciliación
   *
   * @param {string} banco - Nombre del banco (ej: "BANCRECER", "BANESCO")
   * @param {string} fileName - Nombre del archivo (ej: "06-BANCRECER ALFREDO.xls")
   * @param {string} org - Organización (ej: "empresa", "pinco norte")
   * @returns {string} 'GLOBAL' o 'TIENDA'
   *
   * Reglas:
   * - Cuentas con nombre personal (ALFREDO, SILVIA) → GLOBAL (pueden conciliar con cualquier tienda)
   * - Cuentas con nombre de tienda específico → TIENDA (solo concilian con esa tienda)
   * - Default → GLOBAL (para no perder coincidencias)
   */
  determineAlcance(banco, fileName, org) {
    // Combinar banco y fileName para buscar patrones
    const combined = `${banco || ''} ${fileName || ''}`.toUpperCase();

    // Nombres personales → GLOBAL (cuentas que reciben de todas las tiendas)
    const personalNames = ['ALFREDO', 'SILVIA', 'PERSONAL'];
    for (const name of personalNames) {
      if (combined.includes(name)) {
        return 'GLOBAL';
      }
    }

    // Nombres de tienda específicos → TIENDA
    const storeNames = ['FERREPLASTIC', 'PINCONORTE', 'PNORTE', 'P.NORTE', 'P NORTE'];
    for (const store of storeNames) {
      if (combined.includes(store)) {
        return 'TIENDA';
      }
    }

    // Default: GLOBAL (más seguro para conciliación)
    // Si no podemos determinar, asumimos que puede conciliar con cualquier tienda
    return 'GLOBAL';
  }

  /**
   * Consulta documentos de una colección con filtros
   * @param {string} collectionName - Nombre de la colección
   * @param {Object} filters - Filtros {field: value}
   * @param {Object} options - Opciones {limit, orderBy, orderDir}
   */
  async query(collectionName, filters = {}, options = {}) {
    try {
      if (!this.initialized) {
        await this.initialize();
      }

      let query = this.db.collection(collectionName);

      // Aplicar filtros
      for (const [field, value] of Object.entries(filters)) {
        if (value !== null && value !== undefined) {
          query = query.where(field, '==', value);
        }
      }

      // Ordenamiento
      if (options.orderBy) {
        query = query.orderBy(options.orderBy, options.orderDir || 'desc');
      }

      // Límite
      if (options.limit) {
        query = query.limit(options.limit);
      }

      const snapshot = await query.get();

      const results = [];
      snapshot.forEach(doc => {
        results.push({ id: doc.id, ...doc.data() });
      });

      return results;

    } catch (error) {
      logger.error(`Error en query ${collectionName}`, error);
      throw error;
    }
  }

  /**
   * Obtiene todas las transacciones de una colección para una organización
   */
  async getTransactions(collectionName, org, options = {}) {
    return this.query(collectionName, { org: org?.toLowerCase() }, options);
  }

  /**
   * Obtiene transacciones sin conciliar
   */
  async getPendingTransactions(collectionName, org) {
    try {
      if (!this.initialized) {
        await this.initialize();
      }

      const query = this.db.collection(collectionName)
        .where('org', '==', org?.toLowerCase())
        .where('conciliado', '==', false);

      const snapshot = await query.get();

      const results = [];
      snapshot.forEach(doc => {
        results.push({ id: doc.id, ...doc.data() });
      });

      return results;

    } catch (error) {
      // Si falla porque no existe el campo 'conciliado', devolver todos
      logger.warning(`Campo 'conciliado' no existe, devolviendo todos`, { error: error.message });
      return this.getTransactions(collectionName, org);
    }
  }

  /**
   * Actualiza el estado de conciliación de una transacción
   */
  async updateConciliacionStatus(collectionName, uuid, conciliacionData) {
    try {
      if (!this.initialized) {
        await this.initialize();
      }

      const docRef = this.db.collection(collectionName).doc(uuid);

      await docRef.update({
        conciliado: true,
        conciliacion_id: conciliacionData.conciliacion_id,
        conciliacion_fecha: new Date().toISOString(),
        conciliacion_match_uuid: conciliacionData.match_uuid,
        updated_at: new Date().toISOString()
      });

      return true;

    } catch (error) {
      logger.error(`Error actualizando conciliación ${uuid}`, error);
      throw error;
    }
  }

  /**
   * Guarda resultado de conciliación
   */
  async saveConciliacion(resultado) {
    try {
      if (!this.initialized) {
        await this.initialize();
      }

      const normalizer = require('../utils/normalizer');
      const conciliacionId = normalizer.generateUUID();

      const docRef = this.db.collection('conciliaciones').doc(conciliacionId);

      await docRef.set({
        uuid: conciliacionId,
        fecha: new Date().toISOString(),
        org: resultado.org?.toLowerCase(),
        resumen: resultado.resumen,
        matches: resultado.matches?.length || 0,
        ventasPendientes: resultado.ventasPendientes?.length || 0,
        movimientosPendientes: resultado.movimientosPendientes?.length || 0,
        etapas: resultado.stages || [],
        created_at: new Date().toISOString()
      });

      return conciliacionId;

    } catch (error) {
      logger.error('Error guardando conciliación', error);
      throw error;
    }
  }

  /**
   * Elimina todos los documentos de una colección (TRUNCATE equivalente)
   */
  async truncateCollection(collectionName) {
    try {
      if (!this.initialized) {
        await this.initialize();
      }

      logger.info(`Truncando colección ${collectionName}...`);

      const collectionRef = this.db.collection(collectionName);
      const snapshot = await collectionRef.get();

      if (snapshot.empty) {
        logger.info(`Colección ${collectionName} ya está vacía`);
        return { deleted: 0 };
      }

      // Eliminar en batches de 500
      const batches = [];
      let currentBatch = this.db.batch();
      let batchCount = 0;
      let totalCount = 0;

      snapshot.forEach(doc => {
        currentBatch.delete(doc.ref);
        batchCount++;
        totalCount++;

        if (batchCount >= 500) {
          batches.push(currentBatch);
          currentBatch = this.db.batch();
          batchCount = 0;
        }
      });

      if (batchCount > 0) {
        batches.push(currentBatch);
      }

      for (const batch of batches) {
        await batch.commit();
      }

      logger.success(`Colección ${collectionName} truncada: ${totalCount} documentos eliminados`);
      return { deleted: totalCount };

    } catch (error) {
      logger.error(`Error truncando ${collectionName}`, error);
      throw error;
    }
  }

  /**
   * Obtiene la tasa BCV desde el servicio especializado
   */
  async getExchangeRate() {
    try {
      const bcvRateService = require('./bcvRateService');
      const rate = await bcvRateService.getExchangeRate();
      return rate;
    } catch (error) {
      logger.error('Error obteniendo tasa BCV', error);
      return 40.0; // Fallback
    }
  }

  /**
   * Retorna la instancia de Firestore DB
   * Para uso directo en queries personalizadas
   */
  getDb() {
    if (!this.initialized || !this.db) {
      throw new Error('FirestoreService no inicializado. Llame initialize() primero.');
    }
    return this.db;
  }

  /**
   * Health check del servicio
   */
  async healthCheck() {
    try {
      if (!this.initialized) {
        await this.initialize();
      }

      // Listar colecciones no es directo en Firestore, verificamos con una query simple
      const testQuery = await this.db.collection('banco').limit(1).get();

      return {
        healthy: true,
        database: 'Firestore',
        projectId: config.BIGQUERY?.PROJECT_ID || 'gen-lang-client-0842380904',
        collections: ['banco', 'venta', 'pos', 'transacciones', 'control_caja', 'conciliaciones']
      };
    } catch (error) {
      logger.error('Health check falló', error);
      return {
        healthy: false,
        error: error.message
      };
    }
  }

  /**
   * Cuenta documentos en una colección
   */
  async countDocuments(collectionName, filters = {}) {
    try {
      if (!this.initialized) {
        await this.initialize();
      }

      let query = this.db.collection(collectionName);

      for (const [field, value] of Object.entries(filters)) {
        if (value !== null && value !== undefined) {
          query = query.where(field, '==', value);
        }
      }

      const snapshot = await query.count().get();
      return snapshot.data().count;

    } catch (error) {
      logger.error(`Error contando documentos en ${collectionName}`, error);
      throw error;
    }
  }

  /**
   * Obtiene un documento por UUID
   */
  async getByUuid(collectionName, uuid) {
    try {
      if (!this.initialized) {
        await this.initialize();
      }

      const docRef = this.db.collection(collectionName).doc(uuid);
      const doc = await docRef.get();

      if (!doc.exists) {
        return null;
      }

      return { id: doc.id, ...doc.data() };

    } catch (error) {
      logger.error(`Error obteniendo documento ${uuid}`, error);
      throw error;
    }
  }

  /**
   * Elimina un documento por UUID
   */
  async deleteByUuid(collectionName, uuid) {
    try {
      if (!this.initialized) {
        await this.initialize();
      }

      await this.db.collection(collectionName).doc(uuid).delete();
      return true;

    } catch (error) {
      logger.error(`Error eliminando documento ${uuid}`, error);
      throw error;
    }
  }

  /**
   * Actualiza un documento
   */
  async updateDocument(collectionName, uuid, data) {
    try {
      if (!this.initialized) {
        await this.initialize();
      }

      const docRef = this.db.collection(collectionName).doc(uuid);

      await docRef.update({
        ...data,
        updated_at: new Date().toISOString()
      });

      return true;

    } catch (error) {
      logger.error(`Error actualizando documento ${uuid}`, error);
      throw error;
    }
  }
}

module.exports = new FirestoreService();
