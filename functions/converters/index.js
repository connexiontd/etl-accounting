/**
 * Excel to CSV Converter Service
 *
 * Microservicio que convierte archivos XLS/XLSX a CSV usando LibreOffice
 * LibreOffice interpreta correctamente el formato numérico europeo/venezolano
 */

const express = require('express');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const app = express();
app.use(express.json({ limit: '50mb' }));

/**
 * Health check
 */
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'excel-converter' });
});

/**
 * POST /convert
 *
 * Body: {
 *   fileData: string (base64),
 *   fileName: string
 * }
 *
 * Response: {
 *   success: boolean,
 *   csvContent: string,
 *   originalFileName: string
 * }
 */
app.post('/convert', async (req, res) => {
  const { fileData, fileName } = req.body;

  if (!fileData || !fileName) {
    return res.status(400).json({
      success: false,
      error: 'Se requiere fileData (base64) y fileName'
    });
  }

  const tmpDir = os.tmpdir();
  const uniqueId = Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  const inputPath = path.join(tmpDir, `input_${uniqueId}_${fileName}`);
  const outputDir = path.join(tmpDir, `output_${uniqueId}`);

  try {
    // Crear directorio de salida
    fs.mkdirSync(outputDir, { recursive: true });

    // Decodificar y escribir archivo
    const buffer = Buffer.from(fileData, 'base64');
    fs.writeFileSync(inputPath, buffer);

    console.log(`Convirtiendo: ${fileName} (${buffer.length} bytes)`);

    // Convertir con LibreOffice
    const cmd = `libreoffice --headless --convert-to csv --outdir "${outputDir}" "${inputPath}"`;
    execSync(cmd, { timeout: 60000 });

    // Buscar archivo CSV resultante
    const files = fs.readdirSync(outputDir).filter(f => f.endsWith('.csv'));

    if (files.length === 0) {
      throw new Error('LibreOffice no generó archivo CSV');
    }

    const csvPath = path.join(outputDir, files[0]);
    const csvContent = fs.readFileSync(csvPath, 'utf-8');

    console.log(`Conversión exitosa: ${fileName} -> ${files[0]} (${csvContent.length} chars)`);

    res.json({
      success: true,
      csvContent,
      originalFileName: fileName,
      convertedFileName: files[0]
    });

  } catch (error) {
    console.error(`Error convirtiendo ${fileName}:`, error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });

  } finally {
    // Limpiar archivos temporales
    try {
      if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
      if (fs.existsSync(outputDir)) {
        fs.readdirSync(outputDir).forEach(f => fs.unlinkSync(path.join(outputDir, f)));
        fs.rmdirSync(outputDir);
      }
    } catch (e) {
      // Ignorar errores de limpieza
    }
  }
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(`Excel Converter Service running on port ${PORT}`);
});
