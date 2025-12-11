/**
 * Dashboard Data Manager - Auditoría y gestión de datos cargados
 *
 * Permite:
 * - Ver todos los datos cargados por colección
 * - Filtrar por fecha, empresa, tipo de documento
 * - Editar campos (empresa, tipo de documento, etc.)
 * - Eliminar registros
 */

const functions = require('@google-cloud/functions-framework');
const { Firestore } = require('@google-cloud/firestore');
const cors = require('cors')({ origin: true });

const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

// Colecciones disponibles
const COLLECTIONS = ['banco', 'venta', 'pos', 'transacciones'];

// Tipos de documento por colección
const DOC_TYPES = {
  banco: ['BANCO', 'ESTADO_CUENTA'],
  venta: ['VENTA', 'FACTURA', 'NOTA_CREDITO'],
  pos: ['POS', 'LOTE_POS', 'CIERRE_POS'],
  transacciones: ['TRANSACCIONES', 'GASTO', 'INGRESO', 'MOVIMIENTO']
};

// Empresas disponibles
const EMPRESAS = [
  { id: 'empresa', nombre: 'Ferreplastic' },
  { id: 'p.norte', nombre: 'Pinco Norte' },
  { id: 'silvia', nombre: 'Silvia' },
  { id: 'ferre', nombre: 'Ferre' },
  { id: 'otro', nombre: 'Otro' }
];

functions.http('dashboardDataManager', async (req, res) => {
  return cors(req, res, async () => {
    try {
      const { method } = req;
      const action = req.query.action || req.body?.action;

      // GET requests
      if (method === 'GET') {
        switch (action) {
          case 'getStats':
            return await handleGetStats(req, res);
          case 'getData':
            return await handleGetData(req, res);
          case 'getFilters':
            return await handleGetFilters(req, res);
          case 'getDocument':
            return await handleGetDocument(req, res);
          case 'getLotes':
            return await handleGetLotes(req, res);
          default:
            return await handleGetStats(req, res);
        }
      }

      // POST/PUT requests
      if (method === 'POST' || method === 'PUT') {
        switch (action) {
          case 'update':
            return await handleUpdate(req, res);
          case 'bulkUpdate':
            return await handleBulkUpdate(req, res);
          case 'updateLote':
            return await handleUpdateLote(req, res);
          case 'delete':
            return await handleDelete(req, res);
          case 'bulkDelete':
            return await handleBulkDelete(req, res);
          default:
            return res.status(400).json({ error: 'Acción no válida' });
        }
      }

      // DELETE requests
      if (method === 'DELETE') {
        return await handleDelete(req, res);
      }

      return res.status(405).json({ error: 'Método no permitido' });

    } catch (error) {
      console.error('Error en dashboardDataManager:', error);
      return res.status(500).json({
        success: false,
        error: error.message
      });
    }
  });
});

/**
 * Obtener estadísticas generales de todas las colecciones
 */
async function handleGetStats(req, res) {
  try {
    const stats = {
      collections: {},
      total: 0,
      byEmpresa: {},
      byTipo: {},
      lastUpdated: null
    };

    // Obtener conteos por colección
    for (const collection of COLLECTIONS) {
      const snapshot = await firestore.collection(collection).count().get();
      const count = snapshot.data().count;
      stats.collections[collection] = count;
      stats.total += count;

      // Obtener el último documento para fecha de actualización
      const lastDoc = await firestore.collection(collection)
        .orderBy('created_at', 'desc')
        .limit(1)
        .get();

      if (!lastDoc.empty) {
        const lastDate = lastDoc.docs[0].data().created_at;
        if (!stats.lastUpdated || lastDate > stats.lastUpdated) {
          stats.lastUpdated = lastDate;
        }
      }
    }

    // Obtener distribución por empresa (de colección banco como ejemplo)
    const empresaSnapshot = await firestore.collection('banco')
      .select('org')
      .limit(1000)
      .get();

    empresaSnapshot.forEach(doc => {
      const org = doc.data().org || 'sin_asignar';
      stats.byEmpresa[org] = (stats.byEmpresa[org] || 0) + 1;
    });

    return res.json({
      success: true,
      stats,
      empresas: EMPRESAS,
      docTypes: DOC_TYPES,
      collections: COLLECTIONS
    });

  } catch (error) {
    console.error('Error obteniendo stats:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * Obtener datos de una colección con filtros y paginación
 */
async function handleGetData(req, res) {
  try {
    const {
      collection = 'banco',
      limit = 50,
      offset = 0,
      fechaDesde,
      fechaHasta,
      empresa,
      tipo,
      busqueda,
      orderBy = 'fecha',
      orderDir = 'desc'
    } = req.query;

    // Validar colección
    if (!COLLECTIONS.includes(collection)) {
      return res.status(400).json({ error: 'Colección no válida' });
    }

    let query = firestore.collection(collection);

    // Filtro por fecha
    if (fechaDesde) {
      query = query.where('fecha', '>=', fechaDesde);
    }
    if (fechaHasta) {
      query = query.where('fecha', '<=', fechaHasta);
    }

    // Filtro por empresa
    if (empresa && empresa !== 'todos') {
      query = query.where('org', '==', empresa);
    }

    // Ordenamiento
    const validOrderFields = ['fecha', 'created_at', 'monto_bs', 'monto_orig'];
    const orderField = validOrderFields.includes(orderBy) ? orderBy : 'fecha';
    query = query.orderBy(orderField, orderDir === 'asc' ? 'asc' : 'desc');

    // Paginación
    query = query.limit(parseInt(limit)).offset(parseInt(offset));

    const snapshot = await query.get();

    const data = [];
    snapshot.forEach(doc => {
      const docData = doc.data();
      data.push({
        id: doc.id,
        ...docData,
        _collection: collection
      });
    });

    // Filtros post-query (Firestore no soporta búsqueda de texto)
    let filteredData = data;
    if (busqueda) {
      const search = busqueda.toLowerCase();
      filteredData = data.filter(d =>
        (d.descripcion || '').toLowerCase().includes(search) ||
        (d.referencia || '').toLowerCase().includes(search) ||
        (d.beneficiario || '').toLowerCase().includes(search)
      );
    }

    if (tipo && tipo !== 'todos') {
      filteredData = filteredData.filter(d =>
        (d.tipo_doc || d.tipo || '').toUpperCase() === tipo.toUpperCase()
      );
    }

    // Obtener total para paginación
    const totalSnapshot = await firestore.collection(collection).count().get();
    const total = totalSnapshot.data().count;

    return res.json({
      success: true,
      data: filteredData,
      total,
      collection,
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

  } catch (error) {
    console.error('Error obteniendo datos:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * Obtener opciones de filtros dinámicos
 */
async function handleGetFilters(req, res) {
  try {
    const { collection = 'banco' } = req.query;

    // Obtener valores únicos de empresa
    const empresasSet = new Set();
    const tiposSet = new Set();
    const lotesSet = new Set();

    const snapshot = await firestore.collection(collection)
      .select('org', 'tipo_doc', 'tipo', 'lote')
      .limit(1000)
      .get();

    snapshot.forEach(doc => {
      const data = doc.data();
      if (data.org) empresasSet.add(data.org);
      if (data.tipo_doc) tiposSet.add(data.tipo_doc);
      if (data.tipo) tiposSet.add(data.tipo);
      if (data.lote) lotesSet.add(data.lote);
    });

    return res.json({
      success: true,
      filters: {
        empresas: Array.from(empresasSet).sort(),
        tipos: Array.from(tiposSet).sort(),
        lotes: Array.from(lotesSet).sort().slice(0, 50) // Limitar lotes
      },
      empresasConfig: EMPRESAS,
      docTypes: DOC_TYPES[collection] || []
    });

  } catch (error) {
    console.error('Error obteniendo filtros:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * Obtener un documento específico
 */
async function handleGetDocument(req, res) {
  try {
    const { collection, id } = req.query;

    if (!collection || !id) {
      return res.status(400).json({ error: 'Se requiere collection e id' });
    }

    const doc = await firestore.collection(collection).doc(id).get();

    if (!doc.exists) {
      return res.status(404).json({ error: 'Documento no encontrado' });
    }

    return res.json({
      success: true,
      data: {
        id: doc.id,
        ...doc.data(),
        _collection: collection
      }
    });

  } catch (error) {
    console.error('Error obteniendo documento:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * Actualizar un documento
 */
async function handleUpdate(req, res) {
  try {
    const { collection, id, updates } = req.body;

    if (!collection || !id || !updates) {
      return res.status(400).json({ error: 'Se requiere collection, id y updates' });
    }

    if (!COLLECTIONS.includes(collection)) {
      return res.status(400).json({ error: 'Colección no válida' });
    }

    // Campos permitidos para actualizar
    const allowedFields = [
      'org', 'tipo_doc', 'tipo', 'descripcion', 'beneficiario',
      'banco', 'tienda', 'categoria', 'notas', 'requiere_revision'
    ];

    // Filtrar solo campos permitidos
    const safeUpdates = {};
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        safeUpdates[key] = value;
      }
    }

    if (Object.keys(safeUpdates).length === 0) {
      return res.status(400).json({ error: 'No hay campos válidos para actualizar' });
    }

    // Agregar timestamp de actualización
    safeUpdates.updated_at = new Date().toISOString();
    safeUpdates.updated_by = 'dashboard_admin';

    await firestore.collection(collection).doc(id).update(safeUpdates);

    return res.json({
      success: true,
      message: 'Documento actualizado',
      updated: safeUpdates
    });

  } catch (error) {
    console.error('Error actualizando documento:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * Actualizar múltiples documentos
 */
async function handleBulkUpdate(req, res) {
  try {
    const { collection, ids, updates } = req.body;

    if (!collection || !ids || !Array.isArray(ids) || !updates) {
      return res.status(400).json({ error: 'Se requiere collection, ids (array) y updates' });
    }

    if (ids.length > 100) {
      return res.status(400).json({ error: 'Máximo 100 documentos por operación' });
    }

    const batch = firestore.batch();
    const timestamp = new Date().toISOString();

    // Campos permitidos
    const allowedFields = ['org', 'tipo_doc', 'tipo', 'banco', 'tienda', 'categoria'];
    const safeUpdates = {};
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        safeUpdates[key] = value;
      }
    }

    safeUpdates.updated_at = timestamp;
    safeUpdates.updated_by = 'dashboard_admin_bulk';

    for (const id of ids) {
      const ref = firestore.collection(collection).doc(id);
      batch.update(ref, safeUpdates);
    }

    await batch.commit();

    return res.json({
      success: true,
      message: `${ids.length} documentos actualizados`,
      count: ids.length
    });

  } catch (error) {
    console.error('Error en bulk update:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * Eliminar un documento
 */
async function handleDelete(req, res) {
  try {
    const collection = req.query.collection || req.body?.collection;
    const id = req.query.id || req.body?.id;

    if (!collection || !id) {
      return res.status(400).json({ error: 'Se requiere collection e id' });
    }

    if (!COLLECTIONS.includes(collection)) {
      return res.status(400).json({ error: 'Colección no válida' });
    }

    await firestore.collection(collection).doc(id).delete();

    return res.json({
      success: true,
      message: 'Documento eliminado',
      id
    });

  } catch (error) {
    console.error('Error eliminando documento:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * Eliminar múltiples documentos
 */
async function handleBulkDelete(req, res) {
  try {
    const { collection, ids } = req.body;

    if (!collection || !ids || !Array.isArray(ids)) {
      return res.status(400).json({ error: 'Se requiere collection e ids (array)' });
    }

    if (!COLLECTIONS.includes(collection)) {
      return res.status(400).json({ error: 'Colección no válida' });
    }

    if (ids.length > 100) {
      return res.status(400).json({ error: 'Máximo 100 documentos por operación' });
    }

    const batch = firestore.batch();

    for (const id of ids) {
      const ref = firestore.collection(collection).doc(id);
      batch.delete(ref);
    }

    await batch.commit();

    return res.json({
      success: true,
      message: `${ids.length} documentos eliminados`,
      count: ids.length
    });

  } catch (error) {
    console.error('Error en bulk delete:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * Obtener lotes/archivos cargados con estadísticas
 */
async function handleGetLotes(req, res) {
  try {
    const { collection = 'venta' } = req.query;

    if (!COLLECTIONS.includes(collection)) {
      return res.status(400).json({ error: 'Colección no válida' });
    }

    // Obtener todos los documentos con sus lotes (limitado)
    const snapshot = await firestore.collection(collection)
      .select('lote', 'org', 'created_at', 'fecha')
      .orderBy('created_at', 'desc')
      .limit(5000)
      .get();

    // Agrupar por lote
    const lotesMap = new Map();

    snapshot.forEach(doc => {
      const data = doc.data();
      const lote = data.lote || 'sin_lote';

      if (!lotesMap.has(lote)) {
        lotesMap.set(lote, {
          lote,
          org: data.org || 'sin_asignar',
          count: 0,
          fechaMin: null,
          fechaMax: null,
          createdAt: data.created_at
        });
      }

      const loteInfo = lotesMap.get(lote);
      loteInfo.count++;

      // Actualizar rango de fechas
      if (data.fecha) {
        if (!loteInfo.fechaMin || data.fecha < loteInfo.fechaMin) {
          loteInfo.fechaMin = data.fecha;
        }
        if (!loteInfo.fechaMax || data.fecha > loteInfo.fechaMax) {
          loteInfo.fechaMax = data.fecha;
        }
      }
    });

    // Convertir a array y ordenar por fecha de creación
    const lotes = Array.from(lotesMap.values())
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    return res.json({
      success: true,
      lotes,
      total: lotes.length,
      collection,
      empresas: EMPRESAS
    });

  } catch (error) {
    console.error('Error obteniendo lotes:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * Actualizar empresa de todos los documentos de un lote
 */
async function handleUpdateLote(req, res) {
  try {
    const { collection, lote, newOrg } = req.body;

    if (!collection || !lote || !newOrg) {
      return res.status(400).json({
        error: 'Se requiere collection, lote y newOrg'
      });
    }

    if (!COLLECTIONS.includes(collection)) {
      return res.status(400).json({ error: 'Colección no válida' });
    }

    // Validar que newOrg sea una empresa válida
    const validOrgs = EMPRESAS.map(e => e.id);
    if (!validOrgs.includes(newOrg)) {
      return res.status(400).json({
        error: `Empresa no válida. Opciones: ${validOrgs.join(', ')}`
      });
    }

    // Buscar todos los documentos del lote
    const snapshot = await firestore.collection(collection)
      .where('lote', '==', lote)
      .get();

    if (snapshot.empty) {
      return res.status(404).json({
        error: `No se encontraron documentos con lote: ${lote}`
      });
    }

    const totalDocs = snapshot.size;
    const timestamp = new Date().toISOString();

    // Actualizar en batches de 500 (límite de Firestore)
    const BATCH_SIZE = 500;
    let processed = 0;

    const docs = snapshot.docs;
    for (let i = 0; i < docs.length; i += BATCH_SIZE) {
      const batch = firestore.batch();
      const chunk = docs.slice(i, i + BATCH_SIZE);

      for (const doc of chunk) {
        batch.update(doc.ref, {
          org: newOrg,
          updated_at: timestamp,
          updated_by: 'dashboard_lote_update'
        });
      }

      await batch.commit();
      processed += chunk.length;
      console.log(`Lote ${lote}: actualizados ${processed}/${totalDocs}`);
    }

    return res.json({
      success: true,
      message: `Lote actualizado: ${totalDocs} documentos cambiados a empresa "${newOrg}"`,
      lote,
      newOrg,
      count: totalDocs
    });

  } catch (error) {
    console.error('Error actualizando lote:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

module.exports = { dashboardDataManager: functions.http('dashboardDataManager', () => {}) };
