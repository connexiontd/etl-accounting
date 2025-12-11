/**
 * Script para cargar archivos de Pinco Norte al ETL
 */

const fs = require('fs');
const path = require('path');
const FormData = require('form-data');

const ETL_URL = 'https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL';

// Archivos a cargar con su tipo
const FILES = [
  { path: '/home/pc-ll/Descargas/CON2/06-BANCRECER ALFREDO.xls', tipo: 'BANCO', banco: 'BANCRECER' },
  { path: '/home/pc-ll/Descargas/CON2/06-BANESCO ALFREDO.xlsx', tipo: 'BANCO', banco: 'BANESCO' },
  { path: '/home/pc-ll/Descargas/CON2/06-BANESCO PINCONORTE.xls', tipo: 'BANCO', banco: 'BANESCO' },
  { path: '/home/pc-ll/Descargas/CON2/06-GASTOS-VENTAS.XLS', tipo: 'TRANSACCIONES', banco: null },
  { path: '/home/pc-ll/Descargas/CON2/06-TRANSF BANCARIAS.XLS', tipo: 'BANCO', banco: 'VARIOS' },
  { path: '/home/pc-ll/Descargas/CON2/06-ZELLE.XLS', tipo: 'VENTA', banco: null }
];

async function uploadFile(fileConfig) {
  const { path: filePath, tipo, banco } = fileConfig;
  const fileName = path.basename(filePath);

  console.log(`\n📤 Subiendo: ${fileName}`);
  console.log(`   Tipo: ${tipo}, Banco: ${banco || 'N/A'}`);

  // Leer archivo
  const fileBuffer = fs.readFileSync(filePath);
  const fileBlob = new Blob([fileBuffer]);

  // Crear FormData
  const formData = new FormData();
  formData.append('file', fs.createReadStream(filePath));
  formData.append('tipo', tipo);
  formData.append('org', 'Pinco Norte');
  formData.append('persona', 'Sistema');
  formData.append('lote', 'BATCH_2025-12-04');
  if (banco) {
    formData.append('banco', banco);
  }

  try {
    const response = await fetch(`${ETL_URL}/async`, {
      method: 'POST',
      body: formData,
      headers: formData.getHeaders()
    });

    const result = await response.json();

    if (response.ok) {
      console.log(`   ✅ Job creado: ${result.jobId}`);
      return { success: true, jobId: result.jobId, fileName };
    } else {
      console.log(`   ❌ Error: ${result.error || JSON.stringify(result)}`);
      return { success: false, error: result.error, fileName };
    }
  } catch (error) {
    console.log(`   ❌ Error de conexión: ${error.message}`);
    return { success: false, error: error.message, fileName };
  }
}

async function main() {
  console.log('========================================');
  console.log('CARGA DE ARCHIVOS PINCO NORTE');
  console.log('========================================');
  console.log(`URL: ${ETL_URL}`);
  console.log(`Total archivos: ${FILES.length}`);

  const results = [];

  for (const file of FILES) {
    // Verificar que el archivo existe
    if (!fs.existsSync(file.path)) {
      console.log(`\n⚠️ Archivo no encontrado: ${file.path}`);
      results.push({ success: false, error: 'File not found', fileName: path.basename(file.path) });
      continue;
    }

    const result = await uploadFile(file);
    results.push(result);

    // Esperar entre uploads para evitar rate limiting
    await new Promise(r => setTimeout(r, 2000));
  }

  console.log('\n========================================');
  console.log('RESUMEN');
  console.log('========================================');

  const successful = results.filter(r => r.success);
  const failed = results.filter(r => !r.success);

  console.log(`✅ Exitosos: ${successful.length}`);
  successful.forEach(r => console.log(`   - ${r.fileName}: ${r.jobId}`));

  if (failed.length > 0) {
    console.log(`❌ Fallidos: ${failed.length}`);
    failed.forEach(r => console.log(`   - ${r.fileName}: ${r.error}`));
  }

  // Guardar job IDs para seguimiento
  const jobIds = successful.map(r => r.jobId);
  console.log('\n📋 Job IDs para monitoreo:');
  console.log(jobIds.join('\n'));
}

main().catch(console.error);
