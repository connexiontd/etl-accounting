const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function check() {
  // Verificar ventas ZELLE de Pinco Norte
  const ventas = await firestore.collection('venta')
    .where('org', '==', 'Pinco Norte')
    .where('fecha', '==', '2025-11-06')
    .get();

  console.log('Ventas Pinco Norte 2025-11-06:', ventas.size);

  const byMetodo = {};
  ventas.docs.forEach(doc => {
    const d = doc.data();
    const metodo = d.metodo_pago || 'SIN_METODO';
    if (!byMetodo[metodo]) byMetodo[metodo] = 0;
    byMetodo[metodo]++;
  });

  console.log('\nPor método de pago:');
  Object.keys(byMetodo).forEach(m => console.log(' ', m, ':', byMetodo[m]));

  // Muestra
  if (ventas.size > 0) {
    console.log('\nMuestra:');
    ventas.docs.slice(0, 5).forEach(doc => {
      const d = doc.data();
      console.log(' ', d.fecha, '|', d.metodo_pago, '|', d.cliente?.substring(0, 25), '|', d.monto_usd);
    });
  }
}
check().catch(console.error);
