/**
 * Simula el flujo de carga desde la interfaz web
 * Usa detección local de tipo/tienda (como cuando usuario selecciona manualmente)
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'processaccountingetl-116783101141.us-central1.run.app';

function httpRequest(options, postData) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve({ raw: data });
        }
      });
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

/**
 * Detecta tipo, tienda y banco desde el nombre del archivo
 * Simula la selección manual del usuario en la interfaz
 */
function detectFromFilename(fileName) {
  const upper = fileName.toUpperCase();

  // Detectar tienda
  let tienda = 'pinco norte'; // Default para estos archivos
  if (upper.includes('FERREPLASTIC') || upper.includes('FERRE')) {
    tienda = 'empresa';
  }

  // Detectar banco
  let banco = null;
  if (upper.includes('BANCRECER')) banco = 'BANCRECER';
  else if (upper.includes('BANESCO')) banco = 'BANESCO';
  else if (upper.includes('MERCANTIL')) banco = 'MERCANTIL';
  else if (upper.includes('PROVINCIAL')) banco = 'PROVINCIAL';

  // Detectar tipo
  let tipo = 'BANCO'; // Default
  if (upper.includes('GASTOS') || upper.includes('GASTO')) {
    tipo = 'GASTO';
  } else if (upper.includes('ZELLE') || upper.includes('TRANSF BANCARIAS') || upper.includes('VENTAS')) {
    // TRANSF BANCARIAS es un reporte de ventas por transferencia, NO un estado bancario
    tipo = 'VENTA';
  } else if (banco || upper.includes('BANCO') || upper.includes('ESTADO')) {
    tipo = 'BANCO';
  }

  return { tipo, tienda, banco };
}

async function uploadFile(filePath) {
  const fileName = path.basename(filePath);
  const buffer = fs.readFileSync(filePath);

  console.log(`\n📄 ${fileName}`);
  console.log(`   Tamaño: ${(buffer.length / 1024).toFixed(1)} KB`);

  // Paso 1: Detectar tipo y tienda (localmente, como selección manual)
  const { tipo, tienda, banco } = detectFromFilename(fileName);
  console.log(`   📋 Tipo: ${tipo} | Tienda: ${tienda}${banco ? ` | Banco: ${banco}` : ''}`);

  // Paso 2: Subir archivo
  console.log('   ⬆️  Subiendo archivo...');

  const postData = JSON.stringify({
    fileData: buffer.toString('base64'),
    fileName: fileName,
    tipo: tipo,
    org: tienda,
    banco: banco || undefined
  });

  const options = {
    hostname: BASE_URL,
    port: 443,
    path: '/async',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(postData)
    }
  };

  const result = await httpRequest(options, postData);

  if (result.success) {
    console.log(`   ✅ Job: ${result.jobId}`);
    return result.jobId;
  } else {
    console.log(`   ❌ Error: ${result.error}`);
    return null;
  }
}

async function main() {
  const files = process.argv.slice(2);

  if (files.length === 0) {
    console.log('Uso: node upload_like_ui.js archivo1.xls archivo2.xlsx ...');
    return;
  }

  console.log('=== Carga de archivos (simulando interfaz web) ===');

  const jobs = [];

  for (const filePath of files) {
    const jobId = await uploadFile(filePath);
    if (jobId) jobs.push({ file: path.basename(filePath), jobId });
  }

  console.log('\n=== Resumen ===');
  console.log(`Archivos procesados: ${jobs.length}/${files.length}`);

  if (jobs.length > 0) {
    console.log('\nJobs iniciados:');
    jobs.forEach(j => console.log(`  - ${j.file}: ${j.jobId}`));

    console.log('\nMonitoreando progreso...');
    await monitorJobs(jobs);
  }
}

async function monitorJobs(jobs) {
  const pending = new Set(jobs.map(j => j.jobId));

  while (pending.size > 0) {
    await new Promise(r => setTimeout(r, 10000)); // Esperar 10s

    for (const jobId of [...pending]) {
      const options = {
        hostname: BASE_URL,
        port: 443,
        path: `/status/${jobId}`,
        method: 'GET'
      };

      const status = await httpRequest(options);
      const job = jobs.find(j => j.jobId === jobId);

      if (status.status === 'completed') {
        console.log(`✅ ${job.file}: Completado (${status.result?.totalInsertados || 0} registros)`);
        pending.delete(jobId);
      } else if (status.status === 'failed') {
        console.log(`❌ ${job.file}: Falló`);
        pending.delete(jobId);
      } else {
        console.log(`⏳ ${job.file}: ${status.progress}%`);
      }
    }
  }

  console.log('\n✅ Todos los archivos procesados');
}

main().catch(console.error);
