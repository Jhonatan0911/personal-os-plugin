/*
 * Personal OS — responder desde el cerebro local: buscar las notas que sirven para una pregunta y redactar la
 * respuesta con el Claude del usuario. Lo usa el bot de Telegram (telegram.js).
 *
 * Todo pasa en este equipo: la búsqueda corre os-buscar.js --significado sobre la carpeta de estado y la redacción
 * llama a `claude -p` sin herramientas ni hooks. No usa red propia ni la copia en la nube.
 *
 * Configuración: config.json → telegram = { modelo ("sonnet"), tope_notas (5), excluir ([...]), contexto_reciente
 * (true), handoff_raiz (carpeta del usuario), claude (ruta opcional) }. Si una clave no está en telegram, se toma de
 * la sección vieja config.json → movil (instalaciones que la tenían configurada).
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const C = require('./comun.js');

const SCRIPTS = path.join(__dirname, '..');
const EXCLUIR_DEFECTO = ['personas/', 'correo/', 'credenciales', '.env', 'secret'];
const CLAVES = ['modelo', 'tope_notas', 'excluir', 'contexto_reciente', 'handoff_raiz', 'claude'];

/** Lo que una sección de config trae de las claves de respuesta (solo las que están definidas). */
function tomar(sec) {
  const r = {};
  for (const k of CLAVES) if (sec && sec[k] !== undefined && sec[k] !== null) r[k] = sec[k];
  return r;
}

/** Configuración de las respuestas: valores por defecto ← config.json → movil (compatibilidad) ← config.json → telegram. */
function cfg(conf = C.config()) {
  return Object.assign({ modelo: 'sonnet', tope_notas: 5, excluir: EXCLUIR_DEFECTO, contexto_reciente: true },
    tomar((conf || {}).movil), tomar((conf || {}).telegram));
}

// ------------------------------------------------------------------ filtro de salida
/** Lo que nunca sale del PC aunque el modelo lo escriba: secretos y números con forma de documento o teléfono. */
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

// ------------------------------------------------------------------ buscar en el cerebro
const VACIAS = new Set('como cual cuales cuando donde quien porque que para pero esta este esto estos estas tengo tiene hago hace hacer guardo guarda donde sobre desde hasta cada'.split(' '));
const plano = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const sinBom = (s) => String(s).replace(/^\uFEFF/, '');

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
    return sinBom(b.subarray(0, n).toString('utf8')).replace(/\uFFFD+$/, '');
  } finally { fs.closeSync(fd); }
}

const dosD = (n) => String(n).padStart(2, '0');
/**
 * Fecha de una nota (YYYY-MM-DD): la del frontmatter (`actualizado`, `fecha` o `creado`, en ese orden, el primero
 * que traiga una fecha válida) o, si no hay, el día local en que se modificó el archivo. Solo mira el principio del
 * texto (el frontmatter cabe de sobra en 2 KB). Devuelve null si no hay forma de saberla.
 */
function fechaNota(cabeza, ruta) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(sinBom(cabeza || '').slice(0, 2048));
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
    try { txt = sinBom(fs.readFileSync(path.join(carpeta, f), 'utf8')); } catch (_) { continue; }
    for (const l of txt.split(/\r?\n/)) {
      const h = /^##\s+(\d{1,2}:\d{2})/.exec(l);
      if (h) { hora = h[1]; continue; }
      const m = /^-\s+\*\*(OS|Tú):\*\*\s*(.+)$/.exec(l);
      if (!m || /^</.test(m[2].trim())) continue;                       // notificaciones y mensajes de Kores: ruido
      entradas.push({ dia, hora, quien: m[1], texto: m[2].trim().slice(0, 600) });
    }
  }
  if (!entradas.length) return null;
  const ts = terminos(pregunta);
  const pega = (e) => ts.some((t) => plano(e.texto).includes(t));
  const elegidas = new Set();
  let largo = 0;
  const tomarE = (e) => {
    if (elegidas.has(e)) return;
    const n = e.texto.length + 20;
    if (largo + n > tope) return;
    elegidas.add(e); largo += n;
  };
  for (const e of [...entradas].reverse()) if (pega(e)) tomarE(e);
  for (const e of [...entradas].reverse()) if (e.quien === 'OS' && largo < tope * 0.85) tomarE(e);
  if (!elegidas.size) return null;
  const lineas = entradas.filter((e) => elegidas.has(e))
    .map((e) => `[${e.dia === hoy ? 'hoy' : e.dia} ${e.hora}] ${e.quien === 'OS' ? 'Hecho/resumen' : 'El usuario pidió'}: ${e.texto}`);
  return { ruta: path.join(carpeta, `${hoy}.md`), titulo: `Bitácora de ${archivos.length > 1 ? 'los últimos días' : 'hoy'}`, fecha: hoy, texto: lineas.join('\n') };
}

/**
 * El handoff de los frentes que coinciden con la pregunta (raíz multi-frente: <raíz>/handoff/_indice.json; por
 * defecto la carpeta del usuario, o config.json → telegram.handoff_raiz). Hasta `max` frentes abiertos, los de más
 * coincidencias primero; de cada uno, el principio (estado actual) y los pendientes.
 */
async function handoffsDelTema(pregunta, c = cfg(), { max = 2, tope = 3000 } = {}) {
  const raiz = c.handoff_raiz || os.homedir();
  if (!fs.existsSync(path.join(raiz, 'handoff', '_indice.json'))) return [];
  // handoff.js va junto a los scripts del plugin; en una instalación local puede vivir en la skill checkpoint.
  const script = [path.join(SCRIPTS, 'handoff.js'), path.join(os.homedir(), '.claude', 'skills', 'checkpoint', 'handoff.js')]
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
      const todo = sinBom(fs.readFileSync(ruta, 'utf8'));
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

/** Las notas para responder: lo reciente (bitácora y handoff del frente) primero y luego lo que encuentra os-buscar. */
async function buscarNotas(pregunta, c = cfg()) {
  const so = await correr(process.execPath, [path.join(SCRIPTS, 'os-buscar.js'), terminoPrincipal(pregunta), '--significado', pregunta], { tope: 90000 });
  const rutas = parsearOsBuscar(so).filter((r) => !excluida(r, c.excluir)).slice(0, Math.max(1, Number(c.tope_notas) || 5));
  const notas = [];
  // Las notas de la búsqueda pueden ser viejas: sin la bitácora de hoy y el handoff, la respuesta daría por vigente
  // un plan que ya se cumplió.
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

// ------------------------------------------------------------------ redactar
/** Reglas sobre cómo usar las notas. Quien llama agrega su tono y su largo. */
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
  'Eres el asistente del cerebro personal del usuario.',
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

/** Ruta de claude: la de la config si existe, la instalación por usuario, o «claude» del PATH. */
function rutaClaude(c = cfg()) {
  if (c.claude && fs.existsSync(c.claude)) return c.claude;
  const p = path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude');
  return fs.existsSync(p) ? p : 'claude';
}

/**
 * Redacta la respuesta con el Claude del usuario. o = { instrucciones, conversacion: [{ pregunta, respuesta }] }:
 * el tono y el largo de quien llama y los turnos previos del chat, para que «dame ahora las tablas» se entienda.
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

// ------------------------------------------------------------------ notas
const NOTA_CORTA_MAX = 1000;          // hasta aquí (y en pocas líneas) la nota va como una línea de las capturas del día
const NOTA_LARGA_MAX = 100000;

/** Título de una nota larga: su primera línea con texto, sin marcas de Markdown. */
function tituloNota(texto) {
  const l = String(texto || '').split(/\r?\n/).map((x) => x.replace(/^[\s#>*\-+·]+/, '').replace(/[*_`]/g, '').trim()).find(Boolean) || 'Nota';
  return l.length > 80 ? `${l.slice(0, 79)}…` : l;
}

/** Nombre de archivo a partir del título: minúsculas, sin tildes y con guiones. */
const slugNota = (t) => plano(t).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'nota';

/**
 * Guarda una nota en estado/capturas/. Antes tapa los secretos y los números con forma de documento (filtrarSalida).
 * Una nota corta queda como una línea de capturas/<hoy>.md con la hora y su origen. Una larga (más de 1000 caracteres
 * o de 5 líneas) se guarda entera, con sus saltos de línea, en su propio archivo capturas/<hoy>-<hhmm>-<título>.md, y
 * la línea del día la enlaza. Devuelve la ruta del archivo donde quedó el texto.
 */
function guardarNota(texto, { dir = C.stateDir(), ahora = C.ahora(), origen = 'captura rápida' } = {}) {
  if (!dir) throw new Error('no hay carpeta de estado configurada');
  const filtrado = filtrarSalida(String(texto || '').replace(/\r\n/g, '\n')).texto.trim();
  if (!filtrado) throw new Error('la nota llegó vacía');
  const carpeta = path.join(dir, 'capturas');
  fs.mkdirSync(carpeta, { recursive: true });
  const archivo = path.join(carpeta, `${ahora.ymd}.md`);
  const deOrigen = String(origen).replace(/[_\r\n]/g, ' ');
  if (!fs.existsSync(archivo)) {
    fs.writeFileSync(archivo, `---\ntipo: capturas\nfecha: ${ahora.ymd}\n---\n\n# Capturas del ${ahora.ymd}\n\n`, 'utf8');
  }
  if (filtrado.length <= NOTA_CORTA_MAX && filtrado.split('\n').length <= 5) {
    fs.appendFileSync(archivo, `- ${ahora.hm} · ${filtrado.replace(/\n+/g, ' ')} _(${deOrigen})_\n`, 'utf8');
    return archivo;
  }
  const titulo = tituloNota(filtrado);
  const base = `${ahora.ymd}-${ahora.hm.replace(':', '')}-${slugNota(titulo)}`;
  let ruta = path.join(carpeta, `${base}.md`);
  for (let i = 2; fs.existsSync(ruta); i++) ruta = path.join(carpeta, `${base}-${i}.md`);
  const cuerpo = filtrado.length > NOTA_LARGA_MAX ? `${filtrado.slice(0, NOTA_LARGA_MAX)}\n\n(recortada: llegaron ${filtrado.length} caracteres)` : filtrado;
  fs.writeFileSync(ruta, `---\ntipo: captura\nfecha: ${ahora.ymd}\norigen: ${deOrigen}\ntitulo: "${titulo.replace(/"/g, "'")}"\n---\n\n# ${titulo}\n\n${cuerpo}\n`, 'utf8');
  fs.appendFileSync(archivo, `- ${ahora.hm} · ${titulo} (nota completa en capturas/${path.basename(ruta)}) _(${deOrigen})_\n`, 'utf8');
  return ruta;
}

module.exports = { cfg, filtrarSalida, terminoPrincipal, excluida, parsearOsBuscar, correr, leerNota, fechaNota,
  bitacoraReciente, handoffsDelTema, buscarNotas, separarUsadas, rutaClaude, redactar, guardarNota, tituloNota,
  REGLAS_NOTAS, INSTRUCCIONES, EXCLUIR_DEFECTO };
