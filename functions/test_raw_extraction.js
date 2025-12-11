const XLSX = require('xlsx');
const fs = require('fs');

const filePath = '/home/pc-ll/Descargas/CON2/06-BANCRECER ALFREDO.xls';
const buffer = fs.readFileSync(filePath);

console.log('=== Extracción con raw:true ===\n');

const workbook = XLSX.read(buffer, { type: 'buffer' });
const sheet = workbook.Sheets[workbook.SheetNames[0]];

// Usar sheet_to_json con raw: true para obtener valores originales
const data = XLSX.utils.sheet_to_json(sheet, {
  header: 1,
  raw: true,
  defval: ''
});

console.log('Primeras 5 filas con raw:true:');
data.slice(0, 6).forEach((row, i) => {
  console.log(`Fila ${i}:`, row);
});

// Ahora comparar con dateNF para fechas
console.log('\n=== Con blankrows:false ===');
const data2 = XLSX.utils.sheet_to_json(sheet, {
  header: 1,
  raw: true,
  blankrows: false
});

data2.slice(0, 6).forEach((row, i) => {
  console.log(`Fila ${i}:`, row);
});

// Ver formato de celda específica
console.log('\n=== Celdas D específicas ===');
for (let i = 2; i <= 15; i++) {
  const cell = sheet[`D${i}`];
  if (cell) {
    console.log(`D${i}: v=${cell.v}, t=${cell.t}, w=${cell.w || 'N/A'}`);
  }
}
