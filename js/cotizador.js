/* Cotizador en hoja: calcula el pedido y lo envía, ya redactado, al WhatsApp de Cuatro Mineros.
   El precio por botella, el número y los descuentos NO se cambian aquí: viven en index.html,
   en los atributos del formulario (data-price, data-whatsapp, data-tiers, data-max). */
(function () {
  'use strict';

  const sheet = document.getElementById('cotizar');
  const form = sheet?.querySelector('[data-quote]');
  if (!sheet || !form) return;

  // ---- Configuración leída del HTML -------------------------------------------------------
  const price = Number(form.dataset.price) || 0;
  const phone = String(form.dataset.whatsapp || '').replace(/\D/g, '');
  const maximum = Math.max(1, Number(form.dataset.max) || 60);
  // «3:5,6:10,12:15» → [{ from: 3, rate: 5 }, ...] ordenado de menor a mayor.
  const tiers = String(form.dataset.tiers || '').split(',')
    .map(pair => pair.split(':').map(Number))
    .filter(([from, rate]) => from > 0 && rate >= 0)
    .map(([from, rate]) => ({ from, rate }))
    .sort((a, b) => a.from - b.from);

  const $ = selector => form.querySelector(selector);
  const amount = $('[data-quote-amount]');
  const shelf = $('[data-quote-shelf]');
  const track = $('[data-quote-track]');
  const nudge = $('[data-quote-nudge]');
  const totalOut = $('[data-quote-total]');
  const send = $('.quote-send');
  const missingNote = $('[data-quote-missing]');
  const sendLabel = send.querySelector('span');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const { nombre, direccion, distrito, referencia } = form.elements;
  const english = () => document.documentElement.lang === 'en';
  const t = text => window.MinerosI18n?.t(text) ?? text;

  // Soles con dos decimales, como en una boleta peruana: «S/ 1,234.00».
  const money = value => 'S/ ' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Textos que dependen de la cantidad. El mensaje de WhatsApp va siempre en español.
  const copy = {
    es: {
      bottles: n => n === 1 ? '1 botella' : n + ' botellas',
      next: (missing, rate) => 'Agrega ' + (missing === 1 ? '1 botella más' : missing + ' botellas más') + ' y ahorras ' + rate + '% en todo el pedido.',
      top: rate => 'Tienes el mejor precio por volumen: ' + rate + '% de ahorro.',
      none: 'Sin descuento',
      each: value => money(value) + ' por botella',
      more: n => '+' + n,
      max: 'Para más de ' + maximum + ' botellas escríbenos directamente.'
    },
    en: {
      bottles: n => n === 1 ? '1 bottle' : n + ' bottles',
      next: (missing, rate) => 'Add ' + (missing === 1 ? '1 more bottle' : missing + ' more bottles') + ' and save ' + rate + '% on the whole order.',
      top: rate => 'You have the best volume price: ' + rate + '% off.',
      none: 'No discount',
      each: value => money(value) + ' per bottle',
      more: n => '+' + n,
      max: 'For more than ' + maximum + ' bottles, write to us directly.'
    }
  };

  // ---- Cálculo ----------------------------------------------------------------------------
  const clampQty = value => Math.min(maximum, Math.max(1, Math.round(Number(value) || 1)));
  function quote(qty) {
    const tier = [...tiers].reverse().find(item => qty >= item.from);
    const rate = tier ? tier.rate : 0;
    const subtotal = price * qty;
    // El descuento se redondea al céntimo para que el desglose sume exacto.
    const discount = Math.round(subtotal * rate) / 100;
    const total = subtotal - discount;
    const next = tiers.find(item => qty < item.from);
    return { qty, rate, subtotal, discount, total, each: total / qty, next };
  }

  // ---- Animaciones (solo responden a una acción del usuario) ------------------------------
  const animate = (element, frames, options) => {
    if (!reduced.matches && element.animate) element.animate(frames, { fill: 'both', ...options });
  };
  const EASE = 'cubic-bezier(.2,.7,.22,1)';

  // La cifra de botellas sube o baja al cambiar, en la dirección del cambio.
  let lastQty = null;
  function roll(direction) {
    animate(amount, [
      { transform: `translateY(${direction * 36}%)`, opacity: 0 },
      { transform: 'translateY(0)', opacity: 1 }
    ], { duration: 260, easing: EASE });
  }

  // El total cuenta hasta el nuevo valor; si se cruzó un tramo, además late una vez.
  let shown = 0;
  let frame = 0;
  let lastRate = null;
  function countTo(value) {
    cancelAnimationFrame(frame);
    const from = shown;
    if (reduced.matches || !from) {
      shown = value;
      totalOut.textContent = money(value);
      return;
    }
    const start = performance.now();
    const step = now => {
      const k = Math.min(1, (now - start) / 340);
      const eased = 1 - (1 - k) ** 3;
      shown = from + (value - from) * eased;
      totalOut.textContent = money(k < 1 ? Math.round(shown * 100) / 100 : value);
      if (k < 1) frame = requestAnimationFrame(step);
      else shown = value;
    };
    frame = requestAnimationFrame(step);
  }

  // La repisa muestra una botella por unidad (hasta 12) y el resto como «+n».
  // Solo las botellas nuevas caen a su sitio, escalonadas hasta un máximo corto.
  const SHELF = 12;
  function stock(qty) {
    const wanted = Math.min(qty, SHELF);
    const bottles = shelf.querySelectorAll('img');
    for (let i = bottles.length; i < wanted; i++) {
      const bottle = document.createElement('img');
      bottle.src = 'assets/editorial/botella-mini.webp';
      bottle.alt = '';
      bottle.width = 63;
      bottle.height = 260;
      bottle.decoding = 'async';
      bottle.style.animationDelay = Math.min(i - bottles.length, 4) * 55 + 'ms';
      shelf.append(bottle);
    }
    for (let i = bottles.length - 1; i >= wanted; i--) bottles[i].remove();
    let extra = shelf.querySelector('.quote-extra');
    if (qty > SHELF) {
      if (!extra) {
        extra = document.createElement('span');
        extra.className = 'quote-extra';
        shelf.append(extra);
      }
      extra.textContent = copy.es.more(qty - SHELF);
    } else extra?.remove();
  }

  function render() {
    const qty = clampQty(amount.value);
    const result = quote(qty);
    const words = copy[english() ? 'en' : 'es'];
    $('[data-quote-unit]').textContent = money(price);
    $('[data-quote-count]').textContent = qty + ' × ' + money(price);
    $('[data-quote-subtotal]').textContent = money(result.subtotal);
    $('[data-quote-rate]').textContent = result.rate ? result.rate + '%' : t(words.none);
    $('[data-quote-discount]').textContent = result.rate ? '− ' + money(result.discount) : money(0);
    $('[data-quote-each]').textContent = words.each(result.each);
    form.toggleAttribute('data-saving', result.rate > 0);
    countTo(result.total);

    if (lastRate !== null && result.rate !== lastRate) {
      animate(totalOut, [{ transform: 'scale(1.07)' }, { transform: 'scale(1)' }], { duration: 340, easing: EASE });
    }
    lastRate = result.rate;

    const top = tiers.at(-1);
    nudge.textContent = qty >= maximum ? words.max
      : result.next ? words.next(result.next.from - qty, result.next.rate)
      : words.top(top ? top.rate : 0);

    // Barra de tramos: el relleno avanza hasta el último tramo.
    const span = top ? top.from : 1;
    track.style.setProperty('--fill', Math.min(1, qty / span).toFixed(3));
    track.querySelectorAll('[data-tier]').forEach(item => {
      item.toggleAttribute('data-reached', qty >= Number(item.dataset.tier));
    });
    form.querySelectorAll('[data-quote-preset]').forEach(button => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.quotePreset) === qty));
    });
    form.querySelector('[data-quote-step="-1"]').disabled = qty <= 1;
    form.querySelector('[data-quote-step="1"]').disabled = qty >= maximum;
    stock(qty);

    if (lastQty !== null && qty !== lastQty) roll(Math.sign(qty - lastQty));
    lastQty = qty;
    return result;
  }

  // Los tramos se reescriben desde data-tiers por si cambian los descuentos.
  track.innerHTML = '';
  tiers.forEach(({ from, rate }) => {
    const item = document.createElement('li');
    item.dataset.tier = from;
    item.style.setProperty('--at', (from / tiers.at(-1).from).toFixed(3));
    item.innerHTML = '<span>' + from + '+</span><b>−' + rate + '%</b>';
    track.append(item);
  });

  // ---- Apertura y cierre de la hoja -------------------------------------------------------
  let opener = null;
  let closing = 0;
  function openSheet(trigger) {
    if (sheet.open) return;
    // Si el menú está abierto, se cierra primero para que no queden dos capas modales.
    document.querySelectorAll('dialog[open]').forEach(dialog => { if (dialog !== sheet) dialog.close(); });
    opener = trigger;
    sheet.removeAttribute('data-leaving');
    sheet.showModal();
    document.documentElement.classList.add('quote-open');
    amount.focus({ preventScroll: true });
    amount.select();
  }
  function finish() {
    clearTimeout(closing);
    sheet.close();
    sheet.removeAttribute('data-leaving');
    document.documentElement.classList.remove('quote-open');
    opener?.focus?.({ preventScroll: true });
  }
  function closeSheet() {
    if (!sheet.open || sheet.hasAttribute('data-leaving')) return;
    if (reduced.matches) return finish();
    sheet.setAttribute('data-leaving', '');
    // La salida dura lo que su animación; el temporizador evita quedarse abierto si no llega el evento.
    sheet.addEventListener('animationend', event => { if (event.target === sheet) finish(); }, { once: true });
    closing = setTimeout(finish, 300);
  }

  // Todos los botones «Cotizar» (menú, producto) abren la hoja en lugar de desplazar la página.
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href="#cotizar"]');
    if (!link) return;
    event.preventDefault();
    openSheet(link);
  });
  sheet.addEventListener('cancel', event => { event.preventDefault(); closeSheet(); });
  sheet.addEventListener('click', event => {
    if (event.target === sheet || event.target.closest('[data-quote-close]')) closeSheet();
  });

  // ---- Interacción con la cantidad --------------------------------------------------------
  function setQty(value) {
    amount.value = clampQty(value);
    render();
  }
  form.addEventListener('click', event => {
    const step = event.target.closest('[data-quote-step]');
    if (step) setQty(clampQty(amount.value) + Number(step.dataset.quoteStep));
    const preset = event.target.closest('[data-quote-preset]');
    if (preset) setQty(preset.dataset.quotePreset);
  });
  amount.addEventListener('input', () => { if (amount.value !== '') render(); });
  amount.addEventListener('change', () => setQty(amount.value));
  amount.addEventListener('blur', () => setQty(amount.value));

  // ---- Validación y envío a WhatsApp ------------------------------------------------------
  const rules = [
    [nombre, () => nombre.value.trim() ? '' : 'Escribe tu nombre.'],
    [direccion, () => direccion.value.trim().length >= 6 ? '' : 'Escribe la dirección de entrega.'],
    [distrito, () => distrito.value.trim() ? '' : 'Indica el distrito y la ciudad.']
  ];
  const errors = new Map();
  function paintErrors() {
    rules.forEach(([field]) => {
      const message = errors.get(field) || '';
      field.setAttribute('aria-invalid', String(Boolean(message)));
      document.getElementById(field.getAttribute('aria-describedby')).textContent = message ? t(message) : '';
    });
  }
  function check([field, rule]) {
    const message = rule();
    if (message) errors.set(field, message);
    else errors.delete(field);
    return !message;
  }
  // Mientras falte un dato obligatorio, el resumen lo dice junto al botón de envío.
  function updateMissing() {
    missingNote.hidden = rules.every(([field]) => field.value.trim());
  }
  form.addEventListener('input', event => {
    updateMissing();
    const entry = rules.find(([field]) => field === event.target);
    if (entry && errors.has(entry[0])) { check(entry); paintErrors(); }
  });

  function message(result) {
    const lines = [
      'Hola, Cuatro Mineros. Quiero cotizar este pedido:',
      '',
      '*Pedido*',
      '• Pisco Premium Quebranta 750 ml (con estuche)',
      '• Cantidad: ' + copy.es.bottles(result.qty),
      '• Precio por botella: ' + money(price),
      '• Subtotal: ' + money(result.subtotal)
    ];
    if (result.rate) lines.push('• Descuento por volumen (' + result.rate + '%): − ' + money(result.discount));
    lines.push('• *Total estimado: ' + money(result.total) + '*', '', '*Entrega*',
      '• Nombre: ' + nombre.value.trim(),
      '• Dirección: ' + direccion.value.trim(),
      '• Distrito y ciudad: ' + distrito.value.trim());
    if (referencia.value.trim()) lines.push('• Referencia: ' + referencia.value.trim());
    lines.push('', '¿Me confirman el costo de envío y la fecha de entrega? Gracias.');
    return lines.join('\n');
  }

  // Tras abrir WhatsApp, el botón confirma el envío un momento y vuelve a su texto.
  let confirmed = 0;
  function confirmSent() {
    const original = t('Enviar cotización por WhatsApp');
    sendLabel.textContent = t('Pedido listo en WhatsApp');
    send.dataset.state = 'sent';
    clearTimeout(confirmed);
    confirmed = setTimeout(() => {
      sendLabel.textContent = original;
      delete send.dataset.state;
    }, 2600);
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const result = render();
    const valid = rules.map(check).every(Boolean);
    paintErrors();
    if (!valid) {
      rules.find(([field]) => errors.has(field))[0].focus();
      return;
    }
    const url = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message(result));
    document.dispatchEvent(new CustomEvent('mineros:quote-sent', { detail: { botellas: result.qty, total: result.total } }));
    // Pestaña nueva para no perder la página; si el navegador la bloquea, se abre aquí mismo.
    const opened = window.open(url, '_blank');
    if (opened) opened.opener = null;
    else window.location.href = url;
    confirmSent();
  });

  document.addEventListener('mineros:language', () => { render(); paintErrors(); });
  render();
  updateMissing();
}());
