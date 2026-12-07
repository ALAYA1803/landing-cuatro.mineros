/* Escenografía 3D de #producto: la mina (casco con linterna, lámpara, pico y roca) y la uva
   (parra con racimos de Quebranta). Modeladas en Blender (blender/escenografia.py) y cargadas
   como GLB en la misma escena que la botella y el estuche. Aquí solo se compone y se ilumina. */
(function () {
  'use strict';

  const clamp = value => Math.min(1, Math.max(0, value));
  const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  window.MinerosProps = function (THREE, scene, model) {
    const compact = matchMedia('(max-width: 760px)');
    const V = (x, y, z) => new THREE.Vector3(x, y, z);

    // ---------- Texturas ----------
    function texture(size, paint, color) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      paint(canvas.getContext('2d'), size);
      const map = new THREE.CanvasTexture(canvas);
      if (color) map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      return map;
    }
    const soft = (inner, outer) => texture(128, (g, s) => {
      const fill = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      fill.addColorStop(0, inner); fill.addColorStop(1, outer);
      g.fillStyle = fill; g.fillRect(0, 0, s, s);
    }, true);
    const shade = soft('rgba(35,24,10,.62)', 'rgba(35,24,10,0)');
    const halo = soft('rgba(255,238,196,.95)', 'rgba(255,190,96,0)');


    // ---------- Piezas del GLB ----------
    const mine = new THREE.Group();
    const vine = new THREE.Group();
    const mineModel = model.getObjectByName('Mina');
    const vineModel = model.getObjectByName('Parra');
    const lens = model.getObjectByName('Lente');
    const flame = model.getObjectByName('Llama');
    if (!mineModel || !vineModel || !lens || !flame) throw new Error('La escenografía no tiene las piezas esperadas.');
    mine.add(mineModel);
    vine.add(vineModel);
    // Las uvas comparten cuatro mallas: una llamada de dibujo por variante.
    const berries = new Map();
    vineModel.children.filter(node => node.isMesh && node.name.startsWith('uva')).forEach(node => {
      if (!berries.has(node.geometry)) berries.set(node.geometry, []);
      berries.get(node.geometry).push(node);
    });
    berries.forEach(nodes => {
      const bunch = new THREE.InstancedMesh(nodes[0].geometry, nodes[0].material, nodes.length);
      nodes.forEach((node, i) => { node.updateMatrix(); bunch.setMatrixAt(i, node.matrix); vineModel.remove(node); });
      vineModel.add(bunch);
    });
    mine.traverse(node => {
      if (!node.isMesh) return;
      if (node.material.name === 'Vidrio_Lampara') { node.material.depthWrite = false; node.renderOrder = 4; }
      if (node.material.metalness > .9) node.material.envMapIntensity = .95;
    });
    // Medidas reales de cada conjunto, en sus unidades, para encuadrar sin colisiones.
    const measure = group => { group.updateMatrixWorld(true); return new THREE.Box3().setFromObject(group); };
    const mineBox = measure(mine);
    const vineBox = measure(vine);
    const mineWide = mineBox.max.x - mineBox.min.x;
    const mineTall = (mineBox.max.y - mineBox.min.y) / mineWide;
    const mineMiddle = (mineBox.max.x + mineBox.min.x) / 2;
    // La parra se mide desde su arranque: ancho hacia el interior, alto hacia arriba y abajo.
    const vineWide = -vineBox.min.x;
    const vineUp = vineBox.max.y;
    const vineDown = -vineBox.min.y;

    const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, depthWrite: false, toneMapped: false }));
    glint.position.set(.04, 0, .03);
    glint.scale.setScalar(.7);
    lens.add(glint);
    const flameGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, opacity: .6, depthWrite: false, toneMapped: false }));
    flameGlow.position.set(0, 0, .02);
    flameGlow.scale.setScalar(.5);
    flame.add(flameGlow);

    // ---------- Sombras de contacto y luz ----------
    function shadow() {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: shade, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
      sprite.renderOrder = -2;
      scene.add(sprite);
      return sprite;
    }
    const mineShadow = shadow();
    // Penumbra cálida detrás de la mina: da contraste a la luz sin oscurecer la sección.
    const dusk = shadow();
    dusk.renderOrder = -3;
    const pieceShadows = [shadow(), shadow()];

    const beamMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { power: { value: 0 } },
      vertexShader: `varying float along; varying vec3 facing; varying vec3 eye;
        void main() { along = position.y; facing = normalMatrix * normal;
          vec4 seen = modelViewMatrix * vec4(position, 1.0); eye = -seen.xyz; gl_Position = projectionMatrix * seen; }`,
      fragmentShader: `uniform float power; varying float along; varying vec3 facing; varying vec3 eye;
        void main() { float core = pow(abs(dot(normalize(facing), normalize(eye))), 2.2);
          float fade = pow(1.0 - along, 1.25) * smoothstep(0.0, .04, along);
          gl_FragColor = vec4(1.0, .89, .62, core * fade * power);
          #include <colorspace_fragment>
        }`
    });
    const beamShape = new THREE.CylinderGeometry(1, .11, 1, 64, 24, true).translate(0, .5, 0);
    // La normal radial basta para desvanecer los bordes del cono.
    const beam = new THREE.Mesh(beamShape, beamMaterial);
    beam.renderOrder = -1;
    const spot = new THREE.SpotLight(0xffbd6e, 0, 0, .3, .85, 0);
    const ember = new THREE.PointLight(0xffa445, 0, 2.6, 1.6);
    scene.add(mine, vine, beam, spot, spot.target, ember);

    function hide() {
      [mine, vine, beam, mineShadow, dusk, ...pieceShadows].forEach(node => { node.visible = false; });
      spot.intensity = ember.intensity = 0;
    }
    hide();

    // frame: { width, height, view } convierte píxeles del lienzo a la escena.
    function world(frame, x, y, z) {
      const fit = (9 - z) / 9;
      return V((x / frame.width - .5) * frame.view.width * fit, (.5 - y / frame.height) * frame.view.height * fit, z);
    }
    const unit = (frame, pixels, z) => pixels / frame.height * frame.view.height * (9 - z) / 9;

    // Coloca los dos conjuntos. mineAt: centro de la base; vineAt: arranque de la parra.
    function arrange(frame, mineAt, vineAt, pieces, power) {
      const mz = -.55;
      mine.visible = mineShadow.visible = dusk.visible = mineAt.shown > .01 && mineAt.w > 1;
      const scale = unit(frame, mineAt.w, mz) / mineWide;
      // facing 1: la linterna mira a la derecha; -1: a la izquierda.
      mine.scale.set(scale * mineAt.facing, scale, scale);
      mine.position.copy(world(frame, mineAt.x, mineAt.y, mz));
      mine.position.x -= mineMiddle * scale * mineAt.facing;
      dusk.position.copy(world(frame, mineAt.x, mineAt.y - mineAt.w * .36, -1.6));
      dusk.scale.set(unit(frame, mineAt.w * 2.5, -1.6), unit(frame, mineAt.w * 2, -1.6), 1);
      dusk.material.opacity = .6 * mineAt.shown * (mineAt.glow ?? 1);
      mineShadow.position.copy(world(frame, mineAt.x, mineAt.y - mineAt.w * .03, mz));
      mineShadow.scale.set(unit(frame, mineAt.w * 1.18, mz), unit(frame, mineAt.w * .22, mz), 1);

      vine.visible = vineAt.shown > .01;
      vine.position.copy(world(frame, vineAt.x, vineAt.y, -.55));
      const grow = unit(frame, vineAt.w, -.55) / vineWide;
      vine.scale.set(grow * vineAt.facing, grow, grow);
      vine.rotation.z = vineAt.sway * vineAt.facing;

      pieceShadows.forEach((sprite, i) => {
        const piece = pieces[i];
        sprite.visible = Boolean(piece);
        if (!piece) return;
        sprite.position.copy(world(frame, piece.x, piece.y + piece.h * .505, -.2));
        sprite.scale.set(unit(frame, piece.w * 1.9, -.2), unit(frame, piece.w * .3, -.2), 1);
        sprite.material.opacity = .72 * piece.shown;
      });

      scene.updateMatrixWorld(true);
      const from = lens.getWorldPosition(V());
      const bottle = pieces[0];
      const to = world(frame, bottle.x, bottle.y + bottle.h * .04, -1.7);
      const way = to.clone().sub(from);
      const length = way.length();
      beam.visible = power > .01;
      beam.position.copy(from);
      beam.quaternion.setFromUnitVectors(V(0, 1, 0), way.normalize());
      const spread = unit(frame, bottle.h * .3, 0);
      beam.scale.set(spread, length * 1.32, spread);
      // Si el estuche queda entre la linterna y la botella, el haz se atenúa para no lavar su etiqueta.
      const other = pieces[1];
      const mouth = (from.x / frame.view.width + .5) * frame.width;
      const crosses = other ? clamp((other.x - Math.min(mouth, bottle.x)) / (other.w * .6)) * clamp((Math.max(mouth, bottle.x) - other.x) / (other.w * .6)) : 0;
      beamMaterial.uniforms.power.value = .7 * power * (1 - .75 * crosses);
      spot.position.copy(from);
      spot.position.z += .9;
      spot.target.position.copy(to);
      spot.target.updateMatrixWorld();
      spot.angle = Math.min(.7, Math.atan(unit(frame, bottle.h * .55, 0) / Math.max(.4, length)));
      spot.intensity = 1.1 * power;
      flame.getWorldPosition(ember.position);
      ember.position.z += .35 * scale;
      ember.intensity = 1.1 * scale * mineAt.shown * (mineAt.glow ?? 1);
    }

    const box = (x, y, w, h) => ({ x, y, w, h });
    const pxPerUnit = vw => vw / vineWide;
    // Caja de la parra en píxeles a partir de su arranque.
    function vineFrame(at) {
      const k = pxPerUnit(at.w);
      const tall = (vineUp + vineDown) * k;
      return box(at.x - at.facing * vineWide * k / 2, at.y - vineUp * k + tall / 2, vineWide * k, tall);
    }

    // Recorrido: todo se calcula desde la posición del scroll, sin bucle propio.
    // state.safe: borde inferior de la cabecera (px del lienzo); state.card: ancho que ocupa la tarjeta;
    // state.floor: límite inferior libre sobre la tarjeta en teléfono.
    function update(state, frame) {
      const { width, height, position, last, safe, card, floor } = state;
      // Solo se muestran en la primera y la última tarjeta: el resto del recorrido queda libre.
      const entry = state.entry * state.showcase;
      const narrow = compact.matches;
      const pieces = state.pieces.map(piece => ({ ...piece, shown: state.entry }));
      const left = Math.min(...pieces.map(p => p.x - p.w / 2));
      const right = Math.max(...pieces.map(p => p.x + p.w / 2));
      const bottom = Math.max(...pieces.map(p => p.y + p.h / 2));
      let mineAt;
      let vineAt;
      if (narrow) {
        // Teléfono: franja propia bajo las piezas; mina a la izquierda y uva a la derecha.
        const tall = Math.min(height * .17, 145, Math.max(60, floor - bottom + 14));
        const w = Math.min(tall / mineTall, width * .53);
        const vw = Math.min(width - w - 14, width * .43, (floor - bottom + 24) / (vineUp + vineDown) * vineWide);
        mineAt = { x: w / 2 + 6 - (1 - entry) * (w + 30), y: floor + (1 - entry) * (height - floor + 20), w: w * (1 - .2 * (1 - entry)), facing: 1, shown: entry };
        const top = floor - (vineUp + vineDown) * pxPerUnit(vw);
        vineAt = { x: width + vw * .06 + (1 - entry) * width * .7, y: top + vineUp * pxPerUnit(vw), w: vw, facing: 1, shown: entry, sway: 0 };
      } else {
        const settle = smooth(position - (last - 1));
        const lean = ((left + right) / 2 / width - .5) / .13;
        const ending = settle > .5;
        // La mina se asienta del lado de la tarjeta y la parra en el borde opuesto.
        const onLeft = ending || lean > 0;
        const swap = settle > 0 ? smooth(Math.abs(1 - 2 * settle)) : 1;
        const side = entry * (ending ? swap : smooth(Math.abs(lean)) * swap);
        // El ancho sale del hueco real entre la tarjeta (o el borde) y las piezas.
        const near = ending ? 24 : card;
        // Entre la lámpara y el envase queda aire para que el haz se vea sobre el vidrio.
        const gap = 52;
        const room = (onLeft ? left : width - right) - near - 14 - gap;
        const wide = Math.min(390, Math.max(230, width * .235));
        const w = Math.min(wide, Math.max(0, room));
        const fits = smooth((room - 96) / 60);
        const shown = side * fits;
        const leave = 1 - shown;
        const scaleOut = 1 - .2 * leave;
        const x = (onLeft ? left - w / 2 - 8 - gap : right + w / 2 + 8 + gap) + (onLeft ? -1 : 1) * leave * w * .45;
        // Al cambiar de lado la mina baja fuera del encuadre: nada se atenúa.
        // Sale como un traspaso: se hunde, se encoge y se retira por su costado a la vez que la luz se apaga;
        // solo se oculta cuando ya está fuera del encuadre.
        const baseY = ending ? Math.min(height * .74, state.closing - 4) : height * .9;
        mineAt = { x, y: baseY + leave * (Math.max(0, height - baseY) + w * mineTall * 1.2 + 12), w: w * scaleOut, facing: onLeft ? 1 : -1, shown };
        // La parra nunca sube a la cabecera: entra y sale por su costado, por debajo de ella.
        const outer = onLeft ? width - right : left;
        const vw = Math.min(430, width * .26, Math.max(230, (outer + 70) / .92));
        const away = (1 - side) * vw * 1.2;
        // Si el borde libre es estrecho, la parra se corre hacia fuera antes que tocar un envase.
        const over = Math.max(0, vw * .92 - outer + 8);
        vineAt = {
          x: onLeft ? width + vw * .05 + over + away : -vw * .05 - over - away,
          y: safe + 14 + vineUp * pxPerUnit(vw), w: vw, facing: onLeft ? 1 : -1, shown: side, sway: Math.sin(position * 2.1) * .012
        };
      }
      // Al salir de la sección nada sube bajo la cabecera fija: se queda por debajo y,
      // para no montarse sobre los envases, se retira por su costado.
      // Al salir de la sección (el escenario sube con el scroll) ya no se fuerzan: acompañan a los
      // envases y se despiden por su costado, se encogen y apagan la luz, sin cortes.
      const out = smooth((state.out || 0) / .55);
      if (!state.out) {
        const lift = Math.max(0, safe + 10 + mineAt.w * mineTall - mineAt.y);
        mineAt.y += lift;
        mineAt.x -= mineAt.facing * lift * 14;
        const drop = Math.max(0, safe + 14 + vineUp * pxPerUnit(vineAt.w) - vineAt.y);
        vineAt.x += vineAt.facing * drop * 14;
        vineAt.y = Math.max(vineAt.y, safe + 14 + vineUp * pxPerUnit(vineAt.w));
      } else {
        const way = mineAt.facing > 0 ? mineAt.x + mineAt.w * .6 : width - mineAt.x + mineAt.w * .6;
        mineAt.x -= mineAt.facing * out * way;
        mineAt.w *= 1 - .18 * out;
        mineAt.glow = 1 - out;
        vineAt.x += vineAt.facing * out * vineAt.w * 1.1;
      }
      arrange(frame, mineAt, vineAt, pieces, smooth((mineAt.shown - .55) / .45) * (mineAt.glow ?? 1));
      // Siluetas para las menas y para las comprobaciones de encuadre.
      const props = [];
      if (mine.visible) props.push({ name: 'mina', ...box(mineAt.x, mineAt.y - mineAt.w * mineTall / 2, mineAt.w, mineAt.w * mineTall) });
      if (vine.visible) props.push({ name: 'parra', ...vineFrame(vineAt) });
      return props;
    }

    // Composición fija: sin recorrido o con movimiento reducido.
    function rest(state, frame) {
      const { width, height } = state;
      const pieces = state.pieces.map(piece => ({ ...piece, shown: 1 }));
      // Las piezas quedan arriba; la mina y la uva ocupan su propia franja al pie.
      const bottom = Math.max(...pieces.map(piece => piece.y + piece.h / 2));
      const floor = height * .985;
      const tall = Math.min(height * .26, floor - bottom + 6);
      const w = Math.min(tall / mineTall, width * .46);
      const vw = Math.min(width * .4, tall / (vineUp + vineDown) * vineWide);
      arrange(frame, { x: w / 2 + 6, y: floor, w, facing: 1, shown: 1 },
        { x: width + vw * .05, y: floor - vineDown * pxPerUnit(vw), w: vw, facing: 1, shown: 1, sway: 0 }, pieces, .8);
      // En la caja fija la penumbra dejaría un borde recto.
      dusk.visible = false;
    }

    return { update, rest, hide };
  };
}());
