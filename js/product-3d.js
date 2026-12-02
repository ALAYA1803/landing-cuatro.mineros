/* El visor se activa al acercarse un GLB de Blender configurado en el HTML. */
(function () {
  'use strict';

  const host = document.querySelector('[data-product-viewer][data-model-src]');
  const url = host?.dataset.modelSrc?.trim();
  if (!url) return;

  const stage = host.querySelector('.product-view-stage');
  const mount = host.querySelector('.product-canvas');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let renderer;
  let resizeObserver;
  let trigger;
  let redraw;
  let visible = false;
  let failed = false;

  function restoreArtwork() {
    failed = true;
    host.removeAttribute('data-model-ready');
    trigger?.kill();
    resizeObserver?.disconnect();
    visibilityObserver.disconnect();
    if (redraw) {
      reduced.removeEventListener('change', redraw);
      document.removeEventListener('visibilitychange', redraw);
    }
    renderer?.dispose();
    mount.replaceChildren();
  }

  async function initialize() {
    try {
      const { THREE, MinerosGLTF } = window;
      const gltf = await new MinerosGLTF.GLTFLoader().loadAsync(url);
      const model = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const longestSide = Math.max(size.x, size.y, size.z);
      if (!(longestSide > 0)) throw new Error('El modelo no tiene geometría visible.');

      const scene = new THREE.Scene();
      const pivot = new THREE.Group();
      model.position.sub(bounds.getCenter(new THREE.Vector3()));
      pivot.add(model);
      pivot.scale.setScalar(2.8 / longestSide);
      scene.add(pivot, new THREE.HemisphereLight(0xfff6e5, 0x62594b, 2.5));

      const key = new THREE.DirectionalLight(0xfff2d8, 3);
      key.position.set(4, 5, 4);
      const rim = new THREE.DirectionalLight(0xe4ebdf, 2.5);
      rim.position.set(-4, 2, -4);
      scene.add(key, rim);

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.addEventListener('webglcontextlost', restoreArtwork, { once: true });
      mount.append(renderer.domElement);

      const camera = new THREE.PerspectiveCamera(35, 1, .1, 50);
      function draw() {
        if (!visible || document.hidden || failed) return;
        renderer.render(scene, camera);
        host.setAttribute('data-model-ready', '');
      }

      function layout() {
        const { clientWidth: width, clientHeight: height } = stage;
        if (!width || !height) return;
        camera.aspect = width / height;
        camera.position.z = 6 / Math.min(1, camera.aspect);
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
        draw();
      }

      function rotate() {
        pivot.rotation.y = reduced.matches ? 0 : ((trigger?.progress ?? .5) - .5) * .85;
        draw();
      }

      resizeObserver = new ResizeObserver(layout);
      resizeObserver.observe(stage);
      redraw = rotate;
      reduced.addEventListener('change', rotate);
      document.addEventListener('visibilitychange', rotate);
      if (window.ScrollTrigger) {
        trigger = window.ScrollTrigger.create({
          trigger: stage,
          start: 'top bottom',
          end: 'bottom top',
          onUpdate() {
            if (!reduced.matches) rotate();
          }
        });
      }
      layout();
      rotate();
    } catch (error) {
      restoreArtwork();
      console.warn('Cuatro Mineros: se conservan los artes porque el GLB no pudo cargarse.', error);
    }
  }

  let started = false;
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) return;
    if (started) redraw?.();
    else {
      started = true;
      initialize();
    }
  });
  visibilityObserver.observe(stage);
}());
