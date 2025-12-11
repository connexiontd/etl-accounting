/**
 * Servicio de Beneficiarios Conocidos
 *
 * Maneja la base de conocimiento de beneficiarios/proveedores
 * extraídos de archivos de gastos y enriquecidos con búsquedas web.
 */

const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore();

// Colección de beneficiarios conocidos
const COLLECTION = 'beneficiarios_conocidos';

// Mapeo de códigos de categoría del sistema de gastos
const CATEGORIA_MAP = {
  'PP': { tipo: 'PROVEEDOR', subtipo: 'PAGO_PROVEEDOR', descripcion: 'Pago Proveedores' },
  'GDS': { tipo: 'GASTO', subtipo: 'SERVICIO', descripcion: 'Gastos de Servicios' },
  'GP': { tipo: 'GASTO', subtipo: 'PERSONAL', descripcion: 'Gastos Personales' },
  'GS': { tipo: 'GASTO', subtipo: 'SUMINISTRO', descripcion: 'Gastos Suministros' },
  'GV': { tipo: 'GASTO', subtipo: 'VEHICULO', descripcion: 'Gastos Vehículo' },
  'NP': { tipo: 'NOMINA', subtipo: 'PERSONAL', descripcion: 'Nómina Personal' },
  'OP': { tipo: 'IMPUESTO', subtipo: 'ORGANISMO_PUBLICO', descripcion: 'Organismo Público' },
  'DV': { tipo: 'DEVOLUCION', subtipo: 'VENTA', descripcion: 'Devolución en Venta' },
  'CP': { tipo: 'TRANSFERENCIA', subtipo: 'CAMBIO_PAGADO', descripcion: 'Cambio Pagado' },
};

// Patrones para detectar organismos públicos conocidos
const ORGANISMOS_PUBLICOS = [
  { patron: /\bSENIAT\b/i, nombre: 'SENIAT', subtipo: 'IMPUESTO_NACIONAL' },
  { patron: /\bINCES\b/i, nombre: 'INCES', subtipo: 'IMPUESTO_LABORAL' },
  { patron: /\bIVSS\b/i, nombre: 'IVSS', subtipo: 'SEGURO_SOCIAL' },
  { patron: /\bALCALDIA\b/i, nombre: 'ALCALDIA', subtipo: 'IMPUESTO_MUNICIPAL' },
  { patron: /\bLOPNA\b/i, nombre: 'LOPNA', subtipo: 'IMPUESTO_LABORAL' },
  { patron: /\bFAOV\b/i, nombre: 'FAOV', subtipo: 'IMPUESTO_VIVIENDA' },
  { patron: /\bRPE\b/i, nombre: 'RPE', subtipo: 'IMPUESTO_LABORAL' },
  { patron: /\bBANAVIH\b/i, nombre: 'BANAVIH', subtipo: 'IMPUESTO_VIVIENDA' },
];

// Patrones para detectar tipo de proveedor
const TIPOS_PROVEEDOR = [
  { patron: /PINTURA|CORIMON|QUIMICOLOR|COLOR|ACABADOS/i, subtipo: 'PINTURA' },
  { patron: /TUBO|HIERRO|METAL|ACERO|FERRET/i, subtipo: 'FERRETERIA' },
  { patron: /ELECTRIC|CABLE|LUZ/i, subtipo: 'ELECTRICIDAD' },
  { patron: /PLOMER|TUBERIA|PVC/i, subtipo: 'PLOMERIA' },
  { patron: /DISTRIB/i, subtipo: 'DISTRIBUIDOR' },
];

/**
 * Limpia valores undefined de un objeto (Firestore no los acepta)
 */
function cleanUndefined(obj) {
  if (obj === null || obj === undefined) return null;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(cleanUndefined);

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
 * Normaliza un nombre para búsqueda
 */
function normalizarNombre(nombre) {
  if (!nombre) return '';
  return nombre
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Quitar acentos
    .replace(/[^A-Z0-9\s]/g, '') // Solo letras, números y espacios
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extrae RIF de una cadena de texto
 * Formatos: J-12345678-9, J123456789, V12345678
 */
function extraerRIF(texto) {
  if (!texto) return null;

  // Patrones de RIF venezolano
  const patrones = [
    /([JVGEP])-?(\d{8,9})-?(\d)?/i,  // J-12345678-9 o J123456789
    /RIF[:\s]*([JVGEP])-?(\d{8,9})-?(\d)?/i, // RIF: J-12345678
  ];

  for (const patron of patrones) {
    const match = texto.match(patron);
    if (match) {
      const tipo = match[1].toUpperCase();
      const numero = match[2];
      const digito = match[3] || '';
      return `${tipo}${numero}${digito}`.replace(/-/g, '');
    }
  }

  return null;
}

/**
 * Detecta el tipo de beneficiario basado en su nombre
 */
function detectarTipoBeneficiario(nombre) {
  const nombreNorm = normalizarNombre(nombre);

  // Verificar si es organismo público
  for (const org of ORGANISMOS_PUBLICOS) {
    if (org.patron.test(nombreNorm)) {
      return { tipo: 'IMPUESTO', subtipo: org.subtipo, esOrganismo: true };
    }
  }

  // Verificar tipo de proveedor
  for (const tipo of TIPOS_PROVEEDOR) {
    if (tipo.patron.test(nombreNorm)) {
      return { tipo: 'PROVEEDOR', subtipo: tipo.subtipo, esOrganismo: false };
    }
  }

  return { tipo: 'PROVEEDOR', subtipo: 'GENERAL', esOrganismo: false };
}

/**
 * Calcula similitud entre dos cadenas (Levenshtein normalizado)
 */
function calcularSimilitud(str1, str2) {
  const s1 = normalizarNombre(str1);
  const s2 = normalizarNombre(str2);

  if (s1 === s2) return 1.0;
  if (!s1 || !s2) return 0;

  const len1 = s1.length;
  const len2 = s2.length;
  const maxLen = Math.max(len1, len2);

  if (maxLen === 0) return 1.0;

  // Matriz de distancia
  const matrix = Array(len1 + 1).fill(null).map(() => Array(len2 + 1).fill(0));

  for (let i = 0; i <= len1; i++) matrix[i][0] = i;
  for (let j = 0; j <= len2; j++) matrix[0][j] = j;

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = s1[i-1] === s2[j-1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i-1][j] + 1,
        matrix[i][j-1] + 1,
        matrix[i-1][j-1] + cost
      );
    }
  }

  const distancia = matrix[len1][len2];
  return 1 - (distancia / maxLen);
}

/**
 * Busca beneficiario por nombre en la KB
 * Retorna el mejor match si la similitud es >= umbral
 */
async function buscarBeneficiario(nombre, umbral = 0.7) {
  const nombreNorm = normalizarNombre(nombre);
  if (!nombreNorm || nombreNorm.length < 3) return null;

  try {
    // Buscar todos los beneficiarios activos
    const snapshot = await firestore
      .collection(COLLECTION)
      .where('activo', '==', true)
      .get();

    if (snapshot.empty) return null;

    let mejorMatch = null;
    let mejorSimilitud = 0;

    for (const doc of snapshot.docs) {
      const data = doc.data();

      // Comparar con nombre principal
      let similitud = calcularSimilitud(nombreNorm, data.nombre);

      // Comparar con aliases
      if (data.aliases && Array.isArray(data.aliases)) {
        for (const alias of data.aliases) {
          const simAlias = calcularSimilitud(nombreNorm, alias);
          if (simAlias > similitud) similitud = simAlias;
        }
      }

      // Comparar con nombre normalizado almacenado
      if (data.nombreNormalizado) {
        const simNorm = calcularSimilitud(nombreNorm, data.nombreNormalizado);
        if (simNorm > similitud) similitud = simNorm;
      }

      if (similitud > mejorSimilitud && similitud >= umbral) {
        mejorSimilitud = similitud;
        mejorMatch = { id: doc.id, ...data, similitud };
      }
    }

    return mejorMatch;
  } catch (error) {
    console.error('Error buscando beneficiario:', error);
    return null;
  }
}

/**
 * Busca beneficiario por RIF exacto
 */
async function buscarPorRIF(rif) {
  if (!rif) return null;

  const rifNorm = rif.toUpperCase().replace(/[-\s]/g, '');

  try {
    const snapshot = await firestore
      .collection(COLLECTION)
      .where('rif', '==', rifNorm)
      .where('activo', '==', true)
      .limit(1)
      .get();

    if (snapshot.empty) return null;

    const doc = snapshot.docs[0];
    return { id: doc.id, ...doc.data() };
  } catch (error) {
    console.error('Error buscando por RIF:', error);
    return null;
  }
}

/**
 * Guarda o actualiza un beneficiario en la KB
 */
async function guardarBeneficiario(beneficiario) {
  const {
    nombre,
    rif,
    categoria,      // Código: PP, GDS, GP, etc.
    tipo,           // PROVEEDOR, GASTO, NOMINA, IMPUESTO
    subtipo,        // PINTURA, FERRETERIA, SERVICIO, etc.
    fuente,         // 'ARCHIVO_GASTOS', 'SENIAT', 'WEB', 'MANUAL'
    aliases = [],
    metadata = {}
  } = beneficiario;

  if (!nombre) {
    throw new Error('El nombre es requerido');
  }

  const nombreNorm = normalizarNombre(nombre);
  const rifNorm = rif ? rif.toUpperCase().replace(/[-\s]/g, '') : null;

  // Detectar tipo si no viene especificado
  const tipoDetectado = detectarTipoBeneficiario(nombre);
  const categoriaInfo = categoria ? CATEGORIA_MAP[categoria] : null;

  const documento = cleanUndefined({
    nombre: nombre.toUpperCase().trim(),
    nombreNormalizado: nombreNorm,
    rif: rifNorm,
    categoria: categoria || null,
    tipo: tipo || categoriaInfo?.tipo || tipoDetectado.tipo,
    subtipo: subtipo || categoriaInfo?.subtipo || tipoDetectado.subtipo,
    descripcionCategoria: categoriaInfo?.descripcion || null,
    esOrganismoPublico: tipoDetectado.esOrganismo,
    aliases: [...new Set(aliases.map(a => normalizarNombre(a)))],
    fuente: fuente || 'MANUAL',
    vecesUsado: 1,
    activo: true,
    fechaCreacion: Firestore.FieldValue.serverTimestamp(),
    fechaActualizacion: Firestore.FieldValue.serverTimestamp(),
    metadata: cleanUndefined(metadata)
  });

  try {
    // Si tiene RIF, buscar si ya existe
    if (rifNorm) {
      const existente = await buscarPorRIF(rifNorm);
      if (existente) {
        // Actualizar existente
        await firestore.collection(COLLECTION).doc(existente.id).update({
          vecesUsado: Firestore.FieldValue.increment(1),
          fechaActualizacion: Firestore.FieldValue.serverTimestamp(),
          // Agregar alias si el nombre es diferente
          aliases: Firestore.FieldValue.arrayUnion(nombreNorm),
          // Actualizar metadata
          metadata: { ...existente.metadata, ...metadata }
        });
        return { id: existente.id, actualizado: true, ...existente };
      }
    }

    // Buscar por nombre similar
    const similar = await buscarBeneficiario(nombre, 0.85);
    if (similar) {
      // Actualizar existente y agregar como alias
      await firestore.collection(COLLECTION).doc(similar.id).update({
        vecesUsado: Firestore.FieldValue.increment(1),
        fechaActualizacion: Firestore.FieldValue.serverTimestamp(),
        aliases: Firestore.FieldValue.arrayUnion(nombreNorm),
        // Si tiene RIF nuevo, agregarlo
        ...(rifNorm && !similar.rif ? { rif: rifNorm } : {})
      });
      return { id: similar.id, actualizado: true, ...similar };
    }

    // Crear nuevo
    const docRef = await firestore.collection(COLLECTION).add(documento);
    return { id: docRef.id, nuevo: true, ...documento };
  } catch (error) {
    console.error('Error guardando beneficiario:', error);
    throw error;
  }
}

/**
 * Extrae beneficiarios de un array de transacciones de gastos
 * Formato esperado: { fecha, beneficiario, detalle, monto, categoria }
 */
async function extraerDeBulk(transacciones) {
  const resultados = {
    nuevos: 0,
    actualizados: 0,
    errores: 0,
    beneficiarios: []
  };

  // Agrupar por beneficiario para no duplicar
  const beneficiariosUnicos = new Map();

  for (const tx of transacciones) {
    if (!tx.beneficiario) continue;

    const key = normalizarNombre(tx.beneficiario);
    if (!key || key.length < 3) continue;

    if (!beneficiariosUnicos.has(key)) {
      const metadata = {};
      if (tx.fecha) metadata.primeraTx = tx.fecha;
      if (tx.monto !== undefined && tx.monto !== null) metadata.montoEjemplo = tx.monto;

      beneficiariosUnicos.set(key, {
        nombre: tx.beneficiario,
        categoria: tx.categoria,
        rif: extraerRIF(tx.detalle || tx.beneficiario),
        fuente: 'ARCHIVO_GASTOS',
        metadata
      });
    } else {
      // Actualizar con RIF si se encontró
      const existente = beneficiariosUnicos.get(key);
      if (!existente.rif) {
        existente.rif = extraerRIF(tx.detalle || tx.beneficiario);
      }
    }
  }

  // Guardar cada beneficiario único
  for (const [, beneficiario] of beneficiariosUnicos) {
    try {
      const resultado = await guardarBeneficiario(beneficiario);
      if (resultado.nuevo) {
        resultados.nuevos++;
      } else {
        resultados.actualizados++;
      }
      resultados.beneficiarios.push({
        nombre: beneficiario.nombre,
        categoria: beneficiario.categoria,
        ...resultado
      });
    } catch (error) {
      console.error(`Error con ${beneficiario.nombre}:`, error.message);
      resultados.errores++;
    }
  }

  return resultados;
}

/**
 * Obtiene todos los beneficiarios de la KB
 */
async function listarBeneficiarios(filtros = {}) {
  try {
    let query = firestore.collection(COLLECTION);

    // Solo aplicar filtro activo si se especifica
    if (filtros.activo !== undefined) {
      query = query.where('activo', '==', filtros.activo);
    }

    // Aplicar límite
    query = query.limit(filtros.limite || 500);

    const snapshot = await query.get();
    let results = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // Filtros adicionales en memoria (evita requerir índices compuestos)
    if (filtros.tipo) {
      results = results.filter(b => b.tipo === filtros.tipo);
    }
    if (filtros.categoria) {
      results = results.filter(b => b.categoria === filtros.categoria);
    }

    // Ordenar por vecesUsado en memoria
    results.sort((a, b) => (b.vecesUsado || 0) - (a.vecesUsado || 0));

    return results;
  } catch (error) {
    console.error('Error listando beneficiarios:', error);
    return [];
  }
}

/**
 * Elimina toda la KB de beneficiarios
 */
async function limpiarKB() {
  try {
    const snapshot = await firestore.collection(COLLECTION).get();

    const batch = firestore.batch();
    let count = 0;

    for (const doc of snapshot.docs) {
      batch.delete(doc.ref);
      count++;

      if (count >= 400) {
        await batch.commit();
        count = 0;
      }
    }

    if (count > 0) {
      await batch.commit();
    }

    return { eliminados: snapshot.size };
  } catch (error) {
    console.error('Error limpiando KB:', error);
    throw error;
  }
}

/**
 * Estadísticas de la KB
 */
async function obtenerEstadisticas() {
  try {
    const snapshot = await firestore.collection(COLLECTION).get();

    const stats = {
      total: snapshot.size,
      porTipo: {},
      porCategoria: {},
      porFuente: {},
      conRIF: 0,
      sinRIF: 0
    };

    for (const doc of snapshot.docs) {
      const data = doc.data();

      // Por tipo
      stats.porTipo[data.tipo] = (stats.porTipo[data.tipo] || 0) + 1;

      // Por categoría
      if (data.categoria) {
        stats.porCategoria[data.categoria] = (stats.porCategoria[data.categoria] || 0) + 1;
      }

      // Por fuente
      stats.porFuente[data.fuente] = (stats.porFuente[data.fuente] || 0) + 1;

      // RIF
      if (data.rif) {
        stats.conRIF++;
      } else {
        stats.sinRIF++;
      }
    }

    return stats;
  } catch (error) {
    console.error('Error obteniendo estadísticas:', error);
    return null;
  }
}

module.exports = {
  // Funciones principales
  buscarBeneficiario,
  buscarPorRIF,
  guardarBeneficiario,
  extraerDeBulk,
  listarBeneficiarios,
  limpiarKB,
  obtenerEstadisticas,

  // Utilidades
  normalizarNombre,
  extraerRIF,
  detectarTipoBeneficiario,
  calcularSimilitud,

  // Constantes
  CATEGORIA_MAP,
  ORGANISMOS_PUBLICOS,
  TIPOS_PROVEEDOR,
};
