'use strict';
/*
 * Personal OS — utilidades comunes de los scripts del plugin.
 *
 * Dónde vive cada cosa:
 *   · El CÓDIGO viaja con el plugin (esta carpeta). Se actualiza al actualizar el plugin. También
 *     funciona copiado suelto a ~/.claude/personal-os/ (con su lib/), invocado desde settings.json.
 *   · La CONFIGURACIÓN y la bandera del usuario viven en ~/.claude/personal-os/
 *     (config.json, state.flag, exigencia.json). Se puede mover con la variable
 *     de entorno PERSONAL_OS_HOME (útil para pruebas o para varias identidades).
 *   · El ESTADO (notas, bitácora, alcances…) vive en la carpeta `stateDir` que el usuario
 *     eligió en /os-setup. Nunca dentro del plugin.
 *
 * Regla de oro: nada aquí lanza hacia afuera en una lectura. Si falta un archivo, se devuelve
 * el valor por defecto y el script que llama decide; un hook que revienta deja de usarse.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const OS_HOME = process.env.PERSONAL_OS_HOME
  ? path.resolve(process.env.PERSONAL_OS_HOME)
  : path.join(os.homedir(), '.claude', 'personal-os');

/*
 * Carpeta de los scripts (la que contiene lib/). Dos formas de instalación:
 *   · como plugin:  <plugin>/scripts/lib/comun.js  → SCRIPTS_DIR = <plugin>/scripts
 *   · suelta:       ~/.claude/personal-os/lib/comun.js (los scripts copiados junto al config.json,
 *                   invocados desde settings.json) → SCRIPTS_DIR = ~/.claude/personal-os
 * PLUGIN_ROOT es donde viven preamble.md, CORE.md, skills/ y plantillas/: la raíz del plugin
 * si los scripts están dentro de uno; si no, la misma carpeta de los scripts.
 */
const SCRIPTS_DIR = path.resolve(__dirname, '..');

function raizPlugin() {
  if (process.env.CLAUDE_PLUGIN_ROOT) return path.resolve(process.env.CLAUDE_PLUGIN_ROOT);
  const padre = path.resolve(SCRIPTS_DIR, '..');
  try { if (fs.existsSync(path.join(padre, '.claude-plugin'))) return padre; } catch (e) { /* sigue */ }
  return SCRIPTS_DIR;
}
const PLUGIN_ROOT = raizPlugin();

/** Lee un archivo de texto quitando el BOM (PowerShell y Notepad lo escriben). */
function leerTexto(ruta, porDefecto = null) {
  try {
    let t = fs.readFileSync(ruta, 'utf8');
    if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1);
    return t;
  } catch (e) { return porDefecto; }
}

function leerJson(ruta, porDefecto = null) {
  const t = leerTexto(ruta, null);
  if (t === null) return porDefecto;
  try { return JSON.parse(t); } catch (e) { return porDefecto; }
}

/** Argumento de línea de comandos: --nombre valor */
function arg(nombre, porDefecto = null) {
  const i = process.argv.indexOf(nombre);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')
    ? process.argv[i + 1] : porDefecto;
}

let _cfg;
/** ~/.claude/personal-os/config.json (o {} si no existe). */
function config() {
  if (_cfg === undefined) _cfg = leerJson(path.join(OS_HOME, 'config.json'), {}) || {};
  return _cfg;
}

/*
 * Tope de la salida de un hook (4.12.0). Claude Code corta en 10.000 caracteres cada salida de hook
 * (stdout plano o additionalContext; no se puede subir): lo que pase de ahí lo guarda en un archivo y al
 * modelo solo le llega la ruta con una vista previa de 2.000 caracteres, sin pedirle que lo lea. Así se
 * perdían en silencio la mitad del preámbulo, el núcleo de empresa, casi todo el vigía y los hitos.
 * Documentación: https://code.claude.com/docs/en/hooks (límite de salida de los hooks).
 */
const LIMITE_CLAUDE_CODE = 10000;
const TOPES_HOOK = { arranque: 9000, vigia: 9000, reglas: 9000, hitos: 4000, cerebro: 1500 };

/** Tope en caracteres para la salida `nombre` (config.json → hooks.topes.<nombre>), nunca por encima de 9.500. */
function topeHook(nombre) {
  const v = Number((((config().hooks || {}).topes) || {})[nombre]);
  const base = Number.isFinite(v) && v > 500 ? v : (TOPES_HOOK[nombre] || 9000);
  return Math.min(base, LIMITE_CLAUDE_CODE - 500);
}

/**
 * Deja una salida de hook dentro de su tope. El texto completo se guarda siempre en
 * <OS_HOME>/_hooks/<nombre>.md (para consultarlo); si cabe, se devuelve tal cual. Si no cabe, se corta en
 * el último salto de línea que quepa y se agrega un testigo (CO-070) con cuánto se omitió y dónde leerlo.
 */
function salidaHook(texto, nombre, tope = topeHook(nombre)) {
  const t = String(texto || '');
  if (!t.trim()) return '';
  const ruta = path.join(OS_HOME, '_hooks', `${nombre}.md`);
  let guardado = true;
  try { fs.mkdirSync(path.dirname(ruta), { recursive: true }); fs.writeFileSync(ruta, t, 'utf8'); } catch (e) { guardado = false; }
  if (t.length <= tope) return t;
  const rutaTxt = ruta.replace(/\\/g, '/');
  const pie = (omitidos) => `\n\n⚠️ RECORTADO por el Personal OS (tope de los hooks de Claude Code): faltan ${omitidos} de ${t.length} caracteres. ` +
    (guardado ? `El texto completo está en \`${rutaTxt}\`: léelo antes de responder sobre este tema.` : 'No se pudo guardar el texto completo.');
  const espacio = tope - pie(t.length).length;
  let corte = t.lastIndexOf('\n', espacio);
  if (corte < espacio * 0.5) corte = espacio;
  const cuerpo = t.slice(0, corte).replace(/\s+$/, '');
  return cuerpo + pie(t.length - cuerpo.length);
}

/** Bandera del toggle /os-on · /os-off. Instalación nueva (sin bandera) = activo. */
function flag() {
  const t = leerTexto(path.join(OS_HOME, 'state.flag'), null);
  return t === null ? 'active' : t.trim().toLowerCase();
}
function activo() { return flag() === 'active'; }

/*
 * Rol de este equipo (5.1.0, plan «Dos equipos»): config.json → equipo.rol = "principal" (por defecto) | "worker".
 * Un worker (el segundo PC, para builds y regresión) no corre los vigías de arranque (correo, compromisos, reglas,
 * hitos), el barrido automático de correo y Teams, el brief ni el reloj de RAM: así no hay dos barridos ni dos
 * bitácoras de vigías pisándose. Un valor que no es ninguno de los dos cuenta como principal y el arranque lo
 * denuncia (rolInvalido), en vez de callarlo (CO-076).
 */
const ROLES = ['principal', 'worker'];
function rolCrudo() { const e = config().equipo; return e && e.rol !== undefined && e.rol !== null ? String(e.rol).trim().toLowerCase() : ''; }
function rolEquipo() { return rolCrudo() === 'worker' ? 'worker' : 'principal'; }
function esWorker() { return rolEquipo() === 'worker'; }
function rolInvalido() { const r = rolCrudo(); return r && !ROLES.includes(r) ? r : null; }

/** Carpeta de estado: --estado <ruta> (pruebas) > config.json stateDir > null. */
function stateDir() {
  const forzado = arg('--estado', null);
  if (forzado) return path.resolve(forzado);
  const s = config().stateDir;
  return s ? path.resolve(s) : null;
}

/** Zona horaria configurada (IANA, p. ej. "America/Bogota"); null = la del sistema. */
function zona() {
  const z = config().zonaHoraria;
  if (!z) return null;
  try { new Intl.DateTimeFormat('es', { timeZone: z }); return z; } catch (e) { return null; }
}

const pad = (n) => String(n).padStart(2, '0');

/** Fecha y hora "ahora" en la zona configurada: { ymd, hm, dow } (dow 0 = domingo). */
function ahora(d = new Date()) {
  const tz = zona();
  if (tz) {
    const partes = {};
    for (const p of new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
    }).formatToParts(d)) partes[p.type] = p.value;
    const dows = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    return { ymd: `${partes.year}-${partes.month}-${partes.day}`,
             hm: `${partes.hour}:${partes.minute}`, dow: dows[partes.weekday] };
  }
  return { ymd: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
           hm: `${pad(d.getHours())}:${pad(d.getMinutes())}`, dow: d.getDay() };
}

/** Hoy en ISO (respeta --hoy AAAA-MM-DD para pruebas). */
function hoyISO() {
  const forzada = arg('--hoy', null);
  return forzada || ahora().ymd;
}

function diasEntre(desdeISO, hastaISO) {
  const a = Date.parse(desdeISO + 'T00:00:00Z');
  const b = Date.parse(hastaISO + 'T00:00:00Z');
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

let _festivos;
/** Festivos configurados (lista de AAAA-MM-DD en config.json → festivos). */
function festivos() {
  if (!_festivos) {
    const f = config().festivos;
    _festivos = new Set(Array.isArray(f) ? f.map(String) : []);
  }
  return _festivos;
}

function isoDe(d) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }

function esHabil(iso) {
  const d = new Date(Date.parse(iso + 'T00:00:00Z'));
  const dow = d.getUTCDay();
  return dow !== 0 && dow !== 6 && !festivos().has(iso);
}

/** Días HÁBILES de `desde` (excl.) a `hasta` (incl.); negativo si ya pasó. Excluye festivos. */
function diasHabiles(desdeISO, hastaISO) {
  const brutos = diasEntre(desdeISO, hastaISO);
  if (brutos === null) return null;
  if (brutos === 0) return 0;
  const paso = brutos > 0 ? 1 : -1;
  let n = 0;
  const cur = new Date(Date.parse(desdeISO + 'T00:00:00Z'));
  for (let i = 0; i !== brutos; i += paso) {
    cur.setUTCDate(cur.getUTCDate() + paso);
    if (esHabil(isoDe(cur))) n += paso;
  }
  return n;
}

/** Minúsculas y sin tildes: para comparar texto que pasa por consolas que manglan acentos. */
const sinTildes = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Comando portable para citar un script en mensajes al modelo (sirve en las dos instalaciones). */
function comandoScript(nombre) {
  return `node "${path.join(SCRIPTS_DIR, nombre).replace(/\\/g, '/')}"`;
}

/** Payload JSON de un hook por stdin ({} si no llega o no es JSON). Quita el BOM. */
function leerStdin() {
  let raw = '';
  try { raw = fs.readFileSync(0, 'utf8'); } catch (e) { return {}; }
  if (raw.charCodeAt(0) === 0xFEFF) raw = raw.slice(1);
  try { return JSON.parse(raw || '{}') || {}; } catch (e) { return {}; }
}

/*
 * Ámbito de la sesión, según la carpeta donde se abrió (config.json → "ambitos"):
 *   "ambitos": {
 *     "carpetas": { "laboral": ["C:/Empresa"], "personal": ["C:/Users/yo/Personal"], "universidad": ["…/U"] },
 *     "clientesPersonales": ["Universidad", "Personal"],   // alcances que NO son de la empresa
 *     "porDefecto": "central"
 *   }
 * Gana el prefijo más largo. "laboral" y "central" (la carpeta base, donde corre el brief y se mezcla
 * todo) ven todo lo de la empresa; cualquier otro ámbito es personal: los vigías de la empresa
 * (correo, reglas, compromisos con clientes, reuniones con issue) callan. Sin "ambitos" → "central",
 * que es el comportamiento de siempre. Se fuerza con --ambito <x> o PERSONAL_OS_AMBITO.
 */
let _hookEv;
/** Payload del hook leído UNA vez (varios helpers lo piden). Sin stdin (consola) → {}. */
function eventoHook() {
  if (_hookEv === undefined) _hookEv = process.stdin.isTTY ? {} : leerStdin();
  return _hookEv;
}
const normRuta = (p) => sinTildes(String(p || '').replace(/\\/g, '/').replace(/\/+$/, ''));
function ambitoDeCarpeta(cwd) {
  const cfg = config().ambitos || {};
  const c = normRuta(cwd);
  let mejor = null; let largo = -1;
  for (const [nombre, lista] of Object.entries(cfg.carpetas || {})) {
    for (const pref of [].concat(lista || [])) {
      const p = normRuta(pref);
      if (p && (c === p || c.startsWith(p + '/')) && p.length > largo) { mejor = nombre; largo = p.length; }
    }
  }
  return mejor || cfg.porDefecto || 'central';
}
function ambitoSesion() {
  const forzado = arg('--ambito', null) || process.env.PERSONAL_OS_AMBITO;
  if (forzado) return String(forzado).toLowerCase();
  return ambitoDeCarpeta(eventoHook().cwd || process.cwd());
}
/** true si la sesión NO es de la empresa (personal, universidad, …). */
function sesionPersonal(amb = ambitoSesion()) { return amb !== 'laboral' && amb !== 'central'; }
/** true si un alcance (por su `ambito` o su `cliente`) no es de la empresa. */
function alcancePersonal(fm) {
  const a = sinTildes((fm && fm.ambito) || '');
  if (a) return a !== 'laboral';
  const cli = sinTildes(String((fm && fm.cliente) || '').replace(/^"|"$/g, ''));
  return (config().ambitos?.clientesPersonales || []).some((x) => sinTildes(x) === cli);
}

/** Nombre corto del dueño para los mensajes ("el usuario" si no está configurado). */
function nombreCorto() {
  const o = String(config().owner || '').trim();
  return o && o !== 'Tu Nombre' ? o.split(/\s+/)[0] : 'el usuario';
}

/**
 * Notas importadas (4.26.0): una nota con `importado: <origen>` en su frontmatter (traída de otra herramienta) pesa
 * menos que una propia con el mismo puntaje, para que no la tape; una con `duplica: "[[ID]]"` se omite si su original
 * también salió. Peso: config.json → cerebro.peso_importadas (por defecto 0,7).
 */
function pesoImportadas() {
  const v = Number(((config().cerebro || {}).peso_importadas));
  return Number.isFinite(v) && v > 0 && v <= 1 ? v : 0.7;
}
/** {importado, duplica, id} leídos del frontmatter de un texto (o de la cabecera del archivo en `ruta`). */
function marcasNota(texto) {
  const fm = (String(texto).replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
  const d = (fm.match(/^duplica:\s*"?\[?\[?([^\]"\r\n]+?)\]?\]?"?\s*$/m) || [])[1] || null;
  const id = (fm.match(/^id:\s*"?([^"\r\n]+?)"?\s*$/m) || [])[1] || null;
  return { importado: /^importado:\s*\S/m.test(fm), duplica: d, id };
}
function marcasArchivo(ruta) {
  try {
    const fd = fs.openSync(ruta, 'r');
    // 16 KB: un frontmatter con muchos objetos de código pasa de 2 KB y su marca se perdía.
    try { const b = Buffer.alloc(16384); const n = fs.readSync(fd, b, 0, 16384, 0); return marcasNota(b.slice(0, n).toString('utf8')); }
    finally { fs.closeSync(fd); }
  } catch (_) { return { importado: false, duplica: null, id: null }; }
}

module.exports = {
  pesoImportadas, marcasNota, marcasArchivo,
  OS_HOME, PLUGIN_ROOT, SCRIPTS_DIR, leerTexto, leerJson, arg, config, flag, activo, stateDir, zona,
  rolEquipo, esWorker, rolInvalido,
  ahora, hoyISO, diasEntre, diasHabiles, esHabil, festivos, sinTildes, comandoScript, pad,
  leerStdin, nombreCorto, eventoHook, ambitoDeCarpeta, ambitoSesion, sesionPersonal, alcancePersonal,
  LIMITE_CLAUDE_CODE, topeHook, salidaHook,
};
