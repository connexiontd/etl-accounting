const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function verify() {
  console.log('=== Verificando datos BANCRECER en Firestore ===\n');

  const snapshot = await firestore.collection('banco')
    .where('fecha', '==', '2025-11-06')
    .where('banco', '==', 'BANCRECER')
    .get();

  console.log('Total registros:', snapshot.size, '\n');

  const docs = [];
  snapshot.forEach(doc => docs.push(doc.data()));

  // Ordenar por monto para ver claramente
  docs.sort((a, b) => (b.monto_orig || 0) - (a.monto_orig || 0));

  console.log('Montos guardados:');
  docs.forEach(d => {
    const monto = d.monto_orig || 0;
    const desc = (d.descripcion || '').substring(0, 35);
    console.log('  ' + monto.toFixed(2).padStart(12) + ' Bs | ' + desc);
  });

  // Verificar montos clave
  console.log('\n=== Verificación de montos clave ===');
  const checks = [
    { expected: 36384.55, desc: 'TDB CAPIT' },
    { expected: 25071.36, desc: 'Banesco PM 25071' },
    { expected: 16191.92, desc: 'Banesco PM 16191' },
    { expected: 170000, desc: 'TRANS.CTAS 170000' }
  ];

  checks.forEach(check => {
    const found = docs.find(d => Math.abs((d.monto_orig || 0) - check.expected) < 1);
    console.log(found ? '✅' : '❌', check.desc, '->', check.expected);
  });
}

verify().catch(console.error);
