#!/usr/bin/env node
/*
 * Personal OS — bot de Telegram: preguntarle al cerebro, enseñarle notas y mandar trabajo al PC1 o al PC2.
 *
 * Corre dentro del servidor de la consola como un reloj más (os-servidor.js → telegramReloj). Solo consulta hacia
 * api.telegram.org por long polling (getUpdates con timeout de 25 s): sin puertos abiertos, sin webhook y sin
 * dependencias (https de Node). Un solo equipo puede consultar con el mismo token: si dos lo hacen, Telegram responde 409.
 *
 *   node telegram.js --resumen        # configuración, token presente (sí/no) y chats emparejados
 *   node telegram.js --codigo         # código de emparejamiento de un solo uso (10 min)
 *   node telegram.js --revocar <id>   # saca un id de la lista de emparejados
 *
 * config.json → telegram = { activo, tope_min (30), avance_min (5; 0 lo apaga), modelo ("sonnet"), tope_notas (5),
 *   excluir ([...]), contexto_reciente (true), ssh (alias del PC2; por defecto equipo.worker.ssh o «pc2»),
 *   carpeta (la del Personal OS en el PC1), carpeta_pc2 (la del PC2; por defecto la misma ruta), claude (ruta en el
 *   PC1), claude_pc2 (ruta en el PC2) }. Las claves de las respuestas que no estén aquí se leen de config.json → movil
 *   (instalaciones que las tenían ahí); ver lib/cerebro-respuestas.js.
 * El token del bot vive en el almacén de credenciales (cuenta telegram-bot-token); nunca en config ni en un log.
 * <OS_HOME>/telegram/estado.json guarda el offset de getUpdates, la lista de ids emparejados y el hash del código
 * vigente. La conversación y las sesiones de los PC viven solo en la memoria del proceso.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const C = require('./lib/comun.js');
const Cf = require('./lib/cerebro-cifrado.js');
const R = require('./lib/cerebro-respuestas.js');
const W = require('./probar-en-worker.js');

const CUENTA_TOKEN = 'telegram-bot-token';
const LIMITE_MENSAJE = 4000;          // Telegram corta en 4096; se deja margen
const TOPE_CHARS = 600;
const TOPE_LINEAS = 6;
const OFRECER = '¿Quieres el detalle?';
const MEMORIA_TURNOS = 6;
const MEMORIA_MS = 30 * 60000;
const CODIGO_MS = 10 * 60000;
const CODIGO_INTENTOS = 5;            // tras 5 códigos errados el vigente se invalida: no se puede adivinar a fuerza
const RESULTADO_MAX = 3500;
const MAQUINAS = { pc1: 'PC1', pc2: 'PC2' };

const cfg = () => Object.assign({ activo: false, tope_min: 30, avance_min: 5, modelo: 'sonnet', tope_notas: 5 }, C.config().telegram || {});
const TIC_ESCRIBIENDO = 4000;         // Telegram borra «escribiendo…» a los 5 s: se renueva cada 4

// Mensajes partidos: Telegram corta en trozos de 4096 un texto más largo. Un mensaje de 3000+ caracteres abre un grupo
// y los que lleguen del mismo chat hasta VENTANA_MS después del último se atienden juntos, como un solo mensaje.
const UMBRAL_TROZO = 3000;
const VENTANA_MS = 2500;
const TOPE_ESPERA_MS = 15000;         // un grupo nunca espera más que esto desde su primer trozo
const TOPE_TROZOS = 40;
const UMBRAL_LARGO = 1500;            // un texto así de largo sin orden explícita se ofrece guardar, no se pregunta al modelo
const CANDIDATO_MS = 30 * 60000;      // cuánto espera un texto largo a que el usuario diga «sí» para guardarlo

const AYUDA = [
  'Esto es lo que sé hacer:',
  '· Pregúntame lo que quieras de tu cerebro y te respondo corto.',
  '· nota: <texto> o «guarda esto: <texto>» lo guarda en tu cerebro; si pegas un texto largo te pregunto si lo guardo.',
  '· /pc1 <tarea> o /pc2 <tarea> pone a trabajar a ese PC; /estado y /cancelar.',
  '· /nueva olvida la conversación y empezamos de cero.',
].join('\n');

/** Lo que este chat sabe hacer. El modelo no lo encuentra en las notas: si no se le dice, lo niega. */
const CAPACIDADES = [
  'Lo que este chat sabe hacer no sale de las notas, y nunca lo niegues aunque una nota diga otra cosa:',
  '- guardar notas en el cerebro: el usuario escribe «nota: <texto>» o «guarda esto: <texto>», y si pega un texto largo el chat le ofrece guardarlo;',
  '- mandar trabajo al PC1 o al PC2 con /pc1 <tarea> y /pc2 <tarea>, ver cómo va con /estado y cortarlo con /cancelar;',
  '- /nueva olvida la conversación y /ayuda lista todo esto.',
  'Si pregunta qué puedes hacer o cómo guardar algo, respóndele con esto.',
];

const INSTRUCCIONES = [
  'Eres el asistente del cerebro personal del usuario y le respondes por Telegram, en su celular.',
  'Responde en español, en tono cálido de colega, en máximo 5 líneas cortas.',
  'Responde SOLO lo que preguntó. Si hay más detalle útil (tablas, columnas, pasos), ofrécelo en una sola línea final corta, sin darlo.',
  'La conversación previa sirve para entender a qué se refiere ahora («eso», «dame ahora las tablas»); no repitas lo que ya dijiste.',
  'No uses Markdown (ni asteriscos, ni almohadillas, ni tablas): Telegram lo muestra tal cual.',
  ...R.REGLAS_NOTAS,
  ...CAPACIDADES,
].join('\n');

// ------------------------------------------------------------------ pedir que se guarde algo, en lenguaje natural
const VERBO_NOTA = /^\s*(?:(?:oye|hola|porfa|por\s+favor)[\s,!.]+)*(?:gu[aá]rd(?:a|alo|ala|ame|amelo|amela|ar)|an[oó]t(?:a|alo|ala|ame|amelo|ar)|ap[uú]nt(?:a|alo|ala|ame|ar)|registr(?:a|alo|ala|ar))(?![\p{L}\p{N}])/iu;
const RELLENO_NOTA = /^((?:[\s,]|esto|eso|lo\s+siguiente|este\s+texto|esta\s+nota|como\s+(?:una\s+)?nota|en\s+(?:el\s+|mi\s+|tu\s+)?cerebro|en\s+(?:las\s+|mis\s+|tus\s+)?notas|por\s+favor|porfa)*)(?:[:\-–—.!]|\n|que\s|$)/iu;
const SI = /^\s*(?:s[ií]|sip|dale|ok(?:ay)?|va|listo|claro|hazlo|de\s+una)(?:[\s,!.]+(?:s[ií]|gu[aá]rdal[oa]|porfa|por\s+favor|dale|gracias))*[\s!.]*$/iu;
const NO = /^\s*(?:no|nop|nel|no\s+gracias|no\s+lo\s+guardes|d[eé]jalo|olv[ií]dalo|era\s+una\s+pregunta)[\s!.]*$/iu;
const PREGUNTA_CAPACIDAD = /\b(?:puedes|puedo|podemos|podr[ií]as|se\s+pueden?|sabes|es\s+posible)\b[^?\n]{0,60}?\b(?:guardar|anotar|apuntar|notas?)\b|\bqu[eé]\s+(?:sabes|puedes)\s+hacer\b/iu;

/**
 * ¿El texto es una orden de guardar («guarda esto: …», «anótalo en el cerebro», «anota que …»)? Devuelve { cuerpo }
 * (vacío si no trae texto: «guárdalo como nota») o null. Solo cuenta si tras el verbo vienen palabras de relleno y un
 * separador; «guarda las notas en qué carpeta?» es una pregunta, no una orden.
 */
function intencionNota(texto) {
  const t = String(texto || '');
  const v = VERBO_NOTA.exec(t);
  if (!v) return null;
  const resto = t.slice(v[0].length);
  const m = RELLENO_NOTA.exec(resto);
  return m ? { cuerpo: resto.slice(m[0].length).trim() } : null;
}

/** Une los trozos de un mensaje que Telegram partió, en orden. Si el corte no cayó en un espacio, los separa con un salto. */
function unirTrozos(partes) {
  return partes.reduce((a, b) => (!a ? b : a + (/\s$/.test(a) || /^\s/.test(b) ? '' : '\n') + b), '');
}

// ------------------------------------------------------------------ estado en disco
const dirTelegram = () => path.join(C.OS_HOME, 'telegram');
const archivoEstado = () => path.join(dirTelegram(), 'estado.json');

/**
 * Lee estado.json. Si existe y no se puede leer, lanza en vez de seguir con uno vacío: perder la lista de emparejados
 * o el offset en silencio haría que el bot ignorara al dueño o repitiera órdenes ya atendidas.
 */
function leerEstado() {
  let t;
  try { t = fs.readFileSync(archivoEstado(), 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { offset: 0, chats: [], codigo: null };
    throw new Error(`no se pudo leer ${archivoEstado()}: ${e.code || e.message}`);
  }
  let j;
  try { j = JSON.parse(t.replace(/^\uFEFF/, '')); } catch (_) { throw new Error(`${archivoEstado()} está dañado (no es JSON): revísalo o bórralo para empezar de cero`); }
  return {
    offset: Number.isInteger(j.offset) && j.offset > 0 ? j.offset : 0,
    chats: Array.isArray(j.chats) ? j.chats.filter((c) => c && Number.isInteger(c.id) && Number.isInteger(c.chat)) : [],
    codigo: j.codigo && typeof j.codigo.hash === 'string' ? j.codigo : null,
  };
}

function guardarEstado(e) {
  fs.mkdirSync(dirTelegram(), { recursive: true });
  const tmp = `${archivoEstado()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(e, null, 2), 'utf8');
  fs.renameSync(tmp, archivoEstado());
}

const sha256 = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sin 0/O ni 1/I: se dicta y se copia sin confusión

/** Código de un solo uso para emparejar un chat. Solo su hash queda en disco. */
function codigoNuevo({ ahoraMs = Date.now() } = {}) {
  let codigo = '';
  for (let i = 0; i < 8; i++) codigo += ALFABETO[crypto.randomInt(ALFABETO.length)];
  const e = leerEstado();
  e.codigo = { hash: sha256(codigo), vence: ahoraMs + CODIGO_MS, intentos: 0 };
  guardarEstado(e);
  return { codigo, minutos: CODIGO_MS / 60000, vence: new Date(ahoraMs + CODIGO_MS).toISOString() };
}

/** Empareja from.id + chat.id si el código es el vigente. { ok, motivo }. */
function emparejar(codigo, msg, { ahoraMs = Date.now() } = {}) {
  const e = leerEstado();
  const k = e.codigo;
  if (!k) return { ok: false, motivo: 'sin código vigente' };
  if (ahoraMs > Number(k.vence)) { e.codigo = null; guardarEstado(e); return { ok: false, motivo: 'código vencido' }; }
  const dado = Buffer.from(sha256(String(codigo || '').trim().toUpperCase()), 'hex');
  if (!crypto.timingSafeEqual(dado, Buffer.from(k.hash, 'hex'))) {
    k.intentos = (Number(k.intentos) || 0) + 1;
    e.codigo = k.intentos >= CODIGO_INTENTOS ? null : k;
    guardarEstado(e);
    return { ok: false, motivo: e.codigo ? 'código errado' : 'código errado; se invalidó por demasiados intentos' };
  }
  e.chats = e.chats.filter((c) => c.id !== msg.from.id);
  e.chats.push({ id: msg.from.id, chat: msg.chat.id, nombre: String(msg.from.first_name || '').slice(0, 40), desde: new Date(ahoraMs).toISOString() });
  e.codigo = null;
  guardarEstado(e);
  return { ok: true };
}

/** Solo chats privados cuyo from.id y chat.id están emparejados juntos. */
function autorizado(e, msg) {
  return !!(msg && msg.chat && msg.from && msg.chat.type === 'private'
    && e.chats.some((c) => c.id === msg.from.id && c.chat === msg.chat.id));
}

function revocar(id) {
  const n = Number(id);
  if (!Number.isInteger(n)) throw new Error('id inválido');
  const e = leerEstado();
  const antes = e.chats.length;
  e.chats = e.chats.filter((c) => c.id !== n);
  guardarEstado(e);
  return antes !== e.chats.length;
}

// ------------------------------------------------------------------ token
const FORMA_TOKEN = /^\d{6,12}:[A-Za-z0-9_-]{30,60}$/;

function guardarToken(valor, guardar = Cf.guardarSecreto) {
  const v = String(valor || '').replace(/\uFEFF/g, '').trim();
  if (!v) return { ok: false, mensaje: 'pega el token del bot' };
  if (!FORMA_TOKEN.test(v)) return { ok: false, mensaje: 'no parece un token de bot (número:texto, como lo entrega @BotFather)' };
  guardar(CUENTA_TOKEN, v);
  return { ok: true };
}

// ------------------------------------------------------------------ API de Telegram
/** Cliente de la Bot API. Los errores nunca llevan el token (va en la URL). base http solo se acepta hacia 127.0.0.1. */
function clienteTelegram(token, { base = 'https://api.telegram.org' } = {}) {
  const tapar = (s) => String(s || '').split(token).join('***');
  return function api(metodo, params = {}, { timeoutMs = 30000 } = {}) {
    return new Promise((resolve, reject) => {
      const u = new URL(`${String(base).replace(/\/+$/, '')}/bot${token}/${metodo}`);
      if (u.protocol === 'http:' && u.hostname !== '127.0.0.1') return reject(new Error('la API de Telegram solo va por https'));
      const mod = u.protocol === 'http:' ? http : https;
      const cuerpo = Buffer.from(JSON.stringify(params), 'utf8');
      const req = mod.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': cuerpo.length } }, (res) => {
        const partes = [];
        res.on('data', (d) => partes.push(d));
        res.on('end', () => {
          let j = null;
          try { j = JSON.parse(Buffer.concat(partes).toString('utf8')); } catch (_) { /* no es JSON */ }
          if (j && j.ok) return resolve(j.result);
          const err = new Error(`Telegram ${metodo}: ${res.statusCode}${j && j.description ? ` ${tapar(j.description).slice(0, 200)}` : ''}`);
          err.codigo = (j && j.error_code) || res.statusCode;
          reject(err);
        });
      });
      req.setTimeout(timeoutMs, () => req.destroy(new Error(`sin respuesta en ${Math.round(timeoutMs / 1000)} s`)));
      req.on('error', (e) => reject(new Error(`Telegram ${metodo}: ${tapar(e.message)}`)));
      req.end(cuerpo);
    });
  };
}

/** Parte un texto en trozos de como mucho `max` caracteres, por líneas cuando se puede. */
function partirMensaje(texto, max = LIMITE_MENSAJE) {
  const s = String(texto || '').trim() || '(sin texto)';
  if (s.length <= max) return [s];
  const partes = [];
  let actual = '';
  for (const linea of s.split('\n')) {
    let l = linea;
    while (l.length > max) {
      if (actual) { partes.push(actual); actual = ''; }
      partes.push(l.slice(0, max)); l = l.slice(max);
    }
    if (actual && actual.length + 1 + l.length > max) { partes.push(actual); actual = ''; }
    actual = actual ? `${actual}\n${l}` : l;
  }
  if (actual) partes.push(actual);
  return partes;
}

/**
 * Tope duro de una respuesta a una pregunta: si pasa de `maxChars` o `maxLineas`, se corta en el último fin de
 * oración que quepa y se agrega «¿Quieres el detalle?». No se confía en que el modelo respete el largo pedido.
 */
function topeRespuesta(texto, { maxChars = TOPE_CHARS, maxLineas = TOPE_LINEAS } = {}) {
  const limpio = String(texto || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (limpio.length <= maxChars && limpio.split('\n').length <= maxLineas) return limpio;
  const total = limpio.split('\n').slice(0, maxLineas - 1).join('\n').trim();
  const max = maxChars - OFRECER.length - 1;
  let corte = -1;
  for (let i = Math.min(total.length, max) - 1; i >= 0; i--) {
    if ('.!?…'.includes(total[i]) && (i + 1 === total.length || /\s/.test(total[i + 1]))) { corte = i + 1; break; }
  }
  let cuerpo;
  if (corte >= Math.min(total.length, max) * 0.4) cuerpo = total.slice(0, corte);
  else {
    const trozo = total.slice(0, max - 1);
    const esp = trozo.lastIndexOf(' ');
    cuerpo = `${(esp > 0 ? trozo.slice(0, esp) : trozo).replace(/[\s,;:]+$/, '')}…`;
  }
  return `${cuerpo.trim()}\n${OFRECER}`;
}

/** Separa «/cmd@bot argumentos» o «nota: …». { cmd, arg } (cmd null = texto libre). */
function parsear(texto) {
  const t = String(texto || '').trim();
  const m = /^\/([a-z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/i.exec(t);
  if (m) return { cmd: m[1].toLowerCase(), arg: (m[2] || '').trim() };
  const n = /^nota\s*:\s*([\s\S]*)$/i.exec(t);
  if (n) return { cmd: 'nota', arg: n[1].trim() };
  return { cmd: null, arg: t };
}

const resumen = (s, n = 60) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// ------------------------------------------------------------------ órdenes a los PC
/** Carpeta del Personal OS en el PC1: config telegram.carpeta, o el repo git de la carpeta de estado, o su carpeta padre. */
function carpetaOS(c = cfg()) {
  if (c.carpeta) return path.resolve(c.carpeta);
  const est = C.stateDir();
  if (!est) return null;
  try { const r = require('./derivar.js').repoOS(); if (r) return r; } catch (_) { /* sin git */ }
  return path.dirname(est);
}

function aliasPc2(c = cfg()) { return String(c.ssh || W.aliasDeConfig() || 'pc2').trim(); }

/** Script de PowerShell que corre en el PC2: anuncia su PID (para poder matarlo), lee la tarea de stdin y llama a claude. */
function scriptRemoto({ carpeta, args, claude }) {
  const q = W.comillasPs;
  return [
    '$u = New-Object System.Text.UTF8Encoding $false',
    '[Console]::InputEncoding = $u; [Console]::OutputEncoding = $u; $OutputEncoding = $u',
    "[Console]::Out.WriteLine('POS_PID=' + $PID); [Console]::Out.Flush()",
    `Set-Location -LiteralPath ${q(carpeta)}`,
    "$env:PERSONAL_OS_ENCARGO = '1'",
    `$c = ${claude ? q(claude) : "Join-Path $env:USERPROFILE '.local\\bin\\claude.exe'"}`,
    "if (-not (Test-Path -LiteralPath $c)) { $c = 'claude' }",
    '$tarea = [Console]::In.ReadToEnd()',
    `$tarea | & $c ${args.map(q).join(' ')}`,
    'exit $LASTEXITCODE',
  ].join('\n');
}

/** Lee la salida de `claude -p --output-format json`. { texto, sesion, error }. */
function leerResultado(salida) {
  const s = String(salida || '').trim();
  const i = s.lastIndexOf('\n{');
  for (const cand of [s, i >= 0 ? s.slice(i + 1) : null]) {
    if (!cand || cand[0] !== '{') continue;
    try {
      const j = JSON.parse(cand);
      return { texto: String(j.result || '').trim(), sesion: typeof j.session_id === 'string' ? j.session_id : null, error: j.is_error === true };
    } catch (_) { /* sigue */ }
  }
  return { texto: s, sesion: null, error: null };
}

/** Mata un proceso y sus hijos (en Windows, claude lanza herramientas que sobrevivirían a un kill simple). */
function matarArbol(pid) {
  if (!pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 15000 });
  else { try { process.kill(pid, 'SIGTERM'); } catch (_) { /* ya terminó */ } }
}

// ------------------------------------------------------------------ el bot
/**
 * Crea un bot con su memoria. deps (para probarlo sin red): { api, leerSecreto, log, ahoraMs, buscarNotas, redactar,
 * guardarNota, comando: (maquina) => { cmd, pre }, carpeta, carpetaPc2, alias, topeMs, timeoutSeg, desde,
 * ventanaMs, topeEsperaMs }.
 */
function crearBot(deps = {}) {
  const log = deps.log || (() => {});
  const ahora = deps.ahoraMs || (() => Date.now());
  const memoria = new Map();            // chat → { turnos: [{ pregunta, respuesta }], ultimo }
  const colas = new Map();              // chat → promesa: las preguntas de un chat se atienden en orden
  const grupos = new Map();             // chat → trozos de un mensaje largo que Telegram partió, esperando el resto
  const candidatos = new Map();         // chat → { texto, ms }: texto largo que se ofreció guardar
  const tareas = { pc1: null, pc2: null };
  const sesiones = { pc1: null, pc2: null };
  const vivo = { desde: deps.desde || new Date(ahora()).toISOString(), consulta: null, error: '', mensajes: 0, ignorados: 0 };
  let api = deps.api || null;

  function obtenerApi() {
    if (api) return api;
    const t = ((deps.leerSecreto || Cf.leerSecreto)(CUENTA_TOKEN) || '').replace(/\uFEFF/g, '').trim();
    if (!t) throw new Error('no hay token del bot en el almacén (cuenta telegram-bot-token)');
    api = clienteTelegram(t);
    return api;
  }
  /** Tras guardar un token nuevo: la próxima consulta lo vuelve a leer del almacén. */
  function olvidarToken() { if (!deps.api) api = null; }

  /** Todo lo que sale al chat pasa por el filtro de secretos y se parte en trozos que Telegram acepta. */
  async function enviar(chat, texto) {
    const f = R.filtrarSalida(texto);
    for (const parte of partirMensaje(f.texto)) await obtenerApi()('sendMessage', { chat_id: chat, text: parte, disable_web_page_preview: true });
  }

  /** Manda «escribiendo…» una vez. Nunca lanza: si falla, el chat simplemente no lo muestra. */
  function ticEscribiendo(chat) {
    try { Promise.resolve(obtenerApi()('sendChatAction', { chat_id: chat, action: 'typing' })).catch(() => {}); } catch (_) { /* sin token */ }
  }

  /** Muestra «escribiendo…» mientras dura el trabajo (Telegram lo borra a los 5 s: se renueva cada 4). */
  async function escribiendo(chat, trabajo) {
    ticEscribiendo(chat);
    const t = setInterval(() => ticEscribiendo(chat), TIC_ESCRIBIENDO);
    if (t.unref) t.unref();
    try { return await trabajo(); } finally { clearInterval(t); }
  }

  function memoriaDe(chat) {
    let m = memoria.get(chat);
    if (!m || ahora() - m.ultimo > MEMORIA_MS) { m = { turnos: [], ultimo: ahora() }; memoria.set(chat, m); }
    return m;
  }

  async function pregunta(chat, texto) {
    const m = memoriaDe(chat);
    const anterior = m.turnos.length ? m.turnos[m.turnos.length - 1].pregunta : '';
    // La búsqueda usa también la pregunta anterior: «dame ahora las tablas» sola no encuentra el tema.
    const consulta = (anterior ? `${anterior} ${texto}` : texto).slice(0, 2000);
    const c = R.cfg();
    let respuesta;
    try {
      respuesta = await escribiendo(chat, async () => {
        const notas = await (deps.buscarNotas || R.buscarNotas)(consulta, c);
        const crudo = await (deps.redactar || R.redactar)(texto.slice(0, 2000), notas, c, { instrucciones: INSTRUCCIONES, conversacion: m.turnos.slice() });
        return R.separarUsadas(crudo, notas.length).texto;
      });
    } catch (e) {
      log(`telegram: no se pudo responder una pregunta · ${e.message}`);
      return enviar(chat, 'No pude responderte esta vez. Vuelve a intentarlo en un momento.');
    }
    const corto = topeRespuesta(respuesta);
    m.turnos.push({ pregunta: texto.slice(0, 1000), respuesta: corto });
    if (m.turnos.length > MEMORIA_TURNOS) m.turnos.splice(0, m.turnos.length - MEMORIA_TURNOS);
    m.ultimo = ahora();
    return enviar(chat, corto);
  }

  function comando(maquina) {
    if (deps.comando) return deps.comando(maquina);
    if (maquina === 'pc1') return { cmd: R.rutaClaude(R.cfg()), pre: [] };
    return { cmd: 'ssh', pre: ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20'] };
  }

  /**
   * Lanza la tarea en la máquina. Una a la vez por máquina. Antes de arrancar el proceso acusa recibo en el chat;
   * mientras corre mantiene «escribiendo…» y, cada `avance_min` minutos, avisa que sigue trabajando. Todos esos
   * temporizadores se limpian al terminar, al cancelar, al llegar al tope o si el proceso no arranca.
   */
  async function lanzarTarea(maquina, chat, tarea) {
    const N = MAQUINAS[maquina];
    if (!tarea) return enviar(chat, `Escribe la tarea después de /${maquina}, por ejemplo: /${maquina} revisa el handoff de hoy`);
    const t = tareas[maquina];
    if (t) return enviar(chat, `${N} ya está ocupado con «${resumen(t.tarea)}» desde las ${C.ahora(new Date(t.desde)).hm}. Espera a que termine o usa /cancelar ${maquina}.`);
    const c = cfg();
    const args = ['-p', '--permission-mode', 'auto', '--output-format', 'json'];
    if (sesiones[maquina]) args.push('--resume', sesiones[maquina]);
    const cm = comando(maquina);
    let argv, cwd, alias = null;
    if (maquina === 'pc1') {
      cwd = deps.carpeta || carpetaOS(c);
      if (!cwd || !fs.existsSync(cwd)) return enviar(chat, 'No encuentro la carpeta del Personal OS en el PC1 (config.json → telegram.carpeta).');
      argv = [...cm.pre, ...args];
    } else {
      alias = deps.alias || aliasPc2(c);
      if (!W.ALIAS_OK.test(alias)) return enviar(chat, `El alias ssh «${resumen(alias, 30)}» no es válido (config.json → telegram.ssh).`);
      const carpeta = deps.carpetaPc2 || c.carpeta_pc2 || deps.carpeta || carpetaOS(c);
      if (!carpeta) return enviar(chat, 'No sé en qué carpeta del PC2 trabajar (config.json → telegram.carpeta_pc2).');
      const remoto = `powershell -NoProfile -NonInteractive -EncodedCommand ${Buffer.from(scriptRemoto({ carpeta, args, claude: c.claude_pc2 }), 'utf16le').toString('base64')}`;
      argv = [...cm.pre, alias, remoto];
    }
    const reg = { maquina, chat, tarea, desde: ahora(), hijo: null, pidRemoto: null, motivo: null, alias, promesa: null, avisos: 0 };
    tareas[maquina] = reg;   // se ocupa ANTES de cualquier await: un segundo /pcN que llegue ya lo ve ocupado
    // Acuse inmediato: el resultado puede tardar minutos y sin esto el chat parece mudo.
    try { await enviar(chat, `📥 Recibido. ${N} se pone a trabajar en «${resumen(tarea)}».`); }
    catch (e) { log(`telegram: no se pudo acusar recibo de la tarea de ${N} · ${e.message}`); }
    if (reg.motivo) { tareas[maquina] = null; return enviar(chat, `⏹ ${N} · tarea cancelada antes de empezar.`); }   // /cancelar llegó durante el acuse
    // «escribiendo…» mientras corre y un aviso de avance cada avance_min minutos (0 lo apaga).
    const relojes = [];
    const limpiarRelojes = () => { for (const r of relojes.splice(0)) { clearInterval(r); clearTimeout(r); } };
    const cada = (fn, ms) => { const r = setInterval(fn, ms); if (r.unref) r.unref(); relojes.push(r); return r; };
    ticEscribiendo(chat);
    cada(() => { if (!reg.cerrado) ticEscribiendo(chat); }, TIC_ESCRIBIENDO);
    const avanceMs = deps.avanceMs !== undefined ? deps.avanceMs : Math.max(0, Number(c.avance_min) || 0) * 60000;
    if (avanceMs > 0) {
      cada(() => {
        if (reg.cerrado || reg.motivo) return;
        reg.avisos++;
        const min = Math.round((reg.avisos * avanceMs) / 60000);
        enviar(chat, `⏳ ${N} sigue trabajando (${min} min).`).catch((e) => log(`telegram: no se pudo avisar el avance de ${N} · ${e.message}`));
      }, avanceMs);
    }
    reg.limpiarRelojes = limpiarRelojes;
    let hijo;
    try {
      hijo = spawn(cm.cmd, argv, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
        env: Object.assign({}, process.env, { PERSONAL_OS_ENCARGO: '1' }) });
    } catch (e) {
      limpiarRelojes();
      tareas[maquina] = null;
      log(`telegram: no se pudo lanzar la tarea en ${N} · ${e.message}`);
      return enviar(chat, `No pude arrancar la tarea en ${N}: ${resumen(e.message, 200)}`);
    }
    reg.hijo = hijo;
    let so = '', se = '';
    const TOPE_BUF = 16 * 1024 * 1024;
    hijo.stdout.setEncoding('utf8'); hijo.stderr.setEncoding('utf8');
    hijo.stdout.on('data', (d) => {
      if (so.length < TOPE_BUF) so += d;
      if (maquina === 'pc2' && !reg.pidRemoto) { const p = /POS_PID=(\d+)/.exec(so); if (p) reg.pidRemoto = Number(p[1]); }
    });
    hijo.stderr.on('data', (d) => { if (se.length < 65536) se += d; });
    hijo.stdin.on('error', () => { /* el proceso murió antes de leer la tarea: lo dirá el cierre */ });
    hijo.stdin.end(tarea, 'utf8');
    const topeMs = deps.topeMs || Math.max(1, Number(c.tope_min) || 30) * 60000;
    const reloj = setTimeout(() => { cancelar(maquina, 'tope').catch(() => {}); }, topeMs);
    if (reloj.unref) reloj.unref();
    reg.promesa = new Promise((resolve) => {
      let hecho = false;
      const fin = async (codigo, errLanzar) => {
        if (hecho) return; hecho = true; reg.cerrado = true;
        clearTimeout(reloj);
        limpiarRelojes();
        // La máquina se libera después de avisar: así /estado nunca la muestra libre sin que haya llegado el resultado.
        try { await terminar(reg, codigo, so, se, errLanzar); } catch (e) { log(`telegram: no se pudo avisar el fin de ${N} · ${e.message}`); }
        tareas[maquina] = null;
        resolve();
      };
      hijo.on('error', (e) => fin(null, e));
      hijo.on('close', (codigo) => fin(codigo, null));
    });
    log(`telegram: tarea lanzada en ${N}`);
    return reg;
  }

  async function terminar(reg, codigo, so, se, errLanzar) {
    const N = MAQUINAS[reg.maquina];
    if (reg.motivo === 'cancelada') return enviar(reg.chat, `⏹ ${N} · tarea cancelada.`);
    const minutos = Math.round((deps.topeMs || Math.max(1, Number(cfg().tope_min) || 30) * 60000) / 60000);
    if (reg.motivo === 'tope') return enviar(reg.chat, `⏱ ${N} · la corté al llegar al tope de ${minutos} min. Revisa en el PC qué alcanzó a hacer.`);
    if (errLanzar) return enviar(reg.chat, `⚠ ${N} · no pude arrancar la tarea: ${resumen(errLanzar.message, 200)}`);
    const salida = W.filtrarClixml(so).replace(/^.*POS_PID=\d+.*$/m, '').trim();
    const r = leerResultado(salida);
    if (r.sesion) sesiones[reg.maquina] = r.sesion;
    let texto = r.texto;
    if (!texto) {
      const err = W.filtrarClixml(se).split(/\r?\n/).filter((l) => l.trim()).slice(-5).join('\n');
      if (reg.maquina === 'pc2' && codigo === 255) return enviar(reg.chat, `⚠ PC2 · no me pude conectar por ssh. ${resumen(err, 300)}`);
      return enviar(reg.chat, `⚠ ${N} · terminó sin resultado (código ${codigo}).${err ? `\n${err.slice(0, 800)}` : ''}`);
    }
    const cabeza = r.error || (codigo !== 0 && codigo !== null) ? `⚠ ${N} · terminó con error.` : `✔ ${N} · terminó.`;
    if (texto.length > RESULTADO_MAX) {
      const ruta = guardarResultado(reg.maquina, texto);
      texto = `…${texto.slice(-(RESULTADO_MAX - 300)).replace(/^\S*\s/, '')}\n\nResultado completo en ${ruta}`;
    }
    return enviar(reg.chat, `${cabeza}\n\n${texto}`);
  }

  function guardarResultado(maquina, texto) {
    const a = C.ahora(new Date(ahora()));
    const base = `${a.ymd.replace(/-/g, '')}-${a.hm.replace(':', '')}-${maquina}`;
    fs.mkdirSync(dirTelegram(), { recursive: true });
    let ruta = path.join(dirTelegram(), `${base}.md`);
    for (let i = 2; fs.existsSync(ruta); i++) ruta = path.join(dirTelegram(), `${base}-${i}.md`);
    fs.writeFileSync(ruta, `${texto}\n`, 'utf8');
    return ruta;
  }

  /** Corta la tarea de una máquina. En el PC2 mata primero el proceso remoto (por su PID) y luego el ssh local. */
  async function cancelar(maquina, motivo = 'cancelada') {
    const t = tareas[maquina];
    if (!t || t.motivo || t.cerrado) return false;
    t.motivo = motivo;
    if (maquina === 'pc2' && t.pidRemoto && t.alias) {
      const cm = comando('pc2');
      await new Promise((resolve) => {
        let h;
        try { h = spawn(cm.cmd, [...cm.pre, t.alias, `taskkill /PID ${t.pidRemoto} /T /F`], { windowsHide: true, stdio: 'ignore' }); } catch (_) { return resolve(); }
        const k = setTimeout(() => { try { h.kill(); } catch (_) { /* nada */ } resolve(); }, 30000);
        h.on('error', () => { clearTimeout(k); resolve(); });
        h.on('close', () => { clearTimeout(k); resolve(); });
      });
    }
    if (t.hijo && t.hijo.exitCode === null) matarArbol(t.hijo.pid);
    log(`telegram: tarea de ${MAQUINAS[maquina]} ${motivo === 'tope' ? 'cortada por tope de tiempo' : 'cancelada desde el chat'}`);
    return true;
  }

  function textoEstado(chat) {
    const hm = (ms) => C.ahora(new Date(ms)).hm;
    const lineas = [`Bot activo desde las ${hm(Date.parse(vivo.desde))}${vivo.consulta ? ` · última consulta ${hm(Date.parse(vivo.consulta))}` : ''}.`];
    for (const k of Object.keys(MAQUINAS)) {
      const t = tareas[k];
      lineas.push(t ? `${MAQUINAS[k]}: ocupado desde las ${hm(t.desde)} con «${resumen(t.tarea)}».` : `${MAQUINAS[k]}: libre${sesiones[k] ? ' (con sesión abierta; /nueva la cierra)' : ''}.`);
    }
    const m = memoria.get(chat);
    lineas.push(m && m.turnos.length && ahora() - m.ultimo <= MEMORIA_MS ? `Conversación: recuerdo ${m.turnos.length} pregunta(s).` : 'Conversación: sin memoria.');
    return lineas.join('\n');
  }

  /** Atiende un mensaje. Nunca lanza: un error se anota y, si el chat es del dueño, se le dice. */
  async function atender(msg) {
    if (!msg || !msg.chat || !msg.from) return;
    const chat = msg.chat.id;
    const { cmd, arg } = parsear(msg.text);
    let e;
    try { e = leerEstado(); } catch (err) { log(`telegram: ${err.message}`); return; }
    if (!autorizado(e, msg)) {
      if (cmd === 'emparejar' && msg.chat.type === 'private') {
        const r = emparejar(arg, msg, { ahoraMs: ahora() });
        log(`telegram: intento de emparejar del id ${msg.from.id} · ${r.ok ? 'emparejado' : r.motivo}`);
        return enviar(chat, r.ok ? 'Listo, quedaste emparejado. Escribe /ayuda para ver qué sé hacer.' : 'Código no válido o vencido. Genera uno nuevo en la consola.');
      }
      vivo.ignorados++;
      log(`telegram: mensaje ignorado de un id no emparejado (${msg.from.id})`);
      return;
    }
    vivo.mensajes++;
    if (!msg.text) return enviar(chat, 'Por ahora solo entiendo texto.');
    // Un texto largo puede ser el primer trozo de varios: se espera el resto. Lo corto sin grupo abierto va directo.
    if (grupos.has(chat) || msg.text.length >= UMBRAL_TROZO) return agrupar(chat, msg);
    return despachar(chat, msg.text);
  }

  /**
   * Junta los trozos de un mismo chat que llegan seguidos. Cada trozo reinicia la ventana; el grupo se atiende cuando
   * pasa la ventana sin trozos nuevos, al llegar a TOPE_TROZOS o a TOPE_ESPERA_MS desde el primero. Todos los trozos
   * devuelven la misma promesa: la del mensaje entero.
   */
  function agrupar(chat, msg) {
    let g = grupos.get(chat);
    if (!g) {
      g = { partes: [], desde: ahora(), reloj: null };
      g.promesa = new Promise((resolve) => { g.resolver = resolve; });
      grupos.set(chat, g);
    }
    g.partes.push({ id: Number(msg.message_id) || 0, n: g.partes.length, texto: msg.text });
    clearTimeout(g.reloj);
    const cerrar = () => {
      if (grupos.get(chat) !== g) return;
      grupos.delete(chat);
      const partes = g.partes.slice().sort((a, b) => a.id - b.id || a.n - b.n).map((p) => p.texto);
      if (partes.length > 1) log(`telegram: ${partes.length} trozos de un mensaje largo atendidos como uno`);
      g.resolver(despachar(chat, unirTrozos(partes)));
    };
    const ventana = deps.ventanaMs !== undefined ? deps.ventanaMs : VENTANA_MS;
    const restante = (deps.topeEsperaMs !== undefined ? deps.topeEsperaMs : TOPE_ESPERA_MS) - (ahora() - g.desde);
    if (g.partes.length >= TOPE_TROZOS || restante <= 0) cerrar();
    else g.reloj = setTimeout(cerrar, Math.min(ventana, restante));
    return g.promesa;
  }

  /** Guarda una nota (con los secretos tapados) y lo confirma en el chat. */
  function anotar(chat, texto) {
    const f = R.filtrarSalida(texto);
    const ruta = (deps.guardarNota || R.guardarNota)(f.texto, { origen: 'desde Telegram' });
    candidatos.delete(chat);
    const larga = typeof ruta === 'string' && !/[\\/]\d{4}-\d{2}-\d{2}\.md$/.test(ruta);
    const tapados = f.omitidos ? ` Tapé ${f.omitidos} dato(s) sensible(s) antes de guardarla.` : '';
    return enviar(chat, larga ? `Anotado en tu cerebro como nota aparte: «${resumen(R.tituloNota(f.texto))}».${tapados}` : `Anotado en tu cerebro.${tapados}`);
  }

  /** Texto sin comando: orden de guardar, respuesta a «¿lo guardo?», pregunta sobre lo que sé hacer, texto largo o pregunta. */
  async function textoLibre(chat, texto) {
    const intento = intencionNota(texto);
    const cand = candidatos.get(chat);
    const vigente = cand && ahora() - cand.ms <= CANDIDATO_MS ? cand : null;
    if (!vigente) candidatos.delete(chat);
    if (intento) {
      if (intento.cuerpo) return anotar(chat, intento.cuerpo);
      if (vigente) return anotar(chat, vigente.texto);
      return enviar(chat, '¿Qué guardo? Escríbelo así: nota: <texto> (o «guarda esto: <texto>»).');
    }
    if (vigente && SI.test(texto)) return anotar(chat, vigente.texto);
    if (vigente && NO.test(texto)) { candidatos.delete(chat); return enviar(chat, 'Listo, no lo guardo. Si era una pregunta, escríbemela corta.'); }
    if (texto.length < 400 && PREGUNTA_CAPACIDAD.test(texto)) return enviar(chat, AYUDA);
    if (texto.length >= UMBRAL_LARGO) {
      candidatos.set(chat, { texto, ms: ahora() });
      return enviar(chat, `Me llegó un texto largo («${resumen(R.tituloNota(texto))}», ${texto.length} caracteres). ¿Lo guardo como nota en tu cerebro? Responde «sí» y lo guardo; si era una pregunta, escríbemela corta.`);
    }
    const previa = colas.get(chat) || Promise.resolve();
    const sig = previa.then(() => pregunta(chat, texto)).catch((err) => log(`telegram: pregunta con error · ${err.message}`));
    colas.set(chat, sig);
    await sig;
    if (colas.get(chat) === sig) colas.delete(chat);
  }

  /** Atiende el texto (entero) de un chat autorizado. Nunca lanza. */
  async function despachar(chat, texto) {
    const { cmd, arg } = parsear(texto);
    try {
      switch (cmd) {
        case null: return await textoLibre(chat, arg);
        case 'start': case 'ayuda': case 'help': return enviar(chat, AYUDA);
        case 'emparejar': return enviar(chat, 'Ya estás emparejado.');
        case 'nota': {
          if (!arg) return enviar(chat, 'Escribe la nota después de «nota:».');
          return anotar(chat, arg);
        }
        case 'pc1': case 'pc2': return lanzarTarea(cmd, chat, arg);
        case 'nueva': {
          memoria.delete(chat);
          candidatos.delete(chat);
          sesiones.pc1 = null; sesiones.pc2 = null;
          return enviar(chat, 'Listo, empezamos de cero.');
        }
        case 'estado': return enviar(chat, textoEstado(chat));
        case 'cancelar': {
          const cuales = MAQUINAS[arg.toLowerCase()] ? [arg.toLowerCase()] : Object.keys(MAQUINAS);
          const hechas = [];
          for (const k of cuales) if (await cancelar(k)) hechas.push(MAQUINAS[k]);
          return hechas.length ? undefined : enviar(chat, 'No hay ninguna tarea en curso.');
        }
        default: return enviar(chat, `No conozco /${cmd}.\n${AYUDA}`);
      }
    } catch (err) {
      log(`telegram: error atendiendo /${cmd || 'pregunta'} · ${err.message}`);
      try { await enviar(chat, 'Algo falló de mi lado. Vuelve a intentarlo.'); } catch (_) { /* sin red */ }
    }
  }

  /**
   * Una consulta de getUpdates (long polling). El offset se guarda ANTES de atender: si algo se cae a mitad, una orden
   * a un PC no se repite al volver. Devuelve { recibidos, trabajos } (trabajos: promesa de todo lo atendido).
   */
  async function ciclo() {
    const a = obtenerApi();
    const e = leerEstado();
    const espera = deps.timeoutSeg === undefined ? 25 : deps.timeoutSeg;
    let ups;
    try {
      ups = await a('getUpdates', { offset: e.offset || undefined, timeout: espera, allowed_updates: ['message'] }, { timeoutMs: (espera + 15) * 1000 });
    } catch (err) {
      vivo.error = String(err.message).slice(0, 300);
      if (err.codigo === 409) err.message = 'otro equipo está consultando con el mismo token (409): apaga telegram.activo en uno de los dos';
      throw err;
    }
    vivo.consulta = new Date(ahora()).toISOString(); vivo.error = '';
    const lista = Array.isArray(ups) ? ups : [];
    if (lista.length) {
      const e2 = leerEstado();
      e2.offset = Math.max(e2.offset, ...lista.map((u) => Number(u.update_id) + 1).filter(Number.isFinite));
      guardarEstado(e2);
    }
    const trabajos = Promise.allSettled(lista.map((u) => atender(u.message)));
    return { recibidos: lista.length, trabajos };
  }

  return { ciclo, atender, cancelar, olvidarToken, vivo, tareas, sesiones, memoria, textoEstado };
}

let _bot = null;
/** El bot del servidor (uno por proceso, para que la memoria y las tareas duren entre consultas). */
function bot(deps) { if (!_bot) _bot = crearBot(deps); return _bot; }

// ------------------------------------------------------------------ para la consola
/** Qué hay configurado. Nunca devuelve el token: solo si existe. */
function estadoConsola({ leer = Cf.leerSecreto, ahoraMs = Date.now() } = {}) {
  const c = cfg();
  const r = { activo: c.activo === true, tope_min: Math.max(1, Number(c.tope_min) || 30), avance_min: Math.max(0, Number(c.avance_min) || 0),
    token: false, chats: [], codigo: null, error: null, vivo: null };
  try { r.token = !!String(leer(CUENTA_TOKEN) || '').trim(); } catch (e) { r.error = e.message; }
  try {
    const e = leerEstado();
    r.chats = e.chats.map((x) => ({ id: x.id, nombre: x.nombre || '', desde: x.desde || null }));
    if (e.codigo && Number(e.codigo.vence) > ahoraMs) r.codigo = { vence: new Date(Number(e.codigo.vence)).toISOString() };
  } catch (e) { r.error = e.message; }
  // Lo que el bot vio desde que arrancó el servidor: última consulta, último error y la tarea en curso de cada PC.
  if (_bot) {
    r.vivo = Object.assign({}, _bot.vivo, { tareas: Object.fromEntries(Object.entries(_bot.tareas).map(([k, t]) => [k,
      t ? { desde: new Date(t.desde).toISOString(), tarea: R.filtrarSalida(resumen(t.tarea, 80)).texto } : null])) });
  }
  return r;
}

// ------------------------------------------------------------------ CLI
function main() {
  const tiene = (f) => process.argv.includes(f);
  if (tiene('--codigo')) {
    const r = codigoNuevo();
    console.log(`Código de un solo uso (vence en ${r.minutos} min). Escríbele al bot: /emparejar ${r.codigo}`);
    return;
  }
  if (tiene('--revocar')) {
    console.log(revocar(C.arg('--revocar', '')) ? 'Id sacado de la lista: el bot ya no le responde.' : 'Ese id no estaba emparejado.');
    return;
  }
  const r = estadoConsola();
  console.log(`Telegram: ${r.activo ? 'activo' : 'apagado'} (config.json → telegram.activo) · tope ${r.tope_min} min por tarea`);
  console.log(`Token del bot: ${r.token ? 'en el almacén' : 'no hay (pégalo en la consola: Ajustes › Telegram)'}`);
  console.log(`Chats emparejados: ${r.chats.length}${r.codigo ? ' · hay un código vigente' : ''}${r.error ? ` · ${r.error}` : ''}`);
}

module.exports = { crearBot, bot, clienteTelegram, partirMensaje, topeRespuesta, parsear, leerResultado, scriptRemoto, carpetaOS,
  leerEstado, guardarEstado, codigoNuevo, emparejar, autorizado, revocar, guardarToken, estadoConsola,
  intencionNota, unirTrozos, CUENTA_TOKEN, INSTRUCCIONES, CAPACIDADES, AYUDA, OFRECER, MEMORIA_MS, UMBRAL_TROZO, UMBRAL_LARGO };

if (require.main === module) {
  try { main(); } catch (e) { console.error(`Error: ${e.message}`); process.exit(1); }
}
