const https = require('https');
const fs = require('fs');

const filePath = '/home/pc-ll/Descargas/CON2/06-BANCRECER ALFREDO.xls';
const buffer = fs.readFileSync(filePath);

const postData = JSON.stringify({
  fileData: buffer.toString('base64'),
  fileName: '06-BANCRECER ALFREDO.xls',
  tipo: 'BANCO',
  org: 'pinco norte'
});

const options = {
  hostname: 'processaccountingetl-116783101141.us-central1.run.app',
  port: 443,
  path: '/async',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(postData)
  }
};

console.log('Subiendo 06-BANCRECER ALFREDO.xls...\n');

const req = https.request(options, (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    console.log('Respuesta:', data);
  });
});

req.on('error', console.error);
req.write(postData);
req.end();
