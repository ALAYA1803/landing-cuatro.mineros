/* DATOS DEL REGISTRO. Duplica un objeto con id único para añadir registros.
   Cada página puede seleccionar otro id mediante data-record-id en <body>.
   Conserva los créditos y el carácter real/ficticio de cada descripción.
   Las imágenes, textos de detalle y fuentes se editan en los módulos HTML. */
(function () {
  'use strict';
  window.ObjectArchive = window.ObjectArchive || {};
  window.ObjectArchive.records = [{
    id: 'OBJ-001',
    title: 'Cuerpo cilíndrico',
    description: 'Una forma elemental para observar cómo cambian sus líneas, sus marcas y su superficie al recorrer distintos puntos de vista.',
    type: 'Geometría de estudio',
    material: 'Superficie gris simulada',
    dimensions: 'Sin escala física',
    origin: 'Ejemplo digital original',
    version: '1.0 · Prototipo'
  }];
}());
