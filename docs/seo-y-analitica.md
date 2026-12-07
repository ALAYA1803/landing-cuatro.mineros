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
`js/analytics.js` no hace nada mientras `GA_MEASUREMENT_ID` esté vacío: sin banner, sin scripts de
Google y sin cookies. Con un ID válido, tras la pantalla de edad aparece un aviso con «Aceptar» y
«Rechazar». `gtag.js` solo se descarga si se acepta, y la decisión se guarda en
`localStorage['mineros-cookies']`. El enlace «Preferencias de cookies» del pie permite cambiarla.
Antes de activarlo, revisa `legal/politica-de-cookies.html` para que describa lo que midas.
