/* El visor se activa al acercarse un GLB o glTF local configurado en el HTML. */
(function () {
  'use strict';

  const host = document.querySelector('[data-product-viewer][data-model-src]');
  const url = host?.dataset.modelSrc?.trim();
  if (!url) return;

  const stage = host.querySelector('.product-view-stage');
  const mount = host.querySelector('.product-canvas');
  const controls = host.querySelector('.product-controls');
  const modelDirectory = new URL('assets/modelos/', document.baseURI);
  const safePath = /^(?:[\w-]+\/)*[\w-]+\.(?:glb|gltf|bin|png|jpe?g|webp)$/i;

  function resolveModelResource(value) {
    if (/^blob:/i.test(value) && new URL(value).origin === modelDirectory.origin) return value;
    if (/^data:(?:application\/(?:octet-stream|gltf-buffer)|image\/(?:png|jpeg|webp));base64,[\da-z+/=]+$/i.test(value)) return value;
    const request = new URL(value, document.baseURI);
    if (!request.href.startsWith(modelDirectory.href) || !safePath.test(request.href.slice(modelDirectory.href.length))) {
      throw new Error('Recurso de modelo fuera de assets/modelos/.');
    }
    return request.href;
  }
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
    controls.hidden = true;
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
      if (!/^assets\/modelos\/(?:[\w-]+\/)*[\w-]+\.(?:glb|gltf)$/i.test(url)) throw new Error('Ruta de modelo inválida.');
      const { THREE, MinerosGLTF } = window;
      const manager = new THREE.LoadingManager();
      manager.setURLModifier(resolveModelResource);
      const gltf = await new MinerosGLTF.GLTFLoader(manager).loadAsync(url);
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
      let manualAngle = null;
      let pointer;
      function draw() {
        if (!visible || document.hidden || failed) return;
        renderer.render(scene, camera);
        host.setAttribute('data-model-ready', '');
        controls.hidden = false;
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
        pivot.rotation.y = manualAngle ?? (reduced.matches ? 0 : ((trigger?.progress ?? .5) - .5) * .85);
        draw();
      }

      controls.addEventListener('click', event => {
        const button = event.target.closest('button[data-turn]');
        if (!button || failed) return;
        const direction = Number(button.dataset.turn);
        manualAngle = direction === 0 ? 0 : pivot.rotation.y + direction * Math.PI / 6;
        rotate();
      });
      mount.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0 || failed) return;
        mount.setPointerCapture(event.pointerId);
        pointer = { id: event.pointerId, x: event.clientX, angle: pivot.rotation.y };
      });
      mount.addEventListener('pointermove', event => {
        if (event.pointerId !== pointer?.id || failed) return;
        manualAngle = pointer.angle + (event.clientX - pointer.x) * .012;
        rotate();
      });
      mount.addEventListener('lostpointercapture', () => { pointer = undefined; });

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
            if (!reduced.matches && manualAngle === null) rotate();
          }
        });
      }
      layout();
      rotate();
    } catch (error) {
      restoreArtwork();
      console.warn('Cuatro Mineros: se conservan los artes porque el modelo no pudo cargarse.', error);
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
