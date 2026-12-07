/* Menas minerales en órbita alrededor de la botella y el estuche.
   product-3d.js entrega en cada fotograma la posición de ambas piezas; todo se calcula
   desde la posición del scroll, así que el recorrido es reversible y no hay bucle propio. */
(function () {
  'use strict';

  const layer = document.querySelector('.ores');
  if (!layer) return;
  const ores = Array.from(layer.querySelectorAll('.ore'));
  const compact = matchMedia('(max-width: 760px)');

  const clamp = value => Math.min(1, Math.max(0, value));
  const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;
  // Tamaño relativo, y encuadre final: lado (-1 izquierda, 1 derecha), separación y altura.
  const size = [1, 1.06, .78, .9, .62];
  const rest = [[-1, .75, .72], [1, .75, .75], [1, 1.9, .46], [-1, 1.1, .27], [-1, 2.05, .56]];
  // En teléfono se asientan junto a los bordes: [lado, altura respecto del conjunto].
  const restCompact = [[-1, .2], [1, .34], [1, .68]];

  function reset() {
    layer.removeAttribute('data-orbit');
    ores.forEach(ore => ore.removeAttribute('style'));
  }

  // state: { width, height, position, entry, last, pieces: [{ x, y, w, h }] } en píxeles del lienzo.
  function update(state) {
    const { width, height, position, entry, last, pieces } = state;
    const narrow = compact.matches;
    const count = narrow ? 3 : 5;
    const base = narrow ? Math.min(62, width * .15) : Math.min(120, Math.max(64, width * .072));
    layer.setAttribute('data-orbit', '');
    layer.style.setProperty('--ore', base + 'px');

    const left = Math.min(...pieces.map(p => p.x - p.w / 2));
    const right = Math.max(...pieces.map(p => p.x + p.w / 2));
    const top = Math.min(...pieces.map(p => p.y - p.h / 2));
    const bottom = Math.max(...pieces.map(p => p.y + p.h / 2));
    const cx = (left + right) / 2;
    const tall = Math.min(bottom - top, height * (narrow ? .5 : .8));
    const cy = (Math.max(top, 0) + Math.min(bottom, height)) / 2;
    const rx = Math.min((right - left) / 2 + base * 1.15, width * .46);
    // En teléfono el arco delantero pasa por debajo de las piezas, donde hay aire.
    const ry = narrow ? tall * .36 + base * .9 : tall * .36 + base * .35;
    const tilt = -.2;
    const settle = smooth(position - (last - 1));

    ores.slice(0, count).forEach((ore, index) => {
      const w = base * size[index];
      const h = w * ore.height / ore.width || w;
      const natural = ore.naturalWidth ? w * ore.naturalHeight / ore.naturalWidth : h;
      // Una vuelta y cuarto a lo largo del recorrido.
      const angle = index / count * Math.PI * 2 + .35 + position / last * Math.PI * 2.5;
      const depth = Math.sin(angle);
      const spread = 1 + (1 - entry) * .8;
      const ox = Math.cos(angle) * rx * spread;
      const oy = depth * ry * spread;
      let x = cx + ox * Math.cos(tilt) - oy * Math.sin(tilt);
      let y = cy + tall * .14 + ox * Math.sin(tilt) + oy * Math.cos(tilt);
      let scale = 1 + depth * .2;

      // Final: las piezas se asientan enmarcando el conjunto.
      const radius = Math.max(w, natural) * .44;
      const [side, gap, level] = narrow ? [restCompact[index][0], 0, restCompact[index][1]] : rest[index];
      const restX = narrow ? (side < 0 ? w * .6 : width - w * .6)
        : (side < 0 ? left : right) + side * Math.max(w * gap, radius + 24);
      const restY = top + (bottom - top) * level;
      x = mix(x, restX, settle);
      y = mix(y, restY, settle);
      scale = mix(scale, 1, settle);
      x = Math.min(width - w * .55, Math.max(w * .55, x));
      y = Math.min(height - natural * .45, Math.max(natural * .45, (state.safe || 0) + natural * .62, y));

      const front = settle < .5 ? depth > 0 : level > .65;
      let opacity = entry * (front ? 1 : .84);
      if (front) {
        // Delante nunca tapa: se desvanece antes de tocar la etiqueta o el estuche.
        const clear = Math.min(...pieces.concat(state.props || []).map(p => Math.hypot(
          Math.max(0, Math.abs(x - p.x) - p.w / 2), Math.max(0, Math.abs(y - p.y) - p.h / 2)) - radius * scale));
        opacity *= smooth(clear / (narrow ? 12 : 20));
      }
      const roll = mix(Math.sin(angle + index * 1.7) * 22, (index % 2 ? 5 : -5), settle);
      ore.style.zIndex = front ? '3' : '1';
      ore.style.opacity = opacity.toFixed(3);
      ore.style.transform = `translate3d(${(x - w / 2).toFixed(1)}px, ${(y - natural / 2).toFixed(1)}px, 0) rotate(${roll.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
    });
  }

  window.MinerosOres = { update, reset };
}());
