'use strict';
/*
 * Personal OS — SINCRONIZACIÓN DEL CEREBRO ENTRE EQUIPOS (plan 5.0, fase 2).
 *
 * Los .md mandan; el motor (supabase, o el falso en memoria de las pruebas) guarda una copia por nota con el
 * contenido cifrado. Una pasada:
 *   0. Conflictos resueltos: si el usuario ya borró el archivo «.conflicto-…», se da por resuelto.
 *   1. BAJA lo que otro equipo cambió desde la marca de este equipo:
 *        · aquí no cambió desde la última base común → se escribe el .md (atómico);
 *        · aquí también cambió → la versión remota queda en «<nota>.conflicto-<equipo>-<fecha>.md» junto a la
 *          original, se lista y NO se pisa nada;
 *        · la borraron en otro equipo → se lista como borrado pendiente; el archivo local solo se mueve a la
 *          papelera con confirmación explícita (confirmarBorrados).
 *   2. SUBE lo cambiado aquí (por huella) con concurrencia optimista: cada nota lleva la huella que este equipo vio
 *      por última vez; si en el motor hay otra cosa, vuelve como conflicto y no se pisa. Lo borrado aquí sube como
 *      marca de borrado (no se borra nada en otros equipos sin su confirmación).
 * Reanudable (CO-092): se valida todo antes de empezar; se trabaja lote por lote y el estado se guarda después de
 * cada lote; un lote que falla se anota y la pasada sigue con el resto; la marca no avanza más allá del primer
 * cambio que no se pudo aplicar, así la próxima pasada lo vuelve a intentar.
 * Sin `aplicar` es una simulación: lee el motor, no escribe archivos, ni el motor, ni el estado.
 *
 * Estado por equipo (lo guarda quien llama, p. ej. <os-home>/cerebro-sync-<esquema>.json):
 *   { dispositivo: {id, nombre}, marca, base: {ruta: huella}, conflictos: {ruta: {...}}, borrados_pendientes: {...} }
 * Rutas: «<raíz>/<ruta relativa con />», p. ej. «estado/decisiones/D-001 — X.md»; cada equipo tiene sus raíces en
 * config.json → cerebro.nube.raices (por defecto estado y conocimiento).
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const Cf = require('./cerebro-cifrado.js');

const RE_CONFLICTO = /\.conflicto-[^/\\]+\.md$/i;

/*
 * Carpetas que la SINCRONIZACIÓN deja fuera (5.3.0). Hasta la 5.2 se usaba la lista del grafo (cerebro-grafo.js →
 * SALTAR), que también excluye `bitacora` e `historial`; así el otro equipo y el celular no sabían en qué se quedó.
 * Ahora son dos listas: el grafo sigue sin indexar la bitácora (es ruido para buscar), y la sync sí la lleva (la
 * bitácora vieja vive en bitacora/_archivo y sigue fuera por `_archivo`).
 * `historial` sigue fuera de la sync: guarda copias de versiones anteriores de notas que ya viajan, no es fuente de
 * nada, y llevarlo multiplica conflictos sin dar contexto nuevo (la nota vigente es la que manda).
 */
const SALTAR_SYNC = /^(\.obsidian|\.git|node_modules|_vendor|_runtime|_archivo|whatsapp|correo|_datos|_propuestas|historial|_entrada)$/i;

/*
 * Filtros por raíz (5.3.0). `memoria` = ~/.claude/projects: de ahí SOLO viajan los .md de <proyecto>/memory/
 * (la memoria persistente de Claude por proyecto). Las transcripciones (.jsonl), los resultados de herramientas y
 * cualquier otra cosa de projects NUNCA se suben ni se bajan.
 *   dir(relDir)   ¿se entra a esta carpeta?   ·   archivo(rel) ¿esta ruta (relativa a la raíz, con /) es una nota?
 */
const FILTROS = {
  memoria: {
    dir: (rel) => { const p = rel.split('/'); return p.length === 1 || p[1].toLowerCase() === 'memory'; },
    archivo: (rel) => /^[^/]+\/memory\/(?:[^/]+\/)*[^/]+\.md$/i.test(rel),
  },
};
/** ¿La ruta del motor («<raíz>/<rel>») pasa el filtro de su raíz? Las raíces sin filtro aceptan todo. */
function pasaFiltro(ruta, filtros = FILTROS) {
  const s = String(ruta || '');
  const i = s.indexOf('/');
  const f = filtros[s.slice(0, i)];
  return !f || f.archivo(s.slice(i + 1));
}
const RE_RAIZ = /^[a-z0-9_-]{1,40}$/i;
const PROHIBIDO = /[\\:*?"<>|\x00-\x1f]/;

const huella = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
/** Los bytes sin los \r de los finales \r\n, para comparar dos versiones que solo difieren en eso. */
const sinCR = (bytes) => Buffer.from(Buffer.from(bytes).toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
const ahoraSello = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};

function nuevoEstado(nombre = os.hostname()) {
  const slug = String(nombre).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'equipo';
  return { version: 1, dispositivo: { id: `${slug}-${crypto.randomBytes(3).toString('hex')}`, nombre: String(nombre).slice(0, 80) },
    marca: 0, base: {}, conflictos: {}, borrados_pendientes: {} };
}

/** Ruta del motor → ruta absoluta en este equipo. Lanza si la ruta no es una nota válida dentro de una raíz. */
function rutaAbs(raices, ruta) {
  const s = String(ruta || '');
  const partes = s.split('/');
  if (partes.length < 2 || !RE_RAIZ.test(partes[0])) throw new Error(`ruta inválida: ${s}`);
  if (!raices[partes[0]]) throw new Error(`la raíz «${partes[0]}» no está configurada en este equipo (cerebro.nube.raices)`);
  for (const p of partes.slice(1)) if (!p || p === '.' || p === '..' || PROHIBIDO.test(p)) throw new Error(`ruta inválida: ${s}`);
  if (!/\.md$/i.test(s)) throw new Error(`no es una nota .md: ${s}`);
  const base = path.resolve(raices[partes[0]]);
  const abs = path.resolve(base, ...partes.slice(1));
  if (!(abs + path.sep).toLowerCase().startsWith(base.toLowerCase() + path.sep) || abs.toLowerCase() === base.toLowerCase()) throw new Error(`ruta fuera de su raíz: ${s}`);
  return abs;
}

function rutaRel(raices, abs) {
  const a = path.resolve(abs);
  for (const [n, r] of Object.entries(raices)) {
    const rel = path.relative(path.resolve(r), a);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return `${n}/${rel.split(path.sep).join('/')}`;
  }
  return null;
}

function leerBytes(abs) { try { return fs.readFileSync(abs); } catch (_) { return null; } }

/** Escritura atómica: archivo temporal en la misma carpeta y renombrado. */
function escribirAtomico(abs, datos) {
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const tmp = path.join(path.dirname(abs), `.${path.basename(abs)}.${process.pid}.tmp-cerebro`);
  fs.writeFileSync(tmp, datos);
  fs.renameSync(tmp, abs);
}

function nombreConflicto(abs, equipo, cuando) {
  const eq = String(equipo || 'otro').replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 40);
  const raiz = abs.replace(/\.md$/i, '');
  let n = `${raiz}.conflicto-${eq}-${ahoraSello(cuando)}.md`;
  for (let i = 2; fs.existsSync(n); i++) n = `${raiz}.conflicto-${eq}-${ahoraSello(cuando)}-${i}.md`;
  return n;
}

/** Todas las notas .md de las raíces (sin las carpetas de `saltar`, lo que el filtro de su raíz no admite ni los conflictos). */
function notasLocales(raices, saltar = SALTAR_SYNC, filtros = FILTROS) {
  const out = [];
  const recorrer = (dir, rel, f) => {
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!saltar.test(e.name) && (!f || f.dir(r))) recorrer(p, r, f); }
      else if (/\.md$/i.test(e.name) && !RE_CONFLICTO.test(e.name) && (!f || f.archivo(r))) out.push(p);
    }
  };
  for (const [n, r] of Object.entries(raices)) recorrer(path.resolve(r), '', filtros[n]);
  return out;
}

const msg = (e) => String((e && e.message) || e).slice(0, 300);

/*
 * Une dos versiones de una bitácora del día que crecieron por separado en dos equipos (5.3.1).
 * Formato: un preámbulo (título, notas) y bloques que empiezan por una línea «## …», casi siempre «## HH:MM».
 *   · El orden base es el de la remota; los bloques que solo tiene la local se insertan por su hora.
 *   · Un bloque con el mismo encabezado en los dos lados une sus líneas: las de la remota y, al final, las que solo
 *     tiene la local, en su orden. Lo mismo con el preámbulo.
 *   · Un bloque sin hora en el encabezado (p. ej. «## Notas») toma la hora del bloque anterior para ordenarse.
 * Devuelve el texto unido (con \n) o null si la comprobación final encuentra una línea de cualquiera de los dos
 * lados que no quedó en la unión (entonces el llamador deja el conflicto de siempre).
 */
function unirBitacora(local, remota) {
  const partir = (txt) => {
    const lin = String(txt).replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n');
    const pre = []; const bloques = []; let act = null; let hora = '';
    for (const x of lin) {
      if (/^## /.test(x)) {
        const m = x.match(/^##\s+(\d{1,2}):(\d{2})\b/);
        if (m) hora = m[1].padStart(2, '0') + ':' + m[2];
        act = { cab: x.trimEnd(), hora, cuerpo: [] }; bloques.push(act);
      } else if (act) act.cuerpo.push(x); else pre.push(x);
    }
    return { pre, bloques };
  };
  // a tal cual; de b, las líneas no vacías que a no tiene, en su orden, antes de las líneas en blanco del final de a
  // (así se respeta el formato del archivo: con o sin línea en blanco antes del siguiente «## »).
  const unirLineas = (a, b) => {
    const ya = new Set(a.map((x) => x.trimEnd()));
    const extra = b.filter((x) => x.trim() && !ya.has(x.trimEnd()));
    if (!extra.length) return a.slice();
    let fin = a.length; while (fin > 0 && !a[fin - 1].trim()) fin--;
    return a.slice(0, fin).concat(extra, a.slice(fin));
  };
  // Los encabezados se emparejan por texto y por orden de aparición (el 2.º «## 10:00» de aquí con el 2.º de allá).
  const clave = (lista) => { const n = new Map(); return lista.map((b) => { const k = n.get(b.cab) || 0; n.set(b.cab, k + 1); return `${b.cab}\u0000${k}`; }); };
  const L = partir(local); const D = partir(remota);
  const pre = unirLineas(D.pre, L.pre);
  const bloques = D.bloques.map((b) => ({ cab: b.cab, hora: b.hora, cuerpo: b.cuerpo.slice() }));
  const porClave = new Map(); clave(bloques).forEach((k, i) => porClave.set(k, bloques[i]));
  const clavesL = clave(L.bloques);
  L.bloques.forEach((b, j) => {
    const igual = porClave.get(clavesL[j]);
    if (igual) { igual.cuerpo = unirLineas(igual.cuerpo, b.cuerpo); return; }
    // Bloque nuevo: va después del último bloque con hora menor o igual (estable: los de la remota primero).
    let i = bloques.length;
    if (b.hora) { i = 0; for (let k = 0; k < bloques.length; k++) if (!bloques[k].hora || bloques[k].hora <= b.hora) i = k + 1; }
    const nuevo = { cab: b.cab, hora: b.hora, cuerpo: b.cuerpo.slice() };
    // Si el bloque anterior no termina en blanco pero el archivo sí los usa, no se fuerza nada: se pega tal cual.
    bloques.splice(i, 0, nuevo); porClave.set(clavesL[j], nuevo);
  });
  const salida = [...pre];
  for (const b of bloques) salida.push(b.cab, ...b.cuerpo);
  const texto = salida.join('\n').replace(/\n+$/, '') + '\n';
  // Comprobación: ninguna línea no vacía de ninguno de los dos lados se pierde.
  const quedan = new Set(texto.split('\n').map((x) => x.trimEnd()));
  for (const t of [local, remota]) {
    for (const x of String(t).replace(/\r\n/g, '\n').split('\n')) if (x.trim() && !quedan.has(x.trimEnd())) return null;
  }
  return texto;
}

/**
 * Una pasada de sincronización. Devuelve el resumen; no imprime.
 *   motor, raices {nombre: carpeta}, estado (de nuevoEstado / el archivo), llave (Buffer 32),
 *   embeber(items) → { vectores: {ruta: [[...]]} }, leerNota(abs) → { titulo, tipo, refs } (opcional),
 *   aplicar, lote, confirmarBorrados, guardarEstado(estado), papelera (carpeta), ahora (Date), saltar (RegExp)
 */
function sincronizar(o) {
  const { motor, raices, llave, embeber, aplicar = false, confirmarBorrados = false, guardarEstado = () => {}, ahora = new Date() } = o;
  const lote = Math.max(1, Math.min(Number(o.lote) || 25, 200));
  const saltar = o.saltar || SALTAR_SYNC;
  const filtros = o.filtros || FILTROS;
  const leerNota = o.leerNota || (() => ({ titulo: '', tipo: '', refs: [] }));
  const papelera = o.papelera || path.join(os.tmpdir(), 'cerebro-papelera');

  // ---- validación antes de tocar nada
  if (!motor || !motor.sincroniza) throw new Error('este motor no sincroniza (elige cerebro.motor = "supabase")');
  if (!raices || !Object.keys(raices).length) throw new Error('no hay raíces que sincronizar (cerebro.nube.raices)');
  for (const [n, r] of Object.entries(raices)) {
    if (!RE_RAIZ.test(n)) throw new Error(`nombre de raíz inválido: ${n}`);
    if (!r || !fs.existsSync(r) || !fs.statSync(r).isDirectory()) throw new Error(`la raíz «${n}» no existe: ${r}`);
  }
  if (!Buffer.isBuffer(llave) || llave.length !== 32) throw new Error('falta la llave de cifrado (node cerebro-nube.js --llave-nueva o --llave-importar)');
  if (typeof embeber !== 'function') throw new Error('falta la función de embeddings');
  const est = motor.estado();
  if (!est.existe) throw new Error('el motor no está inicializado (node cerebro-nube.js --inicializar)');
  const hLlave = Cf.huellaLlave(llave);
  const remota = motor.meta('llave_huella');
  if (remota && remota !== hLlave) throw new Error(`la llave de este equipo (huella ${hLlave}) no es la que se usó para subir (huella ${remota}): importa la correcta con --llave-importar`);

  const E = aplicar ? o.estado : JSON.parse(JSON.stringify(o.estado));
  for (const k of ['base', 'conflictos', 'borrados_pendientes']) E[k] = E[k] || {};
  E.marca = Number(E.marca) || 0;
  if (!E.dispositivo || !E.dispositivo.id) throw new Error('el estado no trae el id de este equipo');
  if (!remota && aplicar) motor.meta('llave_huella', hLlave);

  const R = { simulacion: !aplicar, dispositivo: E.dispositivo.id, bajadas: [], subidas: [], conflictos: [], borrados_remotos: [],
    borrados_subidos: [], resueltos: [], conservadas: [], fallos: [], sin_cambio: 0, marca_inicial: E.marca };
  const tocadas = new Set();
  const persistir = () => { if (aplicar) guardarEstado(E); };

  // ---- 0. conflictos que el usuario ya resolvió (borró el archivo de conflicto)
  for (const [ruta, c] of Object.entries(E.conflictos)) {
    let abs = null;
    try { abs = c.archivo ? rutaAbs(raices, c.archivo) : null; } catch (_) { abs = null; }
    if (abs && fs.existsSync(abs)) continue;
    if (c.huella_remota) E.base[ruta] = c.huella_remota; else delete E.base[ruta];
    delete E.conflictos[ruta];
    R.resueltos.push(ruta);
  }

  // ---- 0-bis. borrados de otros equipos que quedaron pendientes en pasadas anteriores
  const aPapelera = (ruta, abs, equipo) => {
    const dest = path.join(papelera, ahoraSello(ahora), ...ruta.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(abs, dest);
    fs.unlinkSync(abs);
    delete E.base[ruta]; delete E.borrados_pendientes[ruta];
    R.borrados_remotos.push({ ruta, equipo, accion: 'movida a la papelera', papelera: dest });
  };
  if (confirmarBorrados && aplicar) {
    for (const [ruta, b] of Object.entries(E.borrados_pendientes)) {
      try {
        const abs = rutaAbs(raices, ruta);
        const local = leerBytes(abs);
        if (!local) { delete E.base[ruta]; delete E.borrados_pendientes[ruta]; continue; }
        if (huella(local) === E.base[ruta]) aPapelera(ruta, abs, b.equipo);
        else {   // cambió aquí después del borrado remoto: se conserva y vuelve a subir
          delete E.base[ruta]; delete E.borrados_pendientes[ruta];
          R.conservadas.push({ ruta, equipo: b.equipo, motivo: 'la borraron en otro equipo pero aquí cambió: se conserva y se vuelve a subir' });
        }
      } catch (e) { R.fallos.push({ fase: 'borrados', ruta, error: msg(e) }); }
    }
  }

  // ---- 1. bajar
  const procesarRemoto = (r) => {
    const hb = E.base[r.ruta];
    if (!r.borrada && hb === r.huella) { R.sin_cambio++; return; }   // ya está (incluye lo que subió este equipo)
    // Lo que el filtro de su raíz no admite (p. ej. algo de projects fuera de */memory/) nunca se escribe aquí.
    if (!pasaFiltro(r.ruta, filtros)) { R.fuera_de_filtro = (R.fuera_de_filtro || 0) + 1; return; }
    const abs = rutaAbs(raices, r.ruta);
    const local = leerBytes(abs);
    const hl = local ? huella(local) : null;
    if (r.borrada) {
      if (!local) { delete E.base[r.ruta]; delete E.borrados_pendientes[r.ruta]; R.sin_cambio++; return; }
      tocadas.add(r.ruta);
      if (hl === hb) {
        if (confirmarBorrados && aplicar) aPapelera(r.ruta, abs, r.dispositivo);
        else {
          E.borrados_pendientes[r.ruta] = { equipo: r.dispositivo, version: r.version };
          R.borrados_remotos.push({ ruta: r.ruta, equipo: r.dispositivo, accion: 'pendiente de confirmar (--confirmar-borrados)' });
        }
        return;
      }
      // La borraron allá y aquí cambió: no se pierde nada; la de aquí se conserva y vuelve a subir.
      delete E.base[r.ruta];
      tocadas.delete(r.ruta);
      R.conservadas.push({ ruta: r.ruta, equipo: r.dispositivo, motivo: 'la borraron en otro equipo pero aquí cambió: se conserva y se vuelve a subir' });
      return;
    }
    if (local && hl === r.huella) { E.base[r.ruta] = r.huella; R.sin_cambio++; return; }
    const datos = Cf.descifrar(llave, r.contenido, r.ruta);
    if (huella(datos) !== r.huella) throw new Error('el contenido descifrado no coincide con su huella');
    tocadas.add(r.ruta);
    // Mismo texto salvo los finales de línea (p. ej. un clon de git con core.autocrlf=true en el equipo nuevo):
    // no es un cambio de nadie; se toma la versión remota tal cual y no se arma un conflicto falso (5.2.1).
    const soloFinDeLinea = !!local && sinCR(local).equals(sinCR(datos));
    if ((!local && hb === undefined) || (local && hl === hb) || soloFinDeLinea) {
      if (aplicar) {
        // Justo antes de escribir se vuelve a leer: si el archivo cambió en este instante, no se pisa.
        const ya = leerBytes(abs);
        if ((ya ? huella(ya) : null) !== hl) throw new Error('el archivo cambió mientras se sincronizaba; se reintenta en la próxima pasada');
        escribirAtomico(abs, datos);
        E.base[r.ruta] = r.huella;
        delete E.borrados_pendientes[r.ruta];
      }
      R.bajadas.push({ ruta: r.ruta, equipo: r.dispositivo, nueva: !local });
      return;
    }
    // Bitácora (5.3.0): es de solo anexar. Si una versión es la otra más líneas al final, no hay conflicto real:
    // la remota más larga se baja; si la de aquí es la más larga, se toma la remota como base y la de aquí sube.
    if (local && /^[^/]+\/bitacora\//i.test(r.ruta)) {
      const l = sinCR(local), d = sinCR(datos);
      if (d.length > l.length && d.subarray(0, l.length).equals(l)) {
        if (aplicar) {
          const ya = leerBytes(abs);
          if ((ya ? huella(ya) : null) !== hl) throw new Error('el archivo cambió mientras se sincronizaba; se reintenta en la próxima pasada');
          escribirAtomico(abs, datos);
          E.base[r.ruta] = r.huella;
        }
        R.bajadas.push({ ruta: r.ruta, equipo: r.dispositivo, nueva: false, anexo: true });
        return;
      }
      if (l.length > d.length && l.subarray(0, d.length).equals(d)) {
        if (aplicar) E.base[r.ruta] = r.huella;
        tocadas.delete(r.ruta);   // la de aquí sube en el paso 2 sobre la versión remota
        R.sin_cambio++;
        return;
      }
      // Los dos anexaron cosas distintas (5.3.1): se unen por bloques «## HH:MM» sin perder ninguna línea. La unión
      // se escribe aquí y sube en el paso 2; el otro equipo la baja como un anexo. Si no se puede probar que no se
      // perdió nada, sigue el conflicto de siempre.
      const unida = unirBitacora(l.toString('utf8'), d.toString('utf8'));
      if (unida !== null) {
        if (aplicar) {
          const ya = leerBytes(abs);
          if ((ya ? huella(ya) : null) !== hl) throw new Error('el archivo cambió mientras se sincronizaba; se reintenta en la próxima pasada');
          escribirAtomico(abs, Buffer.from(unida, 'utf8'));
          E.base[r.ruta] = r.huella;
        }
        tocadas.delete(r.ruta);   // la unión sube en el paso 2
        R.bajadas.push({ ruta: r.ruta, equipo: r.dispositivo, nueva: false, anexo: true, unida: true });
        return;
      }
    }
    // Cambió aquí y allá (o se borró aquí y cambió allá): la remota queda al lado, nada se pisa.
    const conf = nombreConflicto(abs, r.dispositivo, ahora);
    const rel = rutaRel(raices, conf);
    if (aplicar) {
      fs.mkdirSync(path.dirname(conf), { recursive: true });
      fs.writeFileSync(conf, datos, { flag: 'wx' });
      E.conflictos[r.ruta] = { archivo: rel, huella_remota: r.huella, equipo: r.dispositivo, version: r.version, fecha: ahora.toISOString() };
    }
    R.conflictos.push({ ruta: r.ruta, archivo: rel, equipo: r.dispositivo,
      motivo: local ? 'cambió aquí y en otro equipo' : 'se borró aquí y cambió en otro equipo' });
  };

  let cursor = E.marca; let primerFallo = null;
  const pagina = Math.max(lote * 4, 100);
  for (;;) {
    let cambios;
    try { cambios = motor.cambios(cursor, pagina); } catch (e) { R.fallos.push({ fase: 'bajar', error: msg(e) }); primerFallo = primerFallo || cursor + 1; break; }
    if (!cambios.length) break;
    for (let i = 0; i < cambios.length; i += lote) {
      for (const r of cambios.slice(i, i + lote)) {
        cursor = Math.max(cursor, Number(r.version));
        try { procesarRemoto(r); } catch (e) {
          R.fallos.push({ fase: 'bajar', ruta: r.ruta, error: msg(e) });
          if (primerFallo === null) primerFallo = Number(r.version);
        }
      }
      if (primerFallo === null) E.marca = cursor;
      persistir();
    }
    if (cambios.length < pagina) break;
  }

  // ---- 2. subir
  const vivos = new Set();
  const candidatos = [];
  for (const abs of notasLocales(raices, saltar, filtros)) {
    const ruta = rutaRel(raices, abs);
    if (!ruta) continue;
    vivos.add(ruta);
    if (E.conflictos[ruta] || tocadas.has(ruta)) continue;
    const b = leerBytes(abs);
    if (!b) continue;
    const h = huella(b);
    if (h === E.base[ruta]) continue;
    candidatos.push({ ruta, abs, h });
  }
  // Borrado aquí: un borrado remoto pendiente que el usuario ya borró a mano queda confirmado; el resto sube como marca.
  const borrados = [];
  for (const ruta of Object.keys(E.base)) {
    if (vivos.has(ruta) || E.conflictos[ruta] || tocadas.has(ruta)) continue;
    if (E.borrados_pendientes[ruta]) { delete E.base[ruta]; delete E.borrados_pendientes[ruta]; continue; }
    borrados.push(ruta);
  }

  for (let i = 0; i < candidatos.length; i += lote) {
    const grupo = candidatos.slice(i, i + lote);
    if (!aplicar) { for (const c of grupo) R.subidas.push({ ruta: c.ruta, nueva: E.base[c.ruta] === undefined }); continue; }
    try {
      const items = []; const textos = [];
      for (const c of grupo) {
        const b = leerBytes(c.abs);
        if (!b) continue;
        let n = { titulo: '', tipo: '', refs: [] };
        try { n = leerNota(c.abs) || n; } catch (_) { /* nota ilegible para el grafo: sube sin metadatos */ }
        items.push({ ruta: c.ruta, huella: huella(b), huella_previa: E.base[c.ruta] === undefined ? null : E.base[c.ruta],
          contenido: Cf.cifrar(llave, b, c.ruta), titulo: String(n.titulo || path.basename(c.abs, '.md')).slice(0, 300),
          tipo: String(n.tipo || '').slice(0, 60), borrada: false,
          enlaces: (n.refs || []).map((x) => ({ destino: x.ref, tipo: x.tipo })) });
        textos.push({ ruta: c.ruta, texto: b.toString('utf8').replace(/^\uFEFF/, ''), trocear: true });
      }
      const emb = embeber(textos);
      for (const it of items) it.trozos = (emb.vectores || {})[it.ruta] || [];
      const res = motor.guardar(items, E.dispositivo.id);
      for (const x of res) {
        const it = items.find((y) => y.ruta === x.ruta);
        if (x.ok) { E.base[x.ruta] = it.huella; R.subidas.push({ ruta: x.ruta, nueva: it.huella_previa === null, version: x.version }); } else {
          R.conflictos.push({ ruta: x.ruta, archivo: null, equipo: null,
            motivo: 'cambió en otro equipo después de la última bajada: no se subió; la próxima pasada la trae como conflicto' });
        }
      }
      persistir();
    } catch (e) {
      R.fallos.push({ fase: 'subir', lote: Math.floor(i / lote) + 1, rutas: grupo.map((c) => c.ruta), error: msg(e) });
    }
  }

  for (let i = 0; i < borrados.length; i += lote) {
    const grupo = borrados.slice(i, i + lote);
    if (!aplicar) { for (const ruta of grupo) R.borrados_subidos.push({ ruta }); continue; }
    try {
      const res = motor.guardar(grupo.map((ruta) => ({ ruta, huella: '', huella_previa: E.base[ruta], borrada: true })), E.dispositivo.id);
      for (const x of res) {
        if (x.ok) { delete E.base[x.ruta]; R.borrados_subidos.push({ ruta: x.ruta }); } else {
          R.conflictos.push({ ruta: x.ruta, archivo: null, equipo: null, motivo: 'se borró aquí pero cambió en otro equipo: la próxima pasada la trae como conflicto' });
        }
      }
      persistir();
    } catch (e) {
      R.fallos.push({ fase: 'borrar', lote: Math.floor(i / lote) + 1, rutas: grupo, error: msg(e) });
    }
  }

  // ---- cierre
  R.marca_final = E.marca;
  R.conflictos_abiertos = Object.entries(E.conflictos).map(([ruta, c]) => ({ ruta, archivo: c.archivo, equipo: c.equipo }));
  R.borrados_pendientes = Object.keys(E.borrados_pendientes);
  if (aplicar) {
    E.ultima = { cuando: ahora.toISOString(), subidas: R.subidas.length, bajadas: R.bajadas.length, conflictos: R.conflictos.length, fallos: R.fallos.length };
    try { motor.dispositivo({ id: E.dispositivo.id, nombre: E.dispositivo.nombre, marca: E.marca }); } catch (e) { R.fallos.push({ fase: 'dispositivo', error: msg(e) }); }
    persistir();
  }
  return R;
}

module.exports = { sincronizar, nuevoEstado, rutaAbs, rutaRel, huella, notasLocales, pasaFiltro, unirBitacora, RE_CONFLICTO, SALTAR_SYNC, FILTROS };
