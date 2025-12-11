const {Firestore} = require('@google-cloud/firestore');
const db = new Firestore({projectId: 'gen-lang-client-0842380904'});

async function diagnose() {
  const fecha = '2025-11-06';

  // 1. Ventas del día
  console.log('=== VENTAS 2025-11-06 ===');
  const ventasSnap = await db.collection('venta').where('fecha', '==', fecha).limit(10).get();
  console.log('Total ventas:', ventasSnap.size);
  ventasSnap.docs.slice(0, 3).forEach(doc => {
    const d = doc.data();
    console.log('  -', d.num_factura, '| monto_bs:', d.monto_bs, '| tienda:', d.tienda, '| alcance:', d.alcance);
  });

  // 2. Banco del día (ingresos)
  console.log('');
  console.log('=== BANCO 2025-11-06 (INGRESOS) ===');
  const bancoSnap = await db.collection('banco').where('fecha', '==', fecha).where('tipo_mov', '==', 'INGRESO').limit(10).get();
  console.log('Total ingresos banco:', bancoSnap.size);
  bancoSnap.docs.slice(0, 5).forEach(doc => {
    const d = doc.data();
    console.log('  -', d.referencia, '| monto_bs:', d.monto_bs, '| desc:', (d.descripcion || '').substring(0, 30), '| tienda:', d.tienda, '| alcance:', d.alcance);
  });

  // 3. Transacciones (declarados) del día
  console.log('');
  console.log('=== TRANSACCIONES 2025-11-06 ===');
  const txSnap = await db.collection('transacciones').where('fecha', '==', fecha).limit(10).get();
  console.log('Total transacciones:', txSnap.size);
  txSnap.docs.slice(0, 5).forEach(doc => {
    const d = doc.data();
    console.log('  -', d.tipo, '| monto_bs:', d.monto_bs, '| desc:', (d.descripcion || '').substring(0, 30), '| tienda:', d.tienda);
  });

  // 4. Verificar si hay match posible entre venta y banco
  console.log('');
  console.log('=== ANÁLISIS DE COINCIDENCIAS POR MONTO ===');
  const ventaMontos = new Map();
  ventasSnap.forEach(doc => {
    const d = doc.data();
    const key = Math.round(d.monto_bs * 100) / 100;
    if (!ventaMontos.has(key)) ventaMontos.set(key, []);
    ventaMontos.get(key).push(d.num_factura);
  });

  let matches = 0;
  bancoSnap.forEach(doc => {
    const d = doc.data();
    const key = Math.round(d.monto_bs * 100) / 100;
    if (ventaMontos.has(key)) {
      matches++;
      console.log('  MATCH: Banco', d.monto_bs, 'con Venta', ventaMontos.get(key).join(','));
    }
  });
  console.log('Total matches por monto:', matches);

  // 5. Ver los valores únicos de tienda/alcance
  console.log('');
  console.log('=== VALORES DE TIENDA/ALCANCE ===');
  const tiendas = new Set();
  const alcances = new Set();
  ventasSnap.forEach(doc => {
    const d = doc.data();
    if (d.tienda) tiendas.add(d.tienda);
    if (d.alcance) alcances.add(d.alcance);
  });
  bancoSnap.forEach(doc => {
    const d = doc.data();
    if (d.tienda) tiendas.add(d.tienda);
    if (d.alcance) alcances.add(d.alcance);
  });
  console.log('Tiendas encontradas:', Array.from(tiendas));
  console.log('Alcances encontrados:', Array.from(alcances));
}

diagnose().catch(console.error);
