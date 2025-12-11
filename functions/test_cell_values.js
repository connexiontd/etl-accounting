const XLSX = require('xlsx');
const fs = require('fs');

const filePath = '/home/pc-ll/Descargas/CON2/06-BANCRECER ALFREDO.xls';
const buffer = fs.readFileSync(filePath);

console.log('=== Análisis de valores de celdas ===\n');

const workbook = XLSX.read(buffer, { type: 'buffer' });
const sheet = workbook.Sheets[workbook.SheetNames[0]];

// Ver estructura de algunas celdas
console.log('Celda D2 (primer monto):');
console.log(JSON.stringify(sheet['D2'], null, 2));

console.log('\nCelda D12 (monto 25071.36):');
console.log(JSON.stringify(sheet['D12'], null, 2));

console.log('\nCelda D13:');
console.log(JSON.stringify(sheet['D13'], null, 2));

// Ver si hay formato definido
console.log('\n=== Formatos de número ===');
if (workbook.Sheets[workbook.SheetNames[0]]['!cols']) {
  console.log('Columnas:', workbook.Sheets[workbook.SheetNames[0]]['!cols']);
}

// Ver el rango
console.log('\nRango:', sheet['!ref']);

// Intentar con diferentes opciones de lectura
console.log('\n=== Comparación de opciones de lectura ===');

const wb1 = XLSX.read(buffer, { type: 'buffer', raw: true });
const wb2 = XLSX.read(buffer, { type: 'buffer', raw: false });
const wb3 = XLSX.read(buffer, { type: 'buffer', cellText: true });

const s1 = wb1.Sheets[wb1.SheetNames[0]];
const s2 = wb2.Sheets[wb2.SheetNames[0]];
const s3 = wb3.Sheets[wb3.SheetNames[0]];

console.log('D12 con raw:true  ->', s1['D12']);
console.log('D12 con raw:false ->', s2['D12']);
console.log('D12 con cellText  ->', s3['D12']);
