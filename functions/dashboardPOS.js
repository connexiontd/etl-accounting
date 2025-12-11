/**
 * Dashboard POS Cloud Function
 * Conciliacion de Puntos de Venta entre todos los bancos y tiendas
 *
 * El POS es compartido entre tiendas, por lo que este dashboard
 * opera a nivel global (todas las tiendas).
 *
 * Endpoints:
 * - GET /dashboardPOS?fecha=YYYY-MM-DD&periodo=7 - Obtener datos
 * - POST /dashboardPOS/excluir - Excluir registro con aprendizaje
 * - POST /dashboardPOS/conciliar - Crear conciliación (puede ser por rango de fechas)
 * - GET /dashboardPOS/conciliaciones - Ver conciliaciones existentes
 * - DELETE /dashboardPOS/conciliacion/:id - Eliminar una conciliación
 *
 * NOTA: Este dashboard usa Firestore (NoSQL) como fuente de datos.
 * Los datos se leen de las colecciones 'banco', 'pos', 'venta' y 'pos_conciliaciones'.
 */

const functions = require('@google-cloud/functions-framework');
const { Firestore } = require('@google-cloud/firestore');
const Anthropic = require('@anthropic-ai/sdk');
const posDetectionService = require('./services/posDetectionService');
const logger = require('./utils/logger');

// Inicializar servicios
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });
const anthropic = new Anthropic();

// Colecciones de Firestore
const BANCO_COLLECTION = 'banco';
const POS_COLLECTION = 'pos';
const VENTA_COLLECTION = 'venta';
const EXCLUSIONS_COLLECTION = 'pos_exclusions';
const CONCILIACIONES_COLLECTION = 'pos_conciliaciones';

/**
 * Obtiene las exclusiones activas de Firestore
 */
async function getExclusiones() {
  const exclusiones = new Set();
  const registros = [];

  try {
    const snapshot = await firestore.collection(EXCLUSIONS_COLLECTION)
      .where('aprender', '==', true)
      .get();

    snapshot.forEach(doc => {
      const data = doc.data();
      exclusiones.add(data.id);
      registros.push({
        id: data.id,
        descripcion: data.descripcion,
        monto: data.monto,
        banco: data.banco,
        fechaExclusion: data.fecha_exclusion?.toDate?.() || data.fecha_exclusion,
        motivo: data.motivo
      });
    });
  } catch (error) {
    logger.warning('[dashboardPOS] Error obteniendo exclusiones:', error.message);
  }

  return { exclusiones, registros };
}

/**
 * Convierte fecha string a Date para comparaciones Firestore
 * @param {string} fechaStr - Fecha en formato YYYY-MM-DD
 * @returns {Date}
 */
function parseDate(fechaStr) {
  const [year, month, day] = fechaStr.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/**
 * Normaliza fecha de documento Firestore a string YYYY-MM-DD
 * @param {*} fecha - Fecha en varios formatos posibles
 * @returns {string}
 */
function normalizarFechaDoc(fecha) {
  if (!fecha) return null;

  // Handle Firestore Timestamp
  if (fecha.toDate) {
    return fecha.toDate().toISOString().substring(0, 10);
  }

  // Handle Date object with value
  if (typeof fecha === 'object' && fecha.value) {
    return fecha.value.substring(0, 10);
  }

  // Handle Date object
  if (fecha instanceof Date) {
    return fecha.toISOString().substring(0, 10);
  }

  // Handle string
  if (typeof fecha === 'string') {
    return fecha.substring(0, 10);
  }

  return null;
}

/**
 * Obtiene movimientos bancarios del periodo desde Firestore
 */
async function getMovimientosBanco(fechaInicio, fechaFin) {
  const movimientos = [];

  try {
    // Query Firestore collection 'banco'
    // Nota: Firestore no soporta queries complejas de rango en campos tipo string
    // Por lo que obtenemos todos y filtramos en memoria
    const snapshot = await firestore.collection(BANCO_COLLECTION).get();

    snapshot.forEach(doc => {
      const data = doc.data();
      const fechaDoc = normalizarFechaDoc(data.fecha);

      // Filtrar por rango de fechas Y excluir ya conciliados
      if (fechaDoc && fechaDoc >= fechaInicio && fechaDoc <= fechaFin) {
        // EXCLUIR movimientos ya conciliados (bloqueados)
        if (data.pos_conciliado === true) {
          return; // Skip - ya está conciliado
        }

        // IMPORTANTE: Los datos bancarios pueden tener monto en diferentes campos:
        // - monto_bs: monto en bolivares (preferido)
        // - monto_orig: monto original del banco (puede ser en Bs o USD)
        // - monto: monto genérico
        const montoBs = parseFloat(data.monto_bs) || parseFloat(data.monto_orig) || parseFloat(data.monto) || 0;

        movimientos.push({
          id: doc.id,
          fecha: fechaDoc,
          descripcion: data.descripcion || '',
          monto_bs: montoBs,
          monto_usd: parseFloat(data.monto_usd) || 0,
          banco: data.banco || data.cuenta_banco || 'desconocido',
          org: data.org || 'global',
          referencia: data.referencia || '',
          tipo_op: data.tipo_op || data.tipo || '',
          created_at: data.created_at,
          pos_conciliado: data.pos_conciliado || false
        });
      }
    });

    // Ordenar por fecha desc, banco
    movimientos.sort((a, b) => {
      if (a.fecha !== b.fecha) return b.fecha.localeCompare(a.fecha);
      return (a.banco || '').localeCompare(b.banco || '');
    });

  } catch (error) {
    logger.error('[dashboardPOS] Error obteniendo movimientos banco de Firestore:', error.message);
  }

  return movimientos;
}

/**
 * Obtiene ventas POS del periodo desde Firestore (colección 'pos')
 */
async function getVentasPOS(fechaInicio, fechaFin) {
  const ventas = [];

  try {
    // Intentar primero con colección 'pos'
    const snapshot = await firestore.collection(POS_COLLECTION).get();

    if (snapshot.empty) {
      // Si 'pos' está vacía, usar 'venta' como fallback
      logger.warning('[dashboardPOS] Coleccion pos vacia, usando venta como fallback');
      return getVentasPOSDesdeVenta(fechaInicio, fechaFin);
    }

    snapshot.forEach(doc => {
      const data = doc.data();
      const fechaDoc = normalizarFechaDoc(data.fecha);

      // Filtrar por rango de fechas Y excluir ya conciliados
      if (fechaDoc && fechaDoc >= fechaInicio && fechaDoc <= fechaFin) {
        // EXCLUIR ventas ya conciliadas (bloqueadas)
        if (data.pos_conciliado === true) {
          return; // Skip - ya está conciliada
        }

        ventas.push({
          id: doc.id,
          fecha: fechaDoc,
          lote: data.lote || '',
          monto_bs: parseFloat(data.monto_bs) || parseFloat(data.monto) || 0,
          monto_usd: parseFloat(data.monto_usd) || 0,
          banco: data.banco || '',
          tipo: data.tipo || '',
          org: data.org || 'global',
          created_at: data.created_at,
          pos_conciliado: data.pos_conciliado || false
        });
      }
    });

    // Ordenar por fecha desc, org
    ventas.sort((a, b) => {
      if (a.fecha !== b.fecha) return b.fecha.localeCompare(a.fecha);
      return (a.org || '').localeCompare(b.org || '');
    });

  } catch (error) {
    logger.warning('[dashboardPOS] Error en coleccion pos, usando venta:', error.message);
    return getVentasPOSDesdeVenta(fechaInicio, fechaFin);
  }

  return ventas;
}

/**
 * Obtiene ventas POS de la colección 'venta' (fallback)
 */
async function getVentasPOSDesdeVenta(fechaInicio, fechaFin) {
  const ventas = [];

  try {
    const snapshot = await firestore.collection(VENTA_COLLECTION).get();

    snapshot.forEach(doc => {
      const data = doc.data();
      const fechaDoc = normalizarFechaDoc(data.fecha);

      // Filtrar por rango de fechas
      if (fechaDoc && fechaDoc >= fechaInicio && fechaDoc <= fechaFin) {
        ventas.push({
          id: doc.id,
          fecha: fechaDoc,
          descripcion: data.descripcion || '',
          monto_bs: parseFloat(data.monto_bs) || parseFloat(data.monto) || 0,
          monto_usd: parseFloat(data.monto_usd) || 0,
          org: data.org || 'global',
          cliente: data.cliente || '',
          num_factura: data.num_factura || '',
          created_at: data.created_at
        });
      }
    });

    // Ordenar por fecha desc, org
    ventas.sort((a, b) => {
      if (a.fecha !== b.fecha) return b.fecha.localeCompare(a.fecha);
      return (a.org || '').localeCompare(b.org || '');
    });

  } catch (error) {
    logger.error('[dashboardPOS] Error obteniendo ventas de Firestore:', error.message);
  }

  return ventas;
}

/**
 * Analiza con IA si un registro debe ser excluido permanentemente
 */
async function analizarConIA(registro, motivoDetalle) {
  try {
    const prompt = `Analiza si este registro bancario debe ser excluido PERMANENTEMENTE de futuras selecciones de conciliacion POS.

REGISTRO BANCARIO:
- Descripcion: ${registro.descripcion}
- Monto: ${registro.monto}
- Banco: ${registro.banco}

MOTIVO DEL USUARIO: ${motivoDetalle}

CONTEXTO:
Los registros POS validos contienen patrones como:
- TDC (Tarjeta de Credito): "TDC 0052450906 L.000536 20251122"
- TDB CAPIT (Debito): "TDB CAPIT. 0052450906 L.000536"
- TMD (Terminal): "TMD 0052450906 L.000536"

Los registros que NO son POS incluyen:
- Transferencias (TRF, PAGO MOVIL)
- Pagos de impuestos (SENIAT)
- Servicios (LUZ, TELEFONO)
- Comisiones bancarias (no TDC/TDB)

PREGUNTA:
Basandote en la descripcion del registro y el motivo del usuario, este registro deberia ser excluido permanentemente de futuras detecciones POS?

Responde SOLO con JSON:
{"excluirPermanente": true/false, "razon": "explicacion breve"}`;

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 200,
      messages: [{ role: 'user', content: prompt }]
    });

    const text = response.content[0].text;
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const result = JSON.parse(jsonMatch[0]);
      return result.excluirPermanente === true;
    }

    return false;
  } catch (error) {
    logger.error('[dashboardPOS] Error analizando con IA:', error.message);
    // Por defecto, no excluir permanentemente si hay error
    return false;
  }
}

/**
 * Guarda una exclusion en Firestore
 */
async function guardarExclusion(registro, motivo, motivoDetalle, aprender, usuario) {
  const docRef = firestore.collection(EXCLUSIONS_COLLECTION).doc(registro.id);

  await docRef.set({
    id: registro.id,
    descripcion: registro.descripcion,
    monto: parseFloat(registro.monto) || 0,
    banco: registro.banco || 'desconocido',
    fecha_exclusion: Firestore.FieldValue.serverTimestamp(),
    motivo,
    motivo_detalle: motivoDetalle || '',
    aprender,
    usuario: usuario || 'sistema',
    org: registro.org || 'global'
  });

  logger.info(`[dashboardPOS] Exclusion guardada: ${registro.id} (aprender: ${aprender})`);
}

/**
 * Obtiene las conciliaciones existentes de Firestore
 */
async function getConciliaciones(filtros = {}) {
  const conciliaciones = [];

  try {
    let query = firestore.collection(CONCILIACIONES_COLLECTION);

    // Aplicar filtros si existen
    if (filtros.estado) {
      query = query.where('estado', '==', filtros.estado);
    }

    const snapshot = await query.orderBy('fechaCreacion', 'desc').get();

    snapshot.forEach(doc => {
      const data = doc.data();
      conciliaciones.push({
        id: doc.id,
        ...data,
        fechaCreacion: data.fechaCreacion?.toDate?.() || data.fechaCreacion
      });
    });
  } catch (error) {
    logger.warning('[dashboardPOS] Error obteniendo conciliaciones:', error.message);
  }

  return conciliaciones;
}

/**
 * Handler POST - Crear conciliación AUTOMATICA por rango de fechas
 *
 * Este handler suma automáticamente:
 * - Todos los lotes POS (TDC/TDB) del banco en el rango
 * - Todas las ventas POS de todas las tiendas en el rango
 *
 * Body esperado:
 * {
 *   fechaInicio: "2025-11-23",      // Fecha inicio del periodo
 *   fechaFin: "2025-11-30",         // Fecha fin del periodo
 *   usuario: "admin@empresa.com"    // Usuario que crea la conciliación (opcional)
 * }
 */
async function handleConciliarAutomatico(req, res) {
  const { fechaInicio, fechaFin, usuario } = req.body;

  // Validaciones
  if (!fechaInicio || !fechaFin) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere fechaInicio y fechaFin'
    });
  }

  if (fechaInicio > fechaFin) {
    return res.status(400).json({
      success: false,
      error: 'fechaInicio debe ser menor o igual a fechaFin'
    });
  }

  try {
    logger.info(`[dashboardPOS] Iniciando conciliacion automatica: ${fechaInicio} a ${fechaFin}`);

    // 1. Obtener exclusiones
    const { exclusiones } = await getExclusiones();

    // 2. Obtener movimientos bancarios del periodo
    const movimientosBanco = await getMovimientosBanco(fechaInicio, fechaFin);

    // 3. Filtrar solo lotes POS (TDC/TDB)
    const lotesPOS = movimientosBanco.filter(m => {
      if (exclusiones.has(m.id)) return false;
      const desc = (m.descripcion || '').toUpperCase();
      return desc.startsWith('TDC') || desc.startsWith('TDB') || desc.includes('LOTE');
    });

    // 4. Obtener ventas POS del periodo
    const ventasPOS = await getVentasPOS(fechaInicio, fechaFin);

    // 5. Calcular totales
    const totalBanco = lotesPOS.reduce((sum, l) => sum + (parseFloat(l.monto_bs) || 0), 0);
    const totalVentas = ventasPOS.reduce((sum, v) => sum + (parseFloat(v.monto_bs) || 0), 0);

    // 6. Calcular diferencia (ventas - banco, porque banco tiene comisiones descontadas)
    const diferencia = totalVentas - totalBanco;
    const diferenciaPorcentaje = totalVentas > 0
      ? Math.abs(diferencia / totalVentas * 100)
      : 0;

    // 7. Determinar estado y si bloquear movimientos
    // REGLA: Solo bloquear movimientos cuando diferencia ≤ 10%
    let estado = 'conciliado';
    let mensaje = 'Conciliacion POS completada';
    let bloquearMovimientos = true;  // Por defecto, bloquear

    if (diferenciaPorcentaje > 10) {
      estado = 'revision_requerida';
      mensaje = 'Diferencia mayor al 10%. Movimientos NO bloqueados - pueden re-conciliarse.';
      bloquearMovimientos = false;  // NO bloquear, permite re-conciliación
    } else {
      mensaje = 'Diferencia dentro del rango esperado (~10% comisiones). Movimientos bloqueados.';
    }

    // 8. Crear documento de conciliación
    const bancoIds = lotesPOS.map(l => l.id);
    const ventasIds = ventasPOS.map(v => v.id);

    const conciliacion = {
      fechaCreacion: Firestore.FieldValue.serverTimestamp(),
      tipo: 'automatica',
      usuario: usuario || 'sistema',
      ventasDesde: fechaInicio,
      ventasHasta: fechaFin,
      ventasIds,
      totalVentas,
      bancoFecha: `${fechaInicio} a ${fechaFin}`,
      bancoIds,
      totalBanco,
      estado,
      diferencia,
      diferenciaPorcentaje: Math.round(diferenciaPorcentaje * 100) / 100,
      esRango: true,
      movimientosBloqueados: bloquearMovimientos,  // Indica si los movimientos quedaron bloqueados
      detalles: {
        cantidadLotesPOS: lotesPOS.length,
        cantidadVentas: ventasPOS.length,
        tiendasIncluidas: [...new Set(ventasPOS.map(v => v.org))],
        bancosIncluidos: [...new Set(lotesPOS.map(l => l.banco))]
      }
    };

    // 9. Guardar en Firestore
    const docRef = await firestore.collection(CONCILIACIONES_COLLECTION).add(conciliacion);

    // 10. Si diferencia ≤ 10%, marcar movimientos como conciliados (bloqueados)
    if (bloquearMovimientos) {
      const batch = firestore.batch();
      const conciliacionId = docRef.id;

      // Marcar movimientos bancarios
      for (const bancoId of bancoIds) {
        const ref = firestore.collection(BANCO_COLLECTION).doc(bancoId);
        batch.update(ref, {
          pos_conciliado: true,
          pos_conciliacion_id: conciliacionId,
          pos_conciliado_at: Firestore.FieldValue.serverTimestamp()
        });
      }

      // Marcar ventas POS
      for (const ventaId of ventasIds) {
        const ref = firestore.collection(POS_COLLECTION).doc(ventaId);
        batch.update(ref, {
          pos_conciliado: true,
          pos_conciliacion_id: conciliacionId,
          pos_conciliado_at: Firestore.FieldValue.serverTimestamp()
        });
      }

      await batch.commit();
      logger.info(`[dashboardPOS] ${bancoIds.length + ventasIds.length} movimientos marcados como conciliados`);
    }

    logger.info(`[dashboardPOS] Conciliacion automatica creada: ${docRef.id}`);
    logger.info(`[dashboardPOS] Totales: Banco=${totalBanco}, Ventas=${totalVentas}, Diferencia=${diferenciaPorcentaje.toFixed(2)}%`);

    res.json({
      success: true,
      message: mensaje,
      data: {
        id: docRef.id,
        fechaInicio,
        fechaFin,
        estado,
        diferenciaPorcentaje: Math.round(diferenciaPorcentaje * 100) / 100
      },
      summary: {
        totalBancos: totalBanco,
        totalVentas: totalVentas,
        diferencia,
        porcentajeDiferencia: Math.round(diferenciaPorcentaje * 100) / 100,
        lotesPOS: lotesPOS.length,
        ventas: ventasPOS.length,
        tiendas: conciliacion.detalles.tiendasIncluidas,
        bancos: conciliacion.detalles.bancosIncluidos
      }
    });

  } catch (error) {
    logger.error('[dashboardPOS] Error en conciliacion automatica:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handler POST - Crear conciliación manual (legacy)
 *
 * Body esperado:
 * {
 *   ventasDesde: "2025-11-23",      // Fecha inicio ventas
 *   ventasHasta: "2025-11-25",      // Fecha fin ventas (opcional, default = ventasDesde)
 *   ventasIds: ["id1", "id2"],      // IDs específicos de ventas POS
 *   totalVentas: 50000.00,          // Total de ventas incluidas
 *   bancoFecha: "2025-11-26",       // Fecha del depósito bancario
 *   bancoIds: ["id1", "id2"],       // IDs de movimientos bancarios
 *   totalBanco: 49500.00,           // Total bancario
 *   nota: "Incluye comisiones",     // Nota opcional
 *   usuario: "admin@empresa.com"    // Usuario que crea la conciliación
 * }
 */
async function handleConciliarManual(req, res) {
  const {
    ventasDesde,
    ventasHasta,
    ventasIds,
    totalVentas,
    bancoFecha,
    bancoIds,
    totalBanco,
    nota,
    usuario
  } = req.body;

  // Validaciones
  if (!ventasDesde) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere ventasDesde (fecha inicio de ventas)'
    });
  }

  if (!bancoFecha) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere bancoFecha (fecha del deposito bancario)'
    });
  }

  if (!ventasIds || !Array.isArray(ventasIds) || ventasIds.length === 0) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere ventasIds (array de IDs de ventas)'
    });
  }

  if (!bancoIds || !Array.isArray(bancoIds) || bancoIds.length === 0) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere bancoIds (array de IDs de movimientos bancarios)'
    });
  }

  try {
    // Calcular diferencia
    const diferencia = (totalBanco || 0) - (totalVentas || 0);
    const diferenciaPorcentaje = totalVentas > 0
      ? Math.abs(diferencia / totalVentas * 100)
      : 0;

    // Determinar estado basado en la diferencia
    let estado = 'conciliado';
    if (diferenciaPorcentaje > 5) {
      estado = 'revision_requerida';
    } else if (diferenciaPorcentaje > 2) {
      estado = 'conciliado_con_diferencia';
    }

    // Crear documento de conciliación
    const conciliacion = {
      fechaCreacion: Firestore.FieldValue.serverTimestamp(),
      tipo: 'manual',
      usuario: usuario || 'sistema',
      ventasDesde,
      ventasHasta: ventasHasta || ventasDesde,
      ventasIds,
      totalVentas: parseFloat(totalVentas) || 0,
      bancoFecha,
      bancoIds,
      totalBanco: parseFloat(totalBanco) || 0,
      estado,
      diferencia,
      diferenciaPorcentaje: Math.round(diferenciaPorcentaje * 100) / 100,
      nota: nota || '',
      esRango: ventasHasta && ventasHasta !== ventasDesde
    };

    // Guardar en Firestore
    const docRef = await firestore.collection(CONCILIACIONES_COLLECTION).add(conciliacion);

    logger.info(`[dashboardPOS] Conciliacion manual creada: ${docRef.id} (${ventasDesde} a ${ventasHasta || ventasDesde} -> ${bancoFecha})`);

    res.json({
      success: true,
      data: {
        id: docRef.id,
        ...conciliacion,
        fechaCreacion: new Date().toISOString(),
        mensaje: conciliacion.esRango
          ? `Conciliacion por rango creada: ${ventasDesde} a ${ventasHasta} asociado a deposito del ${bancoFecha}`
          : `Conciliacion simple creada: ${ventasDesde} asociado a deposito del ${bancoFecha}`
      }
    });

  } catch (error) {
    logger.error('[dashboardPOS] Error creando conciliacion manual:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handler POST - Router para conciliaciones
 * Detecta si es conciliacion automatica o manual
 */
async function handleConciliar(req, res) {
  const { fechaInicio, fechaFin, ventasIds } = req.body;

  // Si tiene fechaInicio y fechaFin pero NO tiene ventasIds, es conciliacion automatica
  if (fechaInicio && fechaFin && !ventasIds) {
    return handleConciliarAutomatico(req, res);
  }

  // Si tiene ventasIds, es conciliacion manual
  return handleConciliarManual(req, res);
}

/**
 * Handler GET - Obtener conciliaciones existentes
 * Query params:
 * - estado: filtrar por estado (conciliado, revision_requerida, etc.)
 * - desde: fecha inicio
 * - hasta: fecha fin
 */
async function handleGetConciliaciones(req, res) {
  try {
    const { estado, desde, hasta } = req.query;

    let conciliaciones = await getConciliaciones({ estado });

    // Filtrar por fechas si se especifican
    if (desde || hasta) {
      conciliaciones = conciliaciones.filter(c => {
        if (desde && c.bancoFecha < desde) return false;
        if (hasta && c.bancoFecha > hasta) return false;
        return true;
      });
    }

    // Calcular estadísticas
    const stats = {
      total: conciliaciones.length,
      conciliados: conciliaciones.filter(c => c.estado === 'conciliado').length,
      conDiferencia: conciliaciones.filter(c => c.estado === 'conciliado_con_diferencia').length,
      revisionRequerida: conciliaciones.filter(c => c.estado === 'revision_requerida').length,
      porRango: conciliaciones.filter(c => c.esRango).length,
      totalVentas: conciliaciones.reduce((sum, c) => sum + (c.totalVentas || 0), 0),
      totalBanco: conciliaciones.reduce((sum, c) => sum + (c.totalBanco || 0), 0)
    };

    res.json({
      success: true,
      data: {
        conciliaciones,
        estadisticas: stats
      }
    });

  } catch (error) {
    logger.error('[dashboardPOS] Error obteniendo conciliaciones:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handler DELETE - Eliminar una conciliación
 * También libera los movimientos bloqueados (remueve pos_conciliado)
 */
async function handleDeleteConciliacion(req, res) {
  // El ID viene en la URL: /conciliacion/:id o en el body
  const conciliacionId = req.params?.id || req.body?.conciliacionId;

  if (!conciliacionId) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere conciliacionId'
    });
  }

  try {
    // Verificar que existe y obtener datos
    const docRef = firestore.collection(CONCILIACIONES_COLLECTION).doc(conciliacionId);
    const doc = await docRef.get();

    if (!doc.exists) {
      return res.status(404).json({
        success: false,
        error: 'Conciliacion no encontrada'
      });
    }

    const conciliacionData = doc.data();

    // Si los movimientos estaban bloqueados, liberarlos
    let liberados = 0;
    if (conciliacionData.movimientosBloqueados) {
      const batch = firestore.batch();

      // Liberar movimientos bancarios
      const bancoIds = conciliacionData.bancoIds || [];
      for (const bancoId of bancoIds) {
        const ref = firestore.collection(BANCO_COLLECTION).doc(bancoId);
        batch.update(ref, {
          pos_conciliado: false,
          pos_conciliacion_id: null,
          pos_conciliado_at: null
        });
        liberados++;
      }

      // Liberar ventas POS
      const ventasIds = conciliacionData.ventasIds || [];
      for (const ventaId of ventasIds) {
        const ref = firestore.collection(POS_COLLECTION).doc(ventaId);
        batch.update(ref, {
          pos_conciliado: false,
          pos_conciliacion_id: null,
          pos_conciliado_at: null
        });
        liberados++;
      }

      await batch.commit();
      logger.info(`[dashboardPOS] ${liberados} movimientos liberados`);
    }

    // Eliminar la conciliación
    await docRef.delete();

    logger.info(`[dashboardPOS] Conciliacion eliminada: ${conciliacionId}`);

    res.json({
      success: true,
      data: {
        id: conciliacionId,
        mensaje: 'Conciliacion eliminada exitosamente',
        movimientosLiberados: liberados
      }
    });

  } catch (error) {
    logger.error('[dashboardPOS] Error eliminando conciliacion:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handler principal GET - Dashboard POS
 * Soporta:
 * - fechaInicio + fechaFin (nuevo formato)
 * - fecha + periodo (formato legacy)
 */
async function handleGetDashboard(req, res) {
  // Nuevo formato: fechaInicio + fechaFin
  let fechaInicioStr = req.query.fechaInicio;
  let fechaFin = req.query.fechaFin;

  // Formato legacy: fecha + periodo
  if (!fechaInicioStr && req.query.fecha) {
    const fecha = req.query.fecha;
    const periodo = parseInt(req.query.periodo) || 7;
    fechaFin = fecha;
    const fechaInicio = new Date(fecha);
    fechaInicio.setDate(fechaInicio.getDate() - periodo);
    fechaInicioStr = fechaInicio.toISOString().split('T')[0];
  }

  // Defaults si no hay parametros
  if (!fechaInicioStr) {
    fechaFin = new Date().toISOString().split('T')[0];
    const fechaInicio = new Date();
    fechaInicio.setDate(fechaInicio.getDate() - 7);
    fechaInicioStr = fechaInicio.toISOString().split('T')[0];
  }

  if (!fechaFin) {
    fechaFin = new Date().toISOString().split('T')[0];
  }

  logger.info(`[dashboardPOS] Consultando periodo ${fechaInicioStr} a ${fechaFin}`);

  try {
    // 1. Obtener exclusiones
    const { exclusiones, registros: registrosExcluidos } = await getExclusiones();
    logger.info(`[dashboardPOS] ${exclusiones.size} exclusiones activas`);

    // 2. Obtener movimientos bancarios
    const movimientosBanco = await getMovimientosBanco(fechaInicioStr, fechaFin);
    logger.info(`[dashboardPOS] ${movimientosBanco.length} movimientos bancarios`);

    // 3. Obtener ventas POS
    const ventasPOS = await getVentasPOS(fechaInicioStr, fechaFin);
    logger.info(`[dashboardPOS] ${ventasPOS.length} ventas POS`);

    // 4. Obtener conciliaciones del periodo
    const conciliaciones = await getConciliaciones({});
    const conciliacionesPeriodo = conciliaciones.filter(c => {
      return c.bancoFecha >= fechaInicioStr && c.bancoFecha <= fechaFin;
    });
    logger.info(`[dashboardPOS] ${conciliacionesPeriodo.length} conciliaciones en el periodo`);

    // Crear sets de IDs conciliados para marcar registros
    const idsBancoConciliados = new Set();
    const idsVentaConciliados = new Set();
    conciliacionesPeriodo.forEach(c => {
      (c.bancoIds || []).forEach(id => idsBancoConciliados.add(id));
      (c.ventasIds || []).forEach(id => idsVentaConciliados.add(id));
    });

    // 5. Agrupar movimientos POS por banco
    const porBanco = posDetectionService.agruparPorBanco(movimientosBanco, exclusiones);

    // Marcar registros conciliados en porBanco
    // La estructura porBanco tiene lotes con movimientos dentro
    porBanco.forEach(banco => {
      let registrosConciliados = 0;
      let totalConciliado = 0;

      // Recorrer cada lote y marcar sus movimientos como conciliados
      if (banco.lotes && Array.isArray(banco.lotes)) {
        banco.lotes.forEach(lote => {
          if (lote.movimientos && Array.isArray(lote.movimientos)) {
            lote.movimientos = lote.movimientos.map(mov => {
              const conciliado = idsBancoConciliados.has(mov.id);
              if (conciliado) {
                registrosConciliados++;
                totalConciliado += mov.monto || 0;
              }
              return { ...mov, conciliado };
            });
          }
        });
      }

      banco.registrosConciliados = registrosConciliados;
      banco.totalConciliado = totalConciliado;
    });

    // 6. Agrupar ventas por tienda
    const porTienda = posDetectionService.agruparVentasPorTienda(ventasPOS);

    // Marcar ventas conciliadas en porTienda
    // La estructura porTienda agrupa ventas por tienda y fecha, pero no guarda IDs individuales
    // Para conciliaciones, usamos los totales conciliados del periodo
    porTienda.forEach(tienda => {
      // Como las ventas se agrupan por fecha y no guardan IDs individuales,
      // calculamos el porcentaje conciliado basado en los totales
      const idsVentaConciliadosArr = Array.from(idsVentaConciliados);
      tienda.registrosConciliados = idsVentaConciliadosArr.length;
      tienda.totalConciliado = conciliacionesPeriodo
        .reduce((sum, c) => sum + (c.totalVentas || 0), 0);
    });

    // 7. Calcular totales
    const totalBancos = porBanco.reduce((sum, b) => sum + b.total, 0);
    const totalVentas = porTienda.reduce((sum, t) => sum + t.totalVentasPOS, 0);
    const totalBancoConciliado = porBanco.reduce((sum, b) => sum + (b.totalConciliado || 0), 0);

    // 8. Calcular resumen
    const resumen = posDetectionService.calcularResumen(totalBancos, totalVentas);

    // 9. Extraer lotes POS (TDC/TDB) de los movimientos bancarios
    const lotesPOS = movimientosBanco.filter(m => {
      const desc = (m.descripcion || '').toUpperCase();
      return desc.startsWith('TDC') || desc.startsWith('TDB') || desc.includes('LOTE');
    }).map(m => ({
      id: m.id,
      fecha: m.fecha,
      banco: m.banco,
      descripcion: m.descripcion,
      monto_bs: m.monto_bs,
      conciliado: idsBancoConciliados.has(m.id)
    }));

    // Calcular dias del periodo
    const dias = Math.ceil((new Date(fechaFin) - new Date(fechaInicioStr)) / (1000 * 60 * 60 * 24)) + 1;

    // 10. Construir respuesta
    const response = {
      success: true,
      data: {
        periodo: {
          desde: fechaInicioStr,
          hasta: fechaFin,
          dias
        },
        resumen: {
          ...resumen,
          totalConciliado: totalBancoConciliado,
          porcentajeConciliado: totalBancos > 0
            ? Math.round(totalBancoConciliado / totalBancos * 100 * 100) / 100
            : 0
        },
        porBanco,
        porTienda,
        lotesPOS,
        conciliaciones: {
          total: conciliacionesPeriodo.length,
          porRango: conciliacionesPeriodo.filter(c => c.esRango).length,
          registros: conciliacionesPeriodo
        },
        exclusiones: {
          total: registrosExcluidos.length,
          registros: registrosExcluidos
        }
      }
    };

    res.json(response);

  } catch (error) {
    logger.error('[dashboardPOS] Error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handler POST - Excluir registro
 */
async function handleExcluir(req, res) {
  const { registroId, registro, motivo, motivoDetalle, usuario } = req.body;

  if (!registro && !registroId) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere registro o registroId'
    });
  }

  if (!motivo || !['registro_incorrecto', 'solo_remover', 'otro'].includes(motivo)) {
    return res.status(400).json({
      success: false,
      error: 'Motivo invalido. Use: registro_incorrecto, solo_remover, otro'
    });
  }

  if (motivo === 'otro' && !motivoDetalle) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere motivoDetalle cuando motivo es "otro"'
    });
  }

  try {
    // Determinar si debe aprender
    let aprender = false;

    if (motivo === 'registro_incorrecto') {
      aprender = true;
    } else if (motivo === 'solo_remover') {
      aprender = false;
    } else if (motivo === 'otro') {
      aprender = await analizarConIA(registro, motivoDetalle);
    }

    // Normalizar registro
    const registroNormalizado = {
      id: registroId || registro.id || posDetectionService.generarIdMovimiento(registro),
      descripcion: registro?.descripcion || 'Sin descripcion',
      monto: registro?.monto || registro?.monto_bs || 0,
      banco: registro?.banco || registro?.cuenta_banco || 'desconocido',
      org: registro?.org || 'global'
    };

    // Guardar exclusion
    await guardarExclusion(registroNormalizado, motivo, motivoDetalle, aprender, usuario);

    res.json({
      success: true,
      data: {
        id: registroNormalizado.id,
        aprender,
        motivo,
        mensaje: aprender
          ? 'Registro excluido y el sistema aprendio a no seleccionarlo en el futuro'
          : 'Registro excluido solo para esta sesion'
      }
    });

  } catch (error) {
    logger.error('[dashboardPOS] Error excluyendo registro:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Handler GET - Diagnóstico de datos bancarios
 * Muestra todos los campos de registros TDC/TDB para verificar qué datos tienen
 */
async function handleDiagnostico(req, res) {
  try {
    const snapshot = await firestore.collection(BANCO_COLLECTION).limit(500).get();

    const stats = {
      total: 0,
      tdcTdb: 0,
      conMonto: 0,
      conMontoBs: 0,
      conMontoOrig: 0,
      sinMonto: 0
    };

    const samples = [];

    snapshot.forEach(doc => {
      const d = doc.data();
      const desc = (d.descripcion || '').toUpperCase();

      stats.total++;

      if (desc.startsWith('TDC') || desc.startsWith('TDB') || desc.startsWith('TMD')) {
        stats.tdcTdb++;

        if (d.monto && d.monto !== 0) stats.conMonto++;
        if (d.monto_bs && d.monto_bs !== 0) stats.conMontoBs++;
        if (d.monto_orig && d.monto_orig !== 0) stats.conMontoOrig++;

        if (!d.monto && !d.monto_bs && !d.monto_orig) {
          stats.sinMonto++;
        }

        // Guardar samples
        if (samples.length < 10) {
          samples.push({
            id: doc.id,
            fecha: d.fecha,
            descripcion: d.descripcion,
            monto: d.monto,
            monto_bs: d.monto_bs,
            monto_usd: d.monto_usd,
            monto_orig: d.monto_orig,
            banco: d.banco,
            org: d.org,
            allFields: Object.keys(d)
          });
        }
      }
    });

    res.json({
      success: true,
      stats,
      samples,
      mensaje: stats.sinMonto > 0
        ? `${stats.sinMonto} registros TDC/TDB sin montos. Requieren actualización.`
        : 'Todos los registros TDC/TDB tienen montos.'
    });

  } catch (error) {
    logger.error('[dashboardPOS] Error en diagnóstico:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

/**
 * Handler DELETE - Eliminar exclusion (restaurar registro)
 */
async function handleRestaurar(req, res) {
  const { registroId } = req.body;

  if (!registroId) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere registroId'
    });
  }

  try {
    await firestore.collection(EXCLUSIONS_COLLECTION).doc(registroId).delete();

    res.json({
      success: true,
      data: {
        id: registroId,
        mensaje: 'Exclusion eliminada. El registro volvera a aparecer en futuras consultas.'
      }
    });

  } catch (error) {
    logger.error('[dashboardPOS] Error restaurando registro:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Cloud Function HTTP entrypoint
 */
async function dashboardPOS(req, res) {
  // CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }

  // Router
  const path = req.path || '';

  // Extraer ID de conciliación de la URL si existe
  const conciliacionMatch = path.match(/^\/conciliacion\/([^\/]+)$/);
  if (conciliacionMatch) {
    req.params = { id: conciliacionMatch[1] };
  }

  // Soporte para parametro action (nuevo formato frontend)
  const action = req.query.action || req.body?.action;

  try {
    // Nuevo formato: usar action como parametro
    if (action === 'getData' || (req.method === 'GET' && (path === '' || path === '/'))) {
      await handleGetDashboard(req, res);
    } else if (action === 'diagnostico' || (req.method === 'GET' && path === '/diagnostico')) {
      await handleDiagnostico(req, res);
    } else if (action === 'conciliar' || (req.method === 'POST' && path === '/conciliar')) {
      await handleConciliar(req, res);
    } else if (req.method === 'GET' && path === '/conciliaciones') {
      await handleGetConciliaciones(req, res);
    } else if (req.method === 'POST' && path === '/excluir') {
      await handleExcluir(req, res);
    } else if (req.method === 'DELETE' && path === '/restaurar') {
      await handleRestaurar(req, res);
    } else if (req.method === 'DELETE' && conciliacionMatch) {
      await handleDeleteConciliacion(req, res);
    } else {
      res.status(404).json({
        success: false,
        error: 'Endpoint no encontrado',
        endpoints: {
          'GET /': 'Obtener dashboard POS',
          'GET /conciliaciones': 'Listar conciliaciones existentes',
          'POST /excluir': 'Excluir registro con aprendizaje',
          'POST /conciliar': 'Crear conciliacion (simple o por rango de fechas)',
          'DELETE /restaurar': 'Restaurar registro excluido',
          'DELETE /conciliacion/:id': 'Eliminar una conciliacion'
        }
      });
    }
  } catch (error) {
    logger.error('[dashboardPOS] Error no manejado:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

// Registrar funcion
functions.http('dashboardPOS', dashboardPOS);

module.exports = { dashboardPOS };
