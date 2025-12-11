const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function checkRef() {
  console.log('=== Buscando registros con referencia 42 ===\n');

  const snapshot = await firestore.collection('banco')
    .where('referencia', '==', '42')
    .get();

  console.log('Total con referencia "42":', snapshot.size);

  snapshot.docs.forEach(doc => {
    const d = doc.data();
    console.log(' ', d.fecha, '|', d.banco || 'SIN_BANCO', '|', (d.descripcion || '').substring(0, 40));
  });

  // También buscar por fecha incorrecta con cualquier referencia
  console.log('\n=== Verificar query combinada ===');
  const testQuery = await firestore.collection('banco')
    .where('fecha', '==', '2025-06-11')
    .where('referencia', '==', '42')
    .get();

  console.log('Query fecha=2025-06-11 + referencia=42:', testQuery.size);
}

checkRef().catch(console.error);
