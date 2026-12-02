#!/usr/bin/env node
/**
 * hecho-nuevo.js — escribe hechos destilados en <estado>/hechos/YYYY-MM/ con el contrato del cerebro.
 *
 * Lo usa el checkpoint (plan 5.0, paso A4) para dejar los hechos de código de un tramo: el modelo propone
 * el contenido; el número, la ruta, el frontmatter y los avisos de duplicado los pone este script.
 *
 *   node hecho-nuevo.js --archivo propuesta.json            simula: muestra qué escribiría (no toca nada)
 *   node hecho-nuevo.js --archivo propuesta.json --aplicar  escribe
 *   node hecho-nuevo.js --archivo propuesta.json --general  hechos generales (sin repo ni objetos), p. ej. los del destilado nocturno
 *   node hecho-nuevo.js --probar                            autocomprobación con casos de control
 *
 * propuesta.json = lista de hechos (o un solo objeto):
 *   { "titulo": "El SP X valida el cupo antes de confirmar", "tema": "pedidos", "ambito": "laboral",
 *     "importancia": "alta", "repo": ["ventas-api"], "objetos": ["Ventas_GuardarPedido"],
 *     "enlaces": ["PROY-123", "[[D-010]]"], "cuerpo": "2 a 5 líneas…", "fuente": "checkpoint 2026-12-02" }
 * Opcionales: --estado <ruta> y --hoy AAAA-MM-DD (como el resto de scripts).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const C = require('./lib/comun.js');

const PROHIBIDOS_RUTA = /[<>:"/\\|?*\u0000-\u001f]/g;

function lista(v) {
  if (v == null || v === '') return [];
  return (Array.isArray(v) ? v : [v]).map((x) => String(x).trim()).filter(Boolean);
}

/** Devuelve la lista de errores de un hecho propuesto (vacía si sirve). Con codigo:false (hechos generales) no exige repo ni objetos. */
function validar(h, { codigo = true } = {}) {
  const err = [];
  if (!h || typeof h !== 'object') return ['no es un objeto'];
  if (!String(h.titulo || '').trim()) err.push('falta titulo');
  if (!['laboral', 'personal'].includes(h.ambito)) err.push('ambito debe ser laboral o personal');
  if (h.importancia && !['alta', 'media'].includes(h.importancia)) err.push('importancia debe ser alta o media');
  const lineas = String(h.cuerpo || '').split(/\r?\n/).filter((l) => l.trim());
  if (lineas.length < 1 || lineas.length > 6) err.push(`cuerpo de 1 a 6 líneas, la guía es 2 a 5 (trae ${lineas.length})`);
  for (const o of [...lista(h.objetos), ...lista(h.repo)]) {
    if (/[`\s]/.test(o)) err.push(`identificador con espacio o comilla de código: «${o}»`);
  }
  if (codigo && !lista(h.objetos).length && !lista(h.repo).length) err.push('un hecho de código nombra al menos un repo u objeto');
  return err;
}

/** Siguiente id H-YYYYMMDD-NN mirando lo que ya existe en la carpeta del mes y los ya asignados. */
function siguienteId(dirMes, ymd, usados) {
  const base = 'H-' + ymd.replace(/-/g, '') + '-';
  let max = 0;
  const nombres = fs.existsSync(dirMes) ? fs.readdirSync(dirMes) : [];
  for (const n of [...nombres, ...usados]) {
    if (n.startsWith(base)) max = Math.max(max, parseInt(n.slice(base.length, base.length + 2), 10) || 0);
  }
  return base + String(max + 1).padStart(2, '0');
}

/** Hechos existentes que ya nombran alguno de estos objetos o repos (para enlazar en vez de duplicar). */
function yaNombran(dirHechos, ids) {
  const out = [];
  if (!ids.length || !fs.existsSync(dirHechos)) return out;
  const buscados = new Set(ids.map((s) => s.toLowerCase()));
  for (const mes of fs.readdirSync(dirHechos)) {
    const d = path.join(dirHechos, mes);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const n of fs.readdirSync(d)) {
      if (!n.endsWith('.md')) continue;
      const txt = C.leerTexto(path.join(d, n)) || '';
      const fm = (txt.replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
      const toks = fm.match(/[A-Za-z0-9_./\-]+/g) || [];
      const hit = toks.find((t) => buscados.has(t.toLowerCase()));
      if (hit) out.push(`${n.replace(/\.md$/, '')} (nombra ${hit})`);
    }
  }
  return out;
}

const q = (s) => JSON.stringify(String(s));
const arr = (a) => '[' + a.map(q).join(', ') + ']';

function render(h, id, ymd) {
  const fm = [
    '---',
    'tipo: hecho',
    `id: ${id}`,
    `fecha: ${ymd}`,
    `ambito: ${h.ambito}`,
    `tema: ${q(h.tema || '')}`,
    `importancia: ${h.importancia || 'media'}`,
  ];
  if (lista(h.repo).length) fm.push(`repo: ${arr(lista(h.repo))}`);
  if (lista(h.objetos).length) fm.push(`objetos: ${arr(lista(h.objetos))}`);
  fm.push(`enlaces: ${arr(lista(h.enlaces))}`);
  fm.push(`fuente: ${q(h.fuente || 'checkpoint ' + ymd)}`);
  fm.push('---', '', `# ${String(h.titulo).trim()}`, '', String(h.cuerpo).trim(), '');
  return fm.join('\n');
}

function nombreArchivo(id, titulo) {
  const t = String(titulo).replace(PROHIBIDOS_RUTA, '').replace(/\s+/g, ' ').trim().slice(0, 90).trim();
  return `${id} — ${t}.md`;
}

/** Planea (y con aplicar, escribe) los hechos. Devuelve {plan, errores}. */
function procesar(hechos, { estado, ymd, aplicar, codigo = true }) {
  const dirHechos = path.join(estado, 'hechos');
  const dirMes = path.join(dirHechos, ymd.slice(0, 7));
  const plan = [];
  const errores = [];
  const usados = [];
  hechos.forEach((h, i) => {
    const e = validar(h, { codigo });
    if (e.length) { errores.push(`hecho ${i + 1}: ${e.join('; ')}`); return; }
    const id = siguienteId(dirMes, ymd, usados);
    const nombre = nombreArchivo(id, h.titulo);
    usados.push(nombre);
    plan.push({ id, ruta: path.join(dirMes, nombre), texto: render(h, id, ymd),
      previos: yaNombran(dirHechos, [...lista(h.objetos), ...lista(h.repo)]) });
  });
  if (aplicar && !errores.length) {
    fs.mkdirSync(dirMes, { recursive: true });
    for (const p of plan) {
      if (fs.existsSync(p.ruta)) throw new Error('ya existe: ' + p.ruta);
      fs.writeFileSync(p.ruta, p.texto, 'utf8');
    }
  }
  return { plan, errores };
}

function probar() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hecho-nuevo-'));
  const mes = path.join(tmp, 'hechos', '2026-01');
  fs.mkdirSync(mes, { recursive: true });
  fs.writeFileSync(path.join(mes, 'H-20260105-01 — previo.md'),
    '﻿---\r\ntipo: hecho\r\nobjetos:\r\n  - Ventas_GuardarPedido\r\n---\r\n\r\n# Previo\r\n');
  const bueno = { titulo: 'El SP valida: el cupo', ambito: 'laboral', tema: 'pedidos', objetos: ['Ventas_GuardarPedido'],
    repo: ['ventas-api'], enlaces: ['PROY-1'], cuerpo: 'Línea uno.\nLínea dos.' };
  const casos = [
    ['acepta un hecho bueno y numera 02', () => {
      const r = procesar([bueno], { estado: tmp, ymd: '2026-01-05', aplicar: false });
      return !r.errores.length && r.plan[0].id === 'H-20260105-02';
    }],
    ['avisa del hecho previo que nombra el objeto (BOM + CRLF + lista en bloque)', () =>
      procesar([bueno], { estado: tmp, ymd: '2026-01-05', aplicar: false }).plan[0].previos.length === 1],
    ['dos hechos del mismo día no chocan', () => {
      const r = procesar([bueno, bueno], { estado: tmp, ymd: '2026-01-05', aplicar: false });
      return r.plan[1].id === 'H-20260105-03';
    }],
    ['quita del nombre los caracteres prohibidos', () =>
      !/[:]/.test(path.basename(procesar([bueno], { estado: tmp, ymd: '2026-01-05' }).plan[0].ruta))],
    ['modo general: acepta un hecho sin objetos ni repo', () => {
      const r = procesar([{ ...bueno, objetos: [], repo: [] }], { estado: tmp, ymd: '2026-01-05', codigo: false });
      return !r.errores.length && r.plan.length === 1 && !/^(repo|objetos):/m.test(r.plan[0].texto);
    }],
    ['modo general: sigue rechazando un ámbito inválido', () =>
      procesar([{ ...bueno, objetos: [], repo: [], ambito: 'otro' }], { estado: tmp, ymd: '2026-01-05', codigo: false }).errores.length === 1],
    ['rechaza un hecho sin objetos ni repo', () =>
      procesar([{ ...bueno, objetos: [], repo: [] }], { estado: tmp, ymd: '2026-01-05' }).errores.length === 1],
    ['rechaza un identificador con comilla de código', () =>
      procesar([{ ...bueno, objetos: ['`Ventas_X`'] }], { estado: tmp, ymd: '2026-01-05' }).errores.length === 1],
    ['rechaza un ámbito inválido', () =>
      procesar([{ ...bueno, ambito: 'otro' }], { estado: tmp, ymd: '2026-01-05' }).errores.length === 1],
    ['con un error no escribe nada', () => {
      procesar([bueno, { ...bueno, titulo: '' }], { estado: tmp, ymd: '2026-01-06', aplicar: true });
      return !fs.existsSync(path.join(tmp, 'hechos', '2026-01', 'H-20260106-01 — El SP valida el cupo.md'));
    }],
    ['escribe y el frontmatter trae objetos y repo', () => {
      const r = procesar([bueno], { estado: tmp, ymd: '2026-01-07', aplicar: true });
      const t = fs.readFileSync(r.plan[0].ruta, 'utf8');
      return /objetos: \["Ventas_GuardarPedido"\]/.test(t) && /repo: \["ventas-api"\]/.test(t) && !t.includes('\r');
    }],
  ];
  let mal = 0;
  for (const [nombre, f] of casos) {
    let ok = false;
    try { ok = f(); } catch (e) { ok = false; }
    if (!ok) mal++;
    console.log(`${ok ? 'OK   ' : 'FALLA'} ${nombre}`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(mal ? `${mal} control(es) fallaron` : `Autocomprobación: ${casos.length}/${casos.length}`);
  return mal === 0;
}

function main() {
  if (process.argv.includes('--probar')) process.exit(probar() ? 0 : 1);
  const archivo = C.arg('--archivo', null);
  if (!archivo) { console.error('uso: hecho-nuevo.js --archivo propuesta.json [--aplicar] [--general] | --probar'); process.exit(2); }
  const estado = C.stateDir();
  if (!estado) { console.error('No hay carpeta de estado configurada (stateDir en config.json o --estado).'); process.exit(2); }
  let datos;
  try { datos = JSON.parse((C.leerTexto(archivo) || '').replace(/^﻿/, '')); }
  catch (e) { console.error(`No se pudo leer ${archivo}: ${e.message}`); process.exit(2); }
  const hechos = Array.isArray(datos) ? datos : [datos];
  const aplicar = process.argv.includes('--aplicar');
  const { plan, errores } = procesar(hechos, { estado, ymd: C.hoyISO(), aplicar, codigo: !process.argv.includes('--general') });
  for (const e of errores) console.log('✗ ' + e);
  for (const p of plan) {
    console.log(`${aplicar && !errores.length ? '✓ escrito' : '· propuesto'}: ${p.ruta}`);
    if (p.previos.length) console.log(`  ⚠ ya hay hechos que nombran lo mismo: ${p.previos.join(', ')} — ¿enlazar o ampliar en vez de duplicar?`);
    if (!aplicar) console.log(p.texto.split('\n').map((l) => '    ' + l).join('\n'));
  }
  if (errores.length) { console.log(aplicar ? 'Nada escrito: corrige los errores.' : 'Corrige los errores antes de aplicar.'); process.exit(1); }
  if (!aplicar) console.log('Simulación: nada escrito. Repite con --aplicar tras el OK.');
}

if (require.main === module) main();
module.exports = { validar, siguienteId, procesar, render, lista, nombreArchivo };
