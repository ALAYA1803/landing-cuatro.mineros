/* Google Analytics 4 con consentimiento previo. Guía: docs/seo-y-analitica.md
   Mientras GA_MEASUREMENT_ID esté vacío no hay banner, ni scripts de Google, ni cookies.
   Con un ID válido: el aviso aparece tras la pantalla de edad, y gtag.js solo se descarga
   si la persona pulsa «Aceptar». «Rechazar» no carga nada. */
(function () {
  'use strict';

  // Pega aquí tu ID de medición (formato G-XXXXXXXXXX). Vacío = analítica apagada y sin aviso.
  const GA_MEASUREMENT_ID = '';
  const STORAGE_KEY = 'mineros-cookies';

  // En vista previa local nunca se envía nada.
  const local = /^(?:localhost|127\.0\.0\.1|\[::1\])?$/.test(location.hostname);
  if (!/^G-[A-Z0-9]{6,}$/.test(GA_MEASUREMENT_ID) || local) return;

  const t = text => window.MinerosI18n?.t(text) ?? text;
  const stored = () => { try { return localStorage.getItem(STORAGE_KEY); } catch { return null; } };
  const store = value => { try { localStorage.setItem(STORAGE_KEY, value); } catch { /* Sin almacenamiento, la decisión dura esta visita. */ } };
  const settings = document.querySelector('[data-cookie-settings]');
  let gtag;
  let banner;

  function load() {
    if (gtag) return;
    window.dataLayer = window.dataLayer || [];
    gtag = function () { window.dataLayer.push(arguments); };
    window['ga-disable-' + GA_MEASUREMENT_ID] = false;
    gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    gtag('js', new Date());
    gtag('config', GA_MEASUREMENT_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });

    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_MEASUREMENT_ID;
    document.head.append(script);

    // Eventos propios. Nunca se envían nombres, correos ni mensajes.
    const track = (name, data) => { if (window['ga-disable-' + GA_MEASUREMENT_ID] !== true) gtag('event', name, data || {}); };
    document.addEventListener('mineros:access-granted', () => track('edad_confirmada'));
    document.addEventListener('mineros:contact-sent', () => track('generate_lead', { method: 'formulario' }));
    document.addEventListener('mineros:quote-sent', event => track('generate_lead', { method: 'whatsapp', currency: 'PEN', value: event.detail?.total, botellas: event.detail?.botellas }));
    document.addEventListener('mineros:language', () => track('cambio_idioma', { idioma: document.documentElement.lang }));
    document.addEventListener('click', event => {
      if (event.target.closest('.inspect-open')) track('inspeccion_3d');
      else if (event.target.closest('a[href^="mailto:"]')) track('clic_correo');
      else {
        const social = event.target.closest('a[href*="instagram.com"], a[href*="tiktok.com"], a[href*="facebook.com"]');
        if (social) track('clic_red_social', { red: ['tiktok', 'facebook', 'instagram'].find(name => social.hostname.includes(name)) });
      }
    });
  }

  // Al retirar el permiso se detiene la medición y se borran las cookies _ga de Google.
  function revoke() {
    window['ga-disable-' + GA_MEASUREMENT_ID] = true;
    gtag?.('consent', 'update', { analytics_storage: 'denied' });
    const parts = location.hostname.split('.');
    const domains = [undefined, location.hostname];
    for (let i = 0; i < parts.length - 1; i += 1) domains.push('.' + parts.slice(i).join('.'));
    document.cookie.split(';').map(item => item.split('=')[0].trim()).filter(name => /^_ga(?:_|$)/.test(name)).forEach(name => {
      domains.forEach(domain => { document.cookie = name + '=; Max-Age=0; path=/' + (domain ? '; domain=' + domain : ''); });
    });
  }

  function decide(value) {
    store(value);
    if (value === 'granted') load();
    else revoke();
    hide(true);
  }

  function hide(restoreFocus) {
    banner?.remove();
    banner = undefined;
    if (restoreFocus && settings && document.activeElement === document.body) settings.focus();
  }

  function paint() {
    if (!banner) return;
    banner.setAttribute('aria-label', t('Aviso de cookies'));
    banner.querySelector('[data-cookie-text]').firstChild.nodeValue = t('Podemos medir las visitas con Google Analytics, que instala cookies. Solo se activa si lo aceptas; si rechazas, el sitio funciona igual.') + ' ';
    banner.querySelector('a').textContent = t('Política de cookies');
    banner.querySelector('[data-cookie-choice="denied"]').textContent = t('Rechazar');
    banner.querySelector('[data-cookie-choice="granted"]').textContent = t('Aceptar');
  }

  function show() {
    if (banner) return;
    banner = document.createElement('div');
    banner.className = 'cookie-banner';
    banner.setAttribute('role', 'region');
    const text = document.createElement('p');
    text.dataset.cookieText = '';
    text.append(document.createTextNode(''));
    const link = document.createElement('a');
    link.href = 'legal/politica-de-cookies.html';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    text.append(link);
    const actions = document.createElement('div');
    actions.className = 'cookie-actions';
    ['denied', 'granted'].forEach(choice => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.cookieChoice = choice;
      button.addEventListener('click', () => decide(choice));
      actions.append(button);
    });
    banner.append(text, actions);
    document.body.append(banner);
    paint();
  }

  document.addEventListener('mineros:language', paint);
  if (settings) {
    settings.hidden = false;
    settings.addEventListener('click', () => { show(); banner?.querySelector('button')?.focus(); });
  }

  // «Aceptar» desde el aviso, o desde otro código propio, usa la misma vía.
  window.MinerosAnalytics = { allow: () => decide('granted'), deny: () => decide('denied') };

  if (stored() === 'granted') load();
  else if (stored() !== 'denied') {
    // El aviso espera a que la persona haya confirmado su edad.
    if (document.documentElement.dataset.access === 'granted') show();
    else document.addEventListener('mineros:access-granted', show, { once: true });
  }
}());
