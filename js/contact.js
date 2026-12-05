/* Formulario de contacto: valida y envía a un Google Apps Script que escribe en tu hoja.
   Guía y código del script: docs/google-sheets-setup.md */
(function () {
  'use strict';

  // Pega aquí la URL de la aplicación web (termina en /exec).
  const GOOGLE_SHEETS_WEBHOOK_URL = '';

  const form = document.querySelector('[data-contact-form]');
  if (!form) return;
  const status = form.querySelector('[data-form-status]');
  const send = form.querySelector('[type="submit"]');
  const { nombre, correo, mensaje, consentimiento, cm_extra: trap } = form.elements;
  const t = text => window.MinerosI18n?.t(text) ?? text;

  // Se guarda el texto en español y se traduce al pintar: así cambia con ESP / ENG.
  const errors = new Map();
  let notice = ['', ''];
  let sending = false;

  const rules = [
    [nombre, () => nombre.value.trim() ? '' : 'Escribe tu nombre.'],
    [correo, () => !correo.value.trim() ? 'Escribe tu correo.'
      : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo.value.trim()) ? '' : 'Revisa el formato del correo, por ejemplo nombre@dominio.com.'],
    [mensaje, () => mensaje.value.trim().length >= 10 ? '' : 'Escribe un mensaje de al menos 10 caracteres.'],
    [consentimiento, () => consentimiento.checked ? '' : 'Marca la casilla para poder enviar.']
  ];

  function paint() {
    rules.forEach(([field]) => {
      const message = errors.get(field) || '';
      field.setAttribute('aria-invalid', String(Boolean(message)));
      document.getElementById(field.getAttribute('aria-describedby')).textContent = message ? t(message) : '';
    });
    status.textContent = notice[1] ? t(notice[1]) : '';
    status.dataset.state = notice[0];
    send.disabled = sending;
    send.textContent = t(sending ? 'Enviando…' : 'Enviar mensaje');
    window.MinerosScroll?.refresh();
  }

  function check([field, rule]) {
    const message = rule();
    if (message) errors.set(field, message);
    else errors.delete(field);
    return !message;
  }

  // Un error ya mostrado se corrige mientras se escribe.
  ['input', 'change'].forEach(type => form.addEventListener(type, event => {
    const entry = rules.find(([field]) => field === event.target);
    if (!entry || !errors.has(entry[0])) return;
    check(entry);
    if (!errors.size) notice = ['', ''];
    paint();
  }));
  document.addEventListener('mineros:language', paint);

  async function deliver() {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 15000);
    try {
      // Cuerpo de formulario simple: Apps Script lo acepta sin consulta previa CORS.
      const response = await fetch(GOOGLE_SHEETS_WEBHOOK_URL, {
        method: 'POST',
        credentials: 'omit',
        signal: abort.signal,
        body: new URLSearchParams({
          nombre: nombre.value.trim(),
          correo: correo.value.trim(),
          mensaje: mensaje.value.trim(),
          consentimiento: 'si',
          idioma: document.documentElement.lang,
          cm_extra: trap.value
        })
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true) throw new Error('El script rechazó el envío.');
    } finally {
      clearTimeout(timer);
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    const failed = rules.filter(entry => !check(entry));
    if (failed.length) {
      notice = ['error', 'Revisa los campos marcados.'];
      paint();
      failed[0][0].focus();
      return;
    }
    if (!GOOGLE_SHEETS_WEBHOOK_URL.startsWith('https://script.google.com/')) {
      notice = ['error', 'El formulario aún no está conectado. Escríbenos a cuatromineros.peru@gmail.com.'];
      paint();
      return;
    }
    sending = true;
    notice = ['', ''];
    paint();
    try {
      await deliver();
      form.reset();
      document.dispatchEvent(new Event('mineros:contact-sent'));
      notice = ['success', 'Mensaje enviado. Gracias por escribirnos.'];
    } catch (error) {
      notice = ['error', 'No pudimos confirmar el envío. Inténtalo de nuevo o escríbenos a cuatromineros.peru@gmail.com.'];
      console.warn('Cuatro Mineros: envío no confirmado.', error);
    }
    sending = false;
    paint();
  });
}());
