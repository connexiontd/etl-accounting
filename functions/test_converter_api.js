const https = require('https');
const fs = require('fs');

const filePath = '/home/pc-ll/Descargas/CON2/06-BANCRECER ALFREDO.xls';
const buffer = fs.readFileSync(filePath);

console.log('=== Test del Servicio de Conversión ===\n');
console.log('Archivo:', filePath);
console.log('Tamaño:', buffer.length, 'bytes\n');

const postData = JSON.stringify({
  fileData: buffer.toString('base64'),
  fileName: '06-BANCRECER ALFREDO.xls'
});

const options = {
  hostname: 'excel-converter-116783101141.us-central1.run.app',
  port: 443,
  path: '/convert',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(postData)
  }
};

console.log('Enviando solicitud...\n');

const req = https.request(options, (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    try {
      const result = JSON.parse(data);
      if (result.success) {
        console.log('✅ Conversión exitosa!\n');
        console.log('=== CSV Resultante ===\n');
        console.log(result.csvContent);
      } else {
        console.log('❌ Error:', result.error);
      }
    } catch (e) {
      console.log('Error parseando respuesta:', e.message);
      console.log('Data:', data.substring(0, 500));
    }
  });
});

req.on('error', (e) => {
  console.error('Error de conexión:', e.message);
});

req.write(postData);
req.end();
