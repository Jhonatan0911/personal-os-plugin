#!/usr/bin/env node
/**
 * Pruebas de control de os-servidor.js (CO-030): levanta una instancia en un puerto de prueba y la ataca
 * como lo haría una página ajena (Host, Origin, token, acciones fuera de la lista, traversal). Cada caso
 * dice qué código espera; ninguno escribe en el estado. Correr antes de cada versión del plugin:
 *   node scripts/pruebas/os-servidor.prueba.js [--puerto 7399]
 * Sale con código 1 si algún control falla.
 */
'use strict';
// El total del cierre se cuenta de lo que de verdad se imprimió (antes era una suma fija que se quedaba atrás).
let totalControles = 0;
const logOriginal = console.log;
console.log = (...a) => { if (typeof a[0] === 'string' && /^(OK {3}|FALLO)/.test(a[0])) totalControles++; logOriginal(...a); };
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const i = process.argv.indexOf('--puerto');
const P = i > -1 ? Number(process.argv[i + 1]) : 7399;
const SRV = path.join(__dirname, '..', 'os-servidor.js');
const OS_HOME = process.env.PERSONAL_OS_HOME || path.join(os.homedir(), '.claude', 'personal-os');

function pedir({ metodo = 'GET', ruta = '/', host = `127.0.0.1:${P}`, cab = {}, cuerpo = null }) {
  return new Promise((ok) => {
    const req = http.request({ host: '127.0.0.1', port: P, method: metodo, path: ruta, headers: Object.assign({ Host: host }, cab) }, (res) => {
      let d = ''; res.on('data', (x) => { d += x; }); res.on('end', () => ok({ codigo: res.statusCode, d }));
    });
    req.on('error', (e) => ok({ codigo: 0, d: e.message }));
    if (cuerpo !== null) req.write(cuerpo);
    req.end();
  });
}

// fuentes.yaml de prueba: copia temporal (de --fuentes <ruta> si se da, o una sintética). Nunca el real.
const jF = process.argv.indexOf('--fuentes');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'os-srv-prueba-'));
const FUENTES = path.join(TMP, 'fuentes.yaml');
const SINTETICA = [
  'proyectos: []',
  'paso_produccion:',
  '  normativa: "N-0 · ejemplo"   # comentario',
  '  carpeta: null',
  '  entregables:',
  '    # un comentario dentro de la lista',
  '    - { id: funcional, nombre: "Especificación funcional: con dos puntos", archivos: ["funcional.*"], responsable: "líder" }',
  '    - { id: comunicado, nombre: "Comunicado de una página con diseño, con: coma", corto: "Comunicado", archivos: ["comunicado.*"] }',
  '    - { id: video, nombre: "Video tutorial", archivos: ["video*.mp4"], con: comunicado }',
  '    - id: manual',
  '      nombre: "Manual de usuario"',
  '      archivos: ["manual.*"]',
  '  aprobaciones:',
  '    - { id: cliente, nombre: "Aprobación del cliente" }',
  'otra_seccion:',
  '  omitir: ["no-es-de-paso"]',
  '',
].join('\r\n');
fs.writeFileSync(FUENTES, jF > -1 ? fs.readFileSync(process.argv[jF + 1]) : '﻿' + SINTETICA);
const ORIGINAL = fs.readFileSync(FUENTES);
/** El archivo sin las líneas `omitir:` del bloque paso_produccion (la única que el servidor puede tocar). */
function sinOmitir(buf) {
  const t = buf.toString('utf8'), eol = t.includes('\r\n') ? '\r\n' : '\n';
  let dentro = false;
  return t.split(eol).filter((l) => {
    if (/^paso_produccion:/.test(l)) dentro = true; else if (/^\S/.test(l)) dentro = false;
    return !(dentro && /^\s+omitir:\s*\[/.test(l));
  }).join(eol);
}

// Conexiones de BD de prueba: un descubierto con BOM, CRLF y un campo ajeno. Nunca los archivos reales.
const BD_DIR = path.join(TMP, 'bd-home');
const BD_DESC = path.join(TMP, 'descubrir');
const CLAVE = 'CLAVE-PRUEBA-' + Math.random().toString(36).slice(2, 10);
const BD_ARCH = path.join(BD_DESC, 'org', 'bd-uno.json');
fs.mkdirSync(path.dirname(BD_ARCH), { recursive: true });
fs.writeFileSync(BD_ARCH, '﻿' + JSON.stringify({ _comentario: 'ejemplo', ambiente: 'pruebas', servidor: 'servidor-ejemplo', usuario: 'lector',
  password: CLAVE, catalogos: ['BaseA'], modo_lectura: 'supervisado', modo_escritura: 'supervisado' }, null, 2).replace(/\n/g, '\r\n') + '\r\n');
fs.writeFileSync(path.join(BD_DESC, 'org', 'bd-sin-servidor.json'), '{"nada": true}');  // control: no se siembra

(async () => {
  // Las contraseñas van al almacén de credenciales del sistema: las pruebas usan su propio espacio de nombres.
const CRED_SERV = 'personal-os-bd-prueba-' + Math.random().toString(36).slice(2, 8);
const srv = spawn(process.execPath, [SRV, '--puerto', String(P), '--fuentes', FUENTES, '--bd-dir', BD_DIR, '--bd-descubrir', BD_DESC],
  { stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { PERSONAL_OS_CRED_SERVICIO: CRED_SERV, PERSONAL_OS_SIN_TELEGRAM: '1' }) });
const CRED_PY = path.join(__dirname, '..', 'lib', 'credenciales.py');
const credLeer = (cuenta) => require('child_process').spawnSync(process.platform === 'win32' ? 'python' : 'python3', [CRED_PY, 'leer', cuenta],
  { encoding: 'utf8', env: Object.assign({}, process.env, { PERSONAL_OS_CRED_SERVICIO: CRED_SERV }) });
const credBorrar = (cuenta) => require('child_process').spawnSync(process.platform === 'win32' ? 'python' : 'python3', [CRED_PY, 'borrar', cuenta],
  { env: Object.assign({}, process.env, { PERSONAL_OS_CRED_SERVICIO: CRED_SERV }) });
  srv.stderr.on('data', (d) => process.stderr.write('[srv] ' + d));
  // Espera a que el servidor responda (hasta 15 s): en un equipo lento arranca en más de un segundo.
  for (let i = 0; i < 150; i++) { if ((await pedir({ ruta: '/salud' })).codigo === 200) break; await new Promise((r) => setTimeout(r, 100)); }
  const pag = await pedir({ ruta: '/estado/consola.html' });
  const token = (pag.d.match(/OS_TOKEN\s*=\s*"([0-9a-f]+)"/) || [])[1];
  const O = `http://127.0.0.1:${P}`;
  const J = { 'Content-Type': 'application/json' };
  const T = (extra) => Object.assign({ Origin: O, 'X-OS-Token': token }, J, extra || {});
  const casos = [
    ['salud con Host propio', 200, { ruta: '/salud' }],
    ['salud con Host ajeno (DNS rebinding)', 403, { ruta: '/salud', host: 'evil.example:' + P }],
    ['la raíz lleva a la consola', 302, { ruta: '/' }],
    ['la consola trae el token y el módulo', 'token', null],
    ['el módulo de la app', 200, { ruta: '/plantillas/consola-app.js' }],
    ['estado', 200, { ruta: '/api/estado' }],
    ['indicadores', 200, { ruta: '/api/indicadores' }],
    ['traversal con ..', [403, 404], { ruta: '/estado/../../.claude/personal-os/config.json' }],
    ['traversal codificado', [403, 404], { ruta: '/estado/%2e%2e/%2e%2e/x.json' }],
    ['extensión no permitida', 403, { ruta: '/estado/algo.yaml' }],
    ['traversal por /_vendor', [403, 404], { ruta: '/_vendor/%2e%2e/%2e%2e/.claude/personal-os/config.json' }],
    ['módulo de identidad compartido', 200, { ruta: '/plantillas/identidad-agente.js' }],
    ['POST sin Origin', 403, { metodo: 'POST', ruta: '/api/accion/abrir', cab: Object.assign({ 'X-OS-Token': token }, J), cuerpo: '{}' }],
    ['POST con Origin ajeno', 403, { metodo: 'POST', ruta: '/api/accion/abrir', cab: T({ Origin: 'https://evil.example' }), cuerpo: '{}' }],
    ['POST sin token', 403, { metodo: 'POST', ruta: '/api/accion/abrir', cab: Object.assign({ Origin: O }, J), cuerpo: '{}' }],
    ['POST con token falso', 403, { metodo: 'POST', ruta: '/api/accion/abrir', cab: T({ 'X-OS-Token': 'a'.repeat(48) }), cuerpo: '{}' }],
    ['POST como formulario (no JSON)', 415, { metodo: 'POST', ruta: '/api/accion/abrir', cab: T({ 'Content-Type': 'text/plain' }), cuerpo: '{}' }],
    ['acción fuera de la lista', 404, { metodo: 'POST', ruta: '/api/accion/rm-rf', cab: T(), cuerpo: '{}' }],
    ['acción válida con destino inexistente (sin efecto)', 500, { metodo: 'POST', ruta: '/api/accion/abrir', cab: T(), cuerpo: '{"destino":"nada"}' }],
    ['exigencia con nivel inexistente (sin efecto)', 500, { metodo: 'POST', ruta: '/api/accion/exigencia', cab: T(), cuerpo: '{"nivel":"relajado"}' }],
    ['GET a una acción', 404, { ruta: '/api/accion/abrir' }],
    ['PUT', 405, { metodo: 'PUT', ruta: '/api/accion/abrir' }],
  ];
  let fallos = 0;
  for (const [nombre, espera, req] of casos) {
    let ok, obtenido;
    if (espera === 'token') { ok = !!token && token.length === 48 && pag.d.includes('/plantillas/consola-app.js'); obtenido = ok ? 'sí' : 'no'; }
    else { const r = await pedir(req); obtenido = r.codigo; ok = Array.isArray(espera) ? espera.includes(r.codigo) : r.codigo === espera; }
    if (!ok) fallos++;
    console.log(`${ok ? 'OK   ' : 'FALLO'} ${nombre}: esperado ${espera}, obtenido ${obtenido}`);
  }
  // ---- skills del Personal OS (⚙ Config · Skills, 25/11/2026)
  {
    const r = await pedir({ ruta: '/api/config/skills' });
    let s = []; try { s = JSON.parse(r.d).skills || []; } catch (_) { /* queda vacío y falla abajo */ }
    const pap = s.find((x) => x.nombre === 'paso-a-produccion');
    const okLista = r.codigo === 200 && s.length >= 5 && s.every((x) => /^[a-z0-9-]+$/.test(x.nombre));
    if (!okLista) fallos++;
    console.log(`${okLista ? 'OK   ' : 'FALLO'} skills: lista las del Personal OS (${s.length})`);
    const okAj = !!(pap && pap.ajustes && pap.ajustes.panel === 'paso-produccion' && pap.que_hace && pap.cuando)
      && s.filter((x) => x.ajustes).length === 1; // control: solo la que declara ajustes
    if (!okAj) fallos++;
    console.log(`${okAj ? 'OK   ' : 'FALLO'} skills: paso-a-produccion trae ajustes, qué hace y cuándo; las demás no`);
    // mapa de presentación (propuesta A, 25/11/2026): grupo de uso, título humano y una línea, en orden de grupo
    let grupos = []; try { grupos = JSON.parse(r.d).grupos || []; } catch (_) { /* falla abajo */ }
    const okMeta = !!pap && pap.grupo === 'Requerimientos' && pap.titulo === 'Paso a producción' && !!pap.corto
      && s.every((x) => grupos.includes(x.grupo) && x.titulo && typeof x.corto === 'string')
      && s.every((x, i) => i === 0 || grupos.indexOf(s[i - 1].grupo) <= grupos.indexOf(x.grupo));
    if (!okMeta) fallos++;
    console.log(`${okMeta ? 'OK   ' : 'FALLO'} skills: cada una trae grupo, título y línea, ordenadas por grupo`);
    // control negativo: una skill que no está en el mapa cae en «Otras» con el título desde su slug
    const desconocidas = s.filter((x) => x.grupo === 'Otras');
    // el título puede llevar tildes que el slug no tiene («estimacion» → «estimación»): se comparan sin ellas
    const sinTilde = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
    const okOtras = desconocidas.every((x) => sinTilde(x.titulo.toLowerCase()) === x.nombre.replace(/-/g, ' '));
    if (!okOtras) fallos++;
    console.log(`${okOtras ? 'OK   ' : 'FALLO'} skills: las que no están en el mapa van a «Otras» con su slug legible (${desconocidas.length})`);
    // agentes: la descripción también llega partida (qué hace / cuándo)
    const ra = await pedir({ ruta: '/api/config/agentes' });
    let ags = []; try { ags = JSON.parse(ra.d).agentes || []; } catch (_) { /* falla abajo */ }
    const okAg = ra.codigo === 200 && ags.length > 0 && ags.every((x) => typeof x.que_hace === 'string' && typeof x.cuando === 'string')
      && ags.every((x) => !/\s(?:Úsal[ao]|Use this)\b/i.test(x.que_hace));
    if (!okAg) fallos++;
    console.log(`${okAg ? 'OK   ' : 'FALLO'} agentes: «qué hace» sin la cola de «Úsalo…» y «cuándo» aparte (${ags.length})`);
  }
  // ---- permisos · bases de datos (25/11/2026; escribe SOLO en carpetas temporales)
  {
    const v = (nombre, ok, det) => { if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} bd: ${nombre}${det ? ` (${det})` : ''}`); };
    const post = (acc, obj, cab) => pedir({ metodo: 'POST', ruta: `/api/config/bd/${acc}`, cab: cab || T(), cuerpo: JSON.stringify(obj) });
    const g = await pedir({ ruta: '/api/config/bd' });
    const d = JSON.parse(g.d);
    const c = d.conexiones[0] || {};
    v('siembra solo los archivos con servidor', d.conexiones.length === 1 && c.nombre === 'bd-uno' && c.password_guardada === true, String(d.conexiones.length));
    v('GET nunca trae la contraseña', !g.d.includes(CLAVE) && !('password' in c));
    v('permisos por defecto (leer=preguntar, escrituras=bloqueado)', c.permisos && c.permisos.leer === 'preguntar' && c.permisos.borrar === 'bloqueado');
    v('revelar sin token: 403', (await post('revelar', { id: c.id }, Object.assign({ Origin: O }, J))).codigo === 403);
    const rv = JSON.parse((await post('revelar', { id: c.id })).d);
    v('revelar con token trae la contraseña', rv.ok && rv.password === CLAVE);
    v('acción desconocida: 400', (await post('guardar', { id: c.id, nombre: 'x', permisos: { dropear: 'automatico' } })).codigo === 400);
    v('modo desconocido: 400', (await post('guardar', { id: c.id, nombre: 'x', permisos: { leer: 'siempre' } })).codigo === 400);
    v('etiqueta inexistente: 400', (await post('guardar', { id: c.id, nombre: 'x', etiquetas: ['inventada'] })).codigo === 400);
    v('crear etiqueta propia', JSON.parse((await post('etiqueta', { etiqueta: 'reportes' })).d).ok === true);
    v('modo desconocido en una escritura: 400', (await post('guardar', { id: c.id, nombre: 'x', permisos: { actualizar: 'script' } })).codigo === 400);
    v('acción desconocida: 400', (await post('guardar', { id: c.id, nombre: 'x', permisos: { volar: 'automatico' } })).codigo === 400);
    const r1 = await post('guardar', { id: c.id, nombre: 'Base de ejemplo', motor: 'sqlserver', etiquetas: ['test', 'reportes'], password: '',
      permisos: { leer: 'automatico', crear: 'automatico', actualizar: 'preguntar' } });
    const f1 = JSON.parse(fs.readFileSync(BD_ARCH, 'utf8').replace(/^﻿/, ''));
    v('guardar pasa la contraseña vieja en claro al almacén', r1.codigo === 200 && !('password' in f1) && f1.password_en === 'almacen' && credLeer(c.id).stdout === CLAVE);
    v('el archivo ya no trae la contraseña', !fs.readFileSync(BD_ARCH, 'utf8').includes(CLAVE));
    v('revelar la lee del almacén', JSON.parse((await post('revelar', { id: c.id })).d).password === CLAVE);
    v('campos ajenos intactos', f1.ambiente === 'pruebas' && f1._comentario === 'ejemplo');
    v('sincroniza los campos heredados', f1.modo_lectura === 'automatico' && f1.modo_escritura === 'supervisado' && f1.permisos.actualizar === 'preguntar' && f1.permisos.crear === 'automatico' && f1.permisos.borrar === 'bloqueado');
    const crudo = fs.readFileSync(BD_ARCH, 'utf8');
    v('conserva BOM y CRLF', crudo.startsWith('﻿') && crudo.includes('\r\n') && !/[^\r]\n/.test(crudo));
    v('respaldo .antes-consola', fs.existsSync(BD_ARCH + '.antes-consola'));
    await post('guardar', { id: c.id, nombre: 'Base de ejemplo', password: 'NUEVA-' + CLAVE });
    v('guardar con contraseña la reemplaza en el almacén', credLeer(c.id).stdout === 'NUEVA-' + CLAVE && !fs.readFileSync(BD_ARCH, 'utf8').includes('NUEVA-'));
    const g2 = await pedir({ ruta: '/api/config/bd' });
    v('GET sigue sin contraseñas tras guardar', !g2.d.includes(CLAVE));
    const rn = JSON.parse((await post('guardar', { nombre: 'Nueva Conexión', motor: 'postgresql', servidor: 's', usuario: 'u', password: 'p1', catalogos: ['c'] })).d);
    const nueva = path.join(BD_DIR, 'conexiones', `${rn.id}.json`);
    v('crea una conexión nueva en su carpeta', rn.ok && fs.existsSync(nueva), rn.id);
    v('la conexión nueva guarda su contraseña en el almacén', credLeer(rn.id).stdout === 'p1' && !fs.readFileSync(nueva, 'utf8').includes('"password"'));
    v('quitar: respalda y saca del registro', JSON.parse((await post('quitar', { id: rn.id })).d).ok && !fs.existsSync(nueva)
      && fs.readdirSync(path.join(BD_DIR, '_papelera-conexiones')).some((f) => f.startsWith(rn.id)));
    v('quitar una creada por la consola borra su credencial', credLeer(rn.id).status === 4);
    credBorrar(c.id);
    await post('quitar', { id: c.id });
    v('quitar una descubierta no borra su archivo', fs.existsSync(BD_ARCH));
    v('revelar de algo ya quitado: 400', (await post('revelar', { id: c.id })).codigo === 400);
  }
  // ---- bot de Telegram: estado sin token, validación y candados (no guarda nada en el almacén)
  {
    const v = (nombre, ok, det) => { if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} telegram: ${nombre}${det ? ` (${det})` : ''}`); };
    const post = (acc, obj, cab) => pedir({ metodo: 'POST', ruta: `/api/config/telegram/${acc}`, cab: cab || T(), cuerpo: JSON.stringify(obj) });
    const g = await pedir({ ruta: '/api/config/telegram' });
    let d = {}; try { d = JSON.parse(g.d); } catch (_) { /* falla abajo */ }
    v('GET dice si hay token sin devolverlo', g.codigo === 200 && typeof d.token === 'boolean' && Array.isArray(d.chats) && !/\d{6,12}:[A-Za-z0-9_-]{30,}/.test(g.d), String(g.codigo));
    v('token sin el token de la consola: 403', (await post('token', { token: '1' }, Object.assign({ Origin: O }, J))).codigo === 403);
    const rt = await post('token', { token: 'esto-no-es-un-token' });
    v('token con forma inválida: 400 y no se guarda', rt.codigo === 400 && JSON.parse(rt.d).ok === false);
    v('revocar con id inválido: 400', (await post('revocar', { id: 'abc' })).codigo === 400);
    const sinTok = Object.assign({ Origin: O }, J);
    for (const acc of ['codigo', 'revocar', 'activo']) v(`${acc} sin el token de la consola: 403`, (await post(acc, { id: 1, activo: false }, sinTok)).codigo === 403);
    v('GET trae el aviso de avance y la última consulta del bot (sin el token)', typeof d.avance_min === 'number' && 'vivo' in d);
    // La página «Mi cerebro» se retiró: sus rutas ya no existen.
    v('celular: GET /api/config/movil ya no existe', (await pedir({ ruta: '/api/config/movil' })).codigo === 404);
    for (const acc of ['codigo', 'publicable', 'revocar']) {
      v(`celular: POST /api/config/movil/${acc} ya no existe`, (await pedir({ metodo: 'POST', ruta: `/api/config/movil/${acc}`, cab: T(), cuerpo: '{}' })).codigo === 404);
    }
  }
  // ---- paso a producción: qué se genera (escribe SOLO en la copia temporal)
  const PP = '/api/config/paso-produccion';
  const leerPP = async () => JSON.parse((await pedir({ ruta: PP })).d);
  const postPP = (omitir, cab) => pedir({ metodo: 'POST', ruta: PP, cab: cab || T(), cuerpo: JSON.stringify({ omitir }) });
  const ver = (nombre, ok, detalle) => { if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} ${nombre}${detalle ? ` (${detalle})` : ''}`); return ok; };
  let n = 0;
  const g0 = await leerPP(); n++;
  const ids = g0.entregables.map((e) => e.id);
  const hijo = g0.entregables.find((e) => e.con && ids.includes(e.con));
  const libre = g0.entregables.find((e) => !e.con && (!hijo || e.id !== hijo.con)) || g0.entregables[0];
  ver('pp: lee los entregables del bloque', g0.seccion && ids.length > 0 && !ids.includes('no-es-de-paso') && !ids.includes('cliente'), ids.join(','));
  if (jF < 0) {   // solo con el yaml sintético: `corto` opcional (positivo y negativo) y el «con:» dentro del nombre no cuenta
    const com = g0.entregables.find((e) => e.id === 'comunicado'), fun = g0.entregables.find((e) => e.id === 'funcional');
    n++; ver('pp: lee `corto` y lo deja null si falta', !!com && com.corto === 'Comunicado' && com.con === null && !!fun && fun.corto === null, JSON.stringify(com));
    n++; ver('pp: trae la fecha del archivo', typeof g0.actualizado === 'string' && !isNaN(Date.parse(g0.actualizado)));
  }
  n++; ver('pp: POST sin token', (await postPP([libre.id], Object.assign({ Origin: O }, J))).codigo === 403);
  n++; ver('pp: POST con Origin ajeno', (await postPP([libre.id], T({ Origin: 'https://evil.example' }))).codigo === 403);
  n++; ver('pp: id desconocido rechazado', (await postPP(['rm-rf'])).codigo === 400 && fs.readFileSync(FUENTES).equals(ORIGINAL));
  n++; ver('pp: omitir que no es lista', (await postPP('x')).codigo === 400 && fs.readFileSync(FUENTES).equals(ORIGINAL));
  n++; ver('pp: id de otra sección no cuenta', (await postPP(['no-es-de-paso'])).codigo === 400);
  n++; const r1 = await postPP([libre.id, libre.id]);
  ver('pp: crear omitir', r1.codigo === 200 && JSON.parse(r1.d).omitir.join() === libre.id);
  n++; ver('pp: el resto del archivo intacto byte a byte', sinOmitir(fs.readFileSync(FUENTES)) === sinOmitir(ORIGINAL));
  n++; ver('pp: respaldo .antes-omitir igual al original', fs.existsSync(FUENTES + '.antes-omitir') && fs.readFileSync(FUENTES + '.antes-omitir').equals(ORIGINAL));
  n++; ver('pp: GET refleja lo omitido', (await leerPP()).entregables.find((e) => e.id === libre.id).omitido === true);
  if (hijo) {
    n++; await postPP([hijo.con]);
    const e = (await leerPP()).entregables.find((x) => x.id === hijo.id);
    ver(`pp: «${hijo.id}» se omite con su padre «${hijo.con}»`, e.omitido === false && e.efectivo_omitido === true);
  }
  n++; const r2 = await postPP([]);
  ver('pp: quitar (se genera todo)', r2.codigo === 200 && (await leerPP()).entregables.every((e) => !e.omitido));
  n++; ver('pp: tras quitar, el resto sigue intacto', sinOmitir(fs.readFileSync(FUENTES)) === sinOmitir(ORIGINAL));
  n++; const bom = ORIGINAL.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]));
  const ahora = fs.readFileSync(FUENTES);
  ver('pp: conserva BOM y fin de línea', ahora.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])) === bom
    && ahora.toString('utf8').includes('\r\n') === ORIGINAL.toString('utf8').includes('\r\n'));

  // ---- Korteza 6: salud del sistema (solo lectura), consola nueva, oficina y fuentes empaquetadas
  {
    const ESTADOS = ['ok', 'degradado', 'caido', 'apagado', 'pendiente'];
    const s = await pedir({ ruta: '/api/salud/sistema' });
    let j = null; try { j = JSON.parse(s.d); } catch (_) { /* se reporta abajo */ }
    const ids = j && Array.isArray(j.componentes) ? j.componentes.map((c) => c.id) : [];
    ver('salud: GET responde 200 con componentes', s.codigo === 200 && ids.length > 0, `${s.codigo} · ${ids.join(',')}`);
    ver('salud: trae servidor, versión, trabajos, relojes del cerebro y Telegram',
      ['servidor', 'version', 'os', 'ram', 'consola', 'brief', 'barrido', 'destilado', 'sueno', 'grafo', 'nube', 'vectores', 'preguntas', 'telegram'].every((k) => ids.includes(k)));
    ver('salud: cada estado es uno de los permitidos', !!j && j.componentes.every((c) => ESTADOS.includes(c.estado)) && ['ok', 'degradado', 'caido'].includes(j.estado));
    ver('salud: nunca trae un token de bot', !/\d{6,12}:[A-Za-z0-9_-]{30,}/.test(s.d));
    ver('salud: POST no existe (es solo lectura)', (await pedir({ metodo: 'POST', ruta: '/api/salud/sistema', cab: T(), cuerpo: '{}' })).codigo === 404);
    ver('consola: inyecta salud.js y las fuentes empaquetadas', pag.d.includes('/plantillas/salud.js') && pag.d.includes('/plantillas/fuentes/fonts.css'));
    ver('consola: salud.js se sirve', (await pedir({ ruta: '/plantillas/salud.js' })).codigo === 200);
    const f = await new Promise((ok) => http.get({ host: '127.0.0.1', port: P, path: '/plantillas/fuentes/inter-400-700-latin.woff2', headers: { Host: `127.0.0.1:${P}` } },
      (res) => { res.resume(); ok(res); }).on('error', () => ok({ statusCode: 0, headers: {} })));
    ver('fuentes: woff2 empaquetada con su tipo', f.statusCode === 200 && /font\/woff2/.test(f.headers['content-type'] || ''));
    ver('oficina: /estado/oficina.html responde (la del plugin si no hay copia propia)', (await pedir({ ruta: '/estado/oficina.html' })).codigo === 200);
    ver('oficina: three.js empaquetado', (await pedir({ ruta: '/_vendor/three/three.module.js' })).codigo === 200);
    ver('telegram: encender sin booleano se rechaza sin escribir', (await pedir({ metodo: 'POST', ruta: '/api/config/telegram/activo', cab: T(), cuerpo: '{"activo":"si"}' })).codigo === 400);
  }

  // ---- Korteza 6: candado de Brief y Barrido y encendido de Telegram, en un servidor aparte con su propio config.json
  {
    const HOME2 = path.join(TMP, 'home-candado'); fs.mkdirSync(HOME2, { recursive: true });
    const lento = [process.execPath, '-e', 'setTimeout(()=>{},3000)'];
    const EST2 = path.join(TMP, 'estado-candado'); fs.mkdirSync(EST2, { recursive: true });
    fs.copyFileSync(path.join(__dirname, '..', '..', 'plantillas', 'consola.html'), path.join(EST2, 'consola.html'));
    fs.writeFileSync(path.join(HOME2, 'config.json'), JSON.stringify({ stateDir: EST2.replace(/\\/g, '/'), servidor: { acciones: {
      brief: { etiqueta: 'Brief', cmd: lento }, barrido: { etiqueta: 'Barrido', cmd: lento } } }, telegram: { activo: false } }, null, 2));
    const P2 = P + 1;
    const srv2 = spawn(process.execPath, [SRV, '--puerto', String(P2)], { stdio: ['ignore', 'pipe', 'pipe'],
      env: Object.assign({}, process.env, { PERSONAL_OS_HOME: HOME2, PERSONAL_OS_CRED_SERVICIO: CRED_SERV + '-k6' }) });
    const pedir2 = (o) => new Promise((ok) => {
      const req = http.request({ host: '127.0.0.1', port: P2, method: o.metodo || 'GET', path: o.ruta, headers: Object.assign({ Host: `127.0.0.1:${P2}` }, o.cab || {}) }, (res) => {
        let d = ''; res.on('data', (x) => { d += x; }); res.on('end', () => ok({ codigo: res.statusCode, d }));
      });
      req.on('error', (e) => ok({ codigo: 0, d: e.message })); if (o.cuerpo) req.write(o.cuerpo); req.end();
    });
    for (let i = 0; i < 150; i++) { if ((await pedir2({ ruta: '/salud' })).codigo === 200) break; await new Promise((r) => setTimeout(r, 100)); }
    const pag2 = await pedir2({ ruta: '/estado/consola.html' });
    const tok2 = (pag2.d.match(/OS_TOKEN\s*=\s*"([0-9a-f]+)"/) || [])[1] || null;
    const O2 = `http://127.0.0.1:${P2}`;
    const T2 = () => ({ Origin: O2, 'X-OS-Token': tok2 || 'x', 'Content-Type': 'application/json' });
    ver('candado: el servidor de prueba sirve la consola con su token', !!tok2, `${pag2.codigo}`);
    if (tok2) {
      const a1 = JSON.parse((await pedir2({ metodo: 'POST', ruta: '/api/accion/brief-consola', cab: T2(), cuerpo: '{}' })).d);
      const a2 = JSON.parse((await pedir2({ metodo: 'POST', ruta: '/api/accion/brief-consola', cab: T2(), cuerpo: '{}' })).d);
      ver('candado: el primer «Generar brief» lanza el trabajo', a1.ok === true && a1.en_curso === true, a1.mensaje);
      ver('candado: el segundo clic devuelve el que ya corre', a2.en_curso === true && /ya está corriendo/.test(a2.mensaje), a2.mensaje);
      const a3 = JSON.parse((await pedir2({ metodo: 'POST', ruta: '/api/accion/brief', cab: T2(), cuerpo: '{}' })).d);
      ver('candado: la acción directa «brief» no lanza un segundo brief', /ya está corriendo/.test(a3.mensaje || ''), a3.mensaje);
      const sal = JSON.parse((await pedir2({ ruta: '/api/salud/sistema' })).d);
      const br = sal.componentes.find((c) => c.id === 'brief');
      ver('salud: el brief en curso se ve en curso', !!br && br.en_curso === true);
      const b1 = JSON.parse((await pedir2({ metodo: 'POST', ruta: '/api/accion/barrido-ahora', cab: T2(), cuerpo: '{}' })).d);
      const b2 = JSON.parse((await pedir2({ metodo: 'POST', ruta: '/api/accion/barrido', cab: T2(), cuerpo: '{}' })).d);
      // Dos resultados correctos según la carrera con el brief de prueba (en el CI suele seguir corriendo):
      // o el brief aún corre y el candado brief/barrido rechaza los dos, o ya terminó, el barrido arranca y el segundo no.
      const briefSigue = /brief está corriendo/.test(b1.mensaje || '');
      ver('candado: «Barrer ahora» lanza y la acción directa no lanza otro',
        briefSigue ? (b1.en_curso !== true && /brief está corriendo/.test(b2.mensaje || ''))
                   : (b1.en_curso === true && /ya está corriendo/.test(b2.mensaje || '')),
        `${b1.mensaje} · ${b2.mensaje}`);
      const t1 = await pedir2({ metodo: 'POST', ruta: '/api/config/telegram/activo', cab: T2(), cuerpo: '{"activo":true}' });
      const cfg1 = JSON.parse(fs.readFileSync(path.join(HOME2, 'config.json'), 'utf8'));
      const tg1 = JSON.parse((await pedir2({ ruta: '/api/salud/sistema' })).d).componentes.find((c) => c.id === 'telegram');
      ver('telegram: encender escribe config.json y conserva lo demás', t1.codigo === 200 && cfg1.telegram.activo === true && !!cfg1.servidor.acciones.brief);
      ver('telegram: encendido sin token se ve caído (falta el token)', tg1 && tg1.estado === 'caido' && /token/.test(tg1.detalle), tg1 && tg1.detalle);
      await pedir2({ metodo: 'POST', ruta: '/api/config/telegram/activo', cab: T2(), cuerpo: '{"activo":false}' });
      const tg2 = JSON.parse((await pedir2({ ruta: '/api/salud/sistema' })).d).componentes.find((c) => c.id === 'telegram');
      ver('telegram: apagado se ve apagado', tg2 && tg2.estado === 'apagado');
      // Ajustes › Telegram con token de la consola, en este servidor de prueba (su propio estado y su propio almacén).
      const tc = await pedir2({ metodo: 'POST', ruta: '/api/config/telegram/codigo', cab: T2(), cuerpo: '{}' });
      const jc = JSON.parse(tc.d || '{}');
      ver('telegram: con token, el código de un solo uso sale con su vencimiento', tc.codigo === 200 && /^[A-Z2-9]{8}$/.test(jc.codigo || '') && !!Date.parse(jc.vence), tc.d.slice(0, 120));
      const est2 = fs.readFileSync(path.join(HOME2, 'telegram', 'estado.json'), 'utf8');
      ver('telegram: el código no queda en claro en disco', !!jc.codigo && !est2.includes(jc.codigo));
      ver('telegram: GET dice que hay un código vigente', !!JSON.parse((await pedir2({ ruta: '/api/config/telegram' })).d).codigo);
      const tokFalso = `${'4'.repeat(9)}:${'P'.repeat(35)}`;
      const tt = await pedir2({ metodo: 'POST', ruta: '/api/config/telegram/token', cab: T2(), cuerpo: JSON.stringify({ token: tokFalso }) });
      const gt = await pedir2({ ruta: '/api/config/telegram' });
      ver('telegram: con token, guardar el token del bot responde ok sin devolverlo', tt.codigo === 200 && !tt.d.includes(tokFalso), tt.d.slice(0, 120));
      ver('telegram: después el GET dice «hay token» y nunca lo trae', JSON.parse(gt.d).token === true && !gt.d.includes(tokFalso));
      const logSrv2 = (() => { try { return fs.readFileSync(path.join(HOME2, 'servidor.log'), 'utf8'); } catch (_) { return ''; } })();
      ver('telegram: el token del bot no aparece en el log del servidor', !logSrv2.includes(tokFalso));
      require('child_process').spawnSync(process.platform === 'win32' ? 'python' : 'python3', [CRED_PY, 'borrar', 'telegram-bot-token'],
        { env: Object.assign({}, process.env, { PERSONAL_OS_CRED_SERVICIO: CRED_SERV + '-k6' }) });
      ver('telegram: revocar un id que no está emparejado responde ok sin cambios', JSON.parse((await pedir2({ metodo: 'POST', ruta: '/api/config/telegram/revocar', cab: T2(), cuerpo: '{"id":12345}' })).d).revocado === false);
    }
    srv2.kill();
  }

  srv.kill();
  try { fs.unlinkSync(path.join(OS_HOME, `_servidor-${P}.json`)); } catch (_) { /* ya no estaba */ }
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) { /* temporal */ }
  console.log(fallos ? `\n${fallos} FALLO(S)` : `\nLos ${totalControles} controles pasan.`);
  process.exit(fallos ? 1 : 0);
})();
