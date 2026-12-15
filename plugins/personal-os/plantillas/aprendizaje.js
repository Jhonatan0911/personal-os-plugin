/*
 * aprendizaje.js — pestaña APRENDIZAJE de la consola (la inyecta os-servidor.js después de consola-app.js).
 *
 * El sueño semanal propone lecciones para la corteza; aquí el usuario las responde como en una lección: la aureola
 * en el centro, la corteza repartida por la pantalla y una tarjeta por propuesta (→ aprender, ↑ criterio,
 * ← descartar). Nada se escribe hasta «Finalizar lección» (CO-045): las respuestas son un borrador que se puede
 * deshacer, y al confirmar se aplican con corteza-aprender.js y se muestra la animación de las conexiones nuevas.
 * Clases con prefijo apr- (CO-099); colores y fuentes, los de la consola.
 */
(function () {
  "use strict";
  if (!window.OS_TOKEN) return;
  const TOKEN = window.OS_TOKEN;
  const tabs = document.querySelector(".seg.tabs"), main = document.querySelector("main");
  if (!tabs || !main) return;
  const el = (tag, props, ...hijos) => { const e = document.createElement(tag); Object.assign(e, props || {}); for (const h of hijos) if (h != null) e.append(h); return e; };
  const pl = (n, s, p) => n + " " + (n === 1 ? s : p);   // «1 respuesta», «3 respuestas»
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  document.head.append(el("style", { textContent: `
/* El lienzo vive en .apr-in: si la cabecera crece (celular), el lienzo conserva su altura útil y la vista se desplaza. */
#view-aprendizaje{overflow-x:hidden;overflow-y:auto}
.apr-in{position:relative;flex:1 0 auto;min-height:100%}
#view-aprendizaje [hidden]{display:none!important}
.apr-cv{position:absolute;inset:0;width:100%;height:100%;display:block}
/* Cabecera del lienzo en flujo: contador, repaso, acciones, la leyenda compacta y la ayuda. El lienzo se dibuja debajo
   de lo que ocupe (se mide), así nada se monta sobre las neuronas en ningún ancho. */
.apr-top{position:absolute;top:12px;left:16px;right:16px;display:flex;flex-direction:column;gap:6px;z-index:3;pointer-events:none}
.apr-top>*{pointer-events:auto}
.apr-hud{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap}
.apr-sueno{flex:1 1 200px;min-width:0}
.apr-legc{display:none;flex-wrap:wrap;gap:4px 14px;margin:0;padding:0;list-style:none;font-size:var(--kz-fs-xs);color:var(--kz-c-text-2)}
.apr-legc b{color:var(--kz-c-text);font-weight:600}
.apr-cnt{font:var(--kz-text-body-s);font-size:var(--kz-fs-xs);color:var(--kz-c-text-2)}
.apr-cnt b{color:var(--kz-c-text);font-weight:600}
.apr-sueno .bad{color:var(--kz-c-critical-text)}.apr-sueno .ok{color:var(--kz-c-success-text)}
.apr-esp{margin-left:auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.apr-rb:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
/* «Finalizar lección» deshabilitado se sigue leyendo (AA): dice que todavía no hay respuestas que aplicar. */
.apr-esp .kz-btn:disabled{color:var(--kz-c-text-2)}
.apr-chk{font-size:var(--kz-fs-xs);color:var(--kz-c-text-2);display:flex;gap:6px;align-items:center;background:var(--kz-c-surface);border:1px solid var(--kz-c-border);border-radius:10px;padding:6px 10px;cursor:pointer}
.apr-chk input{accent-color:var(--kz-c-accent);margin:0}
.apr-leg{position:absolute;top:96px;left:16px;width:262px;background:var(--kz-c-surface);border:1px solid var(--kz-c-border-strong);border-radius:16px;padding:12px 14px;z-index:3}
.apr-leg h3{margin:0 0 8px;font:700 var(--kz-fs-xs) var(--kz-font-ui);color:var(--kz-c-text-2)}
.apr-leg .it{display:flex;gap:10px;align-items:flex-start;padding:6px 0}.apr-leg .it+.it{border-top:1px solid var(--kz-c-border)}
.apr-leg .ic{flex:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;border:2px solid var(--kz-c-border-strong);background:var(--kz-c-surface);color:var(--kz-c-text)}
.apr-leg .ic.on{border-color:var(--kz-c-text)}.apr-leg .ic.tenue{color:var(--kz-c-text-2)}
.apr-ico{width:16px;height:16px;display:block;flex:none}.apr-rb .apr-ico{width:22px;height:22px;margin:auto}.apr-rb.y .apr-ico{width:26px;height:26px}.apr-rb.u .apr-ico,.apr-rb.s .apr-ico{width:18px;height:18px}
.apr-legc li{display:inline-flex;align-items:center;gap:4px}.apr-legc .apr-ico{width:14px;height:14px}
.apr-leg b{display:block;font-size:var(--kz-fs-s)}.apr-leg .d{display:block;font-size:var(--kz-fs-xs);color:var(--kz-c-text-2);line-height:1.35;margin-top:1px}
.apr-leg kbd{font-family:var(--kz-font-mono);font-size:var(--kz-fs-xs);color:var(--kz-c-text-2);margin-left:4px}
.apr-deck{position:absolute;left:50%;bottom:88px;width:min(450px,calc(100% - 32px));height:215px;transform:translateX(-50%);z-index:2}
.apr-card{position:absolute;inset:0;background:var(--kz-c-surface);border:1px solid var(--kz-c-border-strong);border-radius:var(--kz-radius-xl);padding:16px 20px;box-shadow:var(--kz-shadow-2);touch-action:none;user-select:none;cursor:grab;transition:transform .35s cubic-bezier(.2,.9,.3,1.2),opacity .3s;overflow:hidden}
.apr-card h2{font:600 var(--kz-fs-l)/1.25 var(--kz-font-ui);margin:0 0 6px}
.apr-card p{font-size:var(--kz-fs-s);color:var(--kz-c-text-2);margin:0;line-height:1.5;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.apr-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
.apr-chip{font:var(--kz-fs-xs) var(--kz-font-mono);padding:3px 8px;border-radius:99px;border:1px solid var(--kz-c-border-strong);color:var(--kz-c-text-2)}
.apr-chip.c{color:var(--kz-c-text);border-color:var(--kz-c-border-strong)}.apr-id{margin:8px 0 0!important;font:var(--kz-fs-xs) var(--kz-font-mono)!important;color:var(--kz-c-text-2)!important}.apr-chip.p{color:var(--kz-c-text-2);border-color:color-mix(in srgb,var(--kz-c-text-2) 40%,transparent)}.apr-chip.w{color:var(--kz-c-warning-text);border-color:color-mix(in srgb,var(--kz-c-warning) 40%,transparent)}
.apr-stamp{position:absolute;top:14px;font:800 var(--kz-fs-m) var(--kz-font-ui);padding:4px 10px;border:3px solid;border-radius:10px;opacity:0;pointer-events:none}
.apr-stamp.y{right:16px;color:var(--kz-c-accent);border-color:var(--kz-c-accent);transform:rotate(-12deg)}
.apr-stamp.n{left:16px;color:var(--kz-c-text-2);border-color:var(--kz-c-text-2);transform:rotate(12deg)}
.apr-stamp.c{left:50%;margin-left:-55px;color:var(--kz-c-text);border-color:var(--kz-c-text)}
.apr-btns{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;gap:18px;align-items:center;z-index:2}
.apr-rb{width:58px;height:58px;border-radius:50%;border:2px solid var(--kz-c-border-strong);background:var(--kz-c-surface);font-size:var(--kz-fs-l);cursor:pointer;color:var(--kz-c-text);box-shadow:none}
.apr-rb.n{color:var(--kz-c-text)}.apr-rb.y{color:var(--kz-c-text-on-brand);background:var(--kz-c-accent);border-color:var(--kz-c-accent);width:66px;height:66px}.apr-rb.c{color:var(--kz-c-text);width:48px;height:48px;font-size:var(--kz-fs-l)}
.apr-rb:hover:not(:disabled){border-color:var(--kz-c-text-2)}
.apr-rb.u,.apr-rb.s{width:44px;height:44px;font-size:var(--kz-fs-m);color:var(--kz-c-text-2)}
.apr-rb:active{transform:translateY(3px);box-shadow:none}.apr-rb:disabled{color:var(--kz-c-text-2);background:var(--kz-c-surface);border-color:var(--kz-c-border);border-style:dashed;cursor:default}
.apr-hint{font-size:var(--kz-fs-xs);color:var(--kz-c-text-2);text-align:center;pointer-events:none!important}
.apr-vacio{position:absolute;left:50%;bottom:120px;transform:translateX(-50%);text-align:center;max-width:460px;z-index:2}
.apr-vacio.err{left:50%;top:50%;bottom:auto;transform:translate(-50%,-50%);text-align:left;width:min(560px,calc(100% - 32px));max-width:none}
/* En error solo queda la caja de error: ni acciones, ni leyenda, ni ayuda. */
.apr-in.err .apr-esp,.apr-in.err .apr-leg,.apr-in.err .apr-legc,.apr-in.err .apr-hint{display:none!important}
.apr-vacio h2{font:600 var(--kz-fs-l) var(--kz-font-ui);margin:0 0 8px}.apr-vacio .apr-carga{margin:0;color:var(--kz-c-text-2);font-size:var(--kz-fs-s)}.apr-vacio p{color:var(--kz-c-text-2);font-size:var(--kz-fs-s);line-height:1.5;margin:0 0 14px}
.apr-fin{position:absolute;inset:0;z-index:5;background:var(--kz-c-bg)}
.apr-fin-ui{position:absolute;left:0;right:0;bottom:0;padding:16px 16px 22px;display:flex;flex-direction:column;align-items:center;gap:12px;opacity:0;transition:opacity .8s;pointer-events:none}
.apr-fin-ui.on{opacity:1;pointer-events:auto}
.apr-fin-ui h2{margin:0;font:500 var(--kz-fs-xl)/1.15 var(--kz-font-display);color:var(--kz-c-text)}
.apr-fin-ui .sub{color:var(--kz-c-text-2);font-size:var(--kz-fs-s);text-align:center;max-width:640px}
.apr-fin-ui .apr-mal{color:var(--kz-c-critical-text)}
.apr-stats{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.apr-stat{min-width:116px;border:1px solid var(--kz-c-border);border-radius:var(--kz-radius-lg);overflow:hidden;text-align:center;background:var(--kz-c-surface)}
.apr-stat .h{font:600 var(--kz-fs-xs) var(--kz-font-ui);padding:8px 8px 0}.apr-stat .h.tenue{color:var(--kz-c-text-2)}
.apr-stat .v{font:500 var(--kz-fs-xl)/1.1 var(--kz-font-display);color:var(--kz-c-text);padding:4px 10px 10px}
.apr-fin-top{position:absolute;top:16px;left:0;right:0;text-align:center;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);pointer-events:none}
dialog.apr-dlg{background:var(--kz-c-surface);color:var(--kz-c-text);border:1px solid var(--kz-c-border-strong);border-radius:16px;padding:20px;max-width:460px}
dialog.apr-dlg::backdrop{background:var(--kz-c-overlay)}dialog.apr-dlg h2{margin:0 0 8px;font:600 var(--kz-fs-m) var(--kz-font-ui)}
dialog.apr-dlg p{margin:0 0 16px;color:var(--kz-c-text-2);font-size:var(--kz-fs-s);line-height:1.5}
dialog.apr-dlg .pie{display:flex;gap:8px;justify-content:flex-end}
/* Bajo 1100 px la leyenda grande taparía rótulos: pasa a una línea compacta en la cabecera (en flujo). */
@media (max-width:1100px){.apr-leg{display:none}.apr-legc{display:flex}}
@media (max-width:760px){.apr-hint{display:none}}
/* celular: área táctil mínima de 44 px */
@media (max-width:600px){.apr-chk{min-height:44px}.apr-chk input{width:20px;height:20px}}
` }));

  // ------------------------------------------------------------ pestaña y vista
  const svgAtomo = '<svg class="osm-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="2.2" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/></svg>';
  const boton = el("button", { type: "button", innerHTML: svgAtomo + "Aprendizaje" });
  boton.dataset.view = "aprendizaje"; boton.setAttribute("aria-pressed", "false");
  tabs.insertBefore(boton, tabs.querySelector('button[data-view="oficina"]') || null);
  const vista = el("section", { className: "view", id: "view-aprendizaje", ariaLabel: "Aprendizaje: lecciones propuestas para la corteza" });
  vista.dataset.theme = "dark";
  main.append(vista);
  tabs.addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-view]"); if (!b || b.dataset.view !== "aprendizaje") return;
    setTimeout(() => {
      if (!vista.classList.contains("active")) {
        tabs.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
        document.querySelectorAll(".view").forEach((x) => x.classList.toggle("active", x === vista));
      }
    }, 0);
  });

  // Íconos SVG (AP-18): trazo en currentColor, ocultos al lector; el nombre va en el botón.
  const ICO = {
    si: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    criterio: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    no: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    omitir: '<path d="M4 15a8 8 0 0 1 15-4"/><path d="M20 5v6h-6"/>',
    deshacer: '<path d="M20 15a8 8 0 0 0-15-4"/><path d="M4 5v6h6"/>',
  };
  const ico = (k) => `<svg class="apr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICO[k]}</svg>`;
  const cv = el("canvas", { className: "apr-cv" });
  const cnt = el("span", { className: "apr-cnt" });
  const chkEsp = el("input", { type: "checkbox" });
  // Antes de cargar: casilla, «Descartar respuestas» y «Repasar la semana» ocultos y «Finalizar lección» deshabilitado
  // (y secundario: pasa a primario solo cuando hay respuestas que aplicar).
  const lblEsp = el("label", { className: "apr-chk", hidden: true }, chkEsp, el("span"));
  const bFin = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Finalizar lección", disabled: true });
  const bSalir = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--danger", textContent: "Descartar respuestas", hidden: true });
  // Soñar (13/12/2026): lanza el sueño semanal a mano, haya o no lecciones, y dice cuándo fue el último.
  const bSonar = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Repasar la semana", hidden: true, title: "Repaso semanal: lee la bitácora de la semana y propone lecciones nuevas" });
  bSonar.dataset.trabajo = "sueno";   // salud.js lo deja deshabilitado mientras el sueño corre (uno a la vez)
  const infoSueno = el("span", { className: "apr-cnt apr-sueno" });
  const hud = el("div", { className: "apr-hud" }, cnt, infoSueno, el("div", { className: "apr-esp" }, lblEsp, bSonar, bSalir, bFin));
  const legc = el("ul", { className: "apr-legc", ariaLabel: "Tus respuestas", innerHTML: `<li title="Entra a la corteza como la propuso el repaso semanal">${ico("si")}<b>Aprender</b> →</li><li title="Entra como criterio: se tiene en cuenta, no obliga">${ico("criterio")}<b>Criterio</b> ↑</li><li title="No entra; se archiva sin borrar">${ico("no")}<b>Descartar</b> ←</li><li title="Sigue pendiente para la próxima lección">${ico("omitir")}<b>Omitir</b> ↓</li>` });
  const leg = el("div", { className: "apr-leg", innerHTML: `<h3>Tus respuestas</h3>
    <div class="it"><span class="ic on">${ico("si")}</span><div><b>Aprender <kbd>→</kbd></b><span class="d">Entra a la corteza como la propuso el repaso semanal.</span></div></div>
    <div class="it"><span class="ic">${ico("criterio")}</span><div><b>Criterio <kbd>↑</kbd></b><span class="d">Entra como criterio: se tiene en cuenta, no obliga.</span></div></div>
    <div class="it"><span class="ic">${ico("no")}</span><div><b>Descartar <kbd>←</kbd></b><span class="d">No entra. Se archiva sin borrar y vuelve si se repite.</span></div></div>
    <div class="it"><span class="ic tenue">${ico("omitir")}</span><div><b>Omitir <kbd>↓</kbd></b><span class="d">Sin decidir: sigue pendiente para la próxima lección.</span></div></div>` });
  const hint = el("div", { className: "apr-hint", textContent: "desliza la tarjeta o usa las flechas · se aplica al tocar Finalizar lección, aunque no hayas terminado" });
  const deck = el("div", { className: "apr-deck" });
  const rb = (cls, k, tit) => { const b = el("button", { type: "button", className: "apr-rb " + cls, innerHTML: ico(k), title: tit }); b.setAttribute("aria-label", tit); return b; };
  const bS = rb("s", "omitir", "Omitir: dejarla pendiente"), bU = rb("u", "deshacer", "Deshacer la última"), bN = rb("n", "no", "Descartar"), bC = rb("c", "criterio", "Como criterio"), bY = rb("y", "si", "Aprender");
  const btns = el("div", { className: "apr-btns" }, bU, bN, bC, bY, bS);
  const vacio = el("div", { className: "apr-vacio" });
  const fin = el("div", { className: "apr-fin", hidden: true });
  const fcv = el("canvas", { className: "apr-cv" }), fTop = el("div", { className: "apr-fin-top", textContent: "sinapsis nuevas" });
  const fUi = el("div", { className: "apr-fin-ui" });
  fin.append(fcv, fTop, fUi);
  const top = el("div", { className: "apr-top" }, hud, legc, hint);
  const inner = el("div", { className: "apr-in" }, cv, top, leg, deck, btns, vacio, fin);
  vista.append(inner);
  new ResizeObserver(() => { if (vista.classList.contains("active")) colocar(); }).observe(top);

  const dlg = el("dialog", { className: "apr-dlg" }, el("h2"), el("p"), el("div", { className: "pie" },
    el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Cancelar" }), el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--primary", textContent: "Sí, aplicar" })));
  document.body.append(dlg);
  function confirmar(titulo, texto, si) {
    if (window.KZ && window.KZ.confirmar) return window.KZ.confirmar(titulo, texto, si || "Sí, aplicar");   // el diálogo único de la consola
    dlg.querySelector("h2").textContent = titulo; dlg.querySelector("p").textContent = texto;
    const [bNo, bSi] = dlg.querySelectorAll("button"); bSi.textContent = si || "Sí, aplicar";
    return new Promise((ok) => {
      const cerrar = (v) => { dlg.close(); bSi.onclick = bNo.onclick = null; ok(v); };
      bSi.onclick = () => cerrar(true); bNo.onclick = () => cerrar(false);
      dlg.addEventListener("cancel", () => cerrar(false), { once: true });
      dlg.showModal(); bNo.focus();
    });
  }

  // ------------------------------------------------------------ estado
  const S = { datos: null, cola: [], idx: 0, dec: {}, omit: {}, hist: [], born: [], titulos: {}, mood: "talk", moodT: 0, cargando: false, enviando: false };
  const linea = (t, tono, detalle) => { if (window.KZ && KZ.decir) return KZ.decir(t, tono, detalle); const l = document.getElementById("osm-linea"); if (l) { l.textContent = t ? "· " + t : ""; l.className = tono || ""; } };
  const corto = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + "…" : s || "");
  const setMood = (m, ms) => { S.mood = m; S.moodT = ms ? performance.now() + ms : 0; };
  const mood = () => { if (S.moodT && performance.now() > S.moodT) { S.moodT = 0; S.mood = "talk"; } return S.mood; };
  const pendientes = () => Object.keys(S.dec).length;

  async function cargar() {
    if (S.cargando) return; S.cargando = true;
    // Mientras llega la primera lectura, la vista dice que está cargando (no un lienzo mudo).
    if (!S.datos) { deck.hidden = btns.hidden = hint.hidden = true; vacio.hidden = false; vacio.classList.remove("err"); vacio.replaceChildren(el("p", { className: "apr-carga", role: "status", textContent: "Cargando las lecciones propuestas…" })); }
    try {
      const r = await fetch("/api/aprendizaje"); const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.mensaje || ("HTTP " + r.status + " en /api/aprendizaje"));
      const b0 = leerBorrador(); if (b0 && typeof b0.espera === "boolean") chkEsp.checked = b0.espera;
      modoError(false);
      S.datos = j; S.titulos = Object.fromEntries(j.corteza.map((n) => [n.id, n.titulo]));
      pintarSueno(j.sueno);
      armarCola(); colocar(); pintar();
    } catch (e) {
      S.datos = null; deck.hidden = btns.hidden = true; hint.hidden = true; vacio.hidden = false; cnt.textContent = ""; infoSueno.textContent = "";
      // En error solo queda la caja de error única de la consola (Reintentar y Detalle técnico): sin acciones que no
      // harían nada, sin leyenda y sin el núcleo del lienzo.
      modoError(true);
      if (window.KZ && KZ.errorCarga) KZ.errorCarga(vacio, "las lecciones propuestas", e, () => { S.cargando = false; cargar(); });
      else vacio.innerHTML = `<h2>No pude leer las lecciones propuestas</h2><p>Vuelve a intentar en un momento.</p>`;
    }
    S.cargando = false;
  }

  function modoError(on) {
    S.error = on; inner.classList.toggle("err", on); vacio.classList.toggle("err", on);
    if (on) { bFin.disabled = true; bSalir.hidden = true; lblEsp.hidden = true; bSonar.hidden = true; }
  }

  // ------------------------------------------------------------ sueño
  // El servidor corre uno a la vez (CO-104); aquí el botón se apaga mientras corre y se sigue su estado.
  const fechaHora = (iso) => { try { return new Date(iso).toLocaleString("es-CO", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); } catch (_) { return iso; } };
  const horaCorta = (iso) => { try { return new Date(iso).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); } catch (_) { return ""; } };
  let sigueSueno = null;
  function pintarSueno(s) {
    pintarInfoSueno(s);
    // Sin lecciones, el botón grande del centro también refleja si está soñando.
    if (S.datos && !S.cola.length && !S.cargando) pintar();
  }
  function pintarInfoSueno(s) {
    S.sueno = s || null;
    bSonar.hidden = !(s && s.disponible);
    bSonar.disabled = Boolean(s && s.en_curso);
    bSonar.textContent = s && s.en_curso ? "Repasando…" : "Repasar la semana";
    if (!s) { infoSueno.innerHTML = ""; return; }
    if (s.en_curso) { infoSueno.innerHTML = `repaso semanal en curso desde las ${esc(horaCorta(s.desde))}: lee la semana y escribe lecciones (tarda unos minutos)`; seguirSueno(); return; }
    const u = s.ultimo;
    if (!u) {
      // Sin registro del último repaso: si hay propuestas, vienen de un repaso; si no, se invita a correrlo.
      const n = ((S.datos && S.datos.propuestas) || []).length;
      infoSueno.textContent = n ? `${pl(n, "lección propuesta", "lecciones propuestas")} por el repaso semanal` : "Aún no hay repaso semanal en este equipo";
      return;
    }
    const val = u.validacion === "falla" ? ' · <span class="bad">sus lecciones no pasaron la revisión</span>' : u.validacion === "ok" ? ' · <span class="ok">revisión ok</span>' : "";
    infoSueno.innerHTML = `último repaso semanal: <b>${esc(fechaHora(u.fin))}</b>${val}`;
  }
  function seguirSueno() {
    if (sigueSueno) return;
    sigueSueno = setInterval(async () => {
      let s; try { const r = await fetch("/api/sueno/estado"); s = await r.json(); } catch (_) { return; }
      if (s.en_curso) return pintarSueno(s);
      clearInterval(sigueSueno); sigueSueno = null;
      linea(s.mensaje || (s.ok ? "el repaso semanal terminó" : "el repaso semanal falló"), s.ok ? "ok" : "error");
      // Con respuestas sin aplicar no se recarga la lista: se perderían de la vista. Las nuevas llegan al finalizar.
      if (pendientes()) { pintarSueno(s); linea("el repaso semanal terminó: finaliza la lección para ver sus lecciones nuevas", s.ok ? "ok" : "error"); }
      else cargar();
    }, 5000);
  }
  async function sonar() {
    if (S.sueno && S.sueno.en_curso) return;
    if (!(await confirmar("Repasar la semana ahora", "Claude repasa la bitácora de esta semana, la resume y propone lo que aprendió. Corre en segundo plano unos minutos y no toca Jira, correo ni Teams.", "Repasar la semana"))) return;
    bSonar.disabled = true; bSonar.textContent = "Repasando…";
    try {
      const r = await fetch("/api/accion/sueno-lanzar", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: "{}" });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.mensaje || ("HTTP " + r.status));
      linea(j.mensaje || "repaso semanal lanzado", "trab");
      pintarSueno(Object.assign({}, S.sueno, j, { en_curso: true, disponible: true }));
    } catch (e) { linea("no pude lanzar el repaso semanal; vuelve a intentar en un momento", "error", "Detalle técnico: " + e.message); pintarSueno(S.sueno); }
  }
  bSonar.addEventListener("click", sonar);
  function armarCola() {
    const p = (S.datos && S.datos.propuestas) || [];
    const n = p.filter((x) => x.enEspera).length;
    lblEsp.hidden = !n; lblEsp.lastChild.textContent = `Incluir ${n} en espera`;
    S.cola = p.filter((x) => chkEsp.checked || !x.enEspera);
    S.idx = 0; S.dec = {}; S.omit = {}; S.hist = []; S.born = [];
    restaurar();
  }
  // Borrador local: las respuestas sin aplicar sobreviven a una recarga de la página (solo en este navegador).
  const CLAVE = "os-aprendizaje-borrador";
  function guardarBorrador() { try { if (!S.hist.length) localStorage.removeItem(CLAVE); else localStorage.setItem(CLAVE, JSON.stringify({ dec: S.dec, omit: S.omit, orden: S.hist, espera: chkEsp.checked })); } catch (_) { /* sin almacenamiento: vale para esta visita */ } }
  function borrarBorrador() { try { localStorage.removeItem(CLAVE); } catch (_) { /* nada */ } }
  function leerBorrador() { try { return JSON.parse(localStorage.getItem(CLAVE) || "null"); } catch (_) { return null; } }
  function restaurar() {
    const b = leerBorrador(); if (!b || !Array.isArray(b.orden)) return;
    const hay = new Set(S.cola.map((p) => p.id)), orden = b.orden.filter((id) => hay.has(id) && ((b.dec || {})[id] || (b.omit || {})[id]));
    if (!orden.length) return;
    const pos = Object.fromEntries(orden.map((id, i) => [id, i]));
    S.cola.sort((x, y) => (x.id in pos ? pos[x.id] : 1e6) - (y.id in pos ? pos[y.id] : 1e6));
    for (const id of orden) { if ((b.dec || {})[id]) S.dec[id] = b.dec[id]; else S.omit[id] = 1; }
    S.hist = orden; S.idx = orden.length;
    const viejo = performance.now() - 5000;
    S.born = S.cola.filter((p) => S.dec[p.id] && S.dec[p.id] !== "descartar").map((p) => ({ p, k: S.dec[p.id], t: viejo }));
    linea(`recuperé ${pl(orden.length, "respuesta", "respuestas")} sin aplicar de esta lección`, "ok");
  }
  chkEsp.addEventListener("change", async () => {
    if (pendientes() && !(await confirmar("Respuestas sin aplicar", `Tienes ${pl(pendientes(), "respuesta", "respuestas")} sin aplicar. Si cambias la lista se pierden. ¿Sigues?`, "Sí, cambiar"))) { chkEsp.checked = !chkEsp.checked; return; }
    borrarBorrador();
    armarCola(); colocar(); pintar();
  });

  // ------------------------------------------------------------ tarjetas
  function pintar() {
    deck.innerHTML = "";
    const total = S.cola.length, quedan = S.cola.slice(S.idx);
    cnt.innerHTML = total ? `Lección · ${Math.min(S.idx + 1, total)} de ${total}` + (pendientes() ? ` · <b>${pendientes()} sin aplicar</b>` : "") + (Object.keys(S.omit).length ? ` · ${pl(Object.keys(S.omit).length, "omitida", "omitidas")}` : "") : "";
    bFin.disabled = !pendientes() || S.enviando; bSalir.hidden = !pendientes(); bU.disabled = !S.hist.length;
    bFin.classList.toggle("kz-btn--primary", !!pendientes()); bFin.classList.toggle("kz-btn--secondary", !pendientes());
    const sinNada = !total;
    vacio.hidden = !(sinNada || !quedan.length);
    deck.hidden = btns.hidden = sinNada; hint.hidden = sinNada || !quedan.length;
    [bN, bC, bY, bS].forEach((b) => { b.disabled = !quedan.length; });
    if (sinNada) {
      const u = S.datos && S.datos.ultimaRevision;
      vacio.innerHTML = `<h2>No hay lecciones nuevas</h2><p>El repaso semanal lee la semana y propone lo que aprendió; cuando deje propuestas aparecerán aquí.${u ? ` Última revisión a mano: ${esc(u)}.` : ""}</p>`;
      // Sin lecciones, el botón del repaso semanal va también aquí, a la vista.
      const sz = S.sueno;
      if (sz && sz.disponible) {
        const b = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--primary", textContent: sz.en_curso ? "Repasando…" : "Repasar la semana ahora", disabled: Boolean(sz.en_curso) });
        b.addEventListener("click", sonar); vacio.append(b);
      }
      return;
    }
    if (!quedan.length) {
      vacio.innerHTML = `<h2>Llegaste al final</h2><p>Revisa si quieres deshacer alguna y toca <b>Finalizar lección</b> para aplicar tus respuestas a la corteza.${Object.keys(S.omit).length ? " Las omitidas siguen pendientes para la próxima lección." : ""}</p>`;
      return;
    }
    quedan.slice(0, 3).reverse().forEach((p, j, a) => {
      const prof = a.length - 1 - j, c = el("div", { className: "apr-card" });
      c.style.transform = `translateY(${-prof * 12}px) scale(${1 - prof * 0.05})`; c.style.opacity = 1; c.style.visibility = prof > 1 ? "hidden" : ""; if (prof > 0) c.setAttribute("aria-hidden", "true"); else c.removeAttribute("aria-hidden");
      // Lo que amplía se dice por su título, no por su código.
      const tipo = p.ajusta ? (S.titulos[p.ajusta] ? `amplía «${corto(S.titulos[p.ajusta], 28)}»` : "amplía una lección") : "nueva";
      c.innerHTML = `<div class="apr-chips"><span class="apr-chip c">${esc(p.tema)}</span><span class="apr-chip p">${esc(tipo)}</span><span class="apr-chip">${p.casos} caso${p.casos === 1 ? "" : "s"}</span>${p.nivel === "criterio" ? '<span class="apr-chip">criterio</span>' : ""}${p.enEspera ? '<span class="apr-chip w">en espera</span>' : ""}</div>
        <h2>${esc(p.titulo)}</h2><p>${esc(p.regla || "")}</p>
        <div class="apr-stamp y">APRENDER</div><div class="apr-stamp n">DESCARTAR</div><div class="apr-stamp c">CRITERIO</div>`;
      // El código de la lección no se muestra: queda en el detalle al pasar el cursor.
      c.title = `Lección ${p.id}` + (p.ajusta && S.titulos[p.ajusta] ? `; amplía ${p.ajusta}: ${S.titulos[p.ajusta]}` : "");
      deck.append(c); if (prof === 0) arrastre(c);
    });
  }
  function responder(k) {
    if (S.enviando) return;
    const p = S.cola[S.idx]; if (!p) return;
    const c = deck.querySelector(".apr-card:last-child");
    if (c) { c.style.transform = k === "descartar" ? "translate(-140%,40px) rotate(-25deg)" : k === "criterio" ? "translateY(-140%)" : k === "omitir" ? "translateY(140%)" : "translate(140%,40px) rotate(25deg)"; c.style.opacity = 0; }
    S.hist.push(p.id);
    if (k === "omitir") { S.omit[p.id] = 1; setMood("talk"); S.idx++; guardarBorrador(); setTimeout(pintar, 300); return; }
    S.dec[p.id] = k;
    if (k !== "descartar") { const b = { p, k, t: performance.now() }; S.born.push(b); bornPos(b); setMood(k === "criterio" ? "crit" : "yes", 1400); } else setMood("no", 1400);
    S.idx++; guardarBorrador(); setTimeout(pintar, 300);
  }
  function deshacer() {
    const id = S.hist.pop(); if (!id) return;
    delete S.dec[id]; delete S.omit[id]; S.born = S.born.filter((b) => b.p.id !== id); guardarBorrador();
    S.idx = Math.max(0, S.cola.findIndex((x) => x.id === id)); setMood("talk"); pintar();
  }
  function arrastre(c) {
    let sx = 0, sy = 0, dx = 0, dy = 0, on = false; const st = c.querySelectorAll(".apr-stamp");
    c.onpointerdown = (e) => { on = true; sx = e.clientX; sy = e.clientY; c.setPointerCapture(e.pointerId); c.style.transition = "none"; };
    c.onpointermove = (e) => { if (!on) return; dx = e.clientX - sx; dy = e.clientY - sy; c.style.transform = `translate(${dx}px,${dy}px) rotate(${dx / 18}deg)`;
      st[0].style.opacity = Math.max(0, dx / 110); st[1].style.opacity = Math.max(0, -dx / 110); st[2].style.opacity = Math.max(0, -dy / 110 - Math.abs(dx) / 200); };
    c.onpointerup = () => { on = false; c.style.transition = "";
      if (dx > 110) responder("aprender"); else if (dx < -110) responder("descartar"); else if (dy < -110) responder("criterio"); else if (dy > 110) responder("omitir");
      else { c.style.transform = ""; st.forEach((s) => { s.style.opacity = 0; }); } dx = dy = 0; };
  }
  bY.onclick = () => responder("aprender"); bN.onclick = () => responder("descartar"); bC.onclick = () => responder("criterio"); bU.onclick = deshacer; bS.onclick = () => responder("omitir");
  addEventListener("keydown", (e) => {
    if (!vista.classList.contains("active") || dlg.open || !fin.hidden || /INPUT|TEXTAREA|SELECT/.test((e.target.tagName || ""))) return;
    if (e.key === "ArrowRight") { e.preventDefault(); responder("aprender"); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); responder("descartar"); }
    else if (e.key === "ArrowUp") { e.preventDefault(); responder("criterio"); }
    else if (e.key === "ArrowDown") { e.preventDefault(); responder("omitir"); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); deshacer(); }
  });
  bSalir.onclick = async () => { if (await confirmar("Descartar respuestas", `Se ${pendientes() === 1 ? "pierde la respuesta" : "pierden las " + pendientes() + " respuestas"} de esta lección; la corteza no cambia.`, "Descartar respuestas")) { borrarBorrador(); armarCola(); colocar(); pintar(); } };
  addEventListener("beforeunload", (e) => { if (pendientes() && !S.enviando) { e.preventDefault(); e.returnValue = ""; } });

  // ------------------------------------------------------------ aplicar
  bFin.onclick = async () => {
    const d = S.dec, n = Object.values(d), a = n.filter((x) => x === "aprender").length, c = n.filter((x) => x === "criterio").length, x = n.length - a - c;
    if (!n.length) return;
    if (!(await confirmar("Finalizar lección", `Vas a aplicar ${pl(n.length, "respuesta", "respuestas")}: ${a} a aprender, ${c} como criterio y ${x} a descartar. Lo que entra a la corteza aplica desde la próxima sesión de Claude; la versión anterior de cada nota queda en el historial y nada se borra. Lo que no respondiste u omitiste sigue pendiente para la próxima lección.`))) return;
    S.enviando = true; pintar(); linea("aplicando la lección…", "trab");
    try {
      const r = await fetch("/api/accion/aprendizaje-decidir", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify({ decisiones: d }) });
      const j = await r.json();
      const bien = (j.resultados || []).filter((y) => y.ok);
      linea(j.mensaje || (j.ok ? "lección aplicada" : "no se pudo aplicar"), j.ok ? "ok" : "error");
      if (bien.length) borrarBorrador();
      if (!bien.length) { S.enviando = false; pintar(); return; }
      final(bien, (j.resultados || []).filter((y) => !y.ok));
    } catch (e) { linea("no se pudo aplicar la lección; tus respuestas siguen aquí, vuelve a intentar", "error", "Detalle técnico: " + e.message); S.enviando = false; pintar(); }
  };

  // ------------------------------------------------------------ dibujo
  let TOP = 62, LEG = { w: 0, h: 0 }, W = 0, H = 0, ctx = null, LIVE = {}, LEDGES = [], HC = { x: 0, y: 0 }, DECK = { l: 0, r: 0, t: 0 };
  function medir(c) { const d = devicePixelRatio || 1, r = inner.getBoundingClientRect(); c.width = Math.max(1, r.width * d); c.height = Math.max(1, r.height * d); const g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); return { g, w: r.width, h: r.height }; }
  function rng(s) { return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function colocar() {
    // Lo que ocupa la cabecera (en flujo) se mide: el lienzo útil empieza debajo y conserva al menos 280 px sobre la tarjeta.
    TOP = Math.round(top.getBoundingClientRect().height) + 12 + 10;
    const minH = TOP + 280 + 88 + 215 + 16;
    inner.style.minHeight = minH + "px";
    const m = medir(cv); ctx = m.g; W = m.w; H = m.h; if (!W || !H) return;
    leg.style.top = TOP + "px";
    const dTop = H - 88 - 215 - 16, dw = Math.min(225, (W - 32) / 2) + 14;
    HC = { x: W / 2, y: Math.max(TOP + 76, (TOP + dTop) / 2) }; DECK = { l: W / 2 - dw, r: W / 2 + dw, t: dTop };
    const lr = leg.getBoundingClientRect(), legW = lr.width ? lr.width + 30 : 0, legH = lr.height ? TOP + lr.height + 10 : 0;
    LEG = { w: legW, h: legH };
    const ids = [...new Set([...((S.datos && S.datos.corteza) || []).map((n) => n.id), ...S.cola.flatMap((p) => p.enlaces.concat(p.ajusta ? [p.ajusta] : []))])].sort();
    const r = rng(7), md = Math.max(40, Math.sqrt(((W - 80) * (H - 150)) / Math.max(1, ids.length)) * 0.62), pts = [], prev = LIVE; LIVE = {};
    for (const id of ids) {
      let best = null, bd = -1;
      for (let k = 0; k < 80; k++) {
        const x = 40 + r() * (W - 80), y = TOP + 30 + r() * Math.max(20, H - TOP - 70);
        // Si a los lados de la tarjeta no cabe un rótulo, nadie se ubica a su altura: los rótulos irían debajo de ella.
        if (y > DECK.t - 34 && (DECK.l < 272 || (x > DECK.l - 8 && x < DECK.r + 8))) continue;
        if (Math.hypot(x - HC.x, y - HC.y) < 125) continue;
        if (x < legW && y < legH) continue;
        const dd = pts.length ? Math.min(...pts.map((p) => Math.hypot(p.x - x, p.y - y))) : 1e9;
        if (dd > bd) { bd = dd; best = { x, y }; } if (dd > md) break;
      }
      if (!best) best = { x: 40 + r() * (W - 80), y: TOP + 30 + r() * Math.max(40, DECK.t - TOP - 50) };
      pts.push(best); const o = prev[id];
      LIVE[id] = { id, label: S.titulos[id] || "", x: best.x, y: best.y, f: o ? o.f : 0, hot: o ? o.hot : 0 };
    }
    LEDGES = []; const s = new Set();
    for (const a of ids) ids.filter((b) => b !== a).map((b) => [b, Math.hypot(LIVE[a].x - LIVE[b].x, LIVE[a].y - LIVE[b].y)]).sort((p, q) => p[1] - q[1]).slice(0, 2)
      .forEach(([b]) => { const k = [a, b].sort().join(); if (!s.has(k)) { s.add(k); LEDGES.push([LIVE[a], LIVE[b]]); } });
    S.born.forEach(bornPos);
  }
  const destinos = (p) => [...new Set(p.enlaces.concat(p.ajusta ? [p.ajusta] : []))];
  function bornPos(b) {
    const L = destinos(b.p).map((v) => LIVE[v]).filter(Boolean); let x = HC.x, y = HC.y;
    if (L.length) { x = 0; y = 0; L.forEach((n) => { x += n.x; y += n.y; }); x = (x / L.length) * 0.6 + HC.x * 0.4; y = (y / L.length) * 0.6 + HC.y * 0.4; }
    for (let it = 0; it < 40; it++) {
      let mv = false;
      [...S.born.filter((o) => o !== b && o.x != null), ...Object.values(LIVE)].forEach((o) => { const d = Math.hypot(o.x - x, o.y - y); if (d < 48 && d > 0) { x += ((x - o.x) / d) * 4; y += ((y - o.y) / d) * 4; mv = true; } });
      const dh = Math.hypot(x - HC.x, y - HC.y) || 1; if (dh < 100) { x += ((x - HC.x) / dh) * 5; y += ((y - HC.y) / dh) * 5; mv = true; }
      if (!mv) break;
    }
    if (y > DECK.t - 24 && x > DECK.l && x < DECK.r) y = DECK.t - 28;
    if (LEG.w && x < LEG.w + 12 && y < LEG.h) x = LEG.w + 12;
    b.x = x; b.y = y;
  }
  // Colores del lienzo: los tokens de la marca como «r,g,b». Cian = actividad; Cloud Dancer = texto; ámbar = criterio.
  const TK = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const RGB = (hex) => { const h = (hex || "#888888").replace("#", ""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(","); };
  const C = {}; const paleta = () => { Object.assign(C, { cyan: RGB(TK("--kz-cyan")), cloud: RGB(TK("--kz-cloud")), warn: RGB(TK("--kz-warning")), ok: RGB(TK("--kz-success")),
    n5: RGB(TK("--kz-neutral-500")), n7: RGB(TK("--kz-neutral-700")), negro: RGB(TK("--kz-black")) }); };
  paleta();
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  let PILLS = [], PUNTOS = [];   // PUNTOS: neuronas rotuladas; ningún rótulo se monta sobre ellas
  // Radio del núcleo: más chico en el celular, donde el lienzo es bajo y los rótulos necesitan aire.
  const haloR = () => (W < 600 ? 40 : 52);
  const recortar = (g, txt, max) => { while (txt.length > 8 && g.measureText(txt).width + 14 > max) txt = txt.slice(0, -2).trimEnd() + "…"; return txt; };
  // Rótulo en hasta 3 líneas: se parte por palabras antes que recortar; solo la última se recorta con «…».
  function envolver(g, txt, max) {
    const out = []; let cur = "";
    for (const w of String(txt).split(/\s+/)) { const t = cur ? cur + " " + w : w; if (!cur || g.measureText(t).width + 14 <= max) cur = t; else { out.push(cur); cur = w; } }
    if (cur) out.push(cur);
    if (out.length > 3) out.splice(2, out.length - 2, out.slice(2).join(" "));
    return out.map((l) => recortar(g, l, max));
  }
  function pill(g, x, y, txt, col) {
    g.font = "600 12px Inter, system-ui, sans-serif";
    const x0 = x, completo = txt;
    let L = envolver(g, completo, Math.min(W - 12, W < 700 ? 300 : 560)), w = 0, h = 0;
    const medir = () => { w = Math.max(...L.map((l) => g.measureText(l).width)) + 14; h = 20 + (L.length - 1) * 15; };
    medir();
    // Varias líneas crecen hacia arriba: el borde de abajo queda a la misma distancia de su neurona.
    y = Math.max(y - (h - 20) / 2, TOP + h / 2 - 10);
    // La zona de la tarjeta (y de sus botones) es de la tarjeta: ningún rótulo se mete debajo de ella.
    const enDeck = (xx, yy) => yy + h / 2 > DECK.t - 4 && xx + w / 2 > DECK.l - 4 && xx - w / 2 < DECK.r + 4;
    if (enDeck(x, y)) x = x < W / 2 ? DECK.l - w / 2 - 8 : DECK.r + w / 2 + 8;
    x = Math.min(Math.max(x, w / 2 + 6), W - w / 2 - 6);
    // Nunca encima del núcleo, de la tarjeta ni de otro rótulo: se busca hueco arriba o abajo.
    const RH = haloR() * 1.45, tapa = (yy) => {
      const cx = Math.max(x - w / 2, Math.min(HC.x, x + w / 2)), cy = Math.max(yy - h / 2, Math.min(HC.y, yy + h / 2));
      return Math.hypot(cx - HC.x, cy - HC.y) < RH || enDeck(x, yy) || (LEG.w && x - w / 2 < LEG.w && yy - h / 2 < LEG.h) || PUNTOS.some(([px, py]) => Math.abs(px - x) < w / 2 + 9 && Math.abs(py - yy) < h / 2 + 7) || PILLS.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 + 4 && Math.abs(p.y - yy) < (p.h + h) / 2 + 4);
    };
    if (tapa(y)) { const y0 = y; for (let k = 1; k <= 20; k++) { const a = y0 - k * 12, b = y0 + k * 12; if (a - h / 2 > TOP - 12 && !tapa(a)) { y = a; break; } if (b + h / 2 < DECK.t - 4 && !tapa(b)) { y = b; break; } } }
    // Sin hueco arriba ni abajo (lienzo bajo, en el celular): el rótulo va del lado de su neurona, entre el núcleo y
    // el borde, partido en líneas a ese espacio. Así nunca queda encima del núcleo ni de la tarjeta.
    if (tapa(y)) {
      const der = x0 >= HC.x, ini = der ? HC.x + RH + 4 : 6, fin = der ? W - 6 : HC.x - RH - 4;
      if (fin - ini < 60) return;
      L = envolver(g, completo, fin - ini); medir();
      x = der ? Math.max(ini + w / 2, Math.min(x0, fin - w / 2)) : Math.min(fin - w / 2, Math.max(x0, ini + w / 2));
      y = Math.max(y, TOP + h / 2 - 10);
      for (let k = 0; k <= 8 && PILLS.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 + 4 && Math.abs(p.y - y) < (p.h + h) / 2 + 4); k++) y += 24;
      if (w > fin - ini + 1 || enDeck(x, y)) return;   // ni partido cabe: el título sigue en la tarjeta
    }
    PILLS.push({ x, y, w, h });
    g.fillStyle = `rgba(${C.negro},.88)`; g.strokeStyle = `rgba(${C.n7},.25)`; g.lineWidth = 1; g.beginPath();
    if (g.roundRect) g.roundRect(x - w / 2, y - h / 2, w, h, 10); else g.rect(x - w / 2, y - h / 2, w, h);
    g.fill(); g.stroke(); g.fillStyle = col; g.textAlign = "center"; g.textBaseline = "middle";
    L.forEach((l, i) => g.fillText(l, x, y - (h - 20) / 2 + i * 15 + 0.5)); g.textBaseline = "alphabetic";
  }
  function curva(g, x, y, n, col, e, b, j, t, a2, k) {
    const mx = (x + n.x) / 2 + (n.y - y) * k, my = (y + n.y) / 2 - (n.x - x) * k;
    const B = (q) => [(1 - q) ** 2 * x + 2 * (1 - q) * q * mx + q * q * n.x, (1 - q) ** 2 * y + 2 * (1 - q) * q * my + q * q * n.y];
    g.strokeStyle = `rgba(${col},.55)`; g.lineWidth = 1.7; g.beginPath(); g.moveTo(x, y);
    for (let s = 1; s <= 24 * e; s++) { const p = B(s / 24); g.lineTo(p[0], p[1]); } g.stroke();
    if (e >= 1) { if (!b["f" + j]) { b["f" + j] = 1; n.f = 1; n.hot = t; } const p = B((a2 * 0.6 + j * 0.3) % 1); g.fillStyle = `rgb(${col})`; g.beginPath(); g.arc(p[0], p[1], 2.3, 0, 7); g.fill(); }
  }
  // Con «reducir movimiento» el lienzo queda quieto: sin pulso, sin órbita que gira y cada transición en su estado final.
  const RM = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  function dibujar(t) {
    if (!ctx || !W) return; const g = ctx; g.clearRect(0, 0, W, H);
    if (S.error) return;
    const quieto = RM.matches;
    const cur = S.cola[S.idx], prev = new Set(cur ? destinos(cur) : []), pulso = quieto ? 0.5 : (Math.sin(t / 260) + 1) / 2;
    g.lineWidth = 1; g.strokeStyle = `rgba(${C.n7},.07)`; LEDGES.forEach(([a, b]) => { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); });
    if (cur) { g.setLineDash([3, 7]); g.strokeStyle = `rgba(${C.cloud},.35)`; prev.forEach((id) => { const n = LIVE[id]; if (!n) return; g.beginPath(); g.moveTo(HC.x, HC.y); g.lineTo(n.x, n.y); g.stroke(); }); g.setLineDash([]); }
    const etiquetas = [];
    Object.values(LIVE).forEach((n) => {
      const f = n.f || 0; n.f = f * 0.965; const pv = prev.has(n.id), hot = n.hot && t - n.hot < 3500;
      if (pv) { g.strokeStyle = `rgba(${C.cloud},${0.3 + pulso * 0.5})`; g.lineWidth = 2; g.beginPath(); g.arc(n.x, n.y, 9 + pulso * 4, 0, 7); g.stroke(); }
      if (f > 0.05) { g.save(); }
      g.fillStyle = f > 0.05 ? `rgba(${C.cyan},${0.5 + f * 0.5})` : pv ? `rgb(${C.cloud})` : hot ? `rgba(${C.cyan},.85)` : `rgba(${C.n5},.45)`;
      g.beginPath(); g.arc(n.x, n.y, pv ? 5 : 3.2 + f * 3, 0, 7); g.fill(); if (f > 0.05) g.restore();
      if (pv || hot) etiquetas.push([n.x, n.y - 18, n.label || n.id, pv ? `rgb(${C.cloud})` : `rgb(${C.cyan})`]);
    });
    S.born.forEach((b) => {
      const a2 = quieto ? 99 : (t - b.t) / 1000, k = ease(a2 / 0.8), x = HC.x + (b.x - HC.x) * k, y = HC.y + (b.y - HC.y) * k, col = b.k === "criterio" ? C.n5 : C.cyan;
      if (a2 < 0.8) { g.strokeStyle = `rgba(${col},.3)`; g.lineWidth = 2; g.beginPath(); g.moveTo(HC.x, HC.y); g.lineTo(x, y); g.stroke(); }
      else { const e = ease((a2 - 0.8) / 0.7); destinos(b.p).forEach((v, j) => { const n = LIVE[v]; if (n) curva(g, x, y, n, col, e, b, j, t, a2, 0.18); }); }
      g.save(); g.fillStyle = `rgb(${col})`; g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fill(); g.restore();
      rotuloDentro(g, corto(b.p.titulo || b.p.id, W < 600 ? 30 : 48), x, y - 12, `rgba(${C.cloud},.9)`, "600 12px Inter, system-ui, sans-serif");
    });
    PILLS = []; PUNTOS = etiquetas.map((l) => [l[0], l[1] + 18]); etiquetas.forEach((l) => pill(g, ...l));
    halo(g, HC.x, HC.y, haloR(), quieto ? 0 : t / 1000, mood());
  }

  // Texto centrado que nunca se sale del lienzo: se recorta con «…» y se corre hacia dentro.
  function rotuloDentro(g, txt, x, y, col, font) {
    g.font = font; while (txt.length > 6 && g.measureText(txt).width > W - 16) txt = txt.slice(0, -2).trimEnd() + "…";
    const w = g.measureText(txt).width; x = Math.min(Math.max(x, w / 2 + 8), W - w / 2 - 8);
    g.fillStyle = col; g.textAlign = "center"; g.fillText(txt, x, y);
  }
  // El centro: un núcleo neutro con su órbita (sin cara ni electrones, para no competir con la marca).
  // Cambia de tono según la decisión: verde al aprender, gris al descartar.
  function halo(g, x, y, R, t, m) {
    const pulse = m === "talk" ? Math.abs(Math.sin(t * 6)) * 0.04 : Math.sin(t * 2) * 0.02;
    const col = m === "yes" ? C.ok : m === "no" ? C.n5 : C.cloud;
    g.save();
    g.strokeStyle = `rgba(${col},.55)`; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, R * (1 + pulse), 0, 7); g.stroke();
    g.strokeStyle = `rgba(${col},.18)`; g.lineWidth = 1; g.setLineDash([2, 6]); g.beginPath(); g.arc(x, y, R * 1.3, 0, 7); g.stroke(); g.setLineDash([]);
    const a = t * (m === "party" ? 2.4 : 0.7); g.fillStyle = `rgba(${col},.8)`; g.beginPath(); g.arc(x + Math.cos(a) * R, y + Math.sin(a) * R, 2.6, 0, 7); g.fill();
    g.fillStyle = `rgb(${col})`; g.beginPath(); g.arc(x, y, R * 0.22 * (1 + pulse), 0, 7); g.fill();
    g.restore();
  }

  // ------------------------------------------------------------ final: las conexiones nuevas en elipse
  let F = null;
  function final(bien, mal) {
    const entran = bien.filter((r) => r.decision !== "descartar"), porId = Object.fromEntries(S.cola.map((p) => [p.id, p]));
    const t0 = performance.now(), m = medir(fcv);
    const inner = entran.map((r, i) => ({ p: porId[r.id], k: r.decision, t: t0 + 1300 + i * 650, a: (i / Math.max(1, entran.length)) * Math.PI * 2 - Math.PI / 2, j: i % 2 ? 0.72 : 1 })).filter((b) => b.p);
    const outer = {}; inner.forEach((b) => destinos(b.p).forEach((v) => { (outer[v] = outer[v] || []).push(b.a); }));
    const media = (a) => a.reduce((s, x) => s + x, 0) / a.length;
    const ring = Object.keys(outer).sort((x, y) => media(outer[x]) - media(outer[y])).map((id, i, a) => ({ id, label: S.titulos[id] || "", a: (i / a.length) * Math.PI * 2 - Math.PI / 2 + 0.2, f: 0, j: i % 2 ? 0.84 : 1 }));
    const conex = inner.reduce((s, b) => s + destinos(b.p).length, 0);
    F = { g: m.g, w: m.w, h: m.h, t0, inner, ring, sp: [] };
    fin.hidden = false; fUi.classList.remove("on");
    const n = (k) => bien.filter((r) => r.decision === k).length;
    const stats = [["Aprendidas", n("aprender"), ""], ["Criterios", n("criterio"), ""], ["Conexiones", conex, ""], ["Archivadas", n("descartar"), " tenue"]];
    fUi.innerHTML = `<h2>${entran.length ? "¡Lección terminada!" : "Lección terminada"}</h2>
      <div class="sub">${entran.length ? `Tu corteza creció: ${pl(entran.length, "lección", "lecciones")} y ${pl(conex, "conexión", "conexiones")} con lo que ya sabías. Aplica desde la próxima sesión de Claude.` : "Esta vez no entró nada nuevo; lo descartado quedó archivado."}${mal.length ? `<br><span class="apr-mal">${mal.length} no se pudo aplicar: ${esc(mal.map((r) => `${r.id} (${r.que})`).join("; "))}</span>` : ""}</div>
      <div class="apr-stats">${stats.map((s) => `<div class="apr-stat"><div class="h${s[2]}">${s[0]}</div><div class="v" data-v="${s[1]}">0</div></div>`).join("")}</div>`;
    const seguir = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--primary", textContent: "Continuar" });
    seguir.onclick = () => { fin.hidden = true; F = null; S.enviando = false; cargar(); };
    fUi.append(seguir);
    const rm = RM.matches;
    setTimeout(() => { fUi.classList.add("on"); fUi.querySelectorAll(".v").forEach((v) => { if (rm) { v.textContent = v.dataset.v; return; } let i = 0; const e = +v.dataset.v, it = setInterval(() => { v.textContent = i; if (i++ >= e) clearInterval(it); }, 70); }); seguir.focus(); }, rm ? 0 : 1300 + inner.length * 650 + 1400);
  }
  function dibujarFinal(t) {
    const quieto = RM.matches;
    const { g, w, h, t0, inner, ring } = F, age = quieto ? 99 : (t - t0) / 1000; g.clearRect(0, 0, w, h);
    const cx = w / 2, ry = Math.max(90, (h - 275 - 80) / 2), rx = Math.max(ry, w / 2 - 120), cy = 80 + ry, ax = rx / ry, R1 = ry * 0.52, R2 = ry;
    g.globalAlpha = Math.min(1, age / 0.8);
    ring.forEach((n) => {
      const x = cx + Math.cos(n.a) * R2 * n.j * ax, y = cy + Math.sin(n.a) * R2 * n.j; n.x = x; n.y = y; const f = n.f; n.f = f * 0.96;
      if (f > 0.05) { g.save(); }
      g.fillStyle = f > 0.05 ? `rgba(${C.cyan},${0.5 + f * 0.5})` : `rgba(${C.cyan},.7)`; g.beginPath(); g.arc(x, y, 4 + f * 3, 0, 7); g.fill(); if (f > 0.05) g.restore();
      rotuloDentro(g, n.label ? corto(n.label, 34) : n.id, x, y + (Math.sin(n.a) > 0 ? 18 : -10), `rgba(${C.cloud},.88)`, "12px Inter, system-ui, sans-serif");
    });
    inner.forEach((b) => {
      const a2 = quieto ? 99 : (t - b.t) / 1000; if (a2 < 0) return;
      const k = ease(a2 / 0.8) * b.j, x = cx + Math.cos(b.a) * R1 * ax * k, y = cy + Math.sin(b.a) * R1 * k, col = b.k === "criterio" ? C.n5 : C.cyan;
      if (a2 < 0.8) { g.strokeStyle = `rgba(${col},.3)`; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); }
      else { const e = ease((a2 - 0.8) / 0.7); destinos(b.p).forEach((v, j) => { const n = ring.find((r) => r.id === v); if (n && n.x != null) curva(g, x, y, n, col, e, b, j, t, a2, 0.15); }); }
      g.save(); g.fillStyle = `rgb(${col})`; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.restore();
      rotuloDentro(g, corto(b.p.titulo || b.p.id, 30), x, y - 13, `rgb(${C.cloud})`, "600 12px Inter, system-ui, sans-serif");
    });
    g.globalAlpha = 1;
    if (!quieto && F.sp.length < 60 && age < 6) for (let i = 0; i < 2; i++) { const a = Math.random() * 7; F.sp.push({ x: cx, y: cy, vx: Math.cos(a) * (1 + Math.random() * 2.5), vy: Math.sin(a) * (1 + Math.random() * 2.5), l: 1, c: Math.random() < 0.5 ? C.cyan : C.cloud }); }
    F.sp = F.sp.filter((s) => (s.l -= 0.012) > 0); F.sp.forEach((s) => { s.x += s.vx; s.y += s.vy; g.fillStyle = `rgba(${s.c},${s.l})`; g.beginPath(); g.arc(s.x, s.y, 1.8, 0, 7); g.fill(); });
    halo(g, cx, cy, Math.min(64, ry * 0.3) * (1 + Math.max(0, 0.3 - age * 0.1)), quieto ? 0 : t / 1000, "party");
  }

  // ------------------------------------------------------------ ciclo: solo dibuja con la pestaña a la vista
  let raf = 0;
  function ciclo() { const t = performance.now(); if (F) dibujarFinal(t); else dibujar(t); raf = requestAnimationFrame(ciclo); }
  function sync() {
    const on = vista.classList.contains("active") && !document.hidden;
    if (on && !raf) { if (!S.datos && !S.cargando) cargar(); else colocar(); raf = requestAnimationFrame(ciclo); }
    if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  new MutationObserver(sync).observe(vista, { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("visibilitychange", sync);
  new ResizeObserver(() => { if (vista.classList.contains("active")) { colocar(); if (F) { const m = medir(fcv); Object.assign(F, { g: m.g, w: m.w, h: m.h }); } } }).observe(vista);
  sync();
})();
