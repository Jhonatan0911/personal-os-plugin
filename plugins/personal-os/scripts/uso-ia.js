#!/usr/bin/env node
/**
 * uso-ia.js — la pestaña «Uso de IA» de la consola: cuántos tokens se gastan por semana, en qué ámbito
 * (laboral, personal o mixto), qué sesiones pesan más, cuánto aporta el propio Personal OS y cómo va el límite del plan.
 *
 * Fuente: los registros que Claude Code deja en ~/.claude/projects/**\/*.jsonl (cada respuesta trae su `usage`).
 * Son gigas, así que se indexan una vez en <os-home>/_uso/indice.json y después solo se lee lo que se agregó a cada
 * archivo (los registros solo crecen). El límite del plan no está en esos registros: lo guarda uso-limites.js, que
 * envuelve la línea de estado (único lugar donde Claude Code lo entrega).
 *
 * Ámbito de una sesión: el de su carpeta (config.json → ambitos.carpetas, el mismo del resto del OS). Lo que cae en
 * «central» se clasifica por tema con config.json → uso.temas.{laboral,personal} sobre el título y los primeros
 * prompts; si no gana ninguno con claridad, queda «mixto».
 *
 * Costo del Personal OS (estimado, se dice así en la pestaña): lo fijo que va en cada petición de una sesión con el
 * OS activo (config.json → uso.fijos: CLAUDE.md global, reglas sin `paths`, núcleo…) más lo que inyectaron los hooks
 * y se volvió a leer en cada turno. Caracteres → tokens con 3,6 caracteres por token.
 *
 * Uso: node uso-ia.js [--semana AAAA-MM-DD] [--reindexar]
 */
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const C = require('./lib/comun.js');

const RAIZ = path.join(os.homedir(), '.claude', 'projects');
const DIR = path.join(C.OS_HOME, '_uso');
const INDICE = path.join(DIR, 'indice.json');
const LIMITES = path.join(DIR, 'limites.json');
const CPT = 3.6;                       // caracteres por token (aprox., español)
const VERSION = 2;                     // 2 (5.0.0): cada sesión guarda su `entrada` (cli / sdk-cli); obliga a reindexar

const cfg = () => C.config() || {};
const ZONA = () => cfg().zonaHoraria || 'America/Bogota';
const dia = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: ZONA() });   // CO-019: el día del usuario
const masDias = (d, n) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
const lunes = (d) => { const [y, m, dd] = d.split('-').map(Number); const w = new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); return masDias(d, -((w + 6) % 7)); };

function leerIndice() {
  const j = C.leerJson(INDICE, null);
  return j && j.version === VERSION ? j : { version: VERSION, archivos: {}, sesiones: {} };
}
function guardarIndice(ix) {
  fs.mkdirSync(DIR, { recursive: true });
  const tmp = INDICE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(ix)); fs.renameSync(tmp, INDICE);
}

function listar(dir, out = []) {
  let ns; try { ns = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
  for (const n of ns) { const p = path.join(dir, n.name); if (n.isDirectory()) listar(p, out); else if (n.name.endsWith('.jsonl')) out.push(p); }
  return out;
}

const vacio = () => ({ in: 0, out: 0, cw: 0, cr: 0, req: 0, hook: 0 });
function procesar(ix, estado, j) {
  const sid = j.sessionId; if (!sid) return;
  const s = ix.sesiones[sid] = ix.sesiones[sid] || { cwd: null, inicio: null, fin: null, titulo: '', textos: [], dias: {}, costo: 0, os: false };
  if (!s.cwd && j.cwd) s.cwd = j.cwd;
  // Cómo nació la sesión: «cli» = la abrió el usuario; «sdk-cli» = un `claude -p` automático (el bot de Telegram, el barrido
  // de correo, las preguntas del cerebro). Las automáticas se separan al medir el ahorro (linea-base, --sin-auto).
  if (!s.entrada && j.entrypoint && !j.isSidechain) s.entrada = String(j.entrypoint);
  if (j.type === 'ai-title' && j.aiTitle) s.titulo = String(j.aiTitle).slice(0, 120);
  if (j.type === 'cost-state' && typeof j.totalCostUSD === 'number') s.costo = Math.max(s.costo, j.totalCostUSD);
  if (j.isCompactSummary) estado.hook = 0;
  if (j.type === 'attachment' && j.attachment && /hook/i.test(j.attachment.type || '')) {
    const t = JSON.stringify(j.attachment.content || j.attachment.stdout || ''); estado.hook += t.length;
    if (!s.os && t.includes('PERSONAL OS')) s.os = true;
  }
  if (j.type === 'user' && !j.isSidechain && j.message && typeof j.message.content === 'string' && s.textos.length < 6) {
    const t = j.message.content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length > 3) s.textos.push(t.slice(0, 200));
  }
  const m = j.message, u = m && m.usage, ts = Date.parse(j.timestamp || '');
  if (!u || !m.id || !ts) return;
  const k = m.id + ':' + (j.requestId || '');
  if (estado.vistos.includes(k)) return;
  estado.vistos.push(k); if (estado.vistos.length > 80) estado.vistos.shift();
  const d = dia(ts), a = s.dias[d] = s.dias[d] || vacio();
  a.in += u.input_tokens || 0; a.out += u.output_tokens || 0; a.cw += u.cache_creation_input_tokens || 0; a.cr += u.cache_read_input_tokens || 0;
  a.req++; a.hook += estado.hook;
  if (!s.inicio || ts < s.inicio) s.inicio = ts; if (!s.fin || ts > s.fin) s.fin = ts;
}

let corriendo = null, progreso = { hechos: 0, total: 0 };
/** Lee solo lo nuevo de cada registro. Devuelve el índice. Una sola corrida a la vez. */
function actualizar(opts = {}) {
  if (corriendo) return corriendo;
  corriendo = (async () => {
    const ix = opts.reindexar ? { version: VERSION, archivos: {}, sesiones: {} } : leerIndice();
    const archivos = listar(RAIZ); progreso = { hechos: 0, total: archivos.length };
    let cambios = 0;
    for (const f of archivos) {
      progreso.hechos++;
      let st; try { st = fs.statSync(f); } catch (_) { continue; }
      const e = ix.archivos[f] = ix.archivos[f] || { offset: 0, hook: 0, vistos: [] };
      if (st.size < e.offset) Object.assign(e, { offset: 0, hook: 0, vistos: [] });   // archivo reescrito: se relee
      if (st.size === e.offset) continue;
      const fh = await fsp.open(f, 'r'); let pos = e.offset, resto = Buffer.alloc(0);
      try {
        const buf = Buffer.alloc(4 * 1024 * 1024);
        while (pos < st.size) {
          const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, st.size - pos), pos);
          if (!bytesRead) break; pos += bytesRead;
          let datos = Buffer.concat([resto, buf.subarray(0, bytesRead)]), ini = 0;
          for (let i = 0; i < datos.length; i++) {
            if (datos[i] !== 10) continue;
            const linea = datos.toString('utf8', ini, i); ini = i + 1;
            if (linea.length > 20) { try { procesar(ix, e, JSON.parse(linea)); } catch (_) { /* línea a medias o ajena */ } }
          }
          resto = Buffer.from(datos.subarray(ini));
        }
      } finally { await fh.close(); }
      e.offset = pos - resto.length; cambios++;   // la última línea incompleta se vuelve a leer la próxima vez
    }
    // Se guarda también sin cambios si aún no existe: con el historial vacío, el índice vacío es la marca de «ya leído»
    // (si no, la pestaña se quedaba esperando la primera lectura para siempre).
    if (cambios || !fs.existsSync(INDICE)) guardarIndice(ix);
    return ix;
  })().finally(() => { corriendo = null; });
  return corriendo;
}

// ------------------------------------------------------------------ clasificación y resumen
function ambitoDe(s) {
  const porCarpeta = s.cwd ? C.ambitoDeCarpeta(s.cwd) : 'central';
  if (porCarpeta === 'laboral') return { ambito: 'laboral', porTema: false };
  if (porCarpeta && porCarpeta !== 'central') return { ambito: 'personal', porTema: false };
  const temas = (cfg().uso || {}).temas || {}, texto = (s.titulo + ' ' + s.textos.join(' ')).toLowerCase();
  const cuenta = (l) => (l || []).reduce((n, p) => n + (texto.includes(String(p).toLowerCase()) ? 1 : 0), 0);
  const lab = cuenta(temas.laboral), per = cuenta(temas.personal);
  if (lab > per) return { ambito: 'laboral', porTema: true };
  if (per > lab) return { ambito: 'personal', porTema: true };
  return { ambito: 'mixto', porTema: true };
}
function bytesFijos() {
  const lista = (cfg().uso || {}).fijos || ['~/.claude/CLAUDE.md', '~/.claude/rules/**sin-paths'];
  let b = 0;
  for (const r of lista) {
    const ruta = String(r).replace(/^~(?=$|[\\/])/, os.homedir());
    if (ruta.endsWith('**sin-paths')) {
      // reglas que se cargan siempre: las que no declaran `paths:` en su frontmatter
      for (const f of (function rec(d, o = []) { let ns; try { ns = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return o; } for (const n of ns) { const p = path.join(d, n.name); if (n.isDirectory()) rec(p, o); else if (n.name.endsWith('.md')) o.push(p); } return o; })(ruta.replace(/[\\/]\*\*sin-paths$/, ''))) {
        const t = C.leerTexto(f, ''); if (!/^---[\s\S]*?\npaths:/m.test(t.slice(0, 400))) b += Buffer.byteLength(t);
      }
    } else { try { b += fs.statSync(ruta).size; } catch (_) { /* no existe: no suma */ } }
  }
  return b;
}
function limites() {
  const t = C.leerJson(path.join(DIR, 'linea-estado.json'), null);
  const testigo = t ? { ultima: t.ultima, trae: Boolean(t.trae), version: t.version || null } : null;
  const l = C.leerJson(LIMITES, null); if (!l || !l.rate_limits) return testigo ? { semanal: null, cincoHoras: null, leido: null, testigo } : null;
  const ahora = Date.now() / 1000, v = (w) => (w && typeof w.used_percentage === 'number' && (!w.resets_at || w.resets_at > ahora)) ? { pct: w.used_percentage, reinicia: w.resets_at ? w.resets_at * 1000 : null } : null;
  return { semanal: v(l.rate_limits.seven_day), cincoHoras: v(l.rate_limits.five_hour), leido: l.leido || null, testigo };
}

/** Resumen de una semana (lunes a domingo, en la zona del usuario). */
function resumen(ix, semana) {
  const hoy = dia(Date.now()), ini = lunes(semana || hoy), fin = masDias(ini, 6);
  const dias = Array.from({ length: 7 }, (_, i) => masDias(ini, i));
  const porDia = Object.fromEntries(dias.map((d) => [d, { dia: d, laboral: 0, personal: 0, mixto: 0 }]));
  const amb = { laboral: vacio(), personal: vacio(), mixto: vacio() }, tot = vacio(), filas = [], semanas = new Set();
  const fijoTok = bytesFijos() / CPT; let osTok = 0, osFijo = 0, osHook = 0, conOS = 0, sinOS = 0, costo = 0;
  for (const [sid, s] of Object.entries(ix.sesiones)) {
    for (const d of Object.keys(s.dias)) semanas.add(lunes(d));
    const enSemana = Object.entries(s.dias).filter(([d]) => d >= ini && d <= fin); if (!enSemana.length) continue;
    const { ambito, porTema } = ambitoDe(s), suma = vacio();
    for (const [d, a] of enSemana) {
      for (const k of Object.keys(suma)) { suma[k] += a[k]; tot[k] += a[k]; amb[ambito][k] += a[k]; }
      porDia[d][ambito] += a.in + a.out + a.cw + a.cr;
      if (s.os) { osFijo += a.req * fijoTok; osHook += a.hook / CPT; }
    }
    s.os ? conOS++ : sinOS++;
    const totS = suma.in + suma.out + suma.cw + suma.cr, todoS = Object.values(s.dias).reduce((n, a) => n + a.in + a.out + a.cw + a.cr, 0);
    const costoSem = s.costo && todoS ? s.costo * (totS / todoS) : 0; costo += costoSem;
    filas.push({ id: sid.slice(0, 8), titulo: s.titulo || (s.textos[0] || '').slice(0, 80) || '(sin título)', ambito, porTema, carpeta: s.cwd ? path.basename(s.cwd) : '', total: totS, nuevos: suma.in + suma.cw + suma.out, salida: suma.out, req: suma.req, costo: costoSem, os: s.os, fin: s.fin });
  }
  osTok = osFijo + osHook;
  const total = tot.in + tot.out + tot.cw + tot.cr;
  filas.sort((a, b) => b.total - a.total);
  const T = (a) => ({ total: a.in + a.out + a.cw + a.cr, entrada: a.in, salida: a.out, escrito: a.cw, releido: a.cr, peticiones: a.req });
  return {
    semana: { inicio: ini, fin, actual: ini === lunes(hoy) }, semanas: [...semanas].sort().reverse().slice(0, 12),
    totales: T(tot), costo, sesiones: filas.length,
    porAmbito: { laboral: T(amb.laboral), personal: T(amb.personal), mixto: T(amb.mixto) },
    porDia: dias.map((d) => porDia[d]),
    top: filas.slice(0, 15),
    os: { tokens: Math.round(osTok), fijo: Math.round(osFijo), hooks: Math.round(osHook), pct: total ? osTok / tot.cr * 100 : 0, fijoPorPeticion: Math.round(fijoTok), conOS, sinOS },
    limite: limites(),
  };
}

async function obtener(semana) {
  const ix = await actualizar();
  return { ok: true, ...resumen(ix, semana) };
}
const estadoIndexado = () => ({ indexando: Boolean(corriendo), progreso, indexado: fs.existsSync(INDICE) });

module.exports = { actualizar, resumen, obtener, estadoIndexado, lunes, dia };

if (require.main === module) {
  (async () => {
    const t0 = Date.now(), ix = await actualizar({ reindexar: process.argv.includes('--reindexar') });
    const r = resumen(ix, C.arg('--semana', null));
    const M = (n) => (n / 1e6).toFixed(1) + ' M';
    console.log(`Semana ${r.semana.inicio} a ${r.semana.fin} · ${r.sesiones} sesiones · ${M(r.totales.total)} tokens (re-leído ${M(r.totales.releido)}, salida ${M(r.totales.salida)}) · costo equiv. ${r.costo.toFixed(2)} USD`);
    for (const [k, a] of Object.entries(r.porAmbito)) console.log(`  ${k.padEnd(9)} ${M(a.total).padStart(9)}  (${r.totales.total ? (100 * a.total / r.totales.total).toFixed(0) : 0} %)`);
    console.log(`  Personal OS: ~${M(r.os.tokens)} (${r.os.pct.toFixed(1)} % de lo re-leído) · fijo ${r.os.fijoPorPeticion} tokens por petición · ${r.os.conOS} sesiones con OS, ${r.os.sinOS} sin`);
    console.log(`  Límite: ${r.limite && r.limite.semanal ? r.limite.semanal.pct + ' % semanal' : 'sin lectura (uso-limites.js no ha guardado nada)'}`);
    console.log(`  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  })();
}
