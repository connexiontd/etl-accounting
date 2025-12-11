/**
 * Dashboard de Conciliacion Bancaria
 * Cloud Function independiente - Version Firestore
 * Funciona tanto con datos conciliados como sin conciliar
 *
 * CHANGELOG:
 * - 2025-12-03: AGREGADO soporte para rango de fechas (fechaInicio + fechaFin)
 * - 2025-12-02: MIGRADO de BigQuery a Firestore
 * - 2025-12-01: FIXED: Normalizacion de fechas para evitar desfase UTC
 * - 2025-11-25: Aumentado limite de pendientes de 100 a 500
 * - 2025-11-25: Mejorado logging para debugging
 * - 2025-11-25: Agregada validacion de arrays antes de retornar
 */

const firestoreService = require('./services/firestoreService');
const config = require('./config');
const { FieldValue } = require('@google-cloud/firestore');

/**
 * Normaliza fechas para evitar problemas de timezone
 * Firestore devuelve Timestamps que pueden causar
 * desfase de 1 día cuando se serializan a JSON.
 *
 * SOLUCION: Convertir explícitamente a string YYYY-MM-DD
 */
function normalizeFecha(fecha) {
  if (!fecha) return fecha;

  // Si es un Firestore Timestamp con .toDate()
  if (fecha && typeof fecha.toDate === 'function') {
    const d = fecha.toDate();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // Si es un objeto con .value (legacy)
  if (fecha && typeof fecha === 'object' && 'value' in fecha) {
    return fecha.value;
  }

  // Si es un objeto Date de JavaScript
  if (fecha instanceof Date) {
    const year = fecha.getFullYear();
    const month = String(fecha.getMonth() + 1).padStart(2, '0');
    const day = String(fecha.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // Si ya es string, retornar tal cual
  if (typeof fecha === 'string') {
    return fecha;
  }

  // Fallback: convertir a string
  return String(fecha);
}

/**
 * Normaliza todas las fechas en un objeto o array de forma recursiva
 */
function normalizeAllDates(obj) {
  if (Array.isArray(obj)) {
    return obj.map(item => normalizeAllDates(item));
  }

  if (obj && typeof obj === 'object') {
    const normalized = {};
    for (const [key, value] of Object.entries(obj)) {
      // Si el campo se llama 'fecha', normalizarlo
      if (key === 'fecha') {
        normalized[key] = normalizeFecha(value);
      } else if (typeof value === 'object') {
        // Recursivo para objetos anidados
        normalized[key] = normalizeAllDates(value);
      } else {
        normalized[key] = value;
      }
    }
    return normalized;
  }

  return obj;
}

// SECURITY: Password should be in environment variables
const PASSWORD = process.env.DASHBOARD_PASSWORD || '743de2a148';

// Input validation helpers
const sanitizeInput = (input) => {
  if (typeof input !== 'string') return input;
  // Remove SQL injection patterns and special characters (dash at end to avoid range error)
  return input.replace(/['";\\-]/g, '').trim();
};

const sanitizeDate = (date) => {
  if (typeof date !== 'string') return date;
  // For dates, only remove dangerous characters but keep dashes
  return date.replace(/['";\\]/g, '').trim();
};

const validateDateFormat = (date) => {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  return dateRegex.test(date);
};

const validateStoreInput = (store) => {
  if (!store) return true;
  // Allow "*" for "all stores" option
  if (store === '*') return true;
  // Only allow alphanumeric, spaces, dots and basic punctuation
  const storeRegex = /^[a-zA-Z0-9\s._-]{1,100}$/;
  return storeRegex.test(store);
};

// Configuracion de limites
const LIMITS = {
  MATCHES: 500,      // Transacciones conciliadas (ventas) - aumentado de 100
  PENDIENTES: 500,   // Transacciones pendientes (aumentado de 100)
  REVISION: 200,     // Transacciones que requieren revision - aumentado de 100
  TRANSFERENCIAS: 200, // Transferencias internas - aumentado de 100
  TRANSACCIONES: 200, // Gastos/transacciones sin efectivo
  GASTOS_CONCILIADOS: 200 // Gastos reconciliados con banco - aumentado de 100
};

/**
 * Funcion HTTP para el dashboard de conciliacion
 */
async function dashboardConciliacion(req, res) {
  try {
    // SECURITY: CORS configuration - allow GCS bucket origin
    const origin = req.headers.origin;
    const allowedOrigins = [
      'https://storage.googleapis.com',
      'http://storage.googleapis.com',
      'http://localhost:5173',
      'http://localhost:3000'
    ];

    // Set CORS headers - allow GCS or localhost, fallback to wildcard
    if (origin && (allowedOrigins.some(allowed => origin.startsWith(allowed)) || origin.includes('storage.googleapis.com'))) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Access-Control-Allow-Credentials', 'true');
    } else {
      // Fallback: allow all origins for GCS static hosting
      res.set('Access-Control-Allow-Origin', '*');
    }

    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin');
    res.set('Access-Control-Max-Age', '86400');

    // Security headers
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('X-XSS-Protection', '1; mode=block');
    res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.set('Content-Security-Policy', "default-src 'self'");

    if (req.method === 'OPTIONS') {
      return res.status(204).send('');
    }

    // Only allow GET requests
    if (req.method !== 'GET') {
      return res.status(405).json({ error: 'Metodo no permitido' });
    }

    // Verificar contrasena
    const key = req.query.key || req.cookies?.auth_key;
    if (!key || key !== PASSWORD) {
      // SECURITY: Log failed auth attempts
      console.warn(`[SECURITY] Failed auth attempt from IP: ${req.ip || req.headers['x-forwarded-for'] || 'unknown'}`);
      return res.status(401).json({ error: 'No autorizado' });
    }

    const action = sanitizeInput(req.query.action);

    switch (action) {
      case 'getStores':
        const stores = await getStores();
        return res.status(200).json(stores);

      case 'runReconciliation':
        // Ejecutar proceso de conciliación
        return await runReconciliationAction(req, res);

      case 'getData':
        // SECURITY: Validate and sanitize inputs
        // Soporta rango de fechas: fechaInicio + fechaFin, o fecha unica (backwards compatible)
        const rawFechaInicio = req.query.fechaInicio || req.query.fecha || new Date().toISOString().split('T')[0];
        const rawFechaFin = req.query.fechaFin || rawFechaInicio; // Si no hay fechaFin, usar fechaInicio
        const rawStore = req.query.store || null;

        // Validate date formats
        if (!validateDateFormat(rawFechaInicio)) {
          return res.status(400).json({ error: 'Formato de fechaInicio invalido. Use: YYYY-MM-DD' });
        }
        if (!validateDateFormat(rawFechaFin)) {
          return res.status(400).json({ error: 'Formato de fechaFin invalido. Use: YYYY-MM-DD' });
        }

        // Validate date range (fechaInicio <= fechaFin)
        if (rawFechaInicio > rawFechaFin) {
          return res.status(400).json({ error: 'fechaInicio debe ser menor o igual a fechaFin' });
        }

        // Validate store input
        if (rawStore && !validateStoreInput(rawStore)) {
          return res.status(400).json({ error: 'Nombre de tienda invalido' });
        }

        const fechaInicio = sanitizeDate(rawFechaInicio);
        const fechaFin = sanitizeDate(rawFechaFin);
        // Convert "*" (all stores) to null for query logic
        // IMPORTANTE: Normalizar a lowercase para consistencia con Firestore
        const store = (rawStore && rawStore !== '*') ? sanitizeInput(rawStore).toLowerCase() : null;

        const data = await getConciliacionData(fechaInicio, fechaFin, store);
        return res.status(200).json(data);

      case 'removeAsociacion':
        // Desvincular una asociación de un documento banco
        return await removeAsociacionAction(req, res);

      default:
        return res.status(400).json({ error: 'Accion no valida. Use: getStores, getData, runReconciliation, removeAsociacion' });
    }

  } catch (error) {
    console.error('[Dashboard] Error en dashboard conciliacion:', error);
    // SECURITY: Don't expose internal error details to client
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

/**
 * Obtener lista de tiendas disponibles desde Firestore
 * Consulta TODAS las colecciones: banco, venta, pos, transacciones
 */
async function getStores() {
  try {
    await firestoreService.initialize();
    const db = firestoreService.getDb();

    const orgsSet = new Set();

    // Consultar todas las colecciones que pueden tener datos de tiendas
    const collections = ['banco', 'venta', 'pos', 'transacciones'];

    console.log('[Dashboard] getStores: Consultando colecciones:', collections.join(', '));

    for (const collectionName of collections) {
      try {
        const snapshot = await db.collection(collectionName)
          .where('org', '!=', '')
          .select('org')
          .limit(1000) // Limitar para evitar queries muy grandes
          .get();

        console.log(`[Dashboard] getStores: ${collectionName} tiene ${snapshot.size} docs con org`);

        snapshot.forEach(doc => {
          const org = doc.data().org;
          if (org && typeof org === 'string' && org.trim()) {
            // Capitalize first letter of each word
            const normalized = org.split(' ')
              .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
              .join(' ');
            orgsSet.add(normalized);
          }
        });
      } catch (err) {
        // Ignorar errores de colecciones que no existen
        console.log(`[Dashboard] getStores: Coleccion ${collectionName} no tiene datos o no existe`);
      }
    }

    const stores = Array.from(orgsSet).sort();
    console.log('[Dashboard] getStores: Tiendas encontradas:', stores);
    return stores;
  } catch (error) {
    console.error('[Dashboard] Error obteniendo tiendas:', error);
    return [];
  }
}

/**
 * Obtener datos de conciliacion desde Firestore
 * VERSION HIBRIDA: Funciona con y sin asociaciones
 * Soporta rango de fechas (fechaInicio a fechaFin)
 */
async function getConciliacionData(fechaInicio, fechaFin, store = null) {
  await firestoreService.initialize();
  const db = firestoreService.getDb();

  console.log(`[Dashboard] ========================================`);
  console.log(`[Dashboard] Consultando datos para rango: ${fechaInicio} a ${fechaFin}, tienda: ${store || 'TODAS'}`);
  console.log(`[Dashboard] Limites configurados:`, LIMITS);

  try {
    // Build base queries con rango de fechas
    // Firestore soporta >= y <= para strings en formato YYYY-MM-DD
    // === BANCO: Query especial para incluir cuentas GLOBAL ===
    // Las cuentas personales (ALFREDO, SILVIA) tienen alcance=GLOBAL y pueden
    // conciliar con ventas de cualquier tienda
    let bancoQuery = db.collection('banco')
      .where('fecha', '>=', fechaInicio)
      .where('fecha', '<=', fechaFin);

    // Query adicional para bancos GLOBAL (cuentas personales)
    let bancoGlobalQuery = db.collection('banco')
      .where('fecha', '>=', fechaInicio)
      .where('fecha', '<=', fechaFin)
      .where('alcance', '==', 'GLOBAL');

    let ventaQuery = db.collection('venta')
      .where('fecha', '>=', fechaInicio)
      .where('fecha', '<=', fechaFin);

    let transaccionesQuery = db.collection('transacciones')
      .where('fecha', '>=', fechaInicio)
      .where('fecha', '<=', fechaFin);

    // Add store filter if specified
    if (store) {
      // Banco: filtrar por org de la tienda específica
      bancoQuery = bancoQuery.where('org', '==', store.toLowerCase());
      // Las ventas y transacciones siempre se filtran por tienda
      ventaQuery = ventaQuery.where('org', '==', store.toLowerCase());
      transaccionesQuery = transaccionesQuery.where('org', '==', store.toLowerCase());
    }

    console.log('[Dashboard] Ejecutando queries Firestore...');

    // Execute all queries in parallel
    // Si hay tienda específica, también traemos los bancos GLOBAL
    const queries = [
      bancoQuery.get(),
      ventaQuery.get(),
      transaccionesQuery.get()
    ];

    // Si hay filtro de tienda, agregar query de bancos GLOBAL
    if (store) {
      queries.push(bancoGlobalQuery.get());
    }

    const results = await Promise.all(queries);
    const bancoSnapshot = results[0];
    const ventaSnapshot = results[1];
    const transaccionesSnapshot = results[2];
    const bancoGlobalSnapshot = store ? results[3] : null;

    // Process banco documents
    // IMPORTANTE: Normalizar monto_bs desde monto_orig si es null
    const bancoDocs = [];
    const seenBancoIds = new Set(); // Para evitar duplicados al combinar queries

    // Procesar banco docs de la tienda específica
    bancoSnapshot.forEach(doc => {
      const data = doc.data();
      // Si monto_bs es null/0, usar monto_orig (que contiene el monto del banco)
      if (!data.monto_bs && data.monto_orig) {
        data.monto_bs = data.monto_orig;
      }
      bancoDocs.push({ id: doc.id, ...data });
      seenBancoIds.add(doc.id);
    });

    // Agregar banco docs GLOBAL (cuentas personales que aplican a todas las tiendas)
    // Solo si hay filtro de tienda y evitando duplicados
    if (bancoGlobalSnapshot) {
      let globalCount = 0;
      bancoGlobalSnapshot.forEach(doc => {
        if (!seenBancoIds.has(doc.id)) {
          const data = doc.data();
          if (!data.monto_bs && data.monto_orig) {
            data.monto_bs = data.monto_orig;
          }
          bancoDocs.push({ id: doc.id, ...data });
          seenBancoIds.add(doc.id);
          globalCount++;
        }
      });
      if (globalCount > 0) {
        console.log(`[Dashboard] +${globalCount} banco docs de cuentas GLOBAL (personales)`);
      }
    }

    // Process venta documents
    const ventaDocs = [];
    ventaSnapshot.forEach(doc => {
      ventaDocs.push({ id: doc.id, ...doc.data() });
    });

    // Process transacciones documents
    const transaccionesDocs = [];
    transaccionesSnapshot.forEach(doc => {
      transaccionesDocs.push({ id: doc.id, ...doc.data() });
    });

    // Separar por tipo para reconciliación
    const egresosDocs = transaccionesDocs.filter(t => t.tipo === 'EGRESO');
    const ingresosDocs = transaccionesDocs.filter(t => t.tipo === 'INGRESO');

    /**
     * Busca un declarado (transaccion) que matchee con un movimiento banco
     * @param {Object} bancoDoc - Documento de banco
     * @param {Array} declarados - Lista de transacciones a buscar
     * @param {number} toleranciaFija - Tolerancia fija en Bs para el match (default 5)
     * @param {number} toleranciaPct - Tolerancia porcentual (default 5% = 0.05)
     * @returns {Object|null} - El declarado que matchea o null
     *
     * NOTA: Usa tolerancia híbrida para evitar false matches en montos pequeños.
     * El match requiere que la diferencia sea <= MAX(toleranciaFija, toleranciaPct * montoMayor)
     * pero nunca más del 20% de diferencia proporcional.
     */
    function findMatchingDeclarado(bancoDoc, declarados, toleranciaFija = 5, toleranciaPct = 0.05) {
      const montoBanco = Math.abs(parseFloat(bancoDoc.monto_bs || bancoDoc.monto_orig) || 0);
      const fechaBanco = normalizeFecha(bancoDoc.fecha);
      const esCreditoBanco = (parseFloat(bancoDoc.monto_bs || bancoDoc.monto_orig) || 0) >= 0;

      return declarados.find(d => {
        const montoDecl = Math.abs(parseFloat(d.monto_bs) || 0);
        const fechaDecl = normalizeFecha(d.fecha);

        // Match por fecha
        const matchFecha = fechaBanco === fechaDecl;
        if (!matchFecha) return false;

        // Match por tipo: crédito banco = INGRESO declarado, débito banco = EGRESO declarado
        const matchTipo = (esCreditoBanco && d.tipo === 'INGRESO') ||
                         (!esCreditoBanco && d.tipo === 'EGRESO');
        if (!matchTipo) return false;

        // Tolerancia híbrida:
        // 1. Calcular tolerancia proporcional basada en el monto mayor
        const montoMayor = Math.max(montoBanco, montoDecl);
        const toleranciaProporcional = montoMayor * toleranciaPct;

        // 2. Usar la tolerancia mayor entre fija y proporcional
        const toleranciaEfectiva = Math.max(toleranciaFija, toleranciaProporcional);

        // 3. Calcular diferencia absoluta
        const diferencia = Math.abs(montoBanco - montoDecl);

        // 4. Verificar que la diferencia no exceda la tolerancia efectiva
        //    Y que la diferencia proporcional no sea mayor al 20% (evita falsos positivos extremos)
        const diferenciaPct = montoMayor > 0 ? diferencia / montoMayor : 1;
        const matchMonto = diferencia <= toleranciaEfectiva && diferenciaPct <= 0.20;

        return matchMonto;
      });
    }

    // IDs de declarados ya usados (para evitar duplicados)
    const declaradosUsados = new Set();

    console.log('[Dashboard] ----------------------------------------');
    console.log('[Dashboard] RESULTADOS DE QUERIES:');
    console.log('[Dashboard] - Banco docs:', bancoDocs.length, store ? `(tienda: ${store} + GLOBAL)` : '(todas)');
    console.log('[Dashboard] - Venta docs:', ventaDocs.length);
    console.log('[Dashboard] - Transacciones docs:', transaccionesDocs.length);
    console.log('[Dashboard] - EGRESOS (gastos):', egresosDocs.length);

    // Calculate statistics
    const total = bancoDocs.length;
    const conciliados = bancoDocs.filter(b => b.asociaciones && b.asociaciones.length > 0).length;
    const noConciliados = total - conciliados;
    const requierenRevision = bancoDocs.filter(b => b.requiere_revision_manual === true).length;
    // Contar transferencias con mejor detección (se calculará después)
    let transferenciasInternas = bancoDocs.filter(b => b.es_transferencia_interna === true).length;
    const porcentaje = total > 0 ? Math.round((conciliados / total) * 1000) / 10 : 0;

    const safeStats = {
      total,
      conciliados,
      no_conciliados: noConciliados,
      requieren_revision: requierenRevision,
      transferencias_internas: transferenciasInternas,
      porcentaje,
      transacciones: transaccionesDocs.length
    };

    console.log('[Dashboard] ----------------------------------------');
    console.log('[Dashboard] STATS PROCESADOS:', JSON.stringify(safeStats, null, 2));

    // Build matches array (banco records with asociaciones de VENTAS)
    // NUEVO: Detectar match múltiple (banco + venta + declarado = triple match)
    const matchesRows = bancoDocs
      .filter(b => {
        if (!b.asociaciones || b.asociaciones.length === 0) return false;
        return b.asociaciones.some(a =>
          a.tipo_asociacion === 'cobro_cliente' ||
          (a.tabla === 'venta' && !['pago_gasto', 'egreso'].includes(a.tipo_asociacion))
        );
      })
      .slice(0, LIMITS.MATCHES)
      .map(b => {
        const asoc = b.asociaciones.find(a => a.tipo_asociacion === 'cobro_cliente') ||
                     b.asociaciones.find(a => a.tabla === 'venta' && !['pago_gasto', 'egreso'].includes(a.tipo_asociacion)) ||
                     b.asociaciones[0];

        // NUEVO: Buscar declarado que matchee (triple match)
        // Usa tolerancia híbrida: 5 Bs fija + 5% proporcional + máx 20% diferencia
        const declaradoMatch = findMatchingDeclarado(b, ingresosDocs);
        if (declaradoMatch) {
          declaradosUsados.add(declaradoMatch.id);
        }

        // Determinar tipo de match
        const tipoMatch = declaradoMatch ? 'triple' : 'doble_venta';

        // Buscar la venta original para obtener metodo_pago
        const ventaOriginal = ventaDocs.find(v => v.id === asoc.documento_id);
        const metodoPago = ventaOriginal?.metodo_pago || asoc.detalles?.metodo_pago || '';

        return {
          // Datos de la venta
          venta: {
            cliente: asoc.detalles?.cliente || '',
            monto_bs: asoc.detalles?.monto_bs || 0,
            factura: asoc.detalles?.factura || '',
            descripcion: asoc.detalles?.descripcion || '',
            documento_id: asoc.documento_id,
            metodo_pago: metodoPago
          },
          // Datos del movimiento bancario
          movimiento: {
            monto: parseFloat(b.monto_bs || b.monto_orig) || 0,
            descripcion: b.descripcion,
            referencia: b.referencia,
            banco: b.banco
          },
          // NUEVO: Datos del declarado (si existe)
          declarado: declaradoMatch ? {
            descripcion: declaradoMatch.descripcion || '',
            categoria: declaradoMatch.categoria || '',
            monto_bs: declaradoMatch.monto_bs || 0,
            tipo: declaradoMatch.tipo,
            documento_id: declaradoMatch.id
          } : null,
          // NUEVO: Tipo de match
          tipo_match: tipoMatch,
          // Metadata
          fecha: b.fecha,
          org: b.org,
          timestamp_conciliacion: asoc.created_at || b.reconciliado_at,
          es_transferencia_interna: b.es_transferencia_interna || false,
          num_asociaciones: b.asociaciones.length,
          tipo_documento: asoc.tabla,
          tipo_asociacion: asoc.tipo_asociacion,
          score: asoc.nivel_confianza === 'alta' ? 0.95 : (asoc.nivel_confianza === 'media' ? 0.85 : 0.7),
          confianza: asoc.nivel_confianza,
          color_confianza: asoc.color_confianza,
          metodo: asoc.metodo_matching,
          motivo_vinculacion: asoc.motivo,
          auto_aprobado: true,
          // Campos planos para compatibilidad
          cliente: asoc.detalles?.cliente || '',
          monto_bs: parseFloat(b.monto_bs || b.monto_orig) || 0,
          banco: b.banco,
          banco_desc: b.descripcion,
          banco_ref: b.referencia,
          metodo_pago: metodoPago
        };
      });

    // Build pendientes array (ventas without matching banco)
    // Find ventas that don't have a matching banco record
    const pendientesRows = ventaDocs
      .filter(v => {
        // Check if any banco record matches this venta
        return !bancoDocs.some(b =>
          b.fecha === v.fecha &&
          b.org === v.org &&
          Math.abs((parseFloat(b.monto_bs) || 0) - (parseFloat(v.monto_bs) || 0)) < 1.0
        );
      })
      .slice(0, LIMITS.PENDIENTES)
      .map(v => ({
        fecha: v.fecha,
        num_factura: v.num_factura,
        cliente: v.cliente,
        descripcion: v.descripcion,
        monto_usd: parseFloat(v.monto_usd) || 0,
        monto_bs: parseFloat(v.monto_bs) || 0,
        metodo_pago: v.metodo_pago || '',
        org: v.org,
        tipo_doc: 'venta'
      }));

    // Build revision array
    const revisionRows = bancoDocs
      .filter(b => b.requiere_revision_manual === true)
      .slice(0, LIMITS.REVISION)
      .map(b => ({
        fecha: b.fecha,
        banco: b.banco,
        descripcion: b.descripcion,
        referencia: b.referencia,
        monto_usd: parseFloat(b.monto_usd) || 0,
        monto_bs: parseFloat(b.monto_bs) || 0,
        org: b.org,
        tipo_op: b.tipo_op,
        notas: b.notas_reconciliacion || '',
        motivo: b.motivo_revision || '',
        num_asociaciones: b.asociaciones?.length || 0
      }));

    // Build transferencias array - detectar transferencias internas
    // Una transferencia interna es cuando hay dos movimientos del mismo monto pero signos opuestos
    // en la misma fecha (uno es débito y otro crédito entre diferentes cuentas/orgs)
    const transferKeywords = ['TRF', 'TRANSFERENCIA', 'TRASPASO', 'MOV.ENTRE', 'ENTRE CTAS'];

    // Buscar candidatos: movimientos sin asociaciones con keywords de transferencia
    const transferCandidates = bancoDocs.filter(b => {
      // Si ya tiene flag es_transferencia_interna, incluirlo
      if (b.es_transferencia_interna === true) return true;

      // Si tiene asociaciones de venta o gasto, no es transferencia
      if (b.asociaciones && b.asociaciones.length > 0) return false;

      // Buscar keywords en descripción
      const desc = (b.descripcion || '').toUpperCase();
      const hasKeyword = transferKeywords.some(kw => desc.includes(kw));
      if (hasKeyword) return true;

      // Buscar si hay otro movimiento con monto opuesto en la misma fecha
      const monto = parseFloat(b.monto_bs || b.monto_orig) || 0;
      const fechaNorm = normalizeFecha(b.fecha);
      const hasMatch = bancoDocs.some(other => {
        if (other.id === b.id) return false;
        const otherMonto = parseFloat(other.monto_bs || other.monto_orig) || 0;
        const otherFecha = normalizeFecha(other.fecha);
        // Mismo monto absoluto, signos opuestos, misma fecha
        return fechaNorm === otherFecha &&
               Math.abs(Math.abs(monto) - Math.abs(otherMonto)) < 1 &&
               (monto * otherMonto < 0);  // Signos opuestos
      });
      return hasMatch;
    });

    const transferenciaRows = transferCandidates
      .slice(0, LIMITS.TRANSFERENCIAS)
      .map(b => ({
        fecha: b.fecha,
        banco: b.banco,
        descripcion: b.descripcion,
        referencia: b.referencia,
        monto_usd: parseFloat(b.monto_usd) || 0,
        monto_bs: parseFloat(b.monto_bs) || 0,
        org: b.org,
        tipo_op: b.tipo_op,
        notas: b.notas_reconciliacion || '',
        num_asociaciones: b.asociaciones?.length || 0,
        detectado_por: b.es_transferencia_interna ? 'flag' : 'algoritmo'
      }));

    // Build transacciones array
    const transaccionesRows = transaccionesDocs
      .slice(0, LIMITS.TRANSACCIONES)
      .map(t => ({
        fecha: t.fecha,
        tipo: t.tipo,
        descripcion: t.descripcion,
        categoria: t.categoria,
        referencia: t.referencia,
        monto_usd: parseFloat(t.monto_usd) || 0,
        monto_bs: parseFloat(t.monto_bs) || 0,
        org: t.org,
        tipo_doc: 'transaccion'
      }));

    // Build gastos_conciliados array (EGRESOS reconciled with bank débitos)
    // Buscar movimientos bancarios de tipo débito que tienen asociaciones con EGRESOS
    const gastosConciliadosRows = bancoDocs
      .filter(b => {
        // Verificar que tenga asociaciones con egresos
        if (!b.asociaciones || b.asociaciones.length === 0) return false;
        return b.asociaciones.some(a =>
          a.tabla === 'transacciones' &&
          (a.tipo_asociacion === 'pago_gasto' || a.tipo_asociacion === 'egreso')
        );
      })
      .slice(0, LIMITS.GASTOS_CONCILIADOS)
      .map(b => {
        const asoc = b.asociaciones.find(a =>
          a.tabla === 'transacciones' &&
          (a.tipo_asociacion === 'pago_gasto' || a.tipo_asociacion === 'egreso')
        ) || b.asociaciones[0];
        return {
          // Datos del gasto (nested object)
          gasto: {
            descripcion: asoc.detalles?.descripcion || '',
            categoria: asoc.detalles?.categoria || '',
            monto_bs: asoc.detalles?.monto_bs || 0,
            documento_id: asoc.documento_id
          },
          // Datos del movimiento bancario (nested object)
          movimiento: {
            monto: Math.abs(parseFloat(b.monto_bs || b.monto_orig)) || 0,
            descripcion: b.descripcion,
            referencia: b.referencia,
            banco: b.banco
          },
          // Metadata
          fecha: b.fecha,
          org: b.org,
          timestamp_conciliacion: asoc.created_at || b.reconciliado_at,
          tipo_asociacion: asoc.tipo_asociacion,
          confianza: asoc.nivel_confianza,
          color_confianza: asoc.color_confianza,
          metodo: asoc.metodo_matching,
          motivo_vinculacion: asoc.motivo,
          score: asoc.nivel_confianza === 'alta' ? 0.95 : (asoc.nivel_confianza === 'media' ? 0.85 : 0.7),
          auto_aprobado: true
        };
      });

    // Actualizar stat de transferencias con la detección mejorada
    safeStats.transferencias_internas = transferenciaRows.length;

    // NUEVO: Build "respaldados" array
    // Movimientos banco que matchean con declarado pero NO tienen asociación de venta
    // Son créditos bancarios respaldados por declaración de trabajadores pero sin factura
    const respaldadosRows = bancoDocs
      .filter(b => {
        // No debe tener asociaciones con ventas
        const tieneAsocVenta = b.asociaciones && b.asociaciones.some(a =>
          a.tipo_asociacion === 'cobro_cliente' || a.tabla === 'venta'
        );
        if (tieneAsocVenta) return false;

        // No debe tener asociaciones con gastos
        const tieneAsocGasto = b.asociaciones && b.asociaciones.some(a =>
          a.tipo_asociacion === 'pago_gasto' || a.tipo_asociacion === 'egreso'
        );
        if (tieneAsocGasto) return false;

        // No es transferencia interna
        if (b.es_transferencia_interna === true) return false;

        // Debe matchear con algún declarado que no se haya usado
        // Usa tolerancia híbrida: 5 Bs fija + 5% proporcional + máx 20% diferencia
        const declarado = findMatchingDeclarado(b, transaccionesDocs);
        return declarado && !declaradosUsados.has(declarado.id);
      })
      .slice(0, 100)
      .map(b => {
        const declarado = findMatchingDeclarado(b, transaccionesDocs);
        if (declarado) {
          declaradosUsados.add(declarado.id);
        }
        const esCreditoBanco = (parseFloat(b.monto_bs || b.monto_orig) || 0) >= 0;

        return {
          movimiento: {
            monto: parseFloat(b.monto_bs || b.monto_orig) || 0,
            descripcion: b.descripcion,
            referencia: b.referencia,
            banco: b.banco
          },
          declarado: declarado ? {
            descripcion: declarado.descripcion || '',
            categoria: declarado.categoria || '',
            monto_bs: declarado.monto_bs || 0,
            tipo: declarado.tipo,
            documento_id: declarado.id
          } : null,
          tipo_match: 'respaldado',
          tipo_flujo: esCreditoBanco ? 'ingreso' : 'egreso',
          fecha: b.fecha,
          org: b.org,
          banco_id: b.id
        };
      });

    // Calcular estadísticas de tipos de match
    const matchStats = {
      triple: matchesRows.filter(r => r.tipo_match === 'triple').length,
      doble_venta: matchesRows.filter(r => r.tipo_match === 'doble_venta').length,
      respaldados: respaldadosRows.length
    };

    // ===============================================
    // AUDIT METRICS - Métricas de Auditoría
    // ===============================================

    // 1. POS Declarado vs Banco
    // Declarado: transacciones con "POS" o "PUNTO" en descripción/categoria
    const posDeclaradoItems = transaccionesDocs.filter(t => {
      const desc = (t.descripcion || '').toUpperCase();
      const cat = (t.categoria || '').toUpperCase();
      return (desc.includes('POS') || desc.includes('PUNTO') || cat.includes('POS')) && t.tipo === 'INGRESO';
    });
    const posDeclarado = posDeclaradoItems.reduce((sum, t) => sum + Math.abs(parseFloat(t.monto_bs) || 0), 0);

    // Banco: entradas que parecen POS (liquidaciones de tarjeta, TDD, TDC, etc)
    const posBancoItems = bancoDocs.filter(b => {
      const desc = (b.descripcion || '').toUpperCase();
      const monto = parseFloat(b.monto_bs || b.monto_orig) || 0;
      // Incluir liquidaciones de tarjeta (MAESTRO, CREDITO, VISA, etc)
      return (desc.includes('ND TDD') || desc.includes('POS') || desc.includes('NDC TDC') ||
              desc.includes('PUNTO DE VENTA') || desc.includes('LIQUIDACION MAESTRO') ||
              desc.includes('LIQUIDACION CREDITO') || desc.includes('LIQUIDACION VISA') ||
              desc.includes('N/C LIQUIDACION')) && monto > 0;
    });
    const posBanco = posBancoItems.reduce((sum, b) => sum + Math.abs(parseFloat(b.monto_bs || b.monto_orig) || 0), 0);

    const posDiferencia = posDeclarado - posBanco;

    // 2. Efectivo Declarado vs Depositado
    const efectivoDeclaradoItems = transaccionesDocs.filter(t => {
      const desc = (t.descripcion || '').toUpperCase();
      const cat = (t.categoria || '').toUpperCase();
      return (desc.includes('EFECTIVO') || desc.includes('CASH') || cat.includes('EFECTIVO')) && t.tipo === 'INGRESO';
    });
    const efectivoDeclarado = efectivoDeclaradoItems.reduce((sum, t) => sum + Math.abs(parseFloat(t.monto_bs) || 0), 0);

    // Banco: depósitos en efectivo
    const efectivoBancoItems = bancoDocs.filter(b => {
      const desc = (b.descripcion || '').toUpperCase();
      const monto = parseFloat(b.monto_bs || b.monto_orig) || 0;
      return (desc.includes('DEPOSITO') || desc.includes('DEP EFECT') || desc.includes('DEPOSITO EFECTIVO')) && monto > 0;
    });
    const efectivoBanco = efectivoBancoItems.reduce((sum, b) => sum + Math.abs(parseFloat(b.monto_bs || b.monto_orig) || 0), 0);

    const efectivoDiferencia = efectivoDeclarado - efectivoBanco;

    // 3. Ventas Sin Soporte (ya tenemos pendientesRows)
    const ventasSinSoporte = pendientesRows.length;
    const montoVentasSinSoporte = pendientesRows.reduce((sum, v) => sum + Math.abs(parseFloat(v.monto_bs) || 0), 0);

    // 4. Depósitos Sin Origen (banco sin match ni declaración)
    const bancosUsados = new Set([
      ...matchesRows.map(m => m.banco_id),
      ...gastosConciliadosRows.map(g => g.banco_id),
      ...respaldadosRows.map(r => r.banco_id)
    ].filter(Boolean));

    const depositosSinOrigen = bancoDocs.filter(b => {
      // Debe ser crédito (entrada de dinero)
      const monto = parseFloat(b.monto_bs || b.monto_orig) || 0;
      if (monto <= 0) return false;

      // No debe estar asociado
      if (b.asociaciones && b.asociaciones.length > 0) return false;

      // No debe ser transferencia interna
      if (b.es_transferencia_interna === true) return false;

      // No debe estar en ningún match
      if (bancosUsados.has(b.id)) return false;

      // No debe estar en transferenciaRows (detectadas)
      const enTransferencias = transferenciaRows.some(t =>
        t.salida?.banco_id === b.id || t.entrada?.banco_id === b.id
      );
      if (enTransferencias) return false;

      // Excluir si es liquidación POS (ya contabilizado en métricas POS)
      const desc = (b.descripcion || '').toUpperCase();
      const esPOS = desc.includes('ND TDD') || desc.includes('POS') || desc.includes('NDC TDC') ||
                    desc.includes('PUNTO DE VENTA') || desc.includes('LIQUIDACION MAESTRO') ||
                    desc.includes('LIQUIDACION CREDITO') || desc.includes('LIQUIDACION VISA') ||
                    desc.includes('N/C LIQUIDACION');
      if (esPOS) return false;

      return true;
    });

    const cantidadSinOrigen = depositosSinOrigen.length;
    const montoSinOrigen = depositosSinOrigen.reduce((sum, b) => sum + Math.abs(parseFloat(b.monto_bs || b.monto_orig) || 0), 0);

    // Resumen de auditoría
    const auditMetrics = {
      pos: {
        declarado: posDeclarado,
        banco: posBanco,
        diferencia: posDiferencia,
        status: Math.abs(posDiferencia) < 10 ? 'ok' : (posDiferencia > 0 ? 'exceso' : 'faltante'),
        items_declarado: posDeclaradoItems.slice(0, 20).map(t => ({
          fecha: normalizeFecha(t.fecha),
          monto: Math.abs(parseFloat(t.monto_bs) || 0),
          descripcion: t.descripcion,
          cliente: t.cliente || t.nombre_cliente,
          factura: t.numero_factura || t.factura
        })),
        items_banco: posBancoItems.slice(0, 20).map(b => ({
          fecha: normalizeFecha(b.fecha),
          monto: Math.abs(parseFloat(b.monto_bs || b.monto_orig) || 0),
          descripcion: b.descripcion,
          referencia: b.referencia,
          banco: b.banco
        }))
      },
      efectivo: {
        declarado: efectivoDeclarado,
        banco: efectivoBanco,
        diferencia: efectivoDiferencia,
        status: Math.abs(efectivoDiferencia) < 10 ? 'ok' : (efectivoDiferencia > 0 ? 'exceso' : 'faltante'),
        items_declarado: efectivoDeclaradoItems.slice(0, 20).map(t => ({
          fecha: normalizeFecha(t.fecha),
          monto: Math.abs(parseFloat(t.monto_bs) || 0),
          descripcion: t.descripcion,
          cliente: t.cliente || t.nombre_cliente,
          factura: t.numero_factura || t.factura
        })),
        items_banco: efectivoBancoItems.slice(0, 20).map(b => ({
          fecha: normalizeFecha(b.fecha),
          monto: Math.abs(parseFloat(b.monto_bs || b.monto_orig) || 0),
          descripcion: b.descripcion,
          referencia: b.referencia,
          banco: b.banco
        }))
      },
      ventas_sin_soporte: {
        cantidad: ventasSinSoporte,
        monto: montoVentasSinSoporte,
        status: ventasSinSoporte === 0 ? 'ok' : 'alerta',
        items: pendientesRows.slice(0, 20).map(v => ({
          fecha: normalizeFecha(v.fecha),
          monto: Math.abs(parseFloat(v.monto_bs) || 0),
          cliente: v.cliente,
          factura: v.numero_factura || v.factura,
          metodo: v.metodo_pago
        }))
      },
      depositos_sin_origen: {
        cantidad: cantidadSinOrigen,
        monto: montoSinOrigen,
        items: depositosSinOrigen.slice(0, 20).map(b => ({
          fecha: normalizeFecha(b.fecha),
          monto: parseFloat(b.monto_bs || b.monto_orig) || 0,
          descripcion: b.descripcion,
          referencia: b.referencia,
          banco: b.banco
        })),
        status: cantidadSinOrigen === 0 ? 'ok' : 'alerta'
      }
    };

    console.log('[Dashboard] ----------------------------------------');
    console.log('[Dashboard] AUDIT METRICS:');
    console.log(`[Dashboard] - POS: declarado=${posDeclarado.toFixed(2)}, banco=${posBanco.toFixed(2)}, dif=${posDiferencia.toFixed(2)}`);
    console.log(`[Dashboard] - Efectivo: declarado=${efectivoDeclarado.toFixed(2)}, banco=${efectivoBanco.toFixed(2)}, dif=${efectivoDiferencia.toFixed(2)}`);
    console.log(`[Dashboard] - Ventas sin soporte: ${ventasSinSoporte} (${montoVentasSinSoporte.toFixed(2)} Bs)`);
    console.log(`[Dashboard] - Depósitos sin origen: ${cantidadSinOrigen} (${montoSinOrigen.toFixed(2)} Bs)`);

    // Logging
    console.log('[Dashboard] ----------------------------------------');
    console.log('[Dashboard] COMPARACION STATS vs ARRAYS:');
    console.log(`[Dashboard] - Conciliados (ventas): stats=${safeStats.conciliados} vs array=${matchesRows.length}`);
    console.log(`[Dashboard]   - Triple match: ${matchStats.triple}`);
    console.log(`[Dashboard]   - Doble match (venta): ${matchStats.doble_venta}`);
    console.log(`[Dashboard] - Respaldados (banco+declarado): ${respaldadosRows.length}`);
    console.log(`[Dashboard] - Pendientes: stats=${safeStats.no_conciliados} vs array=${pendientesRows.length}`);
    console.log(`[Dashboard] - Revision: stats=${safeStats.requieren_revision} vs array=${revisionRows.length}`);
    console.log(`[Dashboard] - Transferencias (detectadas): ${transferenciaRows.length}`);
    console.log(`[Dashboard] - Gastos conciliados: array=${gastosConciliadosRows.length}`);
    console.log(`[Dashboard] - Declarados usados: ${declaradosUsados.size} de ${transaccionesDocs.length}`);
    console.log('[Dashboard] ========================================');

    const response = {
      stats: {
        ...safeStats,
        match_stats: matchStats  // Estadísticas de tipos de match
      },
      audit: auditMetrics,  // NUEVO: Métricas de auditoría
      matches: matchesRows,
      pendientes: pendientesRows,
      requieren_revision: revisionRows,
      transferencias_internas: transferenciaRows,
      transacciones: transaccionesRows,
      gastos_conciliados: gastosConciliadosRows,
      respaldados: respaldadosRows,  // Movimientos respaldados por declaración
      // Modo del dashboard: 'conciliado' si hay matches, 'pendiente' si solo hay pendientes
      mode: matchesRows.length > 0 ? 'conciliado' : 'pendiente',
      // Metadata adicional para debugging
      _meta: {
        fechaInicio: fechaInicio,
        fechaFin: fechaFin,
        store: store,
        limits: LIMITS,
        timestamp: new Date().toISOString(),
        declarados_usados: declaradosUsados.size
      }
    };

    // Normalizar TODAS las fechas antes de enviar
    console.log('[Dashboard] Normalizando fechas en response...');
    const normalizedResponse = normalizeAllDates(response);
    console.log('[Dashboard] Fechas normalizadas correctamente');

    return normalizedResponse;

  } catch (error) {
    console.error('[Dashboard] ERROR ejecutando queries:', error);
    console.error('[Dashboard] Stack:', error.stack);
    throw new Error(`Error consultando Firestore: ${error.message}`);
  }
}

/**
 * Elimina una asociación específica de un documento banco
 * Parámetros:
 * - bancoId: ID del documento banco
 * - asociacionIndex: índice de la asociación a eliminar (opcional, si no se especifica elimina todas)
 * - tipo: tipo de asociación a eliminar (ej: 'declaracion', 'venta') (opcional)
 */
async function removeAsociacionAction(req, res) {
  const bancoId = sanitizeInput(req.query.bancoId);
  const asociacionIndex = req.query.asociacionIndex !== undefined ? parseInt(req.query.asociacionIndex) : null;
  const tipoAsociacion = req.query.tipo ? sanitizeInput(req.query.tipo) : null;

  if (!bancoId) {
    return res.status(400).json({ error: 'Se requiere bancoId' });
  }

  console.log(`[Dashboard] Desvinculando asociación: bancoId=${bancoId}, index=${asociacionIndex}, tipo=${tipoAsociacion}`);

  try {
    await firestoreService.initialize();
    const db = firestoreService.getDb();

    // Obtener el documento
    const docRef = db.collection('banco').doc(bancoId);
    const doc = await docRef.get();

    if (!doc.exists) {
      return res.status(404).json({ error: 'Documento no encontrado' });
    }

    const data = doc.data();
    let asociaciones = data.asociaciones || [];

    if (asociaciones.length === 0) {
      return res.status(400).json({ error: 'El documento no tiene asociaciones' });
    }

    let removedCount = 0;

    if (asociacionIndex !== null && asociacionIndex >= 0 && asociacionIndex < asociaciones.length) {
      // Eliminar asociación específica por índice
      const removed = asociaciones.splice(asociacionIndex, 1);
      removedCount = 1;
      console.log(`[Dashboard] Eliminada asociación en índice ${asociacionIndex}:`, removed[0]?.tabla);
    } else if (tipoAsociacion) {
      // Eliminar todas las asociaciones de un tipo específico
      const originalLength = asociaciones.length;
      asociaciones = asociaciones.filter(a => {
        const tipo = a.tabla || a.tipo_asociacion || '';
        return !tipo.toLowerCase().includes(tipoAsociacion.toLowerCase());
      });
      removedCount = originalLength - asociaciones.length;
      console.log(`[Dashboard] Eliminadas ${removedCount} asociaciones de tipo '${tipoAsociacion}'`);
    } else {
      // Sin especificar, eliminar todas
      removedCount = asociaciones.length;
      asociaciones = [];
      console.log(`[Dashboard] Eliminadas todas las asociaciones (${removedCount})`);
    }

    // Actualizar el documento
    const updateData = {
      asociaciones: asociaciones,
      updated_at: new Date().toISOString()
    };

    // Si no quedan asociaciones, marcar como no reconciliado
    if (asociaciones.length === 0) {
      updateData.reconciliado = false;
      updateData.requiere_revision_manual = false;
    }

    await docRef.update(updateData);

    return res.status(200).json({
      success: true,
      message: `${removedCount} asociación(es) eliminada(s)`,
      bancoId: bancoId,
      asociacionesRestantes: asociaciones.length
    });

  } catch (error) {
    console.error('[Dashboard] Error desvinculando asociación:', error);
    return res.status(500).json({ error: `Error desvinculando: ${error.message}` });
  }
}

/**
 * Ejecuta el proceso de conciliación y guarda los resultados
 */
async function runReconciliationAction(req, res) {
  const fechaInicio = sanitizeDate(req.query.fechaInicio || req.query.fecha);
  const fechaFin = sanitizeDate(req.query.fechaFin || fechaInicio);
  const store = req.query.store ? sanitizeInput(req.query.store).toLowerCase() : null;

  if (!fechaInicio) {
    return res.status(400).json({ error: 'Se requiere fechaInicio o fecha' });
  }

  console.log(`[Dashboard] Iniciando conciliación: ${fechaInicio} - ${fechaFin}, tienda: ${store || 'todas'}`);

  try {
    // Inicializar Firestore si no está inicializado
    await firestoreService.initialize();
    const db = firestoreService.getDb();

    // 1. Cargar ventas
    let ventasQuery = db.collection('venta')
      .where('fecha', '>=', fechaInicio)
      .where('fecha', '<=', fechaFin);
    if (store) {
      ventasQuery = ventasQuery.where('org', '==', store);
    }
    const ventasSnap = await ventasQuery.get();
    const ventas = [];
    ventasSnap.forEach(doc => ventas.push({ id: doc.id, ...doc.data() }));

    // 2. Cargar banco (solo transferencias entrantes TRF CR para matching con ventas)
    let bancoQuery = db.collection('banco')
      .where('fecha', '>=', fechaInicio)
      .where('fecha', '<=', fechaFin);
    const bancoSnap = await bancoQuery.get();
    const bancoAll = [];
    bancoSnap.forEach(doc => bancoAll.push({ id: doc.id, ...doc.data() }));

    // Filtrar solo ingresos bancarios para matching con ventas
    // MEJORADO: Usar tipo_mov en lugar de patrones de descripción
    const bancoEntrantes = bancoAll.filter(m => {
      // Si tiene tipo_mov definido, usar ese (más confiable)
      if (m.tipo_mov) {
        return m.tipo_mov === 'INGRESO';
      }
      // Fallback: usar patrones de descripción o signo del monto
      const desc = (m.descripcion || '').toUpperCase();
      const monto = parseFloat(m.monto_bs || m.monto_orig) || 0;
      return desc.startsWith('TRF CR') ||
             desc.includes('PAGO MOVIL') ||
             desc.includes('BANESCO PM') ||
             desc.includes('TDB') ||           // Transferencias de débito
             desc.includes('TRANS.CTAS') ||    // Transferencias a terceros
             desc.includes('N/C') ||           // Notas de crédito
             monto > 0;                        // Último fallback: monto positivo
    });

    console.log(`[Dashboard] Datos cargados: ${ventas.length} ventas, ${bancoEntrantes.length} movimientos entrantes`);

    // 3. Matching simple por monto (tolerancia ±2 Bs)
    const matches = [];
    const ventasUsadas = new Set();
    const bancoUsados = new Set();

    for (const banco of bancoEntrantes) {
      if (bancoUsados.has(banco.id)) continue;

      const montoBanco = parseFloat(banco.monto_bs || banco.monto_orig) || 0;
      if (montoBanco <= 0) continue;

      for (const venta of ventas) {
        if (ventasUsadas.has(venta.id)) continue;

        const montoVenta = parseFloat(venta.monto_bs) || 0;
        const diferencia = Math.abs(montoBanco - montoVenta);

        if (diferencia <= 2) {
          matches.push({
            banco,
            venta,
            diferencia,
            confianza: diferencia <= 0.5 ? 'alta' : (diferencia <= 1 ? 'media' : 'baja')
          });
          ventasUsadas.add(venta.id);
          bancoUsados.add(banco.id);
          break;
        }
      }
    }

    console.log(`[Dashboard] Matches encontrados: ${matches.length}`);

    // 4. Guardar matches en Firestore
    let saved = 0;
    for (const match of matches) {
      try {
        const asociacion = {
          tabla: 'venta',
          documento_id: match.venta.id,
          tipo_asociacion: 'cobro_cliente',
          nivel_confianza: match.confianza,
          color_confianza: match.confianza === 'alta' ? 'green' : (match.confianza === 'media' ? 'yellow' : 'orange'),
          metodo_matching: 'dashboard_auto',
          motivo: `Match automático - diferencia ${match.diferencia.toFixed(2)} Bs`,
          detalles: {
            factura: match.venta.factura || match.venta.num_factura,
            cliente: match.venta.cliente,
            monto_bs: match.venta.monto_bs,
            descripcion: match.venta.descripcion
          },
          created_at: new Date().toISOString()
        };

        // Marcar requiere_revision_manual si confianza es baja (diferencia > 1 Bs)
        const updateData = {
          asociaciones: FieldValue.arrayUnion(asociacion),
          reconciliado: true,
          reconciliado_at: new Date().toISOString()
        };

        if (match.confianza === 'baja') {
          updateData.requiere_revision_manual = true;
          updateData.motivo_revision = `Match automático con diferencia de ${match.diferencia.toFixed(2)} Bs - requiere verificación`;
        }

        await db.collection('banco').doc(match.banco.id).update(updateData);
        saved++;
      } catch (err) {
        console.error(`[Dashboard] Error guardando match: ${err.message}`);
      }
    }

    // 5. Marcar transferencias internas (contienen RIF empresa)
    const rifEmpresa = 'J405523050';
    let internas = 0;
    for (const banco of bancoAll) {
      const desc = (banco.descripcion || '').toUpperCase();
      if (desc.includes(rifEmpresa) && !banco.es_transferencia_interna) {
        try {
          await db.collection('banco').doc(banco.id).update({
            es_transferencia_interna: true,
            updated_at: new Date().toISOString()
          });
          internas++;
        } catch (err) {
          console.error(`[Dashboard] Error marcando interna: ${err.message}`);
        }
      }
    }

    // 6. NUEVO: Reconciliar EGRESOS (gastos) con débitos bancarios
    // Cargar transacciones y filtrar EGRESOS en memoria (evita requerir índice compuesto)
    let transQuery = db.collection('transacciones')
      .where('fecha', '>=', fechaInicio)
      .where('fecha', '<=', fechaFin);
    if (store) {
      transQuery = transQuery.where('org', '==', store);
    }
    const transSnap = await transQuery.get();
    const egresos = [];
    transSnap.forEach(doc => {
      const data = doc.data();
      if (data.tipo === 'EGRESO') {
        egresos.push({ id: doc.id, ...data });
      }
    });

    // Filtrar débitos bancarios (egresos)
    // MEJORADO: Usar tipo_mov en lugar de patrones de descripción o montos negativos
    const bancoDebitos = bancoAll.filter(m => {
      // Excluir si ya está usado para ventas o es transferencia interna
      if (bancoUsados.has(m.id)) return false;
      if (m.es_transferencia_interna) return false;

      // Si tiene tipo_mov definido, usar ese (más confiable)
      if (m.tipo_mov) {
        return m.tipo_mov === 'EGRESO';
      }

      // Fallback: usar patrones de descripción para registros sin tipo_mov
      const desc = (m.descripcion || '').toUpperCase();
      return desc.startsWith('TRF DB') ||
             desc.startsWith('TRF.MB') ||
             desc.startsWith('TRF.OB') ||
             desc.includes('N/D') ||
             desc.includes('NOTA DE DEBITO') ||
             desc.includes('COMISION');
    });

    console.log(`[Dashboard] EGRESOS cargados: ${egresos.length}, Débitos bancarios: ${bancoDebitos.length}`);

    // Matching de gastos por monto (tolerancia ±5 Bs para gastos)
    const matchesGastos = [];
    const egresosUsados = new Set();
    const debitosUsados = new Set();

    for (const debito of bancoDebitos) {
      if (debitosUsados.has(debito.id)) continue;

      // El monto del débito puede ser negativo, usar valor absoluto
      const montoDebito = Math.abs(parseFloat(debito.monto_bs || debito.monto_orig)) || 0;
      if (montoDebito <= 0) continue;

      for (const egreso of egresos) {
        if (egresosUsados.has(egreso.id)) continue;

        const montoEgreso = parseFloat(egreso.monto_bs) || 0;
        const diferencia = Math.abs(montoDebito - montoEgreso);

        // Tolerancia de ±5 Bs para gastos
        if (diferencia <= 5) {
          matchesGastos.push({
            banco: debito,
            egreso,
            diferencia,
            confianza: diferencia <= 1 ? 'alta' : (diferencia <= 3 ? 'media' : 'baja')
          });
          egresosUsados.add(egreso.id);
          debitosUsados.add(debito.id);
          break;
        }
      }
    }

    console.log(`[Dashboard] Matches de gastos encontrados: ${matchesGastos.length}`);

    // Guardar matches de gastos en Firestore
    let savedGastos = 0;
    for (const match of matchesGastos) {
      try {
        const asociacion = {
          tabla: 'transacciones',
          documento_id: match.egreso.id,
          tipo_asociacion: 'pago_gasto',
          nivel_confianza: match.confianza,
          color_confianza: match.confianza === 'alta' ? 'green' : (match.confianza === 'media' ? 'yellow' : 'orange'),
          metodo_matching: 'dashboard_auto_gasto',
          motivo: `Match gasto automático - diferencia ${match.diferencia.toFixed(2)} Bs`,
          detalles: {
            descripcion: match.egreso.descripcion,
            categoria: match.egreso.categoria,
            monto_bs: match.egreso.monto_bs
          },
          created_at: new Date().toISOString()
        };

        // Marcar requiere_revision_manual si confianza es baja (diferencia > 3 Bs)
        const updateDataGasto = {
          asociaciones: FieldValue.arrayUnion(asociacion),
          reconciliado: true,
          reconciliado_at: new Date().toISOString()
        };

        if (match.confianza === 'baja') {
          updateDataGasto.requiere_revision_manual = true;
          updateDataGasto.motivo_revision = `Match gasto automático con diferencia de ${match.diferencia.toFixed(2)} Bs - requiere verificación`;
        }

        await db.collection('banco').doc(match.banco.id).update(updateDataGasto);
        savedGastos++;
      } catch (err) {
        console.error(`[Dashboard] Error guardando match gasto: ${err.message}`);
      }
    }

    const result = {
      success: true,
      fechaInicio,
      fechaFin,
      store,
      stats: {
        ventasProcesadas: ventas.length,
        movimientosProcesados: bancoEntrantes.length,
        matchesEncontrados: matches.length,
        matchesGuardados: saved,
        transferenciasInternas: internas,
        // NUEVO: Stats de gastos
        egresosProcesados: egresos.length,
        debitosBancarios: bancoDebitos.length,
        gastosMatchesEncontrados: matchesGastos.length,
        gastosMatchesGuardados: savedGastos
      }
    };

    console.log(`[Dashboard] Conciliación completada:`, result.stats);
    return res.status(200).json(result);

  } catch (error) {
    console.error(`[Dashboard] Error en conciliación:`, error);
    return res.status(500).json({ error: error.message });
  }
}

module.exports = {
  dashboardReconciliacion: dashboardConciliacion,
  handler: dashboardConciliacion
};
