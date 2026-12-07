/* Vista previa: node checks/preview.cjs. Sin paquetes ni acceso a otras carpetas. */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = fs.realpathSync(path.resolve(__dirname, '..'));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif'
};
const allowed = /^\/(?:index\.html|favicon\.ico|legal\/(?:aviso-legal|politica-de-privacidad|politica-de-cookies)\.html|legal\/legal\.css|styles\.css|js\/(?:access|i18n|viewer|product-3d|contact|analytics|ores|props-3d|mosto)\.js|js\/vendor\/(?:gsap\.min\.js|ScrollTrigger\.min\.js|lenis\.min\.js|lenis\.css|three\.min\.js|gltf-loader\.min\.js)|assets\/(?:(?:editorial|hojas|images|minerales)\/[\w \u00C0-\u017F.-]+\.(?:svg|png|jpe?g|webp|avif)|fonts\/(?:fonts\.css|[\w-]+\.woff2)|modelos\/(?:[\w-]+\/)*[\w-]+\.(?:glb|gltf|bin|png|jpe?g|webp)))$/i;
const csp = "default-src 'none'; script-src 'self' https://www.googletagmanager.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.google-analytics.com https://www.googletagmanager.com; font-src 'self'; connect-src 'self' data: blob: https://script.google.com https://script.googleusercontent.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const securityHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': csp
};
const samePath = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;

function respond(req, res) {
  for (const [name, value] of Object.entries(securityHeaders)) res.setHeader(name, value);
  if (req.headers.host && !/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/i.test(req.headers.host)) {
    res.writeHead(403);
    res.end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }
  let pathname;
  // Revisar segmentos antes de normalizar evita que URL o Windows oculten traversal.
  try { pathname = decodeURIComponent(String(req.url || '/').split(/[?#]/)[0]); }
  catch { res.writeHead(400); res.end(); return; }
  if (!pathname.startsWith('/') || /[\x00-\x1f\x7f]/.test(pathname) || (pathname !== '/' && pathname.slice(1).split('/').some(segment =>
    !segment || segment.startsWith('.') || /[. ]$/.test(segment) ||
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment)))) {
    res.writeHead(404); res.end(); return;
  }
  if (pathname === '/') pathname = '/index.html';
  if (!allowed.test(pathname)) { res.writeHead(404); res.end(); return; }
  const filename = path.resolve(root, '.' + pathname);
  if (!filename.startsWith(root + path.sep)) { res.writeHead(404); res.end(); return; }
  fs.realpath(filename, (error, resolved) => {
    if (error || !samePath(filename, resolved)) { res.writeHead(404); res.end(); return; }
    fs.readFile(resolved, (readError, data) => {
      if (readError) { res.writeHead(404); res.end(); return; }
      const ext = path.extname(resolved).toLowerCase();
      if (ext === '.svg') res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.writeHead(200, { 'Content-Type': types[ext], 'Content-Length': data.length });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  });
}
if (require.main === module) {
  const server = http.createServer(respond);
  server.on('error', error => { console.error(error.message); process.exitCode = 1; });
  server.listen(Number(process.env.PORT || 8766), '127.0.0.1', () => console.log('Vista previa: http://127.0.0.1:' + (process.env.PORT || 8766) + '/'));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
}
module.exports = { respond };
