/* Google Analytics 4. Guía: docs/seo-y-analitica.md */
(function () {
  'use strict';

  // Pega aquí tu ID de medición (formato G-XXXXXXXXXX). Vacío = analítica apagada.
  const GA_MEASUREMENT_ID = '';
  // false: sin cookies hasta que exista un aviso de consentimiento que llame a
  // window.MinerosAnalytics.allow().
  const COOKIES_BY_DEFAULT = false;

  // En vista previa local nunca se envía nada.
  const local = /^(?:localhost|127\.0\.0\.1|\[::1\])?$/.test(location.hostname);
  if (!/^G-[A-Z0-9]{6,}$/.test(GA_MEASUREMENT_ID) || local) return;

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  gtag('consent', 'default', {
    analytics_storage: COOKIES_BY_DEFAULT ? 'granted' : 'denied',
    ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied'
  });
  gtag('js', new Date());
  gtag('config', GA_MEASUREMENT_ID);

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_MEASUREMENT_ID;
  document.head.append(script);

  // Eventos propios. Nunca se envían nombres, correos ni mensajes.
  const track = (name, data) => gtag('event', name, data || {});
  document.addEventListener('mineros:access-granted', () => track('edad_confirmada'));
  document.addEventListener('mineros:contact-sent', () => track('generate_lead', { method: 'formulario' }));
  document.addEventListener('mineros:language', () => track('cambio_idioma', { idioma: document.documentElement.lang }));
  document.addEventListener('click', event => {
    if (event.target.closest('.inspect-open')) track('inspeccion_3d');
    else if (event.target.closest('a[href^="mailto:"]')) track('clic_correo');
    else {
      const social = event.target.closest('a[href*="instagram.com"], a[href*="tiktok.com"], a[href*="facebook.com"]');
      if (social) track('clic_red_social', { red: ['tiktok', 'facebook', 'instagram'].find(name => social.hostname.includes(name)) });
    }
  });

  window.MinerosAnalytics = { allow() { gtag('consent', 'update', { analytics_storage: 'granted' }); } };
}());
