const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function deepCheck() {
  // Las referencias de BANCRECER según los logs
  const bancrecerRefs = [
    '42', '4151386698', '811143190', '3569376764',
    '23555968527', '23556003349', '23556070298',
    '592266955', '4152923255', '592283766',
    '53107941497', '23557869125', '53108398991',
    '53108465268', '53108691722', '31021004413'
  ];

  console.log('=== Buscando registros con referencias de BANCRECER ===\n');

  for (const ref of bancrecerRefs.slice(0, 5)) {
    const snapshot = await firestore.collection('banco')
      .where('referencia', '==', ref)
      .get();

    if (snapshot.size > 0) {
      console.log(`Referencia "${ref}": ${snapshot.size} registros`);
      snapshot.docs.forEach(doc => {
        const d = doc.data();
        console.log('  ', d.fecha, '|', d.org, '|', d.banco || 'SIN', '|', (d.descripcion || '').substring(0, 30));
      });
    }
  }

  // Buscar por descripción similar a BANCRECER
  console.log('\n=== Buscando por descripción BANCRECER ===');
  const allBanco = await firestore.collection('banco').get();
  let bancrecerCount = 0;
  allBanco.docs.forEach(doc => {
    const d = doc.data();
    if (d.descripcion && d.descripcion.includes('BANCRECER')) {
      bancrecerCount++;
      console.log(' ', d.fecha, '|', d.referencia, '|', d.descripcion.substring(0, 40));
    }
  });
  console.log('Total con BANCRECER en descripción:', bancrecerCount);

  // Verificar si el query de deduplicación funciona bien
  console.log('\n=== Test de deduplicación ===');
  const testQuery = await firestore.collection('banco')
    .where('fecha', '==', '2025-06-11')
    .where('referencia', '==', '4151386698')
    .limit(1)
    .get();

  console.log('Query fecha=2025-06-11 + ref=4151386698:', testQuery.empty ? 'VACÍO' : 'ENCONTRADO');
}

deepCheck().catch(console.error);
