/* Mosto Verde: póster editorial ligado al scroll. Solo escribe variables CSS:
   --e (entrada del marco, titular y botella), --f (marco y esquinas), --d (paralaje: titular y botella
   se mueven a distinta velocidad), --c (texto) y --lx/--ly (haz de luz sobre la botella).
   Sin JS o con movimiento reducido el póster queda en su estado final, legible y completo. */
(function () {
  'use strict';
  const poster = document.querySelector('.mosto-poster');
  const bottle = poster && poster.querySelector('.mosto-bottle');
  const copy = document.querySelector('.mosto-copy');
  if (!poster || !bottle) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = value => Math.min(1, Math.max(0, value));
  let aimX = .5, aimY = .5, x = aimX, y = aimY;
  let pointer = false, visible = false, frame = 0;

  const set = (name, value) => poster.style.setProperty(name, value);
  const paint = () => { set('--lx', `${(x * 100).toFixed(2)}%`); set('--ly', `${(y * 100).toFixed(2)}%`); };

  // Coreografía ligada al scroll (sin scroll-jacking): "MOSTO" entra desde la izquierda y "VERDE" desde
  // la derecha hasta alinearse tras la botella y quedan ancladas mientras se lee el resto del bloque.
  function measure() {
    const vh = innerHeight;
    const box = poster.getBoundingClientRect();
    const mid = box.top + box.height * .5;
    const t = clamp((vh * .98 - mid) / (vh * .5));
    set('--w', (1 - Math.pow(1 - t, 3)).toFixed(3));
    set('--e', clamp(t * 1.5).toFixed(3));
    set('--f', clamp(t * 2.5).toFixed(3));
    set('--d', Math.max(-1, Math.min(1, (mid - vh / 2) / vh)).toFixed(3));
    if (copy) {
      const top = copy.getBoundingClientRect().top;
      copy.style.setProperty('--c', clamp((vh - top) / (vh * .3)).toFixed(3));
    }
    if (!pointer) {
      // Sin puntero, la luz recorre la botella de abajo arriba mientras se avanza por el póster.
      const run = clamp((vh - box.top) / (vh + box.height * .6));
      aimY = .92 - .8 * clamp((run - .2) / .6);
      aimX = .5 + .08 * Math.sin(run * 8);
    }
  }

  function step() {
    frame = 0;
    measure();
    x += (aimX - x) * .12;
    y += (aimY - y) * .12;
    paint();
    if (visible && (Math.abs(aimX - x) > .002 || Math.abs(aimY - y) > .002)) frame = requestAnimationFrame(step);
  }
  const request = () => { if (!frame && visible) frame = requestAnimationFrame(step); };

  if (reduced.matches) {
    x = aimX = .5;
    y = aimY = .4;
    paint();
    return;
  }

  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    if (visible) request();
  }, { rootMargin: '30% 0px' }).observe(poster);
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  poster.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const box = bottle.getBoundingClientRect();
    pointer = true;
    aimX = clamp((event.clientX - box.left) / box.width);
    aimY = clamp((event.clientY - box.top) / box.height);
    request();
  });
  poster.addEventListener('pointerleave', () => { pointer = false; request(); });
  visible = true;
  step();
}());
