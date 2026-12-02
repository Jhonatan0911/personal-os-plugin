#!/usr/bin/env node
/*
 * Prueba DE PUNTA A PUNTA de la página del celular (4.30.0): la página real (movil/ del repo) servida en local y
 * abierta en Chromium, contra el buzón de Supabase real en un ESQUEMA DE PRUEBA que se crea y se borra al final.
 *   node scripts/pruebas/movil-pagina.prueba.js [--capturas <carpeta>]
 * Requiere lo mismo que movil.prueba.js más Playwright para Python con Chromium; si falta algo, sale con 0.
 * El trabajador del PC corre aquí mismo con búsqueda y redacción falsas (se prueba la página y el buzón, no el modelo).
 * A falta de la clave publicable en la prueba, el enlace lleva la llave del PC: lo que se prueba es el flujo; los
 * permisos de anon los prueba movil.prueba.js. Todo se queda en este equipo salvo las llamadas a Supabase.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const SCRIPTS = path.resolve(__dirname, '..');
const PAGINA = path.resolve(SCRIPTS, '..', '..', '..', 'movil');
const real = JSON.parse((() => { try { return fs.readFileSync(path.join(process.env.PERSONAL_OS_HOME || path.join(os.homedir(), '.claude', 'personal-os'), 'config.json'), 'utf8').replace(/^﻿/, ''); } catch (_) { return '{}'; } })());
const python = process.env.PERSONAL_OS_NUBE_PYTHON || ((real.cerebro || {}).nube || {}).python;
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-movil-pag-'));
process.env.PERSONAL_OS_HOME = path.join(T, 'os-home');
fs.mkdirSync(process.env.PERSONAL_OS_HOME, { recursive: true });
fs.writeFileSync(path.join(process.env.PERSONAL_OS_HOME, 'config.json'), '{}');
const CAPTURAS = (() => { const i = process.argv.indexOf('--capturas'); return i > 0 ? path.resolve(process.argv[i + 1]) : path.join(T, 'capturas'); })();

const Cf = require(path.join(SCRIPTS, 'lib', 'cerebro-cifrado.js'));
const MC = require(path.join(SCRIPTS, 'lib', 'movil-cifrado.js'));
const M = require(path.join(SCRIPTS, 'cerebro-movil.js'));

let fallos = 0;
const v = (n, ok, d) => { if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} ${n}${ok || !d ? '' : ' · ' + String(d).slice(0, 400)}`); };
const salir = (c) => { try { fs.rmSync(T, { recursive: true, force: true }); } catch (_) { /* Windows */ } process.exit(c); };

let falta = null;
if (!fs.existsSync(path.join(PAGINA, 'index.html'))) falta = 'la carpeta movil/ del repo';
else if (!python || !fs.existsSync(python)) falta = 'el venv con psycopg (config.json → cerebro.nube.python)';
else if (spawnSync('python', ['-c', 'import playwright'], { encoding: 'utf8' }).status !== 0) falta = 'Playwright para Python';
else for (const k of ['cerebro-supabase-pg', 'cerebro-supabase-url', 'cerebro-supabase-service-role']) {
  try { if (!Cf.leerSecreto(k)) { falta = `la cuenta ${k} en el almacén`; break; } } catch (e) { falta = `el almacén (${e.message})`; break; }
}
if (falta) { console.log(`OMITIDA: falta ${falta}. No es un fallo de la versión.`); salir(0); }

const ESQ = `cerebro_prueba_p${crypto.randomBytes(4).toString('hex')}`;
const op = (nombre, datos) => {
  const r = spawnSync(python, ['-I', path.join(SCRIPTS, 'cerebro-nube-pg.py'), '--op', nombre], { input: JSON.stringify(datos), encoding: 'utf8', timeout: 120000 });
  const j = JSON.parse(r.stdout || '{}');
  if (!j.ok) throw new Error(`${nombre}: ${j.error || r.stderr}`);
  return j;
};

// Servidor estático mínimo, solo 127.0.0.1, solo la carpeta movil/.
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const servidor = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
  const f = path.resolve(PAGINA, rel);
  if (!f.startsWith(PAGINA + path.sep) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  op('inicializar', { esquema: ESQ, dim: 8 });
  let parar = false;
  try {
    const cred = M.credenciales();
    const rpc = M.clienteSupabase(cred, ESQ);
    for (let i = 0; i < 15; i++) { try { await rpc('pc_dispositivos', {}); break; } catch (e) { if (i === 14) throw e; await new Promise((r) => setTimeout(r, 2000)); } }
    const pc = MC.parNuevo();
    const codigo = MC.codigoNuevo();
    await rpc('pc_codigo', { p_codigo_hash: MC.sha256hex(codigo), p_minutos: 10 });
    await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
    const enlace = M.enlaceEmparejar({ pagina: `http://127.0.0.1:${servidor.address().port}/index.html`, url: cred.url, publicable: cred.llave, publicaPc: pc.publica, esq: ESQ, codigo });

    // El trabajador del PC, en paralelo, cada 2 s.
    const notas = [];
    const trabajador = (async () => {
      while (!parar) {
        try {
          await M.ciclo({ rpc, privada: pc.privada, forzarLatido: true, version: 'prueba',
            responderPregunta: async (q) => ({ texto: `La cita facturada queda en **Fac_Factura** con \`TipoConsecutivoAsoc = 1\`.\n- Pregunta recibida: ${q}`, fuentes: ['Nota inventada de facturación'] }),
            guardarNota: (t) => { notas.push(t); } });
        } catch (e) { console.log(`  (trabajador: ${e.message})`); }
        await new Promise((r) => setTimeout(r, 2000));
      }
    })();

    const nav = await new Promise((ok) => {
      const h = spawn('python', [path.join(__dirname, 'movil-pagina.py'), enlace, CAPTURAS], { windowsHide: true });
      let so = '', se = '';
      h.stdout.on('data', (d) => { so += d; }); h.stderr.on('data', (d) => { se += d; });
      h.on('close', (c) => ok({ c, so, se }));
    });
    parar = true; await trabajador;
    if (nav.c !== 0) throw new Error(`el navegador falló: ${nav.so.slice(-600)} ${nav.se.slice(-600)}`);
    const r = JSON.parse(nav.so.trim().split('\n').pop());

    v('emparejar desde el enlace y quitar el código de la barra', r.hash_limpio === true, JSON.stringify(r));
    v('la respuesta del PC se pinta con formato y fuentes', /Fac_Factura/.test(r.respuesta) && /Según tus notas/.test(r.respuesta) && /Pregunta recibida: ¿En qué tabla/.test(r.respuesta), r.respuesta);
    v('la nota llegó al PC', notas.length === 1 && notas[0] === 'Nota de prueba desde el navegador', JSON.stringify(notas));
    v('el celular ve el PC conectado (latido)', /conectado/.test(r.estado_pc || ''), r.estado_pc);
    v('tras recargar siguen la llave y el historial (4 mensajes)', (r.mensajes_tras_recargar || []).length === 4, JSON.stringify(r.mensajes_tras_recargar));
    v('la llave guardada en el celular no es exportable', r.llave_exportable === false, String(r.llave_exportable));
    v('a 390 px no hay desborde horizontal', r.desborda === false);
    v('sin errores en la consola del navegador (CSP incluida)', r.errores_consola.length === 0, r.errores_consola.join(' | '));
    const disp = await rpc('pc_dispositivos', {});
    v('el dispositivo quedó registrado con su nombre', disp.length === 1 && disp[0].nombre === 'Celular de prueba', JSON.stringify(disp));
    console.log(`Capturas: ${CAPTURAS}`);
  } catch (e) {
    v('la prueba corre sin excepciones', false, e && e.stack);
  } finally {
    parar = true;
    try { servidor.close(); } catch (_) { /* no abrió */ }
    try { op('borrar_esquema', { esquema: ESQ }); v(`limpieza: esquema ${ESQ} borrado`, true); } catch (e) { v('limpieza', false, e.message); }
  }
  console.log(fallos ? `\n${fallos} control(es) fallan.` : '\nPágina del celular de punta a punta: todo funciona.');
  salir(fallos ? 1 : 0);
})();
