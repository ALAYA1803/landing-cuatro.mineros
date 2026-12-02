(function () {
  'use strict';
  const app = window.ObjectArchive || {};
  const records = app.records || [];
  const record = records.find(function (item) { return item.id === document.body.dataset.recordId; }) || records[0];
  if (record) {
    document.querySelectorAll('[data-record]').forEach(function (element) {
      const value = record[element.dataset.record];
      if (typeof value === 'string') element.textContent = value;
    });
  }
  // Módulos independientes: un fallo del visor no bloquea la galería o la ficha.
  if (app.initGallery) app.initGallery();
  if (app.initViewer) app.initViewer();
}());
