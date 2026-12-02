'use strict';
/*
 * Personal OS — CIFRADO DEL CEREBRO EN EL EQUIPO (plan 5.0, fase 2: motor en la nube).
 *
 * El contenido de cada nota se cifra aquí, antes de salir del equipo, con AES-256-GCM (node:crypto, autenticado):
 * nonce aleatorio de 12 bytes por versión y la ruta de la nota como dato asociado (AAD). Así, cambiar un solo byte
 * del texto cifrado, del nonce o de la etiqueta hace fallar el descifrado, y el cifrado de una nota no se puede
 * pegar en otra ruta sin que también falle. Los embeddings y los metadatos (ruta, título, tipo) van legibles: es el
 * riesgo aceptado por el usuario.
 *
 * Formato del texto cifrado (base64 de los bytes): 0x01 (versión) | nonce (12) | etiqueta (16) | cifrado.
 *
 * La llave (32 bytes aleatorios) se genera en el equipo y vive en el almacén de credenciales del sistema
 * (lib/credenciales.py, cuenta `cerebro-llave-cifrado`). El archivo de respaldo la trae en claro a propósito: es
 * para que el usuario la guarde fuera del equipo (gestor de contraseñas) y la importe en otro equipo.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const VERSION = 1;
const CUENTA_LLAVE = 'cerebro-llave-cifrado';
const PREFIJO_RESPALDO = 'cerebro-llave-v1:';
const CRED = path.join(__dirname, 'credenciales.py');

function validarLlave(llave) {
  if (!Buffer.isBuffer(llave) || llave.length !== 32) throw new Error('la llave de cifrado debe tener 32 bytes');
  return llave;
}

/** Cifra bytes (o texto) de una nota. `aad` = la ruta de la nota. Devuelve base64. */
function cifrar(llave, datos, aad) {
  validarLlave(llave);
  const nonce = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', llave, nonce);
  if (aad) c.setAAD(Buffer.from(String(aad), 'utf8'));
  const cuerpo = Buffer.concat([c.update(Buffer.isBuffer(datos) ? datos : Buffer.from(String(datos), 'utf8')), c.final()]);
  return Buffer.concat([Buffer.from([VERSION]), nonce, c.getAuthTag(), cuerpo]).toString('base64');
}

/** Descifra lo que produjo cifrar(). Lanza si la llave, la ruta (AAD) o un solo byte no cuadran. Devuelve Buffer. */
function descifrar(llave, b64, aad) {
  validarLlave(llave);
  const b = Buffer.from(String(b64 || ''), 'base64');
  if (b.length < 1 + 12 + 16 || b[0] !== VERSION) throw new Error('contenido cifrado con formato desconocido');
  const d = crypto.createDecipheriv('aes-256-gcm', llave, b.subarray(1, 13));
  if (aad) d.setAAD(Buffer.from(String(aad), 'utf8'));
  d.setAuthTag(b.subarray(13, 29));
  try {
    return Buffer.concat([d.update(b.subarray(29)), d.final()]);
  } catch (_) {
    throw new Error('no se pudo descifrar: la llave no es la correcta o el contenido fue alterado');
  }
}

/** Huella pública de la llave (no la revela): sirve para comprobar que dos equipos usan la misma. */
function huellaLlave(llave) {
  validarLlave(llave);
  return crypto.createHash('sha256').update('personal-os/cerebro-llave/').update(llave).digest('hex').slice(0, 16);
}

const llaveNuevaBytes = () => crypto.randomBytes(32);

// ------------------------------------------------------------------ archivo de respaldo
function textoRespaldo(llave, { equipo = os.hostname(), creada = new Date().toISOString() } = {}) {
  return [
    '# Llave de cifrado del cerebro del Personal OS.',
    '# GUÁRDALA FUERA DE ESTE EQUIPO (gestor de contraseñas) y borra este archivo después.',
    '# Sin ella no se puede leer lo que se subió a la nube; quien la tenga sí puede leerlo.',
    '# En otro equipo: node cerebro-nube.js --llave-importar <este archivo>',
    `# huella: ${huellaLlave(llave)} · creada: ${creada} · equipo: ${equipo}`,
    PREFIJO_RESPALDO + llave.toString('base64'),
    '',
  ].join('\n');
}

function leerRespaldo(texto) {
  const t = String(texto || '').replace(/^\uFEFF/, '');
  const linea = t.split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith(PREFIJO_RESPALDO));
  if (!linea) throw new Error('el archivo no trae una llave del cerebro (línea «cerebro-llave-v1:…»)');
  const llave = Buffer.from(linea.slice(PREFIJO_RESPALDO.length), 'base64');
  if (llave.length !== 32) throw new Error('la llave del archivo no tiene 32 bytes: el archivo está dañado');
  const h = (t.match(/huella:\s*([0-9a-f]{16})/) || [])[1];
  if (h && h !== huellaLlave(llave)) throw new Error('la huella del archivo no coincide con su llave: el archivo está dañado');
  return llave;
}

// ------------------------------------------------------------------ almacén de credenciales del sistema
function python() {
  return process.env.PERSONAL_OS_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
}

/** Lee un secreto del almacén. null si no existe; lanza si el almacén no responde. Nunca lo imprime. */
function leerSecreto(cuenta) {
  const r = spawnSync(python(), ['-I', CRED, 'leer', cuenta], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  if (r.error) throw new Error('no se encontró Python para el almacén de credenciales');
  if (r.status === 4) return null;
  if (r.status !== 0) throw new Error('el almacén de credenciales no respondió');
  return r.stdout;
}

function guardarSecreto(cuenta, secreto) {
  const r = spawnSync(python(), ['-I', CRED, 'guardar', cuenta], { input: secreto, encoding: 'utf8', windowsHide: true, timeout: 15000 });
  if (r.error || r.status !== 0) throw new Error('no se pudo guardar en el almacén de credenciales');
}

function borrarSecreto(cuenta) {
  spawnSync(python(), ['-I', CRED, 'borrar', cuenta], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
}

/** La llave del almacén (Buffer de 32) o null si no hay. */
function llaveDelAlmacen() {
  const s = leerSecreto(CUENTA_LLAVE);
  if (s === null || !s.trim()) return null;
  const llave = Buffer.from(s.trim(), 'base64');
  if (llave.length !== 32) throw new Error('la llave guardada en el almacén está dañada (no tiene 32 bytes)');
  return llave;
}

/**
 * Genera la llave, la guarda en el almacén, comprueba que se lee igual y escribe el archivo de respaldo.
 * No reemplaza una llave existente salvo `reemplazar` (perderla deja ilegible lo que ya se subió).
 */
function llaveNueva({ dirRespaldo, reemplazar = false } = {}) {
  if (!dirRespaldo) throw new Error('falta la carpeta del archivo de respaldo');
  const previa = llaveDelAlmacen();
  if (previa && !reemplazar) {
    throw new Error(`ya hay una llave en el almacén (huella ${huellaLlave(previa)}). No se reemplaza: lo subido con ella quedaría ilegible. ` +
      'Si de verdad quieres otra, usa --reemplazar (y vuelve a subir todo).');
  }
  const llave = llaveNuevaBytes();
  fs.mkdirSync(dirRespaldo, { recursive: true });
  const sello = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
  const archivo = path.join(dirRespaldo, `cerebro-llave-${sello}.txt`);
  // Primero el respaldo (si el almacén falla después, la llave no se perdió), luego el almacén.
  fs.writeFileSync(archivo, textoRespaldo(llave), { encoding: 'utf8', flag: 'wx' });
  guardarSecreto(CUENTA_LLAVE, llave.toString('base64'));
  const leida = llaveDelAlmacen();
  if (!leida || !leida.equals(llave)) throw new Error('la llave leída del almacén no coincide con la generada');
  return { huella: huellaLlave(llave), archivo };
}

/** Importa la llave de un archivo de respaldo al almacén de este equipo. */
function llaveImportar(archivo, { reemplazar = false } = {}) {
  const llave = leerRespaldo(fs.readFileSync(archivo, 'utf8'));
  const previa = llaveDelAlmacen();
  if (previa && previa.equals(llave)) return { huella: huellaLlave(llave), yaEstaba: true };
  if (previa && !reemplazar) throw new Error(`este equipo ya tiene otra llave (huella ${huellaLlave(previa)}); usa --reemplazar si de verdad quieres cambiarla`);
  guardarSecreto(CUENTA_LLAVE, llave.toString('base64'));
  const leida = llaveDelAlmacen();
  if (!leida || !leida.equals(llave)) throw new Error('la llave leída del almacén no coincide con la importada');
  return { huella: huellaLlave(llave), yaEstaba: false };
}

module.exports = { cifrar, descifrar, huellaLlave, llaveNuevaBytes, textoRespaldo, leerRespaldo, llaveDelAlmacen, llaveNueva,
  llaveImportar, leerSecreto, guardarSecreto, borrarSecreto, CUENTA_LLAVE };
