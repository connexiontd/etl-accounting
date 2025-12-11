const fs = require('fs');
const { extractExcelContent } = require('./services/fileContentExtractor');

async function test() {
  const filePath = '/home/pc-ll/Descargas/CON2/06-BANCRECER ALFREDO.xls';
  const buffer = fs.readFileSync(filePath);

  console.log('=== Test Flujo Completo (API + Normalización) ===\n');

  const pages = await extractExcelContent(buffer, '06-BANCRECER ALFREDO.xls');

  console.log('Formato:', pages[0].format);
  console.log('Filas:', pages[0].rowCount);
  console.log('\n=== CSV Final (lo que verá Claude) ===\n');
  console.log(pages[0].content);

  // Verificar montos clave
  console.log('\n=== Verificación ===');
  const lines = pages[0].content.split('\n');
  const checks = [
    { expected: '36384.55', desc: 'TDB CAPIT' },
    { expected: '25071.36', desc: 'Pago 25071' },
    { expected: '170000', desc: 'TRANS.CTAS 170000' }
  ];

  checks.forEach(check => {
    const found = lines.some(l => l.includes(check.expected));
    console.log(found ? '✅' : '❌', check.desc, '->', check.expected);
  });
}

test().catch(console.error);
