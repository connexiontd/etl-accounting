const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function checkBancrecer() {
  console.log('=== Buscando registros en banco ===\n');

  // Buscar por lote reciente
  const byLote = await firestore.collection('banco')
    .where('lote', '==', 'BATCH_2025-12-04')
    .get();

  console.log('Total BATCH_2025-12-04:', byLote.size);

  const byDate = {};
  byLote.docs.forEach(doc => {
    const d = doc.data();
    const fecha = d.fecha || 'SIN_FECHA';
    if (!byDate[fecha]) byDate[fecha] = { count: 0, bancos: new Set() };
    byDate[fecha].count++;
    byDate[fecha].bancos.add(d.banco || 'SIN_BANCO');
  });

  console.log('\nPor fecha:');
  Object.keys(byDate).sort().forEach(f => {
    console.log(' ', f, ':', byDate[f].count, '| Bancos:', Array.from(byDate[f].bancos).join(', '));
  });

  // Ver muestra
  console.log('\nMuestra:');
  byLote.docs.slice(0, 5).forEach(doc => {
    const d = doc.data();
    console.log(' ', doc.id.substring(0, 20), '|', d.fecha, '|', d.banco || 'SIN_BANCO', '|', (d.descripcion || '').substring(0, 30));
  });

  // Buscar fecha incorrecta
  console.log('\n=== Registros con fecha 2025-06-11 ===');
  const wrongDate = await firestore.collection('banco')
    .where('fecha', '==', '2025-06-11')
    .get();

  console.log('Total con 2025-06-11:', wrongDate.size);

  if (wrongDate.size > 0) {
    const wByOrg = {};
    wrongDate.docs.forEach(doc => {
      const d = doc.data();
      const org = d.org || 'SIN_ORG';
      if (!wByOrg[org]) wByOrg[org] = 0;
      wByOrg[org]++;
    });

    console.log('\nPor org:');
    Object.keys(wByOrg).forEach(o => {
      console.log(' ', o, ':', wByOrg[o]);
    });

    console.log('\nMuestra (incorrectas):');
    wrongDate.docs.slice(0, 3).forEach(doc => {
      const d = doc.data();
      console.log(' ', doc.id.substring(0, 25), '|', d.descripcion?.substring(0, 35));
    });
  }
}

checkBancrecer().catch(console.error);
