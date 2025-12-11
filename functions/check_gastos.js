const {Firestore} = require('@google-cloud/firestore');
const db = new Firestore({projectId: 'gen-lang-client-0842380904'});

async function checkGastos() {
  const fecha = '2025-11-06';

  // 1. Obtener egresos de transacciones
  console.log('=== EGRESOS (transacciones) 2025-11-06 ===');
  const transSnap = await db.collection('transacciones')
    .where('fecha', '==', fecha)
    .get();

  const egresos = [];
  transSnap.forEach(doc => {
    const d = doc.data();
    if (d.tipo === 'EGRESO') {
      egresos.push({id: doc.id, ...d});
    }
  });

  console.log('Total egresos:', egresos.length);
  console.log('Primeros 5 egresos:');
  egresos.slice(0,5).forEach(e => {
    console.log('  -', e.descripcion?.substring(0,40), '| monto_bs:', e.monto_bs, '| tipo:', e.tipo);
  });

  // 2. Obtener débitos de banco
  console.log('');
  console.log('=== DÉBITOS (banco) 2025-11-06 ===');
  const bancoSnap = await db.collection('banco')
    .where('fecha', '==', fecha)
    .where('tipo_mov', '==', 'EGRESO')
    .get();

  console.log('Total egresos banco (tipo_mov=EGRESO):', bancoSnap.size);
  console.log('Primeros 5 débitos banco:');
  const debitos = [];
  bancoSnap.forEach(doc => {
    const d = doc.data();
    debitos.push({id: doc.id, ...d});
  });
  debitos.slice(0,5).forEach(d => {
    console.log('  -', d.descripcion?.substring(0,40), '| monto_bs:', d.monto_bs, '| monto_orig:', d.monto_orig);
  });

  // 3. Análisis de matching posible
  console.log('');
  console.log('=== ANÁLISIS DE MATCHING EGRESOS vs DÉBITOS ===');

  // Crear mapa de montos de egresos
  const egresosMontos = new Map();
  egresos.forEach(e => {
    const monto = Math.round(Math.abs(e.monto_bs || 0) * 100);
    if (!egresosMontos.has(monto)) egresosMontos.set(monto, []);
    egresosMontos.get(monto).push(e.descripcion?.substring(0,30));
  });

  // Buscar matches
  let matches = 0;
  debitos.forEach(d => {
    const monto = Math.round(Math.abs(d.monto_bs || d.monto_orig || 0) * 100);
    // Tolerancia de ±5 Bs = ±500 centavos
    for (let tol = -500; tol <= 500; tol++) {
      if (egresosMontos.has(monto + tol)) {
        matches++;
        if (matches <= 5) {
          console.log('MATCH potencial:', Math.abs(d.monto_bs || d.monto_orig), 'Bs');
          console.log('  Banco:', d.descripcion?.substring(0,40));
          console.log('  Egreso:', egresosMontos.get(monto + tol)[0]);
        }
        break;
      }
    }
  });
  console.log('');
  console.log('Total matches potenciales:', matches);

  // 4. Verificar problema de monto_bs null en egresos
  console.log('');
  console.log('=== VERIFICACIÓN DE CAMPOS ===');
  const egresosConMontoBs = egresos.filter(e => e.monto_bs > 0).length;
  const egresosSinMontoBs = egresos.filter(e => !e.monto_bs || e.monto_bs === 0).length;
  console.log('Egresos con monto_bs válido:', egresosConMontoBs);
  console.log('Egresos sin monto_bs:', egresosSinMontoBs);

  const debitosConMontoBs = debitos.filter(d => d.monto_bs > 0).length;
  const debitosSinMontoBs = debitos.filter(d => !d.monto_bs || d.monto_bs === 0).length;
  console.log('Débitos banco con monto_bs válido:', debitosConMontoBs);
  console.log('Débitos banco sin monto_bs:', debitosSinMontoBs);
}

checkGastos().catch(console.error);
