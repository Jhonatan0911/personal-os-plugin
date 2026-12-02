/*
 * Personal OS · Mi cerebro (celular). Página estática: no guarda nada en el servidor que la sirve.
 *
 * Emparejamiento: el enlace del PC trae en el fragmento (#emparejar=…, nunca viaja al servidor) la URL y la clave
 * publicable de Supabase, la llave pública del PC, el esquema y un código de un solo uso. El celular crea su par
 * ECDH P-256 (privada no exportable), deriva la clave AES-256-GCM con HKDF (sal «personal-os-movil-v1», info = id del
 * dispositivo) y la guarda en IndexedDB como CryptoKey no exportable. El token del dispositivo solo viaja a Supabase,
 * que guarda su hash. Ver scripts/lib/movil-cifrado.js en el plugin: este archivo es su pareja en el navegador.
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
  async function kv(modo, fn) {
    const db = await abrir();
    return new Promise((ok, mal) => {
      const tx = db.transaction(ST, modo);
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
  let hist = [];            // [{ id, dir:'yo'|'el', tipo, texto, fuentes, tarde, ts, estado, responde_a }]
  let desde = 0;
  let modo = 'pregunta';
  let pc = { visto: null, conectado: null };
  let temporizador = null, estadoCada = 0;

  // ── Supabase ────────────────────────────────────────────────────────────
  class NoAutorizado extends Error {}
  async function rpc(nombre, args, c = conf) {
    const r = await fetch(`${c.u}/rest/v1/rpc/${c.e}_movil_${nombre}`, {
      method: 'POST', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { apikey: c.k, Authorization: `Bearer ${c.k}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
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

  // Markdown mínimo y seguro: se escapa todo y solo se reconocen negrita, código y listas.
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function enLinea(s) {
    return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  }
  function md(texto) {
    const out = []; let lista = null;
    for (const l of String(texto || '').split(/\r?\n/)) {
      const li = /^\s*[-*•]\s+(.*)$/.exec(l);
      if (li) { if (!lista) { lista = []; } lista.push(`<li>${enLinea(li[1])}</li>`); continue; }
      if (lista) { out.push(`<ul>${lista.join('')}</ul>`); lista = null; }
      if (l.trim()) out.push(`<p>${enLinea(l.replace(/^#+\s*/, ''))}</p>`);
    }
    if (lista) out.push(`<ul>${lista.join('')}</ul>`);
    return out.join('');
  }
  const hora = (iso) => { try { return new Date(iso).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } };

  function pintar() {
    const caja = $('#mensajes');
    caja.querySelectorAll('.msg, .esperando').forEach((n) => n.remove());
    $('#vacio').hidden = hist.length > 0;
    for (const m of hist) {
      const d = document.createElement('div');
      if (m.dir === 'yo') {
        d.className = `msg yo${m.tipo === 'nota' ? ' nota' : ''}`;
        d.innerHTML = `${m.tipo === 'nota' ? '<span class="etq">Nota</span>' : ''}${esc(m.texto)}<span class="meta">${hora(m.ts)}${m.estado === 'error' ? ' · no se procesó' : ''}</span>`;
      } else {
        d.className = `msg el${m.tipo === 'error' ? ' error' : ''}`;
        const fuentes = (m.fuentes || []).length ? `<div class="fuentes"><b>Según tus notas:</b> ${m.fuentes.map(esc).join(' · ')}</div>` : '';
        d.innerHTML = `${m.tarde ? '<span class="tarde">Respondida tarde: tu PC estaba apagado</span>' : ''}${md(m.texto)}${fuentes}<span class="meta">${hora(m.ts)}</span>`;
      }
      caja.appendChild(d);
    }
    const pendientes = hist.filter((m) => m.dir === 'yo' && (m.estado === 'pendiente' || m.estado === 'procesando'));
    if (pendientes.length) {
      const e = document.createElement('div');
      e.className = 'esperando';
      const txt = pc.conectado === false ? 'En cola: se responde cuando tu PC vuelva a conectarse.'
        : pendientes.some((m) => m.estado === 'procesando') ? 'Tu PC está buscando en tu cerebro…' : 'Enviada a tu PC…';
      e.innerHTML = `<span class="puntos" aria-hidden="true"><i></i><i></i><i></i></span><span>${txt}</span>`;
      caja.appendChild(e);
    }
    caja.scrollTop = caja.scrollHeight;
  }

  function pintarEstado() {
    const e = $('#estado-pc'), t = e.querySelector('.txt');
    e.classList.toggle('on', pc.conectado === true); e.classList.toggle('off', pc.conectado === false);
    if (pc.conectado === true) t.textContent = 'Tu PC está conectado';
    else if (pc.conectado === false && pc.visto) {
      const f = new Date(pc.visto), hoy = new Date();
      const cuando = f.toDateString() === hoy.toDateString() ? `hoy ${hora(pc.visto)}` : f.toLocaleDateString('es', { day: 'numeric', month: 'short' }) + ` ${hora(pc.visto)}`;
      t.textContent = `Tu PC está apagado · visto ${cuando}`;
    } else if (pc.conectado === false) t.textContent = 'Tu PC todavía no se ha conectado';
    else t.textContent = 'Revisando tu PC…';
  }

  // ── sincronizar con el buzón ────────────────────────────────────────────
  async function guardarHist() { await escribir('hist', { hist: hist.slice(-300), desde }); }

  async function traer() {
    const filas = (await rpc('recibir', { p_dispositivo: conf.id, p_token: conf.token, p_desde: desde })) || [];
    let cambio = false;
    for (const f of filas) {
      if (f.direccion === 'entrada') {
        const mio = hist.find((m) => m.dir === 'yo' && m.id === f.id);
        if (mio && mio.estado !== f.estado) { mio.estado = f.estado; cambio = true; }
      } else if (!hist.some((m) => m.dir === 'el' && m.id === f.id)) {
        let cuerpo;
        try { cuerpo = await descifrar(f.nonce, f.cifrado, 'salida'); } catch (_) { cuerpo = { t: 'error', texto: 'Llegó una respuesta que este celular no pudo descifrar.' }; }
        hist.push({ id: f.id, dir: 'el', tipo: cuerpo.t, texto: cuerpo.texto, fuentes: cuerpo.fuentes || [], tarde: !!cuerpo.tarde, ts: cuerpo.ts || f.creado, responde_a: f.responde_a });
        const preg = hist.find((m) => m.dir === 'yo' && m.id === f.responde_a);
        if (preg && preg.estado !== 'error') preg.estado = 'listo';
        cambio = true;
      }
      if (f.id > desde && (f.direccion === 'salida' || f.estado === 'listo' || f.estado === 'error')) desde = f.id;
    }
    if (cambio) { hist.sort((a, b) => a.id - b.id); await guardarHist(); pintar(); }
  }

  async function revisarPc() {
    try {
      const r = await rpc('estado', { p_dispositivo: conf.id, p_token: conf.token });
      pc.visto = r && r.pc_visto;
      pc.conectado = !!(pc.visto && Date.now() - Date.parse(pc.visto) < 150000);
    } catch (e) { if (e instanceof NoAutorizado) throw e; }
    pintarEstado();
  }

  function programar(ms) {
    clearTimeout(temporizador);
    temporizador = setTimeout(ciclo, ms);
  }
  async function ciclo() {
    if (!conf || document.hidden) return;
    try {
      if (Date.now() - estadoCada > 30000) { estadoCada = Date.now(); await revisarPc(); }
      await traer();
      $('#e-enviar').hidden = true;
    } catch (e) {
      if (e instanceof NoAutorizado) { clearTimeout(temporizador); ver('v-revocado'); return; }
      mostrarError('#e-enviar', navigator.onLine ? 'No pude hablar con el buzón. Reintento en unos segundos.' : 'Sin conexión a internet.');
    }
    const espera = hist.some((m) => m.dir === 'yo' && (m.estado === 'pendiente' || m.estado === 'procesando'));
    programar(espera ? 3000 : 20000);
  }

  function mostrarError(sel, txt) { const e = $(sel); e.textContent = txt; e.hidden = false; }

  // ── acciones ────────────────────────────────────────────────────────────
  async function enviar(texto) {
    texto = texto.trim();
    if (!texto) return;
    const b = $('#b-enviar'); b.disabled = true;
    try {
      const c = await cifrar({ t: modo, texto, ts: new Date().toISOString() });
      const id = await rpc('enviar', { p_dispositivo: conf.id, p_token: conf.token, p_nonce: c.nonce, p_cifrado: c.cifrado });
      hist.push({ id: Number(id), dir: 'yo', tipo: modo, texto, ts: new Date().toISOString(), estado: 'pendiente' });
      await guardarHist();
      $('#i-texto').value = ''; ajustarAlto();
      $('#e-enviar').hidden = true;
      pintar(); programar(2500);
    } catch (e) {
      if (e instanceof NoAutorizado) { ver('v-revocado'); return; }
      mostrarError('#e-enviar', /demasiados/i.test(e.message) ? 'Enviaste muchos mensajes seguidos. Espera unos minutos.' : 'No se pudo enviar. Revisa tu conexión e intenta de nuevo.');
    } finally { b.disabled = false; }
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
    hist = []; desde = 0; await guardarHist();
  }

  function leerEnlace() {
    const m = /^#emparejar=([A-Za-z0-9_-]+)$/.exec(location.hash);
    if (!m) return null;
    try {
      const d = JSON.parse(dec.decode(deB64url(m[1])));
      if (d.v !== 1 || !/^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(d.u) || !d.k || !d.p || !/^cerebro(_[a-z0-9_]{1,40})?$/.test(d.e) || !d.c) return null;
      return d;
    } catch (_) { return null; }
  }

  function ajustarAlto() { const t = $('#i-texto'); t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, window.innerHeight * 0.4)}px`; }

  function abrirChat() {
    ver('v-chat');
    $('#menu-info').textContent = `«${conf.nombre}» · conectado desde ${new Date(conf.creado).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    pintarEstado(); pintar();
    estadoCada = 0; programar(0);
  }

  // ── eventos ─────────────────────────────────────────────────────────────
  function conectarEventos(enlace) {
    $('#f-emparejar').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = $('#b-emparejar'); b.disabled = true; b.textContent = 'Conectando…';
      $('#e-emparejar').hidden = true;
      try {
        await emparejar(enlace, $('#i-nombre').value.trim().slice(0, 60) || 'Mi celular');
        history.replaceState(null, '', location.pathname);   // el código ya se usó: fuera de la barra y del historial
        abrirChat();
      } catch (e) {
        mostrarError('#e-emparejar', /inválido o vencido/i.test(e.message)
          ? 'Este enlace ya se usó o venció. Genera uno nuevo en la consola de tu PC.' : `No se pudo conectar: ${e.message}`);
      } finally { b.disabled = false; b.textContent = 'Conectar'; }
    });

    $('#f-enviar').addEventListener('submit', (ev) => { ev.preventDefault(); enviar($('#i-texto').value); });
    $('#i-texto').addEventListener('input', ajustarAlto);
    $('#i-texto').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && matchMedia('(pointer: fine)').matches) { ev.preventDefault(); enviar($('#i-texto').value); }
    });
    document.querySelectorAll('.modo button').forEach((b) => b.addEventListener('click', () => {
      modo = b.dataset.modo;
      document.querySelectorAll('.modo button').forEach((x) => { const on = x === b; x.classList.toggle('activo', on); x.setAttribute('aria-checked', String(on)); });
      $('#i-texto').placeholder = modo === 'nota' ? 'Escribe una nota para tu cerebro…' : 'Pregúntale a tu cerebro…';
      $('label[for="i-texto"]').textContent = modo === 'nota' ? 'Tu nota' : 'Tu pregunta';
      $('#i-texto').focus();
    }));
    document.querySelectorAll('.sugerencias .chip').forEach((c) => c.addEventListener('click', () => { $('#i-texto').value = c.textContent; ajustarAlto(); $('#i-texto').focus(); }));

    const menu = $('#menu'), bm = $('#b-menu');
    const cerrarMenu = () => { menu.hidden = true; bm.setAttribute('aria-expanded', 'false'); };
    bm.addEventListener('click', () => { const abrir = menu.hidden; menu.hidden = !abrir; bm.setAttribute('aria-expanded', String(abrir)); if (abrir) menu.querySelector('button').focus(); });
    document.addEventListener('click', (ev) => { if (!menu.hidden && !menu.contains(ev.target) && !bm.contains(ev.target)) cerrarMenu(); });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !menu.hidden) { cerrarMenu(); bm.focus(); } });
    $('#b-borrar-hist').addEventListener('click', async () => {
      cerrarMenu();
      if (!confirm('¿Borrar el historial de conversaciones de este celular? Las notas que ya llegaron a tu PC se quedan allá.')) return;
      hist = []; await guardarHist(); pintar();
    });
    const olvidar = async () => { clearTimeout(temporizador); await borrarTodo(); conf = null; hist = []; desde = 0; ver('v-bienvenida'); };
    $('#b-desconectar').addEventListener('click', async () => {
      cerrarMenu();
      if (!confirm('¿Desconectar este celular? Se borran su llave y su historial. Para revocarlo también en el buzón, hazlo desde la consola de tu PC.')) return;
      await olvidar();
    });
    $('#b-olvidar').addEventListener('click', olvidar);

    document.addEventListener('visibilitychange', () => { if (!document.hidden && conf) { estadoCada = 0; programar(0); } });
    addEventListener('online', () => { if (conf) programar(0); });
  }

  // ── arranque ────────────────────────────────────────────────────────────
  async function iniciar() {
    if (!window.crypto || !crypto.subtle || !window.indexedDB) {
      ver('v-bienvenida');
      document.querySelector('#v-bienvenida p').textContent = 'Este navegador no tiene lo necesario para cifrar. Ábrelo en Chrome, Safari o Firefox actualizados.';
      return;
    }
    const enlace = leerEnlace();
    conectarEventos(enlace);
    try { conf = await leer('conf'); const h = await leer('hist'); if (h) { hist = h.hist || []; desde = h.desde || 0; } } catch (_) { conf = null; }
    if (enlace) {
      if (conf && !confirm('Este celular ya está conectado a un cerebro. ¿Conectarlo con el enlace nuevo? Se borra su historial.')) {
        history.replaceState(null, '', location.pathname); abrirChat(); return;
      }
      ver('v-emparejar'); $('#i-nombre').select(); return;
    }
    if (conf && conf.clave) abrirChat(); else ver('v-bienvenida');
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo instalable */ }));
  }
  iniciar();
})();
