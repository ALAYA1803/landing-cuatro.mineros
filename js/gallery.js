/* Galería progresiva: sin JS o sin <dialog>, los enlaces abren el SVG original. */
(function () {
  'use strict';
  window.ObjectArchive = window.ObjectArchive || {};
  window.ObjectArchive.initGallery = function () {
    const dialog = document.querySelector('#gallery-dialog');
    if (!dialog || typeof dialog.showModal !== 'function') return;
    const image = dialog.querySelector('[data-dialog-image]');
    const caption = dialog.querySelector('#dialog-caption');
    const original = dialog.querySelector('[data-original-image]');
    let trigger = null;

    document.querySelectorAll('[data-gallery]').forEach(function (link) {
      link.addEventListener('click', function (event) {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        trigger = link;
        image.src = link.href;
        image.alt = link.querySelector('img').alt;
        caption.textContent = link.dataset.caption || image.alt;
        original.href = link.href;
        dialog.showModal();
        document.body.classList.add('dialog-open');
      });
    });
    dialog.querySelector('[data-close-dialog]').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (event) {
      const rect = dialog.getBoundingClientRect();
      if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
    });
    dialog.addEventListener('close', function () {
      document.body.classList.remove('dialog-open');
      if (trigger) trigger.focus({ preventScroll: true });
    });
  };
}());
