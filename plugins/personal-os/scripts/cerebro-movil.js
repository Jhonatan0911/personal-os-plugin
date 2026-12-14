#!/usr/bin/env node
/*
 * Personal OS — EL CEREBRO EN EL CELULAR (plan 5.0, F1): el trabajador del PC.
 *
 * El celular deja preguntas y notas CIFRADAS en el buzón de Supabase (cerebro-movil-esquema.sql). Este trabajador,
 * que corre dentro del servidor de la consola, las recoge, las descifra con la clave de cada dispositivo, busca en el
 * cerebro local (os-buscar --significado), redacta la respuesta con el Claude del usuario (sin herramientas ni hooks)
 * y la deja cifrada en el buzón. La base nunca ve nada en claro; la llave privada del PC no sale del almacén.
 *
 *   node cerebro-movil.js --resumen                 # configuración, llave del PC, latido y dispositivos
 *   node cerebro-movil.js --llave-nueva [--reemplazar]
 *   node cerebro-movil.js --codigo [--minutos 10]   # código de emparejamiento de un solo uso + enlace para el celular
 *   node cerebro-movil.js --dispositivos
 *   node cerebro-movil.js --revocar <id>
 *   node cerebro-movil.js --una-vez                 # procesa lo pendiente una vez (lo que hace el servidor en bucle)
 *   node cerebro-movil.js --preguntar "<pregunta>"  # prueba local de búsqueda + redacción, sin buzón
 *
 * config.json → movil = { activo, cada_seg (10), modelo ("sonnet"), tope_notas (5), excluir ([...]), pagina (url),
 *   claude (ruta opcional) }. El esquema es el del cerebro (config.json → cerebro.nube.esquema, por defecto cerebro).
 * Credenciales en el almacén: cerebro-supabase-url, cerebro-supabase-service-role (el PC) y
 * cerebro-supabase-publica (la clave publicable que va al celular dentro del enlace de emparejamiento).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const C = require('./lib/comun.js');
const Cf = require('./lib/cerebro-cifrado.js');
const MC = require('./lib/movil-cifrado.js');

const EXCLUIR_DEFECTO = ['personas/', 'correo/', 'credenciales', '.env', 'secret'];

const cfg = () => Object.assign({ activo: false, cada_seg: 10, modelo: 'sonnet', tope_notas: 5, excluir: EXCLUIR_DEFECTO },
  C.config().movil || {});
const esquema = () => ((C.config().cerebro || {}).nube || {}).esquema || 'cerebro';

// ------------------------------------------------------------------ Supabase (PostgREST, solo funciones rpc)
let _cred = null;
function credenciales(leer = Cf.leerSecreto) {
  if (_cred) return _cred;
  const url = (leer('cerebro-supabase-url') || '').replace(/\uFEFF/g, '').trim().replace(/\/+$/, '');
  const llave = (leer('cerebro-supabase-service-role') || '').replace(/\uFEFF/g, '').trim();
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(url)) throw new Error('no hay URL de Supabase válida en el almacén (cuenta cerebro-supabase-url)');
  if (!llave) throw new Error('no hay llave service_role en el almacén (cuenta cerebro-supabase-service-role)');
  _cred = { url, llave };
  return _cred;
}

/** Cliente rpc real. Los mensajes de error nunca llevan la llave. */
function clienteSupabase({ url, llave }, esq = esquema()) {
  if (!/^cerebro(_[a-z0-9_]{1,40})?$/.test(esq)) throw new Error(`esquema no permitido: ${esq}`);
  return async function rpc(nombre, args) {
    const r = await fetch(`${url}/rest/v1/rpc/${esq}_movil_${nombre}`, {
      method: 'POST',
      headers: { apikey: llave, Authorization: `Bearer ${llave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {}),
      signal: AbortSignal.timeout(20000),
    });
    const texto = await r.text();
    if (!r.ok) {
      let msg = texto;
      try { msg = JSON.parse(texto).message || texto; } catch (_) { /* texto plano */ }
      throw new Error(`Supabase ${nombre}: ${r.status} ${String(msg).slice(0, 200)}`);
    }
    return texto ? JSON.parse(texto) : null;
  };
}

// ------------------------------------------------------------------ llave del PC
function privadaPc(leer = Cf.leerSecreto) {
  const p = (leer(MC.CUENTA_PC) || '').trim();
  if (!p) throw new Error('el PC no tiene llave del celular: corre node cerebro-movil.js --llave-nueva');
  return p;
}

// ------------------------------------------------------------------ filtro de salida
/** Lo que nunca sale hacia el celular aunque vaya cifrado: secretos y números con forma de documento o teléfono. */
function filtrarSalida(texto) {
  let n = 0;
  const tapar = () => { n++; return '[omitido]'; };
  const s = String(texto || '')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, tapar)          // JWT
    .replace(/\b(sk|pk|rk)[-_](live|test|ant|proj)?[-_]?[A-Za-z0-9_-]{16,}/g, tapar)           // llaves de API
    .replace(/\b(ghp|gho|github_pat|glpat|xox[abp]|sb_secret|AKIA)[A-Za-z0-9_-]{10,}/g, tapar)
    .replace(/\b\d{6,12}:[A-Za-z0-9_-]{30,}/g, tapar)                                            // token de bot de Telegram
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@]+@\S+/gi, tapar)                         // usuario:clave@host
    .replace(/\b(password|passwd|pwd|contrase(ñ|n)a|token|secret|clave)\s*[:=]\s*\S+/gi, tapar)
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, tapar)
    .replace(/(?<![\w.,-]|[.,]\d)\d{7,10}(?![\w-]|[.,]\d)/g, tapar);                         // cédulas y teléfonos (no montos 3.500.000)
  return { texto: s, omitidos: n };
}

// ------------------------------------------------------------------ buscar en el cerebro y redactar
const VACIAS = new Set('como cual cuales cuando donde quien porque que para pero esta este esto estos estas tengo tiene hago hace hacer guardo guarda donde sobre desde hasta cada'.split(' '));
const plano = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function terminoPrincipal(pregunta) {
  const ps = plano(pregunta).split(/[^a-z0-9ñ_-]+/).filter((w) => w.length >= 4 && !VACIAS.has(w));
  return ps.sort((a, b) => b.length - a.length)[0] || plano(pregunta).split(/\s+/).find(Boolean) || 'nota';
}

const excluida = (ruta, excluir) => {
  const r = plano(ruta).replace(/\\/g, '/');
  return (excluir || []).some((x) => x && r.includes(plano(x).replace(/\\/g, '/')));
};

/** Rutas de os-buscar en orden de relevancia (lee su salida de texto). */
function parsearOsBuscar(salida) {
  const rutas = [];
  for (const l of String(salida).split(/\r?\n/)) {
    const m = /^ {2}(\S.*?\.(?:md|json|ya?ml|txt))\s+\(\d+\)\s*$/.exec(l);
    if (m && !rutas.includes(m[1])) rutas.push(m[1]);
  }
  return rutas;
}

function correr(cmd, args, { entrada, tope = 120000, env } = {}) {
  return new Promise((resolve, reject) => {
    const hijo = execFile(cmd, args, { windowsHide: true, timeout: tope, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8',
      env: Object.assign({}, process.env, env || {}) }, (err, so, se) => {
      if (err && !so) return reject(new Error(`${path.basename(cmd)} falló: ${(se || err.message || '').slice(0, 300)}`));
      resolve(so || '');
    });
    if (entrada !== undefined) { hijo.stdin.end(entrada, 'utf8'); }
  });
}

/** Los primeros `bytes` de un archivo, sin cargarlo entero (las notas grandes no se leen completas). */
function leerCabeza(ruta, bytes) {
  const fd = fs.openSync(ruta, 'r');
  try {
    const b = Buffer.alloc(bytes);
    const n = fs.readSync(fd, b, 0, bytes, 0);
    return b.subarray(0, n).toString('utf8').replace(/^﻿/, '').replace(/�+$/, '');
  } finally { fs.closeSync(fd); }
}

const dosD = (n) => String(n).padStart(2, '0');
/**
 * Fecha de una nota (YYYY-MM-DD): la del frontmatter (`actualizado`, `fecha` o `creado`, en ese orden, el primero
 * que traiga una fecha válida) o, si no hay, el día local en que se modificó el archivo. Solo mira el principio del
 * texto (el frontmatter cabe de sobra en 2 KB). Devuelve null si no hay forma de saberla.
 */
function fechaNota(cabeza, ruta) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(cabeza || '').replace(/^﻿/, '').slice(0, 2048));
  if (fm) {
    for (const k of ['actualizado', 'fecha', 'creado']) {
      const m = new RegExp(`^${k}:\\s*["']?(\\d{4})-(\\d{2})-(\\d{2})`, 'm').exec(fm[1]);
      if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[3]) >= 1 && Number(m[3]) <= 31) return `${m[1]}-${m[2]}-${m[3]}`;
    }
  }
  try {
    const d = fs.statSync(ruta).mtime;
    return `${d.getFullYear()}-${dosD(d.getMonth() + 1)}-${dosD(d.getDate())}`;
  } catch (_) { return null; }
}

/** Título, fecha y texto (los primeros 3500 caracteres) de una nota, leyendo como mucho 16 KB del archivo. */
function leerNota(ruta) {
  const t = leerCabeza(ruta, 16384);
  const titulo = (/^titulo:\s*"?(.+?)"?\s*$/m.exec(t) || /^#\s+(.+)$/m.exec(t) || [])[1] || path.basename(ruta, path.extname(ruta));
  return { ruta, titulo: titulo.trim(), fecha: fechaNota(t, ruta), texto: t.slice(0, 3500) };
}

// ------------------------------------------------------------------ lo de hoy: bitácora y handoff del frente
/** Palabras de la pregunta que sirven para filtrar (4+ letras, sin vacías), sin tildes. */
function terminos(pregunta) {
  return [...new Set(plano(pregunta).split(/[^a-z0-9ñ_-]+/).filter((w) => w.length >= 4 && !VACIAS.has(w)))];
}

/**
 * Lo último que pasó, sacado de la bitácora de hoy (y de la del último día anterior que exista): solo los resúmenes
 * «OS» y los prompts escritos por el usuario (no las notificaciones de tareas), cada uno con su hora. Primero los que
 * nombran algún término de la pregunta, luego los resúmenes más recientes, hasta `tope` caracteres.
 * Devuelve una nota { ruta, titulo, fecha, texto } o null.
 */
function bitacoraReciente(pregunta, { dir = C.stateDir(), hoy = C.hoyISO(), tope = 4000 } = {}) {
  const carpeta = path.join(dir, 'bitacora');
  let archivos = [];
  try { archivos = fs.readdirSync(carpeta).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f) && f <= `${hoy}.md`).sort().slice(-2); } catch (_) { return null; }
  if (!archivos.length) return null;
  const entradas = [];
  for (const f of archivos) {
    const dia = f.slice(0, 10);
    let hora = '';
    let txt = '';
    try { txt = fs.readFileSync(path.join(carpeta, f), 'utf8').replace(/^﻿/, ''); } catch (_) { continue; }
    for (const l of txt.split(/\r?\n/)) {
      const h = /^##\s+(\d{1,2}:\d{2})/.exec(l);
      if (h) { hora = h[1]; continue; }
      const m = /^-\s+\*\*(OS|Tú):\*\*\s*(.+)$/.exec(l);
      if (!m || /^</.test(m[2].trim())) continue;                       // notificaciones y mensajes de agentes: ruido
      entradas.push({ dia, hora, quien: m[1], texto: m[2].trim().slice(0, 600) });
    }
  }
  if (!entradas.length) return null;
  const ts = terminos(pregunta);
  const pega = (e) => ts.some((t) => plano(e.texto).includes(t));
  const elegidas = new Set();
  let largo = 0;
  const tomar = (e) => {
    if (elegidas.has(e)) return;
    const n = e.texto.length + 20;
    if (largo + n > tope) return;
    elegidas.add(e); largo += n;
  };
  for (const e of [...entradas].reverse()) if (pega(e)) tomar(e);
  for (const e of [...entradas].reverse()) if (e.quien === 'OS' && largo < tope * 0.85) tomar(e);
  if (!elegidas.size) return null;
  const lineas = entradas.filter((e) => elegidas.has(e))
    .map((e) => `[${e.dia === hoy ? 'hoy' : e.dia} ${e.hora}] ${e.quien === 'OS' ? 'Hecho/resumen' : 'El usuario pidió'}: ${e.texto}`);
  return { ruta: path.join(carpeta, `${hoy}.md`), titulo: `Bitácora de ${archivos.length > 1 ? 'los últimos días' : 'hoy'}`, fecha: hoy, texto: lineas.join('\n') };
}

/**
 * El handoff de los frentes que coinciden con la pregunta (raíz multi-frente: <raíz>/handoff/_indice.json; por
 * defecto la carpeta del usuario, o config.json → movil.handoff_raiz). Hasta `max` frentes abiertos, los de más
 * coincidencias primero; de cada uno, el principio (estado actual y últimas sesiones).
 */
async function handoffsDelTema(pregunta, c = cfg(), { max = 2, tope = 3000 } = {}) {
  const raiz = c.handoff_raiz || require('os').homedir();
  if (!fs.existsSync(path.join(raiz, 'handoff', '_indice.json'))) return [];
  // handoff.js va junto a este script en el plugin; en una instalación local puede vivir en la skill checkpoint.
  const script = [path.join(__dirname, 'handoff.js'), path.join(require('os').homedir(), '.claude', 'skills', 'checkpoint', 'handoff.js')]
    .find((p) => fs.existsSync(p));
  if (!script) return [];
  let lista = [];
  try {
    const so = await correr(process.execPath, [script, 'match', '--root', raiz, pregunta], { tope: 20000 });
    lista = JSON.parse(so.slice(so.indexOf('[')));
  } catch (_) { return []; }
  const notas = [];
  for (const f of (Array.isArray(lista) ? lista : []).filter((x) => x && !x.cerrado && /^[a-z0-9-]+$/i.test(x.slug || '')).slice(0, max)) {
    const ruta = path.join(raiz, 'handoff', `${f.slug}.md`);
    try {
      const todo = fs.readFileSync(ruta, 'utf8').replace(/^﻿/, '');
      const act = /Actualizado:\s*(\d{4}-\d{2}-\d{2})/.exec(todo);
      // El principio (estado actual) y los pendientes: lo que ya se decidió o cerró vive en los pendientes, y sin
      // ellos la respuesta revive tareas cerradas.
      const i = todo.search(/^##\s+Pendientes/m);
      const texto = i > 0 ? `${todo.slice(0, Math.round(tope * 0.55))}\n…\n${todo.slice(i, i + Math.round(tope * 0.45))}` : todo.slice(0, tope);
      notas.push({ ruta, titulo: `Handoff · ${f.titulo || f.slug}`, fecha: act ? act[1] : fechaNota(todo, ruta), texto });
    } catch (_) { /* el frente no tiene archivo: se omite */ }
  }
  return notas;
}

async function buscarNotas(pregunta, c = cfg()) {
  const so = await correr(process.execPath, [path.join(__dirname, 'os-buscar.js'), terminoPrincipal(pregunta), '--significado', pregunta], { tope: 90000 });
  const rutas = parsearOsBuscar(so).filter((r) => !excluida(r, c.excluir)).slice(0, Math.max(1, Number(c.tope_notas) || 5));
  const notas = [];
  // Lo más reciente va primero: la bitácora del día y el handoff del frente (si los hay). Las notas de la búsqueda
  // pueden ser viejas; sin esto el celular respondía con el plan de hace días aunque hoy ya se hubiera publicado.
  if (c.contexto_reciente !== false) {
    try { const b = bitacoraReciente(pregunta); if (b) notas.push(b); } catch (_) { /* sin bitácora */ }
    try { for (const h of await handoffsDelTema(pregunta, c)) if (!excluida(h.ruta, c.excluir)) notas.push(h); } catch (_) { /* sin handoff */ }
  }
  const ya = new Set(notas.map((n) => path.resolve(n.ruta).toLowerCase()));
  for (const r of rutas) {
    if (ya.has(path.resolve(r).toLowerCase())) continue;
    try {
      notas.push(leerNota(r));
    } catch (_) { /* la nota se movió: se omite */ }
  }
  return notas;
}

// Reglas sobre cómo usar las notas: las comparten el celular y el bot de Telegram (que cambia solo el tono y el largo).
const REGLAS_NOTAS = [
  'Usa SOLO la información de las notas que siguen. Si no alcanza para responder, dilo sin inventar y sugiere qué buscar.',
  'Cada nota trae su fecha. Si dos notas dicen cosas distintas, manda la más reciente: la bitácora de hoy y el handoff son lo último que pasó; una nota vieja puede estar superada.',
  'Si lo que respondes sale de una nota de hace varios días, dilo con su fecha.',
  'Cuando des nombres de tablas, columnas, procedimientos o servicios, escríbelos exactos como aparecen en las notas.',
  'No incluyas contraseñas, tokens, cadenas de conexión ni datos personales de pacientes aunque aparezcan.',
  'No menciones rutas de archivos ni pongas una lista de fuentes.',
  'Termina con una última línea aparte, exactamente así: USADAS: <números de las notas que usaste, separados por coma> (o USADAS: ninguna).',
];
const INSTRUCCIONES = [
  'Eres el asistente del cerebro personal del usuario y le respondes en su celular.',
  'Responde en español, breve, claro y humano (máximo 8 líneas), como un colega que sabe del tema.',
  ...REGLAS_NOTAS,
].join('\n');

/** Separa la línea USADAS del texto y devuelve los índices (base 0) de las notas que el modelo dice haber usado. */
function separarUsadas(texto, total) {
  const m = /\n?\s*USADAS:\s*([^\n]*)\s*$/i.exec(String(texto || ''));
  if (!m) return { texto: String(texto || '').trim(), usadas: null };
  const usadas = [...new Set((m[1].match(/\d+/g) || []).map(Number).filter((n) => n >= 1 && n <= total).map((n) => n - 1))];
  return { texto: String(texto).slice(0, m.index).trim(), usadas };
}

function rutaClaude(c = cfg()) {
  if (c.claude && fs.existsSync(c.claude)) return c.claude;
  const casa = require('os').homedir();
  for (const p of [path.join(casa, '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')]) if (fs.existsSync(p)) return p;
  return 'claude';
}

/**
 * Redacta la respuesta con el Claude del usuario. o = { instrucciones, conversacion: [{ pregunta, respuesta }] }:
 * otro tono o largo (Telegram) y los turnos previos del chat, para que «dame ahora las tablas» se entienda.
 */
async function redactar(pregunta, notas, c = cfg(), o = {}) {
  if (!notas.length) return 'No encontré nada en tu cerebro sobre eso. Prueba con otras palabras (el nombre del proceso, de la tabla o del cliente).';
  const bloques = notas.map((n, i) => `<nota n="${i + 1}" titulo="${n.titulo.replace(/"/g, "'")}"${n.fecha ? ` fecha="${n.fecha}"` : ''}>\n${n.texto}\n</nota>`).join('\n\n');
  const previa = (o.conversacion || []).filter((t) => t && t.pregunta)
    .map((t) => `Usuario: ${t.pregunta}\nTú: ${t.respuesta || ''}`).join('\n');
  const conversacion = previa ? `<conversacion_previa>\n${previa}\n</conversacion_previa>\n\n` : '';
  const prompt = `${o.instrucciones || INSTRUCCIONES}\nHoy es ${C.hoyISO()}.\n\n${conversacion}${bloques}\n\nPregunta: ${pregunta}`;
  const modelo = String(c.modelo || 'sonnet').replace(/[^a-z0-9.\-[\]]/gi, '');
  // Hooks apagados (si no, la bitácora anota el encargo como prompt del usuario) y sin herramientas: solo redacta.
  const so = await correr(rutaClaude(c), ['-p', '--model', modelo, '--tools', '', '--settings', '{"disableAllHooks": true}'],
    { entrada: prompt, tope: 180000, env: { PERSONAL_OS_ENCARGO: '1' } });
  return so.trim() || 'No pude redactar la respuesta esta vez. Vuelve a intentarlo.';
}

async function responderPregunta(pregunta, deps = {}) {
  const notas = await (deps.buscarNotas || buscarNotas)(pregunta);
  const sep = separarUsadas(await (deps.redactar || redactar)(pregunta, notas), notas.length);
  const f = filtrarSalida(sep.texto);
  // Fuentes: solo las que el modelo dice haber usado; si no lo dijo, todas las que leyó. Cada una { titulo, fecha }
  // (fecha YYYY-MM-DD o null); el título también pasa por el filtro de salida.
  const fuentes = (sep.usadas ? sep.usadas.map((i) => notas[i]) : notas).slice(0, 5)
    .map((n) => ({ titulo: filtrarSalida(n.titulo).texto, fecha: /^\d{4}-\d{2}-\d{2}$/.test(n.fecha || '') ? n.fecha : null }));
  return { texto: f.texto, fuentes, omitidos: f.omitidos };
}

// ------------------------------------------------------------------ notas desde el celular
function guardarNota(texto, { dir = C.stateDir(), ahora = C.ahora(), origen = 'desde el celular' } = {}) {
  if (!dir) throw new Error('no hay carpeta de estado configurada');
  const carpeta = path.join(dir, 'capturas');
  fs.mkdirSync(carpeta, { recursive: true });
  const archivo = path.join(carpeta, `${ahora.ymd}.md`);
  const limpio = String(texto || '').replace(/\r?\n/g, ' ').trim().slice(0, 4000);
  if (!limpio) throw new Error('la nota llegó vacía');
  if (!fs.existsSync(archivo)) {
    fs.writeFileSync(archivo, `---\ntipo: capturas\nfecha: ${ahora.ymd}\n---\n\n# Capturas del ${ahora.ymd}\n\n`, 'utf8');
  }
  fs.appendFileSync(archivo, `- ${ahora.hm} · ${limpio} _(${String(origen).replace(/[_\r\n]/g, ' ')})_\n`, 'utf8');
  return archivo;
}

// ------------------------------------------------------------------ un ciclo del trabajador
let _ultimoLatido = 0;
const _claves = new Map();

/**
 * Procesa lo pendiente una vez. deps permite probarlo sin red: { rpc, privada, responderPregunta, guardarNota, ahoraMs, version }.
 * Devuelve un resumen { procesados, errores, latido }.
 */
async function ciclo(deps = {}) {
  const rpc = deps.rpc || clienteSupabase(credenciales());
  const privada = deps.privada || privadaPc();
  const ahoraMs = deps.ahoraMs || Date.now();
  const out = { procesados: 0, errores: 0, latido: false };
  // Latido cada 30 s: el celular da el PC por apagado a los 75 s sin latido (dos perdidos y margen de red).
  if (deps.forzarLatido || ahoraMs - _ultimoLatido > 30000) {
    await rpc('pc_latido', { p_version: deps.version || leerVersion() });
    _ultimoLatido = ahoraMs; out.latido = true;
  }
  const pendientes = (await rpc('pc_pendientes', { p_limite: 5 })) || [];
  for (const m of pendientes) {
    let clave;
    try {
      const k = `${m.dispositivo}|${m.llave_publica}`;
      clave = _claves.get(k) || MC.claveDispositivo(privada, m.llave_publica, m.dispositivo);
      _claves.set(k, clave);
      const entrada = MC.descifrar(clave, m.nonce, m.cifrado, m.dispositivo, 'entrada');
      const tarde = ahoraMs - Date.parse(m.creado) > 5 * 60000;
      let salida;
      if (entrada.t === 'nota') {
        (deps.guardarNota || guardarNota)(entrada.texto);
        salida = { t: 'nota_ok', texto: 'Nota guardada en tu cerebro.', tarde };
      } else if (entrada.t === 'pregunta') {
        const r = await (deps.responderPregunta || responderPregunta)(String(entrada.texto || '').slice(0, 2000));
        salida = { t: 'respuesta', texto: r.texto, fuentes: r.fuentes, tarde };
      } else {
        throw new Error(`tipo de mensaje desconocido: ${entrada.t}`);
      }
      // La hora de la respuesta es la de cuando TERMINÓ (la IA tarda ~30 s): con ella el celular calcula «tardó N s».
      const fin = deps.ahoraMs ? ahoraMs : Date.now();
      salida.tarde = fin - Date.parse(m.creado) > 5 * 60000;
      const cif = MC.cifrar(clave, Object.assign(salida, { ts: new Date(fin).toISOString() }), m.dispositivo, 'salida');
      await rpc('pc_responder', { p_entrada: m.id, p_nonce: cif.nonce, p_cifrado: cif.cifrado, p_estado: 'listo' });
      out.procesados++;
    } catch (e) {
      out.errores++;
      // Si se pudo derivar la clave, el celular recibe el error cifrado; si no, solo queda marcado como error.
      const cuerpo = { t: 'error', texto: 'No pude procesar este mensaje en tu PC.', ts: new Date(ahoraMs).toISOString() };
      const cif = clave ? MC.cifrar(clave, cuerpo, m.dispositivo, 'salida') : { nonce: 'sin-clave-0', cifrado: 'sin-clave' };
      try { await rpc('pc_responder', { p_entrada: m.id, p_nonce: cif.nonce, p_cifrado: cif.cifrado, p_estado: 'error' }); } catch (_) { /* queda procesando y vuelve a la cola en 10 min */ }
      if (deps.alError) deps.alError(m.id, e);
    }
  }
  return out;
}

function leerVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(C.PLUGIN_ROOT || path.join(__dirname, '..'), '.claude-plugin', 'plugin.json'), 'utf8')).version || ''; }
  catch (_) { return ''; }
}

// ------------------------------------------------------------------ enlace de emparejamiento
function enlaceEmparejar({ pagina, url, publicable, publicaPc, esq, codigo }) {
  const datos = { v: 1, u: url, k: publicable, p: publicaPc, e: esq, c: codigo };
  return `${String(pagina || '').replace(/#.*$/, '')}#emparejar=${Buffer.from(JSON.stringify(datos), 'utf8').toString('base64url')}`;
}

// ------------------------------------------------------------------ para la consola (⚙ Config · Celular) y el CLI
const PAGINA_DEFECTO = 'https://jhonatan0911.github.io/personal-os-plugin/movil/';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Qué tiene listo este PC para el celular y qué dispositivos hay. Nunca devuelve llaves ni la URL completa. */
async function estadoConsola({ rpc, leer = Cf.leerSecreto } = {}) {
  const c = cfg();
  const r = { activo: c.activo === true, cada_seg: c.cada_seg, modelo: c.modelo, pagina: c.pagina || PAGINA_DEFECTO,
    llave: false, publicable: !!(leer('cerebro-supabase-publica') || '').trim(), nube: false, dispositivos: [], error: null };
  try { privadaPc(leer); r.llave = true; } catch (_) { /* sin llave */ }
  try {
    const f = rpc || clienteSupabase(credenciales(leer));
    r.dispositivos = ((await f('pc_dispositivos', {})) || []).map((d) => ({ id: d.id, nombre: d.nombre, estado: d.estado, creado: d.creado, visto: d.visto, inactivado: d.inactivado }));
    r.nube = true;
  } catch (e) { r.error = e.message; }
  return r;
}

/** Código de un solo uso + enlace. Falla con un mensaje claro si falta algo para que el celular pueda conectar. */
async function codigoConsola({ minutos = 10, rpc, leer = Cf.leerSecreto } = {}) {
  const c = cfg();
  const min = Math.max(1, Math.min(60, Number(minutos) || 10));
  const publicable = (leer('cerebro-supabase-publica') || '').trim();
  if (!publicable) throw new Error('falta la clave publicable de Supabase (cuenta cerebro-supabase-publica): sin ella el celular no puede conectarse');
  const privada = privadaPc(leer);
  const cred = credenciales(leer);
  const codigo = MC.codigoNuevo();
  await (rpc || clienteSupabase(cred))('pc_codigo', { p_codigo_hash: MC.sha256hex(codigo), p_minutos: min });
  const enlace = enlaceEmparejar({ pagina: c.pagina || PAGINA_DEFECTO, url: cred.url, publicable, publicaPc: MC.publicaDe(privada), esq: esquema(), codigo });
  return { enlace, qr: require('./lib/qr.js').matriz(enlace), minutos: min, vence: new Date(Date.now() + min * 60000).toISOString() };
}

/**
 * Valida la clave publicable de Supabase (la que puede viajar al celular). Rechaza la secreta y la service_role:
 * esas jamás salen del PC. Formatos: `sb_publishable_…` o la anon heredada (JWT con role «anon»).
 */
function validarPublicable(valor) {
  const v = String(valor || '').replace(/﻿/g, '').trim();
  if (!v) return { ok: false, mensaje: 'pega la clave publicable' };
  if (/^sb_secret_/i.test(v)) return { ok: false, mensaje: 'esa es la clave SECRETA: nunca va al celular. Copia la «Publishable key» (empieza por sb_publishable_)' };
  if (/^sb_publishable_[A-Za-z0-9_-]{10,200}$/.test(v)) return { ok: true, valor: v };
  const p = v.split('.');
  if (p.length === 3 && /^eyJ/.test(v)) {
    let rol = '';
    try { rol = JSON.parse(Buffer.from(p[1], 'base64url').toString('utf8')).role || ''; } catch (_) { /* no es JWT */ }
    if (rol === 'anon') return { ok: true, valor: v };
    if (rol) return { ok: false, mensaje: `esa llave tiene el rol «${rol}»: solo sirve la publicable (anon)` };
  }
  return { ok: false, mensaje: 'no parece una clave publicable de Supabase (empieza por sb_publishable_)' };
}

function guardarPublicable(valor, guardar = Cf.guardarSecreto) {
  const r = validarPublicable(valor);
  if (!r.ok) return r;
  guardar('cerebro-supabase-publica', r.valor);
  return { ok: true };
}

async function revocarConsola(id, { rpc, leer = Cf.leerSecreto } = {}) {
  if (!UUID.test(String(id || ''))) throw new Error('id de dispositivo inválido');
  return !!(await (rpc || clienteSupabase(credenciales(leer)))('pc_revocar', { p_id: id }));
}

// ------------------------------------------------------------------ CLI
async function main() {
  const tiene = (f) => process.argv.includes(f);
  const c = cfg();
  if (tiene('--llave-nueva')) {
    if (Cf.leerSecreto(MC.CUENTA_PC) && !tiene('--reemplazar')) throw new Error('el PC ya tiene llave del celular; --reemplazar invalida a TODOS los celulares emparejados');
    const par = MC.parNuevo();
    Cf.guardarSecreto(MC.CUENTA_PC, par.privada);
    console.log(`Llave del PC creada en el almacén (cuenta ${MC.CUENTA_PC}). Pública: ${par.publica.slice(0, 12)}…`);
    return;
  }
  if (tiene('--preguntar')) {
    const p = C.arg('--preguntar', '');
    const notas = await buscarNotas(p, c);
    console.log(`Notas: ${notas.map((n) => n.titulo).join(' · ') || '(ninguna)'}`);
    const r = await responderPregunta(p, { buscarNotas: async () => notas });
    console.log(`\n${r.texto}\n\nFuentes: ${r.fuentes.map((f) => `${f.titulo}${f.fecha ? ` (${f.fecha})` : ''}`).join(' · ')}${r.omitidos ? ` · ${r.omitidos} dato(s) omitido(s)` : ''}`);
    return;
  }
  if (tiene('--codigo')) {
    const r = await codigoConsola({ minutos: C.arg('--minutos', 10) });
    console.log(`Código de un solo uso, vence en ${r.minutos} min. Enlace para el celular (no lo compartas):\n${r.enlace}`);
    return;
  }
  const rpc = clienteSupabase(credenciales());
  if (tiene('--dispositivos')) {
    for (const d of (await rpc('pc_dispositivos', {})) || []) console.log(`${d.id} · ${d.nombre} · ${d.estado} · visto ${d.visto}`);
    return;
  }
  if (tiene('--revocar')) {
    const r = await revocarConsola(C.arg('--revocar', ''), { rpc });
    console.log(r ? 'Dispositivo revocado: ya no puede enviar ni recibir.' : 'No había un dispositivo activo con ese id.');
    return;
  }
  if (tiene('--una-vez')) {
    const r = await ciclo({ forzarLatido: true, alError: (id, e) => console.error(`mensaje ${id}: ${e.message}`) });
    console.log(`Celular: ${r.procesados} procesado(s), ${r.errores} con error · latido ${r.latido ? 'enviado' : 'no'}`);
    return;
  }
  // --resumen (por defecto)
  let llave = 'no hay (--llave-nueva)';
  try { llave = `en el almacén (pública ${MC.publicaDe(privadaPc()).slice(0, 12)}…)`; } catch (_) { /* sin llave */ }
  const disp = (await rpc('pc_dispositivos', {})) || [];
  console.log(`Celular: ${c.activo ? 'activo' : 'apagado'} (config.json → movil.activo) · cada ${c.cada_seg} s · modelo ${c.modelo}`);
  console.log(`Llave del PC: ${llave}`);
  console.log(`Dispositivos: ${disp.filter((d) => d.estado === 'ACT').length} activo(s) de ${disp.length}`);
}

module.exports = { ciclo, responderPregunta, filtrarSalida, separarUsadas, parsearOsBuscar, terminoPrincipal, excluida, guardarNota, leerNota, fechaNota, bitacoraReciente, handoffsDelTema,
  enlaceEmparejar, clienteSupabase, credenciales, cfg, estadoConsola, codigoConsola, revocarConsola, validarPublicable, guardarPublicable,
  buscarNotas, redactar, rutaClaude, correr, REGLAS_NOTAS, INSTRUCCIONES };

if (require.main === module) {
  main().catch((e) => { console.error(`Error: ${e.message}`); process.exit(1); });
}
