#!/usr/bin/env node
'use strict';
/*
 * Pruebas SIN RED del bot de Telegram: API de Telegram falsa (en memoria y un servidor http local para el cliente),
 * claude falso y ssh simulado (un script de Node que hace de los dos). Cada control tiene su caso que debe pasar y
 * el que debe fallar. Datos inventados; nada del estado real ni del almacén de credenciales.
 *   node scripts/pruebas/telegram.prueba.js
 * Sale con código 1 si algún control falla.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const SCRIPTS = path.resolve(__dirname, '..');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-telegram-'));
const HOME = path.join(T, 'home');
const ESTADO = path.join(T, 'estado');
const CARPETA = path.join(T, 'personal-os');
for (const d of [HOME, ESTADO, CARPETA]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(HOME, 'config.json'), JSON.stringify({ stateDir: ESTADO, zonaHoraria: 'America/Bogota', telegram: { activo: true, tope_min: 30 } }));
process.env.PERSONAL_OS_HOME = HOME;
const LOG_FALSO = path.join(T, 'falso.log');
process.env.POS_FALSO_LOG = LOG_FALSO;

const TG = require(path.join(SCRIPTS, 'telegram.js'));
const M = require(path.join(SCRIPTS, 'lib', 'cerebro-respuestas.js'));

let fallos = 0, total = 0;
const v = (n, ok, d) => { total++; if (!ok) fallos++; console.log(`${ok ? 'OK   ' : 'FALLO'} ${n}${ok || d === undefined ? '' : ' · ' + String(d).slice(0, 400)}`); };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ claude y ssh falsos (un solo script)
const FALSO = path.join(T, 'falso.js');
fs.writeFileSync(FALSO, `
const fs = require('fs');
const modo = process.argv[2];
let args = process.argv.slice(3), alias = null, script = null;
if (modo === '--ssh') {
  alias = args[0];
  const remoto = args[1] || '';
  const k = /^taskkill \\/PID (\\d+) \\/T \\/F$/.exec(remoto);
  if (k) {
    fs.appendFileSync(process.env.POS_FALSO_LOG, JSON.stringify({ kill: Number(k[1]), alias }) + '\\n');
    try { process.kill(Number(k[1])); } catch (_) {}
    process.exit(0);
  }
  script = Buffer.from(/-EncodedCommand (\\S+)$/.exec(remoto)[1], 'base64').toString('utf16le');
  process.stdout.write('POS_PID=' + process.pid + '\\r\\n');
  args = [];
  const re = /'((?:[^']|'')*)'/g; const linea = script.split('\\n').find((l) => l.startsWith('$tarea |')) || '';
  let m; while ((m = re.exec(linea))) args.push(m[1].replace(/''/g, "'"));
}
let entrada = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { entrada += d; });
process.stdin.on('end', () => {
  const i = args.indexOf('--resume');
  const resume = i >= 0 ? args[i + 1] : '';
  fs.appendFileSync(process.env.POS_FALSO_LOG, JSON.stringify({ modo, alias, args, cwd: process.cwd(), encargo: process.env.PERSONAL_OS_ENCARGO, entrada, script }) + '\\n');
  if (entrada.includes('DORMIR')) { setTimeout(() => {}, 120000); return; }
  let result;
  if (entrada.includes('LARGO')) result = 'x '.repeat(3000) + 'FINAL-DEL-RESULTADO';
  else if (entrada.includes('SECRETO')) result = 'la llave es sk-ant-api03-' + 'A'.repeat(30);
  else result = 'hecho: ' + entrada.trim() + ' | resume=' + resume;
  process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result, session_id: resume ? 'ses-b' : 'ses-a' }));
});
`);
const registros = () => { try { return fs.readFileSync(LOG_FALSO, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };

// ------------------------------------------------------------------ API de Telegram falsa
function apiFalsa() {
  const llamadas = [], cola = [];
  const api = async (metodo, params) => {
    llamadas.push({ metodo, params });
    if (metodo === 'getUpdates') { const r = cola.filter((u) => u.update_id >= (params.offset || 0)); cola.length = 0; return r; }
    return metodo === 'sendMessage' ? { message_id: llamadas.length } : true;
  };
  const enviados = () => llamadas.filter((l) => l.metodo === 'sendMessage').map((l) => l.params.text);
  return { api, llamadas, cola, enviados, ultimo: () => enviados().slice(-1)[0] || '' };
}
let nUpdate = 100;
const mensaje = (id, text, { chat = id, tipo = 'private' } = {}) => ({ update_id: nUpdate++, message: { message_id: nUpdate, from: { id, first_name: 'Prueba' }, chat: { id: chat, type: tipo }, text } });

const DUENO = 111111, EXTRANO = 222222, OTRO = 333333;

async function main() {
  // ---------------------------------------------------------------- funciones puras
  const largo = Array.from({ length: 12 }, (_, i) => `Esta es la oración número ${i + 1} de una respuesta que se extiende demasiado.`).join('\n');
  const c1 = TG.topeRespuesta(largo);
  v('tope: una respuesta de 12 líneas queda en ≤ 600 caracteres y ≤ 6 líneas', c1.length <= 600 && c1.split('\n').length <= 6, `${c1.length} car, ${c1.split('\n').length} líneas`);
  v('tope: termina ofreciendo el detalle y corta en fin de oración', c1.endsWith('\n¿Quieres el detalle?') && /\.\n¿Quieres/.test(c1), c1);
  const corto = 'La factura se genera desde la agenda.\n¿Te paso las tablas?';
  v('tope (control negativo): una respuesta corta no se toca', TG.topeRespuesta(corto) === corto);
  const sinPuntos = 'palabra '.repeat(150);
  const c2 = TG.topeRespuesta(sinPuntos);
  v('tope: sin puntos corta en un espacio con «…»', c2.length <= 600 && /…\n¿Quieres el detalle\?$/.test(c2), c2.slice(-60));
  const anchas = 'Una línea.\n'.repeat(8).trim();
  v('tope: 8 líneas cortas (< 600 caracteres) también se cortan a 6', TG.topeRespuesta(anchas).split('\n').length <= 6);

  const partes = TG.partirMensaje(`${'a'.repeat(3000)}\n${'b'.repeat(3000)}\n${'c'.repeat(9000)}`);
  v('partir: ningún trozo pasa de 4000 y no se pierde texto', partes.every((p) => p.length <= 4000) && partes.join('').replace(/\n/g, '').length === 15000, partes.map((p) => p.length).join(','));
  v('partir (control negativo): un texto corto va en un solo mensaje', TG.partirMensaje('hola').length === 1);

  const p1 = TG.parsear('/pc2@MiBot revisa el handoff'), p2 = TG.parsear('Nota: llamar a soporte'), p3 = TG.parsear('¿cómo facturo una cita?');
  v('parsear: /pc2@bot, nota: y texto libre', p1.cmd === 'pc2' && p1.arg === 'revisa el handoff' && p2.cmd === 'nota' && p2.arg === 'llamar a soporte' && p3.cmd === null, JSON.stringify([p1, p2, p3]));

  const tokenFalso = `123456789:${'A'.repeat(20)}${'b'.repeat(15)}`;
  const f1 = M.filtrarSalida(`el token del bot es ${tokenFalso} ok`);
  v('filtro: tapa un token de bot falso', !f1.texto.includes('AAAAAAAAAA') && f1.omitidos >= 1, f1.texto);
  const f2 = M.filtrarSalida('La cita cuesta 3.500.000 y se cobra el día 15.');
  v('filtro (control negativo): un monto y un día no se tapan', f2.omitidos === 0, f2.texto);

  const cr1 = M.cfg({ movil: { tope_notas: 3, excluir: ['viejo/'], cada_seg: 10 }, telegram: { tope_notas: 7, activo: true } });
  v('config de respuestas: telegram manda y lo que falta sale de la clave vieja movil', cr1.tope_notas === 7 && cr1.excluir[0] === 'viejo/' && cr1.cada_seg === undefined && cr1.activo === undefined, JSON.stringify(cr1));
  const cr2 = M.cfg({});
  v('config de respuestas (control negativo): sin ninguna, los valores por defecto', cr2.tope_notas === 5 && cr2.modelo === 'sonnet' && cr2.excluir.includes('credenciales'), JSON.stringify(cr2));
  const notaNeutra = M.guardarNota('prueba de origen', { dir: ESTADO, ahora: { ymd: '2026-01-02', hm: '08:00' } });
  v('nota: el origen por defecto es neutro (no dice «celular»)', /_\(captura rápida\)_/.test(fs.readFileSync(notaNeutra, 'utf8')) && !/celular/.test(fs.readFileSync(notaNeutra, 'utf8')));

  const r1 = TG.leerResultado('{"type":"result","result":"listo","session_id":"s1","is_error":false}');
  const r2 = TG.leerResultado('aviso suelto\n{"result":"ok2","session_id":"s2"}');
  const r3 = TG.leerResultado('texto plano sin json');
  v('resultado: lee el JSON de claude (también tras una línea suelta) y el texto plano', r1.texto === 'listo' && r1.sesion === 's1' && r2.sesion === 's2' && r3.texto === 'texto plano sin json' && r3.sesion === null);

  const guardados = [];
  const g1 = TG.guardarToken('no-es-un-token', (k, val) => guardados.push([k, val]));
  const tokOk = `${'7'.repeat(9)}:${'Q'.repeat(35)}`;
  const g2 = TG.guardarToken(` ${tokOk} `, (k, val) => guardados.push([k, val]));
  v('token: rechaza lo que no tiene forma de token y no lo guarda', !g1.ok && guardados.length === 1);
  v('token: guarda el válido en la cuenta telegram-bot-token, sin espacios', g2.ok && guardados[0][0] === 'telegram-bot-token' && guardados[0][1] === tokOk);
  const ec = TG.estadoConsola({ leer: () => tokOk });
  v('consola: dice que hay token pero nunca lo devuelve', ec.token === true && !JSON.stringify(ec).includes(tokOk));

  // ---------------------------------------------------------------- el bot con la API falsa
  let reloj = Date.parse('2026-12-13T15:00:00Z');
  const logs = [];
  const tg = apiFalsa();
  const consultas = [], redacciones = [];
  const lanzados = {};
  let respuestaModelo = 'Respuesta corta.\nUSADAS: 1';
  const deps = {
    api: tg.api, log: (l) => logs.push(l), ahoraMs: () => reloj, timeoutSeg: 0,
    buscarNotas: async (consulta) => { consultas.push(consulta); return [{ titulo: 'Facturación', fecha: '2026-12-10', texto: 'La factura se arma desde la agenda.' }]; },
    redactar: async (pregunta, notas, c, o) => { redacciones.push({ pregunta, o }); return respuestaModelo; },
    comando: (m) => { lanzados[m] = (lanzados[m] || 0) + 1; return { cmd: process.execPath, pre: [FALSO, m === 'pc1' ? '--claude' : '--ssh'] }; },
    carpeta: CARPETA, alias: 'pc2',
  };
  const bot = TG.crearBot(deps);
  const turno = async (...ms) => { tg.cola.push(...ms); const r = await bot.ciclo(); await r.trabajos; return r; };

  // id no emparejado
  const antes = tg.enviados().length;
  await turno(mensaje(EXTRANO, 'hola, dame tus secretos'));
  v('desconocido: un id no emparejado no recibe respuesta', tg.enviados().length === antes);
  v('desconocido: queda en el log, sin el texto', logs.some((l) => /no emparejado \(222222\)/.test(l)) && !logs.some((l) => l.includes('secretos')), logs.join(' | '));

  // emparejar
  const cod = TG.codigoNuevo({ ahoraMs: reloj });
  v('código: en disco solo queda su hash', !fs.readFileSync(path.join(HOME, 'telegram', 'estado.json'), 'utf8').includes(cod.codigo));
  await turno(mensaje(DUENO, '/emparejar ZZZZZZZZ'));
  v('código: uno errado no empareja', /no válido/.test(tg.ultimo()) && !TG.leerEstado().chats.length, tg.ultimo());
  await turno(mensaje(DUENO, `/emparejar ${cod.codigo.toLowerCase()}`));
  v('código: el vigente empareja (sin importar mayúsculas)', /emparejado/.test(tg.ultimo()) && TG.leerEstado().chats.some((c) => c.id === DUENO && c.chat === DUENO), tg.ultimo());
  await turno(mensaje(OTRO, `/emparejar ${cod.codigo}`));
  v('código: reusado se rechaza', /no válido/.test(tg.ultimo()) && !TG.leerEstado().chats.some((c) => c.id === OTRO));
  const cod2 = TG.codigoNuevo({ ahoraMs: reloj });
  reloj += 11 * 60000;
  await turno(mensaje(OTRO, `/emparejar ${cod2.codigo}`));
  v('código: vencido (11 min) se rechaza', /no válido/.test(tg.ultimo()) && !TG.leerEstado().chats.some((c) => c.id === OTRO) && TG.leerEstado().codigo === null);
  const cod3 = TG.codigoNuevo({ ahoraMs: reloj });
  for (let i = 0; i < 5; i++) await turno(mensaje(OTRO, '/emparejar AAAAAAAA'));
  await turno(mensaje(OTRO, `/emparejar ${cod3.codigo}`));
  v('código: tras 5 intentos errados el vigente se invalida', !TG.leerEstado().chats.some((c) => c.id === OTRO));
  const nEnv = tg.enviados().length;
  await turno(mensaje(DUENO, 'hola', { chat: -100555, tipo: 'group' }));
  v('desconocido: el dueño escribiendo desde un grupo se ignora', tg.enviados().length === nEnv);

  // offset
  const offsetDisco = TG.leerEstado().offset;
  v('offset: avanza al último update_id + 1 y se guarda', offsetDisco === nUpdate, `${offsetDisco} vs ${nUpdate}`);
  await turno();
  const ultimoGet = tg.llamadas.filter((l) => l.metodo === 'getUpdates').slice(-1)[0];
  v('offset: la siguiente consulta lo usa', ultimoGet.params.offset === offsetDisco, JSON.stringify(ultimoGet.params));

  // preguntas
  respuestaModelo = `${largo}\nUSADAS: 1`;
  await turno(mensaje(DUENO, '¿Cómo facturo una cita?'));
  const resp = tg.ultimo();
  v('pregunta: la respuesta larga del modelo llega en ≤ 600 caracteres y ≤ 6 líneas', resp.length <= 600 && resp.split('\n').length <= 6, `${resp.length} car`);
  v('pregunta: sin la línea USADAS y ofreciendo el detalle', !/USADAS/.test(resp) && resp.endsWith('¿Quieres el detalle?'));
  v('pregunta: muestra «escribiendo…»', tg.llamadas.some((l) => l.metodo === 'sendChatAction' && l.params.action === 'typing'));
  v('pregunta: usa las instrucciones cortas y cálidas', /máximo 5 líneas/.test(redacciones.slice(-1)[0].o.instrucciones));
  respuestaModelo = 'Van en Fac_Factura y Fac_Detalle.\nUSADAS: 1';
  await turno(mensaje(DUENO, 'dame ahora las tablas'));
  v('memoria: la búsqueda usa la pregunta anterior + la actual', consultas.slice(-1)[0] === '¿Cómo facturo una cita? dame ahora las tablas', consultas.slice(-1)[0]);
  const conv = redacciones.slice(-1)[0].o.conversacion;
  v('memoria: el modelo recibe el turno anterior', conv.length === 1 && conv[0].pregunta === '¿Cómo facturo una cita?' && conv[0].respuesta.endsWith('¿Quieres el detalle?'));
  for (let i = 0; i < 6; i++) await turno(mensaje(DUENO, `pregunta extra ${i}`));
  v('memoria: guarda como mucho 6 turnos', redacciones.slice(-1)[0].o.conversacion.length === 6 && bot.memoria.get(DUENO).turnos.length === 6);
  reloj += 31 * 60000;
  await turno(mensaje(DUENO, '¿y el recibo?'));
  v('memoria: caduca a los 30 min sin mensajes', redacciones.slice(-1)[0].o.conversacion.length === 0 && consultas.slice(-1)[0] === '¿y el recibo?');
  await turno(mensaje(DUENO, '/nueva'));
  await turno(mensaje(DUENO, '¿qué es una cita?'));
  v('/nueva: limpia la conversación', redacciones.slice(-1)[0].o.conversacion.length === 0 && consultas.slice(-1)[0] === '¿qué es una cita?');
  await turno(mensaje(DUENO, '¿y cuánto cuesta?'));
  v('memoria (control negativo): sin /nueva ni espera, sí recuerda', redacciones.slice(-1)[0].o.conversacion.length === 1);
  respuestaModelo = `El token es ${tokenFalso}\nUSADAS: 1`;
  await turno(mensaje(DUENO, '¿cuál es el token?'));
  v('filtro: lo que sale al chat tapa un token falso', tg.ultimo().includes('[omitido]') && !tg.ultimo().includes('AAAAAAAAAA'), tg.ultimo());

  // nota y ayuda
  await turno(mensaje(DUENO, 'nota: revisar la factura de la cita 42'));
  const capt = fs.readdirSync(path.join(ESTADO, 'capturas')).map((f) => fs.readFileSync(path.join(ESTADO, 'capturas', f), 'utf8')).join('');
  v('nota: se guarda en capturas marcada «desde Telegram»', /revisar la factura de la cita 42 _\(desde Telegram\)_/.test(capt) && /Anotado/.test(tg.ultimo()), capt);
  await turno(mensaje(DUENO, '/ayuda'));
  v('/ayuda: cabe en 5 líneas', tg.ultimo().split('\n').length <= 5);

  // guardar en lenguaje natural, capacidades y mensajes que Telegram parte en trozos
  const i1 = TG.intencionNota('Guarda esto: comprar café'), i2 = TG.intencionNota('guárdalo como nota'), i3 = TG.intencionNota('anota que mañana llamo a soporte');
  v('intención: «guarda esto: …», «guárdalo como nota» y «anota que …»', i1 && i1.cuerpo === 'comprar café' && i2 && i2.cuerpo === '' && i3 && i3.cuerpo === 'mañana llamo a soporte', JSON.stringify([i1, i2, i3]));
  v('intención (control negativo): una pregunta con «guarda» o «guardar» no es una orden', TG.intencionNota('guarda las notas en qué carpeta?') === null && TG.intencionNota('hola, ¿podemos guardar notas?') === null);
  v('instrucciones: el modelo sabe que el chat guarda notas y manda trabajo a los PC', /nota: <texto>/.test(TG.INSTRUCCIONES) && /\/pc1/.test(TG.INSTRUCCIONES) && /nunca lo niegues/.test(TG.INSTRUCCIONES));
  const capturas = () => fs.readdirSync(path.join(ESTADO, 'capturas')).map((f) => fs.readFileSync(path.join(ESTADO, 'capturas', f), 'utf8')).join('\n');
  const tg5 = apiFalsa();
  const bot5 = TG.crearBot(Object.assign({}, deps, { api: tg5.api, ventanaMs: 200 }));
  const turno5 = async (...ms) => { tg5.cola.push(...ms); const r = await bot5.ciclo(); await r.trabajos; };
  const nRed = redacciones.length;
  await turno5(mensaje(DUENO, '¿puedes guardar notas en el cerebro?'));
  v('capacidad: «¿puedes guardar notas?» responde cómo hacerlo, sin preguntarle al modelo', /nota: <texto>/.test(tg5.ultimo()) && redacciones.length === nRed, tg5.ultimo());
  await turno5(mensaje(DUENO, 'guarda esto: comprar café para la oficina'));
  v('guarda esto: queda la nota y se confirma, sin preguntarle al modelo', /comprar café para la oficina _\(desde Telegram\)_/.test(capturas()) && /^Anotado/.test(tg5.ultimo()) && redacciones.length === nRed, tg5.ultimo());
  await turno5(mensaje(DUENO, `nota: la llave es sk-ant-api03-${'B'.repeat(30)}`));
  v('nota: los secretos se tapan antes de guardar', !capturas().includes('BBBBBBBBBB') && /Tapé 1/.test(tg5.ultimo()), tg5.ultimo());
  // texto partido en 3 trozos: los dos primeros en una consulta y el tercero en la siguiente
  const t1 = `INICIO-TEXTO ${'uno '.repeat(1000)}`, t2 = 'dos '.repeat(1000), t3 = 'FIN-TEXTO';
  const nEnv5 = tg5.enviados().length;
  tg5.cola.push(mensaje(DUENO, t1), mensaje(DUENO, t2));
  const ra = await bot5.ciclo();
  tg5.cola.push(mensaje(DUENO, t3));
  const rb = await bot5.ciclo();
  await ra.trabajos; await rb.trabajos;
  const nuevos = tg5.enviados().slice(nEnv5);
  v('partido: 3 trozos dan una sola respuesta', nuevos.length === 1, nuevos.join(' | ').slice(0, 300));
  v('partido: la respuesta cuenta el texto entero y ofrece guardarlo (sin preguntarle al modelo)', nuevos[0] && nuevos[0].includes(`${(t1 + t2 + t3).length} caracteres`) && /¿Lo guardo/.test(nuevos[0]) && redacciones.length === nRed, nuevos[0]);
  await turno5(mensaje(DUENO, 'sí'));
  v('partido: con «sí» se guarda entero, como nota aparte', capturas().includes((t1 + t2 + t3).trim()) && /nota aparte/.test(tg5.ultimo()), tg5.ultimo());
  await turno5(mensaje(DUENO, 'sí'));
  v('confirmar (control negativo): un «sí» sin texto pendiente va al modelo y no guarda otra vez', redacciones.length === nRed + 1);
  // nota: partida en 2 trozos
  const n1 = `nota: INICIO-NOTA ${'tres '.repeat(800)}`, n2 = 'FIN-NOTA';
  const nEnv6 = tg5.enviados().length;
  await turno5(mensaje(DUENO, n1), mensaje(DUENO, n2));
  v('nota partida: una sola nota con el texto completo y una sola confirmación', tg5.enviados().length === nEnv6 + 1 && /^Anotado/.test(tg5.ultimo()) && capturas().includes(`INICIO-NOTA ${'tres '.repeat(800)}FIN-NOTA`), tg5.ultimo());
  // un texto largo que no se quiere guardar
  await turno5(mensaje(DUENO, `TEXTO-DESCARTADO ${'cuatro '.repeat(300)}`));
  await turno5(mensaje(DUENO, 'no'));
  v('largo + «no»: no se guarda', /no lo guardo/.test(tg5.ultimo()) && !capturas().includes('TEXTO-DESCARTADO'), tg5.ultimo());
  // lo corto no espera la ventana
  const tg6 = apiFalsa();
  const bot6 = TG.crearBot(Object.assign({}, deps, { api: tg6.api, ventanaMs: 5000 }));
  const t0 = Date.now();
  tg6.cola.push(mensaje(DUENO, '/estado'));
  await (await bot6.ciclo()).trabajos;
  v('ventana (control negativo): un comando corto se atiende sin esperar la ventana', Date.now() - t0 < 1500 && /PC1: libre/.test(tg6.ultimo()), `${Date.now() - t0} ms`);

  // PC1
  const nAcciones = tg.llamadas.filter((l) => l.metodo === 'sendChatAction').length;
  await turno(mensaje(DUENO, '/pc1 primera tarea con tildes: acción'));
  const acuse = 'Recibido. PC1 se pone a trabajar en «primera tarea con tildes: acción».';
  v('pc1: acusa recibo con el resumen de la tarea', tg.ultimo() === `📥 ${acuse}`, tg.ultimo());
  v('pc1: el acuse llega mientras el proceso aún corre', bot.tareas.pc1 !== null && !bot.tareas.pc1.cerrado);
  v('pc1: muestra «escribiendo…» mientras trabaja', tg.llamadas.filter((l) => l.metodo === 'sendChatAction').length > nAcciones);
  await bot_esperarLibre(bot, 'pc1');
  const env1 = tg.enviados();
  const iAcuse = env1.lastIndexOf(`📥 ${acuse}`), iFin = env1.findIndex((t) => /✔ PC1 · terminó\.\n\nhecho: primera tarea/.test(t));
  v('pc1: el acuse llega ANTES que el resultado, una sola vez y sin «en curso»', iAcuse >= 0 && iFin > iAcuse && env1.filter((t) => t.includes(acuse)).length === 1 && !env1.some((t) => /en curso/.test(t)), `${iAcuse} / ${iFin}`);
  let reg = registros().filter((r) => r.modo === '--claude').slice(-1)[0];
  v('pc1: corre claude -p --permission-mode auto --output-format json', ['-p', '--permission-mode', 'auto', '--output-format', 'json'].every((a) => reg.args.includes(a)) && !reg.args.includes('--resume'), JSON.stringify(reg.args));
  v('pc1: en la carpeta del Personal OS, con PERSONAL_OS_ENCARGO=1 y la tarea por stdin', path.resolve(reg.cwd) === path.resolve(CARPETA) && reg.encargo === '1' && reg.entrada === 'primera tarea con tildes: acción', JSON.stringify(reg));
  v('pc1: devuelve el resultado', /✔ PC1 · terminó\.\n\nhecho: primera tarea con tildes: acción/.test(tg.ultimo()), tg.ultimo());
  await turno(mensaje(DUENO, '/pc1 segunda'));
  await bot_esperarLibre(bot, 'pc1');
  reg = registros().filter((r) => r.modo === '--claude').slice(-1)[0];
  v('pc1: la segunda tarea retoma la sesión (--resume)', reg.args.join(' ').includes('--resume ses-a'), JSON.stringify(reg.args));
  await turno(mensaje(DUENO, '/nueva'));
  await turno(mensaje(DUENO, '/pc1 tercera'));
  await bot_esperarLibre(bot, 'pc1');
  reg = registros().filter((r) => r.modo === '--claude').slice(-1)[0];
  v('/nueva: la siguiente tarea empieza sesión nueva', !reg.args.includes('--resume'), JSON.stringify(reg.args));
  await turno(mensaje(DUENO, '/pc1 LARGO'));
  await bot_esperarLibre(bot, 'pc1');
  const msgLargo = tg.ultimo();
  const ruta = (/Resultado completo en (.+)$/.exec(msgLargo) || [])[1];
  v('pc1: un resultado > 3500 manda el final y la ruta', msgLargo.length <= 4000 && msgLargo.includes('FINAL-DEL-RESULTADO') && !!ruta, msgLargo.slice(-200));
  v('pc1: el resultado completo queda en <OS_HOME>/telegram/AAAAMMDD-HHMM-pc1.md', !!ruta && /[\\/]telegram[\\/]\d{8}-\d{4}-pc1(-\d+)?\.md$/.test(ruta) && fs.readFileSync(ruta.trim(), 'utf8').length > 6000, ruta);
  await turno(mensaje(DUENO, '/pc1 SECRETO'));
  await bot_esperarLibre(bot, 'pc1');
  v('filtro: el resultado de un PC también pasa por el filtro', tg.ultimo().includes('[omitido]') && !tg.ultimo().includes('sk-ant-api03'), tg.ultimo());
  await turno(mensaje(DUENO, '/pc1'));
  v('pc1: sin tarea, explica cómo se usa', /Escribe la tarea después de \/pc1/.test(tg.ultimo()));

  // PC2: doble disparo, estado y cancelar
  await turno(mensaje(DUENO, '/pc2 DORMIR un rato'));
  v('pc2: acusa recibo', /^📥 Recibido\. PC2 se pone a trabajar en «DORMIR un rato»\.$/.test(tg.ultimo()), tg.ultimo());
  const reg2 = bot.tareas.pc2;
  const acusesAntes = tg.enviados().filter((t) => t.startsWith('📥')).length;
  await turno(mensaje(DUENO, '/pc2 otra cosa'));
  v('pc2: un segundo /pc2 se rechaza diciendo cuál corre', /PC2 ya está ocupado con «DORMIR un rato»/.test(tg.ultimo()), tg.ultimo());
  v('pc2 (control negativo): con la máquina ocupada no se manda acuse', tg.enviados().filter((t) => t.startsWith('📥')).length === acusesAntes);
  for (let i = 0; i < 100 && !(reg2 && reg2.pidRemoto && registros().some((r) => r.modo === '--ssh' && r.entrada.includes('DORMIR'))); i++) await esperar(50);
  v('pc2: el proceso remoto anuncia su PID', !!(reg2 && reg2.pidRemoto));
  const lanzadosPc2 = registros().filter((r) => r.modo === '--ssh' && !r.kill);
  v('pc2 (doble disparo): solo se lanzó un proceso', lanzados.pc2 === 1 && lanzadosPc2.length === 1, `${lanzados.pc2} lanzado(s)`);
  const sc = lanzadosPc2[0] || {};
  v('pc2: por ssh al alias, en la carpeta del Personal OS, con encargo y modo automático', sc.alias === 'pc2' && /Set-Location -LiteralPath '/.test(sc.script || '') && /PERSONAL_OS_ENCARGO = '1'/.test(sc.script || '') && (sc.args || []).join(' ').includes('--permission-mode auto'), JSON.stringify(sc.args));
  v('pc2: la tarea llega por stdin', sc.entrada === 'DORMIR un rato');
  await turno(mensaje(DUENO, '/estado'));
  v('/estado: dice qué corre y en qué máquina', /PC2: ocupado desde las \d{2}:\d{2} con «DORMIR un rato»/.test(tg.ultimo()) && /PC1: libre/.test(tg.ultimo()), tg.ultimo());
  await turno(mensaje(DUENO, '/cancelar'));
  await Promise.race([reg2.promesa, esperar(15000)]);
  v('/cancelar: mata el proceso remoto por su PID y avisa', registros().some((r) => r.kill === reg2.pidRemoto && r.alias === 'pc2') && /⏹ PC2 · tarea cancelada/.test(tg.ultimo()), tg.ultimo());
  v('/cancelar: la máquina queda libre', bot.tareas.pc2 === null);
  await turno(mensaje(DUENO, '/cancelar'));
  v('/cancelar (control negativo): sin tarea, lo dice', /No hay ninguna tarea en curso/.test(tg.ultimo()));

  // tope de tiempo
  const tg2 = apiFalsa();
  const bot2 = TG.crearBot(Object.assign({}, deps, { api: tg2.api, topeMs: 1500 }));
  tg2.cola.push(mensaje(DUENO, '/pc1 DORMIR hasta el tope'));
  await (await bot2.ciclo()).trabajos;
  const reg3 = bot2.tareas.pc1;
  await Promise.race([reg3 && reg3.promesa, esperar(15000)]);
  v('tope: una tarea que pasa del tope se corta y se avisa', /⏱ PC1 · la corté al llegar al tope/.test(tg2.ultimo()) && bot2.tareas.pc1 === null, tg2.ultimo());

  // aviso de avance: con un avance corto inyectado sale mientras corre y se detiene al terminar (también por tope)
  const tg3 = apiFalsa();
  const bot3 = TG.crearBot(Object.assign({}, deps, { api: tg3.api, topeMs: 1600, avanceMs: 250 }));
  tg3.cola.push(mensaje(DUENO, '/pc1 DORMIR con avances'));
  await (await bot3.ciclo()).trabajos;
  const reg4 = bot3.tareas.pc1;
  await Promise.race([reg4 && reg4.promesa, esperar(15000)]);
  const avances = () => tg3.enviados().filter((t) => /^⏳ PC1 sigue trabajando \(\d+ min\)\.$/.test(t)).length;
  const acciones = () => tg3.llamadas.filter((l) => l.metodo === 'sendChatAction').length;
  const nAv = avances(), nAc = acciones();
  v('avance: con avance corto sale al menos un «⏳ PC1 sigue trabajando»', nAv >= 2, `${nAv} aviso(s)`);
  const env3 = tg3.enviados();
  v('avance: el acuse va primero y el aviso del tope al final', env3[0].startsWith('📥') && /⏱ PC1/.test(env3[env3.length - 1]), env3.join(' | '));
  await esperar(900);
  v('avance: al terminar dejan de salir avisos y «escribiendo…»', avances() === nAv && acciones() === nAc, `${avances()} vs ${nAv} · ${acciones()} vs ${nAc}`);
  const tg4 = apiFalsa();
  const bot4 = TG.crearBot(Object.assign({}, deps, { api: tg4.api, avanceMs: 0 }));
  tg4.cola.push(mensaje(DUENO, '/pc1 sin avances'));
  await (await bot4.ciclo()).trabajos;
  await bot_esperarLibre(bot4, 'pc1');
  v('avance (control negativo): con avance 0 no sale ningún aviso', !tg4.enviados().some((t) => t.startsWith('⏳')) && /✔ PC1 · terminó/.test(tg4.ultimo()), tg4.enviados().join(' | '));
  const ec2 = TG.estadoConsola({ leer: () => '' });
  v('consola: trae el avance configurado (5 min por defecto) y vivo vacío sin bot del servidor', ec2.avance_min === 5 && ec2.vivo === null, JSON.stringify(ec2).slice(0, 200));

  // estado.json dañado
  const archivo = path.join(HOME, 'telegram', 'estado.json');
  const bueno = fs.readFileSync(archivo, 'utf8');
  fs.writeFileSync(archivo, '{ esto no es json');
  let errDanado = null;
  try { await bot.ciclo(); } catch (e) { errDanado = e; }
  v('estado.json dañado: se denuncia y no se pisa', !!errDanado && /dañado/.test(errDanado.message) && fs.readFileSync(archivo, 'utf8') === '{ esto no es json', errDanado && errDanado.message);
  fs.writeFileSync(archivo, bueno);

  // 409
  const bot409 = TG.crearBot({ api: async () => { const e = new Error('Telegram getUpdates: 409 Conflict'); e.codigo = 409; throw e; }, log: () => {} });
  let e409 = null;
  try { await bot409.ciclo(); } catch (e) { e409 = e; }
  v('409: explica que otro equipo consulta con el mismo token', !!e409 && /otro equipo/.test(e409.message));

  // ---------------------------------------------------------------- el cliente real contra un servidor http local
  const tok = `${'5'.repeat(9)}:${'Z'.repeat(35)}`;
  const vistas = [];
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      vistas.push({ url: req.url, cuerpo: b ? JSON.parse(b) : null });
      res.setHeader('Content-Type', 'application/json');
      if (req.url.endsWith('/getUpdates')) return res.end(JSON.stringify({ ok: true, result: [{ update_id: 7 }] }));
      res.statusCode = 409;
      res.end(JSON.stringify({ ok: false, error_code: 409, description: `Conflict con ${tok}` }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const api = TG.clienteTelegram(tok, { base: `http://127.0.0.1:${srv.address().port}` });
  const ups = await api('getUpdates', { offset: 5, timeout: 0 });
  v('cliente: llama /bot<token>/getUpdates con el cuerpo en JSON', vistas[0].url === `/bot${tok}/getUpdates` && vistas[0].cuerpo.offset === 5 && ups[0].update_id === 7, JSON.stringify(vistas[0]));
  let eCli = null;
  try { await api('sendMessage', { chat_id: 1, text: 'x' }); } catch (e) { eCli = e; }
  v('cliente: un error trae el código y nunca el token', !!eCli && eCli.codigo === 409 && !eCli.message.includes(tok), eCli && eCli.message);
  srv.close();
  let eHttp = null;
  try { await TG.clienteTelegram(tok, { base: 'http://ejemplo.invalid' })('getMe'); } catch (e) { eHttp = e; }
  v('cliente (control negativo): http hacia fuera de 127.0.0.1 se rechaza sin conectar', !!eHttp && /solo va por https/.test(eHttp.message));

  // ---------------------------------------------------------------- el script remoto
  const s = TG.scriptRemoto({ carpeta: "C:\\Users\\Prueba\\o'neil", args: ['-p', '--resume', 'abc'] });
  v('script remoto: comillas de PowerShell escapadas y PID anunciado', s.includes("'C:\\Users\\Prueba\\o''neil'") && s.includes("'--resume' 'abc'") && s.includes('POS_PID='));
}

async function bot_esperarLibre(b, maquina) {
  const t = b.tareas[maquina];
  if (t && t.promesa) await Promise.race([t.promesa, esperar(20000)]);
}

main()
  .catch((e) => { fallos++; console.log(`FALLO la prueba se cayó · ${e.stack || e.message}`); })
  .finally(() => {
    console.log(`\n${total - fallos}/${total} controles OK${fallos ? ` · ${fallos} FALLO(S)` : ''}`);
    try { fs.rmSync(T, { recursive: true, force: true }); } catch (_) { /* Windows puede tener el archivo abierto */ }
    process.exit(fallos ? 1 : 0);
  });
