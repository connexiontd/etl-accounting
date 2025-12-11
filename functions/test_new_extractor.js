const fs = require('fs');
const { extractExcelContent } = require('./services/fileContentExtractor');

const filePath = '/home/pc-ll/Descargas/CON2/06-BANCRECER ALFREDO.xls';
const buffer = fs.readFileSync(filePath);

console.log('=== Test del Nuevo Extractor (LibreOffice + Normalización) ===\n');

const pages = extractExcelContent(buffer, '06-BANCRECER ALFREDO.xls');

console.log('\nFormato usado:', pages[0].format);
console.log('Filas:', pages[0].rowCount);
console.log('\n=== Contenido CSV (lo que verá Claude) ===\n');
console.log(pages[0].content);

// Verificar montos específicos
console.log('\n=== Verificación de montos clave ===');
const lines = pages[0].content.split('\n');
const header = lines[0];
console.log('Header:', header);

// Buscar montos específicos que deberían ser grandes
const expectedValues = {
  '36384': 'TDB CAPIT',
  '37345': 'Banesco Pago Movil (37345)',
  '25071': 'Banesco Pago Movil (25071)',
  '16191': 'Banesco Pago Movil (16191)'
};

lines.slice(1).forEach((line, i) => {
  for (const [val, desc] of Object.entries(expectedValues)) {
    if (line.includes(val)) {
      console.log(`✅ Fila ${i+1}: Encontrado ${val} - ${line.substring(0, 60)}`);
    }
  }
});
