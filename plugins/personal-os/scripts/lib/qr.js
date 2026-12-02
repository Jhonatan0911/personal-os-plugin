'use strict';
/**
 * QR de un texto ASCII como matriz de módulos (filas de '0'/'1'), para que quien lo pinte arme su propio SVG.
 * Usa el codificador de Kazuhiko Arase (MIT, lib/qr-arase/, copiado sin cambios). Corrección M: aguanta una
 * pantalla con reflejos y sigue cabiendo en la versión 15 con un enlace de emparejamiento (~400 caracteres).
 */
const QRCode = require('./qr-arase/index.js');
const NIVEL = require('./qr-arase/QRErrorCorrectLevel.js');

function matriz(texto, nivel = 'M') {
  const s = String(texto || '');
  if (!s || /[^\x20-\x7e]/.test(s)) throw new Error('el QR solo admite texto ASCII imprimible');
  const q = new QRCode(-1, NIVEL[nivel] !== undefined ? NIVEL[nivel] : NIVEL.M);
  q.addData(s);
  q.make();
  const n = q.getModuleCount();
  const filas = [];
  for (let r = 0; r < n; r++) {
    let f = '';
    for (let c = 0; c < n; c++) f += q.isDark(r, c) ? '1' : '0';
    filas.push(f);
  }
  return { n, version: q.typeNumber, filas };
}

module.exports = { matriz };
