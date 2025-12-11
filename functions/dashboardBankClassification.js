/**
 * Dashboard de Clasificación de Movimientos Bancarios
 *
 * Endpoints:
 * - GET ?action=getData - Obtener movimientos con clasificaciones
 * - GET ?action=getFilters - Obtener bancos y titulares disponibles
 * - GET ?action=getDiagnostic&id=xxx - Diagnóstico de un movimiento
 * - GET ?action=getStats - Estadísticas de clasificación
 * - POST /classify - Clasificar movimientos pendientes (batch)
 * - POST /reclassify - Reclasificar un movimiento manualmente
 * - POST /learn - Guardar patrón aprendido
 */

const { Firestore } = require('@google-cloud/firestore');
const classifier = require('./services/bankMovementClassifier');
const beneficiariosService = require('./services/beneficiariosService');
const enrichmentService = require('./services/enrichmentService');
const logger = require('./utils/logger');

const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

/**
 * Limpia valores undefined de un objeto (Firestore no acepta undefined)
 */
function cleanUndefined(obj) {
  if (obj === null || obj === undefined) return null;
  if (typeof obj !== 'object') return obj;

  const cleaned = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        cleaned[key] = cleanUndefined(value);
      } else {
        cleaned[key] = value;
      }
    }
  }
  return cleaned;
}

/**
 * Infiere el banco desde la descripción del movimiento
 * Para registros que no tienen el campo banco guardado
 */
function inferirBancoDeDescripcion(descripcion) {
  if (!descripcion) return null;
  const desc = descripcion.toUpperCase();

  // Patrones que indican bancos específicos
  if (desc.includes('BANESCO')) return 'Banesco';
  if (desc.includes('BANCRECER')) return 'Bancrecer';
  if (desc.includes('MERCANTIL')) return 'Mercantil';
  if (desc.includes('PROVINCIAL')) return 'Provincial';
  if (desc.includes('VENEZUELA')) return 'Venezuela';
  if (desc.includes('BOD ') || desc.includes('BOD.')) return 'BOD';
  if (desc.includes('BNC ') || desc.includes('BNC.')) return 'BNC';
  if (desc.includes('BICENTENARIO')) return 'Bicentenario';
  if (desc.includes('BANPLUS')) return 'Banplus';
  if (desc.includes('BANCAMIGA')) return 'Bancamiga';
  if (desc.includes('EXTERIOR')) return 'Exterior';
  if (desc.includes('CARONI') || desc.includes('CARONÍ')) return 'Caroní';
  if (desc.includes('SOFITASA')) return 'Sofitasa';

  return null;
}

/**
 * Infiere el tipo de movimiento (CREDITO/DEBITO) basándose en la descripción
 * Para datos históricos que no tienen el campo tipo guardado
 */
function inferirTipoMovimiento(descripcion) {
  if (!descripcion) return 'CREDITO'; // Default a crédito si no hay descripción

  const desc = descripcion.toUpperCase();

  // Patrones que indican DEBITO (egresos)
  const patronesDebito = [
    /^COMISION\s/,
    /^COM\.\s/,          // COM. PAGO MOVIL CCE
    /^IVA\s+COMISION/,
    /SERV\s*MTTO/,
    /^CARGO\s/,
    /^IGTF\s/,
    /^ITF\s/,
    /^DEBITO\s/,
    /^DB\s/,
    /^N\/D\s/,           // Nota de débito
    /TRF\s*DB/,          // Transferencia débito
    /PAGO\s+A\s/,        // Pago a terceros
    /RETIRO\s/,
    /CHEQUE\s/,
    /^IMP\.\s/,          // Impuestos
    /GASTOS?\s/          // Gastos
  ];

  for (const patron of patronesDebito) {
    if (patron.test(desc)) {
      return 'DEBITO';
    }
  }

  // Patrones que indican CREDITO (ingresos)
  const patronesCredito = [
    /^TDC\s/,       // Tarjeta de crédito
    /^TDB\s/,       // Tarjeta de débito
    /^TMD\s/,       // Terminal
    /TRF\s*CR/,     // Transferencia crédito
    /PAGO\s*MOVIL/,
    /DEPOSITO/,
    /ABONO/,
    /^N\/C\s/,      // Nota de crédito
    /RECIBIDO/
  ];

  for (const patron of patronesCredito) {
    if (patron.test(desc)) {
      return 'CREDITO';
    }
  }

  // Default: asumir CREDITO para depósitos bancarios
  return 'CREDITO';
}

/**
 * Handler principal
 */
async function handler(req, res) {
  // CORS
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(204).send('');
  }

  const path = req.path || req.url || '/';
  const action = req.query.action;

  try {
    logger.info(`dashboardBankClassification: ${req.method} ${path}`, { action });

    // GET endpoints
    if (req.method === 'GET') {
      switch (action) {
        case 'getData':
          return await getData(req, res);
        case 'getFilters':
          return await getFilters(req, res);
        case 'getDiagnostic':
          return await getDiagnostic(req, res);
        case 'getStats':
          return await getStats(req, res);
        case 'getKB':
          return await getKnowledgeBase(req, res);
        case 'getBeneficiarios':
          return await getBeneficiarios(req, res);
        case 'getBeneficiariosStats':
          return await getBeneficiariosStats(req, res);
        default:
          // Default: getData
          return await getData(req, res);
      }
    }

    // POST endpoints
    if (req.method === 'POST') {
      if (path.includes('/classify')) {
        return await classifyBatch(req, res);
      }
      if (path.includes('/reclassify')) {
        return await reclassify(req, res);
      }
      if (path.includes('/learn')) {
        return await learnPattern(req, res);
      }
      if (path.includes('/fix-subtypes')) {
        return await fixSubtypes(req, res);
      }
      if (path.includes('/clear-kb')) {
        return await clearKnowledgeBase(req, res);
      }
      if (path.includes('/clear-classifications')) {
        return await clearClassifications(req, res);
      }
      if (path.includes('/import-beneficiarios')) {
        return await importBeneficiarios(req, res);
      }
      if (path.includes('/enrich-beneficiario')) {
        return await enrichBeneficiario(req, res);
      }
      if (path.includes('/clear-beneficiarios')) {
        return await clearBeneficiarios(req, res);
      }
      if (path.includes('/save-beneficiario')) {
        return await saveBeneficiario(req, res);
      }
    }

    return res.status(404).json({
      success: false,
      error: 'Endpoint no encontrado',
      available: [
        'GET ?action=getData',
        'GET ?action=getFilters',
        'GET ?action=getDiagnostic&id=xxx',
        'GET ?action=getStats',
        'GET ?action=getKB',
        'GET ?action=getBeneficiarios',
        'GET ?action=getBeneficiariosStats',
        'POST /classify',
        'POST /reclassify',
        'POST /learn',
        'POST /fix-subtypes',
        'POST /clear-kb',
        'POST /clear-classifications',
        'POST /import-beneficiarios',
        'POST /enrich-beneficiario',
        'POST /save-beneficiario',
        'POST /clear-beneficiarios'
      ]
    });

  } catch (error) {
    logger.error('Error en dashboardBankClassification', error);
    return res.status(500).json({
      success: false,
      error: error.message || 'Error interno'
    });
  }
}

/**
 * Obtener movimientos con clasificaciones
 */
async function getData(req, res) {
  const {
    fechaInicio,
    fechaFin,
    fecha,
    banco,
    titular,
    tipo,
    soloSinClasificar,
    soloRequiereRevision,
    limit = 500,
    offset = 0
  } = req.query;

  try {
    let query = firestore.collection('banco');

    // Filtro por fecha
    if (fechaInicio && fechaFin) {
      query = query.where('fecha', '>=', fechaInicio)
                   .where('fecha', '<=', fechaFin);
    } else if (fecha) {
      query = query.where('fecha', '==', fecha);
    }

    // Filtro por banco
    if (banco && banco !== 'todos') {
      query = query.where('banco', '==', banco);
    }

    // Obtener datos
    const snapshot = await query.limit(parseInt(limit)).get();

    let movimientos = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      const montoRaw = parseFloat(data.monto_bs) || parseFloat(data.monto_orig) || parseFloat(data.monto) || 0;

      // Determinar el monto con signo y tipo de movimiento
      let montoConSigno;
      let tipoMov;

      // Si el monto ya tiene signo negativo (nuevos datos con prompt corregido), usarlo directamente
      if (montoRaw < 0) {
        montoConSigno = montoRaw;
        tipoMov = 'DEBITO';
      } else {
        // Para datos antiguos: verificar campo tipo o inferir de descripción
        tipoMov = (data.tipo || '').toUpperCase();
        if (!tipoMov) {
          tipoMov = inferirTipoMovimiento(data.descripcion || '');
        }
        // Convertir a negativo si es DEBITO
        montoConSigno = tipoMov === 'DEBITO' ? -montoRaw : montoRaw;
      }

      // Intentar obtener banco: del campo, o inferir de la descripción
      const bancoGuardado = data.banco || data.cuenta_banco;
      const bancoInferido = bancoGuardado || inferirBancoDeDescripcion(data.descripcion);

      movimientos.push({
        id: doc.id,
        fecha: data.fecha,
        descripcion: data.descripcion,
        monto_bs: montoConSigno,
        monto_abs: Math.abs(montoRaw),
        tipo_mov: tipoMov, // CREDITO o DEBITO
        banco: bancoInferido, // Usa inferencia si no hay banco guardado
        banco_inferido: !bancoGuardado && bancoInferido ? true : false, // Marca si fue inferido
        org: data.org || null, // Añadido para determinar titular
        tipo_doc: data.tipo,
        referencia: data.referencia,
        archivo: data.archivo || data.source_file,
        clasificacion: data.clasificacion || null,
        es_pos: data.es_pos || false,
        requiere_revision: data.requiere_revision || false
      });
    });

    // Filtros post-query (Firestore no soporta OR queries)
    if (soloSinClasificar === 'true') {
      movimientos = movimientos.filter(m => !m.clasificacion || !m.clasificacion.tipo);
    }

    if (soloRequiereRevision === 'true') {
      movimientos = movimientos.filter(m => m.requiere_revision);
    }

    if (tipo && tipo !== 'todos') {
      movimientos = movimientos.filter(m =>
        m.clasificacion && m.clasificacion.tipo === tipo
      );
    }

    if (titular && titular !== 'todos') {
      movimientos = movimientos.filter(m => {
        const infoArchivo = classifier.extraerInfoArchivo(m.archivo);
        return infoArchivo.titular === titular;
      });
    }

    // Agregar info de archivo a cada movimiento y crear banco_display combinado
    movimientos = movimientos.map(m => {
      const infoArchivo = classifier.extraerInfoArchivo(m.archivo);
      const bancoFinal = infoArchivo.banco || m.banco;
      let titular = infoArchivo.titular;

      // Si no hay titular del archivo, intentar obtenerlo del org
      if (!titular && m.org) {
        titular = m.org === 'empresa' ? 'F.Plastic' :
                  m.org === 'pinco norte' ? 'P.Norte' :
                  m.org;
      }

      // Crear banco_display combinado: "BANCO (Titular)"
      const banco_display = titular ? `${bancoFinal} (${titular})` : bancoFinal;

      return {
        ...m,
        banco_detectado: bancoFinal,
        titular_detectado: titular,
        banco_display: banco_display // Nuevo campo para mostrar en la tabla
      };
    });

    // Estadísticas
    const stats = calcularEstadisticas(movimientos);

    return res.json({
      success: true,
      data: movimientos,
      total: movimientos.length,
      stats
    });

  } catch (error) {
    logger.error('Error obteniendo datos', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Calcular estadísticas de movimientos
 */
function calcularEstadisticas(movimientos) {
  const stats = {
    total: movimientos.length,
    clasificados: 0,
    sinClasificar: 0,
    requiereRevision: 0,
    porTipo: {
      POS: 0,
      TRANSFERENCIA: 0,
      COMISION: 0,
      GASTO: 0,
      MOV_INTERNO: 0,
      DESCONOCIDO: 0
    },
    porMetodo: {
      REGEX: 0,
      KB: 0,
      IA: 0,
      MANUAL: 0
    },
    totalMonto: 0,
    totalPOS: 0
  };

  for (const m of movimientos) {
    const monto = parseFloat(m.monto_bs) || 0;
    stats.totalMonto += monto;

    if (m.clasificacion && m.clasificacion.tipo) {
      stats.clasificados++;
      const tipo = m.clasificacion.tipo;
      stats.porTipo[tipo] = (stats.porTipo[tipo] || 0) + 1;

      if (tipo === 'POS') {
        stats.totalPOS += monto;
      }

      if (m.clasificacion.metodo) {
        stats.porMetodo[m.clasificacion.metodo] = (stats.porMetodo[m.clasificacion.metodo] || 0) + 1;
      }
    } else {
      stats.sinClasificar++;
    }

    if (m.requiere_revision) {
      stats.requiereRevision++;
    }
  }

  return stats;
}

/**
 * Obtener filtros disponibles (bancos con titular en formato "BANCO (Titular)")
 */
async function getFilters(req, res) {
  try {
    const snapshot = await firestore.collection('banco').select('banco', 'cuenta_banco', 'archivo', 'org', 'alcance', 'descripcion').get();

    const bancosConTitular = new Map(); // key: "BANCO (Titular)", value: { banco, titular }
    const titulares = new Set();

    snapshot.forEach(doc => {
      const data = doc.data();
      let banco = data.banco || data.cuenta_banco;
      let titular = null;

      // Extraer info del archivo si existe
      if (data.archivo) {
        const info = classifier.extraerInfoArchivo(data.archivo);
        if (info.banco && !banco) banco = info.banco;
        if (info.titular) titular = info.titular;
      }

      // Si aún no hay banco, intentar inferir de la descripción
      if (!banco && data.descripcion) {
        banco = inferirBancoDeDescripcion(data.descripcion);
      }

      // Si no hay titular del archivo, usar org
      if (!titular && data.org) {
        titular = data.org === 'empresa' ? 'F.Plastic' :
                  data.org === 'pinco norte' ? 'P.Norte' :
                  data.org;
      }

      if (banco) {
        // Crear key combinada
        const key = titular ? `${banco} (${titular})` : banco;
        if (!bancosConTitular.has(key)) {
          bancosConTitular.set(key, { banco, titular });
        }
        if (titular) titulares.add(titular);
      }
    });

    // Ordenar los bancos: primero por banco, luego por titular
    const bancosOrdenados = Array.from(bancosConTitular.keys()).sort((a, b) => {
      const bancoA = bancosConTitular.get(a).banco || '';
      const bancoB = bancosConTitular.get(b).banco || '';
      if (bancoA !== bancoB) return bancoA.localeCompare(bancoB);
      return a.localeCompare(b);
    });

    return res.json({
      success: true,
      bancos: bancosOrdenados,
      bancosMap: Object.fromEntries(bancosConTitular), // Para filtrado más preciso
      titulares: Array.from(titulares).sort(),
      tipos: ['POS', 'TRANSFERENCIA', 'COMISION', 'GASTO', 'MOV_INTERNO', 'DESCONOCIDO']
    });

  } catch (error) {
    logger.error('Error obteniendo filtros', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Diagnóstico detallado de un movimiento
 */
async function getDiagnostic(req, res) {
  const { id } = req.query;

  if (!id) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere id del movimiento'
    });
  }

  try {
    const doc = await firestore.collection('banco').doc(id).get();

    if (!doc.exists) {
      return res.status(404).json({
        success: false,
        error: 'Movimiento no encontrado'
      });
    }

    const movimiento = { id: doc.id, ...doc.data() };
    const diagnostico = await classifier.diagnosticar(movimiento);

    return res.json({
      success: true,
      movimiento,
      diagnostico
    });

  } catch (error) {
    logger.error('Error obteniendo diagnóstico', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Estadísticas globales de clasificación
 */
async function getStats(req, res) {
  try {
    const stats = await classifier.getEstadisticas();

    // KB stats
    const kbSnapshot = await firestore.collection('bank_classification_kb').get();
    const kbStats = {
      totalPatrones: kbSnapshot.size,
      patronesActivos: 0,
      patronesMasUsados: []
    };

    const patrones = [];
    kbSnapshot.forEach(doc => {
      const data = doc.data();
      if (data.activo) kbStats.patronesActivos++;
      patrones.push({ id: doc.id, ...data });
    });

    // Top 10 patrones más usados
    kbStats.patronesMasUsados = patrones
      .sort((a, b) => (b.veces_usado || 0) - (a.veces_usado || 0))
      .slice(0, 10)
      .map(p => ({
        patron: p.patron,
        tipo: p.tipo,
        veces_usado: p.veces_usado || 0
      }));

    return res.json({
      success: true,
      clasificacion: stats,
      knowledgeBase: kbStats
    });

  } catch (error) {
    logger.error('Error obteniendo estadísticas', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Obtener Knowledge Base
 */
async function getKnowledgeBase(req, res) {
  try {
    const snapshot = await firestore.collection('bank_classification_kb')
      .orderBy('veces_usado', 'desc')
      .limit(100)
      .get();

    const patrones = [];
    snapshot.forEach(doc => {
      patrones.push({ id: doc.id, ...doc.data() });
    });

    return res.json({
      success: true,
      patrones,
      total: patrones.length
    });

  } catch (error) {
    logger.error('Error obteniendo KB', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Clasificar movimientos en batch
 * Procesa movimientos pendientes con límite seguro para evitar timeouts
 *
 * @param {Array} ids - IDs específicos a clasificar (opcional)
 * @param {boolean} soloSinClasificar - Solo sin clasificar (default: true)
 * @param {number} limit - Máximo a procesar por llamada (default: 500, max: 1000)
 */
async function classifyBatch(req, res) {
  const { ids, soloSinClasificar = true, limit = 500 } = req.body;

  // Límite máximo de seguridad para evitar timeouts
  const MAX_LIMIT = 1000;
  const safeLimit = Math.min(parseInt(limit) || 500, MAX_LIMIT);

  try {
    let movimientosAClasificar = [];
    let totalPendientes = 0;

    if (ids && ids.length > 0) {
      // Clasificar IDs específicos
      for (const id of ids.slice(0, safeLimit)) {
        const doc = await firestore.collection('banco').doc(id).get();
        if (doc.exists) {
          movimientosAClasificar.push({ id: doc.id, ...doc.data() });
        }
      }
    } else {
      // Obtener pendientes con límite seguro
      const snapshot = await firestore.collection('banco').get();

      snapshot.forEach(doc => {
        const data = doc.data();
        if (soloSinClasificar) {
          if (!data.clasificacion || !data.clasificacion.tipo) {
            totalPendientes++;
            if (movimientosAClasificar.length < safeLimit) {
              movimientosAClasificar.push({ id: doc.id, ...data });
            }
          }
        } else {
          totalPendientes++;
          if (movimientosAClasificar.length < safeLimit) {
            movimientosAClasificar.push({ id: doc.id, ...data });
          }
        }
      });

      logger.info(`Encontrados ${totalPendientes} pendientes, procesando ${movimientosAClasificar.length}`);
    }

    // Clasificar cada movimiento
    const resultados = [];
    let batch = firestore.batch();
    let batchCount = 0;
    let totalCommitted = 0;

    for (const mov of movimientosAClasificar) {
      const clasificacion = await classifier.clasificar(mov);

      // Limpiar valores undefined para Firestore
      const clasificacionLimpia = cleanUndefined(clasificacion);

      // Preparar update
      const ref = firestore.collection('banco').doc(mov.id);
      batch.update(ref, {
        clasificacion: clasificacionLimpia,
        es_pos: clasificacionLimpia.es_pos || false,
        requiere_revision: (clasificacionLimpia.confianza || 0) < 0.85
      });
      batchCount++;

      resultados.push({
        id: mov.id,
        descripcion: mov.descripcion,
        clasificacion
      });

      // Firestore batch limit es 500, commit cada 400 y crear nuevo batch
      if (batchCount >= 400) {
        await batch.commit();
        totalCommitted += batchCount;
        logger.info(`Batch commit: ${totalCommitted}/${movimientosAClasificar.length} clasificados`);
        batch = firestore.batch(); // Crear nuevo batch
        batchCount = 0;
      }
    }

    // Commit final del último batch
    if (batchCount > 0) {
      await batch.commit();
      totalCommitted += batchCount;
    }

    logger.info(`Clasificación completada: ${totalCommitted} movimientos`);

    // Calcular pendientes restantes
    const pendientesRestantes = totalPendientes - resultados.length;

    return res.json({
      success: true,
      clasificados: resultados.length,
      totalPendientes: totalPendientes,
      pendientesRestantes: pendientesRestantes,
      hayMasPendientes: pendientesRestantes > 0,
      mensaje: pendientesRestantes > 0
        ? `Clasificados ${resultados.length}. Quedan ${pendientesRestantes} pendientes. Ejecuta de nuevo para continuar.`
        : `Todos los ${resultados.length} movimientos han sido clasificados.`
    });

  } catch (error) {
    logger.error('Error clasificando batch', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Corrige los subtipos de clasificaciones existentes basándose en el signo del monto
 * Esto actualiza PAGO_MOVIL a PAGO_MOVIL_RECIBIDO o PAGO_MOVIL_ENVIADO según el monto
 */
async function fixSubtypes(req, res) {
  try {
    logger.info('Iniciando corrección de subtipos basada en monto...');

    // Obtener todos los movimientos con clasificación
    const snapshot = await firestore.collection('banco').get();

    const movimientosParaActualizar = [];

    snapshot.forEach(doc => {
      const data = doc.data();
      const clasificacion = data.clasificacion;

      if (!clasificacion) return;

      const desc = (data.descripcion || '').toUpperCase();
      const monto = parseFloat(data.monto_bs) || parseFloat(data.monto_orig) || parseFloat(data.monto) || 0;
      const esIngreso = monto > 0;
      const subtipo = clasificacion.subtipo;
      const tipo = clasificacion.tipo;

      let nuevoTipo = tipo;
      let nuevoSubtipo = subtipo;
      let necesitaActualizacion = false;

      // Pago móvil - ajustar según el signo del monto
      if (desc.includes('PAGO') && desc.includes('MOVIL')) {
        if (esIngreso) {
          if (tipo !== 'TRANSFERENCIA' || subtipo !== 'PAGO_MOVIL_RECIBIDO') {
            nuevoTipo = 'TRANSFERENCIA';
            nuevoSubtipo = 'PAGO_MOVIL_RECIBIDO';
            necesitaActualizacion = true;
          }
        } else {
          if (tipo !== 'GASTO' || subtipo !== 'PAGO_MOVIL_ENVIADO') {
            nuevoTipo = 'GASTO';
            nuevoSubtipo = 'PAGO_MOVIL_ENVIADO';
            necesitaActualizacion = true;
          }
        }
      }

      // Transferencias - ajustar subtipo
      if (desc.startsWith('TRF') || desc.startsWith('TRANS')) {
        if (esIngreso && subtipo === 'ENVIADA') {
          nuevoSubtipo = 'RECIBIDA';
          necesitaActualizacion = true;
        } else if (!esIngreso && subtipo === 'RECIBIDA') {
          nuevoSubtipo = 'ENVIADA';
          necesitaActualizacion = true;
        }
      }

      if (necesitaActualizacion) {
        movimientosParaActualizar.push({
          id: doc.id,
          descripcion: data.descripcion,
          monto,
          tipoAnterior: tipo,
          subtipoAnterior: subtipo,
          tipoNuevo: nuevoTipo,
          subtipoNuevo: nuevoSubtipo
        });
      }
    });

    logger.info(`Encontrados ${movimientosParaActualizar.length} movimientos para actualizar`);

    if (movimientosParaActualizar.length === 0) {
      return res.json({
        success: true,
        message: 'No hay movimientos que necesiten actualización',
        actualizados: 0
      });
    }

    // Actualizar en batches
    let batch = firestore.batch();
    let batchCount = 0;
    let totalActualizados = 0;

    for (const mov of movimientosParaActualizar) {
      const ref = firestore.collection('banco').doc(mov.id);
      batch.update(ref, {
        'clasificacion.tipo': mov.tipoNuevo,
        'clasificacion.subtipo': mov.subtipoNuevo,
        'clasificacion.fecha_actualizacion': new Date().toISOString(),
        'clasificacion.razon_actualizacion': 'Corregido por signo de monto'
      });
      batchCount++;
      totalActualizados++;

      if (batchCount >= 400) {
        await batch.commit();
        batch = firestore.batch(); // Crear nuevo batch
        batchCount = 0;
      }
    }

    if (batchCount > 0) {
      await batch.commit();
    }

    logger.info(`Actualizados ${totalActualizados} movimientos`);

    return res.json({
      success: true,
      actualizados: totalActualizados,
      detalles: movimientosParaActualizar.slice(0, 20) // Mostrar primeros 20 ejemplos
    });

  } catch (error) {
    logger.error('Error corrigiendo subtipos', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Elimina todos los patrones de la Knowledge Base
 * Útil para reiniciar el aprendizaje
 */
async function clearKnowledgeBase(req, res) {
  try {
    logger.info('Eliminando Knowledge Base...');

    const snapshot = await firestore.collection('bank_classification_kb').get();

    if (snapshot.empty) {
      return res.json({
        success: true,
        message: 'La Knowledge Base ya estaba vacía',
        eliminados: 0
      });
    }

    const batch = firestore.batch();
    let count = 0;

    snapshot.forEach(doc => {
      batch.delete(doc.ref);
      count++;
    });

    await batch.commit();

    logger.info(`Eliminados ${count} patrones de la KB`);

    return res.json({
      success: true,
      message: 'Knowledge Base eliminada',
      eliminados: count
    });

  } catch (error) {
    logger.error('Error eliminando KB', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Elimina las clasificaciones de todos los movimientos
 * para poder reclasificar desde cero
 */
async function clearClassifications(req, res) {
  try {
    logger.info('Eliminando clasificaciones de movimientos...');

    const snapshot = await firestore.collection('banco').get();

    if (snapshot.empty) {
      return res.json({
        success: true,
        message: 'No hay movimientos',
        actualizados: 0
      });
    }

    let batch = firestore.batch();
    let count = 0;
    let batchCount = 0;

    for (const doc of snapshot.docs) {
      const data = doc.data();
      if (data.clasificacion) {
        batch.update(doc.ref, {
          clasificacion: null,
          es_pos: null,
          requiere_revision: null
        });
        count++;
        batchCount++;

        if (batchCount >= 400) {
          await batch.commit();
          batch = firestore.batch(); // Crear nuevo batch
          batchCount = 0;
        }
      }
    }

    if (batchCount > 0) {
      await batch.commit();
    }

    logger.info(`Eliminadas clasificaciones de ${count} movimientos`);

    return res.json({
      success: true,
      message: 'Clasificaciones eliminadas',
      actualizados: count
    });

  } catch (error) {
    logger.error('Error eliminando clasificaciones', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Reclasificar un movimiento manualmente
 */
async function reclassify(req, res) {
  const { id, tipo, subtipo } = req.body;

  if (!id || !tipo) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere id y tipo'
    });
  }

  try {
    const result = await classifier.reclasificarManual(id, { tipo, subtipo });

    if (result.success) {
      return res.json({
        success: true,
        message: 'Movimiento reclasificado y patrón aprendido'
      });
    } else {
      return res.status(500).json({
        success: false,
        error: result.error
      });
    }

  } catch (error) {
    logger.error('Error reclasificando', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Aprender patrón manualmente
 */
async function learnPattern(req, res) {
  const { patron, tipo, subtipo, banco } = req.body;

  if (!patron || !tipo) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere patron y tipo'
    });
  }

  try {
    await firestore.collection('bank_classification_kb').add({
      patron: patron.toUpperCase(),
      tipo,
      subtipo: subtipo || null,
      banco: banco || null,
      confianza: 100,
      es_pos: tipo === 'POS',
      veces_usado: 0,
      activo: true,
      creado_por: 'MANUAL',
      fecha_creacion: new Date().toISOString(),
      ultima_vez: new Date().toISOString()
    });

    return res.json({
      success: true,
      message: 'Patrón guardado en Knowledge Base'
    });

  } catch (error) {
    logger.error('Error guardando patrón', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

// ==================== BENEFICIARIOS ====================

/**
 * Listar beneficiarios conocidos
 */
async function getBeneficiarios(req, res) {
  const { tipo, categoria, limite = 500 } = req.query;

  try {
    const beneficiarios = await beneficiariosService.listarBeneficiarios({
      activo: true,
      tipo: tipo || undefined,
      categoria: categoria || undefined,
      limite: parseInt(limite)
    });

    return res.json({
      success: true,
      beneficiarios,
      total: beneficiarios.length
    });
  } catch (error) {
    logger.error('Error obteniendo beneficiarios', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Estadísticas de beneficiarios
 */
async function getBeneficiariosStats(req, res) {
  try {
    const stats = await beneficiariosService.obtenerEstadisticas();
    return res.json({
      success: true,
      stats
    });
  } catch (error) {
    logger.error('Error obteniendo estadísticas de beneficiarios', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Importar beneficiarios desde transacciones de gastos
 * Body: { transacciones: [{ beneficiario, categoria, detalle, fecha, monto }] }
 */
async function importBeneficiarios(req, res) {
  const { transacciones } = req.body;

  if (!transacciones || !Array.isArray(transacciones)) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere array de transacciones'
    });
  }

  try {
    logger.info(`Importando ${transacciones.length} transacciones de beneficiarios`);

    const resultado = await beneficiariosService.extraerDeBulk(transacciones);

    return res.json({
      success: true,
      ...resultado
    });
  } catch (error) {
    logger.error('Error importando beneficiarios', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Enriquecer información de un beneficiario
 * Body: { descripcion, usarBrave: true/false }
 */
async function enrichBeneficiario(req, res) {
  const { descripcion, usarBrave = true } = req.body;

  if (!descripcion) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere descripcion'
    });
  }

  try {
    const resultado = await enrichmentService.enriquecerBeneficiario(descripcion, {
      usarBrave,
      guardarEnKB: true
    });

    return res.json({
      success: true,
      ...resultado
    });
  } catch (error) {
    logger.error('Error enriqueciendo beneficiario', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Guardar/actualizar beneficiario manualmente
 * Body: { nombre, rif?, categoria?, tipo?, subtipo? }
 */
async function saveBeneficiario(req, res) {
  const { nombre, rif, categoria, tipo, subtipo, aliases } = req.body;

  if (!nombre) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere nombre'
    });
  }

  try {
    const resultado = await beneficiariosService.guardarBeneficiario({
      nombre,
      rif,
      categoria,
      tipo,
      subtipo,
      aliases,
      fuente: 'MANUAL'
    });

    return res.json({
      success: true,
      ...resultado
    });
  } catch (error) {
    logger.error('Error guardando beneficiario', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Limpiar KB de beneficiarios
 */
async function clearBeneficiarios(req, res) {
  try {
    const resultado = await beneficiariosService.limpiarKB();

    return res.json({
      success: true,
      message: 'KB de beneficiarios eliminada',
      ...resultado
    });
  } catch (error) {
    logger.error('Error limpiando beneficiarios', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

module.exports = { handler };
