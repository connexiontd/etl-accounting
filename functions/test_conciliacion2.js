/**
 * Simulación de conciliación - comparando USD con USD
 */

const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function simularConciliacion() {
  const fecha = '2025-11-06';
  const tienda = 'pinco norte';

  console.log('==============================================');
  console.log('CONCILIACIÓN PINCO NORTE 2025-11-06');
  console.log('==============================================\n');

  // 1. Obtener ventas (TRANSFERENCIA/PAGO_MOVIL)
  const ventasSnapshot = await firestore.collection('venta')
    .where('fecha', '==', fecha)
    .where('org', '==', tienda)
    .get();

  const ventas = [];
  ventasSnapshot.forEach(doc => {
    const d = doc.data();
    const metodo = (d.metodo_pago || '').toUpperCase();
    if (metodo === 'TRANSFERENCIA' || metodo === 'PAGO_MOVIL' || metodo === 'PAGO MOVIL') {
      ventas.push({ id: doc.id, ...d });
    }
  });

  // 2. Obtener banco (tienda + GLOBAL) - movimientos positivos
  const bancoTiendaSnapshot = await firestore.collection('banco')
    .where('fecha', '==', fecha)
    .where('org', '==', tienda)
    .get();

  const bancoGlobalSnapshot = await firestore.collection('banco')
    .where('fecha', '==', fecha)
    .where('alcance', '==', 'GLOBAL')
    .get();

  const bancoMap = new Map();
  const procesarBanco = (doc) => {
    const d = doc.data();
    if (!bancoMap.has(doc.id)) {
      const monto = d.monto_orig || d.monto_bs || 0;
      if (monto > 0) {
        bancoMap.set(doc.id, { id: doc.id, ...d, monto });
      }
    }
  };

  bancoTiendaSnapshot.forEach(procesarBanco);
  bancoGlobalSnapshot.forEach(procesarBanco);

  const bancoEntrante = Array.from(bancoMap.values());

  console.log(`Ventas (Transf/PM): ${ventas.length}`);
  console.log(`Banco (entrantes): ${bancoEntrante.length}\n`);

  // 3. Buscar coincidencias - MULTIPLE ESTRATEGIAS
  const matches = [];
  const tolerance = 0.01; // 1% de tolerancia

  for (const venta of ventas) {
    const ventaUSD = venta.monto_usd;
    const ventaBS = venta.monto_bs || (ventaUSD * (venta.tasa || 50));

    for (const banco of bancoEntrante) {
      const bancoMonto = banco.monto;
      let matched = false;
      let matchType = '';
      let diffPercent = 100;

      // Estrategia 1: Comparar BS con BS
      if (ventaBS && bancoMonto) {
        const diff = Math.abs(ventaBS - bancoMonto);
        diffPercent = (diff / ventaBS) * 100;
        if (diffPercent <= tolerance * 100) {
          matched = true;
          matchType = 'BS vs BS';
        }
      }

      // Estrategia 2: Comparar USD con monto banco (si banco está en USD)
      if (!matched && ventaUSD && bancoMonto < 1000) { // Si monto < 1000, probablemente es USD
        const diff = Math.abs(ventaUSD - bancoMonto);
        diffPercent = (diff / ventaUSD) * 100;
        if (diffPercent <= tolerance * 100) {
          matched = true;
          matchType = 'USD vs USD';
        }
      }

      // Estrategia 3: Buscar nombre del cliente en descripción
      if (!matched && venta.cliente) {
        const clienteNorm = venta.cliente.toUpperCase().split(' ').slice(0, 2).join(' ');
        const descNorm = (banco.descripcion || '').toUpperCase();
        if (descNorm.includes(clienteNorm) || clienteNorm.includes(descNorm.split(' ').slice(0, 2).join(' '))) {
          matched = true;
          matchType = 'NOMBRE';
          diffPercent = 0;
        }
      }

      if (matched) {
        matches.push({
          venta,
          banco,
          matchType,
          diffPercent
        });
      }
    }
  }

  // Eliminar duplicados (un banco puede matchear con varias ventas)
  const uniqueMatches = [];
  const seenPairs = new Set();
  for (const m of matches) {
    const key = `${m.venta.id}-${m.banco.id}`;
    if (!seenPairs.has(key)) {
      seenPairs.add(key);
      uniqueMatches.push(m);
    }
  }

  console.log('==============================================');
  console.log(`COINCIDENCIAS ENCONTRADAS: ${uniqueMatches.length}`);
  console.log('==============================================\n');

  uniqueMatches.forEach((m, i) => {
    console.log(`${i + 1}. ✅ ${m.matchType}`);
    console.log(`   VENTA: ${m.venta.cliente}`);
    console.log(`          $${m.venta.monto_usd} USD | Bs ${m.venta.monto_bs?.toFixed(2) || '?'}`);
    console.log(`   BANCO: ${(m.banco.descripcion || '').substring(0, 45)}`);
    console.log(`          Monto: ${m.banco.monto?.toFixed(2)} | ${m.banco.org} (${m.banco.alcance})`);
    console.log('');
  });

  // Mostrar ventas sin match
  const ventasConMatch = new Set(uniqueMatches.map(m => m.venta.id));
  const ventasSinMatch = ventas.filter(v => !ventasConMatch.has(v.id));

  if (ventasSinMatch.length > 0) {
    console.log('==============================================');
    console.log(`VENTAS SIN COINCIDENCIA: ${ventasSinMatch.length}`);
    console.log('==============================================\n');
    ventasSinMatch.forEach(v => {
      console.log(`  ❌ ${v.cliente}`);
      console.log(`     $${v.monto_usd} USD | Bs ${v.monto_bs?.toFixed(2) || '?'}`);
    });
  }
}

simularConciliacion().catch(console.error);
