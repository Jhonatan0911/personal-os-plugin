#!/usr/bin/env node
/*
 * Personal OS — siembra la carpeta de estado y la configuración del usuario (lo usa /os-setup).
 *
 * Es idempotente y NUNCA pisa nada: si un archivo ya existe, lo deja como está y lo reporta.
 *
 * Uso:
 *   node os-setup.js --estado <ruta absoluta> [--owner "Nombre"] [--zona America/Bogota]
 *                    [--festivos 2026-01-01,2026-05-01,...]
 *   node os-setup.js --estado <ruta> --dry     → muestra lo que haría sin escribir
 *
 * Llevar un Personal OS que ya existe a otro equipo (5.2.0):
 *   node os-setup.js --exportar <archivo>      → en el equipo de origen: config.json portátil, sin secretos
 *                                                ni equipo.rol, con su encabezado _personal_os_portatil
 *   node os-setup.js --importar <archivo> [--estado <ruta>] [--rol worker|principal] [--dry]
 *                                              → en el equipo nuevo: reescribe las rutas del home de origen al
 *                                                de este equipo, respalda el config.json que hubiera como
 *                                                config.antes-importar-<sello>.json y escribe el nuevo.
 *   El archivo se lleva a mano (USB, gestor de contraseñas, correo propio): nunca por carpeta compartida ni Git.
 *   Las credenciales (cadena del cerebro, llave de cifrado) NUNCA viajan en él: se cargan a mano en el destino.
 *
 * Qué hace:
 *   1. Crea la carpeta de estado con riesgos/, compromisos/, decisiones/, alcances/, personas/,
 *      bitacora/, proyectos/, _datos/, handoff/, timesheet/ y config/ (con su README cada una).
 *   2. Copia las plantillas (tablero.md, config/fuentes.yaml, config/consola-layout.json, .gitignore).
 *   3. Escribe ~/.claude/personal-os/config.json desde la plantilla (o completa el existente sin
 *      borrar claves) con owner, stateDir, zonaHoraria y festivos.
 *   4. Escribe `active` en state.flag si no existe, y exigencia.json en `estricto` si no existe.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('./lib/comun.js');

const dry = process.argv.includes('--dry');
const PLANT = path.join(C.PLUGIN_ROOT, 'plantillas');
const CARPETAS = ['riesgos', 'compromisos', 'decisiones', 'alcances', 'personas', 'bitacora',
  'proyectos', '_datos', 'handoff', 'timesheet', 'config'];

const hecho = [];
const respetado = [];

/** Valores de ejemplo de plantillas/config.json que nunca deben quedar como datos reales. */
const EJEMPLOS = new Set(['Nombre de un cliente', 'nombre-de-un-servidor', '10.0.0.', 'Tu Nombre']);
const esEjemplo = (v) => typeof v === 'string' && (/^\/ruta\//.test(v) || EJEMPLOS.has(v));
/** Quita en sitio los valores de ejemplo: strings «/ruta/…», listas con ejemplos y objetos cuya ruta es de ejemplo. */
function limpiarEjemplos(o) {
  let n = 0;
  if (Array.isArray(o)) {
    for (let i = o.length - 1; i >= 0; i--) {
      const v = o[i];
      if (esEjemplo(v) || (v && typeof v === 'object' && !Array.isArray(v) && esEjemplo(v.ruta))) { o.splice(i, 1); n++; }
      else if (v && typeof v === 'object') n += limpiarEjemplos(v);
    }
  } else if (o && typeof o === 'object') {
    for (const k of Object.keys(o)) {
      if (k === 'owner') continue;   // «Tu Nombre» lo reemplaza --owner; si no lo dan, se queda para que se vea
      if (esEjemplo(o[k])) { delete o[k]; n++; } else if (o[k] && typeof o[k] === 'object') n += limpiarEjemplos(o[k]);
    }
  }
  return n;
}

function escribir(ruta, contenido) {
  if (fs.existsSync(ruta)) { respetado.push(ruta); return; }
  if (!dry) {
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
    fs.writeFileSync(ruta, contenido, 'utf8');
  }
  hecho.push(ruta);
}

function copiarArbol(origen, destino) {
  if (!fs.existsSync(origen)) return;
  for (const e of fs.readdirSync(origen, { withFileTypes: true })) {
    const o = path.join(origen, e.name);
    let nombre = e.name === 'gitignore.txt' ? '.gitignore' : e.name;
    const d = path.join(destino, nombre);
    if (e.isDirectory()) copiarArbol(o, d);
    else escribir(d, C.leerTexto(o, ''));
  }
}

// ── Exportar / importar (5.2.0) ────────────────────────────────────────────────────────────────────────
const os = require('os');
const MARCA_PORTATIL = '_personal_os_portatil';
const CABECERA = [MARCA_PORTATIL, 'exportado', 'desde', 'home'];

/**
 * ¿El nombre de la clave delata un secreto? token, secret, password, apikey, llave por subcadena; «pat» solo
 * como palabra (azurePat, azure_pat, PAT), para no llevarse «path», «patron» o «patrones».
 */
function esClaveSecreta(k) {
  const s = String(k);
  if (/token|secret|password|api_?key|llave/i.test(s)) return true;
  const palabras = s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).map((w) => w.toLowerCase());
  return palabras.includes('pat');
}

/** Quita en sitio las claves secretas (recursivo) y devuelve sus rutas (a.b.c) para avisar. */
function quitarSecretos(o, prefijo = '') {
  const quitadas = [];
  if (Array.isArray(o)) o.forEach((v, i) => quitadas.push(...quitarSecretos(v, `${prefijo}[${i}]`)));
  else if (o && typeof o === 'object') {
    for (const k of Object.keys(o)) {
      const ruta = prefijo ? `${prefijo}.${k}` : k;
      if (esClaveSecreta(k)) { delete o[k]; quitadas.push(ruta); } else quitadas.push(...quitarSecretos(o[k], ruta));
    }
  }
  return quitadas;
}

const sinFinal = (p) => String(p || '').replace(/[\\/]+$/, '');
/**
 * Si `s` empieza por la carpeta `desde` (con / o con \, sin distinguir mayúsculas en Windows), la cambia por
 * `hacia` escrita con el mismo separador que usaba `s`. Si no, devuelve null.
 */
function cambiarPrefijo(s, desde, hacia) {
  if (typeof s !== 'string' || !desde) return null;
  const d = sinFinal(desde).replace(/\\/g, '/');
  const n = s.replace(/\\/g, '/');
  const igual = /^[A-Za-z]:/.test(d) ? n.slice(0, d.length).toLowerCase() === d.toLowerCase() : n.slice(0, d.length) === d;
  if (!igual || (n.length > d.length && n[d.length] !== '/')) return null;
  // Destino POSIX: siempre «/». Destino Windows: el separador que ya usaba el valor.
  const sep = !/^[A-Za-z]:/.test(hacia) ? '/' : (s.includes('\\') && !s.includes('/') ? '\\' : '/');
  const base = sinFinal(hacia).replace(/[\\/]/g, sep);
  return base + s.slice(d.length).replace(/[\\/]/g, sep);
}

/** Reescribe en sitio valores (y claves) que empiezan por `desde`. Devuelve cuántos cambió. */
function reescribirRutas(o, desde, hacia) {
  let n = 0;
  if (Array.isArray(o)) {
    for (let i = 0; i < o.length; i++) {
      const r = cambiarPrefijo(o[i], desde, hacia);
      if (r !== null) { if (r !== o[i]) n++; o[i] = r; } else if (o[i] && typeof o[i] === 'object') n += reescribirRutas(o[i], desde, hacia);
    }
  } else if (o && typeof o === 'object') {
    for (const k of Object.keys(o)) {
      let v = o[k];
      const r = cambiarPrefijo(v, desde, hacia);
      if (r !== null) { if (r !== v) n++; v = r; } else if (v && typeof v === 'object') n += reescribirRutas(v, desde, hacia);
      const k2 = cambiarPrefijo(k, desde, hacia);
      if (k2 !== null && k2 !== k) { delete o[k]; o[k2] = v; n++; } else o[k] = v;
    }
  }
  return n;
}

/** Rutas absolutas (o ~/…) de la config que no existen en este equipo: aviso, no error. */
function rutasAusentes(o, prefijo = '', fuera = []) {
  const esRuta = (s) => typeof s === 'string' && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s) && !/\s{2}|\n/.test(s)
    && (/^[A-Za-z]:[\\/]/.test(s) || /^~[\\/]/.test(s) || /^\/[^/]/.test(s));
  if (Array.isArray(o)) o.forEach((v, i) => rutasAusentes(v, `${prefijo}[${i}]`, fuera));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) rutasAusentes(o[k], prefijo ? `${prefijo}.${k}` : k, fuera);
  else if (esRuta(o)) {
    const abs = o.replace(/^~(?=[\\/])/, os.homedir());
    if (!fs.existsSync(abs)) fuera.push(`${prefijo}: ${o}`);
  }
  return fuera;
}

const sello = (d = new Date()) => { const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

function exportar(destinoArg) {
  const rutaCfg = path.join(C.OS_HOME, 'config.json');
  if (!fs.existsSync(rutaCfg)) throw new Error(`no hay ${rutaCfg.replace(/\\/g, '/')}: nada que exportar (en este equipo corre /os-setup primero)`);
  const cfg = C.leerJson(rutaCfg, null);
  if (!cfg || typeof cfg !== 'object') throw new Error(`${rutaCfg.replace(/\\/g, '/')} no se pudo leer como JSON: revísalo antes de exportar`);
  const destino = path.resolve(destinoArg);
  if (fs.existsSync(destino)) {
    const previo = C.leerJson(destino, null);
    if (!previo || previo[MARCA_PORTATIL] === undefined) throw new Error(`${destino.replace(/\\/g, '/')} ya existe y no es una exportación del Personal OS: elige otro nombre`);
  }
  for (const k of CABECERA) delete cfg[k];
  const quitadas = quitarSecretos(cfg);
  if (cfg.equipo && typeof cfg.equipo === 'object') { delete cfg.equipo.rol; if (!Object.keys(cfg.equipo).length) delete cfg.equipo; }
  const salida = Object.assign({ [MARCA_PORTATIL]: 1, exportado: new Date().toISOString(), desde: os.hostname(), home: os.homedir() }, cfg);
  if (!dry) {
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, JSON.stringify(salida, null, 2) + '\n', 'utf8');
  }
  console.log(`${dry ? '[dry] ' : ''}Config portátil ${dry ? 'se escribiría en' : 'escrita en'} ${destino.replace(/\\/g, '/')}`);
  console.log(`  owner: ${cfg.owner || '(sin owner)'} · stateDir: ${cfg.stateDir || '(sin stateDir)'}`);
  console.log(quitadas.length ? `  Claves con secretos quitadas (${quitadas.length}): ${quitadas.join(', ')}` : '  Sin claves de secretos que quitar.');
  console.log('  equipo.rol no viaja: lo decide el equipo de destino (--rol al importar).');
  console.log('\nLlévalo a mano (USB, gestor de contraseñas o tu propio correo); nunca por carpeta compartida ni Git.');
  console.log('Las credenciales (cadena del cerebro, llave de cifrado) no van en este archivo: se cargan a mano en el destino.');
}

function importar(origenArg) {
  const origen = path.resolve(origenArg);
  const datos = C.leerJson(origen, null);
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new Error(`${origen.replace(/\\/g, '/')} no existe o no es JSON`);
  if (datos[MARCA_PORTATIL] !== 1) throw new Error(`${origen.replace(/\\/g, '/')} no es una exportación del Personal OS (falta "${MARCA_PORTATIL}": 1); créala con --exportar en el equipo de origen`);
  const homeOrigen = typeof datos.home === 'string' ? datos.home : '';
  const desde = datos.desde || '(equipo sin nombre)';
  const cfg = Object.assign({}, datos);
  for (const k of CABECERA) delete cfg[k];
  // Por si el archivo se editó a mano: tampoco entra un secreto por aquí.
  const quitadas = quitarSecretos(cfg);

  const homeAqui = os.homedir();
  const mismoHome = sinFinal(homeOrigen).replace(/\\/g, '/').toLowerCase() === sinFinal(homeAqui).replace(/\\/g, '/').toLowerCase();
  const reescritas = homeOrigen && !mismoHome ? reescribirRutas(cfg, homeOrigen, homeAqui) : 0;
  const estadoArg = C.arg('--estado', null);
  let movidasEstado = 0;
  if (estadoArg) {
    const estado = path.resolve(estadoArg).replace(/\\/g, '/');
    const previo = typeof cfg.stateDir === 'string' ? cfg.stateDir : '';
    if (previo && sinFinal(previo).replace(/\\/g, '/').toLowerCase() !== estado.toLowerCase()) {
      const guardado = previo; cfg.stateDir = '';
      movidasEstado = reescribirRutas(cfg, guardado, estado);
    }
    cfg.stateDir = estado;
  }
  const rolArg = String(C.arg('--rol', '') || '').trim().toLowerCase();
  if (rolArg && rolArg !== 'principal' && rolArg !== 'worker') throw new Error(`--rol ${rolArg}: debe ser principal o worker`);
  cfg.equipo = (cfg.equipo && typeof cfg.equipo === 'object') ? cfg.equipo : {};
  cfg.equipo.rol = rolArg || 'worker';

  const rutaCfg = path.join(C.OS_HOME, 'config.json');
  const texto = JSON.stringify(cfg, null, 2) + '\n';
  const actual = C.leerTexto(rutaCfg, null);
  let respaldo = null;
  const igual = actual !== null && actual.replace(/\r\n/g, '\n') === texto;
  if (!igual) {
    if (actual !== null) {
      respaldo = path.join(C.OS_HOME, `config.antes-importar-${sello()}.json`);
      if (!dry) fs.copyFileSync(rutaCfg, respaldo);
    }
    if (!dry) { fs.mkdirSync(C.OS_HOME, { recursive: true }); fs.writeFileSync(rutaCfg, texto, 'utf8'); }
  }
  escribir(path.join(C.OS_HOME, 'state.flag'), 'active');
  escribir(path.join(C.OS_HOME, 'exigencia.json'),
    JSON.stringify({ nivel: 'estricto', actualizado: `${C.ahora().ymd}`, por: 'os-setup --importar' }, null, 2) + '\n');

  const rel = (p) => String(p).replace(/\\/g, '/');
  console.log(`${dry ? '[dry] ' : ''}Config importada desde ${desde} (exportada ${datos.exportado || 'sin fecha'})`);
  console.log(`  owner:    ${cfg.owner || '(sin owner)'}`);
  console.log(`  zona:     ${cfg.zonaHoraria || '(sin zona)'}`);
  console.log(`  stateDir: ${cfg.stateDir || '(sin stateDir)'}${estadoArg ? ' (de --estado)' : ''}`);
  console.log(`  rol:      ${cfg.equipo.rol}${rolArg ? '' : ' (por defecto al importar)'}`);
  console.log(`  rutas:    ${reescritas} reescrita(s) de ${rel(homeOrigen) || '(home de origen desconocido)'} a ${rel(homeAqui)}${movidasEstado ? `; ${movidasEstado} movida(s) a la carpeta de estado nueva` : ''}`);
  if (quitadas.length) console.log(`  secretos: ${quitadas.length} clave(s) quitadas del archivo: ${quitadas.join(', ')}`);
  console.log(`  config.json: ${igual ? 'ya era igual, no se tocó' : (respaldo ? `escrito; el anterior quedó en ${rel(respaldo)}` : 'escrito (nuevo)')}`);
  hecho.forEach((p) => console.log('  + ' + rel(p)));
  respetado.forEach((p) => console.log('  = ' + rel(p) + ' (ya existía)'));
  const ausentes = rutasAusentes(cfg);
  if (ausentes.length) {
    console.log(`\nAviso: ${ausentes.length} ruta(s) de la config no existen en este equipo (crea, clona o corrige en config.json):`);
    ausentes.forEach((a) => console.log('  ? ' + rel(a)));
  }
  console.log('\nSiguiente: credenciales a mano (cadena del cerebro y llave), cerebro-sync y regenerar reglas (ver /os-setup, paso 0).');
}

try {
  const exportarArg = C.arg('--exportar', null);
  const importarArg = C.arg('--importar', null);
  if (exportarArg && importarArg) throw new Error('--exportar y --importar no van juntos');
  if (process.argv.includes('--exportar') && !exportarArg) throw new Error('--exportar necesita el archivo de salida');
  if (process.argv.includes('--importar') && !importarArg) throw new Error('--importar necesita el archivo exportado');
  if (exportarArg) { exportar(exportarArg); process.exit(0); }
  if (importarArg) { importar(importarArg); process.exit(0); }

  const estadoArg = C.arg('--estado', null);
  if (!estadoArg) {
    console.log('Uso: node os-setup.js --estado <ruta absoluta> [--owner "Nombre"] [--zona America/Bogota] [--festivos AAAA-MM-DD,...] [--dry]');
    console.log('     node os-setup.js --exportar <archivo>');
    console.log('     node os-setup.js --importar <archivo> [--estado <ruta>] [--rol worker|principal] [--dry]');
    process.exit(1);
  }
  const estado = path.resolve(estadoArg);
  const owner = C.arg('--owner', null);
  const zona = C.arg('--zona', null);
  const festivosArg = C.arg('--festivos', null);

  if (zona) {
    try { new Intl.DateTimeFormat('es', { timeZone: zona }); }
    catch (e) { console.log(`error: zona horaria "${zona}" no es válida (usa un nombre IANA, p. ej. America/Bogota)`); process.exit(1); }
  }
  const festivos = festivosArg ? festivosArg.split(/[,\s]+/).filter(Boolean) : null;
  if (festivos && festivos.some((f) => !/^\d{4}-\d{2}-\d{2}$/.test(f))) {
    console.log('error: --festivos espera fechas AAAA-MM-DD separadas por coma'); process.exit(1);
  }

  // 1-2. Carpeta de estado
  if (!dry) fs.mkdirSync(estado, { recursive: true });
  for (const c of CARPETAS) if (!dry) fs.mkdirSync(path.join(estado, c), { recursive: true });
  copiarArbol(path.join(PLANT, 'estado'), estado);
  const layout = path.join(PLANT, 'consola-layout.json');
  if (fs.existsSync(layout)) escribir(path.join(estado, 'config', 'consola-layout.json'), C.leerTexto(layout, ''));

  // 3. config.json (se completa, nunca se borra lo que ya tenga)
  const rutaCfg = path.join(C.OS_HOME, 'config.json');
  const existente = C.leerJson(rutaCfg, null);
  const base = existente || C.leerJson(path.join(PLANT, 'config.json'), {}) || {};
  base.stateDir = estado.replace(/\\/g, '/');
  // La plantilla trae ejemplos («/ruta/a/…», «Nombre de un cliente»). Antes se copiaban tal cual y en un equipo
  // nuevo la corteza, los ámbitos y la búsqueda apuntaban a rutas que no existen (25/11/2026: «la corteza no está
  // configurada» en la primera instalación de un cliente). Se quitan, también de un config.json ya sembrado.
  const quitados = limpiarEjemplos(base);
  if (quitados) hecho.push(`config.json: ${quitados} valor(es) de ejemplo quitados`);
  // Corteza (saber común): por defecto dentro del estado. Si la ruta declarada no existe, se usa esta.
  const co = base.conocimiento = (base.conocimiento && typeof base.conocimiento === 'object') ? base.conocimiento : {};
  const dirCO = co.dir ? path.resolve(String(co.dir).replace(/^~(?=$|[\\/])/, require('os').homedir())) : null;
  if (!dirCO || !fs.existsSync(dirCO)) {
    co.dir = path.join(estado, 'conocimiento').replace(/\\/g, '/');
    if (!dry) fs.mkdirSync(path.join(estado, 'conocimiento', '_propuestas'), { recursive: true });
    hecho.push(`${co.dir}/ (corteza: tus lecciones CO-###; el sueño semanal propone las primeras)`);
  }
  if (!co.salida) co.salida = '~/.claude/rules/conocimiento';
  if (!Array.isArray(co.terminosProhibidos)) co.terminosProhibidos = [];
  // Destilado nocturno de la bitácora (4.23.0): apagado por defecto; se completa sin pisar lo que ya haya.
  const ce = base.cerebro = (base.cerebro && typeof base.cerebro === 'object') ? base.cerebro : {};
  if (!ce.destilar_auto || typeof ce.destilar_auto !== 'object') ce.destilar_auto = { activo: false, hora: '22:00' };
  // Rol del equipo y vigía de RAM (5.1.0): se completan sin pisar. `--rol worker` marca el segundo equipo.
  const eq = base.equipo = (base.equipo && typeof base.equipo === 'object') ? base.equipo : {};
  const rolArg = String(C.arg('--rol', '') || '').trim().toLowerCase();
  if (rolArg === 'principal' || rolArg === 'worker') { eq.rol = rolArg; hecho.push(`config.json: equipo.rol = ${rolArg}`); }
  else if (rolArg) throw new Error(`--rol ${rolArg}: debe ser principal o worker`);
  if (!eq.rol) eq.rol = 'principal';
  if (!base.ram || typeof base.ram !== 'object') base.ram = { activo: true, amarillo_pct: 15, rojo_pct: 8, sostenido_min: 2 };
  if (owner) base.owner = owner;
  if (zona) base.zonaHoraria = zona;
  if (festivos) base.festivos = Array.from(new Set([...(Array.isArray(base.festivos) ? base.festivos : []), ...festivos])).sort();
  if (!dry) {
    fs.mkdirSync(C.OS_HOME, { recursive: true });
    fs.writeFileSync(rutaCfg, JSON.stringify(base, null, 2) + '\n', 'utf8');
  }
  hecho.push(rutaCfg + (existente ? ' (completado, sin borrar claves)' : ' (nuevo)'));

  // 4. bandera y dial
  escribir(path.join(C.OS_HOME, 'state.flag'), 'active');
  escribir(path.join(C.OS_HOME, 'exigencia.json'),
    JSON.stringify({ nivel: 'estricto', actualizado: `${C.ahora().ymd}`, por: 'os-setup' }, null, 2) + '\n');

  const rel = (p) => p.replace(/\\/g, '/');
  console.log(`${dry ? '[dry] ' : ''}Personal OS listo en ${rel(estado)}`);
  console.log(`\nCreado (${hecho.length}):`);
  hecho.forEach((p) => console.log('  + ' + rel(p)));
  if (respetado.length) {
    console.log(`\nYa existía, no se tocó (${respetado.length}):`);
    respetado.forEach((p) => console.log('  = ' + rel(p)));
  }
  console.log('\nSiguiente: completa los <placeholders> de config/fuentes.yaml y, en config.json, '
    + 'timesheet (categorías, clientes, jornada) y festivos de tu país.');
} catch (e) {
  console.log('error: ' + e.message);
  process.exit(1);
}
