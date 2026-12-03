/* El scroll gobierna la profundidad. El texto se asienta al entrar en lectura. */
(function initialize() {
  'use strict';

  if (document.querySelector('[data-landing]').hidden) {
    document.addEventListener('mineros:access-granted', initialize, { once: true });
    return;
  }

  const root = document.documentElement;
  const header = document.querySelector('.site-header');
  const progress = header.querySelector('.reading-progress span');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const nav = Array.from(header.querySelectorAll('nav a'), link => ({
    link,
    target: document.getElementById(link.hash.slice(1))
  }));

  const product = document.querySelector('[data-product-viewer][data-model-src]');
  if (product?.dataset.modelSrc.trim()) {
    const scriptBase = new URL('js/viewer.js', document.baseURI);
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
      loadScript('vendor/three.min.js')
        .then(() => loadScript('vendor/gltf-loader.min.js'))
        .then(() => loadScript('product-3d.js'))
        .catch(() => console.warn('Cuatro Mineros: se conservan los artes porque el visor 3D no está disponible.'));
    }, { rootMargin: '200px 0px' });
    loadOnApproach.observe(product);
  }

  let lenis;
  let activeLink;
  let navOffsets = [];
  let viewportHeight = window.innerHeight;
  let scrollLimit = 0;
  let pendingFrame = 0;

  function measureNavigation() {
    const y = window.scrollY;
    viewportHeight = window.innerHeight;
    navOffsets = nav.map(({ link, target }) => ({ link, top: target.getBoundingClientRect().top + y }));
    scrollLimit = Math.max(0, root.scrollHeight - viewportHeight);
    updateNavigation();
  }

  function updateNavigation() {
    pendingFrame = 0;
    const y = window.scrollY;
    header.toggleAttribute('data-glass', y > 26);
    if (!reduced.matches && scrollLimit) progress.style.transform = 'scaleX(' + Math.min(1, Math.max(0, y / scrollLimit)) + ')';

    const probe = y + Math.min(viewportHeight * .29, 220);
    let nextLink;
    for (const { link, top } of navOffsets) {
      if (top > probe) break;
      nextLink = link;
    }
    if (scrollLimit > 0 && y >= scrollLimit - 2) nextLink = nav.at(-1).link;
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
      progress.style.removeProperty('transform');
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
        scrollTrigger: { trigger: block, start: 'clamp(top 115%)', end: 'clamp(top 55%)', scrub: true }
      });
    });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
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
