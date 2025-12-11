const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function checkAll() {
  console.log('=== Estadísticas completas de banco ===\n');

  // Todas las fechas de noviembre 2025
  const snapshot = await firestore.collection('banco')
    .orderBy('fecha')
    .get();

  console.log('Total registros en banco:', snapshot.size);

  // Agrupar por fecha
  const byDate = {};
  const byOrg = {};
  snapshot.docs.forEach(doc => {
    const d = doc.data();
    const fecha = d.fecha || 'SIN_FECHA';
    const org = d.org || 'SIN_ORG';

    if (!byDate[fecha]) byDate[fecha] = 0;
    byDate[fecha]++;

    if (!byOrg[org]) byOrg[org] = 0;
    byOrg[org]++;
  });

  console.log('\nPor fecha (todas):');
  Object.keys(byDate).sort().forEach(f => {
    console.log(' ', f, ':', byDate[f]);
  });

  console.log('\nPor org:');
  Object.keys(byOrg).sort().forEach(o => {
    console.log(' ', o, ':', byOrg[o]);
  });

  // Buscar específicamente en pinco norte
  console.log('\n=== Pinco Norte detallado ===');
  const pinco = await firestore.collection('banco')
    .where('org', '==', 'Pinco Norte')
    .get();

  console.log('Total Pinco Norte:', pinco.size);

  const pincoByDate = {};
  pinco.docs.forEach(doc => {
    const d = doc.data();
    const fecha = d.fecha || 'SIN_FECHA';
    if (!pincoByDate[fecha]) pincoByDate[fecha] = { count: 0, lotes: new Set() };
    pincoByDate[fecha].count++;
    pincoByDate[fecha].lotes.add(d.lote || 'SIN_LOTE');
  });

  Object.keys(pincoByDate).sort().forEach(f => {
    console.log(' ', f, ':', pincoByDate[f].count, '| Lotes:', Array.from(pincoByDate[f].lotes).join(', '));
  });
}

checkAll().catch(console.error);
