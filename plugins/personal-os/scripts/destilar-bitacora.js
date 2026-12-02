#!/usr/bin/env node
/**
 * destilar-bitacora.js — pasada nocturna: la bitácora del día se destila en hechos (plan 5.0, paso B1).
 *
 * Lo importante de un día de conversación queda como hecho aunque nadie haya hecho checkpoint, sin duplicar lo que
 * ya tiene nota. El modelo NO escribe archivos: lee la bitácora y devuelve un arreglo JSON; los hechos los escribe el
 * código con hecho-nuevo.js (lo calculable lo calcula el código). Lo lanza el servidor de la consola con un reloj
 * (config.json → cerebro.destilar_auto = { activo, hora, modelo }), pero se puede correr a mano.
 *
 *   node destilar-bitacora.js                        simula con la bitácora de hoy: muestra, no escribe
 *   node destilar-bitacora.js --aplicar              escribe los hechos, deja _destilado.json y una línea en la bitácora
 *   node destilar-bitacora.js --fecha AAAA-MM-DD     otro día
 *   node destilar-bitacora.js --modelo <alias>       modelo de `claude -p`
 *   node destilar-bitacora.js --probar               autocomprobación sin llamar al modelo
 *
 * Para pruebas, PERSONAL_OS_DESTILAR_SIMULADO = texto de la respuesta del modelo (no se llama a `claude`).
 * Opcionales: --estado <ruta> y --hoy AAAA-MM-DD (como el resto de scripts).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');
const C = require('./lib/comun.js');
const H = require('./hecho-nuevo.js');

const MAX_HECHOS = 8;
const MAX_BITACORA = 120000;           // caracteres que se le pasan al modelo (cabeza y cola si se pasa)
const TOPE_MODELO_MS = 14 * 60 * 1000;
const RE_SECRETO = /(password|passwd|contrase[ñn]a|secret|token|api[_-]?key)\s*[:=]\s*\S+|Bearer\s+\S{12,}|(Pwd|Password)\s*=\s*[^;\s]+;/i;

const norm = (s) => C.sinTildes(s).replace(/[^a-z0-9]+/g, ' ').trim();

// ------------------------------------------------------------------ extracción y filtro (código puro)

/** Saca el arreglo JSON de la respuesta del modelo: tolera texto alrededor y bloque ```json. Lanza si no hay. */
function extraerJson(texto) {
  const t = String(texto || '').replace(/^﻿/, '').trim();
  const aArreglo = (v) => (Array.isArray(v) ? v : (v && Array.isArray(v.hechos) ? v.hechos : null));
  const intentos = [t];
  const bloque = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (bloque) intentos.push(bloque[1].trim());
  const ini = t.indexOf('['), fin = t.lastIndexOf(']');
  if (ini >= 0 && fin > ini) intentos.push(t.slice(ini, fin + 1));
  for (let i = t.indexOf('['), n = 0; i >= 0 && n < 20; i = t.indexOf('[', i + 1), n++) {
    const f = t.lastIndexOf(']');
    if (f > i) intentos.push(t.slice(i, f + 1));
  }
  for (const s of intentos) {
    try { const a = aArreglo(JSON.parse(s)); if (a) return a; } catch (_) { /* siguiente intento */ }
  }
  throw new Error('la respuesta del modelo no trae un arreglo JSON de hechos');
}

/** Hechos que ya existen con esa fecha: [{ id, titulo, objetos }]. */
function hechosDelDia(estado, ymd) {
  const dir = path.join(estado, 'hechos', ymd.slice(0, 7));
  const base = 'H-' + ymd.replace(/-/g, '') + '-';
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const n of fs.readdirSync(dir)) {
    if (!n.startsWith(base) || !n.endsWith('.md')) continue;
    const txt = (C.leerTexto(path.join(dir, n)) || '').replace(/\r\n/g, '\n');
    const fm = (txt.match(/^---\n([\s\S]*?)\n---/) || [])[1] || '';
    const objetos = [];
    const lin = fm.match(/^objetos:[ \t]*(.*)$/m);
    if (lin) {
      if (lin[1].trim().startsWith('[')) {
        for (const x of lin[1].replace(/^\s*\[|\]\s*$/g, '').split(',')) { const v = x.trim().replace(/^["']|["']$/g, ''); if (v) objetos.push(v); }
      } else {
        const resto = fm.slice(fm.indexOf(lin[0]) + lin[0].length).split('\n').slice(1);
        for (const l of resto) { const m = l.match(/^\s+-\s+(.+?)\s*$/); if (!m) break; objetos.push(m[1].replace(/^["']|["']$/g, '')); }
      }
    }
    const h1 = (txt.replace(/^---\n[\s\S]*?\n---\n?/, '').match(/^#\s+(.+)$/m) || [])[1];
    const titulo = (h1 || n.replace(/\.md$/, '').replace(/^H-\d{8}-\d+\s*—\s*/, '')).trim();
    out.push({ id: n.replace(/\.md$/, '').split(' ')[0], titulo, objetos });
  }
  return out;
}

/** Separa lo que se escribe de lo que se descarta: duplicados del día, inválidos, posibles secretos y el exceso. */
function filtrar(propuestas, existentes, ymd) {
  const titulos = new Set(existentes.map((e) => norm(e.titulo)));
  const objetos = new Set(existentes.flatMap((e) => e.objetos.map((o) => o.toLowerCase())));
  const nuevas = [], descartadas = [];
  for (const p of propuestas) {
    const rotulo = String((p && p.titulo) || '(sin título)').slice(0, 90);
    const no = (motivo) => descartadas.push({ titulo: rotulo, motivo });
    if (!p || typeof p !== 'object') { no('no es un objeto'); continue; }
    const h = Object.assign({}, p);
    if (!/^bitacora\//.test(String(h.fuente || ''))) h.fuente = `bitacora/${ymd}.md`;
    const err = H.validar(h, { codigo: false });
    if (err.length) { no('inválido: ' + err.join('; ')); continue; }
    if (RE_SECRETO.test(JSON.stringify(h))) { no('parece traer un secreto'); continue; }
    if (titulos.has(norm(h.titulo))) { no('ya hay un hecho con ese título hoy'); continue; }
    const objs = H.lista(h.objetos).map((o) => o.toLowerCase());
    if (objs.length && objs.every((o) => objetos.has(o))) { no('sus objetos ya están en un hecho de hoy'); continue; }
    if (nuevas.length >= MAX_HECHOS) { no(`más de ${MAX_HECHOS} hechos`); continue; }
    // Dentro de la misma tanda solo se repite el título: dos lecciones distintas pueden nombrar el mismo archivo.
    // Los objetos se comparan solo contra los hechos que ya estaban escritos (los del checkpoint).
    titulos.add(norm(h.titulo));
    nuevas.push(h);
  }
  return { nuevas, descartadas };
}

// ------------------------------------------------------------------ el modelo

function armarPrompt(ymd, bitacora, existentes, ids) {
  let cuerpo = bitacora;
  if (cuerpo.length > MAX_BITACORA) {
    const m = Math.floor(MAX_BITACORA / 2);
    cuerpo = cuerpo.slice(0, m) + '\n\n[… tramo omitido por tamaño …]\n\n' + cuerpo.slice(-m);
  }
  const ya = existentes.length
    ? existentes.map((e) => `- ${e.id} · ${e.titulo}${e.objetos.length ? ` (objetos: ${e.objetos.join(', ')})` : ''}`).join('\n')
    : '(ninguno)';
  return [
    `Eres el destilador nocturno del Personal OS. Lee la bitácora del ${ymd} y devuelve los hechos que valga la pena conservar, aunque nadie haya hecho checkpoint ese día.`,
    '',
    'REGLAS',
    '- Responde SOLO con un arreglo JSON de 0 a 8 hechos: sin texto antes ni después y sin bloque de código. Un día sin nada importante devuelve [].',
    '- No escribes archivos ni ejecutas nada: solo lees (Read, Glob, Grep), y solo si necesitas confirmar algo. Los hechos los escribe el código a partir de tu JSON.',
    '- Un hecho es un saber que seguirá siendo cierto y útil mañana: lo que se decidió y por qué, lo que se descubrió, la causa de un error, un acuerdo, una restricción. No es una tarea hecha ni un resumen de lo que pasó.',
    '- Lo que ya tiene nota no entra: si la bitácora menciona una decisión, compromiso, riesgo o alcance con id, enlázalo en "enlaces" y no lo describas otra vez.',
    '- No repitas los hechos que ya existen con esta fecha (lista abajo).',
    '- Nada de datos de pacientes o de otras personas, secretos, contraseñas, cadenas de conexión ni vida privada.',
    '- El título dice qué es, sin códigos internos sueltos.',
    '',
    'CAMPOS de cada hecho (objeto JSON)',
    '- titulo: una frase afirmativa (qué se sabe).',
    '- ambito: "laboral" o "personal".',
    '- tema: palabra o dos que lo ubican.',
    '- importancia: "alta" o "media".',
    '- enlaces: lista de ids o claves relacionadas (por ejemplo D-010, PROY-123); puede ir vacía.',
    '- cuerpo: de 2 a 5 líneas, en español claro.',
    `- fuente: "bitacora/${ymd}.md (## HH:MM)" con la hora del encabezado donde apareció.`,
    '- repo y objetos (listas, sin espacios ni comillas de código): solo si el hecho es de código; si no, no los pongas.',
    '',
    'Ids que la bitácora ya menciona (tienen su nota): ' + (ids.length ? ids.join(', ') : '(ninguno)'),
    '',
    `Hechos que ya existen con fecha ${ymd}:`,
    ya,
    '',
    `BITÁCORA DEL ${ymd}`,
    cuerpo,
  ].join('\n');
}

function buscarClaude() {
  const win = process.platform === 'win32';
  const nombres = win ? ['claude.exe', 'claude.cmd'] : ['claude'];
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  dirs.push(path.join(os.homedir(), '.local', 'bin'));
  for (const d of dirs) for (const n of nombres) { const p = path.join(d, n); if (fs.existsSync(p)) return p; }
  return null;
}

/** Llama a `claude -p` (solo lectura, sin que su prompt entre a la bitácora) o usa la respuesta simulada. */
function llamarModelo(prompt, { estado, modelo }) {
  if (process.env.PERSONAL_OS_DESTILAR_SIMULADO !== undefined) return process.env.PERSONAL_OS_DESTILAR_SIMULADO;
  const exe = buscarClaude();
  if (!exe) throw new Error('no se encontró el ejecutable de claude (ni en el PATH ni en ~/.local/bin)');
  const args = ['-p', '--allowedTools', 'Read,Glob,Grep', '--disallowedTools', 'Write,Edit,Bash,PowerShell,NotebookEdit,WebFetch,WebSearch', '--output-format', 'text'];
  if (modelo) args.push('--model', String(modelo).replace(/[^a-z0-9.\-\[\]]/gi, ''));
  const cmd = process.platform === 'win32' && /\.cmd$/i.test(exe);
  const r = spawnSync(cmd ? `"${exe}"` : exe, args, {
    input: prompt, cwd: estado, encoding: 'utf8', timeout: TOPE_MODELO_MS, maxBuffer: 16 * 1024 * 1024, windowsHide: true,
    shell: cmd, env: Object.assign({}, process.env, { PERSONAL_OS_ENCARGO: '1' }),
  });
  if (r.error) throw new Error('claude no respondió: ' + r.error.message);
  if (r.status !== 0) throw new Error('claude terminó con código ' + r.status + ': ' + String(r.stderr || '').trim().split(/\r?\n/).pop());
  return r.stdout;
}

// ------------------------------------------------------------------ la pasada

const rutaRegistro = (estado) => path.join(estado, 'hechos', '_destilado.json');
function escribirRegistro(estado, datos) {
  fs.mkdirSync(path.join(estado, 'hechos'), { recursive: true });
  fs.writeFileSync(rutaRegistro(estado), JSON.stringify(datos, null, 2) + '\n', 'utf8');
}

/** Destila un día. Sin aplicar solo propone. Con aplicar escribe los hechos, el registro y la línea de bitácora. */
function ejecutar({ estado, ymd, aplicar, modelo, respuesta }) {
  const previo = C.leerJson(rutaRegistro(estado), null) || {};
  try {
    const rutaBit = path.join(estado, 'bitacora', `${ymd}.md`);
    const bitacora = C.leerTexto(rutaBit, '') || '';
    if (!bitacora.trim()) {
      if (aplicar) escribirRegistro(estado, { ultimo_ymd: ymd, ultimo_iso: new Date().toISOString(), escritos: [], descartados: 0, ok: true, nota: 'sin bitácora' });
      return { sinBitacora: true, escritos: [], plan: [], descartadas: [], resumen: `Destilado ${ymd}: sin bitácora, nada que destilar` };
    }
    const existentes = hechosDelDia(estado, ymd);
    const ids = Array.from(new Set(bitacora.match(/\b[DCRA]-\d{1,4}\b/g) || []));
    const texto = respuesta !== undefined ? respuesta : llamarModelo(armarPrompt(ymd, bitacora, existentes, ids), { estado, modelo });
    const propuestas = extraerJson(texto);
    const { nuevas, descartadas } = filtrar(propuestas, existentes, ymd);
    const { plan, errores } = H.procesar(nuevas, { estado, ymd, aplicar: !!aplicar, codigo: false });
    if (errores.length) throw new Error('hecho-nuevo rechazó: ' + errores.join(' | '));
    const escritos = plan.map((p) => p.id);
    const resumen = `Destilado ${ymd}: ${escritos.length} hecho(s) ${aplicar ? 'escrito(s)' : 'propuesto(s), nada escrito'}, ${descartadas.length} descartado(s)`;
    if (aplicar) {
      escribirRegistro(estado, { ultimo_ymd: ymd, ultimo_iso: new Date().toISOString(), escritos, descartados: descartadas.length, ok: true });
      {   // la línea cuelga de la bitácora del día destilado (--hoy la dirige a ese archivo)
        const linea = `destilado nocturno: ${escritos.length} hecho(s)${escritos.length ? ' (' + escritos.join(', ') + ')' : ''}, ${descartadas.length} descartado(s)`;
        spawnSync(process.execPath, [path.join(__dirname, 'bitacora-append.js'), linea, '--estado', estado, '--hoy', ymd], { encoding: 'utf8', timeout: 30000 });
      }
    }
    return { sinBitacora: false, escritos, plan, descartadas, resumen };
  } catch (e) {
    if (aplicar) escribirRegistro(estado, Object.assign({}, previo, { ok: false, error: String(e.message).slice(0, 300), intento_iso: new Date().toISOString() }));
    throw e;
  }
}

// ------------------------------------------------------------------ autocomprobación

function probar() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'destilar-'));
  const ymd = '2026-01-05';
  const mes = path.join(tmp, 'hechos', '2026-01');
  fs.mkdirSync(mes, { recursive: true });
  fs.mkdirSync(path.join(tmp, 'bitacora'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'bitacora', ymd + '.md'), '## 09:00\n- se decidió validar el cupo antes de confirmar (ver D-010)\n## 15:30\n- el equipo acordó revisar los pedidos cada lunes\n');
  fs.writeFileSync(path.join(mes, 'H-20260105-01 — El SP valida el cupo.md'),
    '---\ntipo: hecho\nid: H-20260105-01\nobjetos:\n  - Ventas_GuardarPedido\n---\n\n# El SP valida el cupo\r\nx\n');
  const h = (t, extra) => Object.assign({ titulo: t, ambito: 'laboral', tema: 'pedidos', importancia: 'media', enlaces: ['D-010'],
    cuerpo: 'Línea uno.\nLínea dos.', fuente: 'bitacora/' + ymd + '.md (## 09:00)' }, extra || {});
  const nuevo = h('Los pedidos se revisan cada lunes');
  const casos = [
    ['extrae el JSON con texto alrededor', () => extraerJson('Aquí va:\n' + JSON.stringify([nuevo]) + '\nListo.').length === 1],
    ['extrae el JSON de un bloque ```json', () => extraerJson('```json\n' + JSON.stringify([nuevo, nuevo]) + '\n```').length === 2],
    ['extrae [] y un objeto con "hechos"', () => extraerJson('[]').length === 0 && extraerJson(JSON.stringify({ hechos: [nuevo] })).length === 1],
    ['un JSON roto lanza un error claro', () => { try { extraerJson('[{"titulo": '); return false; } catch (e) { return /arreglo JSON/.test(e.message); } }],
    ['lee los hechos del día con su título y sus objetos', () => {
      const e = hechosDelDia(tmp, ymd);
      return e.length === 1 && e[0].id === 'H-20260105-01' && e[0].titulo === 'El SP valida el cupo' && e[0].objetos[0] === 'Ventas_GuardarPedido';
    }],
    ['descarta el título repetido del día, el de objetos ya cubiertos, el inválido y el que trae un secreto', () => {
      const r = filtrar([nuevo, h('El SP valida el cupo'), h('Otro título', { objetos: ['ventas_guardarpedido'] }),
        h('Sin ámbito', { ambito: 'otro' }), h('Trae clave', { cuerpo: 'Usa password=abc123 para entrar.\nLínea dos.' })], hechosDelDia(tmp, ymd), ymd);
      return r.nuevas.length === 1 && r.descartadas.length === 4;
    }],
    ['dos hechos de la misma tanda que nombran el mismo archivo se quedan los dos (sin hechos previos)', () => {
      const r = filtrar([h('Lección uno', { objetos: ['servidor.js'] }), h('Lección dos', { objetos: ['servidor.js'] }),
        h('Lección uno')], [], ymd);
      return r.nuevas.length === 2 && r.descartadas.length === 1;
    }],
    ['no pasa de 8 hechos', () => filtrar(Array.from({ length: 11 }, (_, i) => h('Hecho número ' + i)), [], ymd).nuevas.length === 8],
    ['sin aplicar propone y no escribe nada', () => {
      const r = ejecutar({ estado: tmp, ymd, aplicar: false, respuesta: JSON.stringify([nuevo]) });
      return r.escritos.length === 1 && fs.readdirSync(mes).length === 1 && !fs.existsSync(rutaRegistro(tmp));
    }],
    ['aplicar escribe el hecho general, el registro y la línea en la bitácora', () => {
      const r = ejecutar({ estado: tmp, ymd, aplicar: true, respuesta: 'Claro:\n```json\n' + JSON.stringify([nuevo, h('El SP valida el cupo')]) + '\n```' });
      const reg = JSON.parse(fs.readFileSync(rutaRegistro(tmp), 'utf8'));
      const bit = fs.readFileSync(path.join(tmp, 'bitacora', ymd + '.md'), 'utf8');
      return r.escritos.length === 1 && r.descartadas.length === 1 && fs.readdirSync(mes).length === 2 && reg.ok === true
        && reg.ultimo_ymd === ymd && reg.escritos[0] === r.escritos[0] && /destilado nocturno: 1 hecho/.test(bit);
    }],
    ['una segunda pasada con lo mismo no duplica', () => {
      const r = ejecutar({ estado: tmp, ymd, aplicar: true, respuesta: JSON.stringify([nuevo]) });
      return r.escritos.length === 0 && fs.readdirSync(mes).length === 2;
    }],
    ['[] escribe 0 y queda ok', () => {
      const r = ejecutar({ estado: tmp, ymd, aplicar: true, respuesta: '[]' });
      return r.escritos.length === 0 && JSON.parse(fs.readFileSync(rutaRegistro(tmp), 'utf8')).ok === true;
    }],
    ['JSON roto: error claro, no escribe y el registro dice ok:false sin perder el último día bueno', () => {
      try { ejecutar({ estado: tmp, ymd, aplicar: true, respuesta: 'no pude' }); return false; } catch (e) {
        const reg = JSON.parse(fs.readFileSync(rutaRegistro(tmp), 'utf8'));
        return /arreglo JSON/.test(e.message) && fs.readdirSync(mes).length === 2 && reg.ok === false && reg.ultimo_ymd === ymd && !!reg.intento_iso;
      }
    }],
    ['sin bitácora termina con «sin bitácora» y no escribe hechos', () => {
      const r = ejecutar({ estado: tmp, ymd: '2026-01-06', aplicar: true, respuesta: JSON.stringify([nuevo]) });
      return r.sinBitacora === true && /sin bitácora/.test(r.resumen) && fs.readdirSync(mes).length === 2;
    }],
  ];
  let mal = 0;
  for (const [nombre, f] of casos) {
    let ok = false;
    try { ok = f(); } catch (e) { ok = false; console.log('  ' + e.message); }
    if (!ok) mal++;
    console.log(`${ok ? 'OK   ' : 'FALLA'} ${nombre}`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(mal ? `${mal} control(es) fallaron` : `Autocomprobación: ${casos.length}/${casos.length}`);
  return mal === 0;
}

function main() {
  if (process.argv.includes('--probar')) process.exit(probar() ? 0 : 1);
  const estado = C.stateDir();
  if (!estado) { console.error('No hay carpeta de estado configurada (stateDir en config.json o --estado).'); process.exit(2); }
  const ymd = C.arg('--fecha', null) || C.hoyISO();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) { console.error('--fecha espera AAAA-MM-DD'); process.exit(2); }
  const aplicar = process.argv.includes('--aplicar');
  try {
    const r = ejecutar({ estado, ymd, aplicar, modelo: C.arg('--modelo', null) });
    for (const p of r.plan) {
      console.log(`${aplicar ? '✓ escrito' : '· propuesto'}: ${p.id}`);
      if (!aplicar) console.log(p.texto.split('\n').map((l) => '    ' + l).join('\n'));
    }
    for (const d of r.descartadas) console.log(`· descartado: ${d.titulo} (${d.motivo})`);
    console.log(r.resumen);
  } catch (e) {
    console.log('error: destilado ' + ymd + ' falló · ' + e.message);
    process.exit(1);
  }
}

if (require.main === module) main();
module.exports = { extraerJson, hechosDelDia, filtrar, armarPrompt, ejecutar };
