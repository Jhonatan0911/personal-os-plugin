/*
 * ram-consola.js — banner del vigía de RAM en la consola (5.1.0, plan «Dos equipos»).
 *
 * Lo inyecta os-servidor.js al servir la consola. Lee /api/ram/estado al abrir y cada minuto y, arriba de todas las
 * pestañas, muestra una franja (clases propias orm-, CO-099):
 *   · amarillo: memoria baja (una línea; el detalle con lo que más pesa, al tocar «Ver detalle»);
 *   · rojo: memoria crítica, con la misma forma;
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
.orm-banda .orm-txt{min-width:0;flex:1}
.orm-banda .orm-fila{display:flex;gap:8px 12px;align-items:baseline;flex-wrap:wrap}
.orm-banda .orm-ver{appearance:none;background:none;border:0;padding:0;font:inherit;font-weight:600;color:var(--kz-c-text);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.orm-banda .orm-ver:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
.orm-banda .orm-det{margin:4px 0 0;color:var(--kz-c-text)}
.orm-banda .orm-cerrar{margin:-10px -10px -10px auto;appearance:none;background:none;border:0;color:var(--kz-c-text-2);font:inherit;cursor:pointer;padding:0;min-width:44px;min-height:44px;flex:none}
.orm-banda .orm-cerrar:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
.orm-banda .orm-corta{display:none}
/* Celular: el texto corto envuelve en dos líneas (nunca «…» sobre la acción) y «Ver detalle» va debajo, con 44 px. */
@media (max-width:600px){.orm-banda{gap:8px;padding:8px 0 0 12px}.orm-banda .orm-larga{display:none}.orm-banda .orm-corta{display:inline}.orm-banda .orm-fila{flex-direction:column;align-items:flex-start;gap:0}.orm-banda .orm-ver{min-height:44px;display:inline-flex;align-items:center}.orm-banda .orm-det{margin:0 0 8px}.orm-banda .orm-cerrar{margin:-8px 0 0 auto}}
` }));

  const ICO = '<svg class="orm-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="M12 3 2 21h20L12 3z"/><path d="M12 10v5"/><path d="M12 18h.01"/></svg>';
  const linea = el("span", { className: "orm-linea" });
  const verDet = el("button", { type: "button", className: "orm-ver", textContent: "Ver detalle" });
  verDet.setAttribute("aria-expanded", "false");
  const detalle = el("p", { className: "orm-det", hidden: true });
  const texto = el("div", { className: "orm-txt" }, el("div", { className: "orm-fila" }, linea, verDet), detalle);
  verDet.addEventListener("click", () => { const ver = detalle.hidden; detalle.hidden = !ver; verDet.setAttribute("aria-expanded", String(ver)); verDet.textContent = ver ? "Ocultar detalle" : "Ver detalle"; });
  const cerrar = el("button", { type: "button", className: "orm-cerrar", title: "Ocultar hasta que cambie el nivel",
    innerHTML: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18"/></svg>' });
  cerrar.setAttribute("aria-label", "Ocultar el aviso de memoria hasta que cambie el nivel");
  const banda = el("div", { className: "orm-banda", role: "status", hidden: true });
  banda.setAttribute("aria-live", "polite");
  banda.innerHTML = ICO; banda.append(texto, cerrar);
  // Después del enlace «Saltar al contenido», que debe ser lo primero al tabular.
  const saltar = document.getElementById("kz-saltar");
  if (saltar) saltar.after(banda); else document.body.prepend(banda);

  let callado = null;   // nivel que el usuario ocultó; vuelve a salir si el nivel cambia
  cerrar.addEventListener("click", () => { callado = banda.dataset.clave || null; banda.hidden = true; });

  function pintar(e) {
    if (!e || e.rol === "worker" || e.activo === false) { banda.hidden = true; return; }
    let clase = "", html = ""; banda.removeAttribute("title");
    const top = (e.procesos || []).slice(0, 5).map((p) => `${p.nombre} ${p.mb} MB`).join(", ");
    if (e.latido && e.edad_s != null && e.edad_s > (e.sin_latido_s || 300)) {
      clase = "muerto";
      html = `<strong>El vigía de RAM no late</strong> desde las ${hora(e.latido)}<span class="orm-larga"> (hace ${Math.round(e.edad_s / 60)} min): nadie está midiendo la memoria. Vuelve a abrir la consola con /consola en Claude Code.</span>`
        + `<span class="orm-corta">. Vuelve a abrir la consola con /consola.</span>`;
      banda.title = "Detalle técnico: el latido del vigía de RAM no llega al servidor local. Comprobación por terminal: node os-servidor.js --salud";
    } else if (e.nivel === "rojo") {
      clase = "rojo";
      html = `<strong>Memoria crítica:</strong> <span class="orm-larga">${coma(e.libre_gb)} GB libres de ${coma(e.total_gb)} GB. Guarda el avance y cierra lo que no uses.</span>`
        + `<span class="orm-corta">${coma(e.libre_gb)} de ${coma(e.total_gb)} GB libres. Guarda y cierra lo que no uses.</span>`;
    } else if (e.nivel === "amarillo") {
      clase = "amarillo";
      html = `<strong>Memoria baja:</strong> ${coma(e.libre_gb)} GB libres de ${coma(e.total_gb)} GB.`;
    }
    if (!clase) { banda.hidden = true; callado = null; return; }
    const clave = clase + (e.nivel_desde || "");
    banda.className = "orm-banda " + clase; banda.dataset.clave = clave;
    linea.innerHTML = html;
    // El detalle (porcentaje y lo que más pesa) va plegado: una línea en la franja, el resto al pedirlo.
    // Los nombres de proceso vienen limpios del servidor ([\w.\- ] solamente) y van como texto.
    detalle.textContent = clase === "muerto" ? "" : `${coma(e.libre_pct)} % libre.` + (top ? ` Lo que más pesa: ${top}.` : "");
    verDet.hidden = !detalle.textContent;
    if (verDet.hidden) detalle.hidden = true;
    banda.hidden = callado === clave;
  }

  async function leer() {
    try { const r = await fetch("/api/ram/estado", { cache: "no-store" }); pintar(r.ok ? await r.json() : null); } catch (_) { /* el pie de la consola ya avisa si el servidor no responde */ }
  }
  leer(); setInterval(leer, 60000);
})();
