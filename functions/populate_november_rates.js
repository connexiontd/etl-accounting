/**
 * Script para poblar tasas de noviembre 2025 con valor placeholder
 * Luego se pueden actualizar con valores reales calculados de ventas
 */

const https = require('https');

const BASE_URL = 'https://us-central1-gen-lang-client-0842380904.cloudfunctions.net';

async function fetchJSON(url, options = {}) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const reqOptions = {
      hostname: urlObj.hostname,
      port: 443,
      path: urlObj.pathname + urlObj.search,
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...options.headers }
    };
    const req = https.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { resolve({ raw: data }); }
      });
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

async function main() {
  console.log('=== Poblando Tasas de Noviembre 2025 ===\n');

  // Generar fechas de noviembre 2025
  const novemberDates = [];
  for (let day = 1; day <= 30; day++) {
    const fecha = `2025-11-${String(day).padStart(2, '0')}`;
    novemberDates.push(fecha);
  }

  // También agregar los primeros días de diciembre hasta ayer
  const today = new Date();
  const todayStr = today.toISOString().split('T')[0];
  for (let day = 1; day < today.getDate(); day++) {
    const fecha = `2025-12-${String(day).padStart(2, '0')}`;
    if (fecha < todayStr) {
      novemberDates.push(fecha);
    }
  }

  console.log(`Fechas a poblar: ${novemberDates.length}`);

  // Valor placeholder (1 = no conversión, datos crudos)
  // En realidad usaremos un valor más realista basado en la tasa actual
  const PLACEHOLDER_RATE = 1; // Placeholder - se actualizará después

  // Crear registros
  const { Firestore } = require('@google-cloud/firestore');
  const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

  let created = 0;
  let skipped = 0;

  for (const fecha of novemberDates) {
    // Verificar si ya existe
    const existing = await firestore.collection('exchange_rates_daily').doc(fecha).get();

    if (existing.exists) {
      console.log(`⏭️  ${fecha} - ya existe (rate: ${existing.data().rate_promedio})`);
      skipped++;
      continue;
    }

    // Crear registro placeholder
    await firestore.collection('exchange_rates_daily').doc(fecha).set({
      fecha,
      rate_AM: PLACEHOLDER_RATE,
      rate_PM: PLACEHOLDER_RATE,
      rate_promedio: PLACEHOLDER_RATE,
      source_AM: 'PLACEHOLDER',
      source_PM: 'PLACEHOLDER',
      hora_AM: '09:00',
      hora_PM: '16:30',
      is_placeholder: true, // Marcar como placeholder para actualización futura
      updated_at: new Date().toISOString(),
      nota: 'Valor placeholder. Calcular desde ventas: monto_bs / monto_usd'
    });

    // También crear registros históricos
    await firestore.collection('exchange_rates_history').doc(`${fecha}_AM`).set({
      fecha,
      hora: '09:00',
      periodo: 'AM',
      rate: PLACEHOLDER_RATE,
      moneda_base: 'EUR',
      moneda_destino: 'VES',
      source: 'PLACEHOLDER',
      is_placeholder: true,
      timestampISO: `${fecha}T13:00:00.000Z`
    });

    await firestore.collection('exchange_rates_history').doc(`${fecha}_PM`).set({
      fecha,
      hora: '16:30',
      periodo: 'PM',
      rate: PLACEHOLDER_RATE,
      moneda_base: 'EUR',
      moneda_destino: 'VES',
      source: 'PLACEHOLDER',
      is_placeholder: true,
      timestampISO: `${fecha}T20:30:00.000Z`
    });

    console.log(`✅ ${fecha} - creado con rate=${PLACEHOLDER_RATE} (placeholder)`);
    created++;
  }

  console.log(`\n=== Resultado ===`);
  console.log(`Creados: ${created}`);
  console.log(`Saltados (ya existían): ${skipped}`);
  console.log(`\nNota: Los registros con is_placeholder=true se pueden actualizar`);
  console.log(`      calculando: monto_bs / monto_usd de las ventas de esa fecha`);
}

main().catch(console.error);
