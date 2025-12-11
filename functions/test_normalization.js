/**
 * Test de normalización de números europeos
 */

const fs = require('fs');
const { extractExcelContent } = require('./services/fileContentExtractor');

const filePath = '/home/pc-ll/Descargas/CON2/06-BANCRECER ALFREDO.xls';
const buffer = fs.readFileSync(filePath);

console.log('=== Test de Normalización de Números Europeos ===\n');
console.log('Archivo:', filePath);
console.log('');

const pages = extractExcelContent(buffer, '06-BANCRECER ALFREDO.xls');

console.log('\n=== CSV Normalizado (lo que verá Claude) ===\n');
console.log(pages[0].content);

console.log('\n=== Verificación de montos ===');
const lines = pages[0].content.split('\n');
lines.slice(1, 6).forEach((line, i) => {
  const cols = line.split(',');
  console.log(`Fila ${i+1}: Monto = ${cols[3]}, Balance = ${cols[4]}`);
});

// Test de la función normalizeEuropeanNumber
console.log('\n=== Test unitario de normalización ===');
const testCases = [
  ['25.071,36', '25071.36'],
  ['1.199.375,98', '1199375.98'],
  ['-74.898,00', '-74898.00'],
  ['500,00', '500.00'],
  ['TRANS.CTAS', 'TRANS.CTAS'],  // No debe cambiar texto
  ['2025/11/06', '2025/11/06'],   // No debe cambiar fechas
  ['123', '123'],                  // Números sin formato europeo
  ['-200', '-200'],                // Números negativos simples
];

// Importar la función directamente
const { normalizeEuropeanNumber } = require('./services/fileContentExtractor');

testCases.forEach(([input, expected]) => {
  // Si no está exportada, skip
  if (typeof normalizeEuropeanNumber === 'function') {
    const result = normalizeEuropeanNumber(input);
    const pass = result === expected ? '✅' : '❌';
    console.log(`${pass} "${input}" → "${result}" (esperado: "${expected}")`);
  }
});
