const {Firestore} = require('@google-cloud/firestore');
const db = new Firestore({projectId: 'gen-lang-client-0842380904'});

async function checkBanco() {
  console.log('=== TODOS LOS REGISTROS DE BANCO 2025-11-06 ===');
  const snap = await db.collection('banco').where('fecha', '==', '2025-11-06').get();
  console.log('Total banco docs:', snap.size);

  const byTipo = {};
  snap.forEach(doc => {
    const d = doc.data();
    const tipo = d.tipo_mov || 'SIN_TIPO';
    if (!byTipo[tipo]) byTipo[tipo] = { count: 0, total: 0 };
    byTipo[tipo].count++;
    byTipo[tipo].total += d.monto_bs || 0;
  });

  console.log('');
  console.log('Por tipo_mov:');
  Object.entries(byTipo).forEach(([tipo, data]) => {
    console.log('  ' + tipo + ': ' + data.count + ' registros, ' + data.total.toFixed(2) + ' Bs');
  });

  console.log('');
  console.log('Primeros 10 registros:');
  snap.docs.slice(0, 10).forEach(doc => {
    const d = doc.data();
    console.log('  tipo_mov:', d.tipo_mov, '| monto:', d.monto_bs, '| alcance:', d.alcance, '| banco:', d.banco);
  });
}

checkBanco().catch(console.error);
