/*
 * ram-consola.js — banner del vigía de RAM en la consola (5.1.0, plan «Dos equipos»).
 *
 * Lo inyecta os-servidor.js al servir la consola. Lee /api/ram/estado al abrir y cada minuto y, arriba de todas las
 * pestañas, muestra una franja (clases propias orm-, CO-099):
 *   · amarillo: memoria baja y qué procesos pesan más;
 *   · rojo: además, propone derivar el frente al PC2 (checkpoint y luego derivar.js);
 *   · sin latido (más de 5 min): el reloj de RAM no late (CO-070).
 * En verde, en un equipo worker, con el vigía apagado o sin servidor (consola abierta como archivo) no aparece nada.
 */
(function () {
  "use strict";
  if (!window.OS_TOKEN) return;
  const el = (tag, props, ...hijos) => { const e = document.createElement(tag); Object.assign(e, props || {}); for (const h of hijos) if (h != null) e.append(h); return e; };
  const coma = (n) => String(n).replace(".", ",");
  const hora = (iso) => new Date(iso).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  document.head.append(el("style", { textContent: `
.orm-banda{position:sticky;top:0;z-index:50;display:flex;gap:12px;align-items:flex-start;padding:10px 16px;font-size:var(--kz-fs-s);line-height:1.5;border-bottom:1px solid var(--kz-c-border);color:var(--kz-c-text)}
.orm-banda[hidden]{display:none}
.orm-banda.amarillo{background:var(--r1-suave,color-mix(in srgb,var(--kz-c-warning) 14%,transparent));border-bottom-color:var(--kz-c-warning-text)}
.orm-banda.rojo,.orm-banda.muerto{background:color-mix(in srgb,var(--kz-c-critical) 14%,transparent);border-bottom-color:var(--kz-c-critical-text)}
.orm-banda .orm-ico{flex:none;width:18px;height:18px;margin-top:1px}
.orm-banda.amarillo .orm-ico{color:var(--kz-c-warning-text)}.orm-banda.rojo .orm-ico,.orm-banda.muerto .orm-ico{color:var(--kz-c-critical-text)}
.orm-banda strong{font-weight:650}
.orm-banda code{font-family:var(--kz-font-mono);font-size:var(--kz-fs-xs)}
.orm-banda .orm-cerrar{margin:-10px -10px -10px auto;appearance:none;background:none;border:0;color:var(--kz-c-text-2);font:inherit;cursor:pointer;padding:0;min-width:44px;min-height:44px;flex:none}
.orm-banda .orm-cerrar:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
` }));

  const ICO = '<svg class="orm-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="M12 3 2 21h20L12 3z"/><path d="M12 10v5"/><path d="M12 18h.01"/></svg>';
  const texto = el("div", { className: "orm-txt" });
  const cerrar = el("button", { type: "button", className: "orm-cerrar", textContent: "✕", title: "Ocultar hasta que cambie el nivel" });
  cerrar.setAttribute("aria-label", "Ocultar el aviso de memoria hasta que cambie el nivel");
  const banda = el("div", { className: "orm-banda", role: "status", hidden: true });
  banda.setAttribute("aria-live", "polite");
  banda.innerHTML = ICO; banda.append(texto, cerrar);
  document.body.prepend(banda);

  let callado = null;   // nivel que el usuario ocultó; vuelve a salir si el nivel cambia
  cerrar.addEventListener("click", () => { callado = banda.dataset.clave || null; banda.hidden = true; });

  function pintar(e) {
    if (!e || e.rol === "worker" || e.activo === false) { banda.hidden = true; return; }
    let clase = "", html = "";
    const top = (e.procesos || []).slice(0, 5).map((p) => `${p.nombre} ${p.mb} MB`).join(", ");
    if (e.latido && e.edad_s != null && e.edad_s > (e.sin_latido_s || 300)) {
      clase = "muerto";
      html = `<strong>El vigía de RAM no late</strong> desde las ${hora(e.latido)} (hace ${Math.round(e.edad_s / 60)} min): nadie está midiendo la memoria. Revisa el servidor con <code>os-servidor.js --salud</code>.`;
    } else if (e.nivel === "rojo") {
      clase = "rojo";
      html = `<strong>Memoria en rojo:</strong> ${coma(e.libre_gb)} GB libres de ${coma(e.total_gb)} GB (${coma(e.libre_pct)} %). Deriva el frente al PC2: primero la skill <code>checkpoint</code>, luego <code>derivar.js --repo &lt;repo&gt;</code> (simula; con <code>--aplicar</code> lo hace).${top ? ` Lo que más pesa: ${top}.` : ""}`;
    } else if (e.nivel === "amarillo") {
      clase = "amarillo";
      html = `<strong>Memoria baja:</strong> ${coma(e.libre_gb)} GB libres de ${coma(e.total_gb)} GB (${coma(e.libre_pct)} %).${top ? ` Lo que más pesa: ${top}.` : ""}`;
    }
    if (!clase) { banda.hidden = true; callado = null; return; }
    const clave = clase + (e.nivel_desde || "");
    banda.className = "orm-banda " + clase; banda.dataset.clave = clave;
    texto.innerHTML = html;   // los nombres de proceso vienen limpios del servidor ([\w.\- ] solamente)
    banda.hidden = callado === clave;
  }

  async function leer() {
    try { const r = await fetch("/api/ram/estado", { cache: "no-store" }); pintar(r.ok ? await r.json() : null); } catch (_) { /* el pie de la consola ya avisa si el servidor no responde */ }
  }
  leer(); setInterval(leer, 60000);
})();
