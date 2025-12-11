const fs = require('fs');
const axios = require('axios');

const files = [
  { path: '/home/pc-ll/Descargas/VENTAS FERRE ZELLE.PDF', expected: { tipo: 'VENTA', banco: 'ZELLE', org: 'F. Plastic', sheet: 'TRANSACCIONES', tienda: 'A' } },
  { path: '/home/pc-ll/Descargas/VENTAS PV FERRE.PDF', expected: { tipo: 'VENTA', banco: null, org: 'PV', sheet: 'TRANSACCIONES', tienda: 'B' } },
  { path: '/home/pc-ll/Descargas/VENTAS FERRE.PDF', expected: { tipo: 'VENTA', banco: null, org: 'F. Plastic', sheet: 'TRANSACCIONES', tienda: 'A' } },
  { path: '/home/pc-ll/Descargas/BANESCO SILVIA.pdf', expected: { tipo: 'BANCO', banco: 'BANESCO', org: 'Personal - Silvia', sheet: 'BANCO', tienda: 'C' } },
  { path: '/home/pc-ll/Descargas/BANESCO FERRE.pdf', expected: { tipo: 'BANCO', banco: 'BANESCO', org: 'F. Plastic', sheet: 'BANCO', tienda: 'A' } },
  { path: '/home/pc-ll/Descargas/GASTOS FERRE.PDF', expected: { tipo: 'GASTO', banco: null, org: 'F. Plastic', sheet: 'TRANSACCIONES', tienda: 'A' } }
];

const results = [];

async function testFile(fileInfo, index) {
  const fileName = fileInfo.path.split('/').pop();
  const expected = fileInfo.expected;

  console.log('\n' + '='.repeat(80));
  console.log(`📁 ARCHIVO ${index + 1}/6: ${fileName}`);
  console.log('='.repeat(80));

  console.log('\n📋 EXPECTATIVAS:');
  console.log(`   Tipo: ${expected.tipo}`);
  console.log(`   Banco: ${expected.banco || 'N/A'}`);
  console.log(`   Org: ${expected.org}`);
  console.log(`   Hoja: ${expected.sheet}`);
  console.log(`   Tienda: ${expected.tienda}`);

  try {
    // Read and encode file
    const file = fs.readFileSync(fileInfo.path);
    const base64 = file.toString('base64');

    console.log('\n🚀 Enviando a API...');
    console.log(`   Tamaño: ${(file.length / 1024).toFixed(2)} KB`);

    const startTime = Date.now();

    const response = await axios.post('https://processaccountingetl-116783101141.us-central1.run.app', {
      tipo: 'PROCESAMIENTO_ARCHIVO',
      fileData: base64,
      fileName: fileName,
      persona: 'Test Completo Backend',
      skipDuplicates: true
    }, {
      timeout: 300000
    });

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    const data = response.data;

    console.log(`\n✅ RESPUESTA RECIBIDA en ${elapsed}s`);

    // VERIFICACIONES
    const checks = {
      classification: {
        exists: !!data.classification,
        tipo: data.classification?.tipo === expected.tipo,
        banco: data.classification?.banco === expected.banco,
        org: data.classification?.organizacion === expected.org,
        sheet: data.classification?.sheetName === expected.sheet
      },
      driveFile: {
        exists: !!data.driveFile,
        hasFileId: !!data.driveFile?.fileId,
        hasFileName: !!data.driveFile?.fileName,
        hasWebViewLink: !!data.driveFile?.webViewLink,
        hasWebContentLink: !!data.driveFile?.webContentLink
      },
      stats: {
        hasExtracted: data.stats?.extracted > 0,
        hasWritten: data.stats?.written >= 0,
        hasDuplicates: typeof data.stats?.duplicates === 'number'
      },
      usage: {
        hasTokens: data.usage?.tokensUsed > 0,
        hasCost: data.usage?.cost > 0
      },
      duration: !!data.duration
    };

    // Print checks
    console.log('\n🔍 VERIFICACIONES:');
    console.log('\n   📊 CLASIFICACIÓN:');
    console.log(`      Existe: ${checks.classification.exists ? '✅' : '❌'}`);
    console.log(`      Tipo correcto: ${checks.classification.tipo ? '✅' : '❌'} (esperado: ${expected.tipo}, obtenido: ${data.classification?.tipo})`);
    console.log(`      Banco correcto: ${checks.classification.banco ? '✅' : '❌'} (esperado: ${expected.banco || 'null'}, obtenido: ${data.classification?.banco || 'null'})`);
    console.log(`      Org correcta: ${checks.classification.org ? '✅' : '❌'} (esperado: ${expected.org}, obtenido: ${data.classification?.organizacion})`);
    console.log(`      Hoja correcta: ${checks.classification.sheet ? '✅' : '❌'} (esperado: ${expected.sheet}, obtenido: ${data.classification?.sheetName})`);

    console.log('\n   📤 DRIVE FILE:');
    console.log(`      Existe: ${checks.driveFile.exists ? '✅' : '❌'}`);
    console.log(`      Tiene fileId: ${checks.driveFile.hasFileId ? '✅' : '❌'}`);
    console.log(`      Tiene fileName: ${checks.driveFile.hasFileName ? '✅' : '❌'}`);
    console.log(`      Tiene webViewLink: ${checks.driveFile.hasWebViewLink ? '✅' : '❌'}`);
    console.log(`      Tiene webContentLink: ${checks.driveFile.hasWebContentLink ? '✅' : '❌'}`);

    if (data.driveFile) {
      console.log(`\n      🔗 Links:`);
      console.log(`         View: ${data.driveFile.webViewLink}`);
      console.log(`         File: ${data.driveFile.fileName}`);
    }

    console.log('\n   📈 STATS:');
    console.log(`      Extraídas > 0: ${checks.stats.hasExtracted ? '✅' : '❌'} (${data.stats?.extracted})`);
    console.log(`      Escritas ≥ 0: ${checks.stats.hasWritten ? '✅' : '❌'} (${data.stats?.written})`);
    console.log(`      Duplicados: ${checks.stats.hasDuplicates ? '✅' : '❌'} (${data.stats?.duplicates})`);

    console.log('\n   💰 USAGE:');
    console.log(`      Tokens > 0: ${checks.usage.hasTokens ? '✅' : '❌'} (${data.usage?.tokensUsed})`);
    console.log(`      Cost > 0: ${checks.usage.hasCost ? '✅' : '❌'} ($${data.usage?.cost?.toFixed(4)})`);

    console.log('\n   ⏱️  DURATION:');
    console.log(`      Existe: ${checks.duration ? '✅' : '❌'} (${data.duration})`);

    // Calculate success
    const allChecks = [
      ...Object.values(checks.classification),
      ...Object.values(checks.driveFile),
      ...Object.values(checks.stats),
      ...Object.values(checks.usage),
      checks.duration
    ];

    const passed = allChecks.filter(Boolean).length;
    const total = allChecks.length;
    const successRate = ((passed / total) * 100).toFixed(1);

    console.log(`\n   🎯 RESULTADO: ${passed}/${total} checks pasados (${successRate}%)`);

    results.push({
      file: fileName,
      success: passed === total,
      passed,
      total,
      successRate,
      data: {
        classification: data.classification,
        driveFile: data.driveFile,
        stats: data.stats,
        usage: data.usage
      }
    });

  } catch (error) {
    console.error('\n❌ ERROR:', error.message);
    if (error.response) {
      console.error('Response:', error.response.data);
    }

    results.push({
      file: fileName,
      success: false,
      error: error.message
    });
  }
}

async function runAllTests() {
  console.log('\n' + '█'.repeat(80));
  console.log('█' + ' '.repeat(78) + '█');
  console.log('█' + '  🧪 PRUEBA COMPLETA DEL SISTEMA - BACKEND API'.padEnd(78) + '█');
  console.log('█' + '  6 archivos | Clasificación | Drive Upload | Extracción'.padEnd(78) + '█');
  console.log('█' + ' '.repeat(78) + '█');
  console.log('█'.repeat(80));

  for (let i = 0; i < files.length; i++) {
    await testFile(files[i], i);

    // Wait a bit between files
    if (i < files.length - 1) {
      console.log('\n⏳ Esperando 3 segundos antes del siguiente archivo...');
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }

  // Print summary
  console.log('\n' + '='.repeat(80));
  console.log('📊 RESUMEN FINAL');
  console.log('='.repeat(80));

  console.log('\n| Archivo                    | Resultado | Checks    | Tasa    |');
  console.log('|----------------------------|-----------|-----------|---------|');

  results.forEach(r => {
    const status = r.success ? '✅ PASS' : '❌ FAIL';
    const checks = r.passed ? `${r.passed}/${r.total}` : 'ERROR';
    const rate = r.successRate ? `${r.successRate}%` : 'N/A';
    console.log(`| ${r.file.padEnd(26)} | ${status.padEnd(9)} | ${checks.padEnd(9)} | ${rate.padEnd(7)} |`);
  });

  const totalSuccess = results.filter(r => r.success).length;
  const totalFiles = results.length;
  const overallRate = ((totalSuccess / totalFiles) * 100).toFixed(1);

  console.log('\n' + '='.repeat(80));
  console.log(`🎯 RESULTADO GENERAL: ${totalSuccess}/${totalFiles} archivos exitosos (${overallRate}%)`);
  console.log('='.repeat(80));
}

runAllTests().catch(console.error);
