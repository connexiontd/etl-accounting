/**
 * Script de diagnóstico de datos bancarios
 * Verifica campos de monto en registros TDC/TDB
 */

const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function diagnose() {
  console.log('=== DIAGNÓSTICO DE DATOS BANCARIOS ===\n');

  // Obtener registros del banco
  const snapshot = await firestore.collection('banco').get();

  let stats = {
    total: 0,
    tdcTdb: 0,
    conMonto: 0,
    conMontoBs: 0,
    conMontoOrig: 0,
    sinMonto: 0
  };

  let samples = [];

  snapshot.forEach(doc => {
    const d = doc.data();
    const desc = (d.descripcion || '').toUpperCase();

    stats.total++;

    if (desc.startsWith('TDC') || desc.startsWith('TDB') || desc.startsWith('TMD')) {
      stats.tdcTdb++;

      if (d.monto && d.monto !== 0) stats.conMonto++;
      if (d.monto_bs && d.monto_bs !== 0) stats.conMontoBs++;
      if (d.monto_orig && d.monto_orig !== 0) stats.conMontoOrig++;

      if (!d.monto && !d.monto_bs && !d.monto_orig) {
        stats.sinMonto++;
      }

      // Guardar samples
      if (samples.length < 5) {
        samples.push({
          id: doc.id.substring(0, 12),
          fecha: d.fecha,
          desc: (d.descripcion || '').substring(0, 45),
          monto: d.monto,
          monto_bs: d.monto_bs,
          monto_orig: d.monto_orig,
          banco: d.banco
        });
      }
    }
  });

  console.log('Estadísticas:');
  console.log(`- Total registros banco: ${stats.total}`);
  console.log(`- Registros TDC/TDB/TMD: ${stats.tdcTdb}`);
  console.log(`- Con campo monto: ${stats.conMonto}`);
  console.log(`- Con campo monto_bs: ${stats.conMontoBs}`);
  console.log(`- Con campo monto_orig: ${stats.conMontoOrig}`);
  console.log(`- Sin ningún monto: ${stats.sinMonto}`);

  console.log('\nMuestras de registros TDC/TDB:');
  console.log(JSON.stringify(samples, null, 2));
}

diagnose().catch(console.error);
