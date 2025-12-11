/**
 * ANÁLISIS DE PATRONES EN ARCHIVOS BANCARIOS REALES
 * Extrae patrones de descripciones para mejorar el scoring
 */

const fs = require('fs');
const { exec } = require('child_process');
const util = require('util');

const execPromise = util.promisify(exec);

async function extractTextFromPDF(pdfPath) {
  try {
    // Usar pdftotext (parte de poppler-utils)
    const { stdout } = await execPromise(`pdftotext "${pdfPath}" -`);
    return stdout;
  } catch (error) {
    console.error(`Error extrayendo texto de ${pdfPath}:`, error.message);
    return '';
  }
}

function extractBankDescriptions(text, bankName) {
  const descriptions = [];
  const lines = text.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();

    // Buscar líneas que parezcan descripciones bancarias
    if (
      trimmed.length > 10 &&
      (
        /TRF|TDD|TDC|ZELLE|PAGO|MOVIL|COMPRA|ABONO|RETIRO|DEBITO|CREDITO/i.test(trimmed) ||
        /\d{1,3}[.,]\d{2,3}[.,]\d{2}/i.test(trimmed) // Contiene montos
      )
    ) {
      descriptions.push(trimmed);
    }
  }

  return descriptions;
}

function analyzePatterns(descriptions, bankName) {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`📄 ${bankName}`);
  console.log(`${'='.repeat(80)}`);
  console.log(`Total líneas relevantes: ${descriptions.length}`);
  console.log('');

  // Análisis de palabras clave
  const keywords = {};
  const methods = {
    'ZELLE': 0,
    'TRF': 0,
    'TDD': 0,
    'TDC': 0,
    'PAGO MOVIL': 0,
    'COMPRA': 0,
    'ABONO': 0,
    'DEBITO': 0,
    'CREDITO': 0
  };

  descriptions.forEach(desc => {
    const upper = desc.toUpperCase();

    // Contar métodos
    if (/ZELLE/i.test(upper)) methods['ZELLE']++;
    if (/TRF/i.test(upper)) methods['TRF']++;
    if (/TDD/i.test(upper)) methods['TDD']++;
    if (/TDC/i.test(upper)) methods['TDC']++;
    if (/PAGO\s+MOVIL/i.test(upper)) methods['PAGO MOVIL']++;
    if (/COMPRA/i.test(upper)) methods['COMPRA']++;
    if (/ABONO/i.test(upper)) methods['ABONO']++;
    if (/DEBITO/i.test(upper)) methods['DEBITO']++;
    if (/CREDITO/i.test(upper)) methods['CREDITO']++;
  });

  console.log('📊 MÉTODOS DETECTADOS:');
  Object.entries(methods)
    .filter(([_, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .forEach(([method, count]) => {
      console.log(`   ${method}: ${count}`);
    });

  console.log('');
  console.log('📝 EJEMPLOS DE DESCRIPCIONES (primeras 20):');
  console.log('-'.repeat(80));
  descriptions.slice(0, 20).forEach((desc, i) => {
    console.log(`${(i + 1).toString().padStart(2, '0')}. ${desc}`);
  });
}

async function main() {
  const files = [
    { path: '/home/pc-ll/Descargas/CON/Banco BNC.pdf', name: 'Banco BNC' },
    { path: '/home/pc-ll/Descargas/CON/BancrecerAlfredo 2025.pdf', name: 'Bancreer Alfredo' },
    { path: '/home/pc-ll/Descargas/CON/BancrecerSilvia_2025.pdf', name: 'Bancreer Silvia' },
    { path: '/home/pc-ll/Descargas/CON/Banesco_Ferreplastic - J405523050 (29).pdf', name: 'Banesco Ferreplastic' },
    { path: '/home/pc-ll/Descargas/CON/REPORTE_DE_TRANSFERENCIA - Sheet.pdf', name: 'Reporte Transferencia' },
    { path: '/home/pc-ll/Descargas/CON/REPORTE_ZELLE - Sheet.pdf', name: 'Reporte Zelle' }
  ];

  console.log('🔍 ANÁLISIS DE PATRONES EN ARCHIVOS BANCARIOS');
  console.log('='.repeat(80));

  for (const file of files) {
    if (fs.existsSync(file.path)) {
      const text = await extractTextFromPDF(file.path);
      const descriptions = extractBankDescriptions(text, file.name);
      analyzePatterns(descriptions, file.name);
    } else {
      console.log(`❌ Archivo no encontrado: ${file.path}`);
    }
  }

  console.log('\n' + '='.repeat(80));
  console.log('✅ ANÁLISIS COMPLETADO');
  console.log('='.repeat(80));
}

main().catch(console.error);
