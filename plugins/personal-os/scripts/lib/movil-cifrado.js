'use strict';
/*
 * Personal OS — cifrado de punta a punta entre el PC y el celular (plan 5.0, «el cerebro en el celular»).
 *
 * Compatible con WebCrypto del navegador, sin librerías:
 *   · Llaves ECDH P-256. La pública viaja como punto sin comprimir (65 bytes) en base64.
 *   · Secreto compartido = ECDH (32 bytes, lo mismo que deriveBits(ECDH, 256) en el navegador).
 *   · Clave del dispositivo = HKDF-SHA256(secreto, sal "personal-os-movil-v1", info = id del dispositivo), 32 bytes.
 *   · Cada mensaje: AES-256-GCM, nonce aleatorio de 12 bytes, datos asociados "personal-os-movil|<id>|<direccion>".
 *     El cifrado va como base64(texto cifrado || etiqueta de 16 bytes), igual que lo entrega WebCrypto.
 * La privada del PC se guarda en el almacén de credenciales (cuenta cerebro-movil-llave-pc) y nunca se imprime.
 */
const crypto = require('crypto');

const CURVA = 'prime256v1';
const SAL = Buffer.from('personal-os-movil-v1', 'utf8');
const CUENTA_PC = 'cerebro-movil-llave-pc';

const b64 = (buf) => Buffer.from(buf).toString('base64');
const deB64 = (s) => Buffer.from(String(s || ''), 'base64');

/** Par nuevo del PC: { privada, publica } en base64 (privada = 32 bytes, publica = 65 bytes). */
function parNuevo() {
  const e = crypto.createECDH(CURVA);
  e.generateKeys();
  return { privada: b64(e.getPrivateKey()), publica: b64(e.getPublicKey(null, 'uncompressed')) };
}

function publicaDe(privada) {
  const e = crypto.createECDH(CURVA);
  e.setPrivateKey(deB64(privada));
  return b64(e.getPublicKey(null, 'uncompressed'));
}

function validarPublica(publica) {
  const p = deB64(publica);
  if (p.length !== 65 || p[0] !== 4) throw new Error('la llave pública del dispositivo no es un punto P-256 sin comprimir');
  return p;
}

/** Clave AES de un dispositivo: HKDF sobre el secreto ECDH, atada a su id. */
function claveDispositivo(privadaPc, publicaCel, dispositivoId) {
  const e = crypto.createECDH(CURVA);
  e.setPrivateKey(deB64(privadaPc));
  const secreto = e.computeSecret(validarPublica(publicaCel));
  return Buffer.from(crypto.hkdfSync('sha256', secreto, SAL, Buffer.from(String(dispositivoId), 'utf8'), 32));
}

const aad = (dispositivoId, direccion) => Buffer.from(`personal-os-movil|${dispositivoId}|${direccion}`, 'utf8');

/** Cifra un objeto JSON. Devuelve { nonce, cifrado } en base64. */
function cifrar(clave, objeto, dispositivoId, direccion) {
  const nonce = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', clave, nonce);
  c.setAAD(aad(dispositivoId, direccion));
  const cuerpo = Buffer.concat([c.update(Buffer.from(JSON.stringify(objeto), 'utf8')), c.final(), c.getAuthTag()]);
  return { nonce: b64(nonce), cifrado: b64(cuerpo) };
}

/** Descifra y valida; cualquier alteración (o clave equivocada) lanza error. */
function descifrar(clave, nonce, cifrado, dispositivoId, direccion) {
  const n = deB64(nonce), todo = deB64(cifrado);
  if (n.length !== 12 || todo.length < 17) throw new Error('mensaje cifrado con forma inválida');
  const d = crypto.createDecipheriv('aes-256-gcm', clave, n);
  d.setAAD(aad(dispositivoId, direccion));
  d.setAuthTag(todo.subarray(todo.length - 16));
  const claro = Buffer.concat([d.update(todo.subarray(0, todo.length - 16)), d.final()]);
  return JSON.parse(claro.toString('utf8'));
}

const sha256hex = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
const codigoNuevo = () => crypto.randomBytes(18).toString('base64url');

module.exports = { CUENTA_PC, parNuevo, publicaDe, validarPublica, claveDispositivo, cifrar, descifrar, sha256hex, codigoNuevo };
