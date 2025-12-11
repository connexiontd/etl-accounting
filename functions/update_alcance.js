/**
 * Script para actualizar registros de banco existentes con el campo 'alcance'
 *
 * Reglas:
 * - Cuentas con nombre personal (ALFREDO, SILVIA) → GLOBAL
 * - Cuentas con nombre de tienda específico → TIENDA
 * - Default → GLOBAL
 */

const { Firestore } = require('@google-cloud/firestore');
const firestore = new Firestore({ projectId: 'gen-lang-client-0842380904' });

// Nombres personales → GLOBAL
const PERSONAL_NAMES = ['ALFREDO', 'SILVIA', 'PERSONAL'];

// Nombres de tienda → TIENDA
const STORE_NAMES = ['FERREPLASTIC', 'PINCONORTE', 'PNORTE', 'P.NORTE', 'P NORTE'];

function determineAlcance(banco, lote) {
  const combined = `${banco || ''} ${lote || ''}`.toUpperCase();

  // Nombres personales → GLOBAL
  for (const name of PERSONAL_NAMES) {
    if (combined.includes(name)) {
      return 'GLOBAL';
    }
  }

  // Nombres de tienda → TIENDA
  for (const store of STORE_NAMES) {
    if (combined.includes(store)) {
      return 'TIENDA';
    }
  }

  // Default: GLOBAL
  return 'GLOBAL';
}

async function updateAlcance() {
  console.log('=== Actualizando campo alcance en registros de banco ===\n');

  // Obtener todos los registros de banco
  const snapshot = await firestore.collection('banco').get();

  console.log('Total registros:', snapshot.size);

  const stats = {
    updated: 0,
    global: 0,
    tienda: 0,
    skipped: 0,
    errors: 0
  };

  // Agrupar por alcance determinado para mostrar estadísticas
  const byAlcance = { GLOBAL: [], TIENDA: [] };

  // Procesar en batches de 500 (límite de Firestore)
  const BATCH_SIZE = 500;
  let batch = firestore.batch();
  let batchCount = 0;
  let totalProcessed = 0;

  for (const doc of snapshot.docs) {
    const data = doc.data();

    // Si ya tiene alcance, saltar
    if (data.alcance) {
      stats.skipped++;
      continue;
    }

    const alcance = determineAlcance(data.banco, data.lote);
    byAlcance[alcance].push({
      banco: data.banco || 'SIN_BANCO',
      org: data.org,
      descripcion: (data.descripcion || '').substring(0, 30)
    });

    // Actualizar documento
    batch.update(doc.ref, { alcance });
    batchCount++;

    if (alcance === 'GLOBAL') {
      stats.global++;
    } else {
      stats.tienda++;
    }
    stats.updated++;

    // Commit batch cuando llegue al límite
    if (batchCount >= BATCH_SIZE) {
      try {
        await batch.commit();
        totalProcessed += batchCount;
        console.log(`Procesados ${totalProcessed}/${snapshot.size}...`);
        batch = firestore.batch();
        batchCount = 0;
      } catch (error) {
        console.error('Error en batch:', error.message);
        stats.errors += batchCount;
        batch = firestore.batch();
        batchCount = 0;
      }
    }
  }

  // Commit último batch
  if (batchCount > 0) {
    try {
      await batch.commit();
      totalProcessed += batchCount;
      console.log(`Procesados ${totalProcessed}/${snapshot.size}`);
    } catch (error) {
      console.error('Error en último batch:', error.message);
      stats.errors += batchCount;
    }
  }

  console.log('\n=== RESUMEN ===');
  console.log('Total registros:', snapshot.size);
  console.log('Actualizados:', stats.updated);
  console.log('  - GLOBAL:', stats.global);
  console.log('  - TIENDA:', stats.tienda);
  console.log('Ya tenían alcance:', stats.skipped);
  console.log('Errores:', stats.errors);

  // Mostrar ejemplos
  console.log('\n=== EJEMPLOS GLOBAL ===');
  byAlcance.GLOBAL.slice(0, 5).forEach(r => {
    console.log(' ', r.banco, '|', r.org, '|', r.descripcion);
  });

  console.log('\n=== EJEMPLOS TIENDA ===');
  byAlcance.TIENDA.slice(0, 5).forEach(r => {
    console.log(' ', r.banco, '|', r.org, '|', r.descripcion);
  });
}

updateAlcance().catch(console.error);
