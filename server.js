// Serves the game on your local network.
//   HTTPS (for the Quest):  https://<this-PC's-IP>:8443
//   HTTP  (desktop only):   http://localhost:8080
// The certificate is self-signed, so the Quest Browser shows a warning once: choose Advanced -> Proceed.
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = __dirname;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};
const ALLOWED = ['index.html', 'src', 'vendor'];

function handler(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(ROOT, p));
  const rel = path.relative(ROOT, file);
  if (rel.startsWith('..') || !ALLOWED.some((a) => rel === a || rel.startsWith(a + path.sep))) {
    res.writeHead(404); return res.end('Not found');
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

http.createServer(handler).listen(8080, '0.0.0.0');

const key = path.join(ROOT, 'certs', 'key.pem'), cert = path.join(ROOT, 'certs', 'cert.pem');
if (fs.existsSync(key) && fs.existsSync(cert)) {
  https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, handler).listen(8443, '0.0.0.0');
} else {
  console.log('No certs/ folder found, so HTTPS is off. See README.md to create one.');
}

const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
console.log('Knuckle Run is running.');
console.log('  Desktop preview: http://localhost:8080');
for (const ip of ips) console.log(`  On your Quest:   https://${ip}:8443`);
console.log('Press Ctrl+C to stop.');
