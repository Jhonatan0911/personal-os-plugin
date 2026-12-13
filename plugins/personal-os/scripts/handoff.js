#!/usr/bin/env node
/*
 * Personal OS — índice de frentes del handoff (modo multi-frente).
 *
 * Una raíz multi-frente es una carpeta donde varias pestañas de Claude Code trabajan temas distintos
 * a la vez (tu carpeta de estado, tu home, un monorepo…). Ahí:
 *   · cada frente vive en `handoff/<slug>.md` (lo escribe la skill checkpoint);
 *   · la fuente del índice es `handoff/_indice.json`;
 *   · `HANDOFF.md` de la raíz es SOLO el índice y se regenera desde el JSON bajo un candado
 *     (`handoff/.lock`) con escritura atómica, para que dos checkpoints simultáneos no se pisen.
 * Si alguien edita `HANDOFF.md` a mano, el cambio no se pierde: se guarda en `handoff/_entrada/`
 * antes de regenerar y se avisa.
 *
 * La raíz se pasa con --root <ruta>; si no se pasa, es el directorio actual.
 *
 * Uso:
 *   node handoff.js init   [--root R]                     # convierte la raíz en multi-frente
 *   node handoff.js list   [--root R] [--json] [--todos]
 *   node handoff.js match  [--root R] "<texto con claves de issue o temas>"
 *   node handoff.js set    [--root R] --slug S [--titulo T] [--ambito laboral|personal|<otro>]
 *                          [--etiquetas "A,B"] [--estado E] [--siguiente X]
 *                          [--cerrado [AAAA-MM-DD] | --abierto]
 *   node handoff.js render [--root R]
 *   node handoff.js espejo [--root R] [--slug S]          # copia el handoff al cerebro (5.3.0)
 *   node handoff.js elegir [--root R] [--slug S] [--json] # ¿local o espejo? solo lee (5.3.0)
 *
 * Espejo en el cerebro (5.3.0): el HANDOFF vive en la raíz del proyecto, que no viaja entre equipos. `espejo` deja
 * una copia en <estado>/handoffs/<clave>.md (modo simple) o <estado>/handoffs/<clave>/<frente>.md (multi-frente),
 * con frontmatter ruta_origen, equipo, actualizado (ISO con zona) y frente; como queda dentro del estado, la
 * sincronización con la nube la lleva al otro equipo y al celular. La clave sale de la ruta del proyecto (sin la
 * unidad ni el home, minúsculas, solo letras, números y guiones); el home del usuario es «home».
 * `set` deja el espejo de su frente solo. `espejo` nunca pisa un espejo más nuevo con otro contenido (lo escribió
 * otro equipo después): avisa y sale 3. `elegir` compara y dice cuál leer; no escribe nada.
 * Código de salida: 0 ok · 2 uso incorrecto · 1 error de E/S (candado, JSON corrupto…).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// La hora sale de la zona configurada del Personal OS si existe; si no, la del sistema.
let comun = null;
try { comun = require('./lib/comun.js'); } catch (_) { comun = null; }

function args(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) o[k] = true; else { o[k] = v; i++; }
    } else o._.push(a);
  }
  return o;
}

const A = args(process.argv.slice(2));
const cmd = A._[0];
const ROOT = path.resolve(typeof A.root === 'string' ? A.root : process.cwd());
const DIR = path.join(ROOT, 'handoff');
const IDX = path.join(DIR, '_indice.json');
const MD = path.join(ROOT, 'HANDOFF.md');
const LOCK = path.join(DIR, '.lock');
const AMBITOS_BASE = ['laboral', 'personal'];

function ahora() {
  if (comun && typeof comun.ahora === 'function') {
    try { const a = comun.ahora(); return `${a.ymd} ${a.hm}`; } catch (_) { /* cae al sistema */ }
  }
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
const sha = s => crypto.createHash('sha1').update(s).digest('hex');

// Lanza en vez de process.exit: así el `finally` del candado siempre lo libera.
class ErrorUso extends Error {}
function fallar(msg) { throw new ErrorUso(msg); }

function writeAtomic(f, txt) {
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, txt, 'utf8');
  fs.renameSync(tmp, f);
}

function dormir(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function conCandado(fn) {
  fs.mkdirSync(DIR, { recursive: true });
  const t0 = Date.now();
  for (;;) {
    try { fs.mkdirSync(LOCK); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      // Un candado de más de 30 s es de un proceso que murió: se libera.
      try { if (Date.now() - fs.statSync(LOCK).mtimeMs > 30000) { fs.rmdirSync(LOCK); continue; } } catch (_) {}
      if (Date.now() - t0 > 15000) throw new Error('No se obtuvo el candado de handoff/.lock en 15 s');
      dormir(150);
    }
  }
  try { return fn(); } finally { try { fs.rmdirSync(LOCK); } catch (_) {} }
}

function leer() {
  if (!fs.existsSync(IDX)) return { frentes: [], md_sha: null };
  let t = fs.readFileSync(IDX, 'utf8');
  if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1);
  const ix = JSON.parse(t);
  if (!Array.isArray(ix.frentes)) ix.frentes = [];
  return ix;
}

const esc = s => String(s || '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

function fila(f) {
  return `| [${esc(f.titulo)}](handoff/${f.slug}.md) | ${esc(f.actualizado)} | ${esc(f.estado)} | ${esc(f.siguiente)} |`;
}

function ambitos(ix) {
  const otros = [...new Set(ix.frentes.map(f => f.ambito).filter(a => a && !AMBITOS_BASE.includes(a)))].sort();
  return [...AMBITOS_BASE, ...otros];
}

const capital = s => s.charAt(0).toUpperCase() + s.slice(1);

function render(ix) {
  const orden = (a, b) => String(b.actualizado).localeCompare(String(a.actualizado));
  const abiertos = amb => ix.frentes.filter(f => !f.cerrado && f.ambito === amb).sort(orden);
  const cab = '| Frente | Actualizado | Estado | Siguiente paso |\n|---|---|---|---|';
  const sec = (t, l) => `## ${t}\n${l.length ? cab + '\n' + l.map(fila).join('\n') : '_(ninguno)_'}\n`;
  const cerrados = ix.frentes.filter(f => f.cerrado).sort((a, b) => String(b.cerrado).localeCompare(String(a.cerrado)));
  return [
    '# HANDOFF — índice de frentes',
    '> Lo regenera `handoff.js` en cada checkpoint; **no se edita a mano** (se perdería). Cada frente vive en `handoff/<slug>.md`.',
    `> Retomar muestra este índice, pregunta de qué se va a hablar y solo entonces lee el frente. Actualizado: ${ahora()}`,
    '',
    ...ambitos(ix).map(a => sec(capital(a), abiertos(a))),
    '## Cerrados',
    cerrados.length ? '| Frente | Cerrado | Último estado |\n|---|---|---|\n' +
      cerrados.map(f => `| [${esc(f.titulo)}](handoff/${f.slug}.md) | ${esc(f.cerrado)} | ${esc(f.estado)} |`).join('\n') : '_(ninguno)_',
    ''
  ].join('\n');
}

// Si alguien editó HANDOFF.md a mano (o una pestaña con una skill vieja), se guarda antes de regenerar.
function guardarAjeno(ix) {
  if (!fs.existsSync(MD)) return null;
  const actual = fs.readFileSync(MD, 'utf8');
  if (!ix.md_sha || sha(actual) === ix.md_sha) return null;
  const dest = path.join(DIR, '_entrada');
  fs.mkdirSync(dest, { recursive: true });
  const f = path.join(dest, `HANDOFF-ajeno-${ahora().replace(/[: ]/g, '-')}.md`);
  fs.writeFileSync(f, actual, 'utf8');
  return f;
}

function regenerar(ix) {
  const ajeno = guardarAjeno(ix);
  const md = render(ix);
  ix.md_sha = sha(md);
  writeAtomic(IDX, JSON.stringify(ix, null, 2) + '\n');
  writeAtomic(MD, md);
  if (ajeno) console.log(`AVISO: HANDOFF.md tenía cambios hechos fuera del índice; se guardaron en ${ajeno}. Pásalos a su frente.`);
}

function lista(ix, todos) {
  const vis = ix.frentes.filter(f => todos || !f.cerrado);
  for (const amb of ambitos(ix)) {
    const l = vis.filter(f => f.ambito === amb).sort((a, b) => String(b.actualizado).localeCompare(String(a.actualizado)));
    if (!l.length) continue;
    console.log(`\n${amb.toUpperCase()}`);
    for (const f of l) {
      console.log(`- ${f.slug} · ${f.titulo} · ${f.actualizado}${f.cerrado ? ' · CERRADO ' + f.cerrado : ''}` +
        `\n    siguiente: ${f.siguiente || '—'}\n    etiquetas: ${(f.etiquetas || []).join(', ')}`);
    }
  }
}

function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

// ---------------------------------------------------------------------------------- espejo en el cerebro (5.3.0)
const os = require('os');

function zonaCfg() { try { return comun && comun.zona ? comun.zona() : null; } catch (_) { return null; } }
/** Minutos que la zona configurada (o la del sistema) va por delante de UTC en el instante d. */
function desfaseMin(d) {
  const tz = zonaCfg();
  if (!tz) return -d.getTimezoneOffset();
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(d)) p[x.type] = x.value;
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}
/** 2026-12-12T15:04:05-05:00 en la zona configurada. */
function isoConZona(d = new Date()) {
  const m = desfaseMin(d), p = n => String(n).padStart(2, '0');
  const l = new Date(d.getTime() + m * 60000);
  const sig = m < 0 ? '-' : '+', a = Math.abs(m);
  return `${l.getUTCFullYear()}-${p(l.getUTCMonth() + 1)}-${p(l.getUTCDate())}T${p(l.getUTCHours())}:${p(l.getUTCMinutes())}:${p(l.getUTCSeconds())}${sig}${p(Math.floor(a / 60))}:${p(a % 60)}`;
}

/** Clave estable de una raíz: sin unidad ni home, minúsculas, letras/números/guiones. El home mismo = «home». */
function claveRaiz(root) {
  const r = path.resolve(root), h = path.resolve(os.homedir());
  if (r.toLowerCase() === h.toLowerCase()) return 'home';
  let rel = r.toLowerCase().startsWith(h.toLowerCase() + path.sep) ? r.slice(h.length + 1) : r.replace(/^[A-Za-z]:/, '');
  const k = norm(rel).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120).replace(/-+$/, '');
  return k || 'raiz';
}

// Ojo: aquí --estado es el texto de estado del frente (set), no la carpeta; por eso no se usa comun.stateDir().
function dirEstado() {
  try { const s = comun && comun.config ? comun.config().stateDir : null; return s ? path.resolve(s) : null; } catch (_) { return null; }
}

const quitarFm = t => String(t || '').replace(/^﻿/, '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
const igualCuerpo = (a, b) => quitarFm(a).replace(/\r\n/g, '\n').trim() === quitarFm(b).replace(/\r\n/g, '\n').trim();
function fmDe(t) {
  const m = String(t || '').replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const o = {};
  if (m) for (const l of m[1].split(/\r?\n/)) { const x = l.match(/^([a-z_]+):\s*"?(.*?)"?\s*$/i); if (x) o[x[1]] = x[2]; }
  return o;
}

/** Rutas del handoff local y de su espejo para la raíz y el frente (slug) dados. */
function rutasEspejo(slug) {
  const multi = fs.existsSync(IDX);
  if (multi && !slug) fallar('Raíz multi-frente: indica --slug <frente>');
  if (slug && !SLUG_OK.test(slug)) fallar('--slug debe ser kebab-case: minúsculas, números y guiones (máx. 80)');
  const est = dirEstado();
  const clave = claveRaiz(ROOT);
  const local = multi ? path.join(DIR, `${slug}.md`) : MD;
  const espejo = est ? (multi ? path.join(est, 'handoffs', clave, `${slug}.md`) : path.join(est, 'handoffs', `${clave}.md`)) : null;
  return { multi, clave, local, espejo, estado: est, frente: multi ? slug : null };
}

/** Escribe el espejo de un handoff. Devuelve { escrito, motivo, ruta }. Nunca pisa un espejo más nuevo y distinto. */
function escribirEspejo(slug) {
  const r = rutasEspejo(slug);
  if (!r.espejo) return { escrito: false, motivo: 'sin carpeta de estado del Personal OS (config.json → stateDir): no hay espejo' };
  if (!fs.existsSync(r.local)) return { escrito: false, motivo: `no existe ${r.local}` };
  const cuerpo = fs.readFileSync(r.local, 'utf8').replace(/^﻿/, '');
  const mLocal = fs.statSync(r.local).mtimeMs;
  if (fs.existsSync(r.espejo)) {
    const previo = fs.readFileSync(r.espejo, 'utf8');
    if (igualCuerpo(previo, cuerpo)) return { escrito: false, motivo: 'el espejo ya tenía este contenido', ruta: r.espejo };
    const fm = fmDe(previo), t = Date.parse(fm.actualizado || '');
    if (Number.isFinite(t) && t > mLocal + 1000) {
      return { escrito: false, conflicto: true, ruta: r.espejo,
        motivo: `el espejo es más nuevo (${fm.actualizado}, escrito en ${fm.equipo || '?'}) y dice otra cosa: no se pisa. Léelo con «elegir», une lo que falte en el handoff local y vuelve a correr espejo` };
    }
  }
  const fm = ['---', `ruta_origen: "${ROOT.replace(/\\/g, '/')}"`, `equipo: "${os.hostname()}"`, `actualizado: "${isoConZona()}"`];
  if (r.frente) fm.push(`frente: "${r.frente}"`);
  fm.push('---', '');
  fs.mkdirSync(path.dirname(r.espejo), { recursive: true });
  writeAtomic(r.espejo, fm.join('\n') + cuerpo);
  return { escrito: true, ruta: r.espejo };
}

/** ¿Qué leer al retomar? { usar: 'local'|'espejo'|'ninguno', motivo, local, espejo, equipo, actualizado }. Solo lee. */
function elegirFuente(slug) {
  const r = rutasEspejo(slug);
  const hayL = fs.existsSync(r.local), hayE = !!r.espejo && fs.existsSync(r.espejo);
  const base = { frente: r.frente, local: r.local, espejo: r.espejo };
  if (!hayE) return Object.assign(base, { usar: hayL ? 'local' : 'ninguno', motivo: hayL ? 'no hay espejo en el cerebro' : 'no hay handoff local ni espejo' });
  const txtE = fs.readFileSync(r.espejo, 'utf8'), fm = fmDe(txtE);
  Object.assign(base, { equipo: fm.equipo || '?', actualizado: fm.actualizado || '?' });
  const hora = (fm.actualizado || '').replace(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}).*$/, '$1 $2');
  const msgE = `retomado del cerebro, escrito en ${base.equipo} a las ${hora}`;
  if (!hayL) return Object.assign(base, { usar: 'espejo', motivo: `no hay handoff local: ${msgE}` });
  if (igualCuerpo(fs.readFileSync(r.local, 'utf8'), txtE)) return Object.assign(base, { usar: 'local', motivo: 'el local y el espejo dicen lo mismo' });
  const t = Date.parse(fm.actualizado || ''), mLocal = fs.statSync(r.local).mtimeMs;
  if (Number.isFinite(t) && t > mLocal + 1000) return Object.assign(base, { usar: 'espejo', motivo: `el espejo es más nuevo que el local: ${msgE}` });
  return Object.assign(base, { usar: 'local', motivo: 'el handoff local es el más nuevo (el espejo no lo pisa)' });
}

const SLUG_OK = /^[a-z0-9][a-z0-9-]{0,79}$/;

function main() {
  if (cmd === 'init') {
    conCandado(() => {
      const existia = fs.existsSync(IDX);
      const ix = leer();
      regenerar(ix);
      console.log(existia ? `ok · ya era multi-frente: ${ROOT}` : `ok · raíz multi-frente creada: ${ROOT}`);
    });
  } else if (cmd === 'list') {
    const ix = leer();
    if (A.json) console.log(JSON.stringify(ix.frentes.filter(f => A.todos || !f.cerrado), null, 2));
    else if (!ix.frentes.length) console.log('(sin frentes: no hay handoff/_indice.json o está vacío)');
    else lista(ix, A.todos);
  } else if (cmd === 'match') {
    const ix = leer();
    const txt = norm(A._.slice(1).join(' '));
    const res = ix.frentes.map(f => {
      const hits = [f.slug, f.titulo, ...(f.etiquetas || [])].filter(e => e && txt.includes(norm(e)));
      return { slug: f.slug, titulo: f.titulo, cerrado: f.cerrado || null, puntaje: hits.length, coincide: hits };
    }).filter(r => r.puntaje > 0).sort((a, b) => b.puntaje - a.puntaje);
    console.log(JSON.stringify(res, null, 2));
  } else if (cmd === 'set') {
    if (!A.slug || A.slug === true) fallar('Falta --slug');
    if (!SLUG_OK.test(A.slug)) fallar('--slug debe ser kebab-case: minúsculas, números y guiones (máx. 80)');
    conCandado(() => {
      const ix = leer();
      let f = ix.frentes.find(x => x.slug === A.slug);
      if (!f) {
        if (!A.titulo || A.titulo === true || !A.ambito || A.ambito === true) fallar('Frente nuevo: requiere --titulo y --ambito');
        f = { slug: A.slug, etiquetas: [] };
        ix.frentes.push(f);
      }
      if (typeof A.titulo === 'string') f.titulo = A.titulo;
      if (typeof A.ambito === 'string') {
        const amb = norm(A.ambito).trim();
        if (!/^[a-z0-9-]{1,30}$/.test(amb)) fallar('--ambito: una palabra (laboral, personal u otra propia)');
        f.ambito = amb;
      }
      if (typeof A.etiquetas === 'string') {
        f.etiquetas = [...new Set([...(f.etiquetas || []), ...A.etiquetas.split(',').map(s => s.trim()).filter(Boolean)])];
      }
      if (typeof A.estado === 'string') f.estado = A.estado;
      if (typeof A.siguiente === 'string') f.siguiente = A.siguiente;
      if (A.cerrado) f.cerrado = A.cerrado === true ? ahora().slice(0, 10) : A.cerrado;
      if (A.abierto) delete f.cerrado;
      f.actualizado = ahora();
      if (!fs.existsSync(path.join(DIR, `${f.slug}.md`))) console.log(`AVISO: no existe handoff/${f.slug}.md; créalo.`);
      regenerar(ix);
      console.log(`ok · ${f.slug} · ${f.actualizado}`);
    });
    // Espejo del frente en el cerebro (5.3.0): fuera del candado y sin tumbar el set si falla.
    try {
      const e = escribirEspejo(A.slug);
      console.log(e.escrito ? `espejo · ${e.ruta}` : `${e.conflicto ? 'AVISO' : 'espejo'}: ${e.motivo}`);
    } catch (e) { console.log(`AVISO: no se pudo escribir el espejo en el cerebro: ${e.message}`); }
  } else if (cmd === 'render') {
    conCandado(() => { regenerar(leer()); console.log('ok'); });
  } else if (cmd === 'espejo') {
    const e = escribirEspejo(typeof A.slug === 'string' ? A.slug : null);
    console.log(e.escrito ? `ok · espejo en ${e.ruta}` : `${e.conflicto ? 'AVISO' : 'sin cambios'}: ${e.motivo}`);
    if (e.conflicto) process.exitCode = 3;
  } else if (cmd === 'elegir') {
    let slugs = [typeof A.slug === 'string' ? A.slug : null];
    if (fs.existsSync(IDX) && !slugs[0]) {
      const est = dirEstado();
      const enEspejo = est ? (() => { try { return fs.readdirSync(path.join(est, 'handoffs', claveRaiz(ROOT))).filter(n => /\.md$/i.test(n) && !/\.conflicto-/i.test(n)).map(n => n.slice(0, -3)); } catch (_) { return []; } })() : [];
      slugs = [...new Set([...leer().frentes.filter(f => !f.cerrado).map(f => f.slug), ...enEspejo])].filter(s => SLUG_OK.test(s));
    }
    const res = slugs.map(s => elegirFuente(s));
    if (A.json) console.log(JSON.stringify(!fs.existsSync(IDX) || A.slug ? res[0] : res, null, 2));
    else for (const x of res) console.log(`${x.frente ? x.frente + ' · ' : ''}usar ${x.usar.toUpperCase()}: ${x.motivo}\n    leer: ${x.usar === 'espejo' ? x.espejo : x.usar === 'local' ? x.local : '—'}`);
  } else {
    fallar('Comandos: init | list | match | set | render | espejo | elegir (ver la cabecera del archivo)');
  }
}

try { main(); } catch (e) {
  if (e instanceof ErrorUso) { console.error(e.message); process.exit(2); }
  console.error(`handoff.js: ${e && e.message ? e.message : e}`);
  process.exit(1);
}
