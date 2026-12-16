/**
 * Configuración PÚBLICA de la página. Aquí no va ningún secreto:
 * el ID del libro y la clave HMAC viven solo en Apps Script.
 */
window.BDG_CONFIG = Object.freeze({
  // URL de la implementación web de Apps Script (termina en /exec).
  API_URL: 'https://script.google.com/macros/s/AKfycbzER2VDEtxYt8xBzDrOwd7cToOraFFX3_nBiCKZHjJ0ceVE0AnEGyEuoaDMoUJbN65_/exec',

  // Mensaje que acompaña la imagen al compartir (siempre automático; el libro no lo cambia).
  // Variables: {numero} {nombre} {empresa} {abonos} {saldo} {estado} {vence} {enlace}
  // Una línea cuya variable quede vacía se omite.
  // *texto* = negrita en WhatsApp.
  SHARE_TEXT: [
    '🎟️ *Boleta N.º {numero}* · {empresa}',
    '👤 {nombre}',
    '{estado}',
    '',
    'Puedes comprobar que es original en este enlace:',
    '{enlace}',
    '',
    '¡Gracias por participar y mucha suerte! 🍀'
  ].join('\n'),

  // Lo mismo con VARIAS boletas en un solo enlace (?b= de VendedoresGit): una sola imagen con todas.
  // Variables: {cantidad} {numeros} {nombre} (si todas son del mismo participante) {empresa} {abonos} {saldo} {estado} {enlace}
  SHARE_TEXT_MULTI: [
    '🎟️ *{cantidad} boletas* · {empresa}',
    '🔢 N.º {numeros}',
    '👤 {nombre}',
    '{estado}',
    '',
    'Puedes comprobar que son originales en este enlace:',
    '{enlace}',
    '',
    '¡Gracias por participar y mucha suerte! 🍀'
  ].join('\n'),

  // Al compartir se envía UNA imagen JPEG: el talón con los datos del cliente + el afiche de Notificaciones!B2 a su
  // tamaño (p. ej. 1440×1997). Sin afiche (o si no se pudo descargar) se dibuja la boleta: 1080 px de ancho.
  IMAGE: { width: 1080, quality: 0.9, qr: true },

  // Tiempo máximo de espera de la API (Apps Script puede tardar en "despertar").
  API_TIMEOUT_MS: 20000
});
