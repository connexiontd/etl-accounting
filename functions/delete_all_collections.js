/**
 * Script para eliminar TODAS las colecciones de Firestore
 * Colecciones: banco, venta, pos, transacciones
 */

const { Firestore } = require('@google-cloud/firestore');

const firestore = new Firestore({
  projectId: 'gen-lang-client-0842380904'
});

const COLLECTIONS = ['banco', 'venta', 'pos', 'transacciones'];
const BATCH_SIZE = 500;

async function deleteCollection(collectionName) {
  const collectionRef = firestore.collection(collectionName);

  // Obtener count primero
  const countSnapshot = await collectionRef.count().get();
  const totalDocs = countSnapshot.data().count;

  if (totalDocs === 0) {
    console.log(`✓ ${collectionName}: vacía (0 documentos)`);
    return 0;
  }

  console.log(`Eliminando ${collectionName}: ${totalDocs} documentos...`);

  let deleted = 0;
  let batch = firestore.batch();
  let batchCount = 0;

  while (true) {
    const snapshot = await collectionRef.limit(BATCH_SIZE).get();

    if (snapshot.empty) {
      break;
    }

    snapshot.docs.forEach(doc => {
      batch.delete(doc.ref);
      batchCount++;
    });

    await batch.commit();
    deleted += batchCount;
    console.log(`  - ${deleted}/${totalDocs} eliminados...`);

    batch = firestore.batch();
    batchCount = 0;
  }

  console.log(`✓ ${collectionName}: ${deleted} documentos eliminados`);
  return deleted;
}

async function main() {
  console.log('='.repeat(50));
  console.log('ELIMINANDO TODAS LAS COLECCIONES DE FIRESTORE');
  console.log('Proyecto: gen-lang-client-0842380904');
  console.log('='.repeat(50));
  console.log('');

  let totalDeleted = 0;

  for (const collection of COLLECTIONS) {
    const count = await deleteCollection(collection);
    totalDeleted += count;
    console.log('');
  }

  console.log('='.repeat(50));
  console.log(`TOTAL: ${totalDeleted} documentos eliminados`);
  console.log('Base de datos limpia y lista para recargar');
  console.log('='.repeat(50));
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
