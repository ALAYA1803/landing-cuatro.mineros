/* VISOR SIN DEPENDENCIAS. Proyección de un cilindro en Canvas 2D, no un modelo 3D.
   Colores/texturas: modifica drawCylinder; imagen alternativa: HTML.
   El scroll determina el ángulo de forma absoluta: bajar y subir son reversibles.
   Una vista manual se mantiene hasta el siguiente desplazamiento real. */
(function () {
  'use strict';
  window.ObjectArchive = window.ObjectArchive || {};
  window.ObjectArchive.initViewer = function () {
    const card = document.querySelector('[data-viewer]');
    const section = document.querySelector('#exploracion');
    if (!card || !section) return;
    const canvas = card.querySelector('canvas');
    const stage = card.querySelector('.viewer-stage');
    const sticky = section.querySelector('.exploration-sticky');
    const mode = card.querySelector('[data-viewer-mode]');
    const status = card.querySelector('[data-viewer-status]');
    const output = card.querySelector('[data-angle]');
    const buttons = Array.from(card.querySelectorAll('[data-view], [data-reset]'));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mobile = window.matchMedia('(max-width: 760px)');
    const TAU = Math.PI * 2;
    let ctx;
    let failed = false;
    let angle = 0;
    let animation = null;
    let frame = 0;
    let visible = true;
    let scrollPending = false;
    let lastScroll = window.scrollY;
    let width = 0;
    let height = 0;
    let ratio = 1;
    let scrollStart = 0;
    let scrollRange = 1;
    let previousScrollMode = null;

    // La pista móvil solo envuelve el visor; la ficha sigue en flujo normal.
    const track = document.createElement('div');
    track.className = 'viewer-scroll-track';
    card.before(track);
    track.append(card);

    function normalized(value) { return ((value % 360) + 360) % 360; }
    function fail() {
      if (failed) return;
      failed = true;
      cancelAnimationFrame(frame);
      frame = 0;
      card.classList.remove('is-ready');
      canvas.hidden = true;
      section.classList.remove('is-scroll-active');
      buttons.forEach(function (button) { button.disabled = true; });
      output.textContent = '000';
      mode.textContent = 'Visor no disponible. Se muestra la imagen estática.';
      status.textContent = mode.textContent;
    }
    try { ctx = canvas.getContext('2d', { alpha: true }); } catch (_) { fail(); return; }
    if (!ctx) { fail(); return; }

    function requestDraw() {
      if (!failed && visible && !frame) frame = requestAnimationFrame(draw);
    }

    function measure() {
      if (failed) return;
      const rect = stage.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      // Desactiva el fijado si el contenido no cabe en el alto disponible,
      // por ejemplo con zoom, pantallas bajas o textos aumentados.
      const top = parseFloat(getComputedStyle(section).getPropertyValue('--sticky-top')) * parseFloat(getComputedStyle(document.documentElement).fontSize);
      const pinHeight = mobile.matches ? card.offsetHeight : sticky.offsetHeight;
      const canPin = pinHeight + top + 16 < window.innerHeight;
      const enabled = !reduced.matches && canPin;
      section.classList.toggle('is-scroll-active', enabled);
      const host = mobile.matches ? track : section;
      scrollStart = host.getBoundingClientRect().top + window.scrollY - top;
      scrollRange = Math.max(1, host.offsetHeight - pinHeight);
      if (previousScrollMode !== enabled) {
        previousScrollMode = enabled;
        mode.textContent = reduced.matches ? 'Movimiento reducido: elige una vista con los controles.' : enabled ? 'Rotación vinculada al scroll.' : 'Elige una vista con los controles. Sin fijado en esta pantalla.';
      }
      requestDraw();
    }

    function updateControls() {
      const degrees = normalized(angle);
      output.textContent = String(Math.round(degrees) % 360).padStart(3, '0');
      buttons.forEach(function (button) {
        if (button.hasAttribute('data-view')) {
          const delta = Math.abs(((degrees - Number(button.dataset.view) + 540) % 360) - 180);
          button.setAttribute('aria-pressed', String(delta < 0.6));
        }
      });
    }

    function view(degrees) {
      if (failed) return;
      scrollPending = false;
      const delta = ((degrees - normalized(angle) + 540) % 360) - 180;
      if (reduced.matches || !visible) {
        angle += delta;
        animation = null;
      } else {
        animation = { from: angle, to: angle + delta, start: performance.now(), duration: 280 };
      }
      status.textContent = 'Vista ' + normalized(degrees) + ' grados.';
      mode.textContent = reduced.matches ? 'Movimiento reducido: cambio de vista sin animación.' : 'Vista manual. El próximo desplazamiento reanuda el giro por scroll si está disponible.';
      updateControls();
      requestDraw();
    }

    function drawCylinder() {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const scale = Math.min(width / 620, height / 470);
      const cx = width / 2;
      const cy = height / 2 - 5 * scale;
      const r = 104 * scale;
      const half = 156 * scale;
      const ellipse = 27 * scale;
      const a = angle * Math.PI / 180;

      // Referencias visuales estáticas, decorativas y sin información exclusiva.
      ctx.strokeStyle = '#cbd4db';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx, cy + half + 24 * scale, r * 1.75, ellipse * 1.3, 0, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([3 * scale, 6 * scale]);
      ctx.beginPath();
      ctx.moveTo(cx, cy - half - 45 * scale);
      ctx.lineTo(cx, cy + half + 60 * scale);
      ctx.stroke();
      ctx.setLineDash([]);

      // Sombra y cuerpo: la geometría es constante, sus marcas giran.
      ctx.save();
      ctx.translate(cx, cy + half + 18 * scale);
      ctx.scale(1, .16);
      const shadow = ctx.createRadialGradient(0, 0, r * .2, 0, 0, r * 1.55);
      shadow.addColorStop(0, 'rgba(31,45,55,.23)');
      shadow.addColorStop(1, 'rgba(31,45,55,0)');
      ctx.fillStyle = shadow;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.55, 0, TAU); ctx.fill();
      ctx.restore();

      const body = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
      body.addColorStop(0, '#586772');
      body.addColorStop(.18, '#aebbc4');
      body.addColorStop(.42, '#d3dce2');
      body.addColorStop(.7, '#9eafb9');
      body.addColorStop(1, '#4e606c');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy - half);
      ctx.ellipse(cx, cy - half, r, ellipse, 0, Math.PI, 0);
      ctx.lineTo(cx + r, cy + half);
      ctx.ellipse(cx, cy + half, r, ellipse, 0, 0, Math.PI);
      ctx.closePath(); ctx.fill();

      // Bandas longitudinales en la mitad visible del cilindro.
      for (let i = 0; i < 32; i += 1) {
        const t = i / 32 * TAU + a;
        const depth = Math.cos(t);
        if (depth <= 0) continue;
        const x = cx + Math.sin(t) * r;
        const y = depth * ellipse;
        ctx.strokeStyle = 'rgba(37,57,70,' + (.05 + depth * .14) + ')';
        ctx.lineWidth = Math.max(.6, scale);
        ctx.beginPath(); ctx.moveTo(x, cy - half + y + 9 * scale); ctx.lineTo(x, cy + half + y - 9 * scale); ctx.stroke();
      }

      // Marcas envueltas por proyección paramétrica; se ocultan al pasar atrás.
      function mark(base, points, fill) {
        const facing = Math.cos(base + a);
        if (facing < .24) return;
        ctx.beginPath();
        points.forEach(function (point, i) {
          const t = base + a + point[0];
          const x = cx + Math.sin(t) * r;
          const y = cy + point[1] * scale + Math.cos(t) * ellipse;
          if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = fill; ctx.fill();
        ctx.strokeStyle = '#354b59'; ctx.lineWidth = scale; ctx.stroke();
      }
      mark(0, [[0, -68], [.35, -32], [0, 4], [-.35, -32]], '#e9eef1');
      mark(Math.PI, [[-.23, -55], [.23, -55], [.23, -15], [-.23, -15]], '#465d6b');
      mark(Math.PI / 2, [[-.08, -54], [.08, -54], [.08, 48], [-.08, 48]], '#e9eef1');
      mark(Math.PI * 1.5, [[-.08, -54], [.08, -54], [.08, 48], [-.08, 48]], '#465d6b');
      const front = Math.cos(a);
      if (front > .35) {
        ctx.save();
        ctx.translate(cx + Math.sin(a) * r, cy + Math.cos(a) * ellipse + 40 * scale);
        ctx.scale(front, 1);
        ctx.fillStyle = '#263e4c';
        ctx.textAlign = 'center';
        ctx.font = '500 ' + 14 * scale + 'px system-ui, sans-serif';
        ctx.fillText('FORMA', 0, 0);
        ctx.font = 10 * scale + 'px system-ui, sans-serif';
        ctx.fillText('OBJ–001', 0, 21 * scale);
        ctx.restore();
      }
      if (Math.cos(a + Math.PI) > .15) {
        const t = a + Math.PI;
        const x = cx + Math.sin(t) * r;
        ctx.strokeStyle = '#344d5d'; ctx.lineWidth = 1.4 * scale;
        ctx.beginPath(); ctx.moveTo(x, cy + 7 * scale + Math.cos(t) * ellipse); ctx.lineTo(x, cy + 95 * scale + Math.cos(t) * ellipse); ctx.stroke();
      }

      // Aros y tapa, dibujados al final para resolver la oclusión.
      ctx.lineWidth = 6 * scale;
      ctx.strokeStyle = '#6c7e8a';
      ctx.beginPath(); ctx.ellipse(cx, cy + half - 7 * scale, r - 2 * scale, ellipse, 0, 0, Math.PI); ctx.stroke();
      const top = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
      top.addColorStop(0, '#8395a1'); top.addColorStop(.5, '#e7edf1'); top.addColorStop(1, '#8f9faa');
      ctx.fillStyle = top; ctx.strokeStyle = '#667c8b'; ctx.lineWidth = 2 * scale;
      ctx.beginPath(); ctx.ellipse(cx, cy - half, r, ellipse, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#aebdc7'; ctx.lineWidth = scale;
      ctx.beginPath(); ctx.ellipse(cx, cy - half, r - 9 * scale, ellipse - 5 * scale, 0, 0, TAU); ctx.stroke();
    }

    function draw(now) {
      frame = 0;
      if (failed || !visible) return;
      try {
        if (scrollPending && section.classList.contains('is-scroll-active') && !reduced.matches) {
          const progress = Math.max(0, Math.min(1, (window.scrollY - scrollStart) / scrollRange));
          angle = progress * 360;
          animation = null;
          mode.textContent = 'Rotación vinculada al scroll.';
        }
        scrollPending = false;
        if (animation) {
          const progress = Math.min(1, (now - animation.start) / animation.duration);
          const eased = 1 - Math.pow(1 - progress, 3);
          angle = animation.from + (animation.to - animation.from) * eased;
          if (progress >= 1) animation = null;
        }
        drawCylinder();
        updateControls();
        // Solo ocultamos la imagen después de un render correcto.
        canvas.hidden = false;
        card.classList.add('is-ready');
        if (animation) requestDraw();
      } catch (_) { fail(); }
    }

    buttons.forEach(function (button) {
      button.disabled = false;
      button.addEventListener('click', function () { view(button.hasAttribute('data-reset') ? 0 : Number(button.dataset.view)); });
    });
    stage.addEventListener('keydown', function (event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const base = animation ? animation.to : angle;
        view(base + (event.key === 'ArrowRight' ? 15 : -15));
      } else if (event.key === 'Home' || event.key.toLowerCase() === 'r') {
        event.preventDefault(); view(0);
      }
    });
    window.addEventListener('scroll', function () {
      if (window.scrollY === lastScroll) return;
      lastScroll = window.scrollY;
      if (reduced.matches || !section.classList.contains('is-scroll-active')) return;
      scrollPending = true;
      animation = null;
      requestDraw();
    }, { passive: true });
    window.addEventListener('resize', measure, { passive: true });
    function preferenceChanged() {
      animation = null;
      scrollPending = false;
      previousScrollMode = null;
      measure();
      mode.textContent = reduced.matches ? 'Movimiento reducido: elige una vista con los controles.' : section.classList.contains('is-scroll-active') ? 'Rotación vinculada al scroll.' : 'Elige una vista con los controles.';
    }
    if (reduced.addEventListener) {
      reduced.addEventListener('change', preferenceChanged);
      mobile.addEventListener('change', preferenceChanged);
    } else {
      reduced.addListener(preferenceChanged);
      mobile.addListener(preferenceChanged);
    }
    canvas.addEventListener('contextlost', function (event) { event.preventDefault(); fail(); });
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(stage);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) requestDraw();
        else { cancelAnimationFrame(frame); frame = 0; animation = null; }
      }).observe(card);
    }
    measure();
    requestDraw();
  };
}());
