/* KORTEZA · red-neuronal.js — motivo de fondo de la marca, sin dependencias.
   Dibuja en un <svg data-kz-red> una red de neuronas determinista (semilla fija): núcleos con dendritas
   cortas ramificadas y axones en curva Bézier hacia sus vecinas, con profundidad (las lejanas, más tenues
   y finas). La estructura toma currentColor; solo lo que «se enciende» (unos pocos axones y sus sinapsis)
   va en cian, con la variable --kz-red-on. Animación sutil de pulsos que respeta prefers-reduced-motion;
   sin animación (impresión, PDF) los pulsos quedan quietos a mitad de camino.

   Atributos del <svg> (todos opcionales):
     viewBox            lienzo (por defecto 0 0 1344 756)
     data-seed          semilla entera (por defecto 7)
     data-count         número de neuronas (por defecto 36)
     data-region        «x0 y0 x1 y1» en fracciones del lienzo (por defecto «0.5 0 1 1»)
     data-fade          fracción del ancho de la región en la que la red aparece desde la izquierda (0,35)
     data-active        axones encendidos (por defecto 5)
     data-scale         multiplicador de tamaño de las neuronas (por defecto 1) */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var CSS = '@keyframes kzred-go{from{stroke-dashoffset:12}to{stroke-dashoffset:-104}}' +
    '@keyframes kzred-glow{0%,100%{opacity:.5}50%{opacity:1}}' +
    '.kzred-pulse{animation:kzred-go var(--kzred-d,4.2s) linear infinite}' +
    '.kzred-syn{animation:kzred-glow var(--kzred-d,4.2s) ease-in-out infinite}' +
    '@media (prefers-reduced-motion:reduce){.kzred-pulse,.kzred-syn{animation:none}}' +
    '@media print{.kzred-pulse,.kzred-syn{animation:none}}';

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function f(n) { return Math.round(n * 10) / 10; }
  function el(name, attrs) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  function render(svg) {
    var vb = (svg.getAttribute('viewBox') || '0 0 1344 756').split(/[\s,]+/).map(Number);
    var W = vb[2], H = vb[3];
    var R = rng(+svg.getAttribute('data-seed') || 7);
    var N = +svg.getAttribute('data-count') || 36;
    var reg = (svg.getAttribute('data-region') || '0.5 0 1 1').split(/\s+/).map(Number);
    var fade = svg.hasAttribute('data-fade') ? +svg.getAttribute('data-fade') : 0.35;
    var nActive = svg.hasAttribute('data-active') ? +svg.getAttribute('data-active') : 5;
    var scale = +svg.getAttribute('data-scale') || 1;
    var x0 = reg[0] * W, y0 = reg[1] * H, x1 = reg[2] * W, y1 = reg[3] * H, rw = x1 - x0, rh = y1 - y0;
    var unit = Math.sqrt(rw * rh / N);
    var minD = unit * 0.62;

    /* 1) Núcleos: muestreo con distancia mínima; aparecen gradualmente desde el borde izquierdo de la región */
    var somas = [], tries = 0;
    while (somas.length < N && tries < N * 80) {
      tries++;
      var x = x0 + R() * rw, y = y0 + R() * rh;
      var u = fade > 0 ? Math.min(1, (x - x0) / (rw * fade)) : 1;
      if (R() > u * u * (3 - 2 * u)) continue;
      var ok = true;
      for (var i = 0; i < somas.length; i++) {
        var dx = somas[i].x - x, dy = somas[i].y - y;
        if (dx * dx + dy * dy < minD * minD) { ok = false; break; }
      }
      if (!ok) continue;
      var z = Math.pow(R(), 1.25) * (0.45 + 0.55 * u);       /* 0 = lejos, 1 = cerca */
      somas.push({ x: x, y: y, z: z, k: (0.38 + 0.62 * z) * scale, a: 0.16 + 0.62 * z });
    }
    somas.sort(function (p, q) { return p.z - q.z; });

    /* 2) Axones: cada núcleo hacia una o dos vecinas de profundidad parecida */
    var axons = [], seen = {};
    somas.forEach(function (s, i) {
      var near = [];
      somas.forEach(function (t, j) {
        if (i === j || Math.abs(s.z - t.z) > 0.38) return;
        var d = Math.hypot(t.x - s.x, t.y - s.y);
        if (d < unit * 2.3 && d > unit * 0.5) near.push([d, j]);
      });
      near.sort(function (p, q) { return p[0] - q[0]; });
      var want = R() < 0.35 ? 2 : 1;
      for (var n = 0; n < near.length && want > 0; n++) {
        var j = near[n][1], key = Math.min(i, j) + '-' + Math.max(i, j);
        if (seen[key]) continue;
        seen[key] = 1; want--;
        axons.push({ a: s, b: somas[j], d: near[n][0], bend: (R() < 0.5 ? -1 : 1) * (0.18 + R() * 0.22) });
      }
    });

    var g = el('g', { fill: 'none', stroke: 'currentColor', 'stroke-linecap': 'round' });
    var style = el('style', {}); style.textContent = CSS;
    svg.appendChild(style);
    svg.appendChild(g);

    function axonPath(ax) {
      var A = ax.a, B = ax.b, dx = B.x - A.x, dy = B.y - A.y, d = ax.d, ux = dx / d, uy = dy / d, px = -uy, py = ux;
      var ra = 3 * A.k + 1, rb = 3 * B.k + 5;
      var sx = A.x + ux * ra, sy = A.y + uy * ra, ex = B.x - ux * rb, ey = B.y - uy * rb;
      var o = d * ax.bend;
      return { d: 'M' + f(sx) + ' ' + f(sy) + ' C' + f(sx + dx * 0.33 + px * o) + ' ' + f(sy + dy * 0.33 + py * o) + ' ' +
          f(ex - dx * 0.3 - px * o * 0.8) + ' ' + f(ey - dy * 0.3 - py * o * 0.8) + ' ' + f(ex) + ' ' + f(ey),
        ex: ex, ey: ey, ux: ux, uy: uy };
    }

    /* 3) Dibujo de lejos a cerca: axones, dendritas y núcleo de cada neurona */
    var drawn = [];
    somas.forEach(function (s) {
      var w = 0.35 + 0.85 * s.z;
      axons.forEach(function (ax) {
        if (ax.a !== s) return;
        var p = axonPath(ax);
        g.appendChild(el('path', { d: p.d, 'stroke-width': f(w * 0.75 * 100) / 100, 'stroke-opacity': f(s.a * 0.75 * 100) / 100 }));
        /* terminal: dos o tres ramitas con botón sináptico */
        var nt = 2 + (R() < 0.5 ? 1 : 0);
        for (var t = 0; t < nt; t++) {
          var ang = Math.atan2(p.uy, p.ux) + (t - (nt - 1) / 2) * 0.7 + (R() - 0.5) * 0.3, len = (5 + R() * 5) * s.k;
          var tx = p.ex + Math.cos(ang) * len, ty = p.ey + Math.sin(ang) * len;
          g.appendChild(el('path', { d: 'M' + f(p.ex) + ' ' + f(p.ey) + ' L' + f(tx) + ' ' + f(ty), 'stroke-width': f(w * 50) / 100, 'stroke-opacity': f(s.a * 70) / 100 }));
          g.appendChild(el('circle', { cx: f(tx), cy: f(ty), r: f(Math.max(0.6, 1.1 * s.k) * 10) / 10, fill: 'currentColor', stroke: 'none', 'fill-opacity': f(s.a * 80) / 100 }));
        }
        drawn.push({ ax: ax, p: p });
      });
      /* dendritas: 4 a 7 troncos cortos que se ramifican dos o tres veces y se afinan */
      var nd = 4 + Math.floor(R() * 4), base = R() * 6.283, levels = s.z > 0.55 ? 3 : 2;
      for (var k = 0; k < nd; k++) {
        branch(s.x, s.y, base + k * 6.283 / nd + (R() - 0.5) * 0.7, unit * (0.16 + 0.1 * R()) * s.k / scale * scale, w * 0.95, 0, levels, s.a);
      }
      /* núcleo: ligeramente piramidal, con un halo tenue */
      var r = (1.6 + 2.6 * s.z) * scale;
      g.appendChild(el('circle', { cx: f(s.x), cy: f(s.y), r: f(r * 2.4), fill: 'currentColor', stroke: 'none', 'fill-opacity': f(s.a * 9) / 100 }));
      g.appendChild(el('path', { d: soma(s.x, s.y, r, R() * 6.283), fill: 'currentColor', stroke: 'none', 'fill-opacity': f(Math.min(1, s.a + 0.12) * 100) / 100 }));
    });

    function soma(cx, cy, r, rot) {
      var pts = [];
      for (var i = 0; i < 3; i++) {
        var a = rot + i * 2.094;
        pts.push([cx + Math.cos(a) * r * 1.35, cy + Math.sin(a) * r * 1.35]);
      }
      /* triángulo de lados curvos (cuerpo de neurona piramidal) */
      var d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
      for (var j = 0; j < 3; j++) {
        var p = pts[(j + 1) % 3], m = [(pts[j][0] + p[0]) / 2, (pts[j][1] + p[1]) / 2];
        var c = [cx + (m[0] - cx) * 1.9, cy + (m[1] - cy) * 1.9];
        d += ' Q' + f(c[0]) + ' ' + f(c[1]) + ' ' + f(p[0]) + ' ' + f(p[1]);
      }
      return d + 'Z';
    }

    function branch(x, y, ang, len, w, lvl, max, a) {
      var bend = (R() - 0.5) * 0.9;
      var ex = x + Math.cos(ang + bend * 0.5) * len, ey = y + Math.sin(ang + bend * 0.5) * len;
      var cx = x + Math.cos(ang) * len * 0.55, cy = y + Math.sin(ang) * len * 0.55;
      g.appendChild(el('path', { d: 'M' + f(x) + ' ' + f(y) + ' Q' + f(cx) + ' ' + f(cy) + ' ' + f(ex) + ' ' + f(ey),
        'stroke-width': f(Math.max(0.3, w) * 100) / 100, 'stroke-opacity': f(a * (1 - lvl * 0.18) * 100) / 100 }));
      if (lvl + 1 >= max) return;
      var na = ang + bend * 0.5, kids = R() < 0.75 ? 2 : 1;
      for (var i = 0; i < kids; i++) {
        var spread = kids === 1 ? (R() - 0.5) * 0.5 : (i ? 1 : -1) * (0.3 + R() * 0.4);
        branch(ex, ey, na + spread, len * (0.55 + R() * 0.2), w * 0.62, lvl + 1, max, a);
      }
    }

    /* 4) Actividad: unos pocos axones cercanos se encienden en cian, con su pulso y su sinapsis */
    var cand = drawn.filter(function (o) { return o.ax.a.z > 0.42 && o.ax.b.z > 0.35; });
    var on = el('g', { fill: 'none', 'stroke-linecap': 'round', style: 'stroke:var(--kz-red-on,#2DDCEB)' });
    svg.appendChild(on);
    for (var q = 0; q < nActive && cand.length; q++) {
      var pick = cand.splice(Math.floor(R() * cand.length), 1)[0], s = pick.ax.a, dly = -(R() * 4).toFixed(2) + 's', dur = (3.6 + R() * 2).toFixed(2) + 's';
      var w2 = 0.5 + 0.9 * s.z;
      on.appendChild(el('path', { d: pick.p.d, 'stroke-width': f(w2 * 100) / 100, 'stroke-opacity': '.38' }));
      on.appendChild(el('path', { d: pick.p.d, class: 'kzred-pulse', pathLength: '100', 'stroke-dasharray': '12 220', 'stroke-dashoffset': String(-30 - q * 9),
        'stroke-width': f(w2 * 1.9 * 100) / 100, style: '--kzred-d:' + dur + ';animation-delay:' + dly }));
      var B = pick.ax.b, rb = (1.6 + 2.6 * B.z) * scale;
      on.appendChild(el('circle', { cx: f(pick.p.ex), cy: f(pick.p.ey), r: f(rb * 3.2), stroke: 'none', class: 'kzred-syn',
        style: 'fill:var(--kz-red-on,#2DDCEB);fill-opacity:.16;--kzred-d:' + dur + ';animation-delay:' + dly }));
      on.appendChild(el('circle', { cx: f(pick.p.ex), cy: f(pick.p.ey), r: f(Math.max(1.4, rb * 0.75)), stroke: 'none', style: 'fill:var(--kz-red-on,#2DDCEB)' }));
    }
    svg.setAttribute('data-kz-red-ok', String(somas.length));
  }

  window.KZRed = { render: render };
  function init() { document.querySelectorAll('svg[data-kz-red]:not([data-kz-red-ok])').forEach(render); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
