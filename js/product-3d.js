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
  const inspectButton = host.querySelector('.inspect-open');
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
  const inspector = document.getElementById('inspector');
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
    [-.19, .157, .48, 2.00, .20, .157, .48, 2.00]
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
    window.MinerosOres?.reset();
    host.dataset.viewer = 'error';
    if (inspector?.open) inspector.close();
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
        return { pivot, height: size.y, width: Math.max(size.x, size.z) };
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
      // Mina y vid comparten escena, cámara, reflejos y luces con los envases.
      let props;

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

      // Zonas que la escenografía no puede invadir, medidas en píxeles del lienzo.
      const header = Array.from(document.querySelectorAll('.site-header .brand-mark, .site-header .menu-open'));
      const cards = journey ? Array.from(journey.querySelectorAll('.pisco-card')) : [];
      function clearances() {
        const area = stage.getBoundingClientRect();
        const tops = header.concat(inspectButton || [], compact.matches ? controls : [])
          .map(node => node.getBoundingClientRect()).filter(r => r.height && r.top < 160 && r.top > -20).map(r => r.bottom);
        // La cabecera es fija: el límite se expresa respecto del lienzo, aun cuando este se desplaza.
        const headerBottom = Math.max(...header.map(node => node.getBoundingClientRect().bottom), ...tops, 0);
        const first = cards[0];
        const side = first ? first.getBoundingClientRect() : null;
        const card = side && !compact.matches ? Math.min(side.left, window.innerWidth - side.right) - area.left + side.width : 0;
        // En teléfono manda la tarjeta más alta: la franja nunca queda debajo de una de ellas.
        const tallest = Math.max(0, ...cards.map(node => node.offsetHeight));
        const floor = Math.min(stage.clientHeight * .68, Math.max(stage.clientHeight * .5, stage.clientHeight - tallest - 30));
        const closing = cards.length ? stage.clientHeight - cards[cards.length - 1].offsetHeight - 76 : stage.clientHeight;
        // out: cuánto ha salido ya el escenario por arriba (0 a 1), para despedir las piezas al cambiar de sección.
        const out = Math.min(1, Math.max(0, -area.top / stage.clientHeight));
        return { safe: headerBottom - area.top, header: headerBottom, card, floor, closing, out };
      }

      function compose() {
        if (!travelling()) {
          // Composición fija: ambas piezas de frente, también con movimiento reducido.
          const size = Math.min(.62, view.width / view.height * 1.25);
          place(bottle, -.11, .11, size, 0, 0);
          if (tube) place(tube, .22, .11, size, 0, 0);
          window.MinerosOres?.reset();
          const width = stage.clientWidth;
          const height = stage.clientHeight;
          const still = (piece, x) => {
            const tall = size * height * piece.height / reference;
            return { x: (.5 + x) * width, y: .39 * height, w: tall * piece.width / piece.height, h: tall };
          };
          props?.rest({ width, height, pieces: tube ? [still(bottle, -.11), still(tube, .22)] : [still(bottle, -.11)] }, { width, height, view });
          return;
        }
        const entry = current < 0 ? ease(1 + current) : 1;
        const state = pose(compact.matches ? narrow : wide, Math.max(0, current));
        // Un vaivén leve, ligado al recorrido, mantiene vivas las piezas entre tarjetas.
        const sway = Math.sin(Math.max(0, current) * Math.PI * 2) * .012;
        // En pantallas poco apaisadas las piezas se reducen para no invadir la lectura.
        // La mina y la vid solo acompañan la primera y la última tarjeta; en el resto, envases y menas.
        const near = Math.max(0, current);
        const span = 1;
        const quint = t => { const k = Math.min(1, Math.max(0, t)); return k * k * k * (k * (k * 6 - 15) + 10); };
        const showcase = Math.max(1 - quint(near / span), quint((near - (steps - 1 - span)) / span));
        const room = clearances();
        let fit;
        let dx = 0;
        let dy = 0;
        if (compact.matches) {
          // Las piezas suben y se reducen para dejar una franja libre a la mina y la uva.
          const base = Math.min(.55, (room.floor - Math.min(130, stage.clientHeight * .15)) / stage.clientHeight);
          fit = Math.min(.74, Math.max(.5, (base - .14) / .47));
          dy = .5 - (.14 + .47 * fit / 2) - .15;
          // La pieza más alta nunca sube hasta los controles de la cabecera.
          const tallest = (y, scale, piece) => .5 - y - dy - scale * fit * piece.height / reference / 2;
          const top = Math.min(tallest(state.by, state.bs, bottle), tube ? tallest(state.ty, state.ts, tube) : 1);
          dy -= Math.max(0, (room.header + 8) / stage.clientHeight + .012 - top);
          // Sin la franja del bodegón, los envases recuperan su tamaño y lugar.
          fit = .86 + (fit - .86) * showcase;
          dy = .035 + (dy - .035) * showcase;
        } else {
          fit = .94 * Math.min(1, view.width / view.height / 1.45);
          // Un leve corrimiento al centro deja aire en el borde para la parra.
          dx = -.035 * Math.max(-1, Math.min(1, (state.bx + state.tx) / .24));
        }
        if (!compact.matches) {
          // En escritorios medianos las piezas ceden sitio para que la mina quepa junto a la tarjeta.
          const w = stage.clientWidth;
          const lean = (state.bx + state.tx) / 2;
          const side = Math.sign(lean) || 1;
          const settle = Math.min(1, Math.max(0, current - (steps - 2)));
          const weight = Math.min(1, Math.abs(lean) / .13) * (1 - settle) * showcase;
          for (let pass = 0; pass < 2 && weight > 0; pass++) {
            const spans = [[bottle, state.bx, state.bs], [tube, state.tx, state.ts]].filter(item => item[0]).map(([piece, x, scale]) => {
              const half = scale * fit * stage.clientHeight * piece.width / reference / 2;
              const center = (.5 + x + dx) * w;
              return [center - half, center + half];
            });
            const left = Math.min(...spans.map(span => span[0]));
            const right = Math.max(...spans.map(span => span[1]));
            const lack = (room.card + 14 + Math.min(190, w * .17) - (side > 0 ? left : w - right) + 52) * weight;
            if (lack <= 1) break;
            const move = Math.min(lack, Math.max(0, (side > 0 ? w - right : left) - 118));
            dx += side * move / w;
            if (lack - move > 1) fit *= Math.max(.91, 1 - (lack - move) / (right - left));
          }
        }
        place(bottle, state.bx + dx + (1 - entry) * .5, state.by + dy + sway, state.bs * fit, (state.br - (1 - entry) * .35) * Math.PI * 2, .15);
        if (tube) place(tube, state.tx + dx + (1 - entry) * .85, state.ty + dy - sway, state.ts * fit, state.tr * Math.PI * 2, -.35);

        // Siluetas en píxeles para que las menas rodeen las piezas sin taparlas.
        const width = stage.clientWidth;
        const height = stage.clientHeight;
        const outline = (piece, x, y, scale) => {
          const tall = scale * fit * height * piece.height / reference;
          return { x: (.5 + x) * width, y: (.5 - y) * height, w: tall * piece.width / piece.height, h: tall };
        };
        const outlines = [outline(bottle, state.bx + dx + (1 - entry) * .5, state.by + dy + sway, state.bs)];
        if (tube) outlines.push(outline(tube, state.tx + dx + (1 - entry) * .85, state.ty + dy - sway, state.ts));
        const frameState = { width, height, position: Math.max(0, current), entry, last: steps - 1, pieces: outlines, showcase, ...room };
        frameState.props = props?.update(frameState, { width, height, view });
        window.MinerosOres?.update(frameState);
      }

      // La escenografía llega después: si falla, la botella y el estuche siguen igual.
      loader.loadAsync('assets/modelos/Escenografia_CuatroMineros.glb').then(gltf => {
        if (failed) return;
        gltf.scene.traverse(node => { if (node.material?.map) node.material.map.anisotropy = anisotropy; });
        props = window.MinerosProps?.(THREE, scene, gltf.scene);
        host.dataset.props = 'ready';
        request();
      }).catch(() => console.warn('Cuatro Mineros: la escenografía 3D no está disponible.'));

      function draw() {
        if (!visible || document.hidden || failed || inspector?.open) return;
        compose();
        renderer.render(scene, camera);
        host.setAttribute('data-model-ready', '');
        controls.hidden = false;
      }

      // Solo se dibuja mientras la posición cambia; en reposo no hay bucle.
      let previous = 0;
      function step(time) {
        frame = 0;
        if (inspector?.open) { previous = 0; return; }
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
        if (!width || !height || inspector?.open) return;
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
        if (inspector?.open || !event.isPrimary || event.button !== 0 || failed) return;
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

      // ---------- Inspección: el mismo lienzo pasa a un diálogo y el recorrido se detiene. ----------
      const opener = inspectButton;
      if (inspector && opener) {
        const bench = inspector.querySelector('.inspector-stage');
        const pieceButtons = Array.from(inspector.querySelectorAll('[data-piece]'));
        const limits = { zoom: [.8, 3.6], pitch: [-.55, .9] };
        const home = () => ({ yaw: 0, pitch: 0, zoom: 1, x: 0, y: 0 });
        let goal = home();
        let shown = home();
        let chosen = 'both';
        let loop = 0;
        let last = 0;
        let savedScroll = 0;
        const fingers = new Map();
        let tapped = 0;

        const bound = (value, [low, high]) => Math.min(high, Math.max(low, value));
        // El desplazamiento nunca saca las piezas del encuadre.
        function settle() {
          goal.zoom = bound(goal.zoom, limits.zoom);
          goal.pitch = bound(goal.pitch, limits.pitch);
          const reach = Math.max(0, (goal.zoom - 1) / 2);
          goal.x = bound(goal.x, [-reach, reach]);
          goal.y = bound(goal.y, [-reach, reach]);
          inspector.dataset.zoom = goal.zoom.toFixed(2);
          animate();
        }
        function renderBench() {
          const { clientWidth: width, clientHeight: height } = bench;
          if (!width || !height || failed) return;
          props?.hide();
          const size = Math.min(.68, width / height * (chosen === 'both' ? 1.35 : 2.2));
          [[bottle, 'bottle', -.17], [tube, 'tube', .18]].forEach(([piece, name, offset]) => {
            if (!piece) return;
            piece.pivot.visible = chosen === 'both' || chosen === name;
            const x = chosen === 'both' ? offset * Math.min(1, size / .68 * 1.15) : 0;
            place(piece, x, 0, size, 0, 0);
            piece.pivot.rotation.set(shown.pitch, shown.yaw, 0);
          });
          camera.zoom = shown.zoom;
          camera.setViewOffset(width, height, shown.x * width, shown.y * height, width, height);
          renderer.render(scene, camera);
        }
        function tickBench(time) {
          loop = 0;
          if (!inspector.open) return;
          const elapsed = Math.min(1 / 30, last ? (time - last) / 1000 : 1 / 60);
          last = time;
          const k = reduced.matches ? 1 : 1 - Math.exp(-elapsed * 11);
          let moving = false;
          Object.keys(goal).forEach(key => {
            shown[key] += (goal[key] - shown[key]) * k;
            if (Math.abs(goal[key] - shown[key]) < .0006) shown[key] = goal[key];
            else moving = true;
          });
          renderBench();
          if (moving) loop = requestAnimationFrame(tickBench);
          else last = 0;
        }
        function animate() { if (!loop && inspector.open) loop = requestAnimationFrame(tickBench); }
        function resizeBench() {
          const { clientWidth: width, clientHeight: height } = bench;
          if (!inspector.open || !width || !height) return;
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          view.height = 2 * camera.position.length() * Math.tan(camera.fov * Math.PI / 360);
          view.width = view.height * camera.aspect;
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
          renderer.setSize(width, height, false);
          renderBench();
        }
        // Acerca manteniendo quieto el punto indicado (-0,5 a 0,5 desde el centro).
        function zoomBy(factor, cx = 0, cy = 0) {
          const next = bound(goal.zoom * factor, limits.zoom);
          const ratio = next / goal.zoom;
          goal.x = (cx + goal.x) * ratio - cx;
          goal.y = (cy + goal.y) * ratio - cy;
          goal.zoom = next;
          settle();
        }
        function reset() { goal = home(); settle(); }
        function choose(name) {
          chosen = name;
          pieceButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.piece === name)));
          reset();
          shown = { ...goal };
          renderBench();
        }
        function enter() {
          if (failed || inspector.open) return;
          savedScroll = window.scrollY;
          window.MinerosScroll?.pause();
          inspector.showModal();
          bench.append(renderer.domElement);
          chosen = 'both';
          goal = home();
          shown = home();
          choose('both');
          resizeBench();
          inspector.querySelector('.inspector-close').focus();
        }
        function leave() {
          cancelAnimationFrame(loop);
          loop = 0;
          last = 0;
          fingers.clear();
          camera.zoom = 1;
          camera.clearViewOffset();
          pieces.forEach(piece => { piece.pivot.visible = true; piece.pivot.rotation.set(0, 0, 0); });
          mount.append(renderer.domElement);
          // Vuelve al mismo punto del recorrido.
          window.scrollTo({ top: savedScroll, behavior: 'instant' });
          window.MinerosScroll?.resume();
          layout();
          request();
          opener.focus({ preventScroll: true });
        }

        const spot = event => {
          const box = bench.getBoundingClientRect();
          return [(event.clientX - box.left) / box.width - .5, (event.clientY - box.top) / box.height - .5];
        };
        const spread = () => {
          const [a, b] = [...fingers.values()];
          return { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        };
        bench.addEventListener('pointerdown', event => {
          if (event.button !== 0 && event.button !== 2) return;
          bench.setPointerCapture(event.pointerId);
          fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, pan: event.button === 2 || event.shiftKey });
        });
        bench.addEventListener('pointermove', event => {
          const finger = fingers.get(event.pointerId);
          if (!finger) return;
          const dx = event.clientX - finger.x;
          const dy = event.clientY - finger.y;
          const before = fingers.size === 2 ? spread() : null;
          finger.x = event.clientX;
          finger.y = event.clientY;
          if (before) {
            const after = spread();
            goal.x -= (after.x - before.x) / bench.clientWidth;
            goal.y -= (after.y - before.y) / bench.clientHeight;
            const box = bench.getBoundingClientRect();
            zoomBy(after.distance / Math.max(1, before.distance), (after.x - box.left) / box.width - .5, (after.y - box.top) / box.height - .5);
          } else if (fingers.size === 1) {
            if (finger.pan) {
              goal.x -= dx / bench.clientWidth;
              goal.y -= dy / bench.clientHeight;
            } else {
              goal.yaw += dx * .0095;
              goal.pitch += dy * .006;
              // Con acercamiento, el arrastre vertical recorre la pieza de arriba abajo.
              if (goal.zoom > 1.25) { goal.pitch -= dy * .006; goal.y -= dy / bench.clientHeight; }
            }
            settle();
          }
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type =>
          bench.addEventListener(type, event => fingers.delete(event.pointerId)));
        bench.addEventListener('contextmenu', event => event.preventDefault());
        bench.addEventListener('dblclick', event => {
          if (goal.zoom > 1.3) reset();
          else zoomBy(2.4 / goal.zoom, ...spot(event));
        });
        bench.addEventListener('wheel', event => {
          event.preventDefault();
          zoomBy(Math.exp(-event.deltaY * .0014), ...spot(event));
        }, { passive: false });
        inspector.addEventListener('keydown', event => {
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
          if (arrow && event.shiftKey) { goal.x += arrow[0] * .08; goal.y += arrow[1] * .08; settle(); }
          else if (arrow) { goal.yaw += arrow[0] * .22; goal.pitch += arrow[1] * .14; settle(); }
          else if (event.key === '+' || event.key === '=') zoomBy(1.2);
          else if (event.key === '-') zoomBy(1 / 1.2);
          else if (event.key === '0') reset();
          else return;
          event.preventDefault();
        });
        inspector.addEventListener('click', event => {
          const button = event.target.closest('button');
          if (!button) return;
          if (button.classList.contains('inspector-close')) inspector.close();
          else if (button.dataset.piece) choose(button.dataset.piece);
          else if (button.dataset.zoom === 'reset') reset();
          else if (button.dataset.zoom) zoomBy(button.dataset.zoom === 'in' ? 1.35 : 1 / 1.35);
        });
        opener.addEventListener('click', enter);
        inspector.addEventListener('close', leave);
        new ResizeObserver(resizeBench).observe(bench);
        if (!tube) inspector.querySelector('[data-piece="tube"]').hidden = true;
      }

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
