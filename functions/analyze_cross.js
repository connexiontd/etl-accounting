const admin = require('firebase-admin');
const serviceAccount = require('/home/pc-ll/etl-accounting/functions/service-account-key.json');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

const db = admin.firestore();

async function analyze() {
  const fecha = '2025-11-06';

  console.log('=== ANÁLISIS CRUZADO 2025-11-06 ===\n');

  // 1. Transacciones/Gastos del día
  console.log('📋 TRANSACCIONES (lo que declaran los trabajadores):');
  const transSnap = await db.collection('transacciones')
    .where('fecha', '>=', fecha)
    .where('fecha', '<=', fecha)
    .get();

  const transacciones = [];
  transSnap.forEach(doc => {
    const d = doc.data();
    transacciones.push({
      tipo: d.tipo,
      descripcion: (d.descripcion || '').substring(0, 50),
      monto_bs: d.monto_bs,
      categoria: d.categoria,
      org: d.org
    });
  });

  console.log(`  Total transacciones: ${transacciones.length}`);

  // Agrupar por tipo/categoria
  const porTipo = {};
  transacciones.forEach(t => {
    const key = (t.tipo || 'SIN TIPO') + ' - ' + (t.categoria || 'SIN CAT');
    if (!porTipo[key]) porTipo[key] = { count: 0, total: 0, items: [] };
    porTipo[key].count++;
    porTipo[key].total += parseFloat(t.monto_bs) || 0;
    porTipo[key].items.push(t);
  });

  Object.entries(porTipo).forEach(([k, v]) => {
    console.log(`  ${k}: ${v.count} items, Total: ${v.total.toFixed(2)} Bs`);
  });

  // Buscar POS específicamente
  const posTrans = transacciones.filter(t =>
    (t.descripcion || '').toUpperCase().includes('POS') ||
    (t.categoria || '').toUpperCase().includes('POS') ||
    (t.descripcion || '').toUpperCase().includes('PUNTO')
  );
  console.log(`\n  🏪 Transacciones POS declaradas: ${posTrans.length}`);
  posTrans.forEach(p => console.log(`    - ${p.descripcion}: ${p.monto_bs} Bs (${p.org})`));

  // Buscar transferencias declaradas
  const trfTrans = transacciones.filter(t =>
    (t.descripcion || '').toUpperCase().includes('TRF') ||
    (t.descripcion || '').toUpperCase().includes('TRANSFERENCIA') ||
    (t.tipo || '').toUpperCase() === 'TRANSFERENCIA'
  );
  console.log(`\n  🔄 Transferencias declaradas: ${trfTrans.length}`);
  trfTrans.forEach(p => console.log(`    - ${p.descripcion}: ${p.monto_bs} Bs (${p.org})`));

  // 2. Movimientos bancarios del día
  console.log('\n\n🏦 BANCO (la verdad absoluta):');
  const bancoSnap = await db.collection('banco')
    .where('fecha', '>=', fecha)
    .where('fecha', '<=', fecha)
    .get();

  const bancos = [];
  bancoSnap.forEach(doc => {
    const d = doc.data();
    bancos.push({
      id: doc.id,
      banco: d.banco,
      descripcion: (d.descripcion || '').substring(0, 50),
      monto_bs: parseFloat(d.monto_bs || d.monto_orig) || 0,
      referencia: d.referencia,
      tipo_op: d.tipo_op,
      org: d.org,
      asociaciones: d.asociaciones?.length || 0
    });
  });

  console.log(`  Total movimientos: ${bancos.length}`);

  // Agrupar banco por banco
  const porBanco = {};
  bancos.forEach(b => {
    const key = b.banco || 'SIN BANCO';
    if (!porBanco[key]) porBanco[key] = { creditos: 0, debitos: 0, count: 0 };
    porBanco[key].count++;
    if (b.monto_bs >= 0) porBanco[key].creditos += b.monto_bs;
    else porBanco[key].debitos += b.monto_bs;
  });

  Object.entries(porBanco).forEach(([k, v]) => {
    console.log(`  ${k}: ${v.count} movs, Créditos: +${v.creditos.toFixed(2)}, Débitos: ${v.debitos.toFixed(2)}`);
  });

  // POS en banco
  const posBanco = bancos.filter(b =>
    (b.descripcion || '').toUpperCase().includes('POS') ||
    (b.descripcion || '').toUpperCase().includes('PUNTO') ||
    (b.tipo_op || '').toUpperCase().includes('POS')
  );
  console.log(`\n  🏪 Movimientos POS en banco: ${posBanco.length}`);
  let totalPosBanco = 0;
  posBanco.forEach(p => {
    console.log(`    - ${p.banco}: ${p.descripcion} = ${p.monto_bs} Bs`);
    totalPosBanco += p.monto_bs;
  });
  console.log(`    TOTAL POS BANCO: ${totalPosBanco.toFixed(2)} Bs`);

  // TRF en banco (débitos y créditos)
  const trfBanco = bancos.filter(b =>
    (b.descripcion || '').toUpperCase().includes('TRF') ||
    (b.tipo_op || '').toUpperCase().includes('TRF')
  );
  console.log(`\n  🔄 Transferencias en banco: ${trfBanco.length}`);
  trfBanco.slice(0, 15).forEach(t => {
    const signo = t.monto_bs >= 0 ? '+' : '';
    console.log(`    - ${t.banco} ${t.org}: ${signo}${t.monto_bs} (${t.descripcion})`);
  });

  // 3. Ventas del día
  console.log('\n\n📊 VENTAS (lo que dicen las facturas):');
  const ventaSnap = await db.collection('venta')
    .where('fecha', '>=', fecha)
    .where('fecha', '<=', fecha)
    .get();

  let totalVentas = 0;
  let countVentas = 0;
  const ventasPorOrg = {};
  ventaSnap.forEach(doc => {
    const d = doc.data();
    const monto = parseFloat(d.monto_bs) || 0;
    totalVentas += monto;
    countVentas++;
    const org = d.org || 'SIN ORG';
    if (!ventasPorOrg[org]) ventasPorOrg[org] = 0;
    ventasPorOrg[org] += monto;
  });
  console.log(`  Total ventas: ${countVentas} facturas = ${totalVentas.toFixed(2)} Bs`);
  Object.entries(ventasPorOrg).forEach(([org, monto]) => {
    console.log(`    - ${org}: ${monto.toFixed(2)} Bs`);
  });

  // RESUMEN CRUZADO
  console.log('\n\n' + '='.repeat(70));
  console.log('📊 RESUMEN CRUZADO PARA AUDITORÍA:');
  console.log('='.repeat(70));

  const totalCreditosBanco = Object.values(porBanco).reduce((s, v) => s + v.creditos, 0);
  const totalDebitosBanco = Object.values(porBanco).reduce((s, v) => s + v.debitos, 0);
  const totalDeclaradoTrans = transacciones.reduce((s, t) => s + (parseFloat(t.monto_bs) || 0), 0);
  const totalPosTrans = posTrans.reduce((s, t) => s + (parseFloat(t.monto_bs) || 0), 0);

  console.log(`\n  📈 CRÉDITOS BANCO:     +${totalCreditosBanco.toFixed(2)} Bs`);
  console.log(`  📉 DÉBITOS BANCO:      ${totalDebitosBanco.toFixed(2)} Bs`);
  console.log(`  📊 VENTAS FACTURAS:    +${totalVentas.toFixed(2)} Bs`);
  console.log(`  📋 DECLARADO TRANS:    ${totalDeclaradoTrans.toFixed(2)} Bs`);
  console.log(`\n  🏪 POS BANCO:          +${totalPosBanco.toFixed(2)} Bs`);
  console.log(`  🏪 POS DECLARADO:      +${totalPosTrans.toFixed(2)} Bs`);
  console.log(`  ⚠️  DIFERENCIA POS:    ${(totalPosBanco - totalPosTrans).toFixed(2)} Bs`);

  console.log(`\n  💰 Ventas vs Banco:    ${(totalVentas - totalCreditosBanco).toFixed(2)} Bs`);

  // Ver cruce de transferencias
  console.log('\n\n' + '='.repeat(70));
  console.log('🔄 CRUCE DE TRANSFERENCIAS DECLARADAS vs BANCO:');
  console.log('='.repeat(70));

  for (const decl of trfTrans) {
    const montoDecl = Math.abs(parseFloat(decl.monto_bs) || 0);
    // Buscar en banco un movimiento similar
    const match = bancos.find(b =>
      Math.abs(Math.abs(b.monto_bs) - montoDecl) < 5 // tolerancia 5 Bs
    );
    const status = match ? '✅ ENCONTRADO' : '❌ NO ENCONTRADO';
    console.log(`  ${status}: ${decl.descripcion} = ${decl.monto_bs} Bs`);
    if (match) {
      console.log(`           Banco: ${match.banco} ${match.descripcion} = ${match.monto_bs} Bs`);
    }
  }

  process.exit(0);
}

analyze().catch(e => { console.error(e); process.exit(1); });
