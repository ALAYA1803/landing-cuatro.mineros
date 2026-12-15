/* El scroll gobierna la profundidad. El texto se asienta al entrar en lectura. */
(function initialize() {
  'use strict';

  if (document.documentElement.dataset.access === 'locked') {
    document.addEventListener('mineros:access-granted', initialize, { once: true });
    return;
  }

  const root = document.documentElement;
  const menu = document.querySelector('.site-menu');
  const opener = document.querySelector('.menu-open');
  const header = document.querySelector('.site-header');
  const marks = [header.querySelector('.brand-mark'), opener];
  const darkAreas = Array.from(document.querySelectorAll('[data-tone="dark"]'));
  const stops = Array.from(menu.querySelectorAll('.menu-stop'));
  const art = Array.from(menu.querySelectorAll('.menu-preview img'));
  const vein = menu.querySelector('.menu-vein span');
  let currentStop = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const nav = Array.from(menu.querySelectorAll('nav a'), link => ({
    link,
    target: document.getElementById(link.hash.slice(1))
  }));

  // Menú a pantalla completa: <dialog> retiene el foco y se cierra con Escape.
  function closeMenu() {
    if (menu.open) menu.close();
    opener.setAttribute('aria-expanded', 'false');
    lenis?.start();
  }
  const showArt = stop => art.forEach(image => image.toggleAttribute('data-shown', image.dataset.art === stop.dataset.art));

  // La veta se llena hasta el capítulo que se está leyendo.
  function markJourney() {
    currentStop = Math.max(0, stops.findIndex(stop => stop.querySelector('a[aria-current]')));
    stops.forEach((stop, index) => {
      stop.toggleAttribute('data-read', index < currentStop);
      stop.toggleAttribute('data-current', index === currentStop);
    });
    showArt(stops[currentStop]);
    const line = vein.parentElement;
    const depth = stops[currentStop].offsetTop + stops[currentStop].querySelector('a').offsetHeight / 2 - line.offsetTop;
    vein.style.transform = 'scaleY(' + Math.min(1, Math.max(0, depth / line.offsetHeight)) + ')';
  }
  stops.forEach(stop => ['pointerenter', 'focusin'].forEach(type => stop.addEventListener(type, () => showArt(stop))));
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const glint = menu.querySelector('.menu-glint');
    menu.addEventListener('pointermove', event => {
      if (reduced.matches) return;
      const box = menu.getBoundingClientRect();
      glint.style.transform = 'translate(' + (event.clientX - box.left) + 'px, ' + (event.clientY - box.top) + 'px)';
      menu.setAttribute('data-glint', '');
    });
    menu.addEventListener('pointerleave', () => menu.removeAttribute('data-glint'));
  }
  opener.addEventListener('click', () => {
    vein.style.transform = '';
    menu.showModal();
    menu.querySelector('.menu-shell').scrollTop = 0;
    markJourney();
    opener.setAttribute('aria-expanded', 'true');
    lenis?.stop();
    menu.querySelector('.menu-close').focus();
  });
  menu.querySelector('.menu-close').addEventListener('click', closeMenu);
  menu.addEventListener('close', closeMenu);
  // Se cierra antes de que el enlace inicie el desplazamiento.
  menu.addEventListener('click', event => {
    if (event.target.closest('a[href^="#"]')) closeMenu();
  });

  const product = document.querySelector('[data-product-viewer][data-model-src]');
  if (product?.dataset.modelSrc.trim()) {
    const scriptBase = new URL('js/viewer.js', document.baseURI);
    // skeleton mientras llega el visor; 'slow' y 'error' muestran el render fijo.
    product.dataset.viewer = 'loading';
    const loadScript = path => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL(path, scriptBase).href;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    const loadOnApproach = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      loadOnApproach.disconnect();
      setTimeout(() => {
        if (product.dataset.viewer === 'loading' && !product.hasAttribute('data-model-ready')) product.dataset.viewer = 'slow';
      }, 20000);
      loadScript('vendor/three.min.js')
        .then(() => loadScript('vendor/gltf-loader.min.js'))
        .then(() => loadScript('props-3d.js'))
        .then(() => loadScript('product-3d.js'))
        .catch(() => {
          product.dataset.viewer = 'error';
          console.warn('Cuatro Mineros: se muestra el render fijo porque el visor 3D no está disponible.');
        });
    }, { rootMargin: '900px 0px' });
    loadOnApproach.observe(product);
  }

  const inspectButton = product?.querySelector('.inspect-open');
  let lenis;
  let activeLink;
  let controlPoints = [];
  let navOffsets = [];
  let viewportHeight = window.innerHeight;
  let scrollLimit = 0;
  let pendingFrame = 0;

  function measureNavigation() {
    const y = window.scrollY;
    viewportHeight = window.innerHeight;
    navOffsets = nav.map(({ link, target }) => ({ link, top: target.getBoundingClientRect().top + y }))
      .sort((a, b) => a.top - b.top);
    scrollLimit = Math.max(0, root.scrollHeight - viewportHeight);
    // Centro fijo de cada control (la cabecera no se mueve con el scroll).
    const bar = header.getBoundingClientRect();
    controlPoints = marks.map(control => ({
      control,
      x: bar.left + control.offsetLeft + control.offsetWidth / 2,
      y: bar.top + control.offsetTop + control.offsetHeight / 2
    }));
    updateNavigation();
  }

  function updateNavigation() {
    pendingFrame = 0;
    const y = window.scrollY;

    // Se leen en vivo: hay escenas fijas (sticky) que no siguen al documento.
    const darkRects = darkAreas.map(area => area.getBoundingClientRect());
    const onDark = controlPoints.map(point => darkRects.some(area =>
      point.x >= area.left && point.x <= area.right && point.y >= area.top && point.y < area.bottom));
    // Un solo color para ambos: marfil si alguno cae sobre oscuro. El que quede sobre
    // claro se apoya en una sombra difusa en vez de un contorno.
    const anyDark = onDark.includes(true);
    // «Inspeccionar 3D» solo aparece cuando el escenario del pisco ya ocupa la pantalla.
    if (inspectButton) {
      const stage = product.getBoundingClientRect();
      inspectButton.toggleAttribute('data-docked', stage.top <= viewportHeight * .08 && stage.bottom >= viewportHeight * .6);
    }
    header.dataset.tone = anyDark ? 'light' : 'dark';
    controlPoints.forEach((point, index) => point.control.toggleAttribute('data-veil', anyDark && !onDark[index]));

    const probe = y + Math.min(viewportHeight * .29, 220);
    let nextLink;
    for (const { link, top } of navOffsets) {
      if (top > probe) break;
      nextLink = link;
    }
    if (scrollLimit > 0 && y >= scrollLimit - 2) nextLink = navOffsets.at(-1).link;
    if (activeLink === nextLink) return;
    activeLink?.removeAttribute('aria-current');
    nextLink?.setAttribute('aria-current', 'location');
    activeLink = nextLink;
  }

  window.addEventListener('scroll', () => {
    if (!pendingFrame) pendingFrame = requestAnimationFrame(updateNavigation);
  }, { passive: true });
  let viewportWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    if (viewportWidth === window.innerWidth && matchMedia('(pointer: coarse)').matches) return;
    viewportWidth = window.innerWidth;
    measureNavigation();
  }, { passive: true });
  window.addEventListener('pageshow', measureNavigation);
  window.addEventListener('load', measureNavigation, { once: true });
  document.fonts?.ready.then(measureNavigation);
  // Otro idioma cambia la altura de los textos.
  document.addEventListener('mineros:language', () => window.MinerosScroll?.refresh());

  const { gsap, ScrollTrigger, Lenis } = window;
  root.dataset.motion = reduced.matches ? 'reduced' : 'native';
  root.dataset.scrollEngine = 'native';
  measureNavigation();
  if (!gsap || !ScrollTrigger) return;

  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  ScrollTrigger.addEventListener('refresh', measureNavigation);
  root.dataset.scrollEngine = 'gsap-scrolltrigger';

  gsap.matchMedia().add({
    motion: '(prefers-reduced-motion: no-preference)',
    pinned: '(min-width: 960px) and (min-height: 660px)',
    compact: '(max-width: 760px)',
    wheel: '(hover: hover) and (pointer: fine)'
  }, ({ conditions }) => {
    const { motion, pinned, compact, wheel } = conditions;
    root.dataset.motion = motion ? 'enabled' : 'reduced';
    root.dataset.lenis = 'disabled';
    if (!motion) {
      return;
    }

    const tick = time => lenis?.raf(time * 1000);
    if (Lenis && wheel) {
      lenis = new Lenis({ autoRaf: false, smoothWheel: true, syncTouch: false, lerp: .115 });
      lenis.on('scroll', ScrollTrigger.update);
      if (!document.hidden) gsap.ticker.add(tick);
      root.dataset.lenis = 'enabled';
    }

    function handleVisibility() {
      if (!lenis) return;
      if (document.hidden) gsap.ticker.remove(tick);
      else {
        lenis.reset();
        gsap.ticker.add(tick);
        ScrollTrigger.refresh();
      }
    }
    document.addEventListener('visibilitychange', handleVisibility);

    const distances = compact ? { back: .54, object: .72, front: .64 } : { back: 1, object: 1, front: 1 };
    document.querySelectorAll('[data-scene]').forEach(scene => {
      const layers = Array.from(scene.querySelectorAll('[data-layer]'))
        .filter(layer => layer.closest('[data-scene]') === scene);
      if (!layers.length) return;
      const isPinned = pinned && ['hero', 'fire'].includes(scene.dataset.scene);
      const isHero = scene.dataset.scene === 'hero';
      const isCocktail = scene.dataset.scene === 'cocktail';
      const isValley = scene.dataset.scene === 'valley';
      const timeline = gsap.timeline({
        scrollTrigger: {
          trigger: scene,
          start: isHero ? 'top top' : 'top bottom',
          end: isPinned ? 'bottom bottom' : isValley ? 'center 25%' : isCocktail ? 'bottom 12%' : 'bottom top',
          scrub: compact ? .22 : true,
          onLeave: compact ? settle : undefined,
          onLeaveBack: compact ? settle : undefined
        }
      });

      function settle(trigger) {
        // Una vez fuera del encuadre, deja el plano listo para volver a entrar.
        trigger.getTween()?.progress?.(1);
        trigger.animation.totalProgress(trigger.progress);
      }

      layers.forEach(layer => {
        const { layer: plane, x = 0, y = 0, rotate = 0, scale = 1 } = layer.dataset;
        const distance = distances[plane];
        const isObject = plane === 'object';
        const motion = {
          x: Number(x) * distance,
          y: Number(y) * distance,
          rotation: Number(rotate) * distance,
          scale: 1 + (Number(scale) - 1) * distance,
          force3D: true,
          ease: isObject ? 'sine.inOut' : 'none'
        };
        if (layer.hasAttribute('data-fade-out')) {
          timeline.fromTo(layer, { opacity: .94 }, { ...motion, opacity: 0, duration: .82 }, .04);
        } else {
          timeline.to(layer, { ...motion, duration: isObject ? .8 : 1 }, isObject ? .12 : 0);
        }
      });
    });

    const vein = document.querySelector('[data-vein]');
    if (vein) {
      gsap.fromTo(vein, { clipPath: 'inset(0 79% 0 0)', opacity: .12 }, {
        clipPath: 'inset(0 0% 0 0)',
        opacity: .64,
        ease: 'sine.inOut',
        scrollTrigger: { trigger: vein.closest('.scene'), start: 'top 94%', end: 'center 50%', scrub: true }
      });
    }

    // Cada hoja sube a su ritmo según su plano: el fondo apenas se mueve, el medio acompaña
    // y el frente cruza rápido, crece y se desenfoca como si pasara junto a la cámara.
    const planes = {
      back: { travel: 60, drift: 8, grow: [1.04, .94], soft: [.15, 1], sharp: [.85, 0] },
      mid: { travel: 125, drift: 16, grow: [.96, 1.06] },
      front: { travel: 230, drift: 34, grow: [.88, 1.28], soft: [0, 1], sharp: [1, 0] }
    };
    document.querySelectorAll('[data-leaf]').forEach(leaf => {
      if (!leaf.offsetWidth) return;
      const plane = planes[leaf.dataset.leaf] || planes.back;
      const travel = plane.travel * (compact ? .6 : 1);
      const inward = leaf.classList.contains('leaf--left') ? 1 : -1;
      const timeline = gsap.timeline({
        defaults: { ease: 'none', duration: 1 },
        scrollTrigger: { trigger: leaf, start: 'top bottom', end: 'bottom top', scrub: compact ? .2 : .6 }
      });
      timeline.fromTo(leaf.querySelector('.leaf-move'),
        { y: travel, x: 0, rotation: -8 * inward, scale: plane.grow[0] },
        { y: -travel, x: inward * plane.drift, rotation: 12 * inward, scale: plane.grow[1], force3D: true }, 0);
      if (plane.soft) {
        timeline.fromTo(leaf.querySelector('.leaf-soft'), { opacity: plane.soft[0] }, { opacity: plane.soft[1], ease: 'power1.in' }, 0);
        timeline.fromTo(leaf.querySelector('.leaf-sharp'), { opacity: plane.sharp[0] }, { opacity: plane.sharp[1], ease: 'power2.in' }, 0);
      }
    });

    // Paralaje de puntero para el follaje: un solo par de variables en la raíz, suavizado.
    let stopPointer = () => {};
    if (wheel) {
      const aim = { x: 0, y: 0 };
      const now = { x: 0, y: 0 };
      let running = false;
      const follow = () => {
        now.x += (aim.x - now.x) * .07;
        now.y += (aim.y - now.y) * .07;
        root.style.setProperty('--px', now.x.toFixed(4));
        root.style.setProperty('--py', now.y.toFixed(4));
        running = Math.abs(aim.x - now.x) + Math.abs(aim.y - now.y) > .001;
        if (running) requestAnimationFrame(follow);
      };
      const onPointer = event => {
        aim.x = event.clientX / window.innerWidth * 2 - 1;
        aim.y = event.clientY / window.innerHeight * 2 - 1;
        if (!running) { running = true; requestAnimationFrame(follow); }
      };
      const onLeave = () => { aim.x = 0; aim.y = 0; if (!running) { running = true; requestAnimationFrame(follow); } };
      window.addEventListener('pointermove', onPointer, { passive: true });
      document.documentElement.addEventListener('pointerleave', onLeave);
      window.addEventListener('blur', onLeave);
      stopPointer = () => {
        window.removeEventListener('pointermove', onPointer);
        document.documentElement.removeEventListener('pointerleave', onLeave);
        window.removeEventListener('blur', onLeave);
        root.style.removeProperty('--px');
        root.style.removeProperty('--py');
      };
    }

    // Cada tarjeta se asienta al entrar en su tramo y cede el paso al salir.
    document.querySelectorAll('[data-journey] [data-step]').forEach((step, index, all) => {
      const card = step.querySelector('.pisco-card');
      const timeline = gsap.timeline({ scrollTrigger: { trigger: step, start: compact ? 'top 68%' : 'top 90%', end: compact ? 'bottom 32%' : 'bottom 10%', scrub: compact ? .2 : .6 } });
      timeline.fromTo(card, { opacity: index ? 0 : 1, y: index ? 36 : 0 }, { opacity: 1, y: 0, duration: .26, ease: 'sine.out' });
      timeline.to(card, { opacity: 1, duration: .48 });
      if (index < all.length - 1) timeline.to(card, { opacity: 0, y: -26, duration: .26, ease: 'sine.in' });
      // Una tarjeta ya desvanecida no debe interceptar toques (p. ej. sobre «Inspeccionar 3D»).
      const release = () => { card.style.pointerEvents = card.style.opacity !== '' && Number(card.style.opacity) < .15 ? 'none' : ''; };
      timeline.eventCallback('onUpdate', release);
      release();
    });

    document.querySelectorAll('[data-enter]').forEach((block, index) => {
      const fromRight = index % 2 === 0;
      gsap.fromTo(block, {
        clipPath: fromRight ? 'inset(-12px -4% -12px 86%)' : 'inset(-12px 86% -12px -4%)',
        x: (fromRight ? 1 : -1) * (compact ? 11 : 18),
        y: compact ? 6 : 10,
        opacity: .55
      }, {
        clipPath: 'inset(-12px -4% -12px -4%)',
        x: 0,
        y: 0,
        opacity: 1,
        ease: 'power1.out',
        scrollTrigger: { trigger: block, start: 'clamp(top 108%)', end: 'clamp(top 80%)', scrub: true }
      });
    });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      stopPointer();
      gsap.ticker.remove(tick);
      lenis?.destroy();
      lenis = undefined;
    };
  });

  function scrollToTarget(target, immediate = false) {
    const offset = parseFloat(getComputedStyle(root).scrollPaddingTop || '0');
    const top = target.id === 'inicio' ? 0 : target.getBoundingClientRect().top + window.scrollY - offset;
    if (lenis) {
      lenis.resize();
      lenis.scrollTo(top, { immediate, lerp: 0, duration: .8, easing: t => 1 - (1 - t) ** 3 });
    } else {
      window.scrollTo({ top, behavior: immediate || reduced.matches ? 'instant' : 'smooth' });
    }
  }

  document.addEventListener('click', event => {
    if (!lenis || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target) return;

    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    scrollToTarget(target, link.classList.contains('skip-link'));
  });

  document.fonts?.ready.then(() => ScrollTrigger.refresh());
  window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true });

  window.MinerosScroll = {
    refresh() {
      lenis?.resize();
      ScrollTrigger.refresh();
    },
    pause() { lenis?.stop(); },
    resume() { lenis?.start(); },
    scrollTo: scrollToTarget,
    get state() {
      return {
        engine: 'GSAP ScrollTrigger',
        lenis: Boolean(lenis),
        reduced: reduced.matches,
        triggers: ScrollTrigger.getAll().length
      };
    }
  };
  ScrollTrigger.refresh();
}());
