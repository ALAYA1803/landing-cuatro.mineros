/* Vista previa: node checks/preview.cjs. Sin paquetes ni acceso a otras carpetas. */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif'
};
const allowed = /^\/(?:index\.html|styles\.css|js\/(?:viewer|product-3d)\.js|js\/vendor\/[a-zA-Z0-9_.-]+\.(?:js|css)|assets\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.\s\u00C0-\u017F-]+\.(?:woff2|css|svg|png|jpe?g|webp|avif|glb|gltf|bin)|reference\/[^/\\\0]+\.jpe?g)$/i;
function respond(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }
  let pathname;
  // Revisar segmentos antes de normalizar evita que URL o Windows oculten traversal.
  try { pathname = decodeURIComponent(String(req.url || '/').split(/[?#]/)[0]); }
  catch { res.writeHead(400); res.end(); return; }
  if (/[\\\0]/.test(pathname) || /%[\da-f]{2}/i.test(pathname) || pathname.split('/').some(segment => segment === '.' || segment === '..')) {
    res.writeHead(404); res.end(); return;
  }
  if (pathname === '/') pathname = '/index.html';
  if (!allowed.test(pathname)) { res.writeHead(404); res.end(); return; }
  const filename = path.resolve(root, '.' + pathname);
  if (!filename.startsWith(root + path.sep)) { res.writeHead(404); res.end(); return; }
  fs.readFile(filename, (error, data) => {
    if (error) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {
      'Content-Type': types[path.extname(filename).toLowerCase()] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}
if (require.main === module) {
  const server = http.createServer(respond);
  server.on('error', error => { console.error(error.message); process.exitCode = 1; });
  server.listen(Number(process.env.PORT || 8766), '127.0.0.1', () => console.log('Vista previa: http://127.0.0.1:' + (process.env.PORT || 8766) + '/'));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
}
module.exports = { respond };
