const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function analyzeBanco() {
  console.log('=== Analizando estructura de datos en Banco ===\n');

  const snapshot = await firestore.collection('banco')
    .where('fecha', '==', '2025-11-06')
    .where('org', '==', 'pinco norte')
    .get();

  const docs = [];
  snapshot.forEach(doc => {
    docs.push({ id: doc.id, ...doc.data() });
  });

  console.log('Total registros Pinco Norte:', docs.length, '\n');

  // Agrupar por banco/archivo
  const porBanco = {};
  docs.forEach(d => {
    const key = d.banco || 'SIN_BANCO';
    if (!porBanco[key]) porBanco[key] = [];
    porBanco[key].push(d);
  });

  for (const [banco, registros] of Object.entries(porBanco)) {
    console.log('=== ' + banco + ' (' + registros.length + ' registros) ===');

    // Mostrar estructura de campos
    const sample = registros[0];
    console.log('Campos disponibles:', Object.keys(sample).join(', '));

    console.log('\nEjemplos:');
    registros.slice(0, 3).forEach((r, i) => {
      console.log('  ' + (i+1) + '. ' + (r.descripcion || '').substring(0, 40));
      console.log('     monto_orig:', r.monto_orig);
      console.log('     monto_bs:', r.monto_bs);
      console.log('     monto_usd:', r.monto_usd);
    });
    console.log('');
  }

  // Montos que parecen USD (< 500) vs Bs (> 500)
  const entrantes = docs.filter(d => (d.monto_orig || 0) > 0);
  const pequenos = entrantes.filter(d => d.monto_orig < 500);
  const grandes = entrantes.filter(d => d.monto_orig >= 500);

  console.log('=== Análisis de montos ===');
  console.log('Montos pequeños (<500, posiblemente USD):', pequenos.length);
  console.log('Montos grandes (>=500, posiblemente Bs):', grandes.length);

  if (pequenos.length > 0) {
    console.log('\nMontos pequeños (sospechosos):');
    pequenos.forEach(p => {
      console.log('  ' + p.monto_orig + ' - ' + (p.descripcion || '').substring(0, 35) + ' | ' + p.banco);
    });
  }
}

analyzeBanco().catch(console.error);
