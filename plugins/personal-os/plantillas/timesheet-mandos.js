/*
 * timesheet-mandos.js — panel «Timesheet del día» en MANDOS (lo inyecta os-servidor.js después de consola-app.js).
 *
 * «Generar borrador» pide GET /api/timesheet/borrador (el comando del usuario en config.json → servidor.timesheet.borrador
 * arma los tramos desde la bitácora). Cada tramo se revisa y se edita aquí: horas, clave, categoría, cliente y qué se hizo;
 * se agregan tramos en los huecos y se quitan los que no van. Nada se escribe hasta «Aceptar y llevar al libro» (CO-045),
 * que manda los tramos a POST /api/timesheet/aceptar. El borrador sin aceptar se guarda en este navegador por fecha.
 * Clases con prefijo tsm- (CO-099).
 */
(function () {
  "use strict";
  if (!window.OS_TOKEN) return;
  const TOKEN = window.OS_TOKEN;
  const vMandos = document.getElementById("view-mandos"); if (!vMandos) return;
  const el = (tag, props, ...hijos) => { const e = document.createElement(tag); Object.assign(e, props || {}); for (const h of hijos) if (h != null) e.append(h); return e; };
  const hoy = () => new Date().toLocaleDateString("en-CA");
  // Confirmación con el diálogo único de la consola; sin él, el nativo.
  const preguntar = (titulo, texto) => (window.KZ && window.KZ.confirmar) ? window.KZ.confirmar(titulo, texto) : Promise.resolve(confirm(texto));
  const min = (h) => { const [a, b] = String(h || "").split(":").map(Number); return Number.isFinite(a) && Number.isFinite(b) ? a * 60 + b : null; };

  document.head.append(el("style", { textContent: `
.tsm-panel{background:linear-gradient(180deg,rgba(17,26,41,.75),rgba(15,22,34,.75));border:1px solid var(--line);border-radius:16px;padding:16px}
.tsm-cab{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px}
.tsm-cab h3{margin:0;font:600 15px var(--sans);flex:1}
.tsm-nota{font-size:12.5px;color:var(--muted-2);margin:0 0 10px;line-height:1.5}
.tsm-btn{appearance:none;font:600 12.5px var(--sans);background:var(--panel-2);color:var(--ink);border:1px solid var(--line-strong);border-radius:10px;padding:7px 12px;cursor:pointer}
.tsm-btn:hover{border-color:var(--synapse)}.tsm-btn.prim{background:var(--synapse);border-color:var(--synapse);color:#04201d}.tsm-btn:disabled{opacity:.45;cursor:default}
.tsm-btn:focus-visible,.tsm-panel input:focus-visible,.tsm-panel select:focus-visible{outline:2px solid var(--synapse);outline-offset:1px}
.tsm-panel input,.tsm-panel select{font:13px var(--sans);background:var(--panel-2);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:5px 7px;min-width:0}
.tsm-panel input[type=time]{width:92px}.tsm-panel input.clave{width:118px;font-family:var(--mono)}
.tsm-tabla{width:100%;border-collapse:collapse;font-size:13px}
.tsm-tabla th{font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--muted);text-align:left;padding:6px;border-bottom:1px solid var(--line-strong)}
.tsm-tabla td{padding:5px 6px;border-bottom:1px solid var(--line);vertical-align:middle}
.tsm-tabla td.tarea input{width:100%}
.tsm-tabla tr.fuera td{opacity:.4}
.tsm-conf{font:11px var(--mono);padding:2px 7px;border-radius:99px;border:1px solid var(--line-strong);color:var(--muted-2);white-space:nowrap}
.tsm-conf.alta{color:var(--ok,#3ee08f);border-color:rgba(62,224,143,.4)}.tsm-conf.baja{color:var(--r1);border-color:rgba(246,199,96,.45)}
.tsm-huecos{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}
.tsm-huecos button{font:12px var(--mono);background:none;border:1px dashed var(--line-strong);color:var(--muted-2);border-radius:8px;padding:4px 8px;cursor:pointer}
.tsm-huecos button:hover{border-color:var(--synapse);color:var(--ink)}
.tsm-pie{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px}.tsm-pie .esp{flex:1}
.tsm-res{font-size:13px}.tsm-res.ok{color:var(--ok,#3ee08f)}.tsm-res.error{color:var(--r3)}
.tsm-x{background:none;border:0;color:var(--muted);cursor:pointer;font-size:15px}.tsm-x:hover{color:var(--r3)}
` }));

  const fecha = el("input", { type: "date", value: hoy(), ariaLabel: "Día del timesheet" });
  const bGen = el("button", { type: "button", className: "tsm-btn prim", textContent: "Generar borrador" });
  const cuerpo = el("div");
  const panel = el("section", { className: "tsm-panel", id: "tsm-panel", ariaLabel: "Timesheet del día" },
    el("div", { className: "tsm-cab" }, el("h3", { textContent: "Timesheet del día" }), fecha, bGen),
    el("p", { className: "tsm-nota", textContent: "Arma los tramos desde la bitácora (horas, claves de Jira y lo que se hizo). Revísalos y edítalos: nada se escribe hasta «Aceptar y llevar al libro», que los deja como líneas TS en la bitácora y los pasa al libro como día parcial. El cierre del día con la agenda sigue en /timesheet." }),
    cuerpo);
  // Arriba de Mandos, una sola vez (la vista la arma consola-app.js antes de este script).
  const colocar = () => { const col = vMandos.querySelector(".osm-col") || vMandos; if (!panel.isConnected) col.insertBefore(panel, col.firstChild); };
  colocar(); new MutationObserver(colocar).observe(vMandos, { childList: true });

  let B = null;   // { fecha, filas, huecos, categorias, clientes, personal_min, aviso }
  const CLAVE = (f) => "os-ts-borrador-" + f;
  const guardar = () => { try { if (B) localStorage.setItem(CLAVE(B.fecha), JSON.stringify(B)); } catch (_) { /* sin almacenamiento */ } };
  const olvidar = (f) => { try { localStorage.removeItem(CLAVE(f)); } catch (_) { /* nada */ } };
  const recuperar = (f) => { try { return JSON.parse(localStorage.getItem(CLAVE(f)) || "null"); } catch (_) { return null; } };

  async function generar() {
    const f = fecha.value || hoy();
    const previo = recuperar(f);
    if (previo && previo.filas && previo.filas.length && !(await preguntar("Reemplazar el borrador", "Ya hay un borrador sin aceptar para ese día. ¿Lo reemplazo por uno nuevo desde la bitácora?"))) { B = previo; return pintar(); }
    bGen.disabled = true; bGen.textContent = "Generando…";
    try {
      const r = await fetch("/api/timesheet/borrador?fecha=" + encodeURIComponent(f)); const j = await r.json();
      if (r.status === 404) { cuerpo.innerHTML = '<p class="tsm-nota">El borrador de timesheet no está configurado (config.json → servidor.timesheet).</p>'; return; }
      if (!r.ok || j.ok === false) throw new Error(j.mensaje || "respuesta " + r.status);
      B = { ...j, filas: (j.filas || []).map((x) => ({ ...x, incluir: true })) }; guardar(); pintar();
    } catch (e) { cuerpo.innerHTML = `<p class="tsm-res error">No pude generar el borrador: ${String(e.message).replace(/</g, "&lt;")}</p>`; }
    finally { bGen.disabled = false; bGen.textContent = "Generar borrador"; }
  }
  bGen.addEventListener("click", generar);
  fecha.addEventListener("change", () => { const p = recuperar(fecha.value); if (p) { B = p; pintar(); } else { B = null; cuerpo.replaceChildren(); } });
  { const p = recuperar(hoy()); if (p) { B = p; } }

  function opciones(lista, valor) { return [...new Set([...(lista || []), valor].filter(Boolean))].map((x) => el("option", { value: x, textContent: x, selected: x === valor })); }
  function pintar() {
    if (!B) return cuerpo.replaceChildren();
    if (B.aviso && !B.filas.length) { cuerpo.replaceChildren(el("p", { className: "tsm-nota", textContent: B.aviso })); return; }
    const tabla = el("table", { className: "tsm-tabla" });
    tabla.append(el("thead", { innerHTML: "<tr><th></th><th>Desde</th><th>Hasta</th><th>Clave</th><th>Categoría</th><th>Cliente</th><th>Qué se hizo</th><th>Confianza</th><th></th></tr>" }));
    const tb = el("tbody");
    B.filas.sort((a, b) => (min(a.desde) || 0) - (min(b.desde) || 0)).forEach((f, i) => {
      const tr = el("tr", { className: f.incluir ? "" : "fuera" });
      const inc = el("input", { type: "checkbox", checked: f.incluir, title: "Incluir este tramo", onchange: () => { f.incluir = inc.checked; guardar(); pintar(); } });
      const campo = (k, props) => { const c = el("input", { ...props, value: f[k] || "", oninput: () => { f[k] = c.value; guardar(); resumen(); } }); return c; };
      const sel = (k, lista) => { const s = el("select", { onchange: () => { f[k] = s.value; guardar(); } }, ...opciones(lista, f[k])); return s; };
      tr.append(el("td", {}, inc), el("td", {}, campo("desde", { type: "time" })), el("td", {}, campo("hasta", { type: "time" })),
        el("td", {}, campo("jira", { className: "clave", placeholder: "sin issue" })), el("td", {}, sel("categoria", B.categorias)), el("td", {}, sel("cliente", B.clientes)),
        el("td", { className: "tarea" }, campo("tarea", { placeholder: "qué se hizo" })),
        el("td", {}, el("span", { className: "tsm-conf " + (f.confianza || ""), title: f.motivo || "", textContent: f.confianza || "manual" })),
        el("td", {}, el("button", { type: "button", className: "tsm-x", title: "Quitar el tramo", textContent: "✕", onclick: () => { B.filas.splice(B.filas.indexOf(f), 1); guardar(); pintar(); } })));
      tb.append(tr);
    });
    tabla.append(tb);
    const huecos = el("div", { className: "tsm-huecos" });
    if ((B.huecos || []).length) {
      huecos.append(el("span", { className: "tsm-nota", style: "margin:0 4px 0 0", textContent: "Huecos de la jornada:" }));
      B.huecos.forEach((h) => huecos.append(el("button", { type: "button", title: "Agregar un tramo en este hueco", textContent: `+ ${h.desde}-${h.hasta}`, onclick: () => {
        B.filas.push({ desde: h.desde, hasta: h.hasta, jira: "", categoria: "", cliente: (B.clientes || [])[0] || "", tarea: "", confianza: "", incluir: true });
        B.huecos = B.huecos.filter((x) => x !== h); guardar(); pintar(); } })));
    }
    huecos.append(el("button", { type: "button", textContent: "+ tramo", onclick: () => { B.filas.push({ desde: "", hasta: "", jira: "", categoria: "", cliente: "", tarea: "", confianza: "", incluir: true }); guardar(); pintar(); } }));
    const total = el("span", { className: "tsm-nota", style: "margin:0" }), res = el("span", { className: "tsm-res" });
    const bAc = el("button", { type: "button", className: "tsm-btn prim", textContent: "Aceptar y llevar al libro" });
    const bDes = el("button", { type: "button", className: "tsm-btn", textContent: "Descartar borrador", onclick: async () => { if (await preguntar("Descartar el borrador", "¿Descarto este borrador? No se escribió nada todavía.")) { olvidar(B.fecha); B = null; pintar(); } } });
    bAc.onclick = async () => {
      const filas = B.filas.filter((f) => f.incluir);
      if (!filas.length) return;
      if (!(await preguntar("Llevar al libro", `Se escriben ${filas.length} línea(s) TS en la bitácora del ${B.fecha} y se llevan al libro como día parcial. ¿Sigo?`))) return;
      bAc.disabled = true; res.className = "tsm-res"; res.textContent = "Escribiendo…";
      try {
        const r = await fetch("/api/timesheet/aceptar", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify({ fecha: B.fecha, filas }) });
        const j = await r.json();
        res.className = "tsm-res " + (j.ok ? "ok" : "error"); res.textContent = j.mensaje || (j.ok ? "listo" : "no se pudo");
        if (j.ok) { olvidar(B.fecha); B = null; setTimeout(pintar, 4000); }
      } catch (e) { res.className = "tsm-res error"; res.textContent = "No se pudo: " + e.message; }
      finally { bAc.disabled = false; }
    };
    function resumen() {
      const m = B.filas.filter((f) => f.incluir).reduce((s, f) => s + Math.max(0, (min(f.hasta) || 0) - (min(f.desde) || 0)), 0);
      total.textContent = `${B.filas.filter((f) => f.incluir).length} tramo(s) · ${(m / 60).toFixed(2)} h` + (B.personal_min ? ` · ${B.personal_min} min personales fuera del timesheet` : "");
    }
    resumen();
    cuerpo.replaceChildren(el("div", { style: "overflow:auto" }, tabla), huecos, el("div", { className: "tsm-pie" }, total, el("span", { className: "esp" }), res, bDes, bAc));
  }
  if (B) pintar();
})();
