# SEO y analítica para cuatromineros.com

## Ya preparado en la web
- Título, descripción, palabras clave, URL canónica, Open Graph y datos estructurados (marca y sitio).
- Imagen para compartir: `assets/images/og-cuatro-mineros.jpg` (1200 × 630).
- `robots.txt` y `sitemap.xml` en la raíz.
- `js/analytics.js` para Google Analytics 4, apagado hasta poner el ID.

## Al publicar
1. Sirve la web con HTTPS y elige una sola dirección (`https://cuatromineros.com/`). Redirige con 301 `www` y `http` hacia ella.
2. Sube `robots.txt` y `sitemap.xml`. No publiques `docs/`, `checks/`, respaldos ni archivos `.blend`.
3. Si usas otro dominio, cambia las URL en `index.html`, `robots.txt` y `sitemap.xml`.
4. Si tu hosting define CSP, copia la de `checks/preview.cjs`.
5. Activa compresión (Brotli o gzip) y caché larga para `assets/`.

## Google Search Console
1. Añade la propiedad de tipo dominio y verifícala con el registro DNS.
2. Envía `https://cuatromineros.com/sitemap.xml`.
3. Usa «Inspección de URLs», solicita la indexación y revisa que Google vea el contenido.
4. Cada mes revisa consultas, clics, posición y errores de experiencia.

## Google Analytics 4
1. En analytics.google.com crea la propiedad y un flujo web para el dominio.
2. Copia el ID `G-XXXXXXXXXX` en `GA_MEASUREMENT_ID` (`js/analytics.js`).
3. Prueba en el dominio publicado (en local no envía nada) con «Tiempo real».
4. Marca `generate_lead` como evento clave.

Eventos: `edad_confirmada`, `generate_lead`, `cambio_idioma`, `inspeccion_3d`, `clic_correo`, `clic_red_social`.

### Cookies y consentimiento
Por defecto GA4 arranca con el consentimiento denegado: no crea cookies, pero sí envía señales
sin cookies a Google, y los informes serán muy limitados. Para informes completos hace falta un
aviso con opción de aceptar o rechazar que llame a `window.MinerosAnalytics.allow()`.
Antes de activarlo, publica una política de privacidad y haz revisar tus obligaciones (Ley 29733).

## Posicionamiento
- La verificación de edad oculta el contenido hasta aceptar. Está en el HTML, pero conviene
  comprobar en Search Console qué texto procesa Google.
- El inglés se cambia en el navegador y no tiene URL propia: Google indexará el español.
  Para posicionar en inglés haría falta una página `/en/` con `hreflang`.
- Contenido que suma: preguntas frecuentes (qué es la uva Quebranta, cómo se sirve, recetas con medidas),
  puntos de venta y premios reales cuando existan.
- Ficha de Perfil de Empresa en Google, si hay un local o zona de atención.
- Enlaza el dominio desde Instagram y TikTok y busca menciones de medios, bares y tiendas.
- No inventes reseñas ni premios, ni repitas palabras clave sin sentido.
- La publicidad de alcohol tiene reglas propias: mantén la advertencia y la restricción de edad.

## Medición de velocidad
Prueba el dominio en pagespeed.web.dev desde móvil. Objetivos: LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1.
