const { Firestore } = require('@google-cloud/firestore');
const db = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function check() {
  const snap = await db.collection('banco')
    .where('fecha', '==', '2025-11-06')
    .where('org', '==', 'pinco norte')
    .get();

  console.log('=== Movimientos Banco P.Norte 2025-11-06 ===\n');
  
  const entrantes = [];
  const salientes = [];
  const otros = [];
  
  snap.forEach(doc => {
    const d = doc.data();
    const desc = (d.descripcion || '').toUpperCase();
    const monto = parseFloat(d.monto_bs) || parseFloat(d.monto_orig) || 0;
    const tipo = d.tipo || '';
    
    const mov = { desc: desc.substring(0, 45), monto, tipo };
    
    if (desc.startsWith('TRF CR')) {
      entrantes.push(mov);
    } else if (desc.startsWith('TRF.MB') || desc.startsWith('TRF DB') || desc.startsWith('TRF.OB')) {
      salientes.push(mov);
    } else {
      otros.push(mov);
    }
  });
  
  console.log('ENTRANTES (TRF CR):', entrantes.length);
  entrantes.forEach(m => console.log('  +', m.monto.toFixed(2), '-', m.desc));
  
  console.log('\nSALIENTES (TRF.MB/DB/OB):', salientes.length);
  salientes.forEach(m => console.log('  -', m.monto.toFixed(2), '-', m.desc));
  
  console.log('\nOTROS:', otros.length);
  otros.slice(0, 15).forEach(m => console.log('  ?', m.monto.toFixed(2), '-', m.desc, '| tipo:', m.tipo));
}
check().catch(console.error);
