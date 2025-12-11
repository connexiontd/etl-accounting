const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function cleanup() {
  console.log('=== Limpiando datos Pinco Norte 2025-11-06 ===\n');

  // Limpiar banco
  const bancoSnap = await firestore.collection('banco')
    .where('fecha', '==', '2025-11-06')
    .get();

  console.log('Registros banco encontrados:', bancoSnap.size);

  if (bancoSnap.size > 0) {
    const batches = [];
    let batch = firestore.batch();
    let count = 0;

    bancoSnap.forEach(doc => {
      batch.delete(doc.ref);
      count++;
      if (count % 400 === 0) {
        batches.push(batch);
        batch = firestore.batch();
      }
    });
    batches.push(batch);

    for (const b of batches) {
      await b.commit();
    }
    console.log('✅ Eliminados', bancoSnap.size, 'registros de banco');
  }

  // Limpiar venta
  const ventaSnap = await firestore.collection('venta')
    .where('fecha', '==', '2025-11-06')
    .where('org', '==', 'pinco norte')
    .get();

  console.log('Registros venta encontrados:', ventaSnap.size);

  if (ventaSnap.size > 0) {
    const batch = firestore.batch();
    ventaSnap.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
    console.log('✅ Eliminados', ventaSnap.size, 'registros de venta');
  }

  // Limpiar gasto
  const gastoSnap = await firestore.collection('gasto')
    .where('fecha', '==', '2025-11-06')
    .where('org', '==', 'pinco norte')
    .get();

  console.log('Registros gasto encontrados:', gastoSnap.size);

  if (gastoSnap.size > 0) {
    const batch = firestore.batch();
    gastoSnap.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
    console.log('✅ Eliminados', gastoSnap.size, 'registros de gasto');
  }

  console.log('\n✅ Limpieza completada. Listo para cargar archivos nuevos.');
}

cleanup().catch(console.error);
