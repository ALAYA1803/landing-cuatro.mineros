DEPENDENCIAS LOCALES
Three.js r160 / 0.160.0: three.min.js existente, sin modificaciones.
GLTFLoader y BufferGeometryUtils oficiales r160. Compilados a gltf-loader.min.js
con esbuild 0.25.0, compartiendo window.THREE mediante three-global.js.
Fuentes: https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/
Licencia MIT: THREE-LICENSE.txt. No se duplicó el runtime de Three.
Reproducir: npx esbuild@0.25.0 js/vendor/GLTFLoader.source.js --bundle --format=iife --global-name=MinerosGLTF --minify --outfile=js/vendor/gltf-loader.min.js

GSAP 3.14.2: gsap.min.js y ScrollTrigger.min.js.
https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/
Condiciones: https://gsap.com/standard-license/
Lenis 1.3.28: lenis.min.js, lenis.css y LENIS-LICENSE.txt (MIT).
https://cdn.jsdelivr.net/npm/lenis@1.3.28/dist/

No se necesita npm, CDN ni internet para ejecutar esta entrega.
Three global emite un aviso de deprecación; no es un fallo del visor.
GLTF/GLB: se admite exportación Blender sin compresión Draco/KTX2; exportar
preferentemente GLB con texturas incluidas. Servir por HTTP para cargar modelos.
No se solicitan modelos hasta configurar data-model-src en index.html.
