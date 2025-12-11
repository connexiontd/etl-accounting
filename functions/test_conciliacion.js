/**
 * Simulación de conciliación para Pinco Norte 2025-11-06
 */

const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function simularConciliacion() {
  const fecha = '2025-11-06';
  const tienda = 'pinco norte';

  console.log('==============================================');
  console.log('SIMULACIÓN DE CONCILIACIÓN');
  console.log('==============================================');
  console.log('Fecha:', fecha);
  console.log('Tienda:', tienda);
  console.log('');

  // 1. Obtener ventas de Pinco Norte (solo TRANSFERENCIA y PAGO_MOVIL)
  const ventasSnapshot = await firestore.collection('venta')
    .where('fecha', '==', fecha)
    .where('org', '==', tienda)
    .get();

  const ventas = [];
  ventasSnapshot.forEach(doc => {
    const d = doc.data();
    const metodo = (d.metodo_pago || '').toUpperCase();
    // Solo incluir transferencias y pago móvil (no POS ni ZELLE)
    if (metodo === 'TRANSFERENCIA' || metodo === 'PAGO_MOVIL' || metodo === 'PAGO MOVIL') {
      ventas.push({ id: doc.id, ...d });
    }
  });

  console.log('VENTAS (Transferencia/Pago Móvil):', ventas.length);
  ventas.forEach(v => {
    console.log(`  ${v.cliente?.substring(0, 25)} | $${v.monto_usd || '?'} | Bs ${v.monto_bs || '?'}`);
  });

  // 2. Obtener banco (tienda + GLOBAL)
  const bancoTiendaSnapshot = await firestore.collection('banco')
    .where('fecha', '==', fecha)
    .where('org', '==', tienda)
    .get();

  const bancoGlobalSnapshot = await firestore.collection('banco')
    .where('fecha', '==', fecha)
    .where('alcance', '==', 'GLOBAL')
    .get();

  const bancoMap = new Map();

  bancoTiendaSnapshot.forEach(doc => {
    const d = doc.data();
    if (!bancoMap.has(doc.id)) {
      // Solo movimientos positivos (entrantes)
      const monto = d.monto_orig || d.monto_bs || 0;
      if (monto > 0) {
        bancoMap.set(doc.id, { id: doc.id, ...d, monto });
      }
    }
  });

  bancoGlobalSnapshot.forEach(doc => {
    const d = doc.data();
    if (!bancoMap.has(doc.id)) {
      const monto = d.monto_orig || d.monto_bs || 0;
      if (monto > 0) {
        bancoMap.set(doc.id, { id: doc.id, ...d, monto });
      }
    }
  });

  const bancoEntrante = Array.from(bancoMap.values());

  console.log('\nBANCO (entrantes, tienda + GLOBAL):', bancoEntrante.length);
  bancoEntrante.slice(0, 10).forEach(b => {
    console.log(`  Bs ${b.monto?.toFixed(2)} | ${b.banco || 'SIN'} | ${(b.descripcion || '').substring(0, 35)}`);
  });

  // 3. Buscar coincidencias
  console.log('\n==============================================');
  console.log('BUSCANDO COINCIDENCIAS...');
  console.log('==============================================\n');

  const matches = [];
  const tolerance = 0.05; // 5% de tolerancia

  for (const venta of ventas) {
    const ventaMonto = venta.monto_bs || (venta.monto_usd * (venta.tasa || 50));

    for (const banco of bancoEntrante) {
      const bancoMonto = banco.monto;

      // Comparar montos con tolerancia
      const diff = Math.abs(ventaMonto - bancoMonto);
      const diffPercent = (diff / ventaMonto) * 100;

      if (diffPercent <= tolerance * 100) {
        matches.push({
          venta: {
            cliente: venta.cliente,
            monto_bs: ventaMonto,
            metodo: venta.metodo_pago
          },
          banco: {
            descripcion: banco.descripcion,
            monto: bancoMonto,
            banco: banco.banco,
            org: banco.org,
            alcance: banco.alcance
          },
          diff: diffPercent.toFixed(2)
        });
      }
    }
  }

  if (matches.length > 0) {
    console.log(`✅ ENCONTRADAS ${matches.length} COINCIDENCIAS:\n`);
    matches.forEach((m, i) => {
      console.log(`${i + 1}. VENTA: ${m.venta.cliente}`);
      console.log(`   Monto venta: Bs ${m.venta.monto_bs?.toFixed(2)}`);
      console.log(`   BANCO: ${m.banco.descripcion?.substring(0, 40)}`);
      console.log(`   Monto banco: Bs ${m.banco.monto?.toFixed(2)}`);
      console.log(`   Org banco: ${m.banco.org} (${m.banco.alcance})`);
      console.log(`   Diferencia: ${m.diff}%`);
      console.log('');
    });
  } else {
    console.log('❌ No se encontraron coincidencias exactas');
    console.log('\nAnalizando por qué...\n');

    // Mostrar montos de ventas
    console.log('Montos de VENTAS:');
    ventas.forEach(v => {
      const monto = v.monto_bs || (v.monto_usd * (v.tasa || 50));
      console.log(`  Bs ${monto?.toFixed(2)} - ${v.cliente?.substring(0, 25)}`);
    });

    // Mostrar montos de banco
    console.log('\nMontos de BANCO (top 15):');
    bancoEntrante.slice(0, 15).forEach(b => {
      console.log(`  Bs ${b.monto?.toFixed(2)} - ${(b.descripcion || '').substring(0, 35)}`);
    });
  }
}

simularConciliacion().catch(console.error);
