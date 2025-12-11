const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function verify() {
  console.log('=== Verificando banco 2025-11-06 ===\n');

  const snapshot = await firestore.collection('banco')
    .where('fecha', '==', '2025-11-06')
    .get();

  console.log('Total registros:', snapshot.size);

  if (snapshot.size > 0) {
    // Group by org
    const byOrg = {};
    snapshot.docs.forEach(doc => {
      const d = doc.data();
      const org = d.org || 'SIN_ORG';
      if (!byOrg[org]) byOrg[org] = { count: 0, lotes: new Set() };
      byOrg[org].count++;
      byOrg[org].lotes.add(d.lote || 'SIN_LOTE');
    });

    console.log('\nPor org:');
    Object.keys(byOrg).sort().forEach(org => {
      console.log(' ', org, ':', byOrg[org].count, '| Lotes:', Array.from(byOrg[org].lotes).join(', '));
    });

    // Show sample
    console.log('\nMuestra (primeros 5):');
    snapshot.docs.slice(0, 5).forEach(doc => {
      const d = doc.data();
      console.log('  ', d.fecha, '|', d.org, '|', (d.descripcion || '').substring(0, 35));
    });
  }
}

verify().catch(console.error);
