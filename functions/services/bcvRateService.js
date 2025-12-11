/**
 * BCV Rate Service
 *
 * Servicio para obtener la tasa de cambio oficial del BCV EUR/VES
 *
 * FUENTES VÁLIDAS (únicas permitidas):
 * - Colección exchange_rates_daily en Firestore (registrada desde bcv.org.ve o calculada desde ventas)
 *
 * NO SE USAN APIs DE TERCEROS porque sus tasas difieren de la oficial del BCV.
 *
 * Estrategia de búsqueda:
 * 1. Buscar tasa exacta para la fecha solicitada
 * 2. Si no existe, buscar la tasa más reciente anterior
 * 3. Si no hay ninguna, retornar null (NO usar default)
 */

const { Firestore } = require('@google-cloud/firestore');
const logger = require('../utils/logger');

const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });
const DAILY_RATES_COLLECTION = 'exchange_rates_daily';

class BCVRateService {
  constructor() {
    // Caché en memoria para evitar múltiples queries en la misma ejecución
    this.cache = new Map();
    this.cacheTimestamp = null;
  }

  /**
   * Obtiene la tasa de cambio EUR/VES para una fecha específica
   * @param {string} fecha - Fecha en formato YYYY-MM-DD (opcional, default: hoy)
   * @returns {Object} { rate, fecha, source } o null si no hay tasa
   */
  async getRateForDate(fecha = null) {
    try {
      // Si no se especifica fecha, usar hoy (Venezuela UTC-4)
      if (!fecha) {
        const now = new Date();
        const venezuelaOffset = -4 * 60;
        const utcTime = now.getTime() + (now.getTimezoneOffset() * 60000);
        const venezuelaTime = new Date(utcTime + (venezuelaOffset * 60000));
        fecha = venezuelaTime.toISOString().split('T')[0];
      }

      // Verificar caché
      if (this.cache.has(fecha)) {
        const cached = this.cache.get(fecha);
        logger.info(`[bcvRateService] Usando tasa desde caché para ${fecha}`, { rate: cached.rate });
        return cached;
      }

      // 1. Buscar tasa exacta para la fecha
      const doc = await firestore.collection(DAILY_RATES_COLLECTION).doc(fecha).get();

      if (doc.exists) {
        const data = doc.data();

        // Verificar que no sea placeholder
        if (data.is_placeholder) {
          logger.warn(`[bcvRateService] Tasa para ${fecha} es placeholder (rate=${data.rate_promedio})`);
          // Aún así usarla pero indicar que es placeholder
        }

        const result = {
          rate: data.rate_promedio,
          fecha: data.fecha,
          source: data.source_AM || data.source_PM || 'UNKNOWN',
          is_placeholder: data.is_placeholder || false
        };

        this.cache.set(fecha, result);
        logger.info(`[bcvRateService] Tasa encontrada para ${fecha}`, { rate: result.rate, source: result.source });
        return result;
      }

      // 2. No hay tasa exacta - buscar la más reciente anterior
      logger.info(`[bcvRateService] No hay tasa para ${fecha}, buscando más reciente anterior...`);

      // Buscar las últimas 10 y filtrar en memoria (is_placeholder puede no existir)
      const snapshot = await firestore.collection(DAILY_RATES_COLLECTION)
        .where('fecha', '<', fecha)
        .orderBy('fecha', 'desc')
        .limit(10)
        .get();

      if (!snapshot.empty) {
        // Buscar la primera que no sea placeholder
        let data = null;
        for (const doc of snapshot.docs) {
          const docData = doc.data();
          if (!docData.is_placeholder) {
            data = docData;
            break;
          }
        }

        // Si todas son placeholder, usar la más reciente de todas formas
        if (!data) {
          data = snapshot.docs[0].data();
        }

        const result = {
          rate: data.rate_promedio,
          fecha: data.fecha,
          source: data.source_AM || data.source_PM || 'UNKNOWN',
          is_fallback: true,
          is_placeholder: data.is_placeholder || false,
          fecha_solicitada: fecha
        };

        // Cachear con la fecha original para evitar queries repetidas
        this.cache.set(fecha, result);
        logger.warn(`[bcvRateService] Usando tasa de ${data.fecha} para ${fecha}`, { rate: result.rate });
        return result;
      }

      // 3. No hay ninguna tasa - retornar null
      logger.error(`[bcvRateService] No hay tasa registrada para ${fecha} ni anteriores`);
      return null;

    } catch (error) {
      logger.error(`[bcvRateService] Error obteniendo tasa para ${fecha}:`, error);
      return null;
    }
  }

  /**
   * Obtiene la última tasa registrada (para compatibilidad con código existente)
   * @returns {number} La tasa o null si no hay ninguna
   */
  async getExchangeRate() {
    try {
      // Buscar en exchange_rates/latest primero
      const latestDoc = await firestore.collection('exchange_rates').doc('latest').get();

      if (latestDoc.exists) {
        const data = latestDoc.data();
        logger.info(`[bcvRateService] Última tasa: ${data.rate} (${data.fecha})`, { source: data.source });
        return data.rate;
      }

      // Si no hay latest, buscar la más reciente en daily
      const snapshot = await firestore.collection(DAILY_RATES_COLLECTION)
        .orderBy('fecha', 'desc')
        .limit(10)
        .get();

      if (!snapshot.empty) {
        // Buscar la primera que no sea placeholder
        for (const doc of snapshot.docs) {
          const data = doc.data();
          if (!data.is_placeholder) {
            logger.info(`[bcvRateService] Usando tasa más reciente: ${data.rate_promedio} (${data.fecha})`);
            return data.rate_promedio;
          }
        }
        // Si todas son placeholder, usar la más reciente
        const data = snapshot.docs[0].data();
        logger.warn(`[bcvRateService] Solo hay placeholders, usando: ${data.rate_promedio} (${data.fecha})`);
        return data.rate_promedio;
      }

      logger.error('[bcvRateService] No hay ninguna tasa registrada en el sistema');
      return null;

    } catch (error) {
      logger.error('[bcvRateService] Error obteniendo última tasa:', error);
      return null;
    }
  }

  /**
   * Obtiene tasas para un rango de fechas
   * @param {string} desde - Fecha inicio YYYY-MM-DD
   * @param {string} hasta - Fecha fin YYYY-MM-DD
   * @returns {Map} Mapa de fecha -> { rate, source }
   */
  async getRatesForRange(desde, hasta) {
    try {
      const rates = new Map();

      const snapshot = await firestore.collection(DAILY_RATES_COLLECTION)
        .where('fecha', '>=', desde)
        .where('fecha', '<=', hasta)
        .orderBy('fecha', 'asc')
        .get();

      snapshot.forEach(doc => {
        const data = doc.data();
        rates.set(data.fecha, {
          rate: data.rate_promedio,
          source: data.source_AM || data.source_PM,
          is_placeholder: data.is_placeholder || false
        });
      });

      logger.info(`[bcvRateService] Obtenidas ${rates.size} tasas para rango ${desde} a ${hasta}`);
      return rates;

    } catch (error) {
      logger.error(`[bcvRateService] Error obteniendo tasas para rango:`, error);
      return new Map();
    }
  }

  /**
   * Verifica qué fechas no tienen tasa registrada en un rango
   * @returns {Array} Lista de fechas sin tasa
   */
  async getMissingRates(desde, hasta) {
    try {
      const existingRates = await this.getRatesForRange(desde, hasta);
      const missing = [];

      let current = new Date(desde);
      const end = new Date(hasta);

      while (current <= end) {
        const fecha = current.toISOString().split('T')[0];
        if (!existingRates.has(fecha)) {
          missing.push(fecha);
        } else if (existingRates.get(fecha).is_placeholder) {
          missing.push(fecha + ' (placeholder)');
        }
        current.setDate(current.getDate() + 1);
      }

      return missing;

    } catch (error) {
      logger.error('[bcvRateService] Error verificando tasas faltantes:', error);
      return [];
    }
  }

  /**
   * Limpia el caché en memoria
   */
  clearCache() {
    this.cache.clear();
    this.cacheTimestamp = null;
  }
}

module.exports = new BCVRateService();
