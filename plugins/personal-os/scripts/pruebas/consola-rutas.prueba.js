#!/usr/bin/env node
/*
 * Rutas de la consola: los enlaces viejos (#hoy, #tarjetas, #log, #mandos, #pendientes/mapa, #config&…) abren su lugar nuevo
 * y las rutas nuevas abren su sección. Arma la consola de demostración (datos ficticios) en una carpeta temporal,
 * la abre en Edge sin ventana (sin servidor: lo que lo necesita no aparece y su enlace lleva a Inicio, que explica cómo abrirlo todo) y lee
 * del DOM la ruta y la vista activas. Sin Edge, la prueba se salta y lo dice.
 *
 *   node consola-rutas.prueba.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, spawnSync } = require('child_process');

const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
if (!EDGE) { console.log('SALTADA: no hay Microsoft Edge para abrir la consola sin ventana.'); process.exit(0); }

const RAIZ = path.resolve(__dirname, '..', '..', '..', '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-rutas-'));
execFileSync(process.execPath, [path.join(RAIZ, 'demo', 'generar.js'), '--salida', TMP], { stdio: 'ignore' });
// La plantilla de la consola es la del plugin (por si demo/ quedó con una copia vieja): se copia encima, con los datos de la demo.
fs.copyFileSync(path.join(__dirname, '..', '..', 'plantillas', 'consola.html'), path.join(TMP, 'consola.html'));
const URL0 = 'file:///' + path.join(TMP, 'consola.html').replace(/\\/g, '/');

function abrir(hash) {
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-edge-'));
  const r = spawnSync(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${perfil}`, '--virtual-time-budget=3000', '--window-size=1440,900', '--dump-dom', URL0 + hash],
    { encoding: 'utf8', timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
  try { fs.rmSync(perfil, { recursive: true, force: true }); } catch (_) { /* Edge suelta el perfil tarde */ }
  const dom = r.stdout || '';
  const ruta = (dom.match(/<html[^>]*data-kz-ruta="([^"]*)"/) || [])[1] || null;
  const vista = (dom.match(/<section class="view[^"]*\bactive\b[^"]*" id="view-([a-z]+)"/) || dom.match(/id="view-([a-z]+)"[^>]*class="view[^"]*\bactive\b/) || [])[1] || null;
  const riel = (dom.match(/<button[^>]*data-exp="([a-z]+)"[^>]*aria-current="page"/) || [])[1] || null;
  const exps = [...dom.matchAll(/<button[^>]*data-exp="([a-z]+)"/g)].map((m) => m[1]);
  return { ruta, vista, riel, exps, archivo: /<html[^>]*class="[^"]*\bkz-archivo\b/.test(dom), sinsrv: /id="view-sinservidor"/.test(dom) };
}

// [hash, ruta esperada, vista activa esperada, experiencia del riel]
const CASOS = [
  ['', 'inicio', 'hoy', 'inicio'],
  ['#hoy', 'inicio', 'hoy', 'inicio'],
  ['#mandos', 'inicio', 'hoy', 'inicio'],
  ['#tarjetas', 'pendientes', 'tarjetas', 'operacion'],
  ['#mapa', 'mapa', 'mapa', 'operacion'],
  ['#log', 'bitacora', 'log', 'operacion'],
  ['#corteza&personal', 'corteza', 'corteza', 'conocimiento'],
  ['#pendientes/mapa', 'mapa', 'mapa', 'operacion'],
  ['#pendientes/mapa&laboral', 'mapa', 'mapa', 'operacion'],
  ['#operacion', 'mapa', 'mapa', 'operacion'],
  ['#pendientes', 'pendientes', 'tarjetas', 'operacion'],
  ['#bitacora&laboral', 'bitacora', 'log', 'operacion'],
  ['#config&skills', 'inicio', 'hoy', 'inicio'],
  ['#config&movil', 'inicio', 'hoy', 'inicio'],
  ['#config&agentes/un-agente-que-no-existe', 'inicio', 'hoy', 'inicio'],
  ['#salud', 'inicio', 'hoy', 'inicio'],
  ['#ruta-que-no-existe', 'inicio', 'hoy', 'inicio'],
];
let fallos = 0;
// Control: una ruta conocida debe dar su vista y un hash inventado no debe darla (el verificador sí distingue).
const ctrl = abrir('#log');
const ctrlNeg = abrir('#nada');
const controlOk = ctrl.vista === 'log' && ctrlNeg.vista !== 'log';
console.log(`${controlOk ? 'OK   ' : 'FALLO'} control: #log abre la Bitácora y un hash inventado no (${ctrl.vista} / ${ctrlNeg.vista})`);
if (!controlOk) fallos++;
// Sin servidor: el riel solo ofrece lo que funciona sin él y no queda ninguna vista de aviso «necesita el servidor».
const sinSrvOk = ctrl.archivo && !ctrl.sinsrv && ctrl.exps.length > 0 && !ctrl.exps.includes('ingenieria') && !ctrl.exps.includes('administracion');
console.log(`${sinSrvOk ? 'OK   ' : 'FALLO'} sin servidor: riel con ${ctrl.exps.join(', ')}; sin vista de aviso`);
if (!sinSrvOk) fallos++;
for (const [hash, ruta, vista, riel] of CASOS) {
  const r = abrir(hash);
  const ok = r.ruta === ruta && r.vista === vista && r.riel === riel;
  if (!ok) fallos++;
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${hash || '(sin hash)'} → ${ruta} · vista ${vista} · riel ${riel}${ok ? '' : `  (obtenido: ${r.ruta} · ${r.vista} · ${r.riel})`}`);
}
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) { /* temporal */ }
const total = CASOS.length + 2;
console.log(fallos ? `\n${fallos} FALLO(S) de ${total}` : `\nLos ${total} controles pasan.`);
process.exit(fallos ? 1 : 0);
