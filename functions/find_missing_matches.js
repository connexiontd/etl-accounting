const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

async function findMissing() {
  console.log('=== Buscando ventas faltantes en banco ===\n');

  const missing = [
    { cliente: 'ANDRY PARRA', monto_bs: 3917.40 },
    { cliente: 'KEYLA CHIQUINQUIRA', monto_bs: 3110.41 },
    { cliente: 'LUIS CHAVARRO', monto_bs: 4700.88 }
  ];

  // Obtener todos los registros de banco para la fecha
  const snapshot = await firestore.collection('banco')
    .where('fecha', '==', '2025-11-06')
    .get();

  const bancoAll = [];
  snapshot.forEach(doc => {
    const d = doc.data();
    bancoAll.push({ id: doc.id, ...d });
  });

  console.log('Total registros banco:', bancoAll.length);

  for (const v of missing) {
    console.log('\n=== Buscando: ' + v.cliente + ' ($' + v.monto_bs + ' Bs) ===');

    // Buscar por monto aproximado
    const tolerance = 0.02; // 2%
    const matches = bancoAll.filter(b => {
      const monto = b.monto_orig || b.monto_bs || 0;
      if (monto <= 0) return false;
      const diff = Math.abs(monto - v.monto_bs) / v.monto_bs;
      return diff <= tolerance;
    });

    if (matches.length > 0) {
      console.log('  Posibles matches por monto:');
      matches.forEach(m => {
        const monto = m.monto_orig || m.monto_bs || 0;
        console.log('    - ' + (m.descripcion || '').substring(0, 35) + ' | Bs ' + monto);
        console.log('      Banco: ' + (m.banco || 'N/A') + ' | Org: ' + m.org);
      });
    } else {
      console.log('  No se encontró match por monto');

      // Buscar por nombre en descripción
      const nombre = v.cliente.split(' ')[0].toUpperCase();
      const byName = bancoAll.filter(b => {
        return (b.descripcion || '').toUpperCase().includes(nombre);
      });

      if (byName.length > 0) {
        console.log('  Posibles matches por nombre (' + nombre + '):');
        byName.forEach(m => {
          console.log('    - ' + (m.descripcion || '').substring(0, 35) + ' | Bs ' + (m.monto_orig || m.monto_bs));
        });
      } else {
        console.log('  No se encontró match por nombre');
      }
    }
  }

  // Mostrar montos positivos de banco que no matchearon
  console.log('\n=== Montos positivos de banco sin usar ===');
  const matchedMontos = [5210.15, 4491.95, 7834.80, 16191.92, 37345.38, 25071.36];
  const unused = bancoAll
    .filter(b => (b.monto_orig || 0) > 0)
    .filter(b => !matchedMontos.some(m => Math.abs(m - b.monto_orig) < 1))
    .slice(0, 15);

  unused.forEach(b => {
    console.log('  ' + (b.monto_orig || b.monto_bs) + ' Bs | ' + (b.descripcion || '').substring(0, 30) + ' | ' + (b.banco || 'N/A'));
  });
}

findMissing().catch(console.error);
