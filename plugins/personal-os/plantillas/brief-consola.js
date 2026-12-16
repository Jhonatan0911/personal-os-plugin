/*
 * brief-consola.js — el brief del día sale de la consola, sin abrir una sesión de Claude (01/12/2026).
 *
 * Lo inyecta os-servidor.js al servir la consola. Suma dos piezas, con clases propias obr- (CO-099):
 *  1. Arriba de HOY (solo en esa pestaña), una barra con el estado del brief y «Generar brief»: lanza la acción `brief` del servidor (Claude en headless, solo lectura
 *     externa), muestra el avance y recarga la consola al terminar. Un brief a la vez (CO-104). Brief y barrido de
 *     correo no corren juntos: si el barrido está corriendo, el clic deja el brief en cola, lo dice en la barra y lo
 *     lanza solo al terminar el barrido. El botón nunca queda deshabilitado sin decir por qué.
 *  2. En HOY, debajo de la prioridad, la pregunta del brief: «¿Cuál va a ser tu prioridad #1 hoy?», con las opciones
 *     que el brief dejó en `_datos/prioridad-propuesta.json` (la recomendada primero) más «Otra». Nada se guarda
 *     hasta el botón Guardar (CO-045). Sin servidor (la consola abierta como archivo) no aparece nada.
 */
(function () {
  "use strict";
  if (!window.OS_TOKEN) return;
  const TOKEN = window.OS_TOKEN;
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, props, ...hijos) => { const e = document.createElement(tag); Object.assign(e, props || {}); for (const h of hijos) if (h != null) e.append(h); return e; };
  const pad = (n) => String(n).padStart(2, "0");
  const humanoE = (e) => (window.KZ && KZ.humano ? KZ.humano(e) : String(e && e.message || e));
  const hoyLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const horaDe = (iso) => new Date(iso).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  document.head.append(el("style", { textContent: `
.obr-gen{appearance:none;display:inline-flex;align-items:center;gap:8px;font:600 var(--kz-fs-s)/1 var(--kz-font-ui);background:var(--kz-c-accent);color:var(--kz-c-text-on-brand);border:1px solid var(--kz-c-accent);border-radius:10px;padding:8px 14px;cursor:pointer;white-space:nowrap;min-height:38px}
.obr-gen:hover{box-shadow:none}
.obr-gen:focus-visible{outline:2px solid var(--kz-c-text);outline-offset:2px}
.obr-gen[aria-busy=true]{background:var(--kz-c-surface-raised);color:var(--kz-c-accent);cursor:progress}
.obr-gen[aria-busy=true] .obr-ico{animation:obr-gira 1.1s linear infinite}
.obr-gen .obr-ico{width:14px;height:14px;flex:none}
.obr-gen:disabled:not([aria-busy=true]){background:var(--kz-c-surface-raised);color:var(--kz-c-accent);cursor:not-allowed}
.obr-gen.obr-cola{background:var(--kz-c-surface-raised);color:var(--kz-c-accent)}
.obr-gen.obr-cola .obr-ico{animation:obr-gira 2.4s linear infinite}
@keyframes obr-gira{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.obr-gen[aria-busy=true] .obr-ico,.obr-gen.obr-cola .obr-ico{animation:none}}
.obr-barra{position:relative;overflow:hidden;display:flex;align-items:center;gap:12px;flex-wrap:wrap;border-radius:12px;padding:10px 12px 10px 14px;border:1px solid var(--kz-c-border);background:var(--kz-c-surface)}
.obr-barra .obr-estado{flex:1 1 260px;font-size:var(--kz-fs-s);line-height:1.5;color:var(--kz-c-text-2)}
.obr-barra.trab{border-color:color-mix(in srgb,var(--kz-c-accent) 55%,transparent);box-shadow:none}
.obr-barra.trab .obr-estado{color:var(--kz-c-accent)}
.obr-barra.ok{border-color:color-mix(in srgb,var(--kz-c-success) 50%,transparent)}.obr-barra.ok .obr-estado{color:var(--kz-c-success-text)}
.obr-barra.error{border-color:color-mix(in srgb,var(--kz-c-critical) 50%,transparent)}.obr-barra.error .obr-estado{color:var(--kz-c-critical-text)}
.obr-barra .obr-prog{position:absolute;left:0;right:0;bottom:0;height:3px;background:color-mix(in srgb,var(--kz-c-accent) 12%,transparent);display:none}
.obr-barra.trab .obr-prog{display:block}
.obr-barra .obr-prog::after{content:"";position:absolute;top:0;bottom:0;width:30%;background:var(--kz-c-accent);border-radius:3px;animation:obr-va 1.6s ease-in-out infinite}
@keyframes obr-va{0%{left:-30%}100%{left:100%}}
@media (prefers-reduced-motion:reduce){.obr-barra .obr-prog::after{animation:none;left:0;width:100%;opacity:.6}}
.obr-prio{background:var(--kz-c-surface);border:1px solid color-mix(in srgb,var(--kz-c-accent) 45%,transparent);border-radius:14px;padding:16px 18px;display:flex;flex-direction:column;gap:10px}
.obr-prio h2{margin:0;font:var(--kz-text-h4);color:var(--kz-c-text)}
.obr-prio .obr-sub{margin:0;font-size:var(--kz-fs-s);color:var(--kz-c-text-2)}
.obr-op{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;align-items:start;padding:11px 13px;border:1px solid var(--kz-c-border);border-radius:12px;background:var(--kz-c-surface);cursor:pointer}
.obr-op:hover{border-color:var(--kz-c-border-strong)}
.obr-op:has(input:checked){border-color:var(--kz-c-text);background:var(--kz-c-surface-raised)}
.obr-op>input[type=radio]{margin:3px 0 0;accent-color:var(--kz-c-accent);width:16px;height:16px}
.obr-op .obr-v{font-size:var(--kz-fs-s);font-weight:600;line-height:1.4}
.obr-op .obr-n{grid-column:2;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);line-height:1.5}
.obr-op .obr-tag{display:inline-block;margin-left:8px;font:var(--kz-text-caption);color:var(--kz-c-text-2);border:1px solid var(--kz-c-border-strong);border-radius:20px;padding:1px 8px;vertical-align:2px}
.obr-op .obr-amb{font:var(--kz-text-caption);color:var(--kz-c-text-2)}
.obr-otra{grid-column:2;display:grid;gap:6px}
.obr-otra input,.obr-otra select{font:inherit;font-size:var(--kz-fs-s);color:var(--kz-c-text);background:var(--kz-c-bg);border:1px solid var(--kz-c-border-strong);border-radius:9px;padding:8px 10px}
.obr-otra input:focus-visible,.obr-otra select:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:1px}
.obr-pie{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.obr-pie .obr-msg{flex:1;font-size:var(--kz-fs-xs);color:var(--kz-c-text-2)}
.obr-cambiar{appearance:none;align-self:flex-start;text-align:left;background:none;border:0;padding:0;margin-top:8px;font:inherit;font-size:var(--kz-fs-xs);color:var(--kz-c-text);cursor:pointer;text-decoration:underline;text-underline-offset:3px}
/* celular: área táctil mínima de 44 px */
@media (max-width:600px){.obr-gen{min-height:44px}.obr-cambiar{display:inline-flex;align-items:center;min-height:44px;margin-top:0}}
` }));

  // ------------------------------------------------------------ 1. botón «Generar brief» (arriba de HOY, a la derecha)
  // Va dentro de HOY y no en la cabecera: en las otras pestañas no aporta (pedido del 01/12/2026).
  const col = $("#view-hoy .hoy-col"), prioBox = $("#hoy-prio");
  if (!col) return;
  const ICO = '<svg class="obr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/></svg>';
  const btn = el("button", { type: "button", className: "obr-gen", title: "Corre el brief del día: lee Jira, Outlook y Teams en solo lectura, regenera el tablero y te pregunta la prioridad #1" });
  btn.innerHTML = ICO; const txt = el("span", { className: "obr-txt", textContent: "Generar brief" }); btn.append(txt);
  // Sin data-trabajo: el candado genérico de salud.js lo deshabilitaba en silencio mientras corría el barrido y el
  // clic no hacía nada visible. Este botón lleva su propio candado con la cola de abajo.
  btn.setAttribute("aria-label", "Generar o recargar el brief y las prioridades del día");
  const estadoTxt = el("div", { className: "obr-estado", role: "status", textContent: "Brief del día: aún no se ha generado desde la consola." });
  estadoTxt.setAttribute("aria-live", "polite");
  const barra = el("div", { className: "obr-barra" }, estadoTxt, btn, el("div", { className: "obr-prog", ariaHidden: "true" }));
  col.prepend(barra);

  let reloj = null, tic = null, enCola = false, relojCola = null, fallos = 0, ultimoAviso = "";
  function pintarCorriendo(desde) {
    enCola = false; clearTimeout(relojCola); btn.classList.remove("obr-cola");
    btn.setAttribute("aria-busy", "true"); btn.disabled = true;
    const t0 = new Date(desde).getTime();
    clearInterval(tic);
    const pinta = () => {
      const s = Math.max(0, Math.round((Date.now() - t0) / 1000)), t = `${Math.floor(s / 60)}:${pad(s % 60)}`;
      txt.textContent = `Generando… ${t}`;
      estadoTxt.textContent = `Generando el brief (desde las ${horaDe(desde)}, van ${t}): cruza Jira, Outlook y Teams en solo lectura y suele tardar varios minutos. Puedes seguir usando la consola; se recarga sola al terminar.`;
    };
    barra.className = "obr-barra trab"; pinta(); tic = setInterval(pinta, 1000);
  }
  function pintarQuieto() {
    enCola = false; clearTimeout(relojCola); btn.classList.remove("obr-cola");
    btn.removeAttribute("aria-busy"); btn.disabled = false; clearInterval(tic); txt.textContent = "Generar brief";
  }
  function pintarError(texto) { pintarQuieto(); barra.className = "obr-barra error"; estadoTxt.textContent = texto; }

  const getJ = async (ruta) => { const r = await fetch(ruta, { cache: "no-store" }); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); };
  const estadoBrief = () => getJ("/api/brief/estado");
  const estadoBarrido = () => getJ("/api/barrido/estado").catch(() => ({}));

  // Sigue el brief que corre hasta que termina; si el servidor deja de responder lo dice, sin dejar de intentarlo.
  function seguir() {
    clearTimeout(reloj);
    reloj = setTimeout(async () => {
      let e;
      try { e = await estadoBrief(); fallos = 0; }
      catch (_) {
        if (++fallos >= 3) estadoTxt.textContent = "El servidor local de la consola no responde; sigo intentando. Si se reinició, el brief se cortó: recarga la página (Ctrl+R).";
        return seguir();
      }
      if (e.en_curso) return seguir();
      if (e.ok) { pintarQuieto(); btn.disabled = true; barra.className = "obr-barra ok"; estadoTxt.textContent = "✓ Brief listo: recargando la consola…"; setTimeout(() => location.reload(), 900); }
      else pintarError(`El brief no terminó: ${e.mensaje || "sin detalle"}. El registro está en automation/last_brief_matutino.log.`);
    }, 4000);
  }

  // Cola: brief y barrido no corren juntos (el brief también barre el correo). El clic durante el barrido no se pierde.
  function pintarCola(desdeBarrido) {
    enCola = true; clearInterval(tic);
    btn.removeAttribute("aria-busy"); btn.disabled = false; btn.classList.add("obr-cola");
    txt.textContent = "En cola · cancelar";
    barra.className = "obr-barra trab";
    estadoTxt.textContent = `Brief en cola: el barrido de correo y Teams está corriendo${desdeBarrido ? " desde las " + horaDe(desdeBarrido) : ""} (tarda unos minutos). El brief se lanza solo cuando termine; pulsa el botón para cancelar la espera.`;
  }
  function esperarBarrido() {
    clearTimeout(relojCola);
    relojCola = setTimeout(async () => {
      if (!enCola) return;
      const b = await estadoBarrido();
      if (!enCola) return;
      if (b.en_curso) return esperarBarrido();
      lanzar();
    }, 4000);
  }

  async function lanzar() {
    enCola = false; clearTimeout(relojCola); btn.classList.remove("obr-cola");
    btn.setAttribute("aria-busy", "true"); btn.disabled = true; txt.textContent = "Lanzando…";
    barra.className = "obr-barra trab"; estadoTxt.textContent = "Lanzando el brief…";
    try {
      const r = await fetch("/api/accion/brief-consola", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: "{}" });
      const j = await r.json().catch(() => ({ ok: false, mensaje: window.KZ && KZ.mensajeHttp ? KZ.mensajeHttp(r.status) : `el servidor local respondió ${r.status}` }));
      if (r.status === 403) j.mensaje = "el servidor se reinició: recarga la página (Ctrl+R) y vuelve a pulsar";
      if (j.en_curso) j.ok = true;   // si el servidor dice que corre, corre (un servidor viejo devolvía ok:null aquí)
      if (!j.ok) return pintarError(`No se pudo lanzar el brief: ${j.mensaje || "sin detalle"}`);
      pintarCorriendo(j.desde || new Date().toISOString()); seguir();
      if (window.KZ && KZ.vigilarTrabajos) KZ.vigilarTrabajos();   // el resto de la consola bloquea el barrido manual
    } catch (e) { pintarError(`No se pudo lanzar el brief: ${humanoE(e)}`); }
  }

  btn.addEventListener("click", async () => {
    if (enCola) { pintarQuieto(); barra.className = "obr-barra"; estadoTxt.textContent = ultimoAviso || "Espera cancelada: el brief no se lanzó."; return; }
    if (btn.disabled) return;
    btn.setAttribute("aria-busy", "true"); btn.disabled = true; txt.textContent = "Comprobando…";
    // primero se mira el brief y el barrido en vivo: el estado de la página puede tener un minuto de viejo
    let e = {}, b = {};
    try { [e, b] = await Promise.all([estadoBrief(), estadoBarrido()]); }
    catch (err) { return pintarError(`No se pudo lanzar el brief: la consola no logra hablar con su servidor local (${humanoE(err)}). Vuelve a abrirla con /consola.`); }
    if (e.en_curso) { pintarCorriendo(e.desde || new Date().toISOString()); seguir(); return; }
    if (b.en_curso) { pintarCola(b.desde); esperarBarrido(); return; }
    lanzar();
  });

  Promise.all([estadoBrief(), getJ("/api/estado").catch(() => null), estadoBarrido()]).then(([e, est, b]) => {
    if (!e.disponible) { barra.hidden = true; return; }
    if (e.en_curso) { pintarCorriendo(e.desde); seguir(); return; }
    if (e.termino && e.ok === false) { barra.className = "obr-barra error"; estadoTxt.textContent = `El último brief (${horaDe(e.termino)}) no terminó: ${e.mensaje || "sin detalle"}.`; return; }
    const t = est && est.tablero && est.tablero.md ? new Date(est.tablero.md) : null;
    if (!t) return;
    const deHoy = t.toDateString() === new Date().toDateString();
    ultimoAviso = deHoy ? `Brief de hoy generado a las ${horaDe(t)} · recárgalo si cambió algo.`
      : `El último brief es del ${t.toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit" })}: genera el de hoy.`;
    estadoTxt.textContent = ultimoAviso + (b && b.en_curso ? " Ahora corre el barrido de correo y Teams: si pulsas, el brief queda en cola y arranca al terminar." : "");
    if (!deHoy) barra.className = "obr-barra error";
  }).catch(() => { /* el pie de la consola ya avisa si el servidor no responde */ });

  // ------------------------------------------------------------ 2. la pregunta de la prioridad #1
  const AMB = { laboral: "Laboral", personal: "Personal", ambas: "Ambas" };
  const leer = (ruta) => fetch(ruta, { cache: "no-store" }).then((r) => (r.ok && r.status !== 204 ? r.json() : null)).catch(() => null);
  let caja = null, enlace = null;
  // El enlace «Fijar / Cambiar la prioridad de hoy» solo se ve con la pregunta cerrada: abierta, sobra.
  const cerrar = () => { if (caja) caja.remove(); caja = null; if (enlace) enlace.hidden = false; };

  function pregunta(propuesta, forzada) {
    if (caja) caja.remove();
    if (enlace) enlace.hidden = true;
    const ops = propuesta && Array.isArray(propuesta.opciones) ? propuesta.opciones.filter((o) => o && o.v).slice(0, 4) : [];
    const recomendada = ops.find((o) => o.recomendada) || null;
    const nombre = "obr-op-" + Date.now();
    const lista = el("div", { role: "radiogroup", ariaLabel: "Opciones de prioridad #1", style: "display:grid;gap:8px" });
    ops.forEach((o, i) => {
      const r = el("input", { type: "radio", name: nombre, value: String(i) });
      const v = el("div", { className: "obr-v" }, el("span", { className: "obr-amb", textContent: (AMB[o.ambito] || "Laboral") + " · " }), o.v);
      if (o.recomendada) v.append(el("span", { className: "obr-tag", textContent: "Recomendada" }));
      lista.append(el("label", { className: "obr-op" }, r, v, o.note ? el("div", { className: "obr-n", textContent: o.note }) : null));
    });
    const rOtra = el("input", { type: "radio", name: nombre, value: "otra" });
    const tOtra = el("input", { type: "text", maxLength: 300, placeholder: "Escribe tu prioridad #1 de hoy", ariaLabel: "Otra prioridad" });
    const sAmb = el("select", { ariaLabel: "Ámbito de la prioridad" }, ...Object.entries(AMB).map(([k, t]) => el("option", { value: k, textContent: t })));
    const nOtra = el("input", { type: "text", maxLength: 600, placeholder: "Por qué (opcional)", ariaLabel: "Por qué esa prioridad" });
    lista.append(el("label", { className: "obr-op" }, rOtra, el("div", { className: "obr-v", textContent: "Otra" }), el("div", { className: "obr-otra" }, tOtra, sAmb, nOtra)));

    const msg = el("span", { className: "obr-msg", role: "status" }); msg.setAttribute("aria-live", "polite");
    const guardar = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--primary", textContent: "Guardar", disabled: true });
    const ahoraNo = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: forzada ? "Cancelar" : "Ahora no" });
    const elegida = () => { const r = lista.querySelector("input[type=radio]:checked"); return r ? r.value : null; };
    const valida = () => { const e = elegida(); guardar.disabled = !e || (e === "otra" && !tOtra.value.trim()); msg.textContent = e ? "Sin guardar" : ""; };
    lista.addEventListener("change", valida); tOtra.addEventListener("input", () => { if (tOtra.value.trim()) rOtra.checked = true; valida(); });
    tOtra.addEventListener("focus", () => { rOtra.checked = true; valida(); });

    guardar.addEventListener("click", async () => {
      const e = elegida(); if (!e) return;
      const o = e === "otra" ? { ambito: sAmb.value, v: tOtra.value.trim(), note: nOtra.value.trim() } : ops[Number(e)];
      const cuerpo = { ambito: o.ambito || "laboral", v: o.v, note: o.note || "", recomendada: !!(recomendada && o === recomendada), recomendada_v: recomendada ? recomendada.v : "" };
      if (!recomendada) delete cuerpo.recomendada;
      guardar.disabled = true; msg.textContent = "Guardando…";
      try {
        const r = await fetch("/api/accion/prioridad-fijar", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify(cuerpo) });
        const j = await r.json().catch(() => ({ ok: false, mensaje: window.KZ && KZ.mensajeHttp ? KZ.mensajeHttp(r.status) : "el servidor local tuvo un error" }));
        if (!j.ok) { msg.textContent = `No se guardó: ${r.status === 403 ? "recarga la página (Ctrl+R)" : j.mensaje}`; guardar.disabled = false; return; }
        msg.textContent = "Guardada: recargando…"; setTimeout(() => location.reload(), 500);
      } catch (err) { msg.textContent = "No se guardó: la consola no logra hablar con su servidor local; vuelve a abrirla con /consola"; msg.title = "Detalle técnico: " + err.message; guardar.disabled = false; }
    });
    ahoraNo.addEventListener("click", () => {
      if (!forzada) { try { sessionStorage.setItem("obr-ahora-no", propuesta && propuesta.generado || "x"); } catch (_) { /* nada */ } }
      cerrar();
    });

    const sub = ops.length
      ? `El brief${propuesta.generado ? " de las " + horaDe(propuesta.generado) : ""} propone estas opciones. Elige una o escribe otra.`
      : "No hay propuesta del brief de hoy: escribe la tuya, o genera el brief para que te proponga opciones.";
    caja = el("section", { className: "obr-prio", ariaLabel: "Prioridad #1 del día" },
      el("h2", { textContent: "¿Cuál va a ser tu prioridad #1 hoy?" }), el("p", { className: "obr-sub", textContent: sub }),
      lista, el("div", { className: "obr-pie" }, msg, ahoraNo, guardar));
    (prioBox || barra).after(caja);
    if (forzada) caja.querySelector("input")?.focus();
  }

  Promise.all([leer("/estado/_datos/prioridad-propuesta.json"), leer("/estado/_datos/prioridad.json")]).then(([prop, fij]) => {
    const hoy = hoyLocal();
    const propHoy = prop && prop.fecha === hoy ? prop : null;
    if (prioBox) {
      enlace = el("button", { type: "button", className: "obr-cambiar", textContent: fij && fij.fecha === hoy ? "Cambiar la prioridad de hoy" : "Fijar la prioridad de hoy" });
      enlace.addEventListener("click", () => pregunta(propHoy, true));
      prioBox.append(enlace);
    }
    let callada = null; try { callada = sessionStorage.getItem("obr-ahora-no"); } catch (_) { /* nada */ }
    if (propHoy && !propHoy.resuelta && callada !== (propHoy.generado || "x")) pregunta(propHoy, false);
  });
})();
