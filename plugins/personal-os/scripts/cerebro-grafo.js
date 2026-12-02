#!/usr/bin/env node
/*
 * Personal OS — GRAFO DEL CEREBRO (plan 5.0, fase 1; decisión D-077 del usuario en local).
 *
 * Hasta la 4.12 los enlaces [[...]] entre notas solo servían para dibujar la consola: nada los recorría para
 * decidir qué leer. Este script los vuelve un índice consultable: nodos = notas; aristas = los [[enlaces]]
 * escritos a propósito (tipo «enlaza») y las menciones de IDs en el texto, como «ver D-068» (tipo «menciona»,
 * pesan menos). La bitácora queda FUERA: es historia que menciona todo, y su destilado vive en estado/hechos/.
 * Además hay nodos sin archivo: los temas del mapa («tema:<id>», 4.20.0) y los de código («repo:<nombre>»,
 * «obj:<nombre>», 4.21.0), que salen de las claves `repo` y `objetos` del frontmatter (arista tipo «nombra»).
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
const SALTAR = /^(\.obsidian|\.git|node_modules|_vendor|_runtime|_archivo|bitacora|whatsapp|correo|_datos|_propuestas|historial|_entrada)$/i;
const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/;
// IDs que funcionan como enlace implícito: riesgos, compromisos, decisiones, alcances, normativas, lecciones,
// reglas de empresa y hechos destilados.
const RE_ID = /\b(?:(?:R|C|D|A|N|CO|RE)-\d{2,3}|H-\d{8}-\d{2})\b/g;
const RE_ID_NOMBRE = /^((?:R|C|D|A|N|CO|RE)-\d{2,3}|H-\d{8}-\d{2})\b/;
const RE_WIKI = /\[\[([^\]|#\n]+)(?:[|#][^\]\n]*)?\]\]/g;

const VERSION_LECTURA = '4.27.0';   // súbela si cambia lo que leerNota extrae: fuerza una relectura completa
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
  // Los frentes del handoff multi-frente (4.20.0): cada frente menciona las decisiones, alcances e issues de su
  // tema; un frente con el nombre de un tema del mapa (personal-os) hace de nodo de ese tema.
  const handoff = path.join(os.homedir(), 'handoff');
  if (fs.existsSync(path.join(handoff, '_indice.json'))) out.push(handoff);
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
const sinComillas = (s) => String(s).trim().replace(/^["'`]|["'`]$/g, '').trim();
function frontmatter(t) {
  const m = t.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const fm = {};
  if (!m) return fm;
  const ls = m[1].split(/\r?\n/);
  for (let i = 0; i < ls.length; i++) {
    const k = ls[i].match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!k) continue;
    const v = k[2].replace(/^["']|["']$/g, '').trim();
    // Lista en bloque YAML (4.21.0): «clave:» vacía seguida de líneas «- valor». Queda como arreglo; lo demás, igual.
    if (v === '') {
      const items = [];
      let j = i + 1;
      for (; j < ls.length && /^\s*-\s+\S/.test(ls[j]); j++) items.push(sinComillas(ls[j].replace(/^\s*-\s+/, '').replace(/\s+#.*$/, '')));
      if (items.length) { fm[k[1]] = items; i = j - 1; continue; }
    }
    fm[k[1]] = v;
  }
  return fm;
}

/** Valores de una clave de lista: arreglo (bloque YAML), «[a, b]» en línea o un valor suelto. */
function lista(v) {
  if (v === undefined || v === null || v === '') return [];
  const xs = Array.isArray(v) ? v : String(v).replace(/\s+#.*$/, '').replace(/^\s*\[(?!\[)|(?<!\])\]\s*$/g, '').split(',');
  return [...new Set(xs.map(sinComillas).filter(Boolean))];
}

// Nodos de código (4.21.0): `repo` y `objetos` del frontmatter de un hecho o una memoria (SP, tablas, archivos,
// endpoints, tal cual se escriben en el código) se vuelven nodos «repo:<nombre>» y «obj:<nombre>».
const CODIGO = [['repo', 'repo', 'repo'], ['objetos', 'obj', 'objeto']];   // [clave del frontmatter, prefijo, tipo]
const RE_NODO_SINTETICO = /^(?:tema|obj|repo):/;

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
  // Pertenencia a un tema (4.20.0): el `proyecto`/`cliente` del frontmatter cuelga la nota de su tema, como en la
  // consola. Se resuelve contra los temas de consola-layout.json al armar las aristas.
  for (const k of ['proyecto', 'cliente']) {
    for (const v of String(fm[k] || '').replace(/\s+#.*$/, '').replace(/^\[(?!\[)|(?<!\])\]$/g, '').split(',')) {
      const ref = v.replace(/^\s*["']?\[\[|\]\]["']?\s*$/g, '').replace(/^["']|["']$/g, '').trim();
      if (ref) refs.push({ ref, tipo: 'pertenece' });
    }
  }
  for (const [k, pref] of CODIGO) for (const v of lista(fm[k])) refs.push({ ref: `${pref}:${v}`, tipo: 'nombra' });
  // Marcas de lo importado (4.26.0) leídas del frontmatter completo al indexar, para no abrir el archivo en cada prompt.
  const marcas = C.marcasNota(t);
  return { id, titulo: String(titulo).slice(0, 200), tipo: String(tipo).slice(0, 40), nombre: fm.name || null, refs,
    importado: marcas.importado ? 1 : 0, duplica: marcas.duplica,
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
    // Columnas de las marcas de lo importado (4.27.0); una base anterior las recibe aquí y se llenan al releer.
    const cols = new Set(db.prepare('PRAGMA table_info(notas)').all().map((c) => c.name));
    if (!cols.has('importado')) db.exec('ALTER TABLE notas ADD COLUMN importado INTEGER');
    if (!cols.has('duplica')) db.exec('ALTER TABLE notas ADD COLUMN duplica TEXT');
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
  /** Solo las notas de esas rutas (las que existan), {ruta: fila}. */
  notasDe(a, rutas) {
    if (a.motor === 'json') return a.j.notas;
    const o = {};
    const q = a.db.prepare('SELECT * FROM notas WHERE ruta = ?');
    for (const r of new Set(rutas)) { const f = q.get(r); if (f) o[r] = f; }
    return o;
  },
  guardarNota(a, ruta, n, st) {
    const fila = { ruta, id: n.id, nombre: n.nombre, titulo: n.titulo, tipo: n.tipo, mtime: st.mtimeMs, tam: st.size, huella: n.huella,
      importado: n.importado ? 1 : 0, duplica: n.duplica || null };
    if (a.motor === 'json') { a.j.notas[ruta] = fila; a.j.refs[ruta] = n.refs; return; }
    a.db.prepare('INSERT OR REPLACE INTO notas (ruta, id, nombre, titulo, tipo, mtime, tam, huella, importado, duplica) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(ruta, n.id, n.nombre, n.titulo, n.tipo, st.mtimeMs, st.size, n.huella, n.importado ? 1 : 0, n.duplica || null);
    a.db.prepare('DELETE FROM refs WHERE origen = ?').run(ruta);
    const ins = a.db.prepare('INSERT INTO refs VALUES (?,?,?)');
    for (const r of n.refs) ins.run(ruta, r.ref, r.tipo);
    try {
      a.db.prepare('DELETE FROM textos WHERE ruta = ?').run(ruta);
      a.db.prepare('INSERT INTO textos VALUES (?,?,?,?)').run(ruta, `${n.titulo} ${n.descripcion || ''} ${path.basename(ruta, '.md').replace(/[-_]+/g, ' ')}`,
        n.texto || '', ((preguntasDe() || {})[ruta] || {}).preguntas ? preguntasDe()[ruta].preguntas.join(' \n') : '');
    } catch (_) { /* sin FTS5 */ }
  },
  // Nodo sin archivo ni texto (los de código): no entra al texto completo, para que un prompt sin identificadores
  // dé exactamente lo mismo que antes.
  guardarNodo(a, ruta, n) {
    const fila = { ruta, id: n.id, nombre: null, titulo: n.titulo, tipo: n.tipo, mtime: 0, tam: 0, huella: n.tipo };
    if (a.motor === 'json') { a.j.notas[ruta] = fila; a.j.refs[ruta] = []; return; }
    a.db.prepare('INSERT OR REPLACE INTO notas (ruta, id, nombre, titulo, tipo, mtime, tam, huella, importado, duplica) VALUES (?,?,?,?,?,?,?,?,0,NULL)')
      .run(ruta, n.id, null, n.titulo, n.tipo, 0, 0, n.tipo);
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

// ------------------------------------------------------------------ temas (4.20.0)
/*
 * Los temas grandes del mapa de la consola (un cliente, el propio Personal OS, la universidad…) viven en
 * consola-layout.json. El grafo los toma de ahí para tener los mismos nodos que el usuario ve: si un tema ya
 * tiene su nota (estado/proyectos/<CLIENTE>.md), esa nota ES el nodo; si no, se crea un nodo de tema («tema:<id>»). Sus alias
 * resuelven los [[enlaces]] y los `proyecto:` que antes quedaban sin destino.
 */
function rutaLayout() {
  const cfg = C.config();
  const cands = [];
  if (cfg.consola_layout) cands.push(cfg.consola_layout);
  const args = ((cfg.servidor || {}).consola_args) || [];
  const i = Array.isArray(args) ? args.indexOf('--config-dir') : -1;
  if (i >= 0 && args[i + 1]) cands.push(path.join(args[i + 1], 'consola-layout.json'));
  const estado = C.stateDir();
  if (estado) cands.push(path.join(estado, 'config', 'consola-layout.json'), path.join(path.dirname(estado), 'config', 'consola-layout.json'));
  return cands.find((p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } }) || null;
}

/** [{id, titulo, parent, alias: [...]}] de los temas del layout del usuario ([] si no hay layout propio). */
function temasLayout() {
  const ruta = rutaLayout();
  const L = ruta ? C.leerJson(ruta, null) : null;
  if (!L || !Array.isArray(L.nodos)) return [];
  const temas = L.nodos.filter((n) => n && n.id && n.kind !== 'core').map((n) => {
    const full = String(n.full || n.label || n.id);
    return { id: String(n.id), titulo: full, parent: n.parent ? String(n.parent) : null,
      alias: [n.id, n.label, full, full.split(/\s+[·|—-]\s+/)[0]].filter(Boolean).map(String) };
  });
  const porId = new Map(temas.map((t) => [t.id, t]));
  for (const [k, v] of Object.entries(L.mapa_proyecto_a_nodo || {})) if (!k.startsWith('_') && porId.has(v)) porId.get(v).alias.push(k);
  for (const t of temas) t.alias = [...new Set(t.alias.map((x) => x.trim()).filter((x) => x.length >= 2))];
  return temas;
}

// ------------------------------------------------------------------ actualizar
/** Actualiza el grafo. Con presupuestoMs, se detiene a tiempo y deja `completo: false` (el testigo lo dirá). */
function actualizar({ completo = false, presupuestoMs = 0 } = {}) {
  const t0 = Date.now();
  const a = abrirAlmacen();
  try {
    // Si cambió lo que se extrae de cada nota (4.20.0: pertenencia a temas), se relee todo una vez. NUNCA con
    // presupuesto: el arranque de sesión (2,5 s) borraría el grafo y lo dejaría a medias en cada sesión. Esa
    // relectura la hace la pasada sin tope (servidor de la consola o `node cerebro-grafo.js`).
    if (!presupuestoMs && almacen.meta(a, 'version_lectura') !== VERSION_LECTURA) completo = true;
    if (completo) {
      if (a.motor === 'json') a.j = { notas: {}, refs: {}, aristas: [], meta: {} };
      else {
        a.db.exec('DELETE FROM notas; DELETE FROM refs; DELETE FROM aristas;');
        // El texto completo también: si no, las notas borradas antes de la reconstrucción quedaban para siempre
        // en la búsqueda rápida (sin fila en notas, nadie las vuelve a borrar).
        try { a.db.exec('DELETE FROM textos;'); } catch (_) { /* sin FTS5 */ }
      }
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
    if (!cortado) for (const ruta of Object.keys(previas)) if (!vivas.has(ruta) && !RE_NODO_SINTETICO.test(ruta)) { almacen.borrarNota(a, ruta); borradas++; }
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
    // Temas del mapa de la consola: su nota si ya existe (por id o nombre), si no un nodo de tema. Sus alias
    // se registran DESPUÉS de las notas, para no robarle una clave a una nota real.
    const temas = [];
    for (const t of temasLayout()) {
      let ruta = [t.id, ...t.alias].map((x) => porClave.get(clave(x))).find(Boolean) || null;
      if (!ruta) {
        ruta = 'tema:' + t.id;
        const n = { id: t.id, nombre: null, titulo: t.titulo, tipo: 'tema', refs: [], huella: 'tema',
          texto: t.alias.join(' \n'), descripcion: t.alias.join(' · ') };
        almacen.guardarNota(a, ruta, n, { mtimeMs: 0, size: 0 });
        notas[ruta] = { ruta, id: t.id, titulo: t.titulo, tipo: 'tema', mtime: 0 };
      }
      temas.push({ ...t, ruta });
      for (const k of t.alias.map(clave)) if (!porClave.has(k)) porClave.set(k, ruta);
    }
    // Los nodos de tema que ya no están en el layout se quitan.
    for (const [ruta, n] of Object.entries(notas)) if (n.tipo === 'tema' && !temas.some((t) => t.ruta === ruta)) { almacen.borrarNota(a, ruta); delete notas[ruta]; }
    // Nodos de código (4.21.0): uno por cada `repo`/`objetos` distinto que nombre alguna nota (sin distinguir
    // mayúsculas; el nombre visible es la primera grafía en orden alfabético, para que no dependa del orden de
    // lectura). Los que ya nadie nombra se quitan.
    const todasRefs = almacen.refs(a);
    const codigo = new Map();
    for (const r of todasRefs) {
      if (r.tipo !== 'nombra') continue;
      const m = r.ref.match(/^(obj|repo):(.+)$/);
      if (!m) continue;
      const k = clave(r.ref);
      const c = codigo.get(k) || { pref: m[1], grafias: new Set() };
      c.grafias.add(m[2]);
      codigo.set(k, c);
    }
    const nodosCodigo = [];
    if (a.motor === 'sqlite') a.db.exec('BEGIN');
    for (const [k, c] of codigo) {
      const nombre = [...c.grafias].sort()[0];
      const ruta = `${c.pref}:${nombre}`;
      const tipo = (CODIGO.find((x) => x[1] === c.pref) || [])[2];
      if (!notas[ruta]) {
        almacen.guardarNodo(a, ruta, { id: nombre, titulo: nombre, tipo });
        notas[ruta] = { ruta, id: nombre, titulo: nombre, tipo, mtime: 0 };
      }
      porClave.set(k, ruta);
      nodosCodigo.push({ ruta, nombre, tipo });
    }
    const vigentes = new Set(nodosCodigo.map((x) => x.ruta));
    for (const ruta of Object.keys(notas)) if (/^(?:obj|repo):/.test(ruta) && !vigentes.has(ruta)) { almacen.borrarNota(a, ruta); delete notas[ruta]; }
    if (a.motor === 'sqlite') a.db.exec('COMMIT');
    // Para detectar los identificadores en el prompt sin recorrer el grafo (notasParaPrompt).
    almacen.meta(a, 'codigo', JSON.stringify(nodosCodigo));
    const resolver = (ref) => porClave.get(clave(ref)) || null;
    const aristas = [];
    const rutaTema = new Map(temas.map((t) => [t.id, t.ruta]));
    for (const t of temas) if (t.parent && rutaTema.has(t.parent)) aristas.push({ origen: t.ruta, destino: rutaTema.get(t.parent), tipo: 'subtema' });
    almacen.meta(a, 'temas', JSON.stringify(temas.map((t) => ({ ruta: t.ruta, id: t.id, titulo: t.titulo, alias: t.alias }))));
    // Los enlaces a un día de la bitácora ([[2026-09-01]]) no tienen destino a propósito: la bitácora está fuera.
    const A_BITACORA = /^(?:bitacora\/)?\d{4}-\d{2}-\d{2}$|^(?:decisiones|riesgos|compromisos)-\d{4}-\d{2}-\d{2}$/i;
    let sinResolver = 0, aBitacora = 0;
    for (const r of todasRefs) {
      const d = resolver(r.ref);
      if (d && d !== r.origen) aristas.push({ origen: r.origen, destino: d, tipo: r.tipo });
      else if (!d) { if (A_BITACORA.test(r.ref.trim())) aBitacora++; else sinResolver++; }
    }
    almacen.reemplazarAristas(a, aristas);
    const ahora = new Date().toISOString();
    almacen.meta(a, 'actualizado', ahora);
    almacen.meta(a, 'completo', cortado ? '0' : '1');
    if (!cortado && completo) almacen.meta(a, 'version_lectura', VERSION_LECTURA);
    const r = { motor: a.motor, notas: Object.keys(notas).length, aristas: aristas.length, leidas, cambiadas, borradas, errores,
      codigo: nodosCodigo.length, sin_resolver: sinResolver, a_bitacora: aBitacora, completo: !cortado, ms: Date.now() - t0, actualizado: ahora };
    almacen.meta(a, 'resumen', JSON.stringify(r));
    return r;
  } finally { almacen.cerrar(a); }
}

// ------------------------------------------------------------------ consultar
/** Ruta de la nota para un ID, un nombre o una ruta. */
function buscarNota(a, q) {
  const n = norm(q);
  // Por ruta exacta (también un nodo sin archivo: tema:, obj:, repo:) sin cargar todas las notas: el hook de cada
  // prompt pasa por aquí una vez por tema y por objeto.
  const directas = almacen.notasDe(a, [q, n]);
  if (directas[q]) return q;
  if (directas[n]) return n;
  const notas = almacen.notas(a);
  const k = clave(q);
  for (const [ruta, x] of Object.entries(notas)) if ([x.id, x.nombre, path.basename(ruta)].filter(Boolean).some((v) => clave(v) === k)) return ruta;
  for (const [ruta, x] of Object.entries(notas)) if (clave(path.basename(ruta)).startsWith(k + ' ')) return ruta;
  return null;
}

/**
 * Vecinos a un salto. Ordena: primero «enlaza» sobre «menciona», y dentro de cada uno los que van en las dos
 * direcciones. Los hechos destilados (tipo hecho) se omiten salvo conHechos, para que no tapen las notas vivas.
 */
function vecinos(q, { tope = 12, conHechos = false, reciente = false } = {}) {
  const a = abrirAlmacen();
  try {
    const ruta = buscarNota(a, q);
    if (!ruta) return { nota: null, vecinos: [] };
    // De un nodo de código, lo que importa son justamente los hechos que lo nombran.
    if (/^(?:obj|repo):/.test(ruta)) conHechos = true;
    const m = new Map();
    for (const x of almacen.aristas(a, ruta)) {
      const otro = x.origen === ruta ? x.destino : x.origen;
      const v = m.get(otro) || { ruta: otro, peso: 0, tipos: new Set(), sentido: new Set() };
      v.peso += ({ enlaza: 3, pertenece: 3, nombra: 3, subtema: 2 })[x.tipo] || 1;
      v.tipos.add(x.tipo); v.sentido.add(x.origen === ruta ? 'sale' : 'entra');
      m.set(otro, v);
    }
    const notas = almacen.notasDe(a, [ruta, ...m.keys()]);
    const lista = [...m.values()]
      .filter((v) => notas[v.ruta] && (conHechos || notas[v.ruta].tipo !== 'hecho'))
      .map((v) => ({ ruta: v.ruta, id: notas[v.ruta].id, titulo: notas[v.ruta].titulo, tipo: notas[v.ruta].tipo,
        relacion: [...v.tipos].join('+'), sentido: [...v.sentido].join('+'), peso: v.peso + (v.sentido.size > 1 ? 2 : 0),
        mtime: Number(notas[v.ruta].mtime) || 0, marcas: /^(?:obj|repo|tema):/.test(v.ruta) ? {} : marcasFila(notas[v.ruta], v.ruta) }))
      // Lo importado de otra herramienta (importado:) va después de lo propio: con una carpeta recién migrada, su fecha
      // reciente lo ponía delante de las notas vivas (4.26.0).
      // A igual peso, lo más reciente primero: un tema con 80 notas debe mostrar lo vivo, no lo alfabético.
      .sort((x, y) => (x.marcas.importado ? 1 : 0) - (y.marcas.importado ? 1 : 0) || (reciente ? y.mtime - x.mtime : 0) || y.peso - x.peso || y.mtime - x.mtime || String(x.titulo).localeCompare(String(y.titulo)));
    const idsVecinos = new Set(lista.map((x) => x.id).filter(Boolean));
    const sinDuplicadas = lista.filter((x) => !(x.marcas.duplica && idsVecinos.has(x.marcas.duplica)));
    return { nota: { ruta, id: notas[ruta].id, titulo: notas[ruta].titulo }, total: sinDuplicadas.length, vecinos: sinDuplicadas.slice(0, tope) };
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
/** Marcas de lo importado desde la fila del índice (4.27.0); si la fila es de una base vieja sin las columnas, del archivo. */
function marcasFila(fila, ruta) {
  if (fila && fila.importado !== undefined && fila.importado !== null) {
    return { importado: !!fila.importado, duplica: fila.duplica || null, id: fila.id || null };
  }
  return C.marcasArchivo(ruta);
}
const PESO_RUTA = [[/\/(MEMORY|HANDOFF|tablero)\.md$|\/handoff\/|\/estado\/(decisiones|riesgos|compromisos)\.md$/i, 0.3],
  [/\/(decisiones|alcances|riesgos|compromisos|normativas|requerimientos)\//i, 1.3], [/\/memory\//i, 1.3], [/\/(hechos|conocimiento)\//i, 1.15]];
function relevantes(texto, { tope = 5, minTerminos = 2 } = {}) {
  const palabras = [...new Set(C.sinTildes(String(texto)).split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 4 && !VACIAS.has(w)))].slice(0, 24);
  const ids = [...new Set((String(texto).match(RE_ID) || []))];
  if (palabras.length + ids.length < minTerminos) return [];
  const a = abrirAlmacen();
  try {
    if (a.motor !== 'sqlite') return [];
    // Prefijo para las formas de una misma palabra (reporto → reporte); los IDs, exactos.
    const q = [...palabras.map((w) => `"${w.slice(0, Math.max(4, w.length - 2))}"*`), ...ids.map((x) => `"${x}"`)].join(' OR ');
    let filas = [];
    try {
      filas = a.db.prepare('SELECT ruta, bm25(textos, 0, 3.0, 1.0, 2.0) AS s FROM textos WHERE textos MATCH ? ORDER BY s LIMIT 40').all(q);
    } catch (_) { return []; }
    const notas = almacen.notasDe(a, filas.map((f) => f.ruta));
    const pesoImp = C.pesoImportadas();
    const lista = filas.map((f) => {
      const peso = (PESO_RUTA.find(([re]) => re.test(f.ruta)) || [null, 1])[1];
      const n = notas[f.ruta] || {};
      const marcas = marcasFila(notas[f.ruta], f.ruta);   // `importado` pesa menos; `duplica` se omite si su original salió (4.26.0)
      return { ruta: f.ruta, id: n.id || marcas.id || null, titulo: n.titulo || path.basename(f.ruta, '.md'),
        puntaje: -f.s * peso * (marcas.importado ? pesoImp : 1), duplica: marcas.duplica };
    }).sort((x, y) => y.puntaje - x.puntaje);
    const idsSalidos = new Set(lista.map((x) => x.id).filter(Boolean));
    return lista.filter((x) => !(x.duplica && idsSalidos.has(x.duplica))).slice(0, tope);
  } finally { almacen.cerrar(a); }
}

/** Temas del mapa nombrados en el texto (por id, nombre o alias, palabra completa y sin tildes). */
function temasEn(texto) {
  const a = abrirAlmacen();
  let temas = [];
  try { temas = JSON.parse(almacen.meta(a, 'temas') || '[]'); } catch (_) { temas = []; } finally { almacen.cerrar(a); }
  const t = ' ' + C.sinTildes(String(texto)).replace(/[^a-z0-9ñ]+/g, ' ') + ' ';
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return temas.filter((x) => x.alias.some((al) => {
    const k = C.sinTildes(al).replace(/[^a-z0-9ñ]+/g, ' ').trim();
    return k.length >= 3 && new RegExp(` ${esc(k)} `).test(t);
  }));
}

/**
 * Repos y objetos de código conocidos que el texto nombra (4.21.0), en el orden en que aparecen. Coincidencia
 * exacta del identificador sin distinguir mayúsculas ni tildes: no vale como parte de otro identificador más largo
 * (letra, dígito o «_» pegados a cualquiera de los dos lados). Los identificadores de menos de 4 caracteres no se
 * buscan: con «api» o «web» casi cualquier prompt dispararía su nodo.
 */
function codigoEn(texto) {
  const a = abrirAlmacen();
  let nodos = [];
  try { nodos = JSON.parse(almacen.meta(a, 'codigo') || '[]'); } catch (_) { nodos = []; } finally { almacen.cerrar(a); }
  if (!nodos.length) return [];
  const t = C.sinTildes(String(texto));
  const pegado = (c) => !!c && /[a-z0-9_ñ]/.test(c);
  const hallados = [];
  for (const x of nodos) {
    const k = C.sinTildes(x.nombre);
    if (k.length < 4) continue;
    for (let i = t.indexOf(k); i >= 0; i = t.indexOf(k, i + 1)) {
      if (!pegado(t[i - 1]) && !pegado(t[i + k.length])) { hallados.push({ ...x, pos: i, largo: k.length }); break; }
    }
  }
  // Si uno está dentro de otro hallado en el mismo lugar (un archivo dentro de su ruta), queda el más largo.
  return hallados
    .filter((x) => !hallados.some((y) => y !== x && y.largo > x.largo && y.pos <= x.pos && x.pos + x.largo <= y.pos + y.largo))
    .sort((x, y) => x.pos - y.pos);
}

/**
 * Bloque para el hook de cada prompt. Un comando con argumentos («/retomar personal os») busca con sus
 * argumentos. Si el texto nombra un repo u objeto de código conocido (4.21.0), primero trae su nodo y las notas
 * que lo nombran; si nombra un tema del mapa, trae el nodo del tema y sus conexiones más fuertes y recientes
 * (4.20.0), y lo completa con la búsqueda de texto. '' si no hay nada que aportar.
 */
function notasParaPrompt(prompt, { tope = 4, maxCaracteres = 1800 } = {}) {
  let p = String(prompt || '').trim();
  if (!p || p.startsWith('<')) return '';
  if (p.startsWith('/')) p = p.replace(/^\/\S+\s*/, '').trim();   // el comando no es tema; sus argumentos sí
  if (!p) return '';
  const codigo = codigoEn(p);
  const temas = temasEn(p);
  if (!codigo.length && !temas.length && p.split(/\s+/).length < 5 && !String(prompt).trim().startsWith('/')) return '';
  const L = [];
  const vistas = new Set();
  const nombre = (x) => (x.id && !String(x.titulo).startsWith(x.id) ? `${x.id} · ` : '') + String(x.titulo).slice(0, 90);
  const cabe = (linea) => L.join('\n').length + linea.length <= maxCaracteres;
  for (const c of codigo.slice(0, 2)) {
    const v = vecinos(c.ruta, { tope: tope + 1, reciente: true });
    if (!v.nota) continue;
    vistas.add(c.ruta);
    const nuevos = v.vecinos.filter((x) => !vistas.has(x.ruta) && !RE_NODO_SINTETICO.test(x.ruta));
    if (!nuevos.length) continue;
    const cab = `🧠 ${c.tipo === 'repo' ? 'Repo' : 'Objeto de código'} «${c.nombre}» en el cerebro (${v.total} nota(s) lo nombran; las más recientes):`;
    if (!cabe(cab)) break;
    L.push(cab);
    for (const x of nuevos) { const l = `- ${nombre(x)} — ${x.ruta}`; if (!cabe(l)) break; L.push(l); vistas.add(x.ruta); }
  }
  const deCodigo = new Set(vistas);
  for (const t of temas.slice(0, 2)) {
    // Del tema, lo vivo: todas sus conexiones valen como pertenencia; se muestran las más recientes.
    const v = vecinos(t.ruta, { tope: tope + 1, reciente: true });
    if (!v.nota) continue;
    vistas.add(t.ruta);
    const cab = `🧠 Tema «${t.titulo}» en el cerebro (${v.total} conexiones; las más fuertes y recientes):` +
      (t.ruta.startsWith('tema:') ? '' : ` nodo ${t.ruta}`);
    if (!cabe(cab)) break;
    L.push(cab);
    // Sin repetir lo que ya trajo el código, y sin listar nodos de código (no son notas que se puedan leer).
    for (const x of v.vecinos.filter((y) => !deCodigo.has(y.ruta) && !/^(?:obj|repo):/.test(y.ruta))) {
      const l = `- ${nombre(x)} — ${x.ruta}`; if (!cabe(l)) break; L.push(l); vistas.add(x.ruta);
    }
  }
  // El nombre del tema entra a la búsqueda de texto: «/retomar personal os» deja una sola palabra útil, y las notas
  // del tema que no declaran `proyecto` (las decisiones del propio sistema) solo se encuentran así.
  const consulta = [p, ...temas.slice(0, 2).map((t) => t.titulo)].join(' ');
  const esComando = String(prompt).trim().startsWith('/');
  const r = relevantes(consulta, { tope: tope + vistas.size, minTerminos: esComando ? 1 : 2 }).filter((x) => !vistas.has(x.ruta)).slice(0, tope);
  if (r.length) {
    const cab = '🧠 Notas del cerebro que pueden servir (búsqueda rápida por texto; léelas si el tema lo pide, y para buscar a fondo os-buscar con --significado):';
    if (cabe(cab)) {
      L.push(cab);
      for (const x of r) { const l = `- ${nombre(x)} — ${x.ruta}`; if (!cabe(l)) break; L.push(l); }
    }
  }
  return L.length ? L.join('\n') : '';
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

// leerNota y SALTAR también los usa la sincronización con la nube (lib/cerebro-sync.js): mismas notas, mismos enlaces.
module.exports = { actualizar, vecinos, testigo, fuentes, relevantes, notasParaPrompt, codigoEn, leerNota, SALTAR };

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
      console.log(`Grafo (${r.motor}): ${r.notas} notas (${r.codigo} de código) · ${r.aristas} aristas · leídas ${r.leidas}, cambiadas ${r.cambiadas}, borradas ${r.borradas}` +
        `${r.errores ? `, ${r.errores} ilegibles` : ''} · ${r.sin_resolver} enlaces rotos (+${r.a_bitacora} a la bitácora, fuera a propósito) · ${r.ms} ms${r.completo ? '' : ' · A MEDIAS'}`);
    }
  } catch (e) {
    console.error(`cerebro-grafo: ${e && e.message}`);
    process.exit(1);
  }
}
