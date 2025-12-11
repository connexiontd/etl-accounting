const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function verify() {
  console.log('=== Verificando todos los registros banco 2025-11-06 ===\n');

  const snapshot = await firestore.collection('banco')
    .where('fecha', '==', '2025-11-06')
    .get();

  console.log('Total registros banco:', snapshot.size);

  // Agrupar por banco
  const porBanco = {};
  snapshot.forEach(doc => {
    const d = doc.data();
    const banco = d.banco || 'SIN_BANCO';
    if (!porBanco[banco]) porBanco[banco] = [];
    porBanco[banco].push(d);
  });

  console.log('\nRegistros por banco:');
  for (const [banco, docs] of Object.entries(porBanco)) {
    console.log('  ' + banco + ': ' + docs.length + ' registros');
  }

  // Buscar montos específicos que deberían existir
  console.log('\n=== Buscando montos específicos ===');
  const allDocs = [];
  snapshot.forEach(doc => allDocs.push(doc.data()));

  const targetMontos = [36384.55, 25071.36, 16191.92, 170000];
  targetMontos.forEach(target => {
    const found = allDocs.find(d => Math.abs((d.monto_orig || 0) - target) < 10);
    if (found) {
      console.log('✅ ' + target + ' -> ' + (found.descripcion || '').substring(0, 30) + ' | banco: ' + found.banco);
    } else {
      console.log('❌ ' + target + ' no encontrado');
    }
  });
}

verify().catch(console.error);
