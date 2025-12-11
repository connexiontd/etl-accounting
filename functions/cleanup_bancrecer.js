const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function cleanup() {
  console.log('=== Limpiando registros BANCRECER 2025-11-06 ===\n');

  const snapshot = await firestore.collection('banco')
    .where('fecha', '==', '2025-11-06')
    .where('banco', '==', 'BANCRECER')
    .get();

  console.log('Registros encontrados:', snapshot.size);

  if (snapshot.size > 0) {
    const batch = firestore.batch();
    snapshot.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
    console.log('✅ Eliminados', snapshot.size, 'registros');
  }
}

cleanup().catch(console.error);
