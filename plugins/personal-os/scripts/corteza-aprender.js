#!/usr/bin/env node
/**
 * corteza-aprender.js — la pestaña Aprendizaje de la consola: lee las lecciones que propuso el sueño y aplica
 * lo que el usuario decide sobre cada una. No borra nada.
 *
 *   aprender  → entra a la corteza con el nivel que propuso el sueño.
 *   criterio  → entra a la corteza con nivel: criterio (se pondera, no obliga).
 *   descartar → la propuesta pasa a _propuestas/_descartadas/ (si el patrón se repite, el sueño la vuelve a proponer).
 *
 * Cómo entra a la corteza (el mismo procedimiento de la curaduría manual):
 *   · Ajuste (propone: ajustar CO-0xx): la nota vigente se copia a _historial/<nombre>.<fecha>.md y se reescribe
 *     con la propuesta; conserva id, nombre de archivo, creado y procedencia, une las fuentes y queda
 *     estado: vigente + aprobada: <fecha>. La propuesta pasa a _propuestas/_originales/.
 *   · Nueva (propone: agregar): pasa a la carpeta de la corteza con estado: vigente + aprobada: <fecha>.
 *   · Las líneas de cita «> …» (trazabilidad de la curaduría) no pasan a la nota vigente.
 * Cada decisión queda además en _propuestas/_decisiones-<fecha>.json.
 *
 * Uso (también lo llama os-servidor.js):
 *   node corteza-aprender.js --listar
 *   node corteza-aprender.js --decidir '{"CO-148":"criterio"}' [--simular]
 *   node corteza-aprender.js ... --dir <carpeta de la corteza>   (pruebas)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const C = require('./lib/comun.js');

const DECISIONES = new Set(['aprender', 'criterio', 'descartar']);

/** La carpeta de la corteza: config.json → conocimiento.dir; si no existe, <estado>/conocimiento. */
function dirCorteza(forzada) {
  if (forzada) return path.resolve(forzada);
  const cfg = C.config() || {};
  const decl = cfg.conocimiento && cfg.conocimiento.dir ? path.resolve(String(cfg.conocimiento.dir).replace(/^~(?=$|[\\/])/, os.homedir())) : null;
  if (decl && fs.existsSync(decl)) return decl;
  const st = C.stateDir();
  const def = st ? path.join(st, 'conocimiento') : null;
  return def && fs.existsSync(def) ? def : null;
}

function partir(texto) {
  const t = String(texto).replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(t);
  if (!m) throw new Error('sin frontmatter');
  return { fm: m[1].split('\n'), cuerpo: m[2] };
}
const campo = (l, k) => { for (const x of l) if (x.startsWith(k + ':')) return x.slice(k.length + 1).trim(); return null; };
const sinComillas = (v) => (v || '').replace(/^"(.*)"$/, '$1');
function poner(l, k, v, despues) {
  const i = l.findIndex((x) => x.startsWith(k + ':'));
  if (i >= 0) { l[i] = `${k}: ${v}`; return l; }
  let pos = l.length;
  if (despues) { const j = l.findIndex((x) => x.startsWith(despues + ':')); if (j >= 0) pos = j + 1; }
  l.splice(pos, 0, `${k}: ${v}`); return l;
}
const quitar = (l, ...ks) => l.filter((x) => !ks.includes(x.split(':', 1)[0]));
function libre(destino) {
  if (!fs.existsSync(destino)) return destino;
  const ext = path.extname(destino), base = destino.slice(0, -ext.length);
  for (let n = 2; ; n++) { const alt = `${base}.${n}${ext}`; if (!fs.existsSync(alt)) return alt; }
}
const cuerpoLimpio = (c) => c.split('\n').filter((x) => !x.startsWith('> ')).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
const lista = (v) => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } };
const comoLista = (a) => '[' + a.map((x) => JSON.stringify(x)).join(', ') + ']';
const notasDe = (d) => { try { return fs.readdirSync(d).filter((n) => /^CO-\d+.*\.md$/i.test(n)).map((n) => path.join(d, n)); } catch (_) { return []; } };

function leer(ruta) {
  const { fm, cuerpo } = partir(fs.readFileSync(ruta, 'utf8'));
  const sec = (nombre) => { const m = cuerpo.match(new RegExp(`\\*\\*${nombre}\\.\\*\\*\\s*([\\s\\S]*?)(?=\\n\\s*\\*\\*[A-ZÁÉÍÓÚ][^*]{2,40}\\.\\*\\*|$)`)); return m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 900) : ''; };
  const id = campo(fm, 'id');
  return {
    ruta, fm, cuerpo, id, titulo: sinComillas(campo(fm, 'titulo')), tema: campo(fm, 'tema') || 'metodo', nivel: campo(fm, 'nivel') || 'duro',
    propone: campo(fm, 'propone') || 'agregar', ajusta: campo(fm, 'ajusta'), casos: Number(campo(fm, 'casos')) || 0, creado: campo(fm, 'creado') || '',
    regla: sec('Regla'), noAplica: sec('Cu[aá]ndo no aplica'),
    enlaces: [...new Set((cuerpo.match(/\[\[(CO-\d+)\]\]/g) || []).map((s) => s.slice(2, -2)))].filter((e) => e !== id),
  };
}

// Una propuesta de ajuste puede venir de dos formas: la nota completa ya curada (reemplaza a la vigente) o solo
// el agregado («Se suma a CO-0xx: …», como las deja el sueño). El agregado se SUMA a la nota vigente: conserva su
// título y su regla, y añade el párrafo nuevo a la regla y los casos nuevos al caso de origen.
const ES_AGREGADO = /^\s*Se suma a CO-\d+/i;
function seccionCruda(cuerpo, nombre) {
  const re = new RegExp(`(\\*\\*${nombre}\\.\\*\\*)([\\s\\S]*?)(?=\\n\\s*\\*\\*[A-ZÁÉÍÓÚ][^*]{2,40}\\.\\*\\*|$)`);
  const m = cuerpo.match(re); return m ? { todo: m[0], titulo: m[1], texto: m[2] } : null;
}
function fusionar(v, p, decision, fecha) {
  const regla = seccionCruda(p.cuerpo, 'Regla'), caso = seccionCruda(p.cuerpo, 'Caso de origen');
  let agregado = regla ? regla.texto.trim().replace(/^Se suma a CO-\d+(?:\s*\([^)]*\))?(?:,\s*[^:]*)?:\s*/i, '') : '';
  agregado = agregado.charAt(0).toUpperCase() + agregado.slice(1);
  // Elegir «criterio» para un agregado no baja de nivel la nota entera: si la vigente es dura, solo el párrafo
  // nuevo queda marcado como criterio.
  const nivelV = campo(v.fm, 'nivel') || 'duro';
  if (agregado && decision === 'criterio' && nivelV !== 'criterio') agregado = '_(criterio)_ ' + agregado;
  let cuerpo = v.cuerpo;
  const rv = seccionCruda(cuerpo, 'Regla');
  if (agregado && rv) cuerpo = cuerpo.replace(rv.todo, rv.todo.replace(/\s+$/, '') + '\n\n' + agregado);
  else if (agregado) cuerpo = `**Regla.** ${agregado}\n\n` + cuerpo;
  const cv = seccionCruda(cuerpo, 'Caso de origen');
  const casosNuevos = caso ? caso.texto.replace(/^\s*\(abstraído\)\s*/i, '').trim() : '';
  if (casosNuevos && cv) cuerpo = cuerpo.replace(cv.todo, cv.todo.replace(/\s+$/, '') + '\n' + casosNuevos);
  let fm = quitar([...v.fm], 'propone', 'ajusta', 'aprobada');
  const fuentes = [];
  for (const x of [...lista(campo(v.fm, 'fuentes')), ...lista(campo(p.fm, 'fuentes'))]) if (!fuentes.includes(x)) fuentes.push(x);
  fm = poner(fm, 'fuentes', comoLista(fuentes));
  fm = poner(fm, 'casos', String(Math.max(Number(campo(v.fm, 'casos')) || 0, Number(campo(p.fm, 'casos')) || 0)));
  if (decision !== 'criterio' && /sube a duro/i.test(campo(p.fm, 'propone') || '')) fm = poner(fm, 'nivel', 'duro');
  fm = poner(fm, 'estado', 'vigente');
  fm = poner(fm, 'aprobada', fecha, 'estado');
  return '---\n' + fm.join('\n') + '\n---\n' + cuerpoLimpio(cuerpo);
}

function revisiones(dirP) {
  const decididas = {}; let ultima = null;
  for (const n of (() => { try { return fs.readdirSync(dirP); } catch (_) { return []; } })()) {
    const m = n.match(/^_decisiones-(\d{4}-\d{2}-\d{2})\.json$/); if (!m) continue;
    const j = C.leerJson(path.join(dirP, n), {}) || {};
    // Solo una revisión hecha a mano fija «lo que vio y dejó esperando»; la pestaña registra cada decisión una por una.
    if (j.origen !== 'aprendizaje' && (!ultima || m[1] > ultima)) ultima = m[1];
    for (const [id, d] of Object.entries(j.decisiones || {})) decididas[id] = (d && d.decision) || 'decidida';
  }
  return { decididas, ultima };
}

// El sueño es un modelo: aunque el encargo pida «**Regla.**» literal, a veces escribe «**Regla (se suma a CO-006).**»
// o «**Casos nuevos.**». Sin normalizar, el validador rechaza la propuesta y, peor, decidir() no la reconoce como
// agregado y REEMPLAZARÍA la nota vigente con el fragmento (13/12/2026, CO-085: se corrige en el mecanismo).
// Lo calculable lo hace el código (CO-077): estas variantes se llevan a la forma canónica antes de validar o aplicar.
function normalizarTexto(texto) {
  const crlf = /\r\n/.test(texto);
  let t = String(texto).replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(t);
  if (!m) return null;
  let fm = m[1].split('\n'), cuerpo = m[2];
  const propone = campo(fm, 'propone') || '';
  const objetivo = /^ajustar/i.test(propone) ? (campo(fm, 'ajusta') || (propone.match(/CO-\d+/) || [])[0] || null) : null;
  // «**Regla (se suma a CO-006).**», «**Regla (amplía CO-167).**», «**Ajuste a CO-018.**» → «**Regla.** Se suma a CO-006: …»
  cuerpo = cuerpo.replace(/^\*\*(?:Regla\s*\(([^)]*)\)|Ajuste(?:\s+propuesto)?(?:\s+a)?\s*(CO-\d+)?[^*]*?)\.\*\*[ \t]*/m, (todo, dentro, coAjuste) => {
    const co = (String(dentro || '').match(/CO-\d+/) || [])[0] || coAjuste || objetivo;
    const resto = cuerpo.slice(cuerpo.indexOf(todo) + todo.length);
    return co && objetivo && !ES_AGREGADO.test(resto) ? `**Regla.** Se suma a ${co}: ` : '**Regla.** ';
  });
  cuerpo = cuerpo.replace(/^\*\*(?:Casos? nuevos?|Casos de origen)\.\*\*/gm, '**Caso de origen.**');
  if (objetivo && !campo(fm, 'ajusta')) fm = poner(fm, 'ajusta', objetivo, 'propone');
  let nuevo = '---\n' + fm.join('\n') + '\n---\n' + cuerpo;
  if (crlf) nuevo = nuevo.replace(/\n/g, '\r\n');
  return nuevo;
}
/** Normaliza en disco las propuestas de _propuestas/. Devuelve los nombres que cambió (idempotente). */
function normalizar(dirP) {
  const cambiadas = [];
  for (const r of notasDe(dirP)) {
    let viejo; try { viejo = fs.readFileSync(r, 'utf8'); } catch (_) { continue; }
    const nuevo = normalizarTexto(viejo);
    if (nuevo != null && nuevo !== viejo) { fs.writeFileSync(r, nuevo, 'utf8'); cambiadas.push(path.basename(r)); }
  }
  return cambiadas;
}

/** Lo que pinta la pestaña: las propuestas sin decidir y los títulos de la corteza vigente. */
function listar(opts = {}) {
  const dir = dirCorteza(opts.dir);
  if (!dir) return { ok: false, mensaje: 'no hay carpeta de corteza (config.json → conocimiento.dir)', propuestas: [], corteza: [] };
  const dirP = path.join(dir, '_propuestas');
  try { normalizar(dirP); } catch (_) { /* lectura: si no se puede escribir, se lista igual */ }
  const { decididas, ultima } = revisiones(dirP);
  const propuestas = [];
  for (const r of notasDe(dirP)) {
    let n; try { n = leer(r); } catch (_) { continue; }
    if (!n.id || decididas[n.id] === 'aprobar' || decididas[n.id] === 'descartar') continue;
    // En espera: el usuario ya la vio en una revisión anterior y la dejó esperando más casos.
    const enEspera = decididas[n.id] === 'esperar' || Boolean(ultima && n.creado && n.creado <= ultima);
    const objetivo = n.propone.startsWith('ajustar') ? (n.ajusta || (n.propone.match(/CO-\d+/) || [])[0] || null) : null;
    propuestas.push({ id: n.id, titulo: n.titulo, tema: n.tema, nivel: n.nivel, propone: n.propone, ajusta: objetivo, casos: n.casos,
      creado: n.creado, regla: n.regla, noAplica: n.noAplica, enlaces: n.enlaces, enEspera });
  }
  propuestas.sort((a, b) => (a.enEspera - b.enEspera) || a.id.localeCompare(b.id, 'es', { numeric: true }));
  const corteza = [];
  for (const r of notasDe(dir)) { try { const n = leer(r); if (n.id) corteza.push({ id: n.id, titulo: n.titulo, tema: n.tema, nivel: n.nivel }); } catch (_) { /* nota rota: la consola ya avisa */ } }
  return { ok: true, propuestas, corteza, ultimaRevision: ultima };
}

/** Aplica { "CO-148": "criterio", ... }. Cada decisión se aísla: si una falla, las demás siguen y se informa cuál. */
function decidir(decisiones, opts = {}) {
  if (!decisiones || typeof decisiones !== 'object' || Array.isArray(decisiones)) return { ok: false, mensaje: 'faltan las decisiones' };
  const pares = Object.entries(decisiones);
  if (!pares.length) return { ok: false, mensaje: 'no hay decisiones que aplicar' };
  if (pares.length > 200) return { ok: false, mensaje: 'demasiadas decisiones en una lección' };
  const dir = dirCorteza(opts.dir);
  if (!dir) return { ok: false, mensaje: 'no hay carpeta de corteza (config.json → conocimiento.dir)' };
  const dirP = path.join(dir, '_propuestas'), HIST = path.join(dir, '_historial'), ORIG = path.join(dirP, '_originales'), DESC = path.join(dirP, '_descartadas');
  const props = {}, vigentes = {};
  // Antes de aplicar: una propuesta con «**Regla (se suma a …).**» sin normalizar reemplazaría la nota vigente.
  if (!opts.simular) normalizar(dirP);
  for (const r of notasDe(dirP)) { try { const n = leer(r); if (n.id) props[n.id] = n; } catch (_) { /* se informa si la piden */ } }
  for (const r of notasDe(dir)) { try { const n = leer(r); if (n.id) vigentes[n.id] = n; } catch (_) { /* idem */ } }
  // Se valida todo antes de tocar un archivo: id con forma, propuesta existente y decisión de la lista.
  for (const [id, d] of pares) {
    if (!/^CO-\d{2,5}$/.test(id)) return { ok: false, mensaje: `id inválido: ${String(id).slice(0, 20)}` };
    if (!DECISIONES.has(d)) return { ok: false, mensaje: `${id}: decisión desconocida` };
    if (!props[id]) return { ok: false, mensaje: `${id}: no hay propuesta con ese id` };
  }
  const fecha = opts.fecha || C.hoyISO(), simular = Boolean(opts.simular), resultados = [];
  for (const [id, d] of pares) {
    const p = props[id];
    try {
      if (d === 'descartar') {
        const dest = libre(path.join(DESC, path.basename(p.ruta)));
        if (!simular) { fs.mkdirSync(DESC, { recursive: true }); fs.renameSync(p.ruta, dest); }
        resultados.push({ id, decision: d, ok: true, que: 'archivada en _descartadas' });
        continue;
      }
      let nuevo = quitar([...p.fm], 'propone', 'ajusta', 'aprobada');
      if (d === 'criterio') nuevo = poner(nuevo, 'nivel', 'criterio');
      nuevo = poner(nuevo, 'estado', 'vigente');
      nuevo = poner(nuevo, 'aprobada', fecha, 'estado');
      if (p.propone.startsWith('ajustar')) {
        const obj = p.ajusta || (p.propone.match(/CO-\d+/) || [])[0];
        const v = obj && vigentes[obj];
        if (!v) throw new Error(`la nota ${obj || '?'} no está vigente`);
        if (ES_AGREGADO.test(seccionCruda(p.cuerpo, 'Regla') ? seccionCruda(p.cuerpo, 'Regla').texto : '')) {
          const texto = fusionar(v, p, d, fecha);
          const hist = libre(path.join(HIST, `${path.basename(v.ruta, '.md')}.${fecha}.md`));
          if (!simular) {
            fs.mkdirSync(HIST, { recursive: true }); fs.copyFileSync(v.ruta, hist);
            fs.writeFileSync(v.ruta, texto, 'utf8');
            fs.mkdirSync(ORIG, { recursive: true }); fs.renameSync(p.ruta, libre(path.join(ORIG, path.basename(p.ruta))));
          }
          resultados.push({ id, decision: d, ok: true, que: `se suma a ${obj}`, nota: obj });
          continue;
        }
        const fuentes = [];
        for (const x of [...lista(campo(v.fm, 'fuentes')), ...lista(campo(p.fm, 'fuentes'))]) if (!fuentes.includes(x)) fuentes.push(x);
        nuevo = poner(nuevo, 'id', obj);
        nuevo = poner(nuevo, 'procedencia', campo(v.fm, 'procedencia') || campo(p.fm, 'procedencia') || 'inferida');
        nuevo = poner(nuevo, 'fuentes', comoLista(fuentes));
        nuevo = poner(nuevo, 'creado', campo(v.fm, 'creado') || fecha);
        const texto = '---\n' + nuevo.join('\n') + '\n---\n' + cuerpoLimpio(p.cuerpo);
        const hist = libre(path.join(HIST, `${path.basename(v.ruta, '.md')}.${fecha}.md`));
        if (!simular) {
          fs.mkdirSync(HIST, { recursive: true }); fs.copyFileSync(v.ruta, hist);
          fs.writeFileSync(v.ruta, texto, 'utf8');
          fs.mkdirSync(ORIG, { recursive: true }); fs.renameSync(p.ruta, libre(path.join(ORIG, path.basename(p.ruta))));
        }
        resultados.push({ id, decision: d, ok: true, que: `amplía ${obj}`, nota: obj });
      } else {
        if (vigentes[id]) throw new Error('ese id ya está vigente');
        const dest = path.join(dir, path.basename(p.ruta));
        if (fs.existsSync(dest)) throw new Error('ya existe una nota con ese nombre');
        const texto = '---\n' + nuevo.join('\n') + '\n---\n' + cuerpoLimpio(p.cuerpo);
        if (!simular) {
          fs.writeFileSync(dest, texto, 'utf8');
          fs.mkdirSync(ORIG, { recursive: true }); fs.renameSync(p.ruta, libre(path.join(ORIG, path.basename(p.ruta))));
        }
        resultados.push({ id, decision: d, ok: true, que: 'nueva en la corteza', nota: id });
      }
    } catch (e) {
      resultados.push({ id, decision: d, ok: false, que: String(e && e.message).slice(0, 160) });
    }
  }
  // Registro de la revisión (se suma al del día si ya existe).
  if (!simular) {
    const reg = path.join(dirP, `_decisiones-${fecha}.json`);
    const j = C.leerJson(reg, null) || { origen: 'aprendizaje', _que_es: `Decisiones sobre las propuestas del sueño tomadas en la pestaña Aprendizaje (${fecha}).`, decisiones: {} };
    for (const r of resultados) if (r.ok) j.decisiones[r.id] = { decision: r.decision === 'descartar' ? 'descartar' : 'aprobar', ...(r.decision === 'criterio' ? { nivel: 'criterio' } : {}), nota: `pestaña Aprendizaje: ${r.que}` };
    fs.writeFileSync(reg, JSON.stringify(j, null, 2) + '\n', 'utf8');
  }
  const bien = resultados.filter((r) => r.ok), mal = resultados.filter((r) => !r.ok);
  const entran = bien.filter((r) => r.decision !== 'descartar').length, fuera = bien.length - entran;
  return {
    ok: mal.length === 0,
    mensaje: `${simular ? 'simulación: ' : ''}${entran} a la corteza · ${fuera} descartada(s)` + (mal.length ? ` · ${mal.length} con error: ${mal.map((r) => `${r.id} (${r.que})`).join('; ')}` : ''),
    resultados,
  };
}

module.exports = { listar, decidir, dirCorteza, fusionar, leer, normalizar, normalizarTexto };

if (require.main === module) {
  const dir = C.arg('--dir', null);
  if (process.argv.includes('--normalizar')) {
    // Lo llama el sueño después de escribir y antes de validar. --dir apunta a la carpeta de la corteza.
    const d = dirCorteza(dir);
    if (!d) { console.error('no hay carpeta de corteza'); process.exit(2); }
    const c = normalizar(path.join(d, '_propuestas'));
    console.log(c.length ? `normalizadas ${c.length}: ${c.join(', ')}` : 'propuestas ya en forma');
  } else if (process.argv.includes('--listar')) {
    const r = listar({ dir });
    console.log(JSON.stringify({ ...r, propuestas: r.propuestas.map((p) => `${p.id}${p.enEspera ? ' (en espera)' : ''} · ${p.titulo}`) }, null, 2));
  } else if (process.argv.includes('--decidir')) {
    let d; try { d = JSON.parse(C.arg('--decidir', '{}')); } catch (_) { console.error('--decidir espera un JSON'); process.exit(2); }
    const r = decidir(d, { dir, simular: process.argv.includes('--simular') });
    console.log(r.mensaje); process.exit(r.ok ? 0 : 1);
  } else {
    console.log('uso: node corteza-aprender.js --listar | --decidir \'{"CO-148":"criterio"}\' [--simular] [--dir <carpeta>]');
  }
}
