/**
 * Corregir montos de BANCRECER que fueron mal parseados
 * Los valores están divididos por 1000
 */

const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function fixBancrecerMontos() {
  console.log('=== Corrigiendo montos de BANCRECER ===\n');

  const snapshot = await firestore.collection('banco')
    .where('fecha', '==', '2025-11-06')
    .where('banco', '==', 'BANCRECER')
    .get();

  console.log('Registros BANCRECER encontrados:', snapshot.size);

  const toFix = [];
  snapshot.forEach(doc => {
    const d = doc.data();
    const monto = d.monto_orig;

    // Si el monto absoluto es < 500, probablemente está dividido por 1000
    if (Math.abs(monto) > 0 && Math.abs(monto) < 500) {
      toFix.push({
        id: doc.id,
        ref: doc.ref,
        descripcion: d.descripcion,
        montoActual: monto,
        montoCorregido: monto * 1000
      });
    }
  });

  console.log('\nRegistros a corregir:', toFix.length);
  console.log('\nCambios propuestos:');
  toFix.forEach(r => {
    console.log('  ' + (r.descripcion || '').substring(0, 30));
    console.log('    Actual: ' + r.montoActual + ' -> Corregido: ' + r.montoCorregido);
  });

  if (toFix.length === 0) {
    console.log('No hay registros para corregir.');
    return;
  }

  console.log('\nAplicando correcciones...');

  const batch = firestore.batch();
  toFix.forEach(r => {
    batch.update(r.ref, { monto_orig: r.montoCorregido });
  });

  await batch.commit();

  console.log('✅ Corregidos ' + toFix.length + ' registros de BANCRECER');
}

fixBancrecerMontos().catch(console.error);
