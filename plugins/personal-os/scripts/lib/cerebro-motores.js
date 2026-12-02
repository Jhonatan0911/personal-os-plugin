'use strict';
/*
 * Personal OS — INTERFAZ DEL CEREBRO Y SUS MOTORES (plan 5.0, fase 2).
 *
 * Los .md mandan. Un motor es dónde vive el índice del cerebro:
 *   · local    — lo de siempre: cerebro.db (SQLite) + vectores, que arman cerebro-grafo.js y cerebro-vectores.py.
 *                No sincroniza: no hay otra copia que traer.
 *   · supabase — Postgres + pgvector, por el puente cerebro-nube-pg.py (psycopg en su propio venv). Guarda una fila
 *                por nota con el contenido CIFRADO en el equipo, los embeddings de sus trozos y sus enlaces.
 *   · memoria  — motor falso en memoria para las pruebas sin red (con fallos provocados a voluntad).
 * El motor se elige en config.json → cerebro.motor = "local" | "supabase" (por defecto local). El plugin no queda
 * amarrado a Supabase: el motor «supabase» habla Postgres normal y cualquier otro motor implementa lo mismo.
 *
 * Interfaz (síncrona, igual en los tres; lo que no aplica lanza un error claro):
 *   nombre                                   'local' | 'supabase' | 'memoria'
 *   sincroniza                               true si guarda copias que se traen desde otro equipo
 *   inicializar({ dim })                     crea el esquema (idempotente)
 *   estado()                                 { existe, notas, borradas, version, trozos, meta, dispositivos }
 *   meta(clave[, valor])                     lee o escribe un valor del motor (p. ej. la huella de la llave)
 *   guardar(items, dispositivo)              [{ ruta, ok, version? | conflicto, huella_remota }]
 *        item = { ruta, huella, huella_previa, contenido (cifrado), titulo, tipo, borrada, trozos: [[...]], enlaces }
 *   cambios(desde, limite)                   [{ ruta, huella, contenido, titulo, tipo, borrada, version, dispositivo }]
 *   huellas(rutas)                           { ruta: { huella, borrada, version } }
 *   dispositivo({ id, nombre, marca })       registra al equipo y su marca
 *   buscarSignificado(pregunta, { tope })    [{ ruta, titulo, tipo, similitud }]
 *   buscarPalabra(texto, { tope })           [{ ruta, titulo, tipo }] sobre metadatos legibles (ruta, título, tipo)
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const C = require('./comun.js');

const SCRIPTS = path.resolve(__dirname, '..');

function cfgCerebro() { return (C.config() || {}).cerebro || {}; }
function cfgNube() { return cfgCerebro().nube || {}; }
function nombreMotor() { return String(cfgCerebro().motor || 'local').toLowerCase(); }

// ------------------------------------------------------------------ embeddings (cerebro-vectores.py --embeber)
/** Vectores por ruta: items = [{ ruta, texto, trocear }] → { dim, vectores: { ruta: [[...]] } }. */
function embeber(items) {
  if (!items.length) return { dim: null, vectores: {} };
  const py = (cfgCerebro().embeddings || {}).python;
  if (!py || !fs.existsSync(py)) throw new Error('sin embeddings: falta config.json → cerebro.embeddings.python (el venv de cerebro-vectores.py)');
  const r = spawnSync(py, ['-I', path.join(SCRIPTS, 'cerebro-vectores.py'), '--embeber'],
    { input: JSON.stringify({ items }), encoding: 'utf8', windowsHide: true, timeout: 600000, maxBuffer: 256 << 20,
      env: Object.assign({}, process.env, { PERSONAL_OS_HOME: C.OS_HOME }) });
  if (r.error) throw new Error(`embeddings: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`embeddings: terminó con código ${r.status}: ${String(r.stderr || '').slice(-300)}`);
  const j = JSON.parse(String(r.stdout || '').replace(/^\uFEFF/, '').trim().split('\n').pop());
  return { dim: j.dim, vectores: j.vectores || {} };
}

/** Dimensión real del modelo de embeddings (se mide embebiendo un texto corto). */
function dimensionReal() {
  const { dim } = embeber([{ ruta: 'dim', texto: 'dimensión del modelo' }]);
  if (!dim) throw new Error('no se pudo medir la dimensión de los vectores');
  return dim;
}

// ------------------------------------------------------------------ motor local
function motorLocal() {
  const no = () => { throw new Error('el motor local no sincroniza: el .md es la fuente y el índice lo arma cerebro-grafo.js'); };
  return {
    nombre: 'local', sincroniza: false,
    inicializar: no, meta: no, guardar: no, cambios: no, huellas: no, dispositivo: no,
    estado() { return { existe: fs.existsSync(path.join(C.OS_HOME, 'cerebro.db')) }; },
    buscarSignificado(pregunta, { tope = 10 } = {}) {
      const py = (cfgCerebro().embeddings || {}).python;
      if (!py || !fs.existsSync(py)) return [];
      const r = spawnSync(py, ['-I', path.join(SCRIPTS, 'cerebro-vectores.py'), '--buscar', String(pregunta), '--tope', String(tope), '--json'],
        { encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 8 << 20 });
      const j = JSON.parse(String(r.stdout || '{}').trim().split('\n').pop() || '{}');
      return (j.resultados || []).map((x) => ({ ruta: x.ruta, titulo: path.basename(x.ruta, '.md'), tipo: '', similitud: x.similitud, fragmento: x.fragmento }));
    },
    buscarPalabra(texto, { tope = 10 } = {}) {
      return require('../cerebro-grafo.js').relevantes(texto, { tope, minTerminos: 1 }).map((x) => ({ ruta: x.ruta, titulo: x.titulo, tipo: '' }));
    },
  };
}

// ------------------------------------------------------------------ motor supabase (Postgres + pgvector)
/** La conexión `cerebro` registrada en ⚙ Config · Bases de datos (o null). Su `credencial` dice la cuenta del almacén. */
function conexionRegistrada(id = cfgNube().conexion || 'cerebro') {
  const reg = C.leerJson(path.join(C.OS_HOME, 'conexiones-bd.json'), null);
  const ent = reg && Array.isArray(reg.conexiones) ? reg.conexiones.find((c) => c.id === id) : null;
  if (!ent) return null;
  return { ent, datos: C.leerJson(ent.archivo, {}) || {} };
}

function motorSupabase({ esquema, python, credencial, exigirRegistro = true } = {}) {
  const nube = cfgNube();
  esquema = esquema || nube.esquema || 'cerebro';
  python = python || nube.python;
  if (!/^cerebro(_[a-z0-9_]{1,40})?$/.test(esquema)) throw new Error(`esquema no permitido: ${esquema}`);
  if (!python || !fs.existsSync(python)) throw new Error('motor supabase: falta config.json → cerebro.nube.python (venv con psycopg; ver cerebro-nube.js --ayuda)');
  if (!credencial) {
    const reg = conexionRegistrada();
    if (!reg && exigirRegistro) throw new Error('motor supabase: la conexión «cerebro» no está registrada en ⚙ Config · Bases de datos (node cerebro-nube.js --registrar)');
    credencial = (reg && reg.datos.credencial) || 'cerebro-supabase-pg';
  }
  const llamar = (op, datos = {}) => {
    const r = spawnSync(python, ['-I', path.join(SCRIPTS, 'cerebro-nube-pg.py'), '--op', op],
      { input: JSON.stringify(Object.assign({ esquema, credencial }, datos)), encoding: 'utf8', windowsHide: true,
        timeout: 300000, maxBuffer: 256 << 20 });
    if (r.error) throw new Error(`supabase/${op}: ${r.error.message}`);
    let j;
    try { j = JSON.parse(String(r.stdout || '').trim().split('\n').pop()); } catch (_) {
      throw new Error(`supabase/${op}: respuesta ilegible (código ${r.status}) ${String(r.stderr || '').slice(-300)}`);
    }
    if (!j.ok) throw new Error(`supabase/${op}: ${j.error}`);
    return j;
  };
  return {
    nombre: 'supabase', sincroniza: true, esquema,
    ping: () => llamar('ping'),
    inicializar: ({ dim } = {}) => llamar('inicializar', { dim: dim || dimensionReal() }),
    borrarEsquema: () => llamar('borrar_esquema'),
    estado: () => llamar('estado'),
    meta: (clave, valor) => (valor === undefined ? llamar('meta', { clave }).valor : llamar('meta', { clave, valor }).valor),
    guardar: (items, dispositivo) => llamar('guardar', { items, dispositivo }).resultados,
    cambios: (desde, limite = 200) => llamar('cambios', { desde, limite }).cambios,
    huellas: (rutas) => llamar('huellas', { rutas }).huellas,
    dispositivo: (d) => llamar('dispositivo', d),
    crudo: (rutas) => llamar('crudo', { rutas }).contenido,
    permisos: () => llamar('permisos'),
    buscarSignificado(pregunta, { tope = 10 } = {}) {
      const v = embeber([{ ruta: 'q', texto: String(pregunta) }]).vectores.q;
      if (!v || !v[0]) return [];
      return llamar('buscar_vector', { vector: v[0], tope }).resultados;
    },
    buscarPalabra: (texto, { tope = 10 } = {}) => llamar('buscar_palabra', { texto: String(texto), tope }).resultados,
  };
}

// ------------------------------------------------------------------ motor en memoria (pruebas)
/**
 * Mismo contrato que el de supabase, sin red. `fallar(op, n)` hace fallar la n-ésima llamada siguiente a `op`
 * (para probar la reanudación). No calcula similitudes: buscarSignificado devuelve [] (eso se prueba contra la nube real).
 */
function motorMemoria() {
  const notas = new Map(); const trozos = new Map(); const enlaces = new Map(); const meta = new Map(); const disp = new Map();
  let version = 0; let iniciado = false;
  const fallos = {};
  const contar = (op) => {
    if (fallos[op] && fallos[op].length) {
      fallos[op] = fallos[op].map((n) => n - 1);
      if (fallos[op].includes(0)) { fallos[op] = fallos[op].filter((n) => n !== 0); throw new Error(`memoria/${op}: fallo provocado`); }
    }
  };
  const vivo = () => { if (!iniciado) throw new Error('memoria: sin inicializar'); };
  const m = {
    nombre: 'memoria', sincroniza: true,
    fallar(op, n = 1) { (fallos[op] = fallos[op] || []).push(n); },
    inicializar({ dim = 8 } = {}) { const creado = !iniciado; iniciado = true; if (!meta.has('dim')) meta.set('dim', String(dim)); return { creado, dim }; },
    estado() {
      if (!iniciado) return { existe: false };
      const xs = [...notas.values()];
      return { existe: true, notas: xs.filter((x) => !x.borrada).length, borradas: xs.filter((x) => x.borrada).length, version,
        trozos: [...trozos.values()].reduce((a, t) => a + t.length, 0), meta: Object.fromEntries(meta), dispositivos: [...disp.values()] };
    },
    meta(k, v) { vivo(); if (v === undefined) return meta.has(k) ? meta.get(k) : null; meta.set(k, String(v)); return String(v); },
    guardar(items, dispositivo) {
      vivo(); contar('guardar');
      // Transacción: se calcula todo y solo al final se aplica (un fallo a mitad no deja nada a medias).
      const res = []; const cambios = [];
      for (const it of items) {
        const f = notas.get(it.ruta);
        const previa = it.huella_previa === undefined ? null : it.huella_previa;
        if (f) {
          const igual = (f.borrada && it.borrada) || (!f.borrada && !it.borrada && f.huella === it.huella);
          if (igual) { res.push({ ruta: it.ruta, ok: true, sin_cambio: true }); continue; }
          if (!((previa !== null && f.huella === previa && !f.borrada) || (f.borrada && previa === null))) {
            res.push({ ruta: it.ruta, ok: false, conflicto: true, huella_remota: f.borrada ? null : f.huella, borrada_remota: f.borrada });
            continue;
          }
        } else if (it.borrada) { res.push({ ruta: it.ruta, ok: true, sin_cambio: true }); continue; }
        const r = { ruta: it.ruta, ok: true };
        cambios.push([it, r]);
        res.push(r);
      }
      for (const [it, r] of cambios) {
        version++;
        notas.set(it.ruta, { ruta: it.ruta, huella: it.borrada ? '' : it.huella, contenido: it.borrada ? '' : it.contenido,
          titulo: it.borrada ? '' : it.titulo || '', tipo: it.borrada ? '' : it.tipo || '', borrada: !!it.borrada, version, dispositivo });
        trozos.set(it.ruta, it.borrada ? [] : (it.trozos || []));
        enlaces.set(it.ruta, it.borrada ? [] : (it.enlaces || []));
        r.version = version;
      }
      return res;
    },
    cambios(desde, limite = 200) {
      vivo(); contar('cambios');
      return [...notas.values()].filter((x) => x.version > desde).sort((a, b) => a.version - b.version).slice(0, limite).map((x) => Object.assign({}, x));
    },
    huellas(rutas) {
      vivo();
      const o = {};
      for (const r of rutas) { const f = notas.get(r); if (f) o[r] = { huella: f.huella, borrada: f.borrada, version: f.version }; }
      return o;
    },
    dispositivo(d) { vivo(); disp.set(d.id, Object.assign({}, d)); return {}; },
    crudo(rutas) { const o = {}; for (const r of rutas) if (notas.has(r)) o[r] = notas.get(r).contenido; return o; },
    // Para las pruebas: tocar la «base» como lo haría otro equipo.
    _notas: notas,
    buscarSignificado() { return []; },
    buscarPalabra(texto, { tope = 10 } = {}) {
      const ps = String(texto).toLowerCase().split(/\s+/).filter((p) => p.length >= 2);
      return [...notas.values()].filter((x) => !x.borrada && ps.every((p) => `${x.ruta} ${x.titulo} ${x.tipo}`.toLowerCase().includes(p)))
        .slice(0, tope).map((x) => ({ ruta: x.ruta, titulo: x.titulo, tipo: x.tipo }));
    },
  };
  return m;
}

/** El motor configurado (o el pedido). */
function crear(nombre = nombreMotor(), opciones = {}) {
  if (nombre === 'local') return motorLocal();
  if (nombre === 'supabase') return motorSupabase(opciones);
  if (nombre === 'memoria') return motorMemoria();
  throw new Error(`motor del cerebro desconocido: ${nombre} (usa local o supabase)`);
}

module.exports = { crear, nombreMotor, embeber, dimensionReal, conexionRegistrada, motorLocal, motorSupabase, motorMemoria };
