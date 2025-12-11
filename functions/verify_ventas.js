const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function verify() {
  console.log('=== Verificando ventas de TRANSF BANCARIAS ===\n');

  const snapshot = await firestore.collection('venta')
    .where('fecha', '==', '2025-11-06')
    .where('org', '==', 'pinco norte')
    .get();

  const transf = [];
  snapshot.forEach(doc => {
    const d = doc.data();
    const metodo = (d.metodo_pago || '').toUpperCase();
    if (metodo === 'TRANSFERENCIA' || metodo === 'PAGO_MOVIL' || metodo === 'PAGO MOVIL') {
      transf.push(d);
    }
  });

  console.log('Total ventas Transf/PM encontradas:', transf.length, '\n');

  transf.forEach((v, i) => {
    console.log((i+1) + '. ' + v.cliente);
    const bs = v.monto_bs ? v.monto_bs.toFixed(2) : '?';
    console.log('   USD: $' + v.monto_usd + ' | Bs: ' + bs + ' | Método: ' + v.metodo_pago);
    console.log('');
  });

  // Totales
  const totalUSD = transf.reduce((sum, v) => sum + (v.monto_usd || 0), 0);
  const totalBs = transf.reduce((sum, v) => sum + (v.monto_bs || 0), 0);
  console.log('=== TOTALES ===');
  console.log('USD: $' + totalUSD.toFixed(2));
  console.log('Bs:  ' + totalBs.toFixed(2));
}

verify().catch(console.error);
