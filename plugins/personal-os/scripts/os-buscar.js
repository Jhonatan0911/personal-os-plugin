#!/usr/bin/env node
/*
 * Personal OS — búsqueda en TODAS las fuentes.
 *
 * Por qué existe: una vez se afirmó que un acuerdo de equipo "no decía nada" de un tema porque se
 * buscó en una sola carpeta; la regla estaba en otra. Afirmar que algo NO está escrito exige haber
 * barrido todas las fuentes; este script es esa barrida, y el hook verificar-ausencia.js comprueba
 * que se usó antes de afirmar una ausencia.
 *
 * Fuentes que barre:
 *   · el estado del usuario (stateDir), recursivo;
 *   · el núcleo y las skills del plugin;
 *   · ~/.claude/personal-os (config, notas sueltas) y sus skills/;
 *   · la corteza de conocimiento (config.json → conocimiento.dir), si vive fuera del estado;
 *   · las instrucciones globales (~/.claude/*.md) y la memoria persistente (~/.claude/projects/<x>/memory);
 *   · las carpetas extra declaradas en config.json → busqueda.fuentes (texto) y busqueda.binarios
 *     (PDF/Office: solo se compara el NOMBRE del archivo).
 *
 * Uso:  node os-buscar.js <término> [<término> ...] [--regex] [--todo]
 *   Los términos se buscan sin distinguir mayúsculas ni tildes (OR entre términos).
 *   --regex  trata cada término como expresión regular.
 *   --todo   no recorta resultados por archivo.
 *   --sin-vecinos  no agrega los vecinos del grafo del cerebro (cerebro-grafo.js).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const C = require('./lib/comun.js');

const HOME = os.homedir();
const CLAUDE = path.join(HOME, '.claude');
const TXT = ['.md', '.yaml', '.yml', '.json', '.txt'];

// Fuentes de texto: [etiqueta, ruta, recursivo, extensiones]
const TEXTO = [];
const estado = C.stateDir();
if (estado) TEXTO.push(['estado (fuente de verdad)', estado, true, TXT]);
// Instalado como plugin, el núcleo vive en el plugin; instalado suelto, vive en ~/.claude/personal-os.
if (path.resolve(C.PLUGIN_ROOT) !== path.resolve(C.OS_HOME)) {
  TEXTO.push(['núcleo del plugin (CORE, preámbulo)', C.PLUGIN_ROOT, false, ['.md']]);
  TEXTO.push(['skills del plugin', path.join(C.PLUGIN_ROOT, 'skills'), true, ['.md']]);
}
TEXTO.push(['núcleo y configuración del OS', C.OS_HOME, false, ['.md', '.json']]);
TEXTO.push(['skills del OS', path.join(C.OS_HOME, 'skills'), true, ['.md']]);
// La corteza (lecciones CO-###, config.json → conocimiento.dir). No se barría si vivía fuera del estado: la
// prueba de recuperación del 01/12/2026 no encontraba ninguna lección (4.12.0).
const corteza = (C.config().conocimiento || {}).dir;
if (corteza && !(estado && path.resolve(corteza).toLowerCase().startsWith(path.resolve(estado).toLowerCase() + path.sep))) {
  TEXTO.push(['corteza (conocimiento común)', corteza, true, ['.md']]);
}
TEXTO.push(['instrucciones globales', CLAUDE, false, ['.md']]);
try {
  for (const p of fs.readdirSync(path.join(CLAUDE, 'projects'))) {
    const mem = path.join(CLAUDE, 'projects', p, 'memory');
    let n = 0;
    try { n = fs.readdirSync(mem).filter((f) => f.endsWith('.md')).length; } catch (e) { /* no existe */ }
    if (n) TEXTO.push([`memoria persistente (${p.length > 48 ? '…' + p.slice(-47) : p})`, mem, false, ['.md'], 'memoria']);
  }
} catch (e) { /* sin memoria persistente */ }

const busq = C.config().busqueda || {};
for (const f of Array.isArray(busq.fuentes) ? busq.fuentes : []) {
  if (f && f.ruta) TEXTO.push([f.etiqueta || f.ruta, f.ruta, f.recursivo !== false, Array.isArray(f.ext) && f.ext.length ? f.ext : TXT]);
}
// Fuentes binarias: solo se compara el NOMBRE del archivo (el contenido no se lee).
const BINARIOS = [];
for (const b of Array.isArray(busq.binarios) ? busq.binarios : []) {
  if (b && b.ruta) BINARIOS.push([b.etiqueta || b.ruta, b.ruta]);
}
const EXT_BIN = ['.pdf', '.docx', '.doc', '.pptx', '.xlsx', '.xls'];
// Carpetas que nunca se recorren; config.json → busqueda.saltar suma otras (p. ej. cachés pesadas).
const SALTAR = new Set(['node_modules', '.git', '_archivo', '.obsidian']
  .concat(Array.isArray(busq.saltar) ? busq.saltar.map(String) : []));

const args = process.argv.slice(2);
const usarRegex = args.includes('--regex');
const todo = args.includes('--todo');
const terminos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--estado' || args[i] === '--hoy' || args[i] === '--significado') { i++; continue; }
  if (!args[i].startsWith('--')) terminos.push(args[i]);
}
if (!terminos.length) {
  console.log('Uso: node os-buscar.js <término> [<término> ...] [--regex] [--todo]');
  process.exit(1);
}

const plano = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const patrones = terminos.map((t) => usarRegex
  ? new RegExp(t, 'i')
  : new RegExp(plano(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
const coincide = (linea) => { const p = plano(linea); return patrones.some((r) => r.test(p)); };

// Palabras de la pregunta (4.15.1): con --significado, sus palabras con contenido entran a la búsqueda exacta como
// términos SECUNDARIOS (mitad de peso). Una nota sin el término pero con 2+ de ellas también entra. Antes la parte
// exacta solo usaba el término suelto y desperdiciaba el resto de la pregunta.
const VACIAS = new Set(('para pero como cual cuál cuales cuando cuándo donde dónde quien quién quienes porque porqué ' +
  'que qué esta este esto estas estos eso esos esas aquel algo alguna alguno algun nada todo toda todos todas otra otro ' +
  'otros otras sobre entre desde hasta hacia contra durante segun según sino tambien también ademas además ahora antes ' +
  'despues después luego siempre nunca solo sólo muy mucho mucha muchos mucha poco cada mismo misma tiene tienen tenia ' +
  'tenemos hace hacer hecho hizo hay habia había haber sido sera será fue fueron estar esta están estan estaba puede ' +
  'pueden podemos debe deben dice dicen decir donde ellos ellas nosotros usted ustedes suyo suya sus nuestro nuestra ' +
  'cosa cosas forma manera vez veces dias días bien ya').split(/\s+/).map(plano));
const iPreg = args.indexOf('--significado');
const secundarios = usarRegex || iPreg < 0 || !args[iPreg + 1] ? [] : [...new Set(
  plano(args[iPreg + 1]).split(/[^a-z0-9ñ-]+/).filter((w) => w.length >= 4 && !VACIAS.has(w)
    && !terminos.some((t) => plano(t).includes(w))))]
  .map((w) => new RegExp(`(^|[^a-z0-9ñ])${w.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}`, 'i'));

function listar(dir, recursivo, filtro, acc = [], prof = 0) {
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return acc; }
  for (const e of ents) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (recursivo && !SALTAR.has(e.name) && prof < 6) listar(full, recursivo, filtro, acc, prof + 1);
    } else if (filtro(e.name)) acc.push(full);
  }
  return acc;
}

/*
 * Puntaje de relevancia (4.14.0; lo calcula el código, CO-077). Por cada término: aparecer en el nombre del
 * archivo, el título o el id/name del frontmatter vale mucho; en el cuerpo, 1 + log(1 + veces). Se multiplica por
 * el tipo de nota (las notas-objeto pesan más; la bitácora y los registros por día, mucho menos), se compensa el
 * largo (un archivo enorme no gana solo por tamaño) y lo reciente recibe un empujón leve.
 */
const PESOS_RUTA = [
  // Índices que mencionan todo (CO-121: la memoria y el handoff son índices, no fuente): apuntan a la respuesta,
  // no la contienen, y le quitaban lugares arriba a la nota que sí la tiene.
  [/\/(MEMORY|HANDOFF|tablero)\.md$|\/handoff\/[^/]+\.md$|\/estado\/(decisiones|riesgos|compromisos)\.md$/i, 0.3],
  [/\/bitacora\//i, 0.25], [/\/(whatsapp|correo)\//i, 0.3], [/\/respaldos?\//i, 0.3],
  [/\/(decisiones|alcances|riesgos|compromisos|normativas|requerimientos|personas)\//i, 1.4],
  [/\/memory\//i, 1.3], [/\/hechos\//i, 1.2], [/\/conocimiento\//i, 1.2], [/\/skills?(-globales)?\//i, 0.8],
];
function puntaje(ruta, texto, nLineas, mtime, marcas) {
  const cab = plano(path.basename(ruta) + '\n' + ((texto.match(/^#\s+.+$/m) || [''])[0]) + '\n' +
    ((texto.match(/^(?:id|name|titulo):\s*.+$/gim) || []).join('\n')));
  const cuerpo = plano(texto);
  let s = 0, distintos = 0;
  for (const [r, w] of [...patrones.map((x) => [x, 1]), ...secundarios.map((x) => [x, 0.5])]) {
    const g = new RegExp(r.source, 'gi');
    const veces = (cuerpo.match(g) || []).length;
    if (!veces) continue;
    distintos += w;
    s += w * ((r.test(cab) ? 8 : 0) + 1 + Math.log(1 + veces));
  }
  if (distintos > 1) s *= 1 + 0.5 * (distintos - 1);
  const peso = (PESOS_RUTA.find(([re]) => re.test(ruta)) || [null, 1])[1];
  const dias = mtime ? (Date.now() - mtime) / 86400000 : 999;
  const reciente = dias <= 14 ? 1.2 : dias <= 60 ? 1.1 : 1;
  const imp = marcas && marcas.importado ? PESO_IMPORTADAS : 1;
  return (s * peso * reciente * imp) / (1 + Math.log10(1 + nLineas / 200));
}
const PESO_IMPORTADAS = C.pesoImportadas();

const MAX_POR_ARCHIVO = todo ? Infinity : 3;
const encontrados = [];   // para los vecinos del grafo
const barridas = [];
const vistos = new Set();
let total = 0;
// Las carpetas de memoria sin coincidencias se resumen en una sola línea (con muchos proyectos,
// listarlas una por una llena la salida de ceros).
const memVacia = { carpetas: 0, archivos: 0 };

for (const [etiqueta, dir, rec, exts, grupo] of TEXTO) {
  if (!fs.existsSync(dir)) { barridas.push(`  ✗ ${etiqueta} — no existe la ruta`); continue; }
  const archivos = listar(dir, rec, (n) => exts.includes(path.extname(n).toLowerCase()))
    .filter((f) => !vistos.has(f));
  archivos.forEach((f) => vistos.add(f));
  let hits = 0;
  for (const f of archivos) {
    let texto;
    try { texto = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
    const lineas = texto.split(/\r?\n/);
    const enArchivo = [];
    lineas.forEach((l, i) => { if (coincide(l)) enArchivo.push(`    ${i + 1}: ${l.trim().slice(0, 180)}`); });
    // Sin el término pero con 2+ palabras distintas de la pregunta: entra con esas líneas.
    if (!enArchivo.length && secundarios.length >= 2) {
      const pl = plano(texto);
      if (secundarios.filter((r) => r.test(pl)).length >= 2) {
        lineas.forEach((l, i) => { if (secundarios.some((r) => r.test(plano(l)))) enArchivo.push(`    ${i + 1}: ${l.trim().slice(0, 180)}`); });
      }
    }
    if (enArchivo.length) {
      hits += enArchivo.length;
      const ruta = f.replace(/\\/g, '/');
      let mtime = 0; try { mtime = fs.statSync(f).mtimeMs; } catch (_) { /* sin fecha */ }
      const marcas = C.marcasNota(texto);
      encontrados.push({ ruta, n: enArchivo.length, lineas: enArchivo, etiqueta, marcas,
        puntaje: puntaje(ruta, texto, lineas.length, mtime, marcas) });
    }
  }
  total += hits;
  if (grupo === 'memoria' && !hits) { memVacia.carpetas++; memVacia.archivos += archivos.length; }
  else barridas.push(`  ✓ ${etiqueta} — ${archivos.length} archivos, ${hits} coincidencias`);
}

// Búsqueda por significado (4.15.0, plan «Cerebro real» fase 2): si config.json → cerebro.embeddings tiene el
// Python de su venv, se embebe la pregunta (--significado "<pregunta>", o los términos) y se fusiona con la
// búsqueda exacta por posiciones (RRF: cada lista suma 1/(60 + posición)). Lo que solo encuentra el significado
// entra con su fragmento y la marca «≈». Sin configuración o si falla, la búsqueda exacta sigue igual.
const emb = ((C.config().cerebro || {}).embeddings) || {};
let semanticos = [];
if (!args.includes('--sin-significado') && emb.python && fs.existsSync(emb.python)) {
  const iSig = args.indexOf('--significado');
  const pregunta = iSig >= 0 && args[iSig + 1] ? args[iSig + 1] : terminos.join(' ');
  // Motor en la nube (4.25.0): con config.json → cerebro.motor = "supabase" el significado se busca en pgvector y la
  // ruta de la nube («estado/…») se traduce a la carpeta de este equipo. Con el motor local (por defecto), lo de siempre.
  if (String((C.config().cerebro || {}).motor || 'local').toLowerCase() === 'supabase') {
    try {
      const raices = require('./cerebro-nube.js').raicesConfig();
      const S = require('./lib/cerebro-sync.js');
      semanticos = require('./lib/cerebro-motores.js').crear('supabase').buscarSignificado(pregunta, { tope: 25 }).map((x) => {
        let abs = null; try { abs = S.rutaAbs(raices, x.ruta); } catch (_) { abs = null; }
        return abs ? { ruta: abs.replace(/\\/g, '/'), similitud: x.similitud, fragmento: x.titulo || '' } : null;
      }).filter(Boolean);
      barridas.push(`  ✓ búsqueda por significado (nube) — ${semanticos.length} nota(s) cercanas a «${pregunta.slice(0, 60)}»`);
    } catch (e) { barridas.push(`  ✗ búsqueda por significado (nube) — falló (${e && e.message}); quedó solo la exacta`); }
  } else try {
    const r = require('child_process').spawnSync(emb.python, ['-I', path.join(__dirname, 'cerebro-vectores.py'), '--buscar', pregunta, '--tope', '25', '--json'],
      { encoding: 'utf8', timeout: 30000, windowsHide: true, maxBuffer: 8 << 20 });
    const j = JSON.parse((r.stdout || '').trim().split('\n').pop() || '{}');
    semanticos = (j.resultados || []).map((x) => Object.assign(x, { ruta: x.ruta.replace(/\\/g, '/') }));
    barridas.push(`  ✓ búsqueda por significado — ${semanticos.length} nota(s) cercanas a «${pregunta.slice(0, 60)}»${j.aviso ? ` (${j.aviso})` : ''}`);
  } catch (e) { barridas.push(`  ✗ búsqueda por significado — falló (${e && e.message}); quedó solo la exacta`); }
}
if (semanticos.length) {
  const rrf = new Map();
  encontrados.sort((a, b) => b.puntaje - a.puntaje).forEach((e, i) => rrf.set(e.ruta.toLowerCase(), 1 / (60 + i + 1)));
  const porRuta = new Map(encontrados.map((e) => [e.ruta.toLowerCase(), e]));
  // Con una consulta corta (menos de 4 palabras) el significado es débil y diluía el buen orden de la búsqueda
  // exacta (top 5 de 12 a 9 en la prueba); con la pregunta completa suma (de 12 a 18). Por eso pesa según el largo.
  const iSig2 = args.indexOf('--significado');
  const consulta = iSig2 >= 0 && args[iSig2 + 1] ? args[iSig2 + 1] : terminos.join(' ');
  const pesoSig = consulta.trim().split(/\s+/).length >= 4 ? 1 : 0.35;
  semanticos.forEach((s, i) => {
    const k = s.ruta.toLowerCase();
    const marcas = porRuta.has(k) ? porRuta.get(k).marcas : C.marcasArchivo(s.ruta);
    rrf.set(k, (rrf.get(k) || 0) + pesoSig * (marcas && marcas.importado ? PESO_IMPORTADAS : 1) / (60 + i + 1));
    if (!porRuta.has(k)) {
      const e = { ruta: s.ruta, n: 0, lineas: [`    ≈ ${s.fragmento}`], etiqueta: 'significado', puntaje: 0, soloSignificado: true, marcas };
      encontrados.push(e); porRuta.set(k, e);
    }
  });
  for (const e of encontrados) e.puntaje = rrf.get(e.ruta.toLowerCase()) || 0;
}

// Resultados en UNA lista ordenada por relevancia (4.14.0). Antes salían por carpeta, en el orden en que se
// recorrían (el estado primero, con la bitácora entera): la nota correcta salía en la posición 30 de mediana y
// solo 1 de 30 preguntas de la prueba de recuperación la tenía entre las 5 primeras.
encontrados.sort((a, b) => b.puntaje - a.puntaje);
// Una nota que declara `duplica: "[[ID]]"` se omite si su original también salió (4.26.0).
{
  const ids = new Set(encontrados.map((e) => e.marcas && e.marcas.id).filter(Boolean));
  for (let i = encontrados.length - 1; i >= 0; i--) {
    const d = encontrados[i].marcas && encontrados[i].marcas.duplica;
    if (d && ids.has(d)) encontrados.splice(i, 1);
  }
}
const TOPE_LISTA = todo ? Infinity : 25;
if (encontrados.length) {
  console.log('\n## Resultados por relevancia');
  for (const e of encontrados.slice(0, TOPE_LISTA)) {
    console.log(`  ${e.ruta}  (${e.soloSignificado ? '≈' : e.n})`);
    console.log(e.lineas.slice(0, MAX_POR_ARCHIVO).join('\n'));
    if (e.n > MAX_POR_ARCHIVO) console.log(`    … ${e.n - MAX_POR_ARCHIVO} más (usa --todo)`);
  }
  if (encontrados.length > TOPE_LISTA) {
    const resto = encontrados.slice(TOPE_LISTA);
    const bit = resto.filter((e) => /\/bitacora\//i.test(e.ruta)).length;
    console.log(`  … y ${resto.length} archivo(s) más con coincidencias${bit ? ` (${bit} de la bitácora)` : ''}: usa --todo para verlos.`);
  }
}
if (memVacia.carpetas) {
  barridas.push(`  ✓ memoria persistente de otros ${memVacia.carpetas} proyecto(s) — ${memVacia.archivos} archivos, 0 coincidencias`);
}

for (const [etiqueta, dir] of BINARIOS) {
  if (!fs.existsSync(dir)) { barridas.push(`  ✗ ${etiqueta} — no existe la ruta`); continue; }
  const archivos = listar(dir, true, (n) => EXT_BIN.includes(path.extname(n).toLowerCase()));
  const hits = archivos.filter((f) => coincide(path.basename(f)));
  total += hits.length;
  barridas.push(`  ✓ ${etiqueta} — ${archivos.length} archivos (solo nombre), ${hits.length} coincidencias`);
  if (hits.length) {
    console.log(`\n## ${etiqueta} (coincide el nombre; el contenido NO se leyó)`);
    hits.slice(0, todo ? hits.length : 15).forEach((f) => console.log(`  ${f.replace(/\\/g, '/')}`));
  }
}

// Vecinos en el grafo del cerebro (4.13.0, plan 5.0 fase 1): las notas enlazadas a un salto de las que más
// coinciden (sin la bitácora). Encuentra lo que está conectado aunque no tenga la palabra buscada.
if (!args.includes('--sin-vecinos') && encontrados.length) {
  try {
    const G = require('./cerebro-grafo.js');
    const yaVistos = new Set(encontrados.map((e) => e.ruta.toLowerCase()));
    // Semillas: las 5 más relevantes fuera de la bitácora (encontrados ya va ordenado por puntaje).
    const semillas = encontrados.filter((e) => !/\/bitacora\//i.test(e.ruta)).slice(0, 5);
    const lineas = [];
    for (const s of semillas) {
      const r = G.vecinos(s.ruta, { tope: 6 });
      if (!r.nota) continue;
      for (const v of r.vecinos) {
        // Los nodos de código (obj:, repo:) no son archivos: aquí solo se listan notas que se pueden abrir.
        if (yaVistos.has(v.ruta.toLowerCase()) || lineas.length >= 12 || /^(?:obj|repo):/.test(v.ruta)) continue;
        yaVistos.add(v.ruta.toLowerCase());
        lineas.push(`  ${v.ruta}  (vecino de ${r.nota.id || path.basename(r.nota.ruta, '.md')} · ${v.relacion})`);
      }
    }
    if (lineas.length) {
      console.log('\n## vecinos en el grafo (a un salto de lo que más coincide; no tienen la palabra)');
      console.log(lineas.join('\n'));
      barridas.push(`  ✓ grafo del cerebro — ${lineas.length} vecino(s) de ${semillas.length} nota(s)`);
    }
    const t = G.testigo(); if (t) barridas.push(`  ${t}`);
  } catch (e) { barridas.push(`  ✗ grafo del cerebro — no se pudo consultar (${e && e.message})`); }
}

console.log(`\n---\nFuentes barridas para: ${terminos.join(' | ')}`);
console.log(barridas.join('\n'));
console.log('  ✗ NO barrido: contenido de PDF/Word/PowerPoint, correos, chats y Jira.');
if (!busq.fuentes || !busq.fuentes.length) {
  console.log('  (Puedes sumar carpetas de documentos en config.json → busqueda.fuentes / busqueda.binarios.)');
}
if (total === 0) {
  console.log('\n0 coincidencias. Se dice "no lo encontré en <fuentes barridas>", NUNCA "no existe" ni');
  console.log('"no está escrito". Antes de afirmarlo: probar sinónimos, y si el tema puede vivir en un');
  console.log(`PDF, un correo o Jira, buscar ahí o preguntarle a ${C.nombreCorto()}.`);
}
process.exit(0);
