/*
 * uso.js — pestaña USO DE IA de la consola (la inyecta os-servidor.js después de consola-app.js).
 *
 * Cuánto se gasta por semana y en qué: límite del plan (si la línea de estado lo guarda), tokens por día y por ámbito
 * (laboral, personal, mixto), las sesiones más pesadas y el costo estimado del propio Personal OS. Datos: GET /api/uso.
 * Clases con prefijo uso- (CO-099). Los ámbitos van en tres tonos del color del texto de la marca (el cian queda para
 * la actividad): laboral pleno, personal secundario, mixto tenue; siempre con leyenda y etiqueta, nunca solo el color.
 */
(function () {
  "use strict";
  if (!window.OS_TOKEN) return;
  const tabs = document.querySelector(".seg.tabs"), main = document.querySelector("main");
  if (!tabs || !main) return;
  const el = (tag, props, ...hijos) => { const e = document.createElement(tag); Object.assign(e, props || {}); for (const h of hijos) if (h != null) e.append(h); return e; };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const COL = { laboral: "var(--kz-c-text)", personal: "var(--kz-c-text-2)", mixto: "color-mix(in srgb, var(--kz-c-text) 32%, transparent)" };
  const NOM = { laboral: "Laboral", personal: "Personal", mixto: "Mixto" };
  const nf = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });
  const M = (n) => n >= 1e9 ? nf.format(n / 1e9) + " mil M" : n >= 1e6 ? nf.format(n / 1e6) + " M" : n >= 1e3 ? nf.format(n / 1e3) + " mil" : String(Math.round(n));
  const USD = (n) => "US$ " + new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 }).format(n);
  const fecha = (d) => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" }); };

  document.head.append(el("style", { textContent: `
#view-uso{overflow:auto}
#view-uso [hidden]{display:none!important}
.uso-col{width:min(var(--kz-ret-ancho),100%);margin:0;padding:16px var(--kz-ret-pad) 34px;display:flex;flex-direction:column;gap:16px}
.uso-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.uso-top .kz-lede{margin:0;flex:1 1 320px}
.uso-top select{appearance:none;font:600 var(--kz-fs-xs) var(--kz-font-ui);background:var(--kz-c-surface-raised);color:var(--kz-c-text);border:1px solid var(--kz-c-border-strong);border-radius:10px;padding:7px 12px;cursor:pointer}
.uso-top select:hover{border-color:var(--kz-c-text-2);background:var(--kz-c-hover)}
.uso-sello{font-size:var(--kz-fs-xs);color:var(--kz-c-text-2);margin-left:auto}
.uso-top select:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
.uso-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.uso-tile{background:var(--kz-c-surface);border:1px solid var(--kz-c-border);border-radius:16px;padding:14px 16px}
.uso-tile .k{font:var(--kz-text-body-s);color:var(--kz-c-text-2)}
.uso-tile .v{font:500 var(--kz-fs-xl)/1.1 var(--kz-font-display);margin:6px 0 2px;color:var(--kz-c-text);font-variant-numeric:tabular-nums}
.uso-tile .s{font-size:var(--kz-fs-xs);color:var(--kz-c-text-2);line-height:1.45}
.uso-meter{height:8px;border-radius:99px;background:var(--kz-c-surface-raised);overflow:hidden;margin:8px 0 4px;border:1px solid var(--kz-c-border)}
.uso-meter i{display:block;height:100%;border-radius:99px;background:var(--kz-c-accent)}
.uso-meter i.alto{background:var(--kz-c-warning-text)}.uso-meter i.critico{background:var(--kz-c-critical-text)}
.uso-panel{background:var(--kz-c-surface);border:1px solid var(--kz-c-border);border-radius:16px;padding:16px}
.uso-panel h3{margin:0 0 4px;font:var(--kz-text-h4);color:var(--kz-c-text)}
/* esqueleto mientras carga: la forma de la vista, sin cifras inventadas */
.uso-esq{display:flex;flex-direction:column;gap:16px}
.uso-esq i{display:block;border-radius:16px;background:var(--kz-c-surface);border:1px solid var(--kz-c-border);animation:uso-late 1.6s ease-in-out infinite}
@keyframes uso-late{50%{background:var(--kz-c-hover)}}
@media (prefers-reduced-motion:reduce){.uso-esq i{animation:none}}
.uso-esq .fila{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.uso-panel .nota{font-size:var(--kz-fs-xs);color:var(--kz-c-text-2);margin:0 0 12px;line-height:1.5}
.uso-dos{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:16px}
@media (max-width:880px){.uso-dos{grid-template-columns:1fr}}
.uso-ley{display:flex;gap:14px;flex-wrap:wrap;font-size:var(--kz-fs-xs);color:var(--kz-c-text-2);margin-bottom:8px}
.uso-ley span{display:inline-flex;align-items:center;gap:6px}.uso-ley i{width:10px;height:10px;border-radius:3px;display:inline-block}
.uso-svg{width:100%;height:auto;display:block;overflow:visible}
.uso-svg text{fill:var(--kz-c-text-2);font:var(--kz-fs-xs) var(--kz-font-ui)}
.uso-tip{position:fixed;pointer-events:none;background:var(--kz-c-surface);border:1px solid var(--kz-c-border-strong);border-radius:10px;padding:8px 10px;font-size:var(--kz-fs-xs);color:var(--kz-c-text);z-index:50;box-shadow:var(--kz-shadow-2);min-width:150px}
.uso-tip b{display:block;margin-bottom:4px}.uso-tip .f{display:flex;justify-content:space-between;gap:12px;color:var(--kz-c-text-2)}.uso-tip .f i{width:8px;height:8px;border-radius:2px;display:inline-block;margin-right:6px}
.uso-amb{display:flex;flex-direction:column;gap:12px}
.uso-amb .fila .t{display:flex;justify-content:space-between;font-size:var(--kz-fs-s);margin-bottom:5px}.uso-amb .fila .t b{font-weight:600}
.uso-amb .barra{height:12px;border-radius:4px;background:var(--kz-c-surface-raised);overflow:hidden}
.uso-amb .barra i{display:block;height:100%;border-radius:4px}
.uso-tabla{width:100%;border-collapse:collapse;font-size:var(--kz-fs-s)}
.uso-tabla th{font:600 var(--kz-fs-xs) var(--kz-font-mono);color:var(--kz-c-text-2);text-align:left;padding:8px 8px;border-bottom:1px solid var(--kz-c-border-strong)}
.uso-tabla td{padding:8px;border-bottom:1px solid var(--kz-c-border);vertical-align:top}
.uso-tabla td.n,.uso-tabla th.n{text-align:right;font-family:var(--kz-font-mono);white-space:nowrap}
.uso-chip{display:inline-flex;align-items:center;gap:6px;font-size:var(--kz-fs-xs);white-space:nowrap}.uso-chip i{width:8px;height:8px;border-radius:2px;display:inline-block}
.uso-chip small{color:var(--kz-c-text-2)}
.uso-os{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-top:6px}
.uso-os div{border:1px solid var(--kz-c-border);border-radius:12px;padding:10px 12px;font-size:var(--kz-fs-xs);color:var(--kz-c-text-2)}.uso-os b{display:block;font-size:var(--kz-fs-m);color:var(--kz-c-text);margin-bottom:2px}
.uso-cargando{padding:4px 0;text-align:left;color:var(--kz-c-text-2);font-size:var(--kz-fs-s)}
.uso-vacio{padding:var(--kz-space-6,24px) 0;max-width:62ch}.uso-vacio h3{margin:0 0 8px;font:var(--kz-text-h4);color:var(--kz-c-text)}.uso-vacio p{margin:0 0 8px;font:var(--kz-text-body);color:var(--kz-c-text-2)}
details.uso-det summary{cursor:pointer;font-size:var(--kz-fs-xs);color:var(--kz-c-text-2);margin-top:10px}
/* celular: área táctil mínima de 44 px */
@media (max-width:600px){.uso-top select{min-height:44px;min-width:44px}#view-uso summary{display:flex;align-items:center;min-height:44px}}
` }));

  // ------------------------------------------------------------ pestaña y vista
  const svgIco = '<svg class="osm-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>';
  const boton = el("button", { type: "button", innerHTML: svgIco + "Uso de IA" });
  boton.dataset.view = "uso"; boton.setAttribute("aria-pressed", "false");
  tabs.insertBefore(boton, tabs.querySelector('button[data-view="oficina"]') || null);
  const vista = el("section", { className: "view", id: "view-uso", ariaLabel: "Uso de IA: tokens por semana y por ámbito" });
  main.append(vista);
  tabs.addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-view]"); if (!b || b.dataset.view !== "uso") return;
    setTimeout(() => { if (!vista.classList.contains("active")) { tabs.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); document.querySelectorAll(".view").forEach((x) => x.classList.toggle("active", x === vista)); } }, 0);
  });

  const col = el("div", { className: "uso-col" });
  const selSem = el("select", { ariaLabel: "Semana", hidden: true }), bRef = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Actualizar" });
  const sello = el("span", { className: "uso-sello", ariaLive: "polite" });
  const top = el("div", { className: "uso-top" }, el("p", { className: "kz-lede", textContent: "Cuánto gastas por semana y en qué: el límite del plan, los tokens por día y por ámbito y lo que cuesta Korteza." }), sello, selSem, bRef);
  const esqueleto = () => el("div", { className: "uso-esq", ariaBusy: "true", ariaLabel: "Cargando el uso de la semana" },
    el("div", { className: "fila" }, ...[0, 1, 2, 3].map(() => el("i", { style: "height:118px" }))), el("i", { style: "height:300px" }), el("i", { style: "height:220px" }));
  const cuerpo = el("div", { className: "uso-col", style: "padding:0;width:100%" }, esqueleto());
  col.append(top, cuerpo); vista.append(col);
  const tip = el("div", { className: "uso-tip", hidden: true }); document.body.append(tip);

  let datos = null, semana = null, sondeo = null;
  async function cargar() {
    clearTimeout(sondeo);
    bRef.disabled = true; bRef.textContent = "Actualizando…"; sello.className = "uso-sello"; sello.textContent = "leyendo lo nuevo de tus sesiones…";
    try {
      const r = await fetch("/api/uso" + (semana ? "?semana=" + semana : "")); const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.mensaje || "respuesta " + r.status);
      if (j.indexando) {
        const p = j.progreso || {};
        cuerpo.replaceChildren(esqueleto()); cuerpo.insertAdjacentHTML("afterbegin", `<div class="uso-cargando">Leyendo tu historial de Claude Code por primera vez… ${p.total ? `${p.hechos} de ${p.total} registros` : ""}<br><small>Solo pasa una vez; después cada lectura procesa solo lo nuevo.</small></div>`);
        sondeo = setTimeout(cargar, 3000); return;
      }
      const antes = datos ? datos.totales.peticiones : null;
      datos = j;
      // Historial vacío (instalación nueva o carpeta sin sesiones): un vacío que dice qué hacer, no tablas en cero.
      if (!j.totales || !j.totales.peticiones && !(j.semanas || []).length) { vacio(); }
      else pintar();
      const nuevas = antes != null && j.semana.inicio === (semana || j.semana.inicio) ? j.totales.peticiones - antes : 0;
      sello.removeAttribute("title");
      sello.textContent = `actualizado a las ${new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}` + (nuevas > 0 ? ` · ${nuevas} ${nuevas === 1 ? "respuesta nueva" : "respuestas nuevas"}` : antes != null ? " · sin cambios desde la última lectura" : "");
    } catch (e) {
      // Con datos anteriores se conservan y el sello lo dice en neutro; sin ellos, la caja de error común de la consola.
      if (datos) { sello.textContent = `no pude actualizar a las ${new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}; ves lo último leído`; sello.title = "Detalle técnico: " + e.message; }
      else {
        sello.textContent = "";
        if (window.KZ && KZ.errorCarga) KZ.errorCarga(cuerpo, "el uso de la semana", e, cargar);
        else cuerpo.innerHTML = `<div class="uso-cargando">No pude leer el uso de la semana. Vuelve a intentar con «Actualizar».</div>`;
      }
    }
    finally { bRef.disabled = false; bRef.textContent = "Actualizar"; }
  }
  selSem.addEventListener("change", () => { semana = selSem.value; cargar(); });
  bRef.addEventListener("click", cargar);

  // Vacío con el componente común de la consola (KZ.vacio) y su propia acción; sin él, el vacío local.
  function vacio() {
    selSem.hidden = true;
    if (window.KZ && KZ.vacio) {
      const ir = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--primary", textContent: "Leer mis sesiones ahora", onclick: cargar });
      cuerpo.replaceChildren(KZ.vacio("Todavía no hay uso que medir", "Aquí verás los tokens de cada semana, cuánto es laboral y cuánto personal, las sesiones que más gastan y lo que cuesta Korteza. Se llena solo con tus sesiones de Claude Code en este equipo: abre una, trabaja un rato y vuelve.", ir));
      return;
    }
    cuerpo.replaceChildren(el("div", { className: "uso-vacio" },
      el("h3", { textContent: "Todavía no hay uso que medir" }),
      el("p", { textContent: "Aquí verás los tokens de cada semana, cuánto es laboral y cuánto personal, las sesiones que más gastan y lo que cuesta Korteza. Se llena solo con tus sesiones de Claude Code en este equipo." }),
      el("p", { textContent: "Abre una sesión de Claude Code, trabaja un rato y vuelve a esta pestaña: con «Actualizar» lee lo nuevo." })));
  }

  function pintar() {
    const d = datos, t = d.totales, tot = t.total || 1; selSem.hidden = false;
    selSem.innerHTML = (d.semanas.includes(d.semana.inicio) ? d.semanas : [d.semana.inicio, ...d.semanas]).map((s) => `<option value="${s}"${s === d.semana.inicio ? " selected" : ""}>Semana del ${fecha(s)}</option>`).join("");
    const lim = d.limite && d.limite.semanal;
    const nivel = lim ? (lim.pct >= 90 ? "critico" : lim.pct >= 70 ? "alto" : "") : "";
    const reinicio = lim && lim.reinicia ? new Date(lim.reinicia).toLocaleString("es-CO", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : "";
    const tiles = el("div", { className: "uso-tiles", innerHTML: `
      <div class="uso-tile"><div class="k">Límite semanal del plan</div>${lim ? `<div class="v">${nf.format(lim.pct)} %</div><div class="uso-meter" role="img" aria-label="${nf.format(lim.pct)} % usado"><i class="${nivel}" style="width:${Math.min(100, lim.pct)}%"></i></div><div class="s">Reinicia ${esc(reinicio)}${d.limite.cincoHoras ? ` · ventana de 5 h: ${nf.format(d.limite.cincoHoras.pct)} %` : ""}</div>` : `<div class="v">—</div><div class="s">${porQueSinLimite(d.limite)}</div>`}</div>
      <div class="uso-tile"><div class="k">Tokens de la semana</div><div class="v">${M(t.total)}</div><div class="s">${d.sesiones} sesiones · ${M(t.peticiones)} respuestas<br>re-leído ${M(t.releido)} (${nf.format(100 * t.releido / tot)} %) · salida ${M(t.salida)}</div></div>
      <div class="uso-tile"><div class="k">Costo equivalente</div><div class="v">${d.costo ? USD(d.costo) : "—"}</div><div class="s">Lo que costaría por API, según Claude Code. Con un plan no se paga aparte: sirve para comparar.</div></div>
      <div class="uso-tile"><div class="k">Costo de Korteza</div><div class="v">~${nf.format(d.os.pct)} %</div><div class="s">de lo re-leído · ~${M(d.os.tokens)} tokens (estimado)<br>${d.os.conOS} sesiones con Korteza, ${d.os.sinOS} sin</div></div>` });

    // barras apiladas por día
    const pDias = el("div", { className: "uso-panel" });
    pDias.append(el("h3", { textContent: "Tokens por día" }), el("p", { className: "nota", textContent: "Cada barra suma lo procesado ese día (entrada, escrito en caché, re-leído y salida), repartido por ámbito." }),
      el("div", { className: "uso-ley", innerHTML: ["laboral", "personal", "mixto"].map((k) => `<span><i style="background:${COL[k]}"></i>${NOM[k]}</span>`).join("") }));
    pDias.append(barras(d.porDia));
    const det = el("details", { className: "uso-det" }, el("summary", { textContent: "Ver como tabla" }));
    det.append(el("table", { className: "uso-tabla", innerHTML: `<thead><tr><th>Día</th><th class="n">Laboral</th><th class="n">Personal</th><th class="n">Mixto</th></tr></thead><tbody>${d.porDia.map((x) => `<tr><td>${fecha(x.dia)}</td><td class="n">${M(x.laboral)}</td><td class="n">${M(x.personal)}</td><td class="n">${M(x.mixto)}</td></tr>`).join("")}</tbody>` }));
    pDias.append(det);

    // reparto por ámbito
    const pAmb = el("div", { className: "uso-panel" }, el("h3", { textContent: "Personal vs. laboral" }),
      el("p", { className: "nota", textContent: "Por la carpeta de la sesión. Las de la carpeta central se reparten por su tema; las que no tienen un tema claro quedan como mixtas." }));
    const amb = el("div", { className: "uso-amb" });
    for (const k of ["laboral", "personal", "mixto"]) {
      const a = d.porAmbito[k], pct = 100 * a.total / tot;
      amb.append(el("div", { className: "fila", innerHTML: `<div class="t"><span class="uso-chip"><i style="background:${COL[k]}"></i><b>${NOM[k]}</b></span><span>${M(a.total)} · ${nf.format(pct)} %</span></div><div class="barra" role="img" aria-label="${NOM[k]} ${nf.format(pct)} %"><i style="width:${pct}%;background:${COL[k]}"></i></div>` }));
    }
    pAmb.append(amb);

    // sesiones más pesadas
    const pTop = el("div", { className: "uso-panel" }, el("h3", { textContent: "Las sesiones que más gastaron" }),
      el("p", { className: "nota", textContent: "El peso lo pone sobre todo lo re-leído: cada respuesta vuelve a leer la conversación entera. Una sesión muy larga cuesta más que muchas cortas; compactar o empezar otra ahorra." }));
    pTop.append(el("div", { style: "overflow:auto" }, el("table", { className: "uso-tabla", innerHTML: `<thead><tr><th>Sesión</th><th>Ámbito</th><th class="n">Tokens</th><th class="n">Salida</th><th class="n">Respuestas</th><th class="n">Costo eq.</th></tr></thead><tbody>${d.top.map((s) => `<tr><td>${esc(s.titulo)}<br><small style="color:var(--kz-c-text-2)">${esc(s.carpeta)}${s.os ? "" : " · sin Korteza"}</small></td><td><span class="uso-chip"><i style="background:${COL[s.ambito]}"></i>${NOM[s.ambito]}${s.porTema ? " <small>por tema</small>" : ""}</span></td><td class="n">${M(s.total)}</td><td class="n">${M(s.salida)}</td><td class="n">${s.req}</td><td class="n">${s.costo ? USD(s.costo) : "—"}</td></tr>`).join("") || '<tr><td colspan="6">Sin sesiones esta semana.</td></tr>'}</tbody>` })));

    // costo del OS
    const pOS = el("div", { className: "uso-panel" }, el("h3", { textContent: "¿Cuánto cuesta y cuánto rinde Korteza?" }),
      el("p", { className: "nota", innerHTML: `Estimado: lo que va fijo en cada petición de una sesión con Korteza (instrucciones globales, reglas siempre presentes y núcleo) más lo que inyectan los hooks y se vuelve a leer en cada turno. Lo que <b>ahorra</b> (menos vueltas, menos retrabajo) no se puede leer de estos registros: se ve comparando semanas con Korteza encendido y apagado.` }),
      el("div", { className: "uso-os", innerHTML: `<div><b>~${M(d.os.tokens)}</b>tokens atribuibles a Korteza</div><div><b>~${M(d.os.fijoPorPeticion)}</b>fijos por petición</div><div><b>~${M(d.os.hooks)}</b>de hooks re-leídos</div><div><b>~${nf.format(d.os.pct)} %</b>de lo re-leído en la semana</div>` }));

    cuerpo.replaceChildren(tiles, el("div", { className: "uso-dos" }, pDias, pAmb), pTop, pOS);
  }

  // Por qué no hay porcentaje, según el testigo que deja uso-limites.js cada vez que corre la línea de estado.
  function porQueSinLimite(l) {
    const t = l && l.testigo;
    if (!t) return "La línea de estado todavía no ha pasado por <code>uso-limites.js</code>. Se activa en la próxima sesión de Claude Code que abras (las que ya estaban abiertas siguen con la línea anterior).";
    const hace = Math.round((Date.now() - t.ultima) / 60000), cuando = hace < 1 ? "hace menos de un minuto" : hace < 120 ? `hace ${hace} min` : `hace ${Math.round(hace / 60)} h`;
    if (!t.trae) return `La línea de estado sí corre (${cuando}), pero Claude Code no le está mandando el límite del plan. Solo lo manda en planes Pro, Max y Ultra y después de la primera respuesta de la sesión; con otra clase de cuenta este dato no existe.`;
    return `La línea de estado corre (${cuando}) y trae el dato, pero la ventana semanal ya se reinició o no vino: aparecerá con la próxima respuesta.`;
  }

  function barras(dias) {
    const W = 640, H = 230, pl = 46, pb = 26, pt = 10, ancho = W - pl - 8, alto = H - pb - pt;
    const max = Math.max(1, ...dias.map((x) => x.laboral + x.personal + x.mixto));
    const paso = Math.pow(10, Math.floor(Math.log10(max))), techo = Math.ceil(max / paso) * paso;
    const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "uso-svg"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Tokens por día y por ámbito");
    let h = "";
    for (let i = 0; i <= 4; i++) { const v = techo * i / 4, y = pt + alto - alto * i / 4; h += `<line x1="${pl}" x2="${W - 8}" y1="${y}" y2="${y}" stroke="var(--kz-c-border)"/><text x="${pl - 6}" y="${y + 4}" text-anchor="end">${M(v)}</text>`; }
    const bw = Math.min(56, ancho / dias.length * 0.6);
    dias.forEach((x, i) => {
      const cx = pl + ancho * (i + 0.5) / dias.length; let y = pt + alto;
      const partes = ["laboral", "personal", "mixto"].filter((k) => x[k] > 0);
      partes.forEach((k, j) => {
        const hh = alto * x[k] / techo, arriba = j === partes.length - 1, gap = j > 0 ? 2 : 0;
        const y0 = y - hh, alto2 = Math.max(0, hh - gap);
        h += arriba && alto2 > 4 ? `<path d="M${cx - bw / 2},${y0 + 4 + gap} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${alto2 - 4} h${-bw} z" fill="${COL[k]}"/>` : `<rect x="${cx - bw / 2}" y="${y0 + gap}" width="${bw}" height="${alto2}" fill="${COL[k]}"/>`;
        y = y0;
      });
      h += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${fecha(x.dia)}</text><rect class="hit" data-i="${i}" x="${cx - ancho / dias.length / 2}" y="${pt}" width="${ancho / dias.length}" height="${alto}" fill="transparent"/>`;
    });
    svg.innerHTML = h;
    svg.addEventListener("mousemove", (e) => {
      const r = e.target.closest && e.target.closest(".hit"); if (!r) { tip.hidden = true; return; }
      const x = dias[+r.dataset.i];
      tip.innerHTML = `<b>${fecha(x.dia)}</b>${["laboral", "personal", "mixto"].map((k) => `<div class="f"><span><i style="background:${COL[k]}"></i>${NOM[k]}</span><span>${M(x[k])}</span></div>`).join("")}<div class="f" style="margin-top:4px;color:var(--kz-c-text)"><span>Total</span><span>${M(x.laboral + x.personal + x.mixto)}</span></div>`;
      tip.hidden = false; tip.style.left = Math.min(innerWidth - 190, e.clientX + 14) + "px"; tip.style.top = e.clientY + 14 + "px";
    });
    svg.addEventListener("mouseleave", () => { tip.hidden = true; });
    return svg;
  }

  new MutationObserver(() => { if (vista.classList.contains("active")) cargar(); else { tip.hidden = true; clearTimeout(sondeo); } }).observe(vista, { attributes: true, attributeFilter: ["class"] });
  if (vista.classList.contains("active")) cargar();
})();
