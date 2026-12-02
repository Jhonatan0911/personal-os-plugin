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

    // El trabajador del PC, en paralelo, cada 2 s. El SQL trae una línea larga: a 390 px debe envolverse.
    const ANIO = new Date().getFullYear();
    const SQL = 'SELECT Id, Factura_Id, Estado, TipoConsecutivoAsoc, FechaCreacion, UsuarioCreacion_Id FROM Fac_Factura\nWHERE TipoConsecutivoAsoc = 1;';
    const notas = [];
    const trabajador = (async () => {
      while (!parar) {
        try {
          await M.ciclo({ rpc, privada: pc.privada, forzarLatido: true, version: 'prueba',
            responderPregunta: async (q) => ({
              texto: `La cita facturada queda en **Fac_Factura** con \`TipoConsecutivoAsoc = 1\`.\n- Pregunta recibida: ${q}\n`
                + '- `Fac_Factura` es la tabla\n- `TipoConsecutivoAsoc` es la columna\n\n'
                + '| Columna | Qué guarda |\n|---|---|\n| `Estado` | Si la cita se facturó |\n| `Factura_Id` | Enlace a la factura |\n\n'
                + `\`\`\`sql\n${SQL}\n\`\`\``,
              // Forma nueva { titulo, fecha }: una de este año y otra de un año anterior.
              fuentes: [{ titulo: 'Nota inventada de facturación', fecha: `${ANIO}-11-28` }, { titulo: 'Modelo inventado de agenda', fecha: '2025-03-04' }] }),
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
    v('la respuesta del PC se pinta con formato y fuentes', /Fac_Factura/.test(r.respuesta) && /Según tus notas/i.test(r.respuesta) && /Pregunta recibida: ¿En qué tabla/.test(r.respuesta), r.respuesta);
    v('las fuentes salen como lista de citas con su fecha («· 28 nov» este año, «· 2025» otro año)',
      JSON.stringify(r.chips) === JSON.stringify(['Nota inventada de facturación · 28 nov', 'Modelo inventado de agenda · 2025']), JSON.stringify(r.chips));
    v('control: una fuente vieja (string) y una sin fecha se ven solo con el título', JSON.stringify(r.fuentes_viejas) === JSON.stringify(['Nota vieja sin fecha', 'Nota nueva sin fecha']), JSON.stringify(r.fuentes_viejas));
    v('el ``` de la respuesta se pinta como <pre>', (r.pre || []).length === 1 && r.pre[0] === SQL, JSON.stringify(r.pre));
    const b3 = r.bloque_390 || {};
    v('a 390 px el bloque de código no desborda por dentro (líneas envueltas)', b3.scroll > 0 && b3.scroll <= b3.cliente && b3.ws === 'pre-wrap', JSON.stringify(b3));
    const tq = r.toques || [];
    v('dos códigos copiables en líneas seguidas: el toque a la altura de cada uno cae en el suyo',
      tq.length === 2 && tq.every((x) => x.centro && x.borde), JSON.stringify(tq));
    v('la tabla markdown se pinta como <table>', JSON.stringify(r.tabla) === JSON.stringify(['Columna', 'Qué guarda']), JSON.stringify(r.tabla));
    v('el código en línea corto no se parte a mitad de palabra', (r.code_partido || []).length > 0 && r.code_partido.every((x) => x === 'normal'), JSON.stringify(r.code_partido));
    v('tocar un código en línea lo copia y avisa «Copiado»', r.copia_codigo === 'TipoConsecutivoAsoc = 1' && /Copiado/.test(r.toast_copiar || ''), `${r.copia_codigo} · ${r.toast_copiar}`);
    v('«Copiar» del bloque copia el código', r.copia_bloque === SQL, r.copia_bloque);
    v('«Copiar respuesta» copia la respuesta entera', /^La cita facturada queda en/.test(r.copia_respuesta || '') && /```sql/.test(r.copia_respuesta || ''), r.copia_respuesta);
    v('la pregunta muestra su estado y cuánto tardó', /Respondida · tardó \d+ s/.test(r.meta_respondida || '') && /^Hoy \d\d:\d\d/.test(r.meta_respondida || ''), `${r.meta_pendiente} → ${r.meta_respondida}`);
    const tardo = /tardó (-?\d+) s/.exec(r.meta_respondida || '');
    v('«tardó» está presente y no es negativo', !!tardo && Number(tardo[1]) >= 0, r.meta_respondida);
    const t3 = r.tabla_390 || {};
    v('a 390 px la tabla no desborda por dentro y muestra la columna 2 como clave/valor',
      t3.scroll <= t3.cliente && t3.col2 === 2 && t3.col2_visibles === 2 && /Qué guarda/.test(t3.etiqueta || '') && (t3.texto || []).join('|') === 'Si la cita se facturó|Enlace a la factura', JSON.stringify(t3));
    v('sin red la cabecera dice «Sin conexión» y no «conectado»', /Sin conexión/.test(r.estado_sin_red || '') && !/conectado/i.test(r.estado_sin_red || ''), r.estado_sin_red);
    v('el borrador del compositor sobrevive a una recarga', r.borrador_tras_recargar === 'Borrador que debe sobrevivir', r.borrador_tras_recargar);
    v('en modo Nota el botón dice «Guardar» y explica que vuelve a Pregunta', /Guardar/.test(r.nota_boton || '') && /vuelves a Pregunta/.test(r.nota_ayuda || ''), `${r.nota_boton} · ${r.nota_ayuda}`);
    v('tras enviar una nota el modo vuelve a Pregunta', r.modo_tras_nota === 'true' && r.placeholder_tras_nota === 'Pregúntale a tu cerebro…', `${r.modo_tras_nota} · ${r.placeholder_tras_nota}`);
    v('la nota llegó al PC', notas.length === 1 && notas[0] === 'Nota de prueba desde el navegador', JSON.stringify(notas));
    v('sin red la pregunta queda «Sin enviar» y sale sola al volver, sin duplicarse', /Sin enviar/.test(r.sin_red_meta || '') && r.fichas_sin_red === 1, `${r.sin_red_meta} · fichas=${r.fichas_sin_red}`);
    v('el celular ve el PC conectado (latido, «visto hace»)', /conectado · visto hace/.test(r.estado_pc || ''), r.estado_pc);
    const tr = r.tras_recargar || {};
    v('tras recargar siguen la llave y el historial (2 fichas, 1 nota, separador de día)', tr.fichas === 2 && tr.notas === 1 && (tr.dias || []).length === 1 && /^Hoy · /.test(tr.dias[0]), JSON.stringify(tr));
    v('el historial guardado tiene 6 entradas sin duplicados ni «sin_enviar»', (r.hist_guardado || []).length === 6 && !(r.hist_guardado || []).some((x) => /sin_enviar/.test(x)), JSON.stringify(r.hist_guardado));
    v('la llave guardada en el celular no es exportable', r.llave_exportable === false, String(r.llave_exportable));
    v('el teclado no promete «Enviar» (sin enterkeyhint=send)', r.enterkeyhint === null, String(r.enterkeyhint));
    v('el segmento Pregunta/Nota responde a las flechas', r.flechas === true);
    v('solo una región aria-live (no la conversación entera)', JSON.stringify(r.aria_live) === JSON.stringify(['anuncio']), JSON.stringify(r.aria_live));
    v('el menú se cierra con Esc', r.menu_cierra_esc === true);
    v('«Desconectar» usa un diálogo propio que dice que el PC sigue conectado', /desconéctalo en la consola/.test(r.dialogo || ''), r.dialogo);
    v('a 390 y 1440 px no hay desborde horizontal', r.desborda_390 === false && r['desborda_1440'] === false, `${r.desborda_390} · ${r['desborda_1440']}`);
    v('sin violaciones de CSP', (r.csp || []).length === 0, JSON.stringify(r.csp));
    // Los fallos de red provocados a propósito (modo sin conexión) no cuentan.
    const errores = r.errores_consola.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e));
    v('sin errores en la consola del navegador (salvo los de red provocados)', errores.length === 0, errores.join(' | '));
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
