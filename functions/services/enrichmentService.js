/**
 * Servicio de Enriquecimiento de Datos
 *
 * Combina múltiples fuentes para enriquecer información de beneficiarios:
 * 1. Knowledge Base local (instantáneo, gratis)
 * 2. SENIAT (oficial, gratis)
 * 3. Brave Search API (fallback, bajo costo)
 */

const https = require('https');
const http = require('http');
const beneficiariosService = require('./beneficiariosService');

// Configuración
const BRAVE_API_KEY = process.env.BRAVE_API_KEY || 'BSAzG56YsM1L8SmWys-JDsMIvijIjUe';
const SENIAT_TIMEOUT = 10000; // 10 segundos
const BRAVE_TIMEOUT = 15000; // 15 segundos
const BRAVE_RATE_LIMIT_MS = 1100; // 1.1 segundos entre requests (1 req/seg)

// Control de rate limit para Brave
let lastBraveRequest = 0;

/**
 * Consulta el portal SENIAT para obtener información de un RIF
 * URL: https://contribuyente.seniat.gob.ve/BuscaRif/BuscaRif.jsp
 */
async function consultarSENIAT(rif) {
  if (!rif) return null;

  // Normalizar RIF
  const rifNorm = rif.toUpperCase().replace(/[-\s]/g, '');
  const tipoRif = rifNorm[0]; // J, V, G, E, P
  const numeroRif = rifNorm.substring(1);

  return new Promise((resolve) => {
    const postData = `tipo_rif=${tipoRif}&numero_rif=${numeroRif}`;

    const options = {
      hostname: 'contribuyente.seniat.gob.ve',
      port: 443,
      path: '/BuscaRif/BuscaRif.jsp',
      method: 'POST',
      timeout: SENIAT_TIMEOUT,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postData),
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    };

    const req = https.request(options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          // Parsear respuesta HTML del SENIAT
          const resultado = parsearRespuestaSENIAT(data, rifNorm);
          resolve(resultado);
        } catch (error) {
          console.error('Error parseando SENIAT:', error.message);
          resolve(null);
        }
      });
    });

    req.on('error', (error) => {
      console.error('Error consultando SENIAT:', error.message);
      resolve(null);
    });

    req.on('timeout', () => {
      console.error('Timeout consultando SENIAT');
      req.destroy();
      resolve(null);
    });

    req.write(postData);
    req.end();
  });
}

/**
 * Parsea la respuesta HTML del SENIAT
 */
function parsearRespuestaSENIAT(html, rif) {
  if (!html) return null;

  // Buscar el nombre/razón social en la respuesta
  // El SENIAT devuelve una tabla con los datos

  // Patrón para extraer nombre
  const patronNombre = /Raz[oó]n\s*Social[^>]*>([^<]+)</i;
  const patronNombre2 = /Nombre[^>]*>([^<]+)</i;
  const patronEstado = /Estado[^>]*>([^<]+)</i;
  const patronActividad = /Actividad[^>]*>([^<]+)</i;

  let nombre = null;
  let estado = null;
  let actividad = null;

  // Intentar extraer nombre
  let match = html.match(patronNombre);
  if (match && match[1]) {
    nombre = match[1].trim();
  } else {
    match = html.match(patronNombre2);
    if (match && match[1]) {
      nombre = match[1].trim();
    }
  }

  // Extraer estado
  match = html.match(patronEstado);
  if (match && match[1]) {
    estado = match[1].trim();
  }

  // Extraer actividad
  match = html.match(patronActividad);
  if (match && match[1]) {
    actividad = match[1].trim();
  }

  // Si no encontró nombre, buscar en tabla genérica
  if (!nombre) {
    // Buscar cualquier texto que parezca un nombre de empresa después del RIF
    const patronGenerico = new RegExp(rif + '[^A-Z]*([A-Z][A-Z\\s,\\.]+(?:C\\.?A\\.?|S\\.?A\\.?|C\\.?A|COMPAÑIA|EMPRESA))', 'i');
    match = html.match(patronGenerico);
    if (match && match[1]) {
      nombre = match[1].trim();
    }
  }

  if (!nombre) {
    return null;
  }

  return {
    rif: rif,
    nombre: nombre,
    estado: estado,
    actividad: actividad,
    fuente: 'SENIAT',
    fechaConsulta: new Date().toISOString()
  };
}

/**
 * Espera el rate limit de Brave (1 request por segundo)
 */
async function waitForBraveRateLimit() {
  const now = Date.now();
  const timeSinceLastRequest = now - lastBraveRequest;

  if (timeSinceLastRequest < BRAVE_RATE_LIMIT_MS) {
    const waitTime = BRAVE_RATE_LIMIT_MS - timeSinceLastRequest;
    console.log(`Brave rate limit: esperando ${waitTime}ms`);
    await new Promise(r => setTimeout(r, waitTime));
  }

  lastBraveRequest = Date.now();
}

/**
 * Busca información usando Brave Search API
 * Rate limit: 1 request por segundo
 */
async function buscarEnBrave(query) {
  if (!BRAVE_API_KEY) {
    console.log('Brave API Key no configurada');
    return null;
  }

  // Respetar rate limit
  await waitForBraveRateLimit();

  return new Promise((resolve) => {
    const queryEncoded = encodeURIComponent(`${query} Venezuela empresa RIF`);

    const options = {
      hostname: 'api.search.brave.com',
      port: 443,
      path: `/res/v1/web/search?q=${queryEncoded}&count=5`,
      method: 'GET',
      timeout: BRAVE_TIMEOUT,
      headers: {
        'Accept': 'application/json',
        'X-Subscription-Token': BRAVE_API_KEY
      }
    };

    const req = https.request(options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          const resultado = JSON.parse(data);
          resolve(parsearRespuestaBrave(resultado, query));
        } catch (error) {
          console.error('Error parseando Brave:', error.message);
          resolve(null);
        }
      });
    });

    req.on('error', (error) => {
      console.error('Error consultando Brave:', error.message);
      resolve(null);
    });

    req.on('timeout', () => {
      console.error('Timeout consultando Brave');
      req.destroy();
      resolve(null);
    });

    req.end();
  });
}

/**
 * Parsea resultados de Brave Search
 */
function parsearRespuestaBrave(data, queryOriginal) {
  if (!data || !data.web || !data.web.results) {
    return null;
  }

  const resultados = data.web.results;
  if (resultados.length === 0) return null;

  // Analizar los primeros resultados para extraer información
  let nombreDetectado = null;
  let tipoDetectado = null;
  let descripcion = null;

  for (const resultado of resultados.slice(0, 3)) {
    const texto = `${resultado.title || ''} ${resultado.description || ''}`;

    // Buscar nombre de empresa (C.A., S.A., etc.)
    const matchEmpresa = texto.match(/([A-Z][A-Za-z\s,\.]+(?:C\.?A\.?|S\.?A\.?|COMPAÑIA|EMPRESA|COMERCIAL))/i);
    if (matchEmpresa && !nombreDetectado) {
      nombreDetectado = matchEmpresa[1].trim().toUpperCase();
    }

    // Detectar tipo de negocio
    if (/ferret|construcc|material/i.test(texto)) {
      tipoDetectado = 'FERRETERIA';
    } else if (/pintura|color|acabado/i.test(texto)) {
      tipoDetectado = 'PINTURA';
    } else if (/electric/i.test(texto)) {
      tipoDetectado = 'ELECTRICIDAD';
    } else if (/plomer/i.test(texto)) {
      tipoDetectado = 'PLOMERIA';
    }

    // Guardar descripción del primer resultado
    if (!descripcion && resultado.description) {
      descripcion = resultado.description.substring(0, 200);
    }
  }

  if (!nombreDetectado && !tipoDetectado) {
    return null;
  }

  return {
    nombre: nombreDetectado || queryOriginal.toUpperCase(),
    tipo: 'PROVEEDOR',
    subtipo: tipoDetectado || 'GENERAL',
    descripcion: descripcion,
    fuente: 'BRAVE_SEARCH',
    fechaConsulta: new Date().toISOString()
  };
}

/**
 * Enriquece información de un beneficiario usando todas las fuentes disponibles
 *
 * Flujo:
 * 1. Buscar en KB local (gratis, instantáneo)
 * 2. Si tiene RIF, consultar SENIAT (gratis, oficial)
 * 3. Si no hay resultado, usar Brave Search (bajo costo)
 * 4. Guardar en KB para futuras consultas
 */
async function enriquecerBeneficiario(descripcion, opciones = {}) {
  const {
    forzarBusqueda = false, // Buscar aunque esté en KB
    guardarEnKB = true,     // Guardar resultado en KB
    usarBrave = true,       // Usar Brave como fallback
  } = opciones;

  const resultado = {
    encontrado: false,
    fuente: null,
    datos: null,
    guardadoEnKB: false
  };

  // Extraer RIF de la descripción
  const rif = beneficiariosService.extraerRIF(descripcion);
  const nombreExtraido = extraerNombreDeBanco(descripcion);

  // 1. Buscar en KB local primero
  if (!forzarBusqueda) {
    // Por RIF
    if (rif) {
      const enKB = await beneficiariosService.buscarPorRIF(rif);
      if (enKB) {
        resultado.encontrado = true;
        resultado.fuente = 'KB_LOCAL';
        resultado.datos = enKB;
        return resultado;
      }
    }

    // Por nombre
    if (nombreExtraido) {
      const enKB = await beneficiariosService.buscarBeneficiario(nombreExtraido, 0.75);
      if (enKB) {
        resultado.encontrado = true;
        resultado.fuente = 'KB_LOCAL';
        resultado.datos = enKB;
        return resultado;
      }
    }
  }

  // 2. Consultar SENIAT si hay RIF
  if (rif) {
    console.log(`Consultando SENIAT para RIF: ${rif}`);
    const seniatData = await consultarSENIAT(rif);

    if (seniatData && seniatData.nombre) {
      resultado.encontrado = true;
      resultado.fuente = 'SENIAT';
      resultado.datos = seniatData;

      // Guardar en KB
      if (guardarEnKB) {
        try {
          const tipoDetectado = beneficiariosService.detectarTipoBeneficiario(seniatData.nombre);
          await beneficiariosService.guardarBeneficiario({
            nombre: seniatData.nombre,
            rif: rif,
            tipo: tipoDetectado.tipo,
            subtipo: tipoDetectado.subtipo,
            fuente: 'SENIAT',
            metadata: {
              estado: seniatData.estado,
              actividad: seniatData.actividad
            }
          });
          resultado.guardadoEnKB = true;
        } catch (error) {
          console.error('Error guardando en KB:', error.message);
        }
      }

      return resultado;
    }
  }

  // 3. Brave Search como fallback
  if (usarBrave && BRAVE_API_KEY && nombreExtraido) {
    console.log(`Buscando en Brave: ${nombreExtraido}`);
    const braveData = await buscarEnBrave(nombreExtraido);

    if (braveData) {
      resultado.encontrado = true;
      resultado.fuente = 'BRAVE_SEARCH';
      resultado.datos = braveData;

      // Guardar en KB
      if (guardarEnKB) {
        try {
          await beneficiariosService.guardarBeneficiario({
            nombre: braveData.nombre,
            rif: rif,
            tipo: braveData.tipo,
            subtipo: braveData.subtipo,
            fuente: 'BRAVE_SEARCH',
            metadata: {
              descripcion: braveData.descripcion
            }
          });
          resultado.guardadoEnKB = true;
        } catch (error) {
          console.error('Error guardando en KB:', error.message);
        }
      }

      return resultado;
    }
  }

  // 4. Detectar tipo automáticamente si no hay resultado
  if (nombreExtraido) {
    const tipoDetectado = beneficiariosService.detectarTipoBeneficiario(nombreExtraido);
    resultado.encontrado = true;
    resultado.fuente = 'DETECCION_LOCAL';
    resultado.datos = {
      nombre: nombreExtraido.toUpperCase(),
      rif: rif,
      tipo: tipoDetectado.tipo,
      subtipo: tipoDetectado.subtipo,
      esOrganismoPublico: tipoDetectado.esOrganismo
    };

    // Guardar en KB para aprendizaje
    if (guardarEnKB) {
      try {
        await beneficiariosService.guardarBeneficiario({
          ...resultado.datos,
          fuente: 'DETECCION_LOCAL'
        });
        resultado.guardadoEnKB = true;
      } catch (error) {
        console.error('Error guardando en KB:', error.message);
      }
    }
  }

  return resultado;
}

/**
 * Extrae nombre de beneficiario de una descripción bancaria
 * Ej: "TRF.MB 0134 J000406081 REP INDUSTRIAL" -> "REP INDUSTRIAL"
 */
function extraerNombreDeBanco(descripcion) {
  if (!descripcion) return null;

  let texto = descripcion.toUpperCase();

  // Remover prefijos comunes
  texto = texto
    .replace(/^(TRF\.?MB|TRF|TRANSF|PAGO\s*MOVIL|PM)\s*/i, '')
    .replace(/\d{4}\s*/, '') // Código de banco
    .replace(/[JVGEP]\d{8,9}\s*/i, '') // RIF
    .replace(/^\d+\s*/, '') // Números al inicio
    .trim();

  // Si quedó algo, devolverlo
  if (texto && texto.length >= 3) {
    return texto;
  }

  return null;
}

/**
 * Enriquece múltiples descripciones en batch
 */
async function enriquecerBatch(descripciones, opciones = {}) {
  const resultados = [];
  const delay = opciones.delay || 500; // Delay entre consultas externas

  for (const descripcion of descripciones) {
    const resultado = await enriquecerBeneficiario(descripcion, {
      ...opciones,
      usarBrave: opciones.usarBrave !== false
    });

    resultados.push({
      descripcion,
      ...resultado
    });

    // Delay solo si hubo consulta externa
    if (resultado.fuente !== 'KB_LOCAL' && resultado.fuente !== 'DETECCION_LOCAL') {
      await new Promise(r => setTimeout(r, delay));
    }
  }

  return resultados;
}

module.exports = {
  consultarSENIAT,
  buscarEnBrave,
  enriquecerBeneficiario,
  enriquecerBatch,
  extraerNombreDeBanco,
};
