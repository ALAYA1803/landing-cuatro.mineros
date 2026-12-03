/* El visor se activa al acercarse un GLB o glTF local configurado en el HTML. */
(function () {
  'use strict';

  const host = document.querySelector('[data-product-viewer][data-model-src]');
  const url = host?.dataset.modelSrc?.trim();
  const extraUrl = host?.dataset.modelExtra?.trim();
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
  const journey = host.closest('[data-journey]');
  const steps = journey ? journey.querySelectorAll('[data-step]').length : 0;
  const compact = matchMedia('(max-width: 760px)');

  // Un fotograma clave por tramo. x: fracción del ancho; s: alto del estuche frente al lienzo;
  // r: giro en vueltas. Botella (b) y estuche (t) se calculan solo desde la posición del scroll.
  const keys = ['bx', 'by', 'bs', 'br', 'tx', 'ty', 'ts', 'tr'];
  const frames = rows => rows.map(row => Object.fromEntries(keys.map((key, i) => [key, row[i]])));
  const wide = frames([
    [.17, -.035, .82, -.04, .36, -.055, .66, -.12],
    [-.15, -.035, .81, .22, -.34, -.045, .70, .16],
    [.13, -.035, .76, .50, .32, -.035, .76, .50],
    [-.21, -.205, 1.10, 1.00, -.41, -.03, .50, .82],
    [.31, -.035, .74, 1.18, .12, -.035, .75, 1.08],
    [-.12, -.035, .75, 1.84, -.32, -.035, .73, 1.82],
    [-.075, .08, .54, 2.00, .085, .08, .54, 2.00]
  ]);
  // En móvil las piezas ocupan la mitad superior y las tarjetas la inferior.
  const narrow = frames([
    [-.10, .15, .47, -.04, .27, .14, .38, -.12],
    [.12, .15, .47, .22, -.24, .14, .39, .16],
    [-.18, .16, .45, .50, .19, .16, .45, .50],
    [0, .13, .56, 1.00, -.64, .16, .35, .82],
    [.20, .18, .42, 1.18, -.19, .18, .42, 1.08],
    [-.20, .18, .42, 1.84, .19, .18, .42, 1.82],
    [-.19, .115, .48, 2.00, .20, .115, .48, 2.00]
  ]);
  const clamp = value => Math.min(1, Math.max(0, value));
  const ease = value => value * value * (3 - 2 * value);

  // Curva continua entre tramos: sin esquinas ni paradas, y sin sobrepasar los encuadres.
  function pose(list, position) {
    const last = list.length - 1;
    const index = Math.min(last - 1, Math.max(0, Math.floor(position)));
    const raw = clamp(position - index);
    // Baja el ritmo junto a cada tarjeta sin llegar a detenerse.
    const t = raw - .55 * Math.sin(2 * Math.PI * raw) / (2 * Math.PI);
    const result = {};
    keys.forEach(key => {
      const at = i => list[Math.min(last, Math.max(0, i))][key];
      const slope = i => {
        const before = at(i) - at(i - 1);
        const after = at(i + 1) - at(i);
        return before * after > 0 ? 2 * before * after / (before + after) : 0;
      };
      const t2 = t * t;
      const t3 = t2 * t;
      result[key] = (2 * t3 - 3 * t2 + 1) * at(index) + (t3 - 2 * t2 + t) * slope(index) +
        (-2 * t3 + 3 * t2) * at(index + 1) + (t3 - t2) * slope(index + 1);
    });
    return result;
  }

  let renderer;
  let resizeObserver;
  let redraw;
  let visible = false;
  let failed = false;

  function restoreArtwork() {
    failed = true;
    journey?.setAttribute('data-static', '');
    window.MinerosScroll?.refresh();
    host.removeAttribute('data-model-ready');
    controls.hidden = true;
    resizeObserver?.disconnect();
    visibilityObserver.disconnect();
    if (redraw) {
      reduced.removeEventListener('change', redraw);
      document.removeEventListener('visibilitychange', redraw);
    }
    renderer?.dispose();
    mount.replaceChildren();
  }

  // Vidrio incoloro para el lienzo transparente: casi invisible de frente y definido en los bordes.
  function clearLayer(THREE, color, center, edge) {
    const material = new THREE.MeshPhysicalMaterial({ color, roughness: .03, metalness: 0, transparent: true, depthWrite: false });
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        `float rim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2);
        diffuseColor.a = mix(${center.toFixed(3)}, ${edge.toFixed(3)}, rim);
        #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `clear-${center}-${edge}`;
    return material;
  }

  // Los reflejos se suman aparte; solo pasan los brillos para no lavar la transparencia.
  function reflectionLayer(THREE) {
    const material = new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: .04, ior: 1.51, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor
    });
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>',
        `#include <colorspace_fragment>
        gl_FragColor.rgb = max(gl_FragColor.rgb - vec3(.34), 0.0) * .8;`);
    };
    return material;
  }

  // Estudio procedural: da reflejos al vidrio y a los metales sin descargar un HDR.
  function studioEnvironment(THREE, target) {
    const room = new THREE.Scene();
    const shell = new THREE.SphereGeometry(10, 32, 16);
    const position = shell.attributes.position;
    const colors = [];
    for (let i = 0; i < position.count; i += 1) {
      const level = .12 + .55 * Math.pow((position.getY(i) / 10 + 1) / 2, 1.4);
      colors.push(level, level, level);
    }
    shell.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    room.add(new THREE.Mesh(shell, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    [[-5, 2, 4, 2.2, 6, 3.2], [6, 1, 1, .9, 7, 4.5], [0, 7, 1, 5, 3, 2.4], [-3, 1, -6, 1, 6, 3], [3, .5, 7, 3, 3, .9]]
      .forEach(([x, y, z, width, height, power]) => {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power), side: THREE.DoubleSide }));
        panel.position.set(x, y, z);
        panel.lookAt(0, 0, 0);
        room.add(panel);
      });
    const generator = new THREE.PMREMGenerator(target);
    const texture = generator.fromScene(room, .02).texture;
    generator.dispose();
    return texture;
  }

  async function initialize() {
    try {
      const urls = [url, extraUrl].filter(Boolean);
      if (!urls.every(value => /^assets\/modelos\/(?:[\w-]+\/)*[\w-]+\.(?:glb|gltf)$/i.test(value))) throw new Error('Ruta de modelo inválida.');
      const { THREE, MinerosGLTF } = window;
      const manager = new THREE.LoadingManager();
      manager.setURLModifier(resolveModelResource);
      const loader = new MinerosGLTF.GLTFLoader(manager);
      const loaded = await Promise.all(urls.map(value => loader.loadAsync(value)));
      // Cada pieza gira y viaja sobre su propio eje, a la misma escala real.
      const pieces = loaded.map(gltf => {
        const bounds = new THREE.Box3().setFromObject(gltf.scene);
        const size = bounds.getSize(new THREE.Vector3());
        if (!(size.y > 0)) throw new Error('El modelo no tiene geometría visible.');
        gltf.scene.position.sub(bounds.getCenter(new THREE.Vector3()));
        const pivot = new THREE.Group();
        pivot.add(gltf.scene);
        return { pivot, height: size.y };
      });
      const reference = Math.max(...pieces.map(piece => piece.height));
      const [bottle, tube] = pieces;

      const scene = new THREE.Scene();
      const model = new THREE.Group();
      pieces.forEach(piece => model.add(piece.pivot));
      scene.add(model, new THREE.HemisphereLight(0xffffff, 0x77716a, .35));

      const key = new THREE.DirectionalLight(0xfff6ea, 1.1);
      key.position.set(4, 5, 4);
      const rim = new THREE.DirectionalLight(0xf2f5ff, .9);
      rim.position.set(-4, 2, -4);
      scene.add(key, rim);

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      scene.environment = studioEnvironment(THREE, renderer);
      const anisotropy = renderer.capabilities.getMaxAnisotropy();
      const meshes = [];
      model.traverse(node => { if (node.isMesh) meshes.push(node); });
      meshes.forEach(node => {
        [].concat(node.material).forEach(material => {
          if (material.map) material.map.anisotropy = anisotropy;
        });
        const name = node.material?.name;
        if (name === 'Vidrio_Botella') {
          node.material = clearLayer(THREE, 0x8d9291, .035, .62);
          node.renderOrder = 2;
          const shine = new THREE.Mesh(node.geometry, reflectionLayer(THREE));
          shine.renderOrder = 3;
          node.add(shine);
        } else if (name === 'Liquido_Pisco') {
          // Three.js no dibuja una transmisión dentro de otra: el pisco usa una capa translúcida.
          node.material = clearLayer(THREE, 0xc4c9c8, .025, .3);
          node.renderOrder = 1;
        }
      });
      renderer.domElement.addEventListener('webglcontextlost', restoreArtwork, { once: true });
      mount.append(renderer.domElement);

      const camera = new THREE.PerspectiveCamera(28, 1, .1, 60);
      camera.position.set(0, .7, 9);
      camera.lookAt(0, 0, 0);
      const view = { width: 1, height: 1 };
      let turn = 0;
      let pointer;
      let target = 0;
      let current = null;
      let frame = 0;

      const travelling = () => Boolean(steps) && !reduced.matches && !journey.hasAttribute('data-static');

      // Posición continua: -1 antes de entrar, 0..n-1 a lo largo de los tramos.
      function measure() {
        if (!travelling()) return 0;
        const box = journey.getBoundingClientRect();
        const screen = stage.clientHeight || window.innerHeight;
        if (box.top > 0) return -clamp(box.top / screen);
        return clamp(-box.top / Math.max(1, box.height - screen)) * (steps - 1);
      }

      function place(piece, x, y, height, angle, depth) {
        // Compensa la perspectiva de la pieza que queda un paso atrás.
        const fit = (9 - depth) / 9;
        piece.pivot.position.set(x * view.width * fit, y * view.height * fit, depth);
        piece.pivot.scale.setScalar(height * view.height * fit / reference);
        piece.pivot.rotation.y = angle + turn;
      }

      function compose() {
        if (!travelling()) {
          // Composición fija: ambas piezas de frente, también con movimiento reducido.
          const size = Math.min(.82, view.width / view.height * 1.5);
          place(bottle, -.17, 0, size, 0, 0);
          if (tube) place(tube, .18, 0, size, 0, 0);
          return;
        }
        const entry = current < 0 ? ease(1 + current) : 1;
        const state = pose(compact.matches ? narrow : wide, Math.max(0, current));
        // Un vaivén leve, ligado al recorrido, mantiene vivas las piezas entre tarjetas.
        const sway = Math.sin(Math.max(0, current) * Math.PI * 2) * .012;
        // En pantallas poco apaisadas las piezas se reducen para no invadir la lectura.
        const fit = compact.matches ? 1 : Math.min(1, view.width / view.height / 1.45);
        place(bottle, state.bx + (1 - entry) * .5, state.by + sway, state.bs * fit, (state.br - (1 - entry) * .35) * Math.PI * 2, .15);
        if (tube) place(tube, state.tx + (1 - entry) * .85, state.ty - sway, state.ts * fit, state.tr * Math.PI * 2, -.35);
      }

      function draw() {
        if (!visible || document.hidden || failed) return;
        compose();
        renderer.render(scene, camera);
        host.setAttribute('data-model-ready', '');
        controls.hidden = false;
      }

      // Solo se dibuja mientras la posición cambia; en reposo no hay bucle.
      let previous = 0;
      function step(time) {
        frame = 0;
        const elapsed = Math.min(.05, previous ? (time - previous) / 1000 : 1 / 60);
        previous = time;
        target = measure();
        if (current === null || reduced.matches) current = target;
        else current += (target - current) * (1 - Math.exp(-elapsed * 8));
        if (Math.abs(target - current) < .0008) current = target;
        draw();
        if (current !== target && visible && !document.hidden && !failed) frame = requestAnimationFrame(step);
        else previous = 0;
      }
      function request() {
        if (!frame && !failed) frame = requestAnimationFrame(step);
      }

      function layout() {
        const { clientWidth: width, clientHeight: height } = stage;
        if (!width || !height) return;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        view.height = 2 * camera.position.length() * Math.tan(camera.fov * Math.PI / 360);
        view.width = view.height * camera.aspect;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact.matches ? 1.25 : 1.5));
        renderer.setSize(width, height, false);
        current = target = measure();
        draw();
      }

      function refresh() {
        if (reduced.matches) { turn = 0; syncSlider(); }
        layout();
        request();
      }

      const slider = controls.querySelector('input[type="range"]');
      const describe = degrees => slider.setAttribute('aria-valuetext',
        degrees + (document.documentElement.lang === 'en' ? ' degrees' : ' grados'));
      document.addEventListener('mineros:language', () => describe(slider.value));
      // El deslizador y el arrastre comparten el mismo giro.
      function syncSlider() {
        const degrees = Math.round(((turn * 180 / Math.PI + 180) % 360 + 360) % 360 - 180);
        slider.value = degrees;
        describe(degrees);
      }
      slider.addEventListener('input', () => {
        turn = Number(slider.value) * Math.PI / 180;
        describe(slider.value);
        request();
      });
      mount.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0 || failed) return;
        mount.setPointerCapture(event.pointerId);
        pointer = { id: event.pointerId, x: event.clientX, turn };
      });
      mount.addEventListener('pointermove', event => {
        if (event.pointerId !== pointer?.id || failed) return;
        turn = pointer.turn + (event.clientX - pointer.x) * .012;
        syncSlider();
        request();
      });
      mount.addEventListener('lostpointercapture', () => { pointer = undefined; });

      resizeObserver = new ResizeObserver(layout);
      resizeObserver.observe(stage);
      redraw = refresh;
      reduced.addEventListener('change', refresh);
      document.addEventListener('visibilitychange', refresh);
      window.addEventListener('scroll', () => { if (visible) request(); }, { passive: true });
      layout();
      request();
      window.MinerosScroll?.refresh();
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
