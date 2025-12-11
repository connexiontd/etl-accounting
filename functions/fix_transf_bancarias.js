/**
 * Script para corregir 06-TRANSF BANCARIAS.XLS
 * - Eliminar los 9 registros incorrectos de colección 'banco'
 * - Estos son realmente ventas, no movimientos bancarios
 */

const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

// Clientes que fueron mal categorizados como banco
const CLIENTES_TRANSF = [
  'LUIS CHAVARRO',
  'ANDRY PARRA',
  'JONAIKER VILLALOBOS',
  'KEYLA CHIQUINQUIRA',
  'EDWIN WILBER DELGADO',
  'TAIRE SHAN',
  'JOSE FUENMAYOR',
  'JUAN ANDRES PEREZ',
  'ROBERTO ECHEVERIA'
];

async function fixTransfBancarias() {
  console.log('=== Corrigiendo 06-TRANSF BANCARIAS.XLS ===\n');
  console.log('Estos registros son VENTAS, no movimientos bancarios.\n');

  // Buscar registros en banco que coincidan con los clientes
  const snapshot = await firestore.collection('banco')
    .where('fecha', '==', '2025-11-06')
    .where('org', '==', 'pinco norte')
    .get();

  const toDelete = [];

  snapshot.docs.forEach(doc => {
    const d = doc.data();
    const desc = (d.descripcion || '').toUpperCase();

    for (const cliente of CLIENTES_TRANSF) {
      if (desc.includes(cliente.toUpperCase())) {
        toDelete.push({
          id: doc.id,
          ref: doc.ref,
          descripcion: d.descripcion,
          monto: d.monto_orig
        });
        break;
      }
    }
  });

  console.log(`Encontrados ${toDelete.length} registros para eliminar:\n`);
  toDelete.forEach(r => {
    console.log(`  - ${r.descripcion} | Monto: ${r.monto}`);
  });

  if (toDelete.length === 0) {
    console.log('No se encontraron registros para eliminar.');
    return;
  }

  // Confirmar eliminación
  console.log(`\nEliminando ${toDelete.length} registros...`);

  const batch = firestore.batch();
  toDelete.forEach(r => {
    batch.delete(r.ref);
  });

  await batch.commit();

  console.log('✅ Registros eliminados de colección banco');
  console.log('\nAhora debes re-subir 06-TRANSF BANCARIAS.XLS como tipo VENTA');
}

fixTransfBancarias().catch(console.error);
