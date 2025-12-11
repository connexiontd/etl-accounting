/**
 * Eliminar duplicados de venta para Pinco Norte 2025-11-06
 * Mantiene solo el primer registro de cada cliente con mismo monto
 */

const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function fixDuplicados() {
  console.log('=== Eliminando duplicados de venta ===\n');

  const snapshot = await firestore.collection('venta')
    .where('fecha', '==', '2025-11-06')
    .where('org', '==', 'pinco norte')
    .get();

  const transf = [];
  snapshot.forEach(doc => {
    const d = doc.data();
    const metodo = (d.metodo_pago || '').toUpperCase();
    if (metodo === 'TRANSFERENCIA' || metodo === 'PAGO_MOVIL' || metodo === 'PAGO MOVIL') {
      transf.push({ id: doc.id, ref: doc.ref, ...d });
    }
  });

  console.log('Total registros transf/PM:', transf.length);

  // Agrupar por cliente + monto
  const seen = new Map();
  const duplicados = [];

  for (const v of transf) {
    const key = v.cliente + '_' + v.monto_usd;
    if (seen.has(key)) {
      duplicados.push(v);
    } else {
      seen.set(key, v);
    }
  }

  console.log('Duplicados encontrados:', duplicados.length);
  console.log('\nRegistros a eliminar:');
  duplicados.forEach(v => {
    console.log('  - ' + v.cliente + ' ($' + v.monto_usd + ')');
  });

  if (duplicados.length > 0) {
    console.log('\nEliminando...');
    const batch = firestore.batch();
    duplicados.forEach(v => batch.delete(v.ref));
    await batch.commit();
    console.log('✅ Duplicados eliminados');
  }

  console.log('\nRegistros únicos restantes:', seen.size);
}

fixDuplicados().catch(console.error);
