# Contactos de la web en Google Sheets

El formulario de la landing envía cada mensaje a un Google Apps Script vinculado a tu hoja.
El script añade una fila por contacto.

## 1. Crear la hoja

1. En Google Drive crea una hoja de cálculo, por ejemplo **Contactos Cuatro Mineros**.
2. Ábrela y entra en **Extensiones → Apps Script**.
3. Borra el contenido de `Code.gs`, pega el código de abajo y guarda.

## 2. Código para pegar

```javascript
const HOJA = 'Contactos';
// Opcional: tu correo para recibir un aviso por cada mensaje. Déjalo vacío para no avisar.
const AVISAR_A = '';

function preparar() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = libro.getSheetByName(HOJA) || libro.insertSheet(HOJA);
  if (hoja.getLastRow() === 0) {
    hoja.appendRow(['Fecha', 'Nombre', 'Correo', 'Mensaje', 'Idioma', 'Consentimiento', 'Estado']);
    hoja.setFrozenRows(1);
    hoja.getRange('A1:G1').setFontWeight('bold');
  }
  return hoja;
}

function doPost(e) {
  const p = (e && e.parameter) || {};
  // Campo trampa: si viene lleno es un bot. Se responde sin guardar nada.
  if (p.cm_extra) return responder(true);

  const nombre = limpiar(p.nombre, 80);
  const correo = limpiar(p.correo, 120);
  const mensaje = limpiar(p.mensaje, 2000);
  if (!nombre || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo) ||
      mensaje.length < 10 || p.consentimiento !== 'si') {
    return responder(false);
  }

  const candado = LockService.getScriptLock();
  candado.waitLock(10000);
  try {
    // Evita que el mismo correo envíe varias veces en un minuto.
    const memoria = CacheService.getScriptCache();
    const clave = 'envio:' + correo.toLowerCase();
    if (memoria.get(clave)) return responder(false);
    preparar().appendRow([
      new Date(), texto(nombre), texto(correo), texto(mensaje),
      p.idioma === 'en' ? 'en' : 'es', 'Sí', 'Nuevo'
    ]);
    memoria.put(clave, '1', 60);
  } finally {
    candado.releaseLock();
  }

  if (AVISAR_A) {
    MailApp.sendEmail({
      to: AVISAR_A,
      replyTo: correo,
      subject: 'Nuevo contacto en la web: ' + nombre,
      body: nombre + ' <' + correo + '>\n\n' + mensaje
    });
  }
  return responder(true);
}

function limpiar(valor, maximo) {
  return String(valor || '').trim().slice(0, maximo);
}

// Impide que un texto que empiece por = + - @ se ejecute como fórmula.
function texto(valor) {
  return /^[=+\-@\t\r]/.test(valor) ? "'" + valor : valor;
}

function responder(ok) {
  return ContentService.createTextOutput(JSON.stringify({ ok: ok }))
    .setMimeType(ContentService.MimeType.JSON);
}
```

## 3. Autorizar y publicar

1. Elige la función **preparar** y pulsa **Ejecutar**. Acepta los permisos con tu cuenta.
   Se crea la pestaña `Contactos` con sus encabezados.
2. Pulsa **Implementar → Nueva implementación → Aplicación web**.
3. **Ejecutar como:** tú. **Quién tiene acceso:** cualquier usuario.
4. Copia la URL que termina en `/exec`.

## 4. Conectar la web

En `js/contact.js`:

```javascript
const GOOGLE_SHEETS_WEBHOOK_URL = 'https://script.google.com/macros/s/TU_ID/exec';
```

Envía un mensaje de prueba desde `http://127.0.0.1:8766/` y comprueba que aparece la fila.

## Si cambias el script

Usa **Implementar → Gestionar implementaciones → Editar → Nueva versión**. Así se conserva la URL.

## Al publicar la web

- Si tu hosting define una política CSP, `connect-src` debe permitir
  `https://script.google.com` y `https://script.googleusercontent.com`.
- La URL `/exec` queda visible en el código de la web: cualquiera puede llamarla. El campo
  trampa y el límite por correo frenan lo básico, no un abuso dirigido.
- Estás recogiendo datos personales. Conviene que alguien revise el texto de consentimiento
  y tus obligaciones según la Ley 29733 (Perú).
- No publiques la carpeta `docs/` junto con la web.

## Responder a un contacto

Escribe al correo de la columna **Correo** y cambia **Estado** de `Nuevo` a `Respondido`.
