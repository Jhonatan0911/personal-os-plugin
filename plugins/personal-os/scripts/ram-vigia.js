#!/usr/bin/env node
/*
 * Personal OS — vigía de RAM del equipo principal (5.1.0, plan «Dos equipos»).
 *
 * El servidor de la consola llama a ciclo() cada 60 s (mismo patrón que el barrido automático). Cada ciclo mide la
 * memoria libre y total (os.freemem / os.totalmem), elige el nivel y escribe <os-home>/_hooks/ram.json con:
 *   latido (ISO) · nivel (verde | amarillo | rojo) · libre_gb · total_gb · libre_pct · procesos (los 5 que más pesan,
 *   nombre + MB, agrupados por nombre; sin rutas ni argumentos) · umbrales · historial corto de porcentajes.
 *
 * Umbrales: config.json → ram = { activo: true, amarillo_pct: 15, rojo_pct: 8, sostenido_min: 2 }.
 * Un nivel SUBE solo si se sostiene `sostenido_min` minutos seguidos (un pico de un minuto no avisa); BAJA en cuanto
 * la muestra mejora. La notificación de Windows sale solo al SUBIR de nivel (nada de spam) y es nativa: NotifyIcon de
 * System.Windows.Forms en un PowerShell oculto, sin instalar módulos.
 *
 * Solo corre en el equipo "principal" (config.json → equipo.rol). En un "worker" no mide ni avisa.
 * El hook de cada prompt usa avisoPrompt(): en rojo con latido fresco propone derivar; sin latido lo dice (CO-070).
 *
 *   node ram-vigia.js            # una medición: escribe ram.json y dice el nivel (no notifica)
 *   node ram-vigia.js --json     # imprime el estado guardado
 *   node ram-vigia.js --probar   # autocomprobación de la elección de nivel, con controles (CO-030)
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const C = require('./lib/comun.js');

const RANGO = { verde: 0, amarillo: 1, rojo: 2 };
const POR_DEFECTO = { activo: true, amarillo_pct: 15, rojo_pct: 8, sostenido_min: 2 };
const HUECO_MS = 3 * 60000;        // un hueco mayor entre muestras (equipo suspendido, servidor caído) corta la racha
const HISTORIAL_MS = 15 * 60000;   // lo que se guarda de historial en ram.json
const HOLGURA_MS = 5000;           // el setInterval se corre unos milisegundos: no por eso se pierde un minuto
const LATIDO_FRESCO_MS = 3 * 60000;
const LATIDO_MUERTO_MS = 5 * 60000;
const GB = 1024 ** 3;

const rutaEstado = () => path.join(C.OS_HOME, '_hooks', 'ram.json');
const gb = (b) => Math.round((b / GB) * 10) / 10;
const coma = (n) => String(n).replace('.', ',');

/** Umbrales de config.json → ram. Un valor fuera de rango no se calla: queda en `aviso` (CO-076). */
function cfgRam(cfg = C.config()) {
  const r = Object.assign({}, POR_DEFECTO, (cfg && cfg.ram) || {});
  const avisos = [];
  const num = (k, min, max) => {
    const x = Number(r[k]);
    if (Number.isFinite(x) && x >= min && x <= max) return x;
    avisos.push(`ram.${k}=${JSON.stringify(r[k])} fuera de rango (${min}-${max}); se usa ${POR_DEFECTO[k]}`);
    return POR_DEFECTO[k];
  };
  const u = { activo: r.activo !== false, amarillo_pct: num('amarillo_pct', 1, 90), rojo_pct: num('rojo_pct', 0.5, 90), sostenido_min: num('sostenido_min', 0, 60) };
  if (u.rojo_pct >= u.amarillo_pct) {
    avisos.push(`ram.rojo_pct (${u.rojo_pct}) debe ser menor que ram.amarillo_pct (${u.amarillo_pct}); se usan ${POR_DEFECTO.amarillo_pct} y ${POR_DEFECTO.rojo_pct}`);
    u.amarillo_pct = POR_DEFECTO.amarillo_pct; u.rojo_pct = POR_DEFECTO.rojo_pct;
  }
  if (avisos.length) u.aviso = avisos.join(' · ');
  return u;
}

/** Nivel de UNA muestra (porcentaje libre). */
function nivelDeMuestra(pct, u) { return pct < u.rojo_pct ? 'rojo' : pct < u.amarillo_pct ? 'amarillo' : 'verde'; }

/**
 * Nivel sostenido: el más alto que cumplen TODAS las muestras de la racha final, si esa racha dura al menos
 * `sostenido_min` (de la primera muestra de la racha a la última). Muestras [{ t: ms, pct }] en orden de tiempo.
 * Un hueco de más de 3 min entre muestras corta la racha. Bajar es inmediato: la última muestra manda.
 */
function elegirNivel(muestras, u) {
  const m = (muestras || []).filter((x) => x && Number.isFinite(x.t) && Number.isFinite(x.pct));
  if (!m.length) return 'verde';
  const fin = m[m.length - 1].t, necesario = u.sostenido_min * 60000;
  for (const nivel of ['rojo', 'amarillo']) {
    let inicio = null;
    for (let i = m.length - 1; i >= 0; i--) {
      if (RANGO[nivelDeMuestra(m[i].pct, u)] < RANGO[nivel]) break;
      if (i < m.length - 1 && m[i + 1].t - m[i].t > HUECO_MS) break;
      inicio = m[i].t;
    }
    if (inicio !== null && fin - inicio >= necesario - HOLGURA_MS) return nivel;
  }
  return 'verde';
}

/** ¿Hay que notificar? Solo al subir de nivel. */
function subeNivel(previo, nuevo) { return (RANGO[nuevo] || 0) > (RANGO[previo] || 0); }

/** Nombre de proceso sin ruta ni argumentos, corto y sin caracteres raros. */
function nombreLimpio(n) {
  return path.basename(String(n || '').replace(/\\/g, '/')).replace(/[^\w.\- ]/g, '').trim().slice(0, 60) || '(sin nombre)';
}

/** Agrupa [{ nombre, kb }] por nombre y devuelve los `n` que más pesan: [{ nombre, mb, n }]. */
function topProcesos(filas, n = 5) {
  const g = new Map();
  for (const f of filas) {
    if (!f || !Number.isFinite(f.kb) || f.kb <= 0) continue;
    const nom = nombreLimpio(f.nombre), k = nom.toLowerCase();
    const x = g.get(k) || { nombre: nom, kb: 0, n: 0 };
    x.kb += f.kb; x.n += 1; g.set(k, x);
  }
  return [...g.values()].sort((a, b) => b.kb - a.kb).slice(0, n).map((x) => ({ nombre: x.nombre, mb: Math.round(x.kb / 1024), n: x.n }));
}

/** Salida de `tasklist /fo csv /nh` → [{ nombre, kb }]. La memoria viene con separador de miles del idioma: solo dígitos. */
function parsearTasklist(texto) {
  const out = [];
  for (const l of String(texto || '').split(/\r?\n/)) {
    const c = l.match(/"((?:[^"]|"")*)"/g);
    if (!c || c.length < 5) continue;
    const kb = Number(c[4].replace(/\D/g, ''));
    out.push({ nombre: c[0].slice(1, -1), kb });
  }
  return out;
}

/** Los procesos que más pesan, sin rutas ni línea de comandos. Nunca lanza: sin lista, []. */
function procesos() {
  return new Promise((res) => {
    const fin = (filas) => res(topProcesos(filas));
    if (process.platform === 'win32') {
      execFile('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, timeout: 15000, maxBuffer: 8 * 1024 * 1024 }, (e, so) => fin(e ? [] : parsearTasklist(so)));
    } else {
      execFile('ps', ['-axo', 'rss=,comm='], { timeout: 15000, maxBuffer: 8 * 1024 * 1024 }, (e, so) => {
        if (e) return fin([]);
        fin(String(so).split('\n').map((l) => l.trim().match(/^(\d+)\s+(.+)$/)).filter(Boolean).map((m) => ({ kb: Number(m[1]), nombre: m[2] })));
      });
    }
  });
}

function medir() { return { libre: os.freemem(), total: os.totalmem() }; }

/** Escribe ram.json de forma atómica (el hook de cada prompt no lee un archivo a medias). */
function escribir(estado) {
  const r = rutaEstado();
  fs.mkdirSync(path.dirname(r), { recursive: true });
  const tmp = `${r}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(estado, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, r);
}

/** Suma una muestra al estado guardado, elige el nivel y lo escribe. Devuelve { estado, subio, previo }. */
function registrar(muestra, procs, u, ahoraMs = Date.now()) {
  const prev = C.leerJson(rutaEstado(), null) || {};
  const pct = muestra.total > 0 ? Math.round((muestra.libre / muestra.total) * 1000) / 10 : 0;
  const historial = (Array.isArray(prev.historial) ? prev.historial : [])
    .filter((h) => h && Number.isFinite(h.t) && ahoraMs - h.t <= HISTORIAL_MS && h.t < ahoraMs)
    .concat([{ t: ahoraMs, pct }]);
  const nivel = elegirNivel(historial, u);
  const previo = RANGO[prev.nivel] === undefined ? 'verde' : prev.nivel;
  const estado = {
    latido: new Date(ahoraMs).toISOString(), nivel, libre_gb: gb(muestra.libre), total_gb: gb(muestra.total), libre_pct: pct,
    procesos: procs || [], umbrales: { amarillo_pct: u.amarillo_pct, rojo_pct: u.rojo_pct, sostenido_min: u.sostenido_min },
    nivel_desde: nivel === previo && prev.nivel_desde ? prev.nivel_desde : new Date(ahoraMs).toISOString(),
    historial,
  };
  if (u.aviso) estado.aviso_config = u.aviso;
  escribir(estado);
  return { estado, subio: subeNivel(previo, nivel), previo };
}

/** Texto de la notificación (título y cuerpo). */
function textoNotificacion(e) {
  const top = (e.procesos || []).slice(0, 3).map((p) => `${p.nombre} ${p.mb} MB`).join(', ');
  const titulo = e.nivel === 'rojo' ? 'Korteza · memoria crítica' : 'Korteza · memoria baja';
  const cuerpo = `${coma(e.libre_gb)} GB libres de ${coma(e.total_gb)} GB (${coma(e.libre_pct)} %).`
    + (top ? ` Lo que más pesa: ${top}.` : '')
    + (e.nivel === 'rojo' ? ' Guarda el avance y cierra lo que no uses.' : '');
  return { titulo, cuerpo: cuerpo.slice(0, 250) };
}

/** Notificación nativa de Windows (globo del área de notificación). El texto viaja por variables de entorno, nunca
 * dentro del comando. En otros sistemas no hace nada. Nunca espera ni lanza. */
function comandoNotificacion(e, segundos = 16) {
  const { titulo, cuerpo } = textoNotificacion(e);
  const icono = e.nivel === 'rojo' ? 'Error' : 'Warning';
  const ps = 'Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; '
    + '$n = New-Object System.Windows.Forms.NotifyIcon; $n.Icon = [System.Drawing.SystemIcons]::Warning; '
    + "$n.Text = 'Korteza'; $n.Visible = $true; "
    + `$n.ShowBalloonTip(15000, $env:OS_RAM_TITULO, $env:OS_RAM_CUERPO, [System.Windows.Forms.ToolTipIcon]::${icono}); `
    + `Start-Sleep -Seconds ${Number(segundos) || 16}; $n.Dispose()`;
  return { args: ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps],
    env: Object.assign({}, process.env, { OS_RAM_TITULO: titulo, OS_RAM_CUERPO: cuerpo }) };
}
function notificar(e) {
  if (process.platform !== 'win32') return false;
  const c = comandoNotificacion(e);
  try {
    // Sin `detached`: un PowerShell desprendido de la consola muere sin mostrar nada (probado el 11/12/2026). El
    // servidor de la consola vive más que los 16 s del globo, así que basta con no esperarlo (unref).
    const h = spawn('powershell', c.args, { windowsHide: true, stdio: 'ignore', env: c.env });
    h.on('error', () => { /* sin PowerShell: el banner de la consola y el hook siguen avisando */ });
    h.unref();
    return true;
  } catch (_) { return false; }
}

/**
 * Un ciclo del reloj. Opciones inyectables para las pruebas: { medir, procesos, notificar, ahora }.
 * Devuelve { omitido } si no toca (pausa, worker o ram.activo=false), o { estado, subio, notificado }.
 */
/** config.json leído de nuevo: el servidor vive días y C.config() queda en caché; umbrales y rol se cambian sin reiniciar. */
function cfgFresca() { return C.leerJson(path.join(C.OS_HOME, 'config.json'), null) || C.config(); }
const esWorkerCfg = (cfg) => String(((cfg && cfg.equipo) || {}).rol || '').trim().toLowerCase() === 'worker';

async function ciclo(o = {}) {
  if (!C.activo()) return { omitido: 'Personal OS en pausa' };
  const cfg = cfgFresca();
  if (esWorkerCfg(cfg)) return { omitido: 'equipo worker' };
  const u = cfgRam(cfg);
  if (!u.activo) return { omitido: 'ram.activo = false' };
  const m = (o.medir || medir)();
  const procs = await (o.procesos || procesos)();
  const r = registrar(m, procs, u, o.ahora || Date.now());
  let notificado = false;
  if (r.subio && r.estado.nivel !== 'verde' && o.sinNotificar !== true) notificado = !!(o.notificar || notificar)(r.estado);
  return Object.assign(r, { notificado });
}

/** Lo que el hook de cada prompt dice ('' en verde, en pausa, en worker o si el vigía nunca corrió). */
function avisoPrompt(ahoraMs = Date.now()) {
  try {
    if (!C.activo() || C.esWorker() || !cfgRam().activo) return '';
    const e = C.leerJson(rutaEstado(), null);
    if (!e) return '';   // el vigía nunca corrió en este equipo (sin servidor de la consola): nada que vigilar
    const t = Date.parse(e.latido);
    if (!Number.isFinite(t)) return '⚠️ VIGÍA DE RAM: ram.json no tiene un latido legible; el reloj del servidor de la consola no está escribiendo bien (CO-070).';
    const edad = ahoraMs - t;
    if (edad > LATIDO_MUERTO_MS) {
      return `⚠️ VIGÍA DE RAM SIN LATIDO: el último es de las ${C.ahora(new Date(t)).hm} (hace ${Math.round(edad / 60000)} min). `
        + 'El reloj vive en el servidor de la consola (`os-servidor.js --salud`); sin él nadie avisa si el equipo se queda sin memoria (CO-070). '
        + `Díselo a ${C.nombreCorto()} en una línea.`;
    }
    if (e.nivel === 'rojo' && edad < LATIDO_FRESCO_MS) {
      const top = (e.procesos || []).slice(0, 3).map((p) => `${p.nombre} ${p.mb} MB`).join(', ');
      // Seguir en otro equipo solo se propone si hay uno configurado (config.json → equipo.worker.ssh).
      const w = (cfgFresca().equipo || {}).worker, otro = w && typeof w === 'object' && w.ssh;
      const scripts = C.SCRIPTS_DIR.replace(/\\/g, '/');
      return `⚠️ MEMORIA CRÍTICA (${coma(e.libre_gb)} GB libres): propón a ${C.nombreCorto()} guardar el avance con la skill checkpoint `
        + `y cerrar lo que más pesa.${top ? ` Lo que más pesa: ${top}.` : ''}`
        + (otro ? ` Con el segundo equipo configurado puede seguir allí: \`node "${scripts}/derivar.js" --repo <repo del frente>\` (simula; con --aplicar lo hace).` : '');
    }
    return '';
  } catch (_) { return ''; }
}

/** Estado para la consola: ram.json + rol + edad del latido. */
function estadoConsola(ahoraMs = Date.now()) {
  const cfg = cfgFresca(), u = cfgRam(cfg), worker = esWorkerCfg(cfg);
  const e = C.leerJson(rutaEstado(), null);
  const t = e ? Date.parse(e.latido) : NaN;
  return Object.assign({ rol: worker ? 'worker' : 'principal', activo: u.activo && !worker && C.activo(), umbrales_config: u }, e || {},
    { edad_s: Number.isFinite(t) ? Math.round((ahoraMs - t) / 1000) : null, sin_latido_s: LATIDO_MUERTO_MS / 1000 });
}

/** Autocomprobación (CO-030): casos que deben subir, casos que no y bordes. Devuelve la lista de fallos. */
function probar() {
  const u = { amarillo_pct: 15, rojo_pct: 8, sostenido_min: 2 };
  const serie = (pcts, paso = 60000, t0 = 0) => pcts.map((pct, i) => ({ t: t0 + i * paso, pct }));
  const casos = [
    ['vacío = verde', elegirNivel([], u), 'verde'],
    ['una muestra roja sola no sube', elegirNivel(serie([5]), u), 'verde'],
    ['dos muestras rojas (1 min) no sube', elegirNivel(serie([30, 5, 5]), u), 'verde'],
    ['tres muestras rojas (2 min) = rojo', elegirNivel(serie([30, 5, 5, 5]), u), 'rojo'],
    ['rojo sostenido con 2 s de retraso del reloj = rojo', elegirNivel([{ t: 0, pct: 5 }, { t: 61000, pct: 5 }, { t: 118000, pct: 5 }], u), 'rojo'],
    ['amarillo sostenido = amarillo', elegirNivel(serie([12, 12, 12]), u), 'amarillo'],
    ['mezcla amarillo y rojo sostenida = amarillo', elegirNivel(serie([12, 5, 12]), u), 'amarillo'],
    ['rojo reciente sobre amarillo largo = amarillo (el rojo aún no se sostiene)', elegirNivel(serie([12, 12, 12, 5]), u), 'amarillo'],
    ['baja en cuanto mejora: última muestra verde = verde', elegirNivel(serie([5, 5, 5, 5, 40]), u), 'verde'],
    ['un hueco de 10 min corta la racha', elegirNivel([{ t: 0, pct: 5 }, { t: 60000, pct: 5 }, { t: 660000, pct: 5 }], u), 'verde'],
    ['sostenido 0 = inmediato', elegirNivel(serie([5]), Object.assign({}, u, { sostenido_min: 0 })), 'rojo'],
    ['borde: exactamente 15 % es verde', elegirNivel(serie([15, 15, 15]), u), 'verde'],
    ['borde: exactamente 8 % es amarillo', elegirNivel(serie([8, 8, 8]), u), 'amarillo'],
    ['muestras basura se ignoran', elegirNivel([null, { t: 'x', pct: 1 }, ...serie([5, 5, 5])], u), 'rojo'],
    ['sube de verde a amarillo: notifica', subeNivel('verde', 'amarillo'), true],
    ['sube de amarillo a rojo: notifica', subeNivel('amarillo', 'rojo'), true],
    ['se queda en rojo: no notifica', subeNivel('rojo', 'rojo'), false],
    ['baja de rojo a amarillo: no notifica', subeNivel('rojo', 'amarillo'), false],
    ['previo desconocido cuenta como verde', subeNivel(undefined, 'amarillo'), true],
    ['config: rojo mayor que amarillo se denuncia', !!cfgRam({ ram: { amarillo_pct: 5, rojo_pct: 10 } }).aviso, true],
    ['config: por defecto sin aviso', cfgRam({}).aviso === undefined, true],
    ['tasklist: miles con punto o coma da lo mismo', JSON.stringify(parsearTasklist('"a.exe","1","Console","1","1.024 K"\r\n"a.exe","2","Console","1","1,024 K"').map((x) => x.kb)), '[1024,1024]'],
    ['procesos agrupados por nombre y sin ruta', JSON.stringify(topProcesos([{ nombre: 'C:\\x\\chrome.exe', kb: 2048 }, { nombre: 'chrome.exe', kb: 2048 }, { nombre: 'b', kb: 1024 }])), '[{"nombre":"chrome.exe","mb":4,"n":2},{"nombre":"b","mb":1,"n":1}]'],
  ];
  const fallos = [];
  for (const [nombre, real, esperado] of casos) {
    const ok = real === esperado;
    console.log(`${ok ? 'OK   ' : 'FALLO'} ${nombre}${ok ? '' : ` · dio ${JSON.stringify(real)}, se esperaba ${JSON.stringify(esperado)}`}`);
    if (!ok) fallos.push(nombre);
  }
  return fallos;
}

module.exports = { cfgRam, nivelDeMuestra, elegirNivel, subeNivel, topProcesos, parsearTasklist, procesos, medir, registrar,
  textoNotificacion, comandoNotificacion, notificar, ciclo, avisoPrompt, estadoConsola, rutaEstado, probar };

if (require.main === module) {
  (async () => {
    if (process.argv.includes('--probar')) { const f = probar(); process.exit(f.length ? 1 : 0); }
    if (process.argv.includes('--json')) { console.log(JSON.stringify(estadoConsola(), null, 2)); process.exit(0); }
    const r = await ciclo({ sinNotificar: true });
    if (r.omitido) { console.log(`Vigía de RAM: no mide (${r.omitido}).`); process.exit(0); }
    const e = r.estado;
    console.log(`RAM ${e.nivel}: ${coma(e.libre_gb)} GB libres de ${coma(e.total_gb)} GB (${coma(e.libre_pct)} %) · ${e.procesos.map((p) => `${p.nombre} ${p.mb} MB`).join(', ')}`);
    if (e.aviso_config) console.log(`⚠️ ${e.aviso_config}`);
    process.exit(0);
  })().catch((e) => { console.error(`ram-vigia: ${e && e.message}`); process.exit(1); });
}
