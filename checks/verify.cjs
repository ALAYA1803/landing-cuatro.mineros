/* Comprobaciones locales sin paquetes: node checks/verify.cjs.
   Validan contenido, recursos, semántica y HTTP. No sustituyen la revisión visual. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

function parseHTML(input) {
  const document = { tag: '#document', attrs: {}, children: [] };
  const stack = [document];
  for (const match of input.matchAll(/<!--[\s\S]*?-->|<![^>]*>|<\/?[\w-]+\b[^>]*>|[^<]+/g)) {
    const token = match[0];
    if (token.startsWith('<!')) continue;
    if (token.startsWith('</')) {
      const tag = /^<\/([\w-]+)/.exec(token)[1].toLowerCase();
      while (stack.length > 1) if (stack.pop().tag === tag) break;
      continue;
    }
    if (!token.startsWith('<')) { stack.at(-1).children.push(token); continue; }
    const tag = /^<([\w-]+)/.exec(token)[1].toLowerCase();
    const attrs = {};
    for (const attr of token.slice(tag.length + 1, -1).matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      attrs[attr[1].toLowerCase()] = attr[2] ?? attr[3] ?? attr[4] ?? '';
    }
    const node = { tag, attrs, children: [] };
    stack.at(-1).children.push(node);
    if (!voidTags.has(tag) && !token.endsWith('/>')) stack.push(node);
  }
  return document;
}
function descendants(node) {
  return node.children.flatMap(child => typeof child === 'string' ? [] : [child, ...descendants(child)]);
}
function decodeEntities(value) {
  return value.replace(/&#(x[\da-f]+|\d+);|&(amp|quot|apos|lt|gt|nbsp);/gi, (_, numeric, named) => {
    if (numeric) return String.fromCodePoint(numeric[0].toLowerCase() === 'x' ? parseInt(numeric.slice(1), 16) : Number(numeric));
    return { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }[named.toLowerCase()];
  });
}
function content(node) {
  if (['script', 'style', 'template'].includes(node.tag) || 'hidden' in node.attrs) return '';
  return decodeEntities(node.children.map(child => typeof child === 'string' ? child : content(child)).join(' ')).replace(/\s+/g, ' ').trim();
}
const nodes = descendants(parseHTML(html));
const byId = new Map();
for (const node of nodes.filter(node => node.attrs.id)) {
  assert.ok(!byId.has(node.attrs.id), `ID duplicado: ${node.attrs.id}`);
  byId.set(node.attrs.id, node);
}
assert.match(nodes.find(node => node.tag === 'html')?.attrs.lang || '', /^es(?:-|$)/, 'El idioma del documento debe ser español');
assert.equal(nodes.filter(node => node.tag === 'main').length, 1, 'Debe haber un único main');
assert.equal(nodes.filter(node => node.tag === 'h1').length, 1, 'Debe haber un único h1');
assert.ok(content(nodes.find(node => node.tag === 'h1')).length > 5, 'El titular debe existir en el HTML estático');
assert.ok(content(nodes.find(node => node.tag === 'title') || { tag: '', attrs: {}, children: [] }).length > 5, 'Falta título de página');
assert.ok(nodes.some(node => node.tag === 'meta' && node.attrs.name === 'description' && node.attrs.content?.length > 30), 'Falta descripción de página');
const body = nodes.find(node => node.tag === 'body');
const main = nodes.find(node => node.tag === 'main');
const landing = nodes.find(node => 'data-landing' in node.attrs);
const gate = nodes.find(node => 'data-access-gate' in node.attrs);
assert.ok(landing && !('hidden' in landing.attrs) && descendants(landing).includes(main), 'El contenido va en el HTML estático, sin hidden, para que Google lo indexe');
assert.ok(gate && !('hidden' in gate.attrs));
const gateButtons = descendants(gate).filter(node => node.tag === 'button');
assert.deepEqual(gateButtons.filter(node => 'data-access-answer' in node.attrs).map(node => node.attrs['data-access-answer']), ['yes', 'no']);
assert.equal(gateButtons.filter(node => 'data-access-retry' in node.attrs).length, 1);
const visibleText = content(body) + ' ' + content(main);
for (const node of nodes) {
  assert.ok(Object.keys(node.attrs).every(attr => !/^on/i.test(attr)), 'Los eventos se registran desde archivos JS');
  if (node.attrs.target === '_blank') {
    const rel = (node.attrs.rel || '').split(/\s+/);
    assert.ok(rel.includes('noopener') && rel.includes('noreferrer'));
  }
}
assert.doesNotMatch(visibleText, /aqu[ií]\s+va|lorem\s+ipsum|\bpendientes?\b|maqueta\s+geom[eé]trica|datos\s+por\s+verificar/i, 'La experiencia visible no debe contener anotaciones de desarrollo');
assert.doesNotMatch(visibleText, /jugo\s+de\s+uva|\b0[,.]0\s*%/i, 'No conservar denominaciones o graduaciones de los recursos provisionales');
assert.ok(content(main).length > 250, 'El contenido esencial debe existir sin inicializar JavaScript');
const chapterIds = ['inicio', 'historia', 'profundidad', 'origen', 'mapa-ica', 'tierra', 'fuego', 'oficio', 'producto', 'cocteleria', 'mosto-verde', 'contacto'];
const archive = byId.get('archivo-marca');
assert.ok(archive && 'hidden' in archive.attrs, 'El archivo se reserva hasta recibir imágenes propias');
assert.deepEqual(descendants(archive).map(node => node.attrs['data-archive-slot']).filter(Boolean),
  ['medallon', 'greca', 'territorio']);
const mainNodes = descendants(main);
let lastChapter = -1;
for (const id of chapterIds) {
  const chapter = byId.get(id);
  assert.equal(chapter?.tag, 'section', `Falta el capítulo ${id}`);
  const position = mainNodes.indexOf(chapter);
  assert.ok(position > lastChapter, 'Identidad, historia y origen deben preceder al producto y al cierre');
  lastChapter = position;
  assert.ok(descendants(chapter).some(node => /^h[1-6]$/.test(node.tag)), `${id} necesita un encabezado`);
  assert.ok(content(chapter).length > 20, `${id} debe contener texto estático útil`);
}
assert.ok(nodes.some(node => node.tag === 'nav'), 'Falta navegación semántica');
assert.ok(nodes.some(node => node.tag === 'a' && /^#/.test(node.attrs.href || '') && /saltar/i.test(content(node))), 'Falta enlace para saltar al contenido');

// Cada recurso se resuelve respecto al archivo que lo referencia, también desde CSS.
const resources = new Set(['index.html']);
const cssSources = new Map();
function localResource(value, fromFile, resource = true) {
  value = decodeEntities(value.trim());
  if (!value) return;
  if (value.startsWith('#')) {
    if (fromFile === 'index.html') assert.ok(byId.has(decodeURIComponent(value.slice(1))), `Ancla inexistente: ${value}`);
    return;
  }
  if (/^(?:mailto|tel):/i.test(value)) return;
  if (/^data:/i.test(value)) { assert.match(value, /^data:image\//i, 'Solo se permiten imágenes embebidas'); return; }
  if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(value)) {
    assert.ok(!resource && /^https:\/\//i.test(value), `Solo se permiten enlaces externos HTTPS: ${value}`);
    return;
  }
  assert.ok(!value.startsWith('/'), `Usar rutas relativas compatibles con apertura local: ${value}`);
  const pathname = decodeURIComponent(value.split(/[?#]/)[0]);
  const resolved = path.resolve(root, path.dirname(fromFile), pathname);
  assert.ok(resolved.startsWith(root + path.sep), `Recurso fuera del proyecto: ${value}`);
  assert.ok(fs.existsSync(resolved) && fs.statSync(resolved).isFile(), `Recurso inexistente: ${value} (desde ${fromFile})`);
  assert.ok(fs.statSync(resolved).size > 0, `Recurso vacío: ${value}`);
  const relative = path.relative(root, resolved).split(path.sep).join('/');
  resources.add(relative);
  if (/\.css$/i.test(relative) && !cssSources.has(relative)) {
    const stylesheet = fs.readFileSync(resolved, 'utf8');
    cssSources.set(relative, stylesheet);
    cssResources(stylesheet, relative);
  }
}
function cssResources(source, filename) {
  source = source.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of source.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/g)) localResource(match[1] ?? match[2] ?? match[3], filename);
  for (const match of source.matchAll(/@import\s+["']([^"']+)["']/g)) localResource(match[1], filename);
}
for (const node of nodes) {
  for (const attr of ['aria-labelledby', 'aria-describedby', 'aria-controls']) {
    if (node.attrs[attr]) for (const id of node.attrs[attr].split(/\s+/)) assert.ok(byId.has(id), `${attr} apunta a un ID inexistente: ${id}`);
  }
  for (const attr of ['href', 'src', 'poster']) if (node.attrs[attr]) localResource(node.attrs[attr], 'index.html', node.tag !== 'a' && !(node.tag === 'link' && node.attrs.rel === 'canonical'));
  if (node.attrs.srcset) for (const candidate of node.attrs.srcset.split(',')) localResource(candidate.trim().split(/\s+/)[0], 'index.html');
  if (node.attrs.style) cssResources(node.attrs.style, 'index.html');
  if (node.tag === 'style') cssResources(node.children.join(''), 'index.html');
  if (node.tag === 'img') assert.ok('alt' in node.attrs, 'Cada imagen necesita alt, vacío si es decorativa');
  if (['a', 'button'].includes(node.tag)) assert.ok(content({ ...node, attrs: {} }) || node.attrs['aria-label'] || node.attrs['aria-labelledby'] || descendants(node).some(child => child.tag === 'img' && child.attrs.alt), 'Enlace o control sin nombre accesible');
}
const css = [...cssSources.values()].join('\n');
assert.match(css, /prefers-reduced-motion\s*:\s*reduce/, 'Falta alternativa con movimiento reducido');
assert.match(css, /:focus(?:-visible)?\b/, 'Falta tratamiento de foco de teclado');
const scripts = nodes.filter(node => node.tag === 'script' && node.attrs.src);
for (const script of scripts) {
  assert.ok('defer' in script.attrs && script.attrs.type !== 'module', 'Los scripts deben conservar la apertura local sin compilación');
  const source = fs.readFileSync(path.resolve(root, script.attrs.src), 'utf8');
  const syntax = spawnSync(process.execPath, ['--check', path.resolve(root, script.attrs.src)], { encoding: 'utf8' });
  assert.equal(syntax.status, 0, `Error de sintaxis en ${script.attrs.src}: ${syntax.stderr}`);
}
// Contrato de la integraci�n solicitada, sin imponer geometr�as concretas.
assert.doesNotMatch(html, /motion-toggle|Pausar movimiento/, 'No reintroducir el control de pausa');
assert.doesNotMatch(html, /cuatro_mineros-letrasgrandes\.svg/i, 'No usar el arte de letras grandes');
assert.ok(nodes.some(node => 'data-product-viewer' in node.attrs && 'data-model-src' in node.attrs), 'Debe existir el contenedor configurable para el GLB');
assert.equal(spawnSync(process.execPath, ['--check', path.join(root, 'js/product-3d.js')]).status, 0, 'El visor GLB diferido debe tener sintaxis válida');
const scriptPaths = scripts.map(node => node.attrs.src);
for (const filename of ['js/vendor/gsap.min.js','js/vendor/ScrollTrigger.min.js','js/vendor/lenis.min.js','js/viewer.js']) assert.ok(scriptPaths.includes(filename), `Falta dependencia local ${filename}`);
assert.ok(scriptPaths.includes('js/access.js') && scriptPaths.indexOf('js/access.js') < scriptPaths.indexOf('js/viewer.js'));
assert.ok(scriptPaths.indexOf('js/vendor/gsap.min.js') < scriptPaths.indexOf('js/viewer.js'), 'GSAP debe estar disponible antes del controlador');
assert.ok(!scriptPaths.some(path => /three|gltf|product-3d/.test(path)), 'No activar WebGL antes del modelo definitivo');
assert.ok(nodes.some(node => /scene-wave/.test(node.attrs.class || '')), 'Faltan enlaces organicos entre escenas');
for(const phrase of ['100% UVA QUEBRANTA','HECHO EN PERÚ','IDEAL PARA COCTELERÍA','40% Vol. Alc.','750 ml']) assert.ok(visibleText.includes(phrase), `Falta identidad confirmada: ${phrase}`);
// Navegacion social exacta y planos decorativos fuera de la lectura.
for (const url of ['https://www.instagram.com/cuatromineros.peru/','https://www.tiktok.com/@cuatro_mineros?lang=es','https://www.facebook.com/profile.php?id=61597134755263']) {
  const link=nodes.find(node => node.tag === 'a' && node.attrs.href === url);
  assert.ok(link, `Falta la red oficial: ${url}`);
  assert.match(link.attrs.rel || '', /noopener/, 'El enlace externo debe proteger su opener');
}
assert.ok(!/mineral-foreground\.svg|vine-foreground\.svg/.test(html), 'Retirar los antiguos primeros planos poligonales');
const leaves = [...resources].filter(filename => filename.startsWith('assets/hojas/')).sort();
assert.deepEqual(leaves, ['assets/hojas/vid-cercana.webp', 'assets/hojas/vid-fondo.webp', 'assets/hojas/vid-media.webp']);
assert.doesNotMatch(html + css + fs.readFileSync(path.join(root, 'js/viewer.js'), 'utf8'), /hoja[123]\.(?:png|webp)/i);
assert.ok(nodes.filter(node => /edge-plane/.test(node.attrs.class || '')).every(node => node.attrs['aria-hidden'] === 'true'), 'Las capas ambientales deben ser decorativas');
const fonts = [...resources].filter(filename => /\.woff2$/i.test(filename));
assert.ok(fonts.length >= 2, 'Deben estar conectadas las tipografías locales');
for (const filename of fonts) assert.equal(fs.readFileSync(path.join(root, filename)).subarray(0, 4).toString('ascii'), 'wOF2', `WOFF2 inválido: ${filename}`);
for (const filename of ['envases-render.webp', 'alambique-transparente.webp']) {
  assert.ok(resources.has('assets/editorial/' + filename), 'Falta el arte propio del envase: ' + filename);
}
const cocktails = descendants(byId.get('cocteleria')).filter(node => node.tag === 'article');
assert.deepEqual(cocktails.map(article => content(descendants(article).find(node => node.tag === 'h3'))),
  ['Pisco Sour', 'Chilcano', 'Capitán', 'Cóctel de algarrobina']);
for (const article of cocktails) {
  assert.equal(article.attrs['data-scene'], 'cocktail', 'Cada copa tiene su propio tramo de scroll');
  assert.match(descendants(article).find(node => node.tag === 'img')?.attrs.src || '', /^assets\/editorial\/[^/]+\.webp$/);
}
// Cotizador en hoja: precio, número y tramos configurables desde el HTML; envía a WhatsApp.
const quote = byId.get('cotizar');
assert.equal(quote?.tag, 'dialog', 'El cotizador debe ser una hoja <dialog id="cotizar">');
const quoteForm = descendants(quote).find(node => 'data-quote' in node.attrs);
assert.ok(quoteForm && Number(quoteForm.attrs['data-price']) > 0, 'El cotizador necesita data-price');
assert.match(quoteForm.attrs['data-whatsapp'] || '', /^51\d{9}$/, 'WhatsApp con código de país 51 y 9 dígitos');
assert.match(quoteForm.attrs['data-tiers'] || '', /^\d+:\d+(,\d+:\d+)*$/, 'Tramos de descuento con formato botellas:porcentaje');
assert.ok(scriptPaths.includes('js/cotizador.js'), 'Falta js/cotizador.js');
// Pre-lanzamiento: indexación, textos legales, consentimiento y SEO de compartir.
assert.ok(!/<!--[\s\S]*?TEMPORAL[\s\S]*?-->/.test(html), 'Retirar los comentarios TEMPORAL antes de publicar');
const accessSource = fs.readFileSync(path.join(root, 'js/access.js'), 'utf8');
assert.match(accessSource, /landing\.inert = true/, 'El contenido debe quedar inerte tras la pantalla de acceso');
assert.doesNotMatch(accessSource, /landing\.hidden/, 'El acceso no debe depender de hidden');
assert.match(fs.readFileSync(path.join(root, 'styles.css'), 'utf8'), /\.access-gate \{[^}]*position: fixed;[^}]*z-index: 2147483647;/, 'La pantalla de acceso cubre todo');
const legalPages = ['aviso-legal', 'politica-de-privacidad', 'politica-de-cookies'];
const legalPlaceholders = [];
for (const slug of legalPages) {
  const file = `legal/${slug}.html`;
  assert.ok(resources.has(file), `index.html debe enlazar ${file}`);
  const page = fs.readFileSync(path.join(root, file), 'utf8');
  const tree = descendants(parseHTML(page));
  assert.match(tree.find(node => node.tag === 'html')?.attrs.lang || '', /^es/, `${file}: idioma`);
  assert.equal(tree.filter(node => node.tag === 'h1').length, 1, `${file}: un único h1`);
  assert.ok(tree.some(node => node.tag === 'link' && node.attrs.rel === 'canonical' && node.attrs.href === `https://cuatromineros.com/legal/${slug}.html`), `${file}: canonical`);
  assert.ok(tree.some(node => node.tag === 'meta' && node.attrs.name === 'description' && node.attrs.content.length > 60), `${file}: description`);
  assert.ok(!tree.some(node => node.tag === 'meta' && node.attrs.name === 'robots' && /noindex/.test(node.attrs.content)), `${file}: no debe llevar noindex`);
  assert.ok(content(tree.find(node => node.tag === 'main')).length > 1200, `${file}: texto legal completo`);
  assert.match(page, /Tomar bebidas alcohólicas en exceso es dañino\. Prohibida la venta a menores de 18 años\./, `${file}: advertencia de alcohol`);
  for (const other of legalPages) assert.ok(tree.some(node => node.tag === 'a' && node.attrs.href === `${other}.html`), `${file}: enlace a ${other}`);
  for (const match of page.matchAll(/\[[A-ZÁÉÍÓÚÑ][^\]<]{3,}\]/g)) legalPlaceholders.push(`${file}: ${match[0]}`);
}
assert.match(fs.readFileSync(path.join(root, 'legal/politica-de-privacidad.html'), 'utf8'), /29733[\s\S]*016-2024-JUS[\s\S]*Google LLC[\s\S]*ARCO/, 'Privacidad: Ley 29733, reglamento, Google y ARCO');
assert.match(fs.readFileSync(path.join(root, 'legal/aviso-legal.html'), 'utf8'), /28681/, 'Aviso legal: Ley 28681');
const legalLinks = nodes.filter(node => node.tag === 'a' && /^legal\//.test(node.attrs.href || ''));
for (const slug of legalPages) assert.ok(legalLinks.some(node => node.attrs.href === `legal/${slug}.html`), `El pie debe enlazar legal/${slug}.html`);
const consent = nodes.find(node => node.attrs.id === 'contact-consent');
assert.ok(descendants(nodes.find(node => node.tag === 'label' && node.attrs.for === 'contact-consent')).some(node => node.tag === 'a' && node.attrs.href === 'legal/politica-de-privacidad.html'), 'La casilla de consentimiento enlaza la Política de Privacidad');
assert.ok(consent && 'required' in consent.attrs && !('checked' in consent.attrs), 'La casilla de consentimiento es obligatoria y no viene marcada');
for (const name of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) {
  assert.ok(nodes.some(node => node.tag === 'meta' && node.attrs.name === name && node.attrs.content), `Falta ${name}`);
}
assert.ok(nodes.some(node => node.tag === 'link' && node.attrs.rel === 'apple-touch-icon'), 'Falta apple-touch-icon');
assert.ok(nodes.some(node => node.tag === 'link' && node.attrs.rel === 'icon' && /\.ico$/.test(node.attrs.href)), 'Falta favicon.ico');
const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
for (const slug of legalPages) assert.ok(sitemap.includes(`https://cuatromineros.com/legal/${slug}.html`), `sitemap.xml sin ${slug}`);
assert.match(fs.readFileSync(path.join(root, 'js/analytics.js'), 'utf8'), /const GA_MEASUREMENT_ID = '[^']*';/, 'Analítica: ID configurable');
assert.doesNotMatch(html, /googletagmanager/, 'gtag.js solo se carga desde analytics.js tras el consentimiento');
const footerPlaceholders = [...html.matchAll(/\[[A-ZÁÉÍÓÚÑ][^\]<]{3,}\]/g)].map(match => `index.html: ${match[0]}`);
const pending = [...footerPlaceholders, ...legalPlaceholders];
console.log(`OK: contenido final, ${chapterIds.length} capítulos en orden, semántica/anclas y ${resources.size} recursos locales.`);
console.log('OK: sintaxis JavaScript, fuentes WOFF2, alternativa de movimiento reducido y foco declarados.');
console.log('OK: indexación (sin hidden), textos legales, consentimiento, iconos, tarjetas sociales y sitemap.');
if (pending.length) {
  console.log(`AVISO: faltan ${pending.length} datos legales por completar antes de publicar (no bloquea la prueba):`);
  for (const item of pending) console.log('  ' + item);
}


async function verifyServer(handlerOnly = false) {
  const { respond } = require('./preview.cjs');
  const server = handlerOnly ? null : http.createServer(respond);
  if (server) await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const request = (url, method = 'GET', host = 'localhost') => new Promise((resolve, reject) => {
    if (!server) {
      const headers = {};
      let status;
      respond({ url, method, headers: { host } }, {
        setHeader(name, value) { headers[name.toLowerCase()] = String(value); },
        writeHead(code, fields = {}) {
          status = code;
          for (const [name, value] of Object.entries(fields)) this.setHeader(name, value);
        },
        end(body) { resolve({ status, headers, body: body || Buffer.alloc(0) }); }
      });
      return;
    }
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path: url, method, headers: { Host: host } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
  const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
  try {
    for (const filename of resources) {
      const response = await request('/' + filename.split('/').map(encodeURIComponent).join('/'));
      assert.equal(response.status, 200, `HTTP debe servir ${filename}`);
      assert.deepEqual(response.body, fs.readFileSync(path.join(root, filename)), `HTTP debe conservar los bytes de ${filename}`);
      assert.ok(response.headers['content-type'].startsWith(mime[path.extname(filename).toLowerCase()]), `MIME incorrecto: ${filename}`);
      assert.equal(response.headers['x-content-type-options'], 'nosniff');
    }
    const home = await request('/');
    assert.equal(home.status, 200);
    assert.match(home.headers['content-security-policy'], /script-src 'self'/);
    assert.match(home.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(home.headers['x-frame-options'], 'DENY');
    assert.equal((await request('/', 'GET', 'example.invalid')).status, 403);
    assert.equal((await request('/index.html?preview=1')).status, 200);
    const head = await request('/styles.css', 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    assert.equal(Number(head.headers['content-length']), fs.statSync(path.join(root, 'styles.css')).size);
    const rejectedPaths = [
      '/checks/verify.cjs', '/assets/MOTION.txt', '/archivo-de-formas/index.html', '/.git/config', '/reference/no-existe.jpg',
      '/../index.html', '/assets/../index.html', '/%2e%2e/index.html', '/assets/%2e%2e/index.html',
      '/assets%5c..%5cindex.html', '/reference/%2e%2e%2findex.html', '/%252e%252e/index.html', '/assets/fonts/%00.woff2',
      '/.env', '/archivo-de-formas.zip', '/reference/Etiqueta%20parte%20delantera.jpg', '/js/vendor/GLTFLoader.source.js',
      '/assets//images/logo.svg', '/assets/modelos/con.glb', '/assets/editorial/mineral-reference.jpg%3Astream'
    ];
    for (const url of rejectedPaths) assert.equal((await request(url)).status, 404, `No exponer rutas privadas o traversal: ${url}`);
    assert.equal((await request('/%ZZ')).status, 400, 'Rechazar escapes malformados');
    const post = await request('/', 'POST');
    assert.equal(post.status, 405);
    assert.equal(post.headers.allow, 'GET, HEAD');
    console.log('OK: HTTP de JPG/CSS/JS/fuentes, HEAD, MIME, rutas privadas y protección contra traversal.');
    console.log('Alcance: estas pruebas no comprueban encuadres, solapamientos, fluidez ni navegación visual en un navegador.');
  } finally { if (server) await new Promise(resolve => server.close(resolve)); }
}
if (!process.argv.includes('--static')) verifyServer(process.argv.includes('--handler')).catch(error => { console.error(error); process.exitCode = 1; });
