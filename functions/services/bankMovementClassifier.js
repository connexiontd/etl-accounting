/**
 * Bank Movement Classifier Service
 * Clasifica movimientos bancarios usando múltiples estrategias:
 * 1. Regex (TDC, TDB, TMD, comisiones)
 * 2. Knowledge Base (Levenshtein similarity)
 * 3. Claude AI (fallback)
 *
 * También extrae banco y titular del nombre del archivo
 */

const { Firestore } = require('@google-cloud/firestore');
const Anthropic = require('@anthropic-ai/sdk');
const logger = require('../utils/logger');
const beneficiariosService = require('./beneficiariosService');

class BankMovementClassifier {
  constructor() {
    this.firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });
    this.anthropic = null;
    this.kbCache = null;
    this.kbCacheTimestamp = null;
    this.KB_CACHE_TTL = 5 * 60 * 1000; // 5 minutos

    // Tipos de clasificación
    this.TIPOS = {
      POS: 'POS',
      TRANSFERENCIA: 'TRANSFERENCIA',
      COMISION: 'COMISION',
      GASTO: 'GASTO',
      MOV_INTERNO: 'MOV_INTERNO',
      DESCONOCIDO: 'DESCONOCIDO'
    };

    // Subtipos para POS
    this.SUBTIPOS_POS = {
      TDC: 'TDC',        // Tarjeta de Crédito
      TDB: 'TDB',        // Tarjeta de Débito
      TMD: 'TMD'         // Terminal Deposit
    };

    // Patrones regex para clasificación rápida
    // IMPORTANTE: El orden de evaluación importa - los más específicos primero
    this.patterns = {
      // POS patterns (alta prioridad - muy específicos)
      TDC: /^TDC\s+(\d+)\s+L\.(\d+)/i,
      TDB: /^TDB\s+CAPIT\.\s*(\d+)\s+L\.(\d+)/i,
      TMD: /^TMD\s+(\d+)\s+L\.(\d+)/i,

      // Comisiones - DETECTAR ANTES de transferencias/pagos
      // "Com." al inicio indica comisión (ej: "Com. Banesco Pago Movil")
      COMISION_PREFIJO: /^COM\.\s/i,
      COMISION_POS: /SERV\s+MTTO\.\s*POS|COMISION\s+POS|IVA\s+COMISION\s+POS|CARGO\s+POS/i,
      COMISION_BANCARIA: /COMISION|IVA\s+COMISION|SERVICIO\s+MTTO|IGTF|ITF|CARGO\s+C\/CTA/i,

      // Transferencias (después de comisiones)
      TRANSFERENCIA: /^(TRF|TRANS|TRANSFERENCIA)\s/i,
      PAGO_MOVIL: /PAGO\s*MOVIL|P2P|C2P/i,

      // Movimientos internos
      MOV_INTERNO: /TRASPASO|ABONO\s+INTERNO|DEBITO\s+INTERNO/i
    };

    // Mapeo de bancos conocidos
    this.bancosConocidos = {
      'banesco': 'Banesco',
      'bancrecer': 'Bancrecer',
      'mercantil': 'Mercantil',
      'provincial': 'Provincial',
      'venezuela': 'Venezuela',
      'exterior': 'Exterior',
      'bod': 'BOD',
      'bnc': 'BNC',
      'bicentenario': 'Bicentenario',
      'banplus': 'Banplus',
      'bancamiga': 'Bancamiga',
      'activo': 'Activo',
      'caroni': 'Caroní',
      'fondo comun': 'Fondo Común',
      'sofitasa': 'Sofitasa'
    };

    // Titulares conocidos (tiendas y personas)
    this.titularesConocidos = {
      // Tiendas
      'empresa': 'F.Plastic',
      'ferreplus': 'Ferreplus',
      'plastifer': 'Plastifer',
      'pinconorte': 'P.Norte',
      'pnorte': 'P.Norte',
      'p.norte': 'P.Norte',
      'pinco norte': 'P.Norte',
      // Personas (cuentas globales)
      'alfredo': 'Alfredo',
      'silvia': 'Silvia'
    };
  }

  /**
   * Inicializa cliente Anthropic
   */
  initializeAnthropic() {
    if (!this.anthropic) {
      const apiKey = process.env.ANTHROPIC_API_KEY || 'process.env.CLAUDE_API_KEY';
      this.anthropic = new Anthropic({ apiKey });
    }
    return this.anthropic;
  }

  /**
   * Clasifica un movimiento bancario
   * @param {Object} movimiento - { descripcion, monto, fecha, banco, archivo }
   * @returns {Object} clasificacion
   *
   * ORDEN DE PRIORIDAD:
   * 1. Knowledge Base (clasificaciones manuales - máxima prioridad)
   * 2. Regex (patrones conocidos)
   * 3. Claude AI (fallback)
   *
   * La DESCRIPCIÓN determina el TIPO, el MONTO solo afecta el SUBTIPO
   */
  async clasificar(movimiento) {
    const desc = (movimiento.descripcion || '').toUpperCase().trim();
    const monto = parseFloat(movimiento.monto_bs) || parseFloat(movimiento.monto_orig) || parseFloat(movimiento.monto) || 0;
    const esIngreso = monto > 0;

    // Paso 1: Knowledge Base PRIMERO (clasificaciones manuales tienen prioridad)
    const kbResult = await this.buscarEnKB(desc);
    if (kbResult && kbResult.confianza >= 0.80) {
      // Incrementar uso del patrón
      this.incrementarUsoPatron(kbResult.id);

      return {
        tipo: kbResult.tipo,
        subtipo: kbResult.subtipo,
        banco_detectado: kbResult.banco,
        confianza: kbResult.confianza,
        es_pos: kbResult.tipo === this.TIPOS.POS,
        metodo: 'KB',
        patron_id: kbResult.id,
        fecha_clasificacion: new Date().toISOString()
      };
    }

    // Paso 2: Regex - la descripción determina el tipo, monto afecta subtipo
    const regexResult = this.clasificarConRegex(desc, esIngreso);
    if (regexResult.tipo !== this.TIPOS.DESCONOCIDO) {
      // Enriquecer con beneficiarios si es TRANSFERENCIA/GASTO y es egreso
      const enrichedResult = await this.enriquecerConBeneficiario(desc, regexResult, esIngreso);
      return {
        ...enrichedResult,
        metodo: 'REGEX',
        fecha_clasificacion: new Date().toISOString()
      };
    }

    // Paso 3: Claude AI (fallback)
    const iaResult = await this.clasificarConIA(desc, monto);

    // Si confianza alta, aprender patrón
    if (iaResult.confianza >= 0.90) {
      await this.aprenderPatron(desc, iaResult);
    }

    // Enriquecer con beneficiarios si es TRANSFERENCIA/GASTO y es egreso
    const enrichedIaResult = await this.enriquecerConBeneficiario(desc, iaResult, esIngreso);

    return {
      ...enrichedIaResult,
      metodo: 'IA',
      fecha_clasificacion: new Date().toISOString()
    };
  }

  /**
   * Enriquece la clasificación con información de beneficiarios
   * Solo para egresos (TRANSFERENCIA/GASTO) - busca en KB de beneficiarios
   */
  async enriquecerConBeneficiario(descripcion, clasificacion, esIngreso) {
    // Solo enriquecer egresos que son transferencias o gastos
    if (esIngreso) return clasificacion;
    if (clasificacion.tipo !== this.TIPOS.TRANSFERENCIA && clasificacion.tipo !== this.TIPOS.GASTO) {
      return clasificacion;
    }

    try {
      // Extraer nombre del beneficiario de la descripción
      const nombreBeneficiario = this.extraerNombreBeneficiario(descripcion);
      if (!nombreBeneficiario || nombreBeneficiario.length < 3) {
        return clasificacion;
      }

      // Buscar en KB de beneficiarios
      const beneficiario = await beneficiariosService.buscarBeneficiario(nombreBeneficiario, 0.70);

      if (beneficiario) {
        logger.info(`Beneficiario encontrado: ${beneficiario.nombre} (${beneficiario.tipo})`);

        // Mejorar la clasificación con info del beneficiario
        return {
          ...clasificacion,
          tipo: beneficiario.tipo === 'IMPUESTO' ? 'GASTO' : clasificacion.tipo,
          subtipo: beneficiario.subtipo || clasificacion.subtipo,
          beneficiario: {
            id: beneficiario.id,
            nombre: beneficiario.nombre,
            rif: beneficiario.rif,
            tipo: beneficiario.tipo,
            categoria: beneficiario.categoria,
            similitud: beneficiario.similitud
          }
        };
      }

      // Si no encontró, extraer RIF y buscar por RIF
      const rif = beneficiariosService.extraerRIF(descripcion);
      if (rif) {
        const beneficiarioPorRif = await beneficiariosService.buscarPorRIF(rif);
        if (beneficiarioPorRif) {
          logger.info(`Beneficiario encontrado por RIF: ${beneficiarioPorRif.nombre}`);
          return {
            ...clasificacion,
            tipo: beneficiarioPorRif.tipo === 'IMPUESTO' ? 'GASTO' : clasificacion.tipo,
            subtipo: beneficiarioPorRif.subtipo || clasificacion.subtipo,
            beneficiario: {
              id: beneficiarioPorRif.id,
              nombre: beneficiarioPorRif.nombre,
              rif: rif,
              tipo: beneficiarioPorRif.tipo,
              categoria: beneficiarioPorRif.categoria
            }
          };
        }
      }

      return clasificacion;
    } catch (error) {
      logger.error('Error enriqueciendo con beneficiario', error);
      return clasificacion;
    }
  }

  /**
   * Extrae el nombre del beneficiario de una descripción bancaria
   * Ej: "TRF.MB 0134 J000406081 REP INDUSTRIAL" -> "REP INDUSTRIAL"
   */
  extraerNombreBeneficiario(descripcion) {
    if (!descripcion) return null;

    let texto = descripcion.toUpperCase();

    // Remover prefijos comunes
    texto = texto
      .replace(/^(TRF\.?MB|TRF|TRANSF|PAGO\s*MOVIL|PM|TRANS)\s*/i, '')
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
   * Incrementa el contador de uso de un patrón
   */
  async incrementarUsoPatron(patronId) {
    try {
      const { FieldValue } = require('@google-cloud/firestore');
      await this.firestore.collection('bank_classification_kb').doc(patronId).update({
        veces_usado: FieldValue.increment(1),
        ultima_vez: new Date().toISOString()
      });
    } catch (error) {
      // Silently fail - no es crítico
    }
  }

  /**
   * Clasificación rápida con regex
   * @param {string} descripcion - Descripción del movimiento
   * @param {boolean} esIngreso - true si monto > 0 (crédito), false si monto < 0 (débito)
   *
   * ORDEN DE PRIORIDAD (la descripción determina el tipo):
   * 1. POS (TDC, TDB, TMD) - muy específicos
   * 2. Comisiones ("Com.", "COMISION", etc.) - ANTES de Pago Móvil
   * 3. Transferencias (TRF, TRANS)
   * 4. Pago Móvil - siempre es TRANSFERENCIA, monto determina ENVIADO/RECIBIDO
   * 5. Movimientos internos
   */
  clasificarConRegex(descripcion, esIngreso = true) {
    // === 1. POS patterns (alta prioridad - muy específicos) ===

    // TDC - Punto de venta (siempre es ingreso/cobro)
    if (this.patterns.TDC.test(descripcion)) {
      return {
        tipo: this.TIPOS.POS,
        subtipo: this.SUBTIPOS_POS.TDC,
        confianza: 0.98,
        es_pos: true,
        razonamiento: 'Patrón TDC detectado (cobro con tarjeta de crédito)'
      };
    }

    // TDB - Punto de venta (siempre es ingreso/cobro)
    if (this.patterns.TDB.test(descripcion)) {
      return {
        tipo: this.TIPOS.POS,
        subtipo: this.SUBTIPOS_POS.TDB,
        confianza: 0.98,
        es_pos: true,
        razonamiento: 'Patrón TDB detectado (cobro con tarjeta de débito)'
      };
    }

    // TMD - Punto de venta (siempre es ingreso/cobro)
    if (this.patterns.TMD.test(descripcion)) {
      return {
        tipo: this.TIPOS.POS,
        subtipo: this.SUBTIPOS_POS.TMD,
        confianza: 0.98,
        es_pos: true,
        razonamiento: 'Patrón TMD detectado (depósito en terminal)'
      };
    }

    // === 2. COMISIONES - Detectar ANTES de Pago Móvil ===
    // "Com." al inicio indica comisión (ej: "Com. Banesco Pago Movil")
    if (this.patterns.COMISION_PREFIJO.test(descripcion)) {
      return {
        tipo: this.TIPOS.COMISION,
        subtipo: 'BANCARIA',
        confianza: 0.95,
        es_pos: false,
        razonamiento: 'Comisión detectada por prefijo "Com." (cargo bancario)'
      };
    }

    // Comisión POS (siempre es egreso)
    if (this.patterns.COMISION_POS.test(descripcion)) {
      return {
        tipo: this.TIPOS.COMISION,
        subtipo: 'POS',
        confianza: 0.95,
        es_pos: false,
        razonamiento: 'Comisión POS detectada (cargo bancario)'
      };
    }

    // Comisión bancaria general (siempre es egreso)
    if (this.patterns.COMISION_BANCARIA.test(descripcion)) {
      return {
        tipo: this.TIPOS.COMISION,
        subtipo: 'BANCARIA',
        confianza: 0.90,
        es_pos: false,
        razonamiento: 'Comisión bancaria detectada (cargo bancario)'
      };
    }

    // === 3. TRANSFERENCIAS ===
    // TRF, TRANS al inicio
    if (this.patterns.TRANSFERENCIA.test(descripcion)) {
      const subtipo = esIngreso ? 'RECIBIDA' : 'ENVIADA';
      return {
        tipo: this.TIPOS.TRANSFERENCIA,
        subtipo: subtipo,
        confianza: 0.90,
        es_pos: false,
        razonamiento: `Transferencia ${subtipo.toLowerCase()} (monto ${esIngreso ? 'positivo' : 'negativo'})`
      };
    }

    // === 4. PAGO MÓVIL - Siempre es TRANSFERENCIA ===
    // El monto determina si es ENVIADO (negativo) o RECIBIDO (positivo)
    if (this.patterns.PAGO_MOVIL.test(descripcion)) {
      const subtipo = esIngreso ? 'PAGO_MOVIL_RECIBIDO' : 'PAGO_MOVIL_ENVIADO';
      return {
        tipo: this.TIPOS.TRANSFERENCIA,
        subtipo: subtipo,
        confianza: 0.92,
        es_pos: false,
        razonamiento: `Pago móvil ${esIngreso ? 'recibido (cobro)' : 'enviado (pago)'}`
      };
    }

    // === 5. MOVIMIENTOS INTERNOS ===
    if (this.patterns.MOV_INTERNO.test(descripcion)) {
      return {
        tipo: this.TIPOS.MOV_INTERNO,
        subtipo: esIngreso ? 'ENTRADA' : 'SALIDA',
        confianza: 0.88,
        es_pos: false,
        razonamiento: `Movimiento interno (${esIngreso ? 'entrada' : 'salida'})`
      };
    }

    // No clasificado con regex
    return {
      tipo: this.TIPOS.DESCONOCIDO,
      subtipo: null,
      confianza: 0,
      es_pos: false,
      razonamiento: 'No coincide con patrones conocidos'
    };
  }

  /**
   * Busca en Knowledge Base (Firestore)
   */
  async buscarEnKB(descripcion) {
    try {
      const patterns = await this.cargarKB();
      if (patterns.length === 0) return null;

      const descNorm = this.normalizar(descripcion);
      let mejorMatch = null;
      let mejorSimilitud = 0;

      for (const pattern of patterns) {
        const patternNorm = this.normalizar(pattern.patron);
        const similitud = this.calcularSimilitud(descNorm, patternNorm);

        if (similitud > mejorSimilitud) {
          mejorSimilitud = similitud;
          mejorMatch = pattern;
        }

        // Match perfecto
        if (similitud >= 0.95) break;
      }

      if (mejorMatch && mejorSimilitud >= 0.85) {
        return {
          ...mejorMatch,
          confianza: mejorSimilitud
        };
      }

      return null;
    } catch (error) {
      logger.error('Error buscando en KB', error);
      return null;
    }
  }

  /**
   * Carga Knowledge Base con cache
   */
  async cargarKB(forceRefresh = false) {
    const now = Date.now();

    if (!forceRefresh && this.kbCache &&
        this.kbCacheTimestamp &&
        (now - this.kbCacheTimestamp) < this.KB_CACHE_TTL) {
      return this.kbCache;
    }

    try {
      const snapshot = await this.firestore
        .collection('bank_classification_kb')
        .where('activo', '==', true)
        .get();

      const patterns = [];
      snapshot.forEach(doc => {
        patterns.push({ id: doc.id, ...doc.data() });
      });

      this.kbCache = patterns;
      this.kbCacheTimestamp = now;

      logger.info(`KB cargada: ${patterns.length} patrones`);
      return patterns;
    } catch (error) {
      logger.error('Error cargando KB', error);
      return this.kbCache || [];
    }
  }

  /**
   * Clasificación con Claude AI (Haiku para rapidez)
   */
  async clasificarConIA(descripcion, monto) {
    try {
      this.initializeAnthropic();

      const esIngreso = monto > 0;
      const tipoMonto = esIngreso ? 'INGRESO/CRÉDITO (monto positivo)' : 'EGRESO/DÉBITO (monto negativo)';

      const prompt = `Analiza este movimiento bancario venezolano y clasifícalo.

MOVIMIENTO:
- Descripción: ${descripcion}
- Monto: ${monto} Bs
- Tipo: ${tipoMonto}

REGLAS DE CLASIFICACIÓN (la DESCRIPCIÓN determina el TIPO, el MONTO solo el SUBTIPO):

1. Si empieza con "Com." o contiene "COMISION" → COMISION (sin importar monto)
2. Si es PAGO MOVIL → siempre TRANSFERENCIA (monto determina ENVIADO/RECIBIDO)
3. Si es TRF/TRANS → TRANSFERENCIA (monto determina ENVIADO/RECIBIDO)
4. Si es TDC/TDB/TMD → POS

CATEGORÍAS:
- POS: Puntos de venta (TDC, TDB, TMD) - cobros con tarjeta
- TRANSFERENCIA: TRF, PAGO MOVIL, P2P - movimientos entre cuentas
  * Monto positivo → subtipo RECIBIDA o PAGO_MOVIL_RECIBIDO
  * Monto negativo → subtipo ENVIADA o PAGO_MOVIL_ENVIADO
- COMISION: "Com.", COMISION, IVA, SERV MTTO, CARGO - cargos bancarios
- GASTO: Pagos a proveedores/servicios que NO son pago móvil
- MOV_INTERNO: Traspasos entre cuentas propias
- DESCONOCIDO: No se puede determinar

SUBTIPOS:
- POS: TDC, TDB, TMD
- TRANSFERENCIA: ENVIADA, RECIBIDA, PAGO_MOVIL_ENVIADO, PAGO_MOVIL_RECIBIDO
- COMISION: POS, BANCARIA, IGTF
- GASTO: SERVICIO, PROVEEDOR

Responde SOLO con JSON:
{
  "tipo": "POS|TRANSFERENCIA|COMISION|GASTO|MOV_INTERNO|DESCONOCIDO",
  "subtipo": "string o null",
  "confianza": 0.0-1.0,
  "es_pos": true/false,
  "razonamiento": "explicación breve"
}`;

      const response = await this.anthropic.messages.create({
        model: 'claude-3-haiku-20240307', // Haiku es más rápido y barato
        max_tokens: 500,
        temperature: 0.1,
        messages: [{ role: 'user', content: prompt }]
      });

      const responseText = response.content[0].text;
      let result;

      // Parsear respuesta
      try {
        const cleanText = responseText.replace(/```json\s*|\s*```/g, '').trim();
        result = JSON.parse(cleanText);
      } catch (e) {
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          result = JSON.parse(jsonMatch[0]);
        } else {
          throw new Error('No se pudo parsear respuesta de IA');
        }
      }

      return {
        tipo: result.tipo || this.TIPOS.DESCONOCIDO,
        subtipo: result.subtipo || null,
        confianza: parseFloat(result.confianza) || 0.5,
        es_pos: result.es_pos === true,
        razonamiento: result.razonamiento || 'Clasificado por IA'
      };

    } catch (error) {
      logger.error('Error clasificando con IA', error);
      return {
        tipo: this.TIPOS.DESCONOCIDO,
        subtipo: null,
        confianza: 0,
        es_pos: false,
        razonamiento: `Error IA: ${error.message}`
      };
    }
  }

  /**
   * Aprende un nuevo patrón y lo guarda en KB
   */
  async aprenderPatron(descripcion, clasificacion) {
    try {
      // Extraer patrón (primeras palabras significativas)
      const palabras = descripcion.split(/\s+/).filter(w => w.length > 2);
      const patron = palabras.slice(0, 4).join(' ');

      if (!patron) return;

      // Verificar si ya existe un patrón similar
      const existente = await this.buscarEnKB(patron);
      if (existente && existente.confianza >= 0.90) {
        // Incrementar uso
        await this.firestore.collection('bank_classification_kb').doc(existente.id).update({
          veces_usado: Firestore.FieldValue.increment(1),
          ultima_vez: new Date().toISOString()
        });
        return;
      }

      // Crear nuevo patrón
      await this.firestore.collection('bank_classification_kb').add({
        patron: patron,
        tipo: clasificacion.tipo,
        subtipo: clasificacion.subtipo,
        confianza: Math.round(clasificacion.confianza * 100),
        es_pos: clasificacion.es_pos,
        veces_usado: 1,
        activo: true,
        creado_por: 'IA',
        fecha_creacion: new Date().toISOString(),
        ultima_vez: new Date().toISOString()
      });

      logger.info(`Nuevo patrón aprendido: ${patron} -> ${clasificacion.tipo}`);

      // Invalidar cache
      this.kbCache = null;

    } catch (error) {
      logger.error('Error aprendiendo patrón', error);
    }
  }

  /**
   * Extrae banco y titular del nombre del archivo
   * @param {string} filename - Nombre del archivo
   * @returns {Object} { banco, titular }
   */
  extraerInfoArchivo(filename) {
    if (!filename) return { banco: null, titular: null };

    const filenameNorm = filename.toLowerCase();
    let banco = null;
    let titular = null;

    // Buscar banco
    for (const [key, value] of Object.entries(this.bancosConocidos)) {
      if (filenameNorm.includes(key)) {
        banco = value;
        break;
      }
    }

    // Buscar titular
    for (const [key, value] of Object.entries(this.titularesConocidos)) {
      if (filenameNorm.includes(key)) {
        titular = value;
        break;
      }
    }

    // Patrones comunes en nombres de archivo
    // Ej: "Banesco_Ferreplastic_Nov2024.pdf"
    const parts = filename.split(/[_\-\s\.]+/);
    for (const part of parts) {
      const partLower = part.toLowerCase();
      if (!banco) {
        for (const [key, value] of Object.entries(this.bancosConocidos)) {
          if (partLower === key || partLower.startsWith(key)) {
            banco = value;
            break;
          }
        }
      }
      if (!titular) {
        for (const [key, value] of Object.entries(this.titularesConocidos)) {
          if (partLower === key || partLower.startsWith(key)) {
            titular = value;
            break;
          }
        }
      }
    }

    return { banco, titular };
  }

  /**
   * Normaliza texto para comparación
   */
  normalizar(texto) {
    if (!texto) return '';
    return texto
      .toString()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Sin acentos
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Calcula similitud entre dos strings (Levenshtein + palabras comunes)
   */
  calcularSimilitud(str1, str2) {
    if (str1 === str2) return 1.0;
    if (!str1 || !str2) return 0.0;

    // Contención
    if (str1.includes(str2) || str2.includes(str1)) {
      const minLen = Math.min(str1.length, str2.length);
      const maxLen = Math.max(str1.length, str2.length);
      return 0.85 + (0.15 * minLen / maxLen);
    }

    // Palabras comunes
    const words1 = str1.split(/\s+/).filter(w => w.length > 0);
    const words2 = str2.split(/\s+/).filter(w => w.length > 0);
    const words2Set = new Set(words2);

    let commonWords = 0;
    for (const word of words1) {
      if (words2Set.has(word)) commonWords++;
    }

    const wordSimilarity = commonWords / Math.max(words1.length, words2.length);

    // Levenshtein
    const distance = this.levenshtein(str1, str2);
    const maxLen = Math.max(str1.length, str2.length);
    const levenshteinSim = 1 - (distance / maxLen);

    return Math.max(wordSimilarity, levenshteinSim);
  }

  /**
   * Distancia de Levenshtein
   */
  levenshtein(str1, str2) {
    const len1 = str1.length;
    const len2 = str2.length;
    const matrix = [];

    for (let i = 0; i <= len1; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= len2; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= len1; i++) {
      for (let j = 1; j <= len2; j++) {
        if (str1[i - 1] === str2[j - 1]) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }

    return matrix[len1][len2];
  }

  /**
   * Obtiene diagnóstico detallado de un movimiento
   */
  async diagnosticar(movimiento) {
    const desc = (movimiento.descripcion || '').toUpperCase().trim();

    // Regex analysis
    const regexResult = this.clasificarConRegex(desc);

    // KB search
    const kbResult = await this.buscarEnKB(desc);

    // Pattern matching details
    const patternMatches = {};
    for (const [name, regex] of Object.entries(this.patterns)) {
      patternMatches[name] = regex.test(desc);
    }

    return {
      descripcion: desc,
      regex: {
        resultado: regexResult,
        patrones: patternMatches
      },
      knowledgeBase: {
        encontrado: !!kbResult,
        patron: kbResult ? kbResult.patron : null,
        similitud: kbResult ? kbResult.confianza : 0
      },
      clasificacionFinal: movimiento.clasificacion || null,
      recomendacion: this.generarRecomendacion(regexResult, kbResult)
    };
  }

  /**
   * Genera recomendación de acción
   */
  generarRecomendacion(regexResult, kbResult) {
    if (regexResult.tipo !== this.TIPOS.DESCONOCIDO) {
      return `Clasificado por regex con ${(regexResult.confianza * 100).toFixed(0)}% confianza. No requiere acción.`;
    }

    if (kbResult && kbResult.confianza >= 0.85) {
      return `Clasificado por KB (patrón: ${kbResult.patron}). Verificar si es correcto.`;
    }

    if (kbResult && kbResult.confianza >= 0.70) {
      return `Match parcial en KB (${(kbResult.confianza * 100).toFixed(0)}%). Considerar reclasificar manualmente.`;
    }

    return 'No hay patrón conocido. Clasificar manualmente para mejorar el sistema.';
  }

  /**
   * Reclasifica manualmente y aprende
   */
  async reclasificarManual(movimientoId, nuevaClasificacion) {
    try {
      // Actualizar movimiento en Firestore
      await this.firestore.collection('banco').doc(movimientoId).update({
        clasificacion: {
          tipo: nuevaClasificacion.tipo,
          subtipo: nuevaClasificacion.subtipo || null,
          confianza: 1.0,
          metodo: 'MANUAL',
          fecha_clasificacion: new Date().toISOString()
        },
        es_pos: nuevaClasificacion.tipo === this.TIPOS.POS,
        requiere_revision: false
      });

      // Obtener descripción para aprender
      const doc = await this.firestore.collection('banco').doc(movimientoId).get();
      if (doc.exists) {
        const descripcion = doc.data().descripcion || '';

        // Aprender patrón con confianza máxima
        await this.aprenderPatron(descripcion, {
          ...nuevaClasificacion,
          confianza: 1.0
        });
      }

      return { success: true };
    } catch (error) {
      logger.error('Error reclasificando', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Obtiene estadísticas de clasificación
   */
  async getEstadisticas() {
    const snapshot = await this.firestore.collection('banco').get();

    const stats = {
      total: 0,
      porTipo: {},
      porMetodo: {},
      sinClasificar: 0,
      requiereRevision: 0
    };

    snapshot.forEach(doc => {
      const data = doc.data();
      stats.total++;

      const clasificacion = data.clasificacion;
      if (!clasificacion || !clasificacion.tipo) {
        stats.sinClasificar++;
      } else {
        stats.porTipo[clasificacion.tipo] = (stats.porTipo[clasificacion.tipo] || 0) + 1;
        stats.porMetodo[clasificacion.metodo] = (stats.porMetodo[clasificacion.metodo] || 0) + 1;
      }

      if (data.requiere_revision) {
        stats.requiereRevision++;
      }
    });

    return stats;
  }
}

module.exports = new BankMovementClassifier();
