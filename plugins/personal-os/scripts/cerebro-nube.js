#!/usr/bin/env node
/*
 * Personal OS — EL CEREBRO EN LA NUBE (plan 5.0, fase 2): motor, llave de cifrado y sincronización.
 *
 *   node cerebro-nube.js --resumen                        # motor elegido, llave, conexión y lo que hay en la nube
 *   node cerebro-nube.js --registrar                      # registra la conexión «cerebro» en ⚙ Config · Bases de datos
 *   node cerebro-nube.js --inicializar [--esquema X]      # crea el esquema propio (idempotente, en transacción)
 *   node cerebro-nube.js --llave-nueva [--reemplazar]     # genera la llave, la guarda en el almacén y deja el respaldo
 *   node cerebro-nube.js --llave-importar <archivo>       # en otro equipo: importa la llave del archivo de respaldo
 *   node cerebro-nube.js --sync [--aplicar] [--confirmar-borrados] [--lote N]
 *                                                         # simula por defecto; --aplicar sube y baja de verdad
 *   node cerebro-nube.js --buscar "<pregunta>" [--palabra] [--tope N] [--motor local|supabase]
 * (cerebro-sync.js es un atajo de --sync.)
 *
 * Configuración (config.json → cerebro):
 *   motor: "local" | "supabase"            por defecto local (lo de siempre). La nube no se usa hasta cambiarlo.
 *   nube: { python, esquema, conexion, raices, lote }
 *     python   el Python de un venv con psycopg (p. ej. python -m venv <dir> y pip install "psycopg[binary]")
 *     esquema  por defecto "cerebro"; conexion por defecto "cerebro" (la de ⚙ Config · Bases de datos)
 *     raices   { nombre: carpeta } que se sincronizan; por defecto estado (stateDir) y conocimiento (la corteza)
 *   memoria_claude: { activo, dir }   tercera raíz «memoria» (5.3.0): los .md de <proyecto>/memory/ en ~/.claude/projects
 * La cadena de conexión vive en el almacén de credenciales del sistema (cuenta cerebro-supabase-pg, o la que diga
 * la conexión registrada en su campo «credencial»); la llave de cifrado, en la cuenta cerebro-llave-cifrado.
 * Nada de eso se imprime.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('./lib/comun.js');
const Cf = require('./lib/cerebro-cifrado.js');
const M = require('./lib/cerebro-motores.js');
const S = require('./lib/cerebro-sync.js');

const tiene = (f) => process.argv.includes(f);
const cfgCerebro = () => (C.config().cerebro || {});
const cfgNube = () => (cfgCerebro().nube || {});

/*
 * Memoria de Claude (5.3.0): tercera raíz, `memoria` = ~/.claude/projects (config.json → cerebro.memoria_claude.dir).
 * De ahí solo viajan los .md de <proyecto>/memory/ (el filtro vive en lib/cerebro-sync.js → FILTROS.memoria); las
 * transcripciones .jsonl nunca. Las carpetas de proyecto se llaman por la ruta codificada, así que dos equipos con
 * las mismas rutas comparten la ruta relativa. Se apaga con cerebro.memoria_claude.activo = false.
 */
function dirMemoriaClaude() {
  const m = cfgCerebro().memoria_claude || {};
  if (m.activo === false) return null;
  const crudo = String(m.dir || '~/.claude/projects');
  const dir = path.resolve(crudo.replace(/^~(?=$|[\\/])/, require('os').homedir()));
  return fs.existsSync(dir) ? dir : null;
}

function raicesConfig() {
  const r = cfgNube().raices;
  const out = {};
  if (r && typeof r === 'object' && Object.keys(r).length) Object.assign(out, r);
  else {
    const est = C.stateDir();
    if (est) out.estado = est;
    const cor = (C.config().conocimiento || {}).dir;
    if (cor) out.conocimiento = cor;
  }
  if (!out.memoria) { const mem = dirMemoriaClaude(); if (mem) out.memoria = mem; }
  return out;
}

function esquemaElegido() { return C.arg('--esquema', null) || cfgNube().esquema || 'cerebro'; }
function motorNube() { return M.motorSupabase({ esquema: esquemaElegido() }); }

// ------------------------------------------------------------------ estado de sincronización de este equipo
const rutaEstado = (esquema) => path.join(C.OS_HOME, `cerebro-sync-${esquema}.json`);
function leerEstado(esquema) {
  const ruta = rutaEstado(esquema);
  if (!fs.existsSync(ruta)) return S.nuevoEstado();
  const e = C.leerJson(ruta, null);
  if (!e || !e.dispositivo) throw new Error(`el estado de sincronización está ilegible: ${ruta} (no se reemplaza solo; revísalo)`);
  return e;
}
function guardarEstado(esquema, e) {
  const ruta = rutaEstado(esquema);
  const tmp = ruta + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(e, null, 1), 'utf8');
  fs.renameSync(tmp, ruta);
}

/** Candado para no correr dos sincronizaciones a la vez en este equipo (uno viejo de más de 30 min se ignora). */
function conCandado(fn) {
  const ruta = path.join(C.OS_HOME, 'cerebro-sync.lock');
  try {
    const st = fs.statSync(ruta);
    if (Date.now() - st.mtimeMs < 30 * 60000) throw new Error('ya hay una sincronización corriendo en este equipo (cerebro-sync.lock)');
    fs.unlinkSync(ruta);
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  fs.writeFileSync(ruta, String(process.pid), { flag: 'wx' });
  try { return fn(); } finally { try { fs.unlinkSync(ruta); } catch (_) { /* ya no estaba */ } }
}

// ------------------------------------------------------------------ registro en ⚙ Config · Bases de datos
function escribirJsonComoEstaba(ruta, datos) {
  let forma = { bom: false, eol: '\n' };
  try {
    const crudo = fs.readFileSync(ruta, 'utf8');
    forma = { bom: crudo.startsWith('\uFEFF'), eol: crudo.includes('\r\n') ? '\r\n' : '\n' };
    if (!fs.existsSync(ruta + '.antes-consola')) fs.copyFileSync(ruta, ruta + '.antes-consola');
  } catch (_) { /* archivo nuevo */ }
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const tmp = ruta + '.tmp-consola';
  fs.writeFileSync(tmp, (forma.bom ? '\uFEFF' : '') + JSON.stringify(datos, null, 2).replace(/\n/g, forma.eol) + forma.eol, 'utf8');
  fs.renameSync(tmp, ruta);
}

/** Registra (o actualiza) la conexión «cerebro». Lee la cadena del almacén solo para sacar servidor, usuario y base. */
function registrar() {
  const credencial = cfgNube().credencial || 'cerebro-supabase-pg';
  const dsn = Cf.leerSecreto(credencial);
  if (!dsn) throw new Error(`no hay cadena de conexión en el almacén (cuenta ${credencial})`);
  let u;
  try { u = new URL(dsn.replace(/\uFEFF/g, '').trim()); } catch (_) { throw new Error('la cadena de conexión del almacén no es una URL postgres://…'); }
  const id = cfgNube().conexion || 'cerebro';
  const regRuta = path.join(C.OS_HOME, 'conexiones-bd.json');
  const reg = C.leerJson(regRuta, null) || { conexiones: [], etiquetas_propias: [] };
  if (!Array.isArray(reg.conexiones)) throw new Error('conexiones-bd.json no tiene la forma esperada: no lo toco');
  const archivo = path.join(C.OS_HOME, 'conexiones', `${id}.json`);
  const previo = C.leerJson(archivo, {}) || {};
  const datos = Object.assign({}, previo, {
    servidor: `${u.hostname}${u.port ? ':' + u.port : ''}`,
    usuario: decodeURIComponent(u.username || ''),
    catalogos: [decodeURIComponent((u.pathname || '/postgres').slice(1) || 'postgres')],
    password_en: 'almacen',
    credencial,
    uso: 'Motor del cerebro en la nube (cerebro-nube.js). Infraestructura propia del cerebro: la usa el motor por su código; Claude no la consulta por su cuenta.',
  });
  // Para Claude fuera del motor: leer pregunta y todo lo que escribe queda bloqueado (lo cambia el usuario en la consola).
  datos.permisos = Object.assign({ leer: 'preguntar', crear: 'bloqueado', actualizar: 'bloqueado', borrar: 'bloqueado', estructura: 'bloqueado', ejecutar: 'bloqueado' }, previo.permisos || {});
  datos.modo_lectura = datos.permisos.leer === 'automatico' ? 'automatico' : 'supervisado';
  datos.modo_escritura = 'supervisado';
  delete datos.password;
  escribirJsonComoEstaba(archivo, datos);
  const ent = reg.conexiones.find((c) => c.id === id);
  if (ent) Object.assign(ent, { nombre: ent.nombre || id, archivo, motor: 'postgresql' });
  else reg.conexiones.push({ id, nombre: id, archivo, motor: 'postgresql', etiquetas: [] });
  escribirJsonComoEstaba(regRuta, reg);
  return { id, archivo, nueva: !ent };
}

// ------------------------------------------------------------------ comandos
function imprimirSync(r) {
  const L = [];
  L.push(`${r.simulacion ? 'SIMULACIÓN (nada se escribió; --aplicar para hacerlo)' : 'Sincronización aplicada'} · equipo ${r.dispositivo} · marca ${r.marca_inicial} → ${r.marca_final}`);
  L.push(`  sube ${r.subidas.length} · baja ${r.bajadas.length} · borrados que sube ${r.borrados_subidos.length} · sin cambio ${r.sin_cambio}`);
  const lista = (titulo, xs, f) => { if (xs.length) { L.push(`  ${titulo} (${xs.length}):`); for (const x of xs.slice(0, 30)) L.push(`    · ${f(x)}`); if (xs.length > 30) L.push(`    … y ${xs.length - 30} más`); } };
  lista('CONFLICTOS (no se pisó nada)', r.conflictos, (x) => `${x.ruta} — ${x.motivo}${x.archivo ? ` → ${x.archivo}` : ''}`);
  lista('Conflictos abiertos (resuélvelos y borra el archivo .conflicto)', r.conflictos_abiertos || [], (x) => `${x.ruta} ↔ ${x.archivo}`);
  lista('Borrados en otro equipo', r.borrados_remotos, (x) => `${x.ruta} — ${x.accion}`);
  lista('Se conservan aquí', r.conservadas, (x) => `${x.ruta} — ${x.motivo}`);
  lista('Conflictos resueltos', r.resueltos, (x) => x);
  lista('FALLOS (se reintentan en la próxima pasada)', r.fallos, (x) => `${x.fase}${x.ruta ? ' ' + x.ruta : ''}${x.lote ? ' lote ' + x.lote : ''}: ${x.error}`);
  console.log(L.join('\n'));
}

function sync() {
  const esquema = esquemaElegido();
  const llave = Cf.llaveDelAlmacen();
  if (!llave) throw new Error('este equipo no tiene la llave de cifrado: --llave-nueva (primer equipo) o --llave-importar <archivo>');
  const G = require('./cerebro-grafo.js');
  const motor = motorNube();
  const aplicar = tiene('--aplicar');
  const correr = () => {
    const estado = leerEstado(esquema);
    if (aplicar && !fs.existsSync(rutaEstado(esquema))) guardarEstado(esquema, estado);
    return S.sincronizar({ motor, raices: raicesConfig(), estado, llave, aplicar, embeber: M.embeber, leerNota: G.leerNota,
      saltar: S.SALTAR_SYNC, lote: Number(C.arg('--lote', cfgNube().lote || 25)), confirmarBorrados: tiene('--confirmar-borrados'),
      guardarEstado: (e) => guardarEstado(esquema, e), papelera: path.join(C.OS_HOME, '_papelera-cerebro') });
  };
  const t0 = Date.now();
  const r = aplicar ? conCandado(correr) : correr();
  imprimirSync(r);
  console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return r.fallos.length ? 1 : 0;
}

function estado() {
  const motor = M.nombreMotor();
  console.log(`Motor elegido (config.json → cerebro.motor): ${motor}${motor === 'local' ? ' (lo de siempre; la nube no se usa)' : ''}`);
  let llave;
  try { llave = Cf.llaveDelAlmacen(); } catch (e) { console.log(`Llave de cifrado: ✗ ${e.message}`); }
  if (llave !== undefined) console.log(`Llave de cifrado: ${llave ? `en el almacén (huella ${Cf.huellaLlave(llave)})` : 'no hay (--llave-nueva o --llave-importar)'}`);
  const reg = M.conexionRegistrada();
  console.log(`Conexión «${cfgNube().conexion || 'cerebro'}» en ⚙ Config · Bases de datos: ${reg ? 'registrada' : 'no registrada (--registrar)'}`);
  console.log(`Raíces que se sincronizan: ${Object.entries(raicesConfig()).map(([n, r]) => `${n} = ${r}`).join(' · ') || '(ninguna)'}`);
  const esquema = esquemaElegido();
  try {
    const e = M.motorSupabase({ esquema }).estado();
    if (!e.existe) console.log(`Nube (esquema ${esquema}): no inicializado (--inicializar)`);
    else console.log(`Nube (esquema ${esquema}): ${e.notas} notas · ${e.borradas} borradas · ${e.trozos} trozos · versión ${e.version} · llave ${e.meta.llave_huella || '(aún no se ha subido nada)'} · ${e.dispositivos.length} equipo(s)`);
  } catch (e) { console.log(`Nube: ✗ ${e.message}`); }
  if (fs.existsSync(rutaEstado(esquema))) {
    const s = C.leerJson(rutaEstado(esquema), {}) || {};
    console.log(`Este equipo: ${(s.dispositivo || {}).id} · marca ${s.marca} · ${Object.keys(s.base || {}).length} notas en la base común · ${Object.keys(s.conflictos || {}).length} conflicto(s) abiertos · última ${(s.ultima || {}).cuando || 'nunca'}`);
  } else console.log('Este equipo: todavía no ha sincronizado.');
}

function buscar() {
  const q = C.arg('--buscar', '');
  const nombre = C.arg('--motor', null) || M.nombreMotor();
  const motor = nombre === 'supabase' ? motorNube() : M.crear(nombre);
  const tope = Number(C.arg('--tope', 10)) || 10;
  const res = tiene('--palabra') ? motor.buscarPalabra(q, { tope }) : motor.buscarSignificado(q, { tope });
  if (tiene('--json')) { console.log(JSON.stringify(res)); return; }
  for (const x of res) console.log(`  ${x.ruta}${x.similitud !== undefined ? `  (${x.similitud})` : ''}${x.titulo ? `\n    ${x.titulo}` : ''}`);
  if (!res.length) console.log('  (sin resultados)');
}

function main() {
  if (tiene('--ayuda') || process.argv.length <= 2) {
    console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(2, 26).map((l) => l.replace(/^ \*\/?\s?/, '')).join('\n'));
    return 0;
  }
  if (tiene('--resumen')) { estado(); return 0; }   // no --estado: ese nombra la carpeta de estado (comun.js)
  if (tiene('--registrar')) {
    const r = registrar();
    console.log(`Conexión «${r.id}» ${r.nueva ? 'registrada' : 'actualizada'} en ⚙ Config · Bases de datos (${r.archivo}). Contraseña: en el almacén; no se escribió en el archivo.`);
    return 0;
  }
  if (tiene('--llave-nueva')) {
    const r = Cf.llaveNueva({ dirRespaldo: path.join(C.OS_HOME, 'respaldos'), reemplazar: tiene('--reemplazar') });
    console.log(`Llave nueva en el almacén de credenciales (huella ${r.huella}).\nArchivo de respaldo: ${r.archivo}\n` +
      'Guárdalo fuera de este equipo (gestor de contraseñas) y bórralo de aquí: sin la llave no se puede leer lo que se suba.');
    return 0;
  }
  if (C.arg('--llave-importar', null)) {
    const r = Cf.llaveImportar(path.resolve(C.arg('--llave-importar')), { reemplazar: tiene('--reemplazar') });
    console.log(r.yaEstaba ? `Este equipo ya tenía esa llave (huella ${r.huella}).` : `Llave importada al almacén (huella ${r.huella}).`);
    return 0;
  }
  if (tiene('--inicializar')) {
    const t0 = Date.now();
    const r = motorNube().inicializar();
    console.log(`Esquema ${r.esquema} ${r.creado ? 'creado' : 'ya existía (sin cambios destructivos)'} · vectores de ${r.dim} dimensiones · extensión vector en «${r.extension}» · ${Date.now() - t0} ms`);
    return 0;
  }
  if (tiene('--sync')) return sync();
  if (C.arg('--buscar', null)) { buscar(); return 0; }
  console.error('Opción desconocida. node cerebro-nube.js --ayuda');
  return 2;
}

if (require.main === module) {
  try { process.exit(main()); } catch (e) {
    console.error(`cerebro-nube: ${e && e.message}`);
    process.exit(1);
  }
}

module.exports = { raicesConfig, dirMemoriaClaude, registrar, sync, main };
