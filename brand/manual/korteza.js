/* KORTEZA · korteza.js — sin dependencias.
   Tema (localStorage + prefers-color-scheme), íconos, tabs, toast, modal, copiar HEX,
   menú lateral con resaltado de sección, snippets copiables, escalas y contraste WCAG. */
(function () {
  'use strict';
  var KZ = window.KZ = {};
  var root = document.documentElement;
  var STORE = 'kz-theme';

  /* ---------- Errores visibles (para verificar capturas sin consola) ---------- */
  window.addEventListener('error', function (e) {
    var show = function () {
      var bar = document.createElement('div');
      bar.className = 'kz-errlog';
      bar.textContent = 'Error JS: ' + e.message + ' (' + (e.filename || '').split('/').pop() + ':' + e.lineno + ')';
      document.body.appendChild(bar);
    };
    document.body ? show() : document.addEventListener('DOMContentLoaded', show);
  });

  /* ---------- Tema: ?theme= > localStorage > sistema. Se aplica antes de pintar ---------- */
  function storedTheme() { try { return localStorage.getItem(STORE); } catch (e) { return null; } }
  function systemTheme() { return window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'; }
  var param = (location.search.match(/[?&]theme=(dark|light)/) || [])[1];
  KZ.setTheme = function (t, persist) {
    root.setAttribute('data-theme', t);
    /* Al imprimir, los márgenes de la página toman el fondo del tema (el CSS no puede leer el tema dentro de @page) */
    var pg = document.getElementById('kz-page-bg');
    if (!pg) { pg = document.createElement('style'); pg.id = 'kz-page-bg'; document.head.appendChild(pg); }
    var pc = t === 'light' ? '#55524C' : '#A8A59E';
    pg.textContent = '@page { background: ' + (t === 'light' ? '#F0EEE9' : '#000000') + '; @bottom-left { color: ' + pc + '; } @bottom-right { color: ' + pc + '; } }';
    if (persist) { try { localStorage.setItem(STORE, t); } catch (e) { /* file:// sin almacenamiento */ } }
    document.querySelectorAll('[data-kz-theme-toggle]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(t === 'light'));
      b.setAttribute('aria-label', t === 'light' ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro');
      var use = b.querySelector('use'); if (use) use.setAttribute('href', t === 'light' ? '#kz-i-moon' : '#kz-i-sun');
    });
    document.dispatchEvent(new CustomEvent('kz:theme', { detail: t }));
  };
  KZ.getTheme = function () { return root.getAttribute('data-theme') || 'dark'; };
  KZ.setTheme(param || storedTheme() || systemTheme(), false);
  if (window.matchMedia) {
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', function (e) {
      if (!storedTheme() && !param) KZ.setTheme(e.matches ? 'light' : 'dark', false);
    });
  }

  /* ---------- Íconos lineales 24×24 (sprite inyectado) ---------- */
  var ICONS = {
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
    'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    'x-circle': '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10M18 9a8 8 0 0 1-8 8H8"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
    'chevron-right': '<path d="m9 6 6 6-6 6"/>',
    'chevron-left': '<path d="m15 6-6 6 6 6"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    memory: '<path d="M4 19.5V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14.5"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5H6.5A2.5 2.5 0 0 0 4 19.5z"/><path d="M9 7h6M9 11h4"/>',
    flag: '<path d="M4 22V4M4 4h13l-2 4 2 4H4"/>'
  };
  KZ.ICONS = ICONS;
  var MARK = 'M205 660 C196 440 370 285 555 284 C690 283 790 350 830 450 C880 590 800 760 625 800 C455 840 300 760 292 630 C285 515 385 438 478 440 C575 442 640 525 602 612 L582 646';
  function injectSprite() {
    var s = '<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false">';
    Object.keys(ICONS).forEach(function (k) { s += '<symbol id="kz-i-' + k + '" viewBox="0 0 24 24">' + ICONS[k] + '</symbol>'; });
    /* Isotipo que sigue al tema: órbita en --kz-c-mark-orbit (degradado de dos cianes cercanos, 135°) y núcleo en --kz-c-mark-dot */
    var grad = function (id, c) { return '<linearGradient id="' + id + '" x1="180" y1="260" x2="860" y2="840" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient>'; };
    s += '<defs>' + grad('kz-mark-og', ['#2DDCEB', '#12B3C4']) + grad('kz-mark-og-light', ['#0B6C77', '#085A63']) + '</defs>';
    s += '<symbol id="kz-mark" viewBox="0 0 1024 1024"><path d="' + MARK + '" fill="none" stroke-width="88" stroke-linecap="round" stroke-linejoin="round" style="stroke:var(--kz-c-mark-orbit,url(#kz-mark-og))"/>' +
      /* Anillo de 16 unidades en el color del fondo: separa el núcleo de la órbita sin depender del contraste entre los dos */
      '<circle cx="727" cy="345" r="78" style="fill:var(--kz-c-mark-gap,var(--kz-c-bg,#000))"/>' +
      '<circle cx="727" cy="345" r="62" style="fill:var(--kz-c-mark-dot,#F0EEE9)"/></symbol>';
    document.body.insertAdjacentHTML('afterbegin', s + '</svg>');
  }
  KZ.icon = function (name, cls) { return '<svg class="kz-icon' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#kz-i-' + name + '"/></svg>'; };

  /* ---------- Toast ---------- */
  KZ.toast = function (msg, type) {
    var region = document.querySelector('.kz-toast-region');
    if (!region) { region = document.createElement('div'); region.className = 'kz-toast-region'; region.setAttribute('aria-live', 'polite'); document.body.appendChild(region); }
    var ic = { success: 'check-circle', info: 'info', warning: 'alert', critical: 'x-circle' }[type || 'success'];
    var t = document.createElement('div');
    t.className = 'kz-toast kz-toast--' + (type || 'success');
    t.setAttribute('role', type === 'critical' ? 'alert' : 'status');
    t.innerHTML = KZ.icon(ic) + '<span class="kz-toast__msg"></span><button class="kz-alert__close" type="button" aria-label="Cerrar aviso">' + KZ.icon('x', 'kz-icon--s') + '</button>';
    t.querySelector('.kz-toast__msg').textContent = msg;
    var close = function () { t.classList.add('is-leaving'); setTimeout(function () { t.remove(); }, 220); };
    t.querySelector('button').addEventListener('click', close);
    region.appendChild(t);
    setTimeout(close, 3600);
    return t;
  };

  /* ---------- Copiar al portapapeles ---------- */
  KZ.copy = function (text, label) {
    var done = function () { KZ.toast((label || 'Copiado') + ': ' + (text.length > 40 ? text.slice(0, 40) + '…' : text)); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    } else { fallback(); }
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { KZ.toast('No se pudo copiar; selecciónalo a mano', 'warning'); }
      ta.remove();
    }
  };

  /* ---------- Modal ---------- */
  var lastFocus = null;
  KZ.openModal = function (id) {
    var m = document.getElementById(id); if (!m) return;
    lastFocus = document.activeElement;
    m.hidden = false; document.body.classList.add('kz-has-modal');
    var f = m.querySelector('[data-kz-autofocus], button, [href], input'); if (f) f.focus();
  };
  KZ.closeModal = function (m) {
    if (typeof m === 'string') m = document.getElementById(m);
    if (!m) return; m.hidden = true; document.body.classList.remove('kz-has-modal');
    if (lastFocus) lastFocus.focus();
  };
  function trapFocus(e) {
    var m = document.querySelector('.kz-modal:not([hidden]):not(.kz-modal--inline)'); if (!m) return;
    if (e.key === 'Escape') { KZ.closeModal(m); return; }
    if (e.key !== 'Tab') return;
    var f = m.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select, textarea');
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
    else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
  }

  /* ---------- Tabs (con flechas) ---------- */
  function initTabs(el) {
    var tabs = [].slice.call(el.querySelectorAll('[role="tab"]'));
    var select = function (tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
        var p = document.getElementById(t.getAttribute('aria-controls')); if (p) p.hidden = !on;
      });
      if (focus) tab.focus();
    };
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t); });
      t.addEventListener('keydown', function (e) {
        var n = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (e.key === 'Home') { select(tabs[0], true); e.preventDefault(); }
        if (e.key === 'End') { select(tabs[tabs.length - 1], true); e.preventDefault(); }
        if (n) { select(tabs[(i + n + tabs.length) % tabs.length], true); e.preventDefault(); }
      });
    });
  }

  /* ---------- Menú lateral + resaltado de sección ---------- */
  function initNav() {
    var nav = document.querySelector('.kz-doc-nav'); if (!nav) return;
    var scrim = document.querySelector('.kz-doc-scrim');
    var btn = document.querySelector('.kz-doc-menu-btn');
    var open = function (on) {
      nav.classList.toggle('is-open', on); if (scrim) scrim.hidden = !on;
      if (btn) btn.setAttribute('aria-expanded', String(on));
      if (on) { var a = nav.querySelector('a'); if (a) a.focus(); }
    };
    if (btn) btn.addEventListener('click', function () { open(!nav.classList.contains('is-open')); });
    if (scrim) scrim.addEventListener('click', function () { open(false); });
    nav.querySelectorAll('[data-kz-nav-close]').forEach(function (b) { b.addEventListener('click', function () { open(false); }); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a') && window.innerWidth < 1100) open(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('is-open')) { open(false); if (btn) btn.focus(); } });

    var links = [].slice.call(nav.querySelectorAll('a[href^="#"]'));
    var map = {};
    links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    if (!('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && map[en.target.id]) {
          links.forEach(function (a) { a.classList.remove('is-active'); a.removeAttribute('aria-current'); });
          map[en.target.id].classList.add('is-active'); map[en.target.id].setAttribute('aria-current', 'true');
        }
      });
    }, { rootMargin: '-30% 0px -60% 0px' });
    Object.keys(map).forEach(function (id) { var s = document.getElementById(id); if (s) io.observe(s); });
  }

  /* ---------- Snippets: cada [data-kz-src] genera su código HTML copiable ---------- */
  function escapeHtml(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function dedent(s) {
    var lines = s.replace(/^\n+|\s+$/g, '').split('\n');
    var min = Infinity;
    lines.forEach(function (l) { if (l.trim()) { var m = l.match(/^ */)[0].length; if (m < min) min = m; } });
    return lines.map(function (l) { return l.slice(min === Infinity ? 0 : min); }).join('\n');
  }
  function initSnippets() {
    document.querySelectorAll('.kz-demo').forEach(function (demo) {
      var srcs = demo.querySelectorAll('[data-kz-src]'); if (!srcs.length) return;
      /* La red neuronal ya dibujada no va al snippet: se copia el <svg data-kz-red> vacío */
      var code = [].map.call(srcs, function (el) {
        var c = el.cloneNode(true);
        c.querySelectorAll('svg[data-kz-red]').forEach(function (r) { r.innerHTML = ''; r.removeAttribute('data-kz-red-ok'); });
        return dedent(c.innerHTML);
      }).join('\n\n')
        .replace(/ data-kz-(?!red=)[a-z-]+="[^"]*"/g, '').replace(/ data-kz-red=""/g, ' data-kz-red').replace(/ is-(hover|pressed|focus)/g, '');
      var d = document.createElement('details'); d.className = 'kz-code';
      d.innerHTML = '<summary>' + KZ.icon('chevron-right', 'kz-icon--s') + 'Ver código HTML</summary>' +
        '<button type="button" class="kz-btn kz-btn--secondary kz-btn--s kz-code__copy">' + KZ.icon('copy') + 'Copiar</button>' +
        '<pre><code>' + escapeHtml(code) + '</code></pre>';
      d.querySelector('.kz-code__copy').addEventListener('click', function () { KZ.copy(code, 'HTML copiado'); });
      demo.appendChild(d);
    });
  }

  /* ---------- Contraste WCAG ---------- */
  function hexToRgb(h) {
    h = h.trim();
    if (h.indexOf('rgb') === 0) { var p = h.match(/[\d.]+/g).map(Number); return p.slice(0, 3); }
    if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); });
  }
  function lum(rgb) {
    var c = rgb.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  KZ.contrast = function (a, b) { var l1 = lum(hexToRgb(a)), l2 = lum(hexToRgb(b)); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  KZ.readableOn = function (bg) { return KZ.contrast(bg, '#000000') >= KZ.contrast(bg, '#FFFFFF') ? '#000000' : '#FFFFFF'; };
  function cssVar(name, el) { return getComputedStyle(el || root).getPropertyValue(name).trim(); }
  KZ.cssVar = cssVar;

  function renderContrast(table) {
    var pairs = JSON.parse(table.getAttribute('data-kz-contrast'));
    var body = table.querySelector('tbody'); body.innerHTML = '';
    pairs.forEach(function (p) {
      var fg = cssVar(p[0]), bg = cssVar(p[1]);
      if (!fg || !bg) return;
      var r = KZ.contrast(fg, bg), aa = r >= 4.5, aaL = r >= 3, aaa = r >= 7;
      var tr = document.createElement('tr');
      tr.innerHTML = '<td><span class="kz-contrast-sample" style="background:' + bg + ';color:' + fg + '">Aa 123</span></td>' +
        '<td class="kz-mono kz-mono--s">' + p[0] + '<br><span class="kz-muted">sobre ' + p[1] + '</span></td>' +
        '<td class="kz-mono">' + r.toFixed(2) + ':1</td>' +
        '<td>' + tag(aa, p[2] === 'ui' ? 'n/a' : null) + '</td><td>' + tag(aaL) + '</td><td>' + tag(aaa) + '</td>';
      body.appendChild(tr);
    });
    function tag(ok, na) { return na ? '<span class="kz-tag kz-tag--neutral">' + na + '</span>' : '<span class="kz-tag ' + (ok ? 'kz-tag--vigente">Pasa' : 'kz-tag--vencido">No pasa') + '</span>'; }
  }

  /* ---------- Escalas 50-900 (leídas de korteza.css) ---------- */
  function renderScales(box) {
    var names = box.getAttribute('data-kz-scales').split(',');
    var steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
    var labels = { cyan: 'Cian, el color de actividad', neutral: 'Neutral, desde Cloud Dancer',success: 'Éxito (success)', warning: 'Aviso (warning)', critical: 'Crítico (critical)', info: 'Información (info)' };
    box.innerHTML = names.map(function (n) {
      return '<div class="kz-print-keep"><div class="kz-scale__label"><span class="kz-scale__name">' + (labels[n] || n) + '</span><span class="kz-scale__desc">' + (n === 'neutral' ? 'El paso 100 es Cloud Dancer; 400 y 700, los secundarios' : 'El paso 400 es el del tema oscuro y el 700, el del claro') + '</span></div><div class="kz-scale">' +
        steps.map(function (s) {
          var hex = cssVar('--kz-' + n + '-' + s).toUpperCase(), fg = KZ.readableOn(hex);
          return '<button type="button" class="kz-scale__step' + ((n === 'neutral' ? (s === 100 || s === 400 || s === 700) : (s === 400 || s === 700)) ? ' is-base' : '') + '" style="background:' + hex + ';color:' + fg + '" data-kz-copy="' + hex + '" aria-label="' + n + ' ' + s + ' ' + hex + ', copiar"><span>' + s + '</span><span>' + hex + '</span></button>';
        }).join('') + '</div></div>';
    }).join('');
  }

  /* ---------- Semánticos: oscuro vs claro lado a lado ---------- */
  function renderSemantic(box) {
    var names = box.getAttribute('data-kz-semantic').split(',');
    var cols = ['dark', 'light'].map(function (t) {
      var probe = document.createElement('div'); probe.setAttribute('data-theme', t); probe.style.display = 'none'; document.body.appendChild(probe);
      var rows = names.map(function (n) {
        var v = cssVar('--kz-c-' + n, probe).toUpperCase();
        return '<div class="kz-semantic__row"><i style="background:' + v + '"></i><span>--kz-c-' + n + '</span><span>' + v.replace(/\s/g, '') + '</span></div>';
      }).join('');
      probe.remove();
      var bg = t === 'dark' ? '#000000' : '#F0EEE9', fg = t === 'dark' ? '#F0EEE9' : '#121212';
      return '<div class="kz-semantic__col" data-theme="' + t + '" style="background:' + bg + ';color:' + fg + '"><h3 class="kz-semantic__title">Tema ' + (t === 'dark' ? 'oscuro' : 'claro') + '</h3>' + rows + '</div>';
    });
    box.innerHTML = cols.join('');
  }

  /* ---------- Iframes escalados (banner 1344×756) ---------- */
  function fitFrames() {
    document.querySelectorAll('[data-kz-scale]').forEach(function (w) {
      var f = w.querySelector('iframe'); if (!f) return;
      var bw = +w.getAttribute('data-w') || 1344, bh = +w.getAttribute('data-h') || 756;
      var s = w.clientWidth / bw;
      f.style.width = bw + 'px'; f.style.height = bh + 'px'; f.style.transform = 'scale(' + s + ')';
      w.style.height = Math.round(bh * s) + 'px';
    });
  }

  /* ---------- Arranque ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    injectSprite();
    KZ.setTheme(KZ.getTheme(), false);
    document.querySelectorAll('[data-kz-tabs]').forEach(initTabs);
    initNav();
    initSnippets();
    var rerender = function () {
      document.querySelectorAll('[data-kz-contrast]').forEach(renderContrast);
      document.querySelectorAll('[data-kz-scales]').forEach(renderScales);
    };
    rerender();
    document.querySelectorAll('[data-kz-semantic]').forEach(renderSemantic);
    document.querySelectorAll('[data-kz-iconset]').forEach(function (box) {
      var only = box.getAttribute('data-kz-iconset');
      var keys = only ? only.split(',') : Object.keys(ICONS);
      box.innerHTML = keys.map(function (k) {
        return '<button type="button" class="kz-iconset__item" data-kz-copy=\'<svg class="kz-icon" aria-hidden="true"><use href="#kz-i-' + k + '"/></svg>\' aria-label="Copiar ícono ' + k + '">' + KZ.icon(k) + '<span>' + k + '</span></button>';
      }).join('');
    });
    document.addEventListener('kz:theme', rerender);
    fitFrames(); window.addEventListener('resize', fitFrames);
    window.addEventListener('beforeprint', fitFrames);

    document.addEventListener('click', function (e) {
      var t;
      if ((t = e.target.closest('[data-kz-header-menu]'))) {
        /* Encabezado de la consola en celular: el botón de menú abre y cierra la lista de destinos */
        var hd = t.closest('.kz-header'), on = !hd.classList.contains('is-open');
        hd.classList.toggle('is-open', on); t.setAttribute('aria-expanded', String(on));
      }
      else if ((t = e.target.closest('[data-kz-theme-toggle]'))) KZ.setTheme(KZ.getTheme() === 'light' ? 'dark' : 'light', true);
      else if ((t = e.target.closest('[data-kz-copy]'))) KZ.copy(t.getAttribute('data-kz-copy'), 'Copiado');
      else if ((t = e.target.closest('[data-kz-toast]'))) KZ.toast(t.getAttribute('data-kz-toast'), t.getAttribute('data-kz-toast-type') || 'success');
      else if ((t = e.target.closest('[data-kz-modal-open]'))) KZ.openModal(t.getAttribute('data-kz-modal-open'));
      else if ((t = e.target.closest('[data-kz-modal-close]'))) { var m = t.closest('.kz-modal'); if (t.hasAttribute('data-kz-confirm')) KZ.toast(t.getAttribute('data-kz-confirm'), 'success'); if (m && !m.classList.contains('kz-modal--inline')) KZ.closeModal(m); }
      else if ((t = e.target.closest('.kz-modal')) && e.target === t && !t.classList.contains('kz-modal--inline')) KZ.closeModal(t);
      else if ((t = e.target.closest('[data-kz-dismiss]'))) { var a = t.closest('.kz-alert, .kz-chip'); if (a) a.remove(); }
      else if ((t = e.target.closest('.kz-chip[aria-pressed]'))) t.setAttribute('aria-pressed', String(t.getAttribute('aria-pressed') !== 'true'));
      else if ((t = e.target.closest('[data-kz-loading]'))) {
        var label = t.innerHTML; t.classList.add('is-loading'); t.setAttribute('aria-busy', 'true');
        t.innerHTML = '<span class="kz-spinner" aria-hidden="true"></span>' + t.getAttribute('data-kz-loading');
        setTimeout(function () { t.classList.remove('is-loading'); t.removeAttribute('aria-busy'); t.innerHTML = label; }, 1800);
      }
      else if ((t = e.target.closest('.kz-pagination__btn[data-page]'))) {
        var pg = t.closest('.kz-pagination');
        pg.querySelectorAll('[data-page]').forEach(function (b) { b.removeAttribute('aria-current'); });
        t.setAttribute('aria-current', 'page');
      }
    });
    document.addEventListener('keydown', trapFocus);

    /* ?check=1: deja en <body data-kz-check> el desborde horizontal y los errores (para verificar sin consola) */
    if (/[?&]check=1/.test(location.search)) {
      var errs = [];
      window.addEventListener('error', function (e) { errs.push(e.message); });
      setTimeout(function () {
        var vw = document.documentElement.clientWidth, over = [];
        var clipped = function (el) {
          for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            var ox = getComputedStyle(p).overflowX; if (ox === 'auto' || ox === 'hidden' || ox === 'scroll') return true;
          }
          return false;
        };
        document.querySelectorAll('body *').forEach(function (el) {
          if (el.closest('.kz-doc-nav, svg, .kz-toast-region')) return;
          var r = el.getBoundingClientRect();
          if (r.width && r.right > vw + 1 && !clipped(el)) over.push((el.className && el.className.baseVal === undefined ? el.className : el.tagName) + '@' + Math.round(r.right));
        });
        document.body.setAttribute('data-kz-check', JSON.stringify({ vw: vw, scrollW: document.documentElement.scrollWidth, over: over.slice(0, 15), errors: errs }));
      }, 1200);
    }
  });
})();
