#!/usr/bin/env node
/*
 * Personal OS — GRAFO DEL CEREBRO (plan 5.0, fase 1; decisión D-077 del usuario en local).
 *
 * Hasta la 4.12 los enlaces [[...]] entre notas solo servían para dibujar la consola: nada los recorría para
 * decidir qué leer. Este script los vuelve un índice consultable: nodos = notas; aristas = los [[enlaces]]
 * escritos a propósito (tipo «enlaza») y las menciones de IDs en el texto, como «ver D-068» (tipo «menciona»,
 * pesan menos). La bitácora queda FUERA: es historia que menciona todo, y su destilado vive en estado/hechos/.
 *
 * Fuentes: el estado (sin bitacora/), la corteza (config.json → conocimiento.dir), la memoria persistente
 * (~/.claude/projects/<x>/memory) y las carpetas extra de config.json → busqueda.fuentes. Solo .md.
 *
 * Almacén: SQLite integrado de Node (node:sqlite, Node 22+) en <os-home>/cerebro.db; donde no exista, el mismo
 * grafo en <os-home>/cerebro-grafo.json. Actualización incremental: solo se vuelve a leer una nota cuyo tamaño o
 * fecha cambió y cuya huella (sha1) es distinta; las aristas se resuelven de nuevo al final (son pocas miles).
 *
 *   node cerebro-grafo.js                       # actualiza (incremental) e imprime el resumen
 *   node cerebro-grafo.js --completo            # reconstruye desde cero
 *   node cerebro-grafo.js --vecinos <ID|ruta>   # vecinos a un salto (--json, --tope N, --con-hechos)
 *   node cerebro-grafo.js --testigo             # una línea si el grafo está atrasado o falló ('' si está al día)
 *
 * Lo usan: session-init.js (actualiza con presupuesto de tiempo y deja el testigo), os-servidor.js (cada hora)
 * y os-buscar.js (vecinos de lo encontrado).
 */
'use strict';
// node:sqlite imprime un ExperimentalWarning en Node 22: en un hook ese texto ensucia la salida.
const _emit = process.emitWarning;
process.emitWarning = function (w, ...r) { if (String((w && w.message) || w).includes('SQLite')) return; return _emit.call(this, w, ...r); };

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const C = require('./lib/comun.js');

const RUTA_DB = path.join(C.OS_HOME, 'cerebro.db');
const RUTA_JSON = path.join(C.OS_HOME, 'cerebro-grafo.json');
// Fuera del grafo: la bitácora y los demás registros por día (whatsapp, correo), que mencionan todo.
const SALTAR = /^(\.obsidian|\.git|node_modules|_vendor|_runtime|_archivo|bitacora|whatsapp|correo|_datos|_propuestas)$/i;
const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/;
// IDs que funcionan como enlace implícito: riesgos, compromisos, decisiones, alcances, normativas, lecciones,
// reglas de empresa y hechos destilados.
const RE_ID = /\b(?:(?:R|C|D|A|N|CO|RE)-\d{2,3}|H-\d{8}-\d{2})\b/g;
const RE_ID_NOMBRE = /^((?:R|C|D|A|N|CO|RE)-\d{2,3}|H-\d{8}-\d{2})\b/;
const RE_WIKI = /\[\[([^\]|#\n]+)(?:[|#][^\]\n]*)?\]\]/g;

const norm = (p) => path.resolve(p).replace(/\\/g, '/');
const clave = (s) => C.sinTildes(String(s)).replace(/\.md$/, '').trim();

// ------------------------------------------------------------------ fuentes
function fuentes() {
  const out = [];
  const cfg = C.config();
  const estado = C.stateDir();
  if (estado) out.push(estado);
  const corteza = (cfg.conocimiento || {}).dir;
  if (corteza) out.push(corteza);
  try {
    const proj = path.join(os.homedir(), '.claude', 'projects');
    for (const p of fs.readdirSync(proj)) { const m = path.join(proj, p, 'memory'); if (fs.existsSync(m)) out.push(m); }
  } catch (_) { /* sin memoria persistente */ }
  for (const f of ((cfg.busqueda || {}).fuentes || [])) if (f && f.ruta && fs.existsSync(f.ruta)) out.push(f.ruta);
  // Sin duplicados ni carpetas contenidas en otra ya incluida.
  const u = [...new Set(out.map(norm))].sort((a, b) => a.length - b.length);
  return u.filter((r, i) => !u.slice(0, i).some((x) => (r + '/').toLowerCase().startsWith((x + '/').toLowerCase())));
}

function listar(raiz, acc) {
  let ents = [];
  try { ents = fs.readdirSync(raiz, { withFileTypes: true }); } catch (_) { return acc; }
  for (const e of ents) {
    const p = path.join(raiz, e.name);
    if (e.isDirectory()) { if (!SALTAR.test(e.name)) listar(p, acc); } else if (e.name.toLowerCase().endsWith('.md')) acc.push(norm(p));
  }
  return acc;
}

// ------------------------------------------------------------------ lectura de una nota
function frontmatter(t) {
  const m = t.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const fm = {};
  if (!m) return fm;
  for (const l of m[1].split(/\r?\n/)) { const k = l.match(/^([A-Za-z_][\w-]*):\s*(.*)$/); if (k) fm[k[1]] = k[2].replace(/^["']|["']$/g, '').trim(); }
  return fm;
}

function leerNota(ruta) {
  let t = fs.readFileSync(ruta, 'utf8');
  if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1);
  const fm = frontmatter(t);
  const base = path.basename(ruta, '.md');
  const idNombre = (base.match(RE_ID_NOMBRE) || [])[1] || null;
  const id = (fm.id && /^[A-Z]{1,3}-[\d-]+$/.test(fm.id) ? fm.id : null) || idNombre;
  const titulo = (t.match(/^#\s+(.+)$/m) || [])[1] || fm.name || base;
  const tipo = fm.tipo || (fm.metadata ? null : null) || (/[\\/]memory[\\/]/.test(ruta) ? 'memoria' : null)
    || (/^CO-/.test(base) ? 'leccion' : null) || path.basename(path.dirname(ruta));
  // Los bloques de código no enlazan: un ejemplo de formato con «[[D-068]]» no es una relación real.
  const cuerpo = t.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]*`/g, ' ');
  const refs = [];
  for (const m of cuerpo.matchAll(RE_WIKI)) refs.push({ ref: m[1].trim(), tipo: 'enlaza' });
  const vistos = new Set(refs.map((r) => r.ref));
  for (const m of cuerpo.matchAll(RE_ID)) if (m[0] !== id && !vistos.has(m[0])) { vistos.add(m[0]); refs.push({ ref: m[0], tipo: 'menciona' }); }
  return { id, titulo: String(titulo).slice(0, 200), tipo: String(tipo).slice(0, 40), nombre: fm.name || null, refs,
    huella: crypto.createHash('sha1').update(t).digest('hex'),
    // Para la búsqueda de texto completo (4.18.0): el cuerpo sin frontmatter, con tope.
    texto: t.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').slice(0, 20000), descripcion: fm.description || '' };
}

// ------------------------------------------------------------------ preguntas por nota (cerebro-vectores.py)
const RUTA_PREG = path.join(C.OS_HOME, 'cerebro-preguntas.json');
let _preg;
/** {ruta: {huella, preguntas}} que escribe la pasada de preguntas (doc2query); {} si no hay. */
function preguntasDe() {
  if (_preg === undefined) _preg = C.leerJson(RUTA_PREG, {}) || {};
  return _preg;
}

// ------------------------------------------------------------------ almacén (SQLite o JSON)
function abrirAlmacen() {
  try {
    const { DatabaseSync } = require('node:sqlite');
    fs.mkdirSync(C.OS_HOME, { recursive: true });
    const db = new DatabaseSync(RUTA_DB);
    db.exec(`CREATE TABLE IF NOT EXISTS notas (ruta TEXT PRIMARY KEY, id TEXT, nombre TEXT, titulo TEXT, tipo TEXT, mtime REAL, tam INTEGER, huella TEXT);
             CREATE TABLE IF NOT EXISTS refs (origen TEXT, ref TEXT, tipo TEXT);
             CREATE INDEX IF NOT EXISTS refs_origen ON refs(origen);
             CREATE TABLE IF NOT EXISTS aristas (origen TEXT, destino TEXT, tipo TEXT, PRIMARY KEY (origen, destino, tipo));
             CREATE INDEX IF NOT EXISTS aristas_destino ON aristas(destino);
             CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);`);
    // Texto completo (4.18.0): título, cuerpo y las preguntas que responde cada nota, para la búsqueda rápida del
    // hook de cada prompt. Sin FTS5 (SQLite compilado sin él), la inyección por prompt simplemente no aparece.
    try {
      db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS textos USING fts5(ruta UNINDEXED, titulo, cuerpo, preguntas, tokenize='unicode61 remove_diacritics 2')");
    } catch (_) { /* sin FTS5 */ }
    return { motor: 'sqlite', db };
  } catch (e) {
    const j = C.leerJson(RUTA_JSON, null) || { notas: {}, refs: {}, aristas: [], meta: {} };
    return { motor: 'json', j };
  }
}

const almacen = {
  notas(a) {
    if (a.motor === 'json') return a.j.notas;
    const o = {};
    for (const r of a.db.prepare('SELECT * FROM notas').all()) o[r.ruta] = r;
    return o;
  },
  guardarNota(a, ruta, n, st) {
    const fila = { ruta, id: n.id, nombre: n.nombre, titulo: n.titulo, tipo: n.tipo, mtime: st.mtimeMs, tam: st.size, huella: n.huella };
    if (a.motor === 'json') { a.j.notas[ruta] = fila; a.j.refs[ruta] = n.refs; return; }
    a.db.prepare('INSERT OR REPLACE INTO notas VALUES (?,?,?,?,?,?,?,?)').run(ruta, n.id, n.nombre, n.titulo, n.tipo, st.mtimeMs, st.size, n.huella);
    a.db.prepare('DELETE FROM refs WHERE origen = ?').run(ruta);
    const ins = a.db.prepare('INSERT INTO refs VALUES (?,?,?)');
    for (const r of n.refs) ins.run(ruta, r.ref, r.tipo);
    try {
      a.db.prepare('DELETE FROM textos WHERE ruta = ?').run(ruta);
      a.db.prepare('INSERT INTO textos VALUES (?,?,?,?)').run(ruta, `${n.titulo} ${n.descripcion || ''} ${path.basename(ruta, '.md').replace(/[-_]+/g, ' ')}`,
        n.texto || '', ((preguntasDe() || {})[ruta] || {}).preguntas ? preguntasDe()[ruta].preguntas.join(' \n') : '');
    } catch (_) { /* sin FTS5 */ }
  },
  tocarNota(a, ruta, st) {   // misma huella, solo cambió la fecha
    if (a.motor === 'json') { Object.assign(a.j.notas[ruta], { mtime: st.mtimeMs, tam: st.size }); return; }
    a.db.prepare('UPDATE notas SET mtime = ?, tam = ? WHERE ruta = ?').run(st.mtimeMs, st.size, ruta);
  },
  borrarNota(a, ruta) {
    if (a.motor === 'json') { delete a.j.notas[ruta]; delete a.j.refs[ruta]; return; }
    a.db.prepare('DELETE FROM notas WHERE ruta = ?').run(ruta);
    a.db.prepare('DELETE FROM refs WHERE origen = ?').run(ruta);
    try { a.db.prepare('DELETE FROM textos WHERE ruta = ?').run(ruta); } catch (_) { /* sin FTS5 */ }
  },
  refs(a) {
    if (a.motor === 'json') return Object.entries(a.j.refs).flatMap(([o, rs]) => rs.map((r) => ({ origen: o, ref: r.ref, tipo: r.tipo })));
    return a.db.prepare('SELECT * FROM refs').all();
  },
  reemplazarAristas(a, aristas) {
    if (a.motor === 'json') { a.j.aristas = aristas; return; }
    a.db.exec('BEGIN'); a.db.exec('DELETE FROM aristas');
    const ins = a.db.prepare('INSERT OR IGNORE INTO aristas VALUES (?,?,?)');
    for (const x of aristas) ins.run(x.origen, x.destino, x.tipo);
    a.db.exec('COMMIT');
  },
  aristas(a, ruta) {
    if (a.motor === 'json') return a.j.aristas.filter((x) => x.origen === ruta || x.destino === ruta);
    return a.db.prepare('SELECT * FROM aristas WHERE origen = ? OR destino = ?').all(ruta, ruta);
  },
  meta(a, k, v) {
    if (a.motor === 'json') { if (v === undefined) return a.j.meta[k] || null; a.j.meta[k] = v; return v; }
    if (v === undefined) { const r = a.db.prepare('SELECT v FROM meta WHERE k = ?').get(k); return r ? r.v : null; }
    a.db.prepare('INSERT OR REPLACE INTO meta VALUES (?,?)').run(k, String(v)); return v;
  },
  cerrar(a) {
    if (a.motor === 'json') { fs.mkdirSync(C.OS_HOME, { recursive: true }); fs.writeFileSync(RUTA_JSON, JSON.stringify(a.j)); return; }
    a.db.close();
  },
};

// ------------------------------------------------------------------ actualizar
/** Actualiza el grafo. Con presupuestoMs, se detiene a tiempo y deja `completo: false` (el testigo lo dirá). */
function actualizar({ completo = false, presupuestoMs = 0 } = {}) {
  const t0 = Date.now();
  const a = abrirAlmacen();
  try {
    if (completo) {
      if (a.motor === 'json') a.j = { notas: {}, refs: {}, aristas: [], meta: {} };
      else a.db.exec('DELETE FROM notas; DELETE FROM refs; DELETE FROM aristas;');
    }
    const archivos = fuentes().flatMap((f) => listar(f, []));
    const previas = almacen.notas(a);
    const vivas = new Set(archivos);
    let leidas = 0, cambiadas = 0, errores = 0, cortado = false;
    if (a.motor === 'sqlite') a.db.exec('BEGIN');
    for (const ruta of archivos) {
      if (presupuestoMs && Date.now() - t0 > presupuestoMs) { cortado = true; break; }
      let st; try { st = fs.statSync(ruta); } catch (_) { continue; }
      const p = previas[ruta];
      if (p && p.mtime === st.mtimeMs && p.tam === st.size) continue;
      try {
        const n = leerNota(ruta); leidas++;
        if (p && p.huella === n.huella) almacen.tocarNota(a, ruta, st);
        else { almacen.guardarNota(a, ruta, n, st); cambiadas++; }
      } catch (e) { errores++; }
    }
    let borradas = 0;
    if (!cortado) for (const ruta of Object.keys(previas)) if (!vivas.has(ruta)) { almacen.borrarNota(a, ruta); borradas++; }
    // Si cambió el archivo de preguntas, se refresca esa columna del texto completo (sin releer las notas).
    if (a.motor === 'sqlite' && !cortado) {
      try {
        const m = fs.existsSync(RUTA_PREG) ? String(fs.statSync(RUTA_PREG).mtimeMs) : '0';
        if (almacen.meta(a, 'preguntas_mtime') !== m) {
          const p = preguntasDe(), up = a.db.prepare('UPDATE textos SET preguntas = ? WHERE ruta = ?');
          for (const ruta of archivos) up.run(((p[ruta] || {}).preguntas || []).join(' \n'), ruta);
          almacen.meta(a, 'preguntas_mtime', m);
        }
      } catch (_) { /* sin FTS5 */ }
    }
    if (a.motor === 'sqlite') a.db.exec('COMMIT');

    // Resolver las aristas: [[x]] por ID, por `name` de la memoria, por nombre de archivo o por su prefijo «ID ».
    const notas = almacen.notas(a);
    const porClave = new Map();
    for (const [ruta, n] of Object.entries(notas)) {
      const base = clave(path.basename(ruta));
      // Un nombre que es solo una fecha no es destino: [[2026-11-09]] es un día de la bitácora, no otra nota.
      for (const k of [n.id, n.nombre, base].filter(Boolean).map(clave)) if (!SOLO_FECHA.test(k) && !porClave.has(k)) porClave.set(k, ruta);
    }
    const resolver = (ref) => porClave.get(clave(ref)) || null;
    const aristas = [];
    // Los enlaces a un día de la bitácora ([[2026-09-01]]) no tienen destino a propósito: la bitácora está fuera.
    const A_BITACORA = /^(?:bitacora\/)?\d{4}-\d{2}-\d{2}$|^(?:decisiones|riesgos|compromisos)-\d{4}-\d{2}-\d{2}$/i;
    let sinResolver = 0, aBitacora = 0;
    for (const r of almacen.refs(a)) {
      const d = resolver(r.ref);
      if (d && d !== r.origen) aristas.push({ origen: r.origen, destino: d, tipo: r.tipo });
      else if (!d) { if (A_BITACORA.test(r.ref.trim())) aBitacora++; else sinResolver++; }
    }
    almacen.reemplazarAristas(a, aristas);
    const ahora = new Date().toISOString();
    almacen.meta(a, 'actualizado', ahora);
    almacen.meta(a, 'completo', cortado ? '0' : '1');
    const r = { motor: a.motor, notas: Object.keys(notas).length, aristas: aristas.length, leidas, cambiadas, borradas, errores,
      sin_resolver: sinResolver, a_bitacora: aBitacora, completo: !cortado, ms: Date.now() - t0, actualizado: ahora };
    almacen.meta(a, 'resumen', JSON.stringify(r));
    return r;
  } finally { almacen.cerrar(a); }
}

// ------------------------------------------------------------------ consultar
/** Ruta de la nota para un ID, un nombre o una ruta. */
function buscarNota(a, q) {
  const notas = almacen.notas(a);
  const n = norm(q);
  if (notas[n]) return n;
  const k = clave(q);
  for (const [ruta, x] of Object.entries(notas)) if ([x.id, x.nombre, path.basename(ruta)].filter(Boolean).some((v) => clave(v) === k)) return ruta;
  for (const [ruta, x] of Object.entries(notas)) if (clave(path.basename(ruta)).startsWith(k + ' ')) return ruta;
  return null;
}

/**
 * Vecinos a un salto. Ordena: primero «enlaza» sobre «menciona», y dentro de cada uno los que van en las dos
 * direcciones. Los hechos destilados (tipo hecho) se omiten salvo conHechos, para que no tapen las notas vivas.
 */
function vecinos(q, { tope = 12, conHechos = false } = {}) {
  const a = abrirAlmacen();
  try {
    const ruta = buscarNota(a, q);
    if (!ruta) return { nota: null, vecinos: [] };
    const notas = almacen.notas(a);
    const m = new Map();
    for (const x of almacen.aristas(a, ruta)) {
      const otro = x.origen === ruta ? x.destino : x.origen;
      const v = m.get(otro) || { ruta: otro, peso: 0, tipos: new Set(), sentido: new Set() };
      v.peso += x.tipo === 'enlaza' ? 3 : 1;
      v.tipos.add(x.tipo); v.sentido.add(x.origen === ruta ? 'sale' : 'entra');
      m.set(otro, v);
    }
    const lista = [...m.values()]
      .filter((v) => notas[v.ruta] && (conHechos || notas[v.ruta].tipo !== 'hecho'))
      .map((v) => ({ ruta: v.ruta, id: notas[v.ruta].id, titulo: notas[v.ruta].titulo, tipo: notas[v.ruta].tipo,
        relacion: [...v.tipos].join('+'), sentido: [...v.sentido].join('+'), peso: v.peso + (v.sentido.size > 1 ? 2 : 0) }))
      .sort((x, y) => y.peso - x.peso || String(x.titulo).localeCompare(String(y.titulo)));
    return { nota: { ruta, id: notas[ruta].id, titulo: notas[ruta].titulo }, total: lista.length, vecinos: lista.slice(0, tope) };
  } finally { almacen.cerrar(a); }
}

/*
 * Notas relevantes para un texto libre (4.18.0, fase 3): búsqueda de texto completo (FTS5, BM25) sobre título,
 * cuerpo y las preguntas que responde cada nota. Tarda milisegundos, así que cabe en el hook de cada prompt; la
 * búsqueda por significado (Python, ~4 s) queda para os-buscar. Las preguntas generadas traen los sinónimos.
 */
const VACIAS = new Set(('para pero como cual cuales cuando donde quien quienes porque esta este esto estas estos eso ' +
  'esos esas aquel algo alguna alguno nada todo toda todos todas otra otro otros otras sobre entre desde hasta hacia ' +
  'contra durante segun sino tambien ademas ahora antes despues luego siempre nunca solo muy mucho mucha muchos poco ' +
  'cada mismo misma tiene tienen tenia tenemos hace hacer hecho hizo habia haber sido sera fueron estar estan estaba ' +
  'puede pueden podemos debe deben dice dicen decir ellos ellas nosotros usted ustedes suyo suya nuestro nuestra cosa ' +
  'cosas forma manera veces dias bien vamos dame dime quiero necesito favor gracias listo sigue seguir hola').split(/\s+/));
const PESO_RUTA = [[/\/(MEMORY|HANDOFF|tablero)\.md$|\/handoff\/|\/estado\/(decisiones|riesgos|compromisos)\.md$/i, 0.3],
  [/\/(decisiones|alcances|riesgos|compromisos|normativas|requerimientos)\//i, 1.3], [/\/memory\//i, 1.3], [/\/(hechos|conocimiento)\//i, 1.15]];
function relevantes(texto, { tope = 5 } = {}) {
  const palabras = [...new Set(C.sinTildes(String(texto)).split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 4 && !VACIAS.has(w)))].slice(0, 24);
  const ids = [...new Set((String(texto).match(RE_ID) || []))];
  if (palabras.length + ids.length < 2) return [];
  const a = abrirAlmacen();
  try {
    if (a.motor !== 'sqlite') return [];
    // Prefijo para las formas de una misma palabra (reporto → reporte); los IDs, exactos.
    const q = [...palabras.map((w) => `"${w.slice(0, Math.max(4, w.length - 2))}"*`), ...ids.map((x) => `"${x}"`)].join(' OR ');
    let filas = [];
    try {
      filas = a.db.prepare('SELECT ruta, bm25(textos, 0, 3.0, 1.0, 2.0) AS s FROM textos WHERE textos MATCH ? ORDER BY s LIMIT 40').all(q);
    } catch (_) { return []; }
    const notas = almacen.notas(a);
    return filas.map((f) => {
      const peso = (PESO_RUTA.find(([re]) => re.test(f.ruta)) || [null, 1])[1];
      const n = notas[f.ruta] || {};
      return { ruta: f.ruta, id: n.id || null, titulo: n.titulo || path.basename(f.ruta, '.md'), puntaje: -f.s * peso };
    }).sort((x, y) => y.puntaje - x.puntaje).slice(0, tope);
  } finally { almacen.cerrar(a); }
}

/** Bloque para el hook de cada prompt ('' si el prompt es corto, un comando o un aviso de agente, o no hay nada). */
function notasParaPrompt(prompt, { tope = 4, maxCaracteres = 1500 } = {}) {
  const p = String(prompt || '').trim();
  if (!p || p.startsWith('/') || p.startsWith('<') || p.split(/\s+/).length < 5) return '';
  const r = relevantes(p, { tope });
  if (!r.length) return '';
  const L = ['🧠 Notas del cerebro que pueden servir (búsqueda rápida por texto; léelas si el tema lo pide, y para buscar a fondo os-buscar con --significado):'];
  for (const x of r) {
    const nom = (x.id && !String(x.titulo).startsWith(x.id) ? `${x.id} · ` : '') + String(x.titulo).slice(0, 90);
    const linea = `- ${nom} — ${x.ruta}`;
    if (L.join('\n').length + linea.length > maxCaracteres) break;
    L.push(linea);
  }
  return L.length > 1 ? L.join('\n') : '';
}

/** Testigo (CO-070): una línea si el grafo no existe, quedó a medias, falló o es más viejo que las notas. */
function testigo() {
  const a = abrirAlmacen();
  let r = null, completo = null;
  try { r = almacen.meta(a, 'actualizado'); completo = almacen.meta(a, 'completo'); } finally { almacen.cerrar(a); }
  if (!r) return '⚠️ Grafo del cerebro: todavía no se ha construido (`node cerebro-grafo.js`).';
  if (completo === '0') return `⚠️ Grafo del cerebro: la última actualización (${r}) quedó a medias por tiempo; los vecinos pueden faltar.`;
  const horas = (Date.now() - Date.parse(r)) / 3600000;
  if (horas > 24) return `⚠️ Grafo del cerebro: lleva ${Math.round(horas)} h sin actualizarse; los vecinos pueden estar viejos.`;
  return '';
}

module.exports = { actualizar, vecinos, testigo, fuentes, relevantes, notasParaPrompt };

if (require.main === module) {
  try {
    const q = C.arg('--vecinos', null);
    if (q) {
      const r = vecinos(q, { tope: Number(C.arg('--tope', 12)) || 12, conHechos: process.argv.includes('--con-hechos') });
      if (process.argv.includes('--json')) { process.stdout.write(JSON.stringify(r, null, 2) + '\n'); process.exit(0); }
      if (!r.nota) { console.log(`Sin nota para «${q}» en el grafo.`); process.exit(0); }
      const nom = (x) => (x.id && !String(x.titulo).startsWith(x.id) ? `${x.id} · ` : '') + x.titulo;
      console.log(`${nom(r.nota)}\n  ${r.nota.ruta}\n${r.total} vecino(s) a un salto${r.total > r.vecinos.length ? ` (se muestran ${r.vecinos.length})` : ''}:`);
      for (const v of r.vecinos) console.log(`  · ${nom(v)}  [${v.relacion}, ${v.sentido}]\n    ${v.ruta}`);
    } else if (C.arg('--relevantes', null)) {
      const r = relevantes(C.arg('--relevantes', ''), { tope: Number(C.arg('--tope', 5)) || 5 });
      if (process.argv.includes('--json')) console.log(JSON.stringify(r));
      else for (const x of r) console.log(`  ${x.ruta}  (${x.puntaje.toFixed(2)})`);
    } else if (process.argv.includes('--testigo')) {
      const t = testigo(); if (t) console.log(t);
    } else {
      const r = actualizar({ completo: process.argv.includes('--completo') });
      console.log(`Grafo (${r.motor}): ${r.notas} notas · ${r.aristas} aristas · leídas ${r.leidas}, cambiadas ${r.cambiadas}, borradas ${r.borradas}` +
        `${r.errores ? `, ${r.errores} ilegibles` : ''} · ${r.sin_resolver} enlaces rotos (+${r.a_bitacora} a la bitácora, fuera a propósito) · ${r.ms} ms${r.completo ? '' : ' · A MEDIAS'}`);
    }
  } catch (e) {
    console.error(`cerebro-grafo: ${e && e.message}`);
    process.exit(1);
  }
}
