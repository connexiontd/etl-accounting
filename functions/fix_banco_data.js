const {Firestore} = require('@google-cloud/firestore');
const db = new Firestore({projectId: 'gen-lang-client-0842380904'});

async function fixBancoData() {
  console.log('=== MIGRANDO DATOS DE BANCO ===\n');
  
  const snap = await db.collection('banco').get();
  console.log('Total registros banco:', snap.size);
  
  let updated = 0;
  let batches = [];
  let currentBatch = db.batch();
  let batchCount = 0;
  
  for (const doc of snap.docs) {
    const data = doc.data();
    const updates = {};
    
    // Fix monto_bs: si es null y hay monto_orig, usar monto_orig
    if ((data.monto_bs === null || data.monto_bs === undefined) && data.monto_orig) {
      updates.monto_bs = Math.abs(data.monto_orig);
    }
    
    // Fix tipo_mov: calcular basándose en tipo o signo del monto
    if (!data.tipo_mov) {
      if (data.tipo === 'CREDITO' || data.tipo === 'CR' || data.tipo === 'C') {
        updates.tipo_mov = 'INGRESO';
      } else if (data.tipo === 'DEBITO' || data.tipo === 'DB' || data.tipo === 'D') {
        updates.tipo_mov = 'EGRESO';
      } else if (data.monto_orig !== null && data.monto_orig !== undefined) {
        updates.tipo_mov = data.monto_orig >= 0 ? 'INGRESO' : 'EGRESO';
      }
    }
    
    if (Object.keys(updates).length > 0) {
      currentBatch.update(doc.ref, updates);
      batchCount++;
      updated++;
      
      if (batchCount >= 400) {
        batches.push(currentBatch);
        currentBatch = db.batch();
        batchCount = 0;
      }
    }
  }
  
  // Add remaining batch
  if (batchCount > 0) {
    batches.push(currentBatch);
  }
  
  // Commit all batches
  console.log('Committing', batches.length, 'batches...');
  for (let i = 0; i < batches.length; i++) {
    await batches[i].commit();
    console.log('  Batch', i + 1, 'committed');
  }
  
  console.log('\n=== RESULTADOS ===');
  console.log('Registros actualizados:', updated);
  
  // Verificar
  console.log('\n=== VERIFICACIÓN ===');
  const checkSnap = await db.collection('banco').where('fecha', '==', '2025-11-06').limit(5).get();
  checkSnap.forEach(doc => {
    const d = doc.data();
    console.log('  monto_bs:', d.monto_bs, '| tipo_mov:', d.tipo_mov, '| monto_orig:', d.monto_orig);
  });
}

fixBancoData().catch(console.error);
