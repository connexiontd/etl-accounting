const XLSX = require('xlsx');
const fs = require('fs');

const filePath = '/home/pc-ll/Descargas/CON2/06-BANCRECER ALFREDO.xls';
const buffer = fs.readFileSync(filePath);

// Leer el archivo Excel
const workbook = XLSX.read(buffer, { type: 'buffer' });

console.log('=== Extracción de BANCRECER ALFREDO.xls ===\n');
console.log('Hojas:', workbook.SheetNames);

const sheet = workbook.Sheets[workbook.SheetNames[0]];

// Versión CSV (lo que se envía a Claude)
console.log('\n=== CSV Output (lo que ve Claude) ===');
const csvContent = XLSX.utils.sheet_to_csv(sheet);
console.log(csvContent);

// Versión JSON para ver los tipos
console.log('\n=== JSON (valores crudos) ===');
const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true });
jsonData.slice(0, 5).forEach((row, i) => {
  console.log('Fila ' + i + ':', JSON.stringify(row));
});

// Ver celdas específicas
console.log('\n=== Celdas específicas (D2, D3 = Monto) ===');
console.log('D2:', sheet['D2']);
console.log('D3:', sheet['D3']);
console.log('D13:', sheet['D13']); // Donde debería estar 25071.36
