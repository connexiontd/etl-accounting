const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function checkBanco() {
  console.log('=== Datos de Banco 2025-11-06 ===\n');

  const snapshot = await firestore.collection('banco')
    .where('fecha', '==', '2025-11-06')
    .get();

  const docs = [];
  snapshot.forEach(doc => {
    docs.push({ id: doc.id, ...doc.data() });
  });

  console.log('Total registros banco:', docs.length);
  console.log('\nMuestra de registros (entrantes positivos):\n');

  const entrantes = docs.filter(d => (d.monto_orig || d.monto_bs || 0) > 0).slice(0, 20);

  entrantes.forEach((d, i) => {
    const monto = d.monto_orig || d.monto_bs || 0;
    console.log((i+1) + '. ' + (d.descripcion || '').substring(0, 50));
    console.log('   Monto: Bs ' + monto + ' | Banco: ' + (d.banco || 'N/A'));
    console.log('   Org: ' + d.org + ' | Alcance: ' + d.alcance);
    console.log('');
  });

  // Buscar registros con nombres de clientes de TRANSF BANCARIAS
  console.log('=== Buscando clientes específicos ===\n');
  const clientes = ['LUIS CHAVARRO', 'ANDRY PARRA', 'JONAIKER', 'TAIRE', 'FUENMAYOR', 'JUAN ANDRES'];

  for (const cliente of clientes) {
    const found = docs.filter(d => (d.descripcion || '').toUpperCase().includes(cliente.toUpperCase()));
    if (found.length > 0) {
      console.log('✅ ' + cliente + ':');
      found.forEach(f => {
        console.log('   ' + (f.descripcion || '').substring(0, 40) + ' | Bs ' + (f.monto_orig || f.monto_bs));
      });
    } else {
      console.log('❌ ' + cliente + ': No encontrado en banco');
    }
  }
}

checkBanco().catch(console.error);
