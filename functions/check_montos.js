const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function check() {
  const snapshot = await firestore.collection('banco').limit(100).get();

  let stats = {
    total: 0,
    positivos: 0,
    negativos: 0,
    cero: 0,
    conTipo: { CREDITO: 0, DEBITO: 0, otros: 0 }
  };

  let muestras = [];

  snapshot.forEach(doc => {
    const d = doc.data();
    stats.total++;

    const monto = parseFloat(d.monto_bs) || parseFloat(d.monto_orig) || parseFloat(d.monto) || 0;

    if (monto > 0) stats.positivos++;
    else if (monto < 0) stats.negativos++;
    else stats.cero++;

    // Revisar campo tipo
    const tipo = (d.tipo || '').toUpperCase();
    if (tipo === 'CREDITO') stats.conTipo.CREDITO++;
    else if (tipo === 'DEBITO') stats.conTipo.DEBITO++;
    else stats.conTipo.otros++;

    // Guardar muestras con diferentes tipos
    if (muestras.length < 10) {
      muestras.push({
        monto_bs: d.monto_bs,
        monto_orig: d.monto_orig,
        monto: d.monto,
        tipo: d.tipo,
        desc: (d.descripcion || '').substring(0, 40)
      });
    }
  });

  console.log('=== ESTADÍSTICAS DE MONTOS ===');
  console.log(stats);
  console.log('\n=== MUESTRAS ===');
  console.log(JSON.stringify(muestras, null, 2));
}

check().catch(console.error);
