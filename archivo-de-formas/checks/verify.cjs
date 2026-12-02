/* Comprobaciones locales sin dependencias: node checks/verify.cjs.
   Usan un DOM mínimo simulado; no sustituyen una revisión visual en navegador. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/viewer.js'), 'utf8');

function setup(options = {}) {
  const frames = new Map();
  let next = 0, now = 0, shouldThrow = false;
  class Element {
    constructor() {
      this.events = {}; this.dataset = {}; this.attrs = {};
      this.hidden = false; this.disabled = true; this.textContent = '';
      this.offsetHeight = 650;
      const classes = new Set();
      this.classList = {
        add: v => classes.add(v), remove: v => classes.delete(v),
        contains: v => classes.has(v),
        toggle: (v, on) => on ? classes.add(v) : classes.delete(v)
      };
    }
    addEventListener(n, f) { (this.events[n] ??= []).push(f); }
    emit(n, e = {}) { for (const f of this.events[n] || []) f(e); }
    hasAttribute(n) { return n in this.attrs; }
    setAttribute(n, v) { this.attrs[n] = v; }
    getBoundingClientRect() { return { width: 620, height: 470, top: 400 - win.scrollY }; }
    before() {} append() {}
  }
  const section = new Element(), card = new Element(), canvas = new Element();
  const stage = new Element(), sticky = new Element(), mode = new Element();
  const status = new Element(), output = new Element();
  sticky.offsetHeight = 680;
  Object.defineProperty(section, 'offsetHeight', {
    get: () => section.classList.contains('is-scroll-active') ? 1850 : 680
  });
  const buttons = [0, 90, 180, 270].map(n => {
    const b = new Element(); b.dataset.view = String(n); b.attrs['data-view'] = ''; return b;
  });
  const reset = new Element(); reset.attrs['data-reset'] = ''; buttons.push(reset);
  const context = new Proxy({}, {
    get: (_, key) => key === 'createLinearGradient' || key === 'createRadialGradient'
      ? () => ({ addColorStop() {} })
      : key === 'clearRect' ? () => { if (shouldThrow) throw Error('Render failure'); } : () => {},
    set: () => true
  });
  canvas.getContext = () => options.noContext ? null : context;
  card.querySelector = s => ({
    canvas, '.viewer-stage': stage, '[data-viewer-mode]': mode,
    '[data-viewer-status]': status, '[data-angle]': output
  }[s]);
  card.querySelectorAll = () => buttons;
  section.querySelector = () => sticky;
  const reduced = {
    matches: !!options.reduced, events: {},
    addEventListener(n, f) { this.events[n] = f; }
  };
  const mobile = { matches: !!options.mobile, addEventListener() {} };
  const doc = {
    querySelector: s => ({ '[data-viewer]': card, '#exploracion': section }[s]),
    createElement: () => new Element(), documentElement: new Element()
  };
  const win = {
    scrollY: 0, innerHeight: 1000, devicePixelRatio: 1, ObjectArchive: {}, events: {},
    matchMedia: q => q.includes('reduce') ? reduced : mobile,
    addEventListener(n, f) { this.events[n] = f; }
  };
  const sandbox = {
    window: win, document: doc, performance: { now: () => now },
    requestAnimationFrame: f => { const id = ++next; frames.set(id, f); return id; },
    cancelAnimationFrame: id => frames.delete(id),
    getComputedStyle: () => ({ fontSize: '16px', getPropertyValue: () => options.mobile ? '1rem' : '6.5rem' })
  };
  vm.runInNewContext(source, sandbox);
  win.ObjectArchive.initViewer();
  function flush() {
    let rounds = 0;
    while (frames.size) {
      assert.ok(rounds++ < 8, 'El render debe detenerse cuando no hay cambios');
      now += 1000;
      const batch = [...frames.values()]; frames.clear(); batch.forEach(f => f(now));
    }
  }
  function scroll(y) { win.scrollY = y; win.events.scroll(); flush(); }
  flush();
  return { section, card, canvas, stage, mode, output, buttons, reduced, scroll,
    flush, frames, win, setThrow() { shouldThrow = true; } };
}

const s = setup();
assert.ok(s.card.classList.contains('is-ready'));
assert.equal(s.canvas.hidden, false);
assert.equal(s.output.textContent, '000');
assert.equal(s.frames.size, 0);
// Cuatro puntos de la misma pista, recorridos en ambos sentidos.
const start = 400 - 6.5 * 16, range = 1850 - 680;
s.scroll(start + range / 4); assert.equal(s.output.textContent, '090');
s.scroll(start + range / 2); assert.equal(s.output.textContent, '180');
s.scroll(start + range / 4); assert.equal(s.output.textContent, '090');
s.scroll(start); assert.equal(s.output.textContent, '000');
for (const [i, degrees] of ['000', '090', '180', '270'].entries()) {
  s.buttons[i].emit('click'); s.flush();
  assert.equal(s.output.textContent, degrees);
  assert.equal(s.buttons[i].attrs['aria-pressed'], 'true');
}
s.buttons[4].emit('click'); s.flush(); assert.equal(s.output.textContent, '000');
let prevented = false;
s.stage.emit('keydown', { key: 'ArrowRight', preventDefault() { prevented = true; } });
s.flush(); assert.ok(prevented); assert.equal(s.output.textContent, '015');
s.stage.emit('keydown', { key: 'Home', preventDefault() {} });
s.flush(); assert.equal(s.output.textContent, '000');
s.reduced.matches = true; s.reduced.events.change(); s.flush();
assert.equal(s.section.classList.contains('is-scroll-active'), false);
s.buttons[2].emit('click'); s.flush(); assert.equal(s.output.textContent, '180');
s.scroll(1000); assert.equal(s.output.textContent, '180');
const r = setup({ reduced: true });
assert.equal(r.section.classList.contains('is-scroll-active'), false);
r.buttons[3].emit('click'); r.flush(); assert.equal(r.output.textContent, '270');
r.scroll(1000); assert.equal(r.output.textContent, '270');
const m = setup({ mobile: true });
assert.ok(m.card.classList.contains('is-ready'));
assert.ok(m.section.classList.contains('is-scroll-active'));
const n = setup({ noContext: true });
assert.equal(n.canvas.hidden, true);
assert.equal(n.card.classList.contains('is-ready'), false);
assert.ok(n.buttons.every(b => b.disabled));
assert.match(n.mode.textContent, /estática/);
const f = setup(); f.setThrow(); f.scroll(start + range / 4);
assert.equal(f.card.classList.contains('is-ready'), false);
assert.equal(f.canvas.hidden, true); assert.ok(f.buttons.every(b => b.disabled));
const c = setup(); let lost = false;
c.canvas.emit('contextlost', { preventDefault() { lost = true; } });
assert.ok(lost); assert.equal(c.card.classList.contains('is-ready'), false);
const h = setup(); h.win.innerHeight = 450; h.win.events.resize(); h.flush();
assert.equal(h.section.classList.contains('is-scroll-active'), false);
h.buttons[1].emit('click'); h.flush(); assert.equal(h.output.textContent, '090');
console.log('OK: scroll reversible, controles, teclado, render acotado, movimiento reducido, móvil, fallos de Canvas y pantallas bajas.');

// Galería: apertura, retorno del foco y enlaces alternativos.
const gallerySource = fs.readFileSync(path.join(root, 'js/gallery.js'), 'utf8');
const image = {}, caption = {}, original = {}, closeButton = { addEventListener(n, f) { this[n] = f; } };
let restored = false;
const link = {
  href: 'assets/object-front.svg', dataset: { caption: 'Vista frontal' },
  querySelector: () => ({ alt: 'Cilindro frontal' }),
  addEventListener(n, f) { this[n] = f; }, focus() { restored = true; }
};
const dialog = {
  events: {}, querySelector: s => ({ '[data-dialog-image]': image, '#dialog-caption': caption,
    '[data-original-image]': original, '[data-close-dialog]': closeButton }[s]),
  addEventListener(n, f) { this.events[n] = f; },
  showModal() { this.open = true; }, close() { this.open = false; this.events.close(); }
};
const classes = new Set();
const galleryDoc = { querySelector: () => dialog, querySelectorAll: () => [link],
  body: { classList: { add: v => classes.add(v), remove: v => classes.delete(v) } } };
const galleryWindow = { ObjectArchive: {} };
vm.runInNewContext(gallerySource, { window: galleryWindow, document: galleryDoc });
galleryWindow.ObjectArchive.initGallery();
let intercepted = false;
link.click({ preventDefault() { intercepted = true; } });
assert.ok(intercepted); assert.ok(dialog.open);
assert.equal(image.alt, 'Cilindro frontal'); assert.equal(caption.textContent, 'Vista frontal');
assert.equal(original.href, link.href);
closeButton.click(); assert.equal(dialog.open, false); assert.ok(restored);
intercepted = false;
link.click({ ctrlKey: true, preventDefault() { intercepted = true; } });
assert.equal(intercepted, false);
console.log('OK: galería, descripción, enlace original, cierre, foco y clic con modificador.');
