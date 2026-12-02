/*
 * Personal OS · Mi cerebro (celular). Página estática: no guarda nada en el servidor que la sirve.
 *
 * Emparejamiento: el enlace del PC trae en el fragmento (#emparejar=…, nunca viaja al servidor) la URL y la clave
 * publicable de Supabase, la llave pública del PC, el esquema y un código de un solo uso. El celular crea su par
 * ECDH P-256 (privada no exportable), deriva la clave AES-256-GCM con HKDF (sal «personal-os-movil-v1», info = id del
 * dispositivo) y la guarda en IndexedDB como CryptoKey no exportable. El token del dispositivo solo viaja a Supabase,
 * que guarda su hash. Ver scripts/lib/movil-cifrado.js en el plugin: este archivo es su pareja en el navegador.
 *
 * Presentación: propuesta A «Respuesta como ficha». Cada pregunta es una ficha (pregunta + estado + respuesta); las
 * notas se ven en tono neutro. Todo texto que viene del usuario o del PC se escapa antes de entrar al DOM.
 */
'use strict';
(() => {
  // GitHub Pages no deja enviar cabeceras (y frame-ancestors no vale en <meta>): la página no corre dentro de otra.
  if (window.top !== window.self) { document.documentElement.textContent = ''; return; }
  const $ = (s) => document.querySelector(s);
  const enc = new TextEncoder(), dec = new TextDecoder();
  const subtle = crypto.subtle;
  const b64 = (u8) => { let s = ''; u8.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); };
  const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const b64url = (u8) => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const deB64url = (s) => { const t = s.replace(/-/g, '+').replace(/_/g, '/'); return deB64(t + '==='.slice((t.length + 3) % 4)); };

  // ── almacén local (IndexedDB) ────────────────────────────────────────────
  const DB = 'mi-cerebro', ST = 'kv';
  const abrir = () => new Promise((ok, mal) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
  async function kv(modoTx, fn) {
    const db = await abrir();
    return new Promise((ok, mal) => {
      const tx = db.transaction(ST, modoTx);
      const req = fn(tx.objectStore(ST));
      tx.oncomplete = () => { db.close(); ok(req ? req.result : undefined); };
      tx.onerror = () => { db.close(); mal(tx.error); };
    });
  }
  const leer = (k) => kv('readonly', (st) => st.get(k));
  const escribir = (k, v) => kv('readwrite', (st) => st.put(v, k));
  const borrarTodo = () => kv('readwrite', (st) => st.clear());

  // ── estado ──────────────────────────────────────────────────────────────
  let conf = null;          // { u, k, e, id, token, nombre, clave (CryptoKey), creado }
  // [{ id, dir:'yo'|'el', tipo, texto, fuentes, tarde, ts, estado, responde_a, enviado?, local? }]
  // estado de lo mío: 'sin_enviar' (solo local) | 'pendiente' | 'procesando' | 'listo' | 'error'
  let hist = [];
  let desde = 0;
  let modo = 'pregunta';
  let pc = { visto: null, conectado: null };
  let temporizador = null, reloj = null, estadoCada = 0;
  let enlace = null;        // datos del enlace de emparejar en curso
  let borrado = null;       // { previo, t } mientras se puede deshacer «Borrar historial»
  let sinRed = false;       // la última llamada falló por red (o el navegador dice que no hay conexión)
  let ultimoDato = null;    // ISO de la última vez que el buzón respondió (para «último dato de las HH:MM»)
  // Relojes: el latido del PC (pc_visto) y las horas de las filas (creado) son del reloj del SERVIDOR. Para no
  // mezclarlo con el del celular, cada respuesta de Supabase trae su cabecera Date (expuesta por CORS): de ahí sale
  // cuánto hay que sumarle al reloj del celular para tener la hora del servidor. Sin cabecera, desfase 0.
  let desfase = null;
  const ahoraSrv = () => Date.now() + (desfase || 0);
  const PC_APAGADO_MS = 75000;   // el PC late cada 30 s: 75 s sin latido = dos latidos perdidos y margen de red
  const SIN_TOMAR_MS = 60000;    // una pregunta «Enviada» que el PC no ha tomado en 60 s lo dice en su meta

  // ── Supabase ────────────────────────────────────────────────────────────
  // La cabecera Date va al segundo: se toma la mitad de ese segundo frente a la mitad del viaje, y se suaviza.
  function medirDesfase(fecha, ida, vuelta) {
    const srv = Date.parse(fecha || '');
    if (isNaN(srv) || vuelta - ida > 5000) return;
    const muestra = srv + 500 - (ida + vuelta) / 2;
    desfase = desfase == null ? muestra : Math.round(desfase * 0.7 + muestra * 0.3);
  }
  class NoAutorizado extends Error {}
  class RedCaida extends Error {}
  async function rpc(nombre, args, c = conf) {
    let r;
    const ida = Date.now();
    try {
      r = await fetch(`${c.u}/rest/v1/rpc/${c.e}_movil_${nombre}`, {
        method: 'POST', cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { apikey: c.k, Authorization: `Bearer ${c.k}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
      });
    } catch (e) { throw new RedCaida(e && e.message); }
    medirDesfase(r.headers.get('date'), ida, Date.now());
    const t = await r.text();
    if (!r.ok) {
      let m = t; try { m = JSON.parse(t).message || t; } catch (_) { /* texto */ }
      if (/no autorizado/i.test(m)) throw new NoAutorizado(m);
      throw new Error(m || `Error ${r.status}`);
    }
    return t ? JSON.parse(t) : null;
  }

  // ── cifrado ─────────────────────────────────────────────────────────────
  const ad = (dir) => enc.encode(`personal-os-movil|${conf.id}|${dir}`);
  async function cifrar(obj) {
    const n = crypto.getRandomValues(new Uint8Array(12));
    const c = await subtle.encrypt({ name: 'AES-GCM', iv: n, additionalData: ad('entrada') }, conf.clave, enc.encode(JSON.stringify(obj)));
    return { nonce: b64(n), cifrado: b64(new Uint8Array(c)) };
  }
  async function descifrar(nonce, cifrado, dir) {
    const c = await subtle.decrypt({ name: 'AES-GCM', iv: deB64(nonce), additionalData: ad(dir) }, conf.clave, deB64(cifrado));
    return JSON.parse(dec.decode(c));
  }

  // ── vistas ──────────────────────────────────────────────────────────────
  const VISTAS = ['v-carga', 'v-bienvenida', 'v-emparejar', 'v-chat', 'v-revocado'];
  function ver(id) { VISTAS.forEach((v) => { $(`#${v}`).hidden = v !== id; }); }

  // ── íconos (SVG fijos, sin datos) ───────────────────────────────────────
  const svg = (d, extra = '') => `<svg class="ic s${extra}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const IC = {
    check: svg('<path d="M20 6 9 17l-5-5"/>'),
    reloj: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    enviada: svg('<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>'),
    sinRed: svg('<path d="m2 2 20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5.2-2.8M19 13a10 10 0 0 0-2.3-1.6M2 8.8a15 15 0 0 1 4.2-2.7M22 8.8A15 15 0 0 0 10.7 5M12 20h.01"/>'),
    error: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>'),
    nota: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>'),
    copiar: svg('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    lapiz: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    brujula: svg('<circle cx="12" cy="12" r="9.5"/><g class="aguja"><path class="n" d="M12 4 14.6 12H9.4z"/><path class="sur" d="M12 20 9.4 12h5.2z"/></g>', ' brujula'),
  };

  // ── Markdown mínimo y seguro: todo se escapa; se reconocen negrita, código, bloques, tablas, títulos y listas ──
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const codigoEnLinea = (t) => `<code tabindex="0" role="button" title="Tocar para copiar"${t.length > 24 ? ' class="largo"' : ''}>${esc(t)}</code>`;
  function enLinea(s) {
    // Las partes impares son `código`: se escapan aparte para que ** dentro del código no se vuelva negrita.
    return String(s).split(/(`[^`\n]+`)/).map((p, i) => (i % 2 ? codigoEnLinea(p.slice(1, -1)) : esc(p).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>'))).join('');
  }
  // Párrafos e ítems con código copiable: más interlineado, para que el toque de cada código no caiga en el vecino.
  const conCodigo = (s) => (/`[^`\n]+`/.test(s) ? ' class="con-code"' : '');
  // Nombre del lenguaje del bloque: siglas cortas en mayúsculas (SQL, JSON), el resto con inicial mayúscula.
  const lenguaje = (l) => (!l ? 'Código' : l.length <= 4 ? l.toUpperCase() : l[0].toUpperCase() + l.slice(1));
  const esFilaTabla = (l) => /^\s*\|.*\|\s*$/.test(l);
  const esSeparador = (l) => /^[\s|:-]+$/.test(l) && /-{2,}/.test(l) && l.includes('|');
  const celdas = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  function tabla(filas) {
    let cab = null, cuerpo = filas;
    if (filas.length > 1 && esSeparador(filas[1])) { cab = celdas(filas[0]); cuerpo = filas.slice(2); }
    const th = cab ? `<thead><tr>${cab.map((c) => `<th scope="col">${enLinea(c)}</th>`).join('')}</tr></thead>` : '';
    // data-col: la etiqueta de la columna, en texto plano y escapada, para la vista clave/valor del celular (CSS attr()).
    const col = (j) => (cab && cab[j] != null ? ` data-col="${esc(textoPlano(cab[j]))}"` : '');
    // El valor va en su propio <span>: bajo 480 px la celda es una rejilla etiqueta | valor de dos piezas.
    const tb = cuerpo.filter((f) => !esSeparador(f)).map((f) => `<tr>${celdas(f).map((c, j) => `<td${col(j)}><span class="v">${enLinea(c)}</span></td>`).join('')}</tr>`).join('');
    return `<div class="tw" tabindex="0" role="region" aria-label="Tabla"><table>${th}<tbody>${tb}</tbody></table></div>`;
  }
  function md(texto) {
    const ls = String(texto || '').split(/\r?\n/);
    const out = []; let lista = null;
    const cerrar = () => {
      if (!lista) return;
      out.push(`<${lista.tag}${lista.inicio > 1 ? ` start="${lista.inicio}"` : ''}>${lista.items.join('')}</${lista.tag}>`);
      lista = null;
    };
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      const f = /^\s*```\s*([A-Za-z0-9_+#.-]{0,20})\s*$/.exec(l);
      if (f) {
        cerrar();
        const cuerpo = [];
        for (i++; i < ls.length && !/^\s*```\s*$/.test(ls[i]); i++) cuerpo.push(ls[i]);
        out.push(`<div class="bloque"><header><span>${esc(lenguaje(f[1]))}</span><button type="button" class="mini copiar-bloque">${IC.copiar}Copiar</button></header><pre><code>${esc(cuerpo.join('\n'))}</code></pre></div>`);
        continue;
      }
      if (esFilaTabla(l)) {
        cerrar();
        const filas = [];
        for (; i < ls.length && esFilaTabla(ls[i]); i++) filas.push(ls[i]);
        i--;
        out.push(tabla(filas));
        continue;
      }
      const h = /^\s*#{1,6}\s+(.*)$/.exec(l);
      if (h) { cerrar(); out.push(`<h3>${enLinea(h[1])}</h3>`); continue; }
      const ul = /^\s*[-*•]\s+(.*)$/.exec(l);
      const ol = /^\s*(\d+)[.)]\s+(.*)$/.exec(l);
      if (ul || ol) {
        const tag = ul ? 'ul' : 'ol';
        if (lista && lista.tag !== tag) cerrar();
        if (!lista) lista = { tag, items: [], inicio: ol ? Number(ol[1]) : 1 };
        lista.items.push(`<li${conCodigo(ul ? ul[1] : ol[2])}>${enLinea(ul ? ul[1] : ol[2])}</li>`);
        continue;
      }
      if (!l.trim()) continue;            // una línea en blanco no corta una lista numerada
      cerrar();
      out.push(`<p${conCodigo(l)}>${enLinea(l)}</p>`);
    }
    cerrar();
    return out.join('');
  }

  // ── fechas y duraciones (hora local del celular) ─────────────────────────
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const dos = (n) => String(n).padStart(2, '0');
  const hhmm = (d) => `${dos(d.getHours())}:${dos(d.getMinutes())}`;
  const claveDia = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  function diasAtras(d) {
    const h = new Date();
    return Math.round((new Date(h.getFullYear(), h.getMonth(), h.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  }
  const fechaCorta = (d) => `${d.getDate()} ${MESES[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`;
  function cuando(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const n = diasAtras(d);
    return `${n === 0 ? 'Hoy' : n === 1 ? 'Ayer' : fechaCorta(d)} ${hhmm(d)}`;
  }
  function etiquetaDia(d) {
    const n = diasAtras(d);
    return n === 0 ? `Hoy · ${fechaCorta(d)}` : n === 1 ? `Ayer · ${fechaCorta(d)}` : fechaCorta(d);
  }
  function duracion(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 90) return `${s} s`;
    const m = Math.round(s / 60);
    return m < 90 ? `${m} min` : `${Math.round(m / 60)} h`;
  }
  const textoPlano = (t) => String(t || '').replace(/```[^\n]*\n?/g, '').replace(/[`*#|]/g, '').replace(/\s+/g, ' ').trim();

  // ── anuncios para lectores de pantalla y avisos ─────────────────────────
  let anuncioT = null;
  function anunciar(t) {
    const a = $('#anuncio'); a.textContent = '';
    clearTimeout(anuncioT); anuncioT = setTimeout(() => { a.textContent = t; }, 80);
  }
  let toastT = null;
  function ocultarAviso() { $('#toast').hidden = true; clearTimeout(toastT); }
  function aviso(txt, { deshacer = null, ms = 1800 } = {}) {
    const t = $('#toast'), b = $('#toast-b');
    t.querySelector('.txt').textContent = txt;
    b.hidden = !deshacer;
    b.onclick = deshacer ? () => { ocultarAviso(); deshacer(); } : null;
    // Anclado justo sobre el compositor cuando el chat está a la vista.
    const comp = $('#f-enviar');
    if (!$('#v-chat').hidden && comp.offsetParent) t.style.bottom = `${Math.round(window.innerHeight - comp.getBoundingClientRect().top + 8)}px`;
    else t.style.bottom = '';
    t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(ocultarAviso, ms);
  }
  async function copiar(texto, ok = 'Copiado') {
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('sin portapapeles');
      await navigator.clipboard.writeText(texto);
      aviso(ok);
    } catch (_) { aviso('No pude copiar', { ms: 3500 }); }
  }

  // Diálogo propio en lugar de confirm(). Devuelve true si se acepta.
  function confirmar({ titulo, texto, texto2 = '', si = 'Aceptar', peligro = false }) {
    const d = $('#dlg');
    if (typeof d.showModal !== 'function') return Promise.resolve(window.confirm(`${titulo}\n\n${texto} ${texto2}`));
    return new Promise((ok) => {
      $('#dlg-t').textContent = titulo; $('#dlg-p').textContent = texto;
      const p2 = $('#dlg-p2'); p2.textContent = texto2; p2.hidden = !texto2;
      const bs = $('#dlg-si'), bn = $('#dlg-no');
      bs.textContent = si; bs.className = `btn ${peligro ? 'peligro' : 'pri'}`;
      const alCerrar = () => fin(false);
      function fin(v) {
        d.removeEventListener('close', alCerrar); bs.onclick = null; bn.onclick = null;
        if (d.open) d.close();
        ok(v);
      }
      bs.onclick = () => fin(true); bn.onclick = () => fin(false);
      d.addEventListener('close', alCerrar);
      d.showModal(); bn.focus();
    });
  }

  // ── pintar la conversación (incremental: solo se rehace lo que cambió) ────
  const esPendiente = (m) => m.dir === 'yo' && (m.estado === 'pendiente' || m.estado === 'procesando' || m.estado === 'sin_enviar');

  function armarItems() {
    const resp = new Map();
    for (const m of hist) if (m.dir === 'el' && m.responde_a != null) resp.set(Number(m.responde_a), m);
    const usadas = new Set(), out = [];
    for (const m of hist) {
      if (m.dir !== 'yo') continue;
      const r = m.id != null ? resp.get(Number(m.id)) || null : null;
      if (r) usadas.add(r);
      out.push({ m, r, ts: m.ts });
    }
    // Respuestas sin su pregunta (p. ej. llegaron después de borrar el historial): se muestran solas.
    for (const m of hist) if (m.dir === 'el' && !usadas.has(m) && m.tipo !== 'nota_ok') out.push({ m: null, r: m, ts: m.ts });
    out.sort((a, b) => (Date.parse(a.ts) || 0) - (Date.parse(b.ts) || 0));
    return out;
  }

  function estadoDe({ m, r }) {
    if (!m) return r.tipo === 'error' ? 'error' : 'resp';
    if (m.estado === 'sin_enviar') return 'sinred';
    if ((r && r.tipo === 'error') || m.estado === 'error') return 'error';
    if (m.tipo === 'nota') return r || m.estado === 'listo' ? 'guardada' : pc.conectado === false ? 'cola' : 'enviada';
    if (r) return 'resp';
    if (m.estado === 'listo') return 'listo';
    if (m.estado === 'procesando') return 'busca';
    return pc.conectado === false ? 'cola' : 'enviada';
  }
  const t0 = (m) => Date.parse(m.enviado || m.ts) || Date.now();
  // «Tardó»: las dos horas del buzón (fila de la pregunta y fila de la respuesta) son del reloj del servidor, así que
  // la resta no depende de ningún otro reloj y vale aunque la app estuviera cerrada. El historial viejo no las trae:
  // ahí se usa la hora del PC (r.ts) menos la del celular al enviar, y solo se muestra si sale entre 0 y 24 h.
  function tardo(m, r) {
    const a = Date.parse(m.creadoSrv || ''), b = Date.parse(r.creadoSrv || '');
    if (!isNaN(a) && !isNaN(b)) return Math.max(0, b - a);
    return (Date.parse(r.ts) || 0) - t0(m);
  }

  function metaEstado(k, { m, r }) {
    switch (k) {
      case 'sinred': return `<span class="est cola">${IC.sinRed}Sin enviar · se enviará cuando vuelva la conexión</span>`;
      case 'cola': return `<span class="est cola">${IC.reloj}En cola · se responde cuando enciendas tu PC</span>`;
      // data-srv: hora del servidor en que entró al buzón (si ya se conoce); data-env: hora del celular al enviarla.
      case 'enviada': return `<span class="est" data-env="${t0(m)}" data-srv="${m.creadoSrv ? Date.parse(m.creadoSrv) || '' : ''}">${IC.enviada}<span class="txt-est">Enviada</span></span>`;
      case 'busca': return `<span class="est busca" data-t0="${t0(m)}">${IC.brujula}<span class="vivo">Buscando</span> <span class="suave">(suele tardar ~30 s)</span></span>`;
      case 'resp': {
        if (!m) return `<span class="est ok">${IC.check}Respuesta de tu PC</span>`;
        const ms = tardo(m, r);
        return `<span class="est ok">${IC.check}Respondida${ms >= 0 && ms <= 864e5 ? ` · tardó ${duracion(ms)}` : ''}</span>`;
      }
      case 'listo': return `<span class="est ok">${IC.check}Respondida</span>`;
      case 'guardada': return `<span class="est ok">${IC.check}Guardada en tu PC</span>`;
      default: return `<span class="est mal">${IC.error}No se procesó</span>`;
    }
  }
  // Texto bajo la pregunta mientras espera. «Sin enviar» y «En cola» no llevan: su aviso ya está en la meta y en la
  // franja (red caída / PC apagado), y repetirlo en el cuerpo era la tercera vez que se decía lo mismo.
  const SE_PUEDE_CERRAR = 'Puedes cerrar la app: la respuesta te espera aquí.';
  const ESPERA = {
    enviada: `Tu PC la toma en unos segundos. ${SE_PUEDE_CERRAR}`,
    busca: 'Tu PC está leyendo tus notas. Puedes cerrar la app: la respuesta te espera aquí.',
    listo: 'Trayendo la respuesta…',
  };

  // Fuente: el PC nuevo manda { titulo, fecha: 'YYYY-MM-DD' }; el historial viejo guardó solo el título (string).
  // La fecha se lee como día de calendario (sin zona) y se pinta «28 nov», o «2025» si es de otro año.
  function fuente(f) {
    const titulo = typeof f === 'string' ? f : f && typeof f.titulo === 'string' ? f.titulo : '';
    if (!titulo.trim()) return '';
    const d = f && typeof f === 'object' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(String(f.fecha || '')) : null;
    let fecha = '';
    if (d && Number(d[2]) >= 1 && Number(d[2]) <= 12) {
      fecha = Number(d[1]) === new Date().getFullYear() ? `${Number(d[3])} ${MESES[Number(d[2]) - 1]}` : d[1];
    }
    return `<li class="fuente">${IC.nota}<span>${esc(titulo)}${fecha ? `<span class="f-fecha"> · ${esc(fecha)}</span>` : ''}</span></li>`;
  }

  function nodoFicha(it, k) {
    const { m, r } = it;
    const a = document.createElement('article');
    a.className = 'ficha';
    let h = `<p class="meta"><span>${esc(cuando(it.ts))}</span>${metaEstado(k, it)}</p>`;
    if (m) h += `<h2 class="q">${esc(m.texto)}</h2>`;
    if (k === 'error') {
      h += `<div class="r err"><p class="err-t">${IC.error}<span>${esc(r ? r.texto : 'Tu PC no pudo procesar esta pregunta.')} Intenta preguntarla de nuevo.</span></p></div>`;
    } else if (r) {
      const lis = (Array.isArray(r.fuentes) ? r.fuentes : []).map(fuente).filter(Boolean);
      const fuentes = lis.length ? `<div class="fuentes"><h3>Según tus notas</h3><ul class="fuentes-l">${lis.join('')}</ul></div>` : '';
      h += `<div class="r">${r.tarde ? '<span class="tarde">Respondida tarde: tu PC estaba apagado</span>' : ''}<div class="doc">${md(r.texto)}</div>${fuentes}`
        + `<div class="acciones"><button type="button" class="btn copiar-resp">${IC.copiar}Copiar respuesta</button></div></div>`;
      a.textoRespuesta = String(r.texto || '');
    } else if (ESPERA[k]) {
      h += `<div class="r pend"><p class="espera">${esc(ESPERA[k])}</p></div>`;
    }
    a.innerHTML = h;
    return a;
  }

  function nodoNota(it, k) {
    const d = document.createElement('div');
    d.className = 'nota-g';
    const cab = k === 'guardada'
      ? `${IC.lapiz}<span>Nota guardada en tu PC · ${esc(cuando(it.ts))}</span>`
      : `${IC.lapiz}<span>Nota · ${esc(cuando(it.ts))}</span>${metaEstado(k, it)}`;
    d.innerHTML = `<div class="cab">${cab}</div><p class="cuerpo">${esc(it.m.texto)}</p>`;
    return d;
  }

  let nodos = new Map();   // clave → { el, firma }
  function pintar({ forzar = false } = {}) {
    const caja = $('#mensajes'), lista = $('#lista');
    const cerca = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 120;
    const its = armarItems();
    $('#vacio').hidden = its.length > 0;
    const deseados = [];
    let diaAnt = null;
    for (const it of its) {
      const d = new Date(it.ts);
      const dk = isNaN(d) ? 'sin-fecha' : claveDia(d);
      if (dk !== diaAnt) {
        diaAnt = dk;
        const etq = isNaN(d) ? 'Sin fecha' : etiquetaDia(d);
        deseados.push({ clave: `d:${dk}`, firma: etq, crear: () => { const e = document.createElement('div'); e.className = 'dia'; e.textContent = etq; return e; } });
      }
      const k = estadoDe(it);
      const clave = it.m ? (it.m.id != null ? `q:${it.m.id}` : `l:${it.m.local}`) : `r:${it.r.id}`;
      deseados.push({
        clave, firma: `${k}|${it.r ? it.r.id : ''}|${cuando(it.ts)}|${it.m && it.m.creadoSrv ? 1 : 0}`, nuevaResp: k === 'resp' || k === 'error',
        crear: () => (it.m && it.m.tipo === 'nota' ? nodoNota(it, k) : nodoFicha(it, k)),
      });
    }
    const nuevos = new Map();
    let agregado = false, respondida = null;
    deseados.forEach((dz, i) => {
      let n = nodos.get(dz.clave);
      if (!n || n.firma !== dz.firma) {
        const el = dz.crear();
        if (n) { n.el.replaceWith(el); if (dz.nuevaResp) respondida = el; } else agregado = true;
        n = { el, firma: dz.firma };
      }
      nuevos.set(dz.clave, n);
      if (lista.children[i] !== n.el) lista.insertBefore(n.el, lista.children[i] || null);
    });
    for (const [c, n] of nodos) if (!nuevos.has(c)) n.el.remove();
    nodos = nuevos;
    tic();
    if (forzar || (agregado && cerca)) caja.scrollTop = caja.scrollHeight;
    else if (respondida && cerca) respondida.scrollIntoView({ block: 'start' });
  }

  // Reloj de un segundo: contadores «Buscando · N s» y «visto hace N s». Solo cambia textos, no rehace nodos.
  function tic() {
    const ahora = Date.now();
    document.querySelectorAll('#lista .est[data-t0]').forEach((e) => {
      const ms = ahora - Number(e.dataset.t0);
      const v = e.querySelector('.vivo'), su = e.querySelector('.suave');
      const tv = `Buscando · ${duracion(ms)}`, ts = ms > 90000 ? '· Está tardando más de lo normal' : '(suele tardar ~30 s)';
      if (v.textContent !== tv) v.textContent = tv;
      if (su.textContent !== ts) su.textContent = ts;
    });
    // «Enviada» que el PC no ha tomado: con la hora del buzón (reloj del servidor) si ya llegó; si no, la del celular.
    document.querySelectorAll('#lista .est[data-env]').forEach((e) => {
      const srv = Number(e.dataset.srv);
      const ms = srv ? ahoraSrv() - srv : ahora - Number(e.dataset.env);
      const quieta = ms > SIN_TOMAR_MS;
      const t = e.querySelector('.txt-est'), tv = quieta ? 'Enviada · Tu PC no la ha tomado todavía' : 'Enviada';
      if (t && t.textContent !== tv) t.textContent = tv;
      const f = e.closest('.ficha'), esp = f && f.querySelector('.espera');
      const te = quieta ? SE_PUEDE_CERRAR : ESPERA.enviada;
      if (esp && esp.textContent !== te) esp.textContent = te;
    });
    // Entre dos consultas del estado, el «visto hace» sigue corriendo: si pasa del umbral, el PC se da por apagado ya.
    if (pc.conectado === true && edadPc() > PC_APAGADO_MS) cambiarPc(false);
    pintarEstado();
  }

  // Edad del último latido del PC, toda en reloj del servidor (pc_visto lo pone now() en la base).
  const edadPc = () => (pc.visto ? Math.max(0, ahoraSrv() - Date.parse(pc.visto)) : Infinity);
  function cambiarPc(conectado) {
    const antes = pc.conectado;
    pc.conectado = conectado;
    if (antes === conectado) return;
    pintar();
    if (conectado === false && hist.some(esPendiente)) anunciar('Tu PC está apagado: tu pregunta quedará en cola.');
    else if (antes === false && conectado === true) anunciar('Tu PC se conectó.');
  }

  function pintarEstado() {
    const e = $('#estado-pc'), t = e.querySelector('.txt');
    const offline = sinRed || navigator.onLine === false;
    e.classList.toggle('sinred', offline);
    e.classList.toggle('on', !offline && pc.conectado === true); e.classList.toggle('off', !offline && pc.conectado === false);
    let txt;
    if (offline) {
      const u = ultimoDato ? new Date(ultimoDato) : null;
      txt = !u || isNaN(u) ? 'Sin conexión' : `Sin conexión · último dato de ${diasAtras(u) === 0 ? 'las' : `el ${fechaCorta(u)} a las`} ${hhmm(u)}`;
    } else if (pc.conectado === true) txt = `Tu PC está conectado · visto hace ${duracion(edadPc())}`;
    else if (pc.conectado === false && pc.visto) {
      const f = new Date(pc.visto), n = diasAtras(f);
      txt = `Tu PC está apagado · ${n === 0 ? `desde las ${hhmm(f)}` : n === 1 ? `desde ayer ${hhmm(f)}` : `desde el ${fechaCorta(f)}`}`;
    } else if (pc.conectado === false) txt = 'Tu PC todavía no se ha conectado';
    else txt = 'Revisando tu PC…';
    if (t.textContent !== txt) t.textContent = txt;
    $('#f-apagado').hidden = offline || pc.conectado !== false;
  }

  function mostrarRed(txt) {
    const f = $('#e-red'), t = f.querySelector('.txt');
    if (!f.hidden && t.textContent === txt) return;      // no repetir la alerta en cada ciclo
    t.textContent = txt; f.hidden = false;
  }
  function ocultarRed() { $('#e-red').hidden = true; }
  function mostrarError(sel, txt) { const e = $(sel); e.innerHTML = `${IC.error}<span>${esc(txt)}</span>`; e.hidden = false; }

  // ── sincronizar con el buzón ────────────────────────────────────────────
  // Mientras se puede deshacer un borrado, lo guardado sigue incluyendo el historial anterior.
  async function guardarHist() {
    const todo = borrado ? borrado.previo.concat(hist) : hist;
    await escribir('hist', { hist: todo.slice(-300), desde, ultimo: ultimoDato });
  }

  async function traer() {
    const filas = (await rpc('recibir', { p_dispositivo: conf.id, p_token: conf.token, p_desde: desde })) || [];
    let cambio = false, ultima = null;
    for (const f of filas) {
      if (f.direccion === 'entrada') {
        const mio = hist.find((m) => m.dir === 'yo' && m.id === f.id);
        if (mio && mio.estado !== f.estado) { mio.estado = f.estado; cambio = true; }
        if (mio && f.creado && !mio.creadoSrv) { mio.creadoSrv = f.creado; cambio = true; }   // hora del buzón (servidor)
      } else if (!hist.some((m) => m.dir === 'el' && m.id === f.id)) {
        let cuerpo;
        try { cuerpo = await descifrar(f.nonce, f.cifrado, 'salida'); } catch (_) { cuerpo = { t: 'error', texto: 'Llegó una respuesta que este celular no pudo descifrar.' }; }
        const r = { id: f.id, dir: 'el', tipo: cuerpo.t, texto: cuerpo.texto, fuentes: cuerpo.fuentes || [], tarde: !!cuerpo.tarde, ts: cuerpo.ts || f.creado, creadoSrv: f.creado || null, responde_a: f.responde_a };
        hist.push(r);
        const preg = hist.find((m) => m.dir === 'yo' && m.id === f.responde_a);
        if (preg && preg.estado !== 'error') preg.estado = 'listo';
        ultima = r; cambio = true;
      }
      if (f.id > desde && (f.direccion === 'salida' || f.estado === 'listo' || f.estado === 'error')) desde = f.id;
    }
    if (cambio) {
      await guardarHist(); pintar();
      if (ultima) {
        anunciar(ultima.tipo === 'nota_ok' ? 'Nota guardada en tu PC.'
          : ultima.tipo === 'error' ? 'Tu PC no pudo procesar un mensaje.'
            : `Tu PC respondió: ${textoPlano(ultima.texto).slice(0, 200)}`);
      }
    }
  }

  async function revisarPc() {
    try {
      const r = await rpc('estado', { p_dispositivo: conf.id, p_token: conf.token });
      pc.visto = (r && r.pc_visto) || null;
      cambiarPc(edadPc() <= PC_APAGADO_MS);
    } catch (e) { if (e instanceof NoAutorizado) throw e; }
    pintarEstado();
  }

  function programar(ms) {
    clearTimeout(temporizador);
    temporizador = setTimeout(ciclo, ms);
  }
  function revocado() { clearTimeout(temporizador); clearInterval(reloj); ver('v-revocado'); }

  async function ciclo() {
    if (!conf || document.hidden) return;
    try {
      await reenviar();
      // Estado del PC: con preguntas en curso, cada ~10 s (el ciclo va cada 3 s); en reposo, en cada vuelta (~20 s).
      if (Date.now() - estadoCada > (hist.some(esPendiente) ? 9000 : 18000)) { estadoCada = Date.now(); await revisarPc(); }
      await traer();
      ultimoDato = new Date().toISOString(); sinRed = false;
      ocultarRed(); pintarEstado();
    } catch (e) {
      if (e instanceof NoAutorizado) { revocado(); return; }
      if (e instanceof RedCaida || navigator.onLine === false) { sinRed = true; pintarEstado(); }
      mostrarRed(navigator.onLine ? 'No pude conectarme para traer respuestas. Reintento en unos segundos.'
        : 'Sin conexión a internet. Reintento cuando vuelva.');
    }
    programar(hist.some(esPendiente) ? 3000 : 20000);
  }

  // ── acciones ────────────────────────────────────────────────────────────
  async function mandar(m) {
    const c = await cifrar({ t: m.tipo, texto: m.texto, ts: m.ts });
    return Number(await rpc('enviar', { p_dispositivo: conf.id, p_token: conf.token, p_nonce: c.nonce, p_cifrado: c.cifrado }));
  }

  let enviando = false;
  async function enviar() {
    const campo = $('#i-texto');
    const texto = campo.value.trim();
    if (!texto || enviando) return;
    enviando = true;
    const b = $('#b-enviar'); b.disabled = true;
    const m = { id: null, dir: 'yo', tipo: modo, texto, ts: new Date().toISOString(), estado: 'pendiente' };
    let seguir = true;
    try {
      if (navigator.onLine === false) throw new RedCaida('sin red');
      m.id = await mandar(m);
      m.enviado = new Date().toISOString();
    } catch (e) {
      if (e instanceof NoAutorizado) { revocado(); seguir = false; }
      else if (e instanceof RedCaida) { m.estado = 'sin_enviar'; m.local = `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`; }
      else {
        seguir = false;
        mostrarError('#e-enviar', /demasiados/i.test(e.message) ? 'Enviaste muchos mensajes seguidos. Espera unos minutos.' : 'No se pudo enviar. Intenta de nuevo.');
      }
    } finally { enviando = false; b.disabled = false; }
    if (!seguir) return;
    hist.push(m);
    await guardarHist();
    campo.value = ''; ajustarAlto(); borrarBorrador();
    $('#e-enviar').hidden = true;
    if (m.tipo === 'nota') ponerModo('pregunta');       // la nota no deja el modo pegado
    pintar({ forzar: true });
    anunciar(m.estado === 'sin_enviar' ? 'Sin conexión: se enviará cuando vuelva.'
      : m.tipo === 'nota' ? 'Nota enviada a tu PC.' : pc.conectado === false ? 'Pregunta en cola: tu PC está apagado.' : 'Pregunta enviada.');
    programar(2500);
  }

  // Lo que quedó «Sin enviar» se manda al volver la red, en orden y de a uno (nunca dos envíos a la vez).
  let reenviando = false;
  async function reenviar() {
    if (reenviando || !conf || navigator.onLine === false) return;
    if (!hist.some((m) => m.estado === 'sin_enviar')) return;
    reenviando = true;
    try {
      for (const m of hist.filter((x) => x.estado === 'sin_enviar')) {
        const id = await mandar(m);
        m.id = id; m.estado = 'pendiente'; m.enviado = new Date().toISOString(); delete m.local;
        await guardarHist(); pintar();
        anunciar(m.tipo === 'nota' ? 'La nota pendiente se envió.' : 'La pregunta pendiente se envió.');
      }
    } catch (e) {
      if (e instanceof NoAutorizado) throw e;
      if (!(e instanceof RedCaida)) mostrarError('#e-enviar', /demasiados/i.test(e.message) ? 'Enviaste muchos mensajes seguidos. Espera unos minutos.' : 'No se pudo enviar lo pendiente. Lo intento de nuevo en un momento.');
    } finally { reenviando = false; }
  }

  async function emparejar(datos, nombre) {
    const par = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const pub = b64(new Uint8Array(await subtle.exportKey('raw', par.publicKey)));
    const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const base = { u: datos.u, k: datos.k, e: datos.e };
    const id = await rpc('emparejar', { p_codigo: datos.c, p_nombre: nombre, p_llave: pub, p_token: token }, base);
    const pcPub = await subtle.importKey('raw', deB64(datos.p), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const bits = await subtle.deriveBits({ name: 'ECDH', public: pcPub }, par.privateKey, 256);
    const hk = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    const clave = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('personal-os-movil-v1'), info: enc.encode(id) },
      hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    conf = Object.assign(base, { id, token, nombre, clave, creado: new Date().toISOString() });
    await escribir('conf', conf);
    hist = []; desde = 0; borrado = null; await guardarHist();
  }

  function datosEnlace(codigo) {
    try {
      const d = JSON.parse(dec.decode(deB64url(codigo)));
      if (d.v !== 1 || !/^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(d.u) || !d.k || !d.p || !/^cerebro(_[a-z0-9_]{1,40})?$/.test(d.e) || !d.c) return null;
      return d;
    } catch (_) { return null; }
  }
  function leerEnlace() {
    const m = /^#emparejar=([A-Za-z0-9_-]+)$/.exec(location.hash);
    return m ? datosEnlace(m[1]) : null;
  }
  // Acepta el enlace completo pegado (o solo su parte «#emparejar=…»).
  function enlacePegado(texto) {
    const m = /#emparejar=([A-Za-z0-9_-]+)\s*$/.exec(String(texto || '').trim());
    return m ? datosEnlace(m[1]) : null;
  }

  // Borrador del compositor: sobrevive a una recarga (mismo almacén local); se borra al enviar.
  let borradorT = null;
  function guardarBorrador() {
    clearTimeout(borradorT);
    borradorT = setTimeout(() => {
      const texto = $('#i-texto').value;
      (texto.trim() ? escribir('borrador', { texto, modo }) : kv('readwrite', (st) => st.delete('borrador'))).catch(() => { /* sin almacén */ });
    }, 400);
  }
  function borrarBorrador() {
    clearTimeout(borradorT);
    kv('readwrite', (st) => st.delete('borrador')).catch(() => { /* sin almacén */ });
  }
  async function recuperarBorrador() {
    try {
      const b = await leer('borrador');
      const t = $('#i-texto');
      if (b && b.texto && !t.value) { ponerModo(b.modo); t.value = String(b.texto).slice(0, 2000); ajustarAlto(); }
    } catch (_) { /* sin almacén: se empieza en blanco */ }
  }

  function ajustarAlto() { const t = $('#i-texto'); t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, window.innerHeight * 0.4)}px`; }

  function ponerModo(nuevo) {
    modo = nuevo === 'nota' ? 'nota' : 'pregunta';
    document.querySelectorAll('.modo button').forEach((x) => {
      const on = x.dataset.modo === modo;
      x.setAttribute('aria-checked', String(on)); x.tabIndex = on ? 0 : -1;
    });
    const nota = modo === 'nota';
    $('#f-enviar').classList.toggle('nota', nota);
    $('#i-texto').placeholder = nota ? 'Escribe la nota…' : 'Pregúntale a tu cerebro…';
    $('#l-texto').textContent = nota ? 'Tu nota' : 'Tu pregunta';
    $('#b-enviar').setAttribute('aria-label', nota ? 'Guardar nota' : 'Enviar');
    $('#ayuda .txt').textContent = nota ? 'Va a tus notas, sin respuesta; luego vuelves a Pregunta.'
      : 'Cada pregunta va sola: da contexto · ~30 s';
  }

  function abrirChat() {
    ver('v-chat');
    $('#menu-info').textContent = `«${conf.nombre}» · conectado desde ${new Date(conf.creado).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    ponerModo('pregunta');
    pintarEstado(); pintar({ forzar: true });
    recuperarBorrador();
    clearInterval(reloj); reloj = setInterval(() => { if (!document.hidden) tic(); }, 1000);
    estadoCada = 0; programar(0);
  }

  function irAEmparejar(datos) {
    enlace = datos;
    const b = $('#b-emparejar'); b.disabled = false; b.textContent = 'Conectar';
    $('#e-emparejar').hidden = true; $('#b-otro-enlace').hidden = true;
    ver('v-emparejar'); $('#i-nombre').select();
  }

  // ── eventos ─────────────────────────────────────────────────────────────
  function conectarEventos() {
    // El mismo formulario de enlace en la bienvenida y en «ya no está conectado».
    document.querySelectorAll('form.f-enlace').forEach((f) => f.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const i = f.querySelector('input'), err = f.querySelector('.error');
      const d = enlacePegado(i.value);
      if (!d) { mostrarError(`#${err.id}`, 'Ese enlace no sirve. Cópialo completo desde la consola de tu PC: empieza por https y lleva «#emparejar=».'); return; }
      err.hidden = true; i.value = '';
      irAEmparejar(d);
    }));

    $('#f-emparejar').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!enlace) return;
      const b = $('#b-emparejar'); b.disabled = true; b.textContent = 'Conectando…';
      $('#e-emparejar').hidden = true;
      let usado = false;
      try {
        await emparejar(enlace, $('#i-nombre').value.trim().slice(0, 60) || 'Mi celular');
        history.replaceState(null, '', location.pathname);   // el código ya se usó: fuera de la barra y del historial
        enlace = null;
        abrirChat();
      } catch (e) {
        if (/inválido o vencido/i.test(e.message)) {
          usado = true;
          mostrarError('#e-emparejar', 'Este enlace ya se usó o venció. En tu PC, abre la consola → Configuración → Celular y genera un código nuevo; luego escanéalo o pega aquí el enlace nuevo.');
          $('#b-otro-enlace').hidden = false;
        } else {
          mostrarError('#e-emparejar', e instanceof RedCaida ? 'No pude conectarme. Revisa tu conexión e intenta de nuevo.' : `No se pudo conectar: ${e.message}`);
        }
      } finally { b.textContent = 'Conectar'; b.disabled = usado; }
    });
    $('#b-otro-enlace').addEventListener('click', () => {
      history.replaceState(null, '', location.pathname); enlace = null;
      ver('v-bienvenida'); $('#i-enlace').focus();
    });

    $('#f-enviar').addEventListener('submit', (ev) => { ev.preventDefault(); enviar(); });
    $('#i-texto').addEventListener('input', () => { ajustarAlto(); guardarBorrador(); });
    // Con teclado físico, Enter envía y Mayús+Enter salta de línea. En pantalla táctil Enter es salto de línea
    // (el teclado muestra «Intro», no «Enviar») y se envía con el botón.
    $('#i-texto').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && matchMedia('(pointer: fine)').matches) { ev.preventDefault(); enviar(); }
    });

    // Segmento Pregunta/Nota: patrón radiogroup (tabindex itinerante y flechas).
    const radios = [...document.querySelectorAll('.modo button')];
    radios.forEach((b, i) => {
      b.addEventListener('click', () => { ponerModo(b.dataset.modo); $('#i-texto').focus(); });
      b.addEventListener('keydown', (ev) => {
        const mov = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
        if (!mov && ev.key !== 'Home' && ev.key !== 'End') return;
        ev.preventDefault();
        const j = ev.key === 'Home' ? 0 : ev.key === 'End' ? radios.length - 1 : (i + mov + radios.length) % radios.length;
        ponerModo(radios[j].dataset.modo); radios[j].focus();
      });
    });
    document.querySelectorAll('.sugerencias .chip').forEach((c) => c.addEventListener('click', () => {
      const t = $('#i-texto');
      t.value = c.textContent.trim(); ajustarAlto(); t.focus();
      t.setSelectionRange(t.value.length, t.value.length);
    }));

    // Copiar: código en línea (tocar o Enter), bloque de código y respuesta completa.
    const lista = $('#lista');
    lista.addEventListener('click', (ev) => {
      const t = ev.target;
      const bloque = t.closest('.copiar-bloque');
      if (bloque) { copiar(bloque.closest('.bloque').querySelector('pre').textContent, 'Código copiado'); return; }
      const resp = t.closest('.copiar-resp');
      if (resp) { copiar(resp.closest('.ficha').textoRespuesta || '', 'Respuesta copiada'); return; }
      const c = t.closest('.doc code');
      if (c && !c.closest('pre')) copiar(c.textContent, 'Copiado');
    });
    lista.addEventListener('keydown', (ev) => {
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.doc code[role="button"]')) { ev.preventDefault(); copiar(ev.target.textContent, 'Copiado'); }
    });

    // Opciones: lista de botones (sin role=menu). Se cierra con Esc, al tocar fuera o al salir el foco.
    const menu = $('#menu'), bm = $('#b-menu');
    const cerrarMenu = () => { menu.hidden = true; bm.setAttribute('aria-expanded', 'false'); };
    bm.addEventListener('click', () => { const ab = menu.hidden; menu.hidden = !ab; bm.setAttribute('aria-expanded', String(ab)); if (ab) menu.querySelector('button').focus(); });
    document.addEventListener('click', (ev) => { if (!menu.hidden && !menu.contains(ev.target) && !bm.contains(ev.target)) cerrarMenu(); });
    menu.addEventListener('focusout', (ev) => { if (ev.relatedTarget && !menu.contains(ev.relatedTarget) && ev.relatedTarget !== bm) cerrarMenu(); });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !menu.hidden) { cerrarMenu(); bm.focus(); } });

    const confirmarBorrado = async () => { if (!borrado) return; clearTimeout(borrado.t); borrado = null; await guardarHist(); };
    $('#b-borrar-hist').addEventListener('click', async () => {
      cerrarMenu(); bm.focus();
      await confirmarBorrado();
      borrado = { previo: hist, t: setTimeout(confirmarBorrado, 8000) };
      hist = []; pintar();
      anunciar('Historial borrado. Puedes deshacerlo durante unos segundos.');
      aviso('Historial borrado', {
        ms: 8000,
        deshacer: async () => {
          if (!borrado) return;
          clearTimeout(borrado.t);
          hist = borrado.previo.concat(hist); borrado = null;
          await guardarHist(); pintar({ forzar: true });
          anunciar('Historial recuperado.');
        },
      });
    });
    const olvidar = async () => {
      clearTimeout(temporizador); clearInterval(reloj);
      if (borrado) { clearTimeout(borrado.t); borrado = null; }
      await borrarTodo(); conf = null; hist = []; desde = 0;
      nodos.forEach((n) => n.el.remove()); nodos = new Map();
      ver('v-bienvenida');
    };
    $('#b-desconectar').addEventListener('click', async () => {
      cerrarMenu();
      const si = await confirmar({
        titulo: '¿Desconectar este celular?',
        texto: 'Este celular olvidará la conexión; para invalidarla también en tu PC, desconéctalo en la consola.',
        texto2: 'Se borran de este celular la conexión y el historial.',
        si: 'Desconectar', peligro: true,
      });
      if (si) await olvidar(); else bm.focus();
    });
    $('#b-olvidar').addEventListener('click', olvidar);

    document.addEventListener('visibilitychange', () => { if (!document.hidden && conf) { estadoCada = 0; pintar(); programar(0); } });
    addEventListener('online', () => { if (conf) { reenviar().then(() => programar(0), () => programar(0)); } });
    addEventListener('offline', () => { if (conf && !$('#v-chat').hidden) { sinRed = true; pintarEstado(); mostrarRed('Sin conexión a internet. Reintento cuando vuelva.'); } });
  }

  // ── arranque ────────────────────────────────────────────────────────────
  async function iniciar() {
    if (!window.crypto || !crypto.subtle || !window.indexedDB) {
      ver('v-bienvenida');
      $('#bienvenida-intro').textContent = 'Este navegador no tiene lo necesario para cifrar. Ábrelo en Chrome, Safari o Firefox actualizados.';
      $('#f-enlace').hidden = true;
      return;
    }
    conectarEventos();
    const delEnlace = leerEnlace();
    try { conf = await leer('conf'); const h = await leer('hist'); if (h) { hist = h.hist || []; desde = h.desde || 0; ultimoDato = h.ultimo || null; } } catch (_) { conf = null; }
    if (delEnlace) {
      if (conf && conf.clave) {
        ver('v-carga');
        const si = await confirmar({
          titulo: 'Este celular ya está conectado',
          texto: '¿Conectarlo con el enlace nuevo? Se borra su historial.',
          si: 'Conectar con el nuevo',
        });
        if (!si) { history.replaceState(null, '', location.pathname); abrirChat(); return; }
      }
      irAEmparejar(delEnlace); return;
    }
    if (conf && conf.clave) abrirChat(); else ver('v-bienvenida');
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Versión nueva sin F5: al volver a la app se pregunta por un sw.js nuevo (sin caché HTTP); cuando el nuevo toma
    // el control, la página se recarga sola, salvo que haya texto a medio escribir (entonces espera a que se envíe
    // o a que la app pase a segundo plano). Sin esto, la app instalada siguió con el código viejo y pintó
    // «[object Object]» en las fuentes cuando el PC empezó a mandarlas con fecha.
    const habiaControl = !!navigator.serviceWorker.controller;
    let recargar = false;
    const escribiendo = () => [...document.querySelectorAll('textarea, input[type="text"]')].some((e) => e.value && e.value.trim());
    const intentarRecargar = () => { if (recargar && !escribiendo()) { recargar = false; location.reload(); } };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (habiaControl) { recargar = true; intentarRecargar(); } });
    addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => { /* sin red */ });
        else intentarRecargar();
      });
      setInterval(() => { reg.update().catch(() => { /* sin red */ }); intentarRecargar(); }, 5 * 60 * 1000);
    }).catch(() => { /* sin modo instalable */ }));
  }
  iniciar();
})();
