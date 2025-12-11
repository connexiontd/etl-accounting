/**
 * ANÁLISIS DE PATRONES EN ARCHIVOS XLSX/XLS REALES
 */

const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

function analyzeWorkbook(filePath, fileName) {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`📊 ${fileName}`);
  console.log(`${'='.repeat(80)}`);

  try {
    const workbook = XLSX.readFile(filePath);
    const sheetNames = workbook.SheetNames;

    console.log(`Hojas: ${sheetNames.join(', ')}`);

    sheetNames.forEach((sheetName, idx) => {
      const worksheet = workbook.Sheets[sheetName];
      const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

      console.log(`\n📄 Hoja: "${sheetName}" (${data.length} filas)`);

      // Mostrar primeras 15 filas
      console.log('-'.repeat(80));
      data.slice(0, 15).forEach((row, i) => {
        if (row && row.length > 0) {
          const rowStr = row.map(cell => {
            if (cell === null || cell === undefined) return '';
            return String(cell).substring(0, 50);
          }).join(' | ');

          if (rowStr.trim().length > 0) {
            console.log(`${String(i + 1).padStart(2, '0')}: ${rowStr}`);
          }
        }
      });

      // Análisis de columnas
      if (data.length > 0) {
        const headers = data[0];
        console.log(`\n📋 Columnas detectadas: ${headers.filter(h => h).length}`);
        headers.forEach((header, idx) => {
          if (header) {
            console.log(`   [${idx}] ${header}`);
          }
        });
      }
    });

  } catch (error) {
    console.error(`❌ Error procesando ${fileName}:`, error.message);
  }
}

async function main() {
  const directories = [
    '/home/pc-ll/Descargas/CON/as',
    '/home/pc-ll/Descargas/CON2'
  ];

  console.log('🔍 ANÁLISIS DE ARCHIVOS XLSX/XLS REALES');
  console.log('='.repeat(80));

  for (const dir of directories) {
    if (!fs.existsSync(dir)) {
      console.log(`❌ Directorio no encontrado: ${dir}`);
      continue;
    }

    console.log(`\n📁 Directorio: ${dir}`);

    const files = fs.readdirSync(dir).filter(f =>
      f.endsWith('.xlsx') || f.endsWith('.xls') || f.endsWith('.XLS')
    );

    for (const file of files.slice(0, 10)) { // Limitar a 10 archivos
      const filePath = path.join(dir, file);
      analyzeWorkbook(filePath, file);
    }
  }

  console.log('\n' + '='.repeat(80));
  console.log('✅ ANÁLISIS COMPLETADO');
  console.log('='.repeat(80));
}

main().catch(console.error);
