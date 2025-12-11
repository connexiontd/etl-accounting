/**
 * BCV Rate Recorder
 *
 * Registra la tasa EUR/VES del BCV dos veces al día:
 * - 9:00 AM Venezuela (13:00 UTC)
 * - 4:30 PM Venezuela (20:30 UTC)
 *
 * FUENTES VÁLIDAS (únicas permitidas):
 * - MANUAL_BCV: Tasa ingresada manualmente desde bcv.org.ve
 * - CALCULADO_VENTAS: Calculada como monto_bs / monto_usd de ventas
 *
 * NO SE USAN APIs DE TERCEROS porque sus tasas difieren de la oficial del BCV.
 *
 * Colecciones Firestore:
 * - exchange_rates_daily: Tasa por día
 * - exchange_rates_history: Historial AM/PM
 * - exchange_rates/latest: Última tasa registrada
 */

const { Firestore } = require('@google-cloud/firestore');
const logger = require('./utils/logger');

const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

/**
 * Calcula la tasa desde las ventas del día
 * Fórmula: monto_bs / monto_usd = tasa
 */
async function calcularTasaDesdeVentas(fecha) {
  try {
    const snapshot = await firestore.collection('venta')
      .where('fecha', '==', fecha)
      .get();

    if (snapshot.empty) {
      logger.info(`[bcvRateRecorder] No hay ventas para ${fecha}`);
      return null;
    }

    let sumBs = 0;
    let sumUsd = 0;
    let count = 0;

    snapshot.forEach(doc => {
      const data = doc.data();
      const montoBs = parseFloat(data.monto_bs || 0);
      const montoUsd = parseFloat(data.monto_usd || 0);

      // Solo usar si ambos montos son válidos
      if (montoBs > 0 && montoUsd > 0) {
        sumBs += montoBs;
        sumUsd += montoUsd;
        count++;
      }
    });

    if (count === 0 || sumUsd === 0) {
      logger.info(`[bcvRateRecorder] No hay ventas válidas para calcular tasa en ${fecha}`);
      return null;
    }

    const tasaCalculada = sumBs / sumUsd;

    logger.info(`[bcvRateRecorder] Tasa calculada desde ${count} ventas: ${tasaCalculada.toFixed(4)}`);

    return {
      rate: tasaCalculada,
      source: `CALCULADO_VENTAS (${count} ventas)`,
      ventasUsadas: count,
      sumBs,
      sumUsd
    };
  } catch (error) {
    logger.error(`[bcvRateRecorder] Error calculando tasa desde ventas:`, error);
    return null;
  }
}

/**
 * Obtiene la fecha y hora en Venezuela (UTC-4)
 */
function getVenezuelaDateTime() {
  const now = new Date();
  // Venezuela es UTC-4
  const venezuelaOffset = -4 * 60; // minutos
  const utcTime = now.getTime() + (now.getTimezoneOffset() * 60000);
  const venezuelaTime = new Date(utcTime + (venezuelaOffset * 60000));

  return {
    fecha: venezuelaTime.toISOString().split('T')[0], // YYYY-MM-DD
    hora: venezuelaTime.toTimeString().split(' ')[0].substring(0, 5), // HH:MM
    timestamp: now.toISOString(),
    timestampVenezuela: venezuelaTime.toISOString()
  };
}

/**
 * Registra la tasa en Firestore
 * Primero intenta calcular desde ventas, si no hay, registra que falta
 */
async function recordRate() {
  const startTime = Date.now();
  const dateTime = getVenezuelaDateTime();

  logger.info(`[bcvRateRecorder] Iniciando registro de tasa - ${dateTime.fecha} ${dateTime.hora} VE`);

  try {
    // 1. Determinar período (AM o PM)
    const hora = parseInt(dateTime.hora.split(':')[0]);
    const periodo = hora < 12 ? 'AM' : 'PM';

    // 2. Intentar calcular desde ventas
    const calculado = await calcularTasaDesdeVentas(dateTime.fecha);

    if (calculado) {
      // Tenemos tasa calculada desde ventas
      const { rate, source, ventasUsadas, sumBs, sumUsd } = calculado;

      // 3. Crear registro histórico
      const historyDoc = {
        fecha: dateTime.fecha,
        hora: dateTime.hora,
        periodo,
        rate,
        moneda_base: 'EUR',
        moneda_destino: 'VES',
        source,
        ventasUsadas,
        sumBs,
        sumUsd,
        timestamp: Firestore.FieldValue.serverTimestamp(),
        timestampISO: dateTime.timestamp,
        timestampVenezuela: dateTime.timestampVenezuela
      };

      // 4. Guardar en historial
      const historyId = `${dateTime.fecha}_${periodo}`;
      await firestore.collection('exchange_rates_history').doc(historyId).set(historyDoc);

      // 5. Actualizar documento "latest"
      await firestore.collection('exchange_rates').doc('latest').set({
        rate,
        fecha: dateTime.fecha,
        hora: dateTime.hora,
        periodo,
        source,
        moneda_base: 'EUR',
        moneda_destino: 'VES',
        updated_at: Firestore.FieldValue.serverTimestamp()
      });

      // 6. Guardar por fecha
      const dailyRef = firestore.collection('exchange_rates_daily').doc(dateTime.fecha);
      const dailyDoc = await dailyRef.get();

      const dailyData = dailyDoc.exists ? dailyDoc.data() : { fecha: dateTime.fecha };
      dailyData[`rate_${periodo}`] = rate;
      dailyData[`source_${periodo}`] = source;
      dailyData[`hora_${periodo}`] = dateTime.hora;
      dailyData.is_placeholder = false;
      dailyData.calculado_desde_ventas = true;
      dailyData.updated_at = Firestore.FieldValue.serverTimestamp();

      // Calcular promedio si tenemos ambas tasas
      if (dailyData.rate_AM && dailyData.rate_PM) {
        dailyData.rate_promedio = (dailyData.rate_AM + dailyData.rate_PM) / 2;
      } else {
        dailyData.rate_promedio = rate;
      }

      await dailyRef.set(dailyData);

      const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);

      logger.success(`[bcvRateRecorder] Tasa registrada exitosamente desde ventas`);
      logger.info(`  Fecha: ${dateTime.fecha} ${dateTime.hora} (${periodo})`);
      logger.info(`  Tasa EUR/VES: ${rate}`);
      logger.info(`  Fuente: ${source}`);
      logger.info(`  Tiempo: ${elapsed}s`);

      return {
        success: true,
        fecha: dateTime.fecha,
        hora: dateTime.hora,
        periodo,
        rate,
        source,
        ventasUsadas,
        elapsed: `${elapsed}s`
      };

    } else {
      // No hay ventas para calcular - registrar que falta la tasa
      logger.warn(`[bcvRateRecorder] No se puede calcular tasa automáticamente para ${dateTime.fecha}`);
      logger.warn(`[bcvRateRecorder] Ingresar manualmente desde bcv.org.ve usando ?action=setRate`);

      // Registrar recordatorio en Firestore
      await firestore.collection('exchange_rates_pending').doc(dateTime.fecha).set({
        fecha: dateTime.fecha,
        periodo,
        hora_intento: dateTime.hora,
        razon: 'No hay ventas válidas para calcular tasa',
        accion_requerida: 'Ingresar manualmente desde bcv.org.ve',
        timestamp: Firestore.FieldValue.serverTimestamp()
      });

      return {
        success: false,
        fecha: dateTime.fecha,
        hora: dateTime.hora,
        periodo,
        message: 'No hay ventas para calcular tasa. Ingresar manualmente desde bcv.org.ve usando ?action=setRate&fecha=YYYY-MM-DD&rate=N'
      };
    }

  } catch (error) {
    logger.error(`[bcvRateRecorder] Error: ${error.message}`);

    // Registrar error en Firestore para auditoría
    await firestore.collection('exchange_rates_errors').add({
      fecha: dateTime.fecha,
      hora: dateTime.hora,
      error: error.message,
      timestamp: Firestore.FieldValue.serverTimestamp()
    });

    throw error;
  }
}

/**
 * Cloud Function HTTP endpoint
 */
async function httpHandler(req, res) {
  // CORS
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).send('');
  }

  const action = req.query.action || req.body?.action;

  try {
    if (action === 'record' || (req.method === 'POST' && !action)) {
      // Intentar registrar tasa desde ventas
      const result = await recordRate();
      return res.json(result);
    }

    if (action === 'latest') {
      // Obtener última tasa
      const doc = await firestore.collection('exchange_rates').doc('latest').get();
      if (!doc.exists) {
        return res.status(404).json({ error: 'No hay tasa registrada' });
      }
      return res.json({ success: true, ...doc.data() });
    }

    if (action === 'history') {
      // Obtener historial (últimos N días)
      const limit = parseInt(req.query.limit) || 30;
      const snapshot = await firestore.collection('exchange_rates_history')
        .orderBy('fecha', 'desc')
        .limit(limit)
        .get();

      const history = [];
      snapshot.forEach(doc => history.push({ id: doc.id, ...doc.data() }));

      return res.json({ success: true, count: history.length, history });
    }

    if (action === 'getByDate') {
      // Obtener tasa por fecha específica
      const fecha = req.query.fecha;
      if (!fecha) {
        return res.status(400).json({ error: 'Parámetro fecha requerido (YYYY-MM-DD)' });
      }

      const doc = await firestore.collection('exchange_rates_daily').doc(fecha).get();
      if (!doc.exists) {
        return res.status(404).json({ error: `No hay tasa registrada para ${fecha}` });
      }

      return res.json({ success: true, ...doc.data() });
    }

    if (action === 'calcularDesdeVentas') {
      // Calcular tasa desde ventas para una fecha o rango
      const fecha = req.query.fecha || req.body?.fecha;
      const fechaDesde = req.query.desde || req.body?.desde;
      const fechaHasta = req.query.hasta || req.body?.hasta;

      if (fecha) {
        // Una sola fecha
        const resultado = await calcularTasaDesdeVentas(fecha);
        if (!resultado) {
          return res.json({ success: false, error: `No hay ventas válidas para ${fecha}` });
        }

        // Guardar en Firestore
        await firestore.collection('exchange_rates_daily').doc(fecha).set({
          fecha,
          rate_AM: resultado.rate,
          rate_PM: resultado.rate,
          rate_promedio: resultado.rate,
          source_AM: resultado.source,
          source_PM: resultado.source,
          hora_AM: '09:00',
          hora_PM: '16:30',
          is_placeholder: false,
          calculado_desde_ventas: true,
          ventas_usadas: resultado.ventasUsadas,
          sum_bs: resultado.sumBs,
          sum_usd: resultado.sumUsd,
          updated_at: Firestore.FieldValue.serverTimestamp()
        });

        // Actualizar historial también
        await firestore.collection('exchange_rates_history').doc(`${fecha}_AM`).set({
          fecha,
          hora: '09:00',
          periodo: 'AM',
          rate: resultado.rate,
          moneda_base: 'EUR',
          moneda_destino: 'VES',
          source: resultado.source,
          ventasUsadas: resultado.ventasUsadas,
          timestampISO: `${fecha}T13:00:00.000Z`
        });

        await firestore.collection('exchange_rates_history').doc(`${fecha}_PM`).set({
          fecha,
          hora: '16:30',
          periodo: 'PM',
          rate: resultado.rate,
          moneda_base: 'EUR',
          moneda_destino: 'VES',
          source: resultado.source,
          ventasUsadas: resultado.ventasUsadas,
          timestampISO: `${fecha}T20:30:00.000Z`
        });

        return res.json({
          success: true,
          fecha,
          rate: resultado.rate,
          source: resultado.source,
          ventasUsadas: resultado.ventasUsadas
        });
      }

      if (fechaDesde && fechaHasta) {
        // Rango de fechas
        const dates = [];
        let current = new Date(fechaDesde);
        const end = new Date(fechaHasta);

        while (current <= end) {
          dates.push(current.toISOString().split('T')[0]);
          current.setDate(current.getDate() + 1);
        }

        const resultados = [];
        let calculadas = 0;
        let sinVentas = 0;

        for (const f of dates) {
          const resultado = await calcularTasaDesdeVentas(f);

          if (resultado) {
            await firestore.collection('exchange_rates_daily').doc(f).set({
              fecha: f,
              rate_AM: resultado.rate,
              rate_PM: resultado.rate,
              rate_promedio: resultado.rate,
              source_AM: resultado.source,
              source_PM: resultado.source,
              hora_AM: '09:00',
              hora_PM: '16:30',
              is_placeholder: false,
              calculado_desde_ventas: true,
              ventas_usadas: resultado.ventasUsadas,
              sum_bs: resultado.sumBs,
              sum_usd: resultado.sumUsd,
              updated_at: Firestore.FieldValue.serverTimestamp()
            });

            resultados.push({ fecha: f, rate: resultado.rate, ventas: resultado.ventasUsadas });
            calculadas++;
          } else {
            sinVentas++;
          }
        }

        return res.json({
          success: true,
          desde: fechaDesde,
          hasta: fechaHasta,
          calculadas,
          sinVentas,
          resultados
        });
      }

      return res.status(400).json({ error: 'Especifica fecha=YYYY-MM-DD o desde/hasta' });
    }

    if (action === 'setRate') {
      // Establecer tasa manualmente (obtenida de bcv.org.ve)
      const fecha = req.query.fecha || req.body?.fecha;
      const rate = parseFloat(req.query.rate || req.body?.rate);
      const source = req.query.source || req.body?.source || 'MANUAL_BCV';

      if (!fecha || !rate || isNaN(rate)) {
        return res.status(400).json({ error: 'Parámetros requeridos: fecha, rate' });
      }

      // Guardar en daily
      await firestore.collection('exchange_rates_daily').doc(fecha).set({
        fecha,
        rate_AM: rate,
        rate_PM: rate,
        rate_promedio: rate,
        source_AM: source,
        source_PM: source,
        hora_AM: '09:00',
        hora_PM: '16:30',
        is_placeholder: false,
        updated_at: Firestore.FieldValue.serverTimestamp()
      });

      // Guardar en historial
      await firestore.collection('exchange_rates_history').doc(`${fecha}_AM`).set({
        fecha,
        hora: '09:00',
        periodo: 'AM',
        rate,
        moneda_base: 'EUR',
        moneda_destino: 'VES',
        source,
        timestampISO: `${fecha}T13:00:00.000Z`
      });

      await firestore.collection('exchange_rates_history').doc(`${fecha}_PM`).set({
        fecha,
        hora: '16:30',
        periodo: 'PM',
        rate,
        moneda_base: 'EUR',
        moneda_destino: 'VES',
        source,
        timestampISO: `${fecha}T20:30:00.000Z`
      });

      // Actualizar latest si es hoy
      const hoy = getVenezuelaDateTime().fecha;
      if (fecha === hoy) {
        await firestore.collection('exchange_rates').doc('latest').set({
          rate,
          fecha,
          source,
          moneda_base: 'EUR',
          moneda_destino: 'VES',
          updated_at: Firestore.FieldValue.serverTimestamp()
        });
      }

      // Eliminar de pendientes si estaba
      await firestore.collection('exchange_rates_pending').doc(fecha).delete().catch(() => {});

      return res.json({
        success: true,
        message: `Tasa ${rate} registrada para ${fecha}`,
        fecha,
        rate,
        source
      });
    }

    if (action === 'pending') {
      // Ver tasas pendientes de registrar
      const snapshot = await firestore.collection('exchange_rates_pending')
        .orderBy('fecha', 'desc')
        .limit(30)
        .get();

      const pending = [];
      snapshot.forEach(doc => pending.push({ id: doc.id, ...doc.data() }));

      return res.json({ success: true, count: pending.length, pending });
    }

    if (action === 'populateHistory') {
      // Poblar tasas históricas con placeholder
      const fechaDesde = req.query.desde || req.body?.desde || '2025-11-01';
      const fechaHasta = req.query.hasta || req.body?.hasta || '2025-12-02';
      const rate = parseFloat(req.query.rate || req.body?.rate || 1);

      const dates = [];
      let current = new Date(fechaDesde);
      const end = new Date(fechaHasta);

      while (current <= end) {
        dates.push(current.toISOString().split('T')[0]);
        current.setDate(current.getDate() + 1);
      }

      logger.info(`[bcvRateRecorder] Poblando ${dates.length} fechas con rate=${rate}`);

      let created = 0;
      let skipped = 0;

      for (const fecha of dates) {
        const existing = await firestore.collection('exchange_rates_daily').doc(fecha).get();

        if (existing.exists && !existing.data().is_placeholder) {
          skipped++;
          continue;
        }

        await firestore.collection('exchange_rates_daily').doc(fecha).set({
          fecha,
          rate_AM: rate,
          rate_PM: rate,
          rate_promedio: rate,
          source_AM: 'PLACEHOLDER',
          source_PM: 'PLACEHOLDER',
          hora_AM: '09:00',
          hora_PM: '16:30',
          is_placeholder: true,
          updated_at: Firestore.FieldValue.serverTimestamp(),
          nota: 'Calcular desde ventas o ingresar manualmente desde bcv.org.ve'
        });

        created++;
      }

      return res.json({
        success: true,
        message: `Poblado ${created} fechas, ${skipped} saltadas`,
        desde: fechaDesde,
        hasta: fechaHasta,
        rate,
        created,
        skipped
      });
    }

    // Default: mostrar endpoints disponibles
    return res.json({
      service: 'BCV Rate Recorder - Tasa EUR/VES',
      importante: 'Solo se usan tasas oficiales del BCV (bcv.org.ve) o calculadas desde ventas',
      no_se_usan: 'APIs de terceros (dolarapi, exchangerate, etc.) porque difieren de la tasa oficial',
      endpoints: {
        'POST /': 'Intentar calcular tasa desde ventas del día',
        'GET ?action=latest': 'Obtener última tasa',
        'GET ?action=getByDate&fecha=YYYY-MM-DD': 'Obtener tasa por fecha',
        'GET ?action=setRate&fecha=YYYY-MM-DD&rate=N': 'Establecer tasa manual (de bcv.org.ve)',
        'GET ?action=calcularDesdeVentas&fecha=YYYY-MM-DD': 'Calcular tasa desde ventas',
        'GET ?action=calcularDesdeVentas&desde=...&hasta=...': 'Calcular rango desde ventas',
        'GET ?action=pending': 'Ver fechas pendientes de registrar tasa',
        'GET ?action=history&limit=N': 'Obtener historial'
      },
      schedule: {
        '9:00 AM VE': '13:00 UTC - Intenta calcular desde ventas',
        '4:30 PM VE': '20:30 UTC - Intenta calcular desde ventas'
      },
      fuentes_validas: {
        'MANUAL_BCV': 'Tasa ingresada manualmente desde bcv.org.ve',
        'CALCULADO_VENTAS': 'Calculada como monto_bs / monto_usd de ventas'
      }
    });

  } catch (error) {
    logger.error('[bcvRateRecorder] Error HTTP:', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

/**
 * Cloud Function Pub/Sub handler (para Cloud Scheduler)
 * Intenta calcular la tasa desde ventas del día
 */
async function pubsubHandler(message) {
  logger.info('[bcvRateRecorder] Triggered by Cloud Scheduler');

  try {
    const result = await recordRate();
    logger.info('[bcvRateRecorder] Scheduled recording completed:', result);
    return result;
  } catch (error) {
    logger.error('[bcvRateRecorder] Scheduled recording failed:', error);
    throw error;
  }
}

// Exports
module.exports = {
  httpHandler,
  pubsubHandler,
  recordRate,
  calcularTasaDesdeVentas,
  getVenezuelaDateTime
};
