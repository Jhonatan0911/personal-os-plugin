'use strict';
/*
 * Pruebas SIN RED del cerebro en el celular (4.29.0): cifrado de punta a punta compatible con WebCrypto (el
 * «celular» de la prueba es el WebCrypto de Node, el mismo API del navegador), filtro de salida, lectura de os-buscar
 * y el ciclo del trabajador contra un buzón falso en memoria. Datos inventados; nada del estado real.
 *   node scripts/pruebas/movil-sin-red.js        (también la corre instalacion-limpia.prueba.js)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const SCRIPTS = path.resolve(__dirname, '..');
const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => Buffer.from(u8).toString('base64');
const deB64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));

/** Lo que hará la página del celular, con el mismo API del navegador. */
async function celularNuevo() {
  const par = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const publica = b64(new Uint8Array(await subtle.exportKey('raw', par.publicKey)));
  return { par, publica };
}
async function claveCelular(cel, publicaPc, dispositivoId) {
  const pc = await subtle.importKey('raw', deB64(publicaPc), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const bits = await subtle.deriveBits({ name: 'ECDH', public: pc }, cel.par.privateKey, 256);
  const base = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('personal-os-movil-v1'), info: enc.encode(dispositivoId) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const aadDe = (id, dir) => enc.encode(`personal-os-movil|${id}|${dir}`);
async function cifrarCel(clave, obj, id, dir) {
  const nonce = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const c = await subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aadDe(id, dir) }, clave, enc.encode(JSON.stringify(obj)));
  return { nonce: b64(nonce), cifrado: b64(new Uint8Array(c)) };
}
async function descifrarCel(clave, nonce, cifrado, id, dir) {
  const c = await subtle.decrypt({ name: 'AES-GCM', iv: deB64(nonce), additionalData: aadDe(id, dir) }, clave, deB64(cifrado));
  return JSON.parse(dec.decode(c));
}

async function probar(v, T) {
  const MC = require(path.join(SCRIPTS, 'lib', 'movil-cifrado.js'));
  const M = require(path.join(SCRIPTS, 'cerebro-movil.js'));
  const lanza = async (f) => { try { await f(); return false; } catch (_) { return true; } };

  // ---- cifrado PC ↔ celular (WebCrypto)
  const pc = MC.parNuevo();
  v('llave del PC: la pública se reconstruye de la privada', MC.publicaDe(pc.privada) === pc.publica);
  const cel = await celularNuevo();
  const ID = '11111111-2222-3333-4444-555555555555';
  const kPc = MC.claveDispositivo(pc.privada, cel.publica, ID);
  const kCel = await claveCelular(cel, pc.publica, ID);
  const preg = { t: 'pregunta', texto: '¿En qué tabla guardo la cita facturada? ñandú, canción' };
  const e1 = await cifrarCel(kCel, preg, ID, 'entrada');
  v('celular → PC: el PC descifra lo que cifró WebCrypto', JSON.stringify(MC.descifrar(kPc, e1.nonce, e1.cifrado, ID, 'entrada')) === JSON.stringify(preg));
  v('el texto cifrado no trae el texto en claro', !Buffer.from(e1.cifrado, 'base64').toString('latin1').includes('tabla'));
  const s1 = MC.cifrar(kPc, { t: 'respuesta', texto: 'En Pre_Rel_Presupuesto_Cita.' }, ID, 'salida');
  v('PC → celular: WebCrypto descifra lo que cifró el PC', (await descifrarCel(kCel, s1.nonce, s1.cifrado, ID, 'salida')).texto === 'En Pre_Rel_Presupuesto_Cita.');
  const alterado = Buffer.from(e1.cifrado, 'base64'); alterado[3] ^= 1;
  v('control: un byte alterado no descifra', await lanza(() => MC.descifrar(kPc, e1.nonce, alterado.toString('base64'), ID, 'entrada')));
  v('control: otro dispositivo (datos asociados) no descifra', await lanza(() => MC.descifrar(kPc, e1.nonce, e1.cifrado, ID.replace('1', '9'), 'entrada')));
  v('control: la dirección cambiada no descifra', await lanza(() => MC.descifrar(kPc, e1.nonce, e1.cifrado, ID, 'salida')));
  const otroPc = MC.parNuevo();
  v('control: otra llave de PC no descifra', await lanza(() => MC.descifrar(MC.claveDispositivo(otroPc.privada, cel.publica, ID), e1.nonce, e1.cifrado, ID, 'entrada')));
  v('control: una llave pública que no es P-256 se rechaza', await lanza(() => MC.claveDispositivo(pc.privada, Buffer.alloc(65, 7).toString('base64'), ID)));

  // ---- filtro de salida
  const f = M.filtrarSalida('JWT eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk, cédula 1023456789, password=Hola123, postgres://u:clave@host/db');
  v('filtro: tapa JWT, cédula, contraseña y cadena de conexión', f.omitidos === 4 && !/eyJ|1023456789|Hola123|clave@/.test(f.texto), f.texto);
  const n = M.filtrarSalida('Pre_FacturarCitaParticular escribe en Fac_Factura (TipoConsecutivoAsoc=4); VIVACO-2705, 8115 tramas, 2026-12-02 y 3.500.000.');
  v('control: no toca tablas, issues, fechas, cifras ni montos', n.omitidos === 0, n.texto);

  // ---- fuentes que el modelo dice haber usado
  const notasF = [{ titulo: 'A', fecha: '2026-11-28' }, { titulo: 'B', fecha: '2025-03-04' }, { titulo: 'C' }];
  const rU = await M.responderPregunta('x', { buscarNotas: async () => notasF, redactar: async () => 'Va en la tabla X.\nUSADAS: 3, 1, 9' });
  v('fuentes: solo las usadas (y se ignoran números fuera de rango), cada una { titulo, fecha }', rU.texto === 'Va en la tabla X.'
    && JSON.stringify(rU.fuentes) === '[{"titulo":"C","fecha":null},{"titulo":"A","fecha":"2026-11-28"}]', JSON.stringify(rU));
  const rF = await M.responderPregunta('x', { buscarNotas: async () => [{ titulo: 'Nota con 1023456789 adentro', fecha: 'mañana' }], redactar: async () => 'Ok.' });
  v('control: una fecha mal formada sale null y el título pasa por el filtro de salida',
    rF.fuentes.length === 1 && rF.fuentes[0].fecha === null && !/1023456789/.test(rF.fuentes[0].titulo), JSON.stringify(rF.fuentes));
  const rN = await M.responderPregunta('x', { buscarNotas: async () => notasF, redactar: async () => 'No está.\nUSADAS: ninguna' });
  v('fuentes: «ninguna» deja la lista vacía', rN.texto === 'No está.' && rN.fuentes.length === 0, JSON.stringify(rN));
  const rS = await M.responderPregunta('x', { buscarNotas: async () => notasF, redactar: async () => 'Sin la línea.' });
  v('control: si el modelo no dice cuáles, van todas las leídas', rS.fuentes.length === 3 && rS.texto === 'Sin la línea.');

  // ---- os-buscar y exclusiones
  const salida = '## Resultados por relevancia\n  C:/x/estado/hechos/E-492 — Facturar en 0 la cita, mesa.md  (12)\n    12: objetos: [...]\n' +
    '  C:/x/estado/personas/ana.md  (3)\n  C:/x/conocimiento/CO-086-cifras.md  (2)\n    … 9 más (usa --todo)\n';
  const rutas = M.parsearOsBuscar(salida);
  v('os-buscar: lee las rutas en orden (con espacios y guiones largos)', rutas.length === 3 && rutas[0].endsWith('E-492 — Facturar en 0 la cita, mesa.md'), JSON.stringify(rutas));
  v('exclusión: personas/ queda fuera y lo demás no', M.excluida(rutas[1], ['personas/']) && !M.excluida(rutas[0], ['personas/']));
  v('término principal: la palabra con contenido más larga', M.terminoPrincipal('¿Cómo facturo una cita, en qué tabla guardo?') === 'facturo');

  // ---- fecha de cada nota (frontmatter actualizado > fecha > creado; si no, la de modificación del archivo)
  const NF = fs.mkdtempSync(path.join(T, 'notas-'));
  const nota = (nombre, texto, mtime) => { const p = path.join(NF, nombre); fs.writeFileSync(p, texto, 'utf8'); if (mtime) fs.utimesSync(p, mtime, mtime); return p; };
  const n1 = M.leerNota(nota('a.md', '﻿---\r\ntitulo: "Nota inventada A"\r\ncreado: 2025-01-02\r\nfecha: 2026-05-06\r\nactualizado: 2026-11-28T10:00:00-05:00\r\n---\r\n\r\nCuerpo.\r\n'));
  v('fecha: «actualizado» manda sobre «fecha» y «creado» (con BOM y CRLF)', n1.fecha === '2026-11-28' && n1.titulo === 'Nota inventada A', JSON.stringify(n1));
  const n2 = M.leerNota(nota('b.md', '---\nfecha: "2025-07-15"\ncreado: 2024-01-01\n---\n# Nota inventada B\n'));
  v('fecha: sin «actualizado» toma «fecha»', n2.fecha === '2025-07-15' && n2.titulo === 'Nota inventada B', JSON.stringify(n2));
  const n3 = M.leerNota(nota('c.md', '---\nactualizado: pendiente\ncreado: 2024-02-03\n---\nTexto.\n'));
  v('control: una fecha inválida se salta y cae a la siguiente', n3.fecha === '2024-02-03', JSON.stringify(n3));
  const n4 = M.leerNota(nota('d.md', '# Sin frontmatter\nfecha: 2020-01-01 (esto es cuerpo, no frontmatter)\n', new Date(2026, 9, 7, 12, 0, 0)));
  v('control: sin frontmatter usa la fecha de modificación (y no lee «fecha:» del cuerpo)', n4.fecha === '2026-10-07', JSON.stringify(n4));
  const grande = M.leerNota(nota('e.md', `---\nfecha: 2026-01-09\n---\n# Grande\n${'x'.repeat(400000)}\n`));
  v('nota grande: lee la fecha y recorta el texto sin cargarla entera', grande.fecha === '2026-01-09' && grande.texto.length === 3500 && grande.titulo === 'Grande');

  // ---- ciclo del trabajador contra un buzón falso
  const buzon = { mensajes: [], latidos: 0 };
  const llavePublicaDisp = cel.publica;
  const enviar = async (obj, creado = new Date().toISOString()) => {
    const c = await cifrarCel(kCel, obj, ID, 'entrada');
    buzon.mensajes.push({ id: buzon.mensajes.length + 1, direccion: 'entrada', estado: 'pendiente', creado, ...c });
  };
  const rpc = async (nombre, a) => {
    if (nombre === 'pc_latido') { buzon.latidos++; return null; }
    if (nombre === 'pc_pendientes') {
      const p = buzon.mensajes.filter((m) => m.direccion === 'entrada' && m.estado === 'pendiente').slice(0, a.p_limite);
      p.forEach((m) => { m.estado = 'procesando'; });
      return p.map((m) => ({ id: m.id, dispositivo: ID, llave_publica: llavePublicaDisp, nonce: m.nonce, cifrado: m.cifrado, creado: m.creado }));
    }
    if (nombre === 'pc_responder') {
      buzon.mensajes.find((m) => m.id === a.p_entrada).estado = a.p_estado;
      buzon.mensajes.push({ id: buzon.mensajes.length + 1, direccion: 'salida', responde_a: a.p_entrada, nonce: a.p_nonce, cifrado: a.p_cifrado, estado: 'listo' });
      return buzon.mensajes.length;
    }
    throw new Error(`rpc inesperada ${nombre}`);
  };
  const D = fs.mkdtempSync(path.join(T, 'movil-'));
  const ahora = { ymd: '2026-01-02', hm: '09:15' };
  await enviar({ t: 'pregunta', texto: '¿Dónde se guarda la cita facturada?' });
  await enviar({ t: 'nota', texto: 'Revisar el tope de VIVACO-0000 mañana' }, new Date(Date.now() - 20 * 60000).toISOString());
  buzon.mensajes.push({ id: 3, direccion: 'entrada', estado: 'pendiente', creado: new Date().toISOString(), nonce: e1.nonce, cifrado: alterado.toString('base64') });
  const errores = [];
  const r = await M.ciclo({ rpc, privada: pc.privada, forzarLatido: true, version: 't',
    responderPregunta: async (p) => ({ texto: `Respuesta a: ${p} · clave=NoDebeSalir`.replace(/clave=\S+/, '[omitido]'),
      fuentes: [{ titulo: 'E-492', fecha: '2026-11-28' }, { titulo: 'Nota sin fecha', fecha: null }] }),
    guardarNota: (t) => M.guardarNota(t, { dir: D, ahora }), alError: (id, e) => errores.push(id) });
  v('ciclo: 2 procesados, 1 error (el alterado) y latido', r.procesados === 2 && r.errores === 1 && buzon.latidos === 1 && errores[0] === 3, JSON.stringify(r));
  const salidas = buzon.mensajes.filter((m) => m.direccion === 'salida');
  const resp = await descifrarCel(kCel, salidas[0].nonce, salidas[0].cifrado, ID, 'salida');
  v('ciclo: la respuesta llega cifrada al celular con sus fuentes y su fecha', resp.t === 'respuesta' && /cita facturada/.test(resp.texto)
    && resp.fuentes[0].titulo === 'E-492' && resp.fuentes[0].fecha === '2026-11-28' && resp.tarde === false, JSON.stringify(resp.fuentes));
  v('control: una fuente sin fecha viaja igual (fecha null)', resp.fuentes.length === 2 && resp.fuentes[1].titulo === 'Nota sin fecha' && resp.fuentes[1].fecha === null);
  const notaOk = await descifrarCel(kCel, salidas[1].nonce, salidas[1].cifrado, ID, 'salida');
  v('ciclo: la nota vieja se marca «tarde»', notaOk.t === 'nota_ok' && notaOk.tarde === true);
  const cap = fs.readFileSync(path.join(D, 'capturas', '2026-01-02.md'), 'utf8');
  v('nota: queda en capturas con hora y origen', /- 09:15 · Revisar el tope de VIVACO-0000 mañana _\(desde el celular\)_/.test(cap), cap);
  const err = await descifrarCel(kCel, salidas[2].nonce, salidas[2].cifrado, ID, 'salida');
  v('ciclo: el mensaje alterado recibe un error cifrado y queda en error', err.t === 'error' && buzon.mensajes[2].estado === 'error');
  const r2 = await M.ciclo({ rpc, privada: pc.privada, ahoraMs: Date.now() + 1000 });
  v('ciclo: sin pendientes no hace nada (ni repite el latido antes de 30 s)', r2.procesados === 0 && buzon.latidos === 1);
  const r3 = await M.ciclo({ rpc, privada: pc.privada, ahoraMs: Date.now() + 31000 });
  v('ciclo: pasados 30 s vuelve a latir (el celular lo da por apagado a los 75 s)', r3.latido === true && buzon.latidos === 2);

  // ---- enlace de emparejamiento
  const enl = M.enlaceEmparejar({ pagina: 'https://ejemplo.github.io/movil/', url: 'https://abc.supabase.co', publicable: 'sb_publishable_x', publicaPc: pc.publica, esq: 'cerebro', codigo: 'cod' });
  const datos = JSON.parse(Buffer.from(enl.split('#emparejar=')[1], 'base64url').toString('utf8'));
  v('enlace: viaja en el fragmento (#), no en la ruta ni en la consulta', enl.startsWith('https://ejemplo.github.io/movil/#emparejar=') && datos.p === pc.publica && datos.c === 'cod' && datos.e === 'cerebro');
  v('control: el enlace no trae la llave privada del PC', !enl.includes(pc.privada) && !JSON.stringify(datos).includes(pc.privada));

  // ---- consola (4.31.0): clave publicable, estado, código con QR y desconectar
  const jwt = (rol) => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ role: rol })).toString('base64url'), 'firma'].join('.');
  v('publicable: acepta sb_publishable_ y la anon heredada', M.validarPublicable('sb_publishable_abcdefghij123').ok && M.validarPublicable(jwt('anon')).ok);
  v('control: rechaza la secreta, la service_role, vacío y basura',
    !M.validarPublicable('sb_secret_abcdefghij123').ok && !M.validarPublicable(jwt('service_role')).ok && !M.validarPublicable('').ok && !M.validarPublicable('hola').ok);
  const guardadas = {};
  const gp = M.guardarPublicable(' ﻿sb_publishable_abcdefghij123 ', (k, x) => { guardadas[k] = x; });
  v('publicable: se guarda limpia en su cuenta', gp.ok && guardadas['cerebro-supabase-publica'] === 'sb_publishable_abcdefghij123');
  v('control: una secreta no se guarda', !M.guardarPublicable('sb_secret_abcdefghij123', (k, x) => { guardadas[k] = x; }).ok && Object.keys(guardadas).length === 1);

  const secretos = { 'cerebro-supabase-url': 'https://abc.supabase.co', 'cerebro-supabase-service-role': 'llave-falsa', 'cerebro-movil-llave-pc': pc.privada };
  const leer = (k) => secretos[k] || '';
  const llamadas = [];
  const rpcC = async (n, a) => { llamadas.push([n, a]); if (n === 'pc_dispositivos') return [{ id: 'x', nombre: 'Cel de prueba', estado: 'ACT', creado: new Date().toISOString(), visto: null, inactivado: null }]; if (n === 'pc_revocar') return true; return null; };
  const est = await M.estadoConsola({ rpc: rpcC, leer });
  v('consola: estado con nube, llave, sin publicable y el dispositivo', est.nube && est.llave && !est.publicable && est.dispositivos.length === 1 && est.dispositivos[0].nombre === 'Cel de prueba');
  v('control: el estado no trae llaves', !JSON.stringify(est).includes('llave-falsa') && !JSON.stringify(est).includes(pc.privada));
  let sinPub = ''; try { await M.codigoConsola({ rpc: rpcC, leer }); } catch (e) { sinPub = e.message; }
  v('consola: sin clave publicable no genera enlace', /publicable/.test(sinPub) && !llamadas.some(([n]) => n === 'pc_codigo'));
  secretos['cerebro-supabase-publica'] = 'sb_publishable_abcdefghij123';
  const cod = await M.codigoConsola({ minutos: 99, rpc: rpcC, leer });
  const llamada = llamadas.find(([n]) => n === 'pc_codigo');
  const cod2 = JSON.parse(Buffer.from(cod.enlace.split('#emparejar=')[1], 'base64url').toString('utf8')).c;
  v('consola: el código va al buzón solo como hash y con tope de 60 min', cod.minutos === 60 && llamada[1].p_codigo_hash === require('../lib/movil-cifrado.js').sha256hex(cod2) && !JSON.stringify(llamada).includes(cod2));
  v('consola: el QR es cuadrado y del tamaño de su versión', cod.qr.n === 17 + 4 * cod.qr.version && cod.qr.filas.length === cod.qr.n && cod.qr.filas.every((f) => /^[01]+$/.test(f) && f.length === cod.qr.n));
  v('consola: desconectar valida el id', await M.revocarConsola('00000000-0000-4000-8000-000000000000', { rpc: rpcC, leer }) === true);
  let malId = false; try { await M.revocarConsola("x' or 1=1", { rpc: rpcC, leer }); } catch (_) { malId = true; }
  v('control: un id que no es uuid no llega al buzón', malId && llamadas.filter(([n]) => n === 'pc_revocar').length === 1);

  // ---- lo de hoy (4.33.0): la bitácora entra a la respuesta, sin ruido de notificaciones
  const estB = path.join(T, 'estado-bit');
  fs.mkdirSync(path.join(estB, 'bitacora'), { recursive: true });
  fs.writeFileSync(path.join(estB, 'bitacora', '2030-01-09.md'), '# Bitácora\n## 18:00\n- **OS:** ayer: se revisó el tablero de Cliente A\n', 'utf8');
  fs.writeFileSync(path.join(estB, 'bitacora', '2030-01-10.md'), '﻿# Bitácora — 2030-01-10\r\n## 09:00\r\n- **Tú:** <task-notification> <summary>flujograma terminado</summary></task-notification>\r\n'
    + '## 10:15\r\n- **Tú:** ¿ya llegó el flujograma de Proveedor X?\r\n- **OS:** Pedido el flujograma de sedes a Persona B; todavía no contesta.\r\n'
    + '## 11:00\r\n- **OS:** Publicada la versión 9.1 de la herramienta.\r\n', 'utf8');
  fs.writeFileSync(path.join(estB, 'bitacora', '2030-01-11.md'), '## 08:00\n- **OS:** mañana: no debe entrar\n', 'utf8');
  const b = M.bitacoraReciente('¿ya mandaron el flujograma?', { dir: estB, hoy: '2030-01-10' });
  v('bitácora: trae la línea que nombra el tema, con su hora', b && /\[hoy 10:15\] Hecho\/resumen: Pedido el flujograma de sedes/.test(b.texto), b && b.texto);
  v('bitácora: también lo último del día aunque no nombre el tema', b && /versión 9\.1/.test(b.texto), b && b.texto);
  v('control: las notificaciones de tareas no entran', b && !/task-notification|flujograma terminado/.test(b.texto), b && b.texto);
  v('control: un día posterior a hoy no entra', b && !/no debe entrar/.test(b.texto) && /2030-01-09/.test(b.texto), b && b.texto);
  v('control: sin carpeta de bitácora no hay nota', M.bitacoraReciente('x', { dir: path.join(T, 'no-existe'), hoy: '2030-01-10' }) === null);
}

module.exports = { probar };

if (require.main === module) {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-movil-'));
  process.env.PERSONAL_OS_HOME = path.join(T, 'os-home');
  let fallos = 0;
  const v = (n, ok, d) => { if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} ${n}${ok || !d ? '' : ' · ' + String(d).slice(0, 300)}`); };
  probar(v, T)
    .catch((e) => v('la prueba corre sin excepciones', false, e && e.stack))
    .finally(() => {
      fs.rmSync(T, { recursive: true, force: true });
      console.log(fallos ? `\n${fallos} control(es) fallan.` : '\nCerebro en el celular (sin red): todo funciona.');
      process.exit(fallos ? 1 : 0);
    });
}
