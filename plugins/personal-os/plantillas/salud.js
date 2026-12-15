/*
 * Korteza · consola: Salud del sistema, Telegram, Comportamiento, Acciones, Timesheet y Mantenimiento.
 *
 * Lo inyecta os-servidor.js después de consola-app.js (que arma los paneles de estado, exigencia, acciones e
 * indicadores) y antes del script de la consola (que arma el riel). Este archivo:
 *   · reubica esos paneles en su sección nueva (Inicio, Acciones, Salud, Comportamiento, Timesheet);
 *   · pinta la Salud del sistema desde GET /api/salud/sistema (solo lectura) y el chip de la cabecera;
 *   · pinta Telegram (estado, última consulta y error, tareas de cada PC, token, emparejar, chats, encender/apagar).
 *     El token nunca se muestra ni se devuelve;
 *   · aplica el candado de trabajos: Brief y Barrido son uno a la vez (el brief también barre el correo) y el
 *     repaso semanal, uno a la vez; todo botón con data-trabajo queda deshabilitado mientras corre su trabajo.
 * Abierta como archivo (sin servidor) no hace nada: la consola muestra «necesita el servidor».
 * Prefijo de clases: kzs-.
 */
(function () {
  "use strict";
  if (!window.OS_TOKEN) return;
  const TOKEN = window.OS_TOKEN;
  const KZ = (window.KZ = window.KZ || {});
  const $ = (s, r) => (r || document).querySelector(s);
  function el(tag, props, ...hijos) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null) continue;
      if (k === "className" || k === "textContent" || k === "type" || k === "id" || k === "disabled" || k === "hidden" || k === "value" || k === "title") n[k] = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    for (const h of hijos.flat()) if (h != null && h !== false) n.append(h);
    return n;
  }
  const decir = (t, tono) => (KZ.decir ? KZ.decir(t, tono) : KZ.toast ? KZ.toast(t, tono) : null);
  const humanoE = (e) => (KZ.humano ? KZ.humano(e) : String(e && e.message || e));
  const confirmar = (t, x, si) => (KZ.confirmar ? KZ.confirmar(t, x, si) : Promise.resolve(window.confirm(t + "\n\n" + x)));
  async function post(ruta, cuerpo) {
    const r = await fetch(ruta, { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify(cuerpo || {}) });
    const j = await r.json().catch(() => ({ ok: false, mensaje: KZ.mensajeHttp ? KZ.mensajeHttp(r.status) : "el servidor local tuvo un error", codigo: "HTTP " + r.status }));
    if (r.status === 403) j.mensaje = "el servidor se reinició: recarga la página (Ctrl+R)";
    if (!r.ok && j.ok !== false) j.ok = false;
    return j;
  }
  // El error de carga es el mismo de toda la consola (caja con «Reintentar» y «Detalle técnico»).
  const errorEn = (caja, que, e, reintentar) => (KZ.errorCarga ? KZ.errorCarga(caja, que, e, reintentar)
    : caja.replaceChildren(el("p", { className: "kzs-vacio", textContent: "No pude leer " + que + "." })));
  const getJ = (ruta) => fetch(ruta, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error("respuesta " + r.status))));
  const hora = (iso) => {
    if (!iso) return null;
    const d = new Date(iso); if (isNaN(d)) return null;
    const hoy = d.toDateString() === new Date().toDateString();
    return hoy ? "hoy " + d.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      : d.toLocaleString("es-CO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  };

  document.head.append(el("style", { textContent: `
.kzs-barra{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kzs-barra .kzs-res{font-size:var(--kz-fs-s);color:var(--kz-c-text-2)}
/* Salud: una sola columna; en cada fila el estado va en su propia columna, alineado entre filas y grupos */
.kzs-grupos{display:flex;flex-direction:column;gap:14px;max-width:880px}
.kzs-grupo{background:var(--kz-c-surface);border:1px solid var(--kz-c-border);border-radius:14px;padding:6px 16px 8px}
.kzs-grupo h3{margin:12px 0 4px;font:var(--kz-text-h4);color:var(--kz-c-text)}
.kzs-fila{display:grid;grid-template-columns:auto minmax(0,1fr) 7.5rem 12rem;gap:4px 12px;align-items:start;padding:10px 0;border-top:1px solid var(--kz-c-border)}
.kzs-fila:first-of-type{border-top:0}
.kzs-fila .kz-luz{margin-top:6px}
.kzs-fila b{font:500 var(--kz-fs-s) var(--kz-font-ui);color:var(--kz-c-text)}
.kzs-est{grid-column:3;grid-row:1;font:600 var(--kz-fs-xs)/1.4 var(--kz-font-ui);padding-top:2px}
.kzs-est.ok{color:var(--kz-c-success-text)}.kzs-est.degradado{color:var(--kz-c-warning-text)}.kzs-est.caido{color:var(--kz-c-critical-text)}.kzs-est.apagado,.kzs-est.pendiente{color:var(--kz-c-text-2)}
.kzs-det{grid-column:2;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);line-height:1.45;overflow-wrap:anywhere}
.kzs-fila .kz-como{grid-column:2;margin:0}
.kzs-fila .kz-como p{font:var(--kz-fs-xs)/1.5 var(--kz-font-mono);overflow-wrap:anywhere}
.kzs-cmd .kz-como{margin:4px 0 0}
.kzs-cmd b{font:500 var(--kz-fs-s) var(--kz-font-ui);color:var(--kz-c-text)}
.kzs-cuando{grid-column:2;font:var(--kz-fs-xs) var(--kz-font-mono);color:var(--kz-c-text-2)}
.kzs-fila .kz-btn,.kzs-fila .kzs-ir{grid-row:1/span 3;grid-column:4;min-height:36px;padding:0 12px;font-size:var(--kz-fs-s);justify-self:end}
.kzs-fila .kzs-ir{display:inline-flex;align-items:center}
@media (max-width:600px){.kzs-fila{grid-template-columns:auto minmax(0,1fr) auto}.kzs-est{grid-column:2;grid-row:auto}.kzs-fila .kz-btn,.kzs-fila .kzs-ir{grid-column:3}}
/* Pantalla ancha: los grupos en dos columnas (no media pantalla vacía); la acción de cada fila va bajo su detalle */
@media (min-width:1280px){.kzs-grupos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;max-width:none}
  .kzs-fila{grid-template-columns:auto minmax(0,1fr) auto}.kzs-fila .kz-btn,.kzs-fila .kzs-ir{grid-column:2;grid-row:9;justify-self:start;margin-top:4px}}
.kzs-card{background:var(--kz-c-surface);border:1px solid var(--kz-c-border);border-radius:14px;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.kzs-card h3,.kzs-tit{margin:0;font:var(--kz-text-h4);color:var(--kz-c-text)}
.kzs-card h3+h3,.kzs-card .kzs-sub{margin-top:8px}
/* Comportamiento: ajustes en una columna, separados por filete (formulario agrupado) */
.kzs-ajustes{display:flex;flex-direction:column;width:100%}
.kzs-ajuste h3{margin:0;font:var(--kz-text-h4);color:var(--kz-c-text)}
.kzs-ajuste{display:flex;flex-direction:column;gap:12px;padding:20px 0;border-top:1px solid var(--kz-c-border)}
.kzs-ajuste:first-child{border-top:0;padding-top:4px}
.kzs-ajuste p{margin:0;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);line-height:1.55;max-width:72ch}
/* Comportamiento y Timesheet: texto a ~72 caracteres por línea */
#view-comportamiento .kzs-ajustes,#view-timesheet .kz-lede,#view-timesheet .tsm-panel p{max-width:72ch}
.kzs-cmd-c{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:6px}
.kzs-cmd-c code{background:var(--kz-c-bg);border:1px solid var(--kz-c-border);border-radius:8px;padding:6px 10px}
#kzs-comp-exig #osm-exig{background:none;border:0;padding:0;border-radius:0;box-shadow:none}
/* «Cómo se configura»: el detalle técnico plegado, fuera de la entrada */
.kz-como{margin-top:-6px;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);max-width:75ch}
.kz-como summary{cursor:pointer;color:var(--kz-c-text);text-decoration:underline;text-underline-offset:3px;min-height:32px;display:inline-flex;align-items:center}
.kz-como summary:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
.kz-como p{margin:6px 0 0;line-height:1.55}
@media (max-width:600px){.kz-como summary{min-height:44px}}
/* Acciones: la subpestaña ya la nombra; el panel no repite «Acciones» */
#view-acciones #osm-acc-panel>.osm-k{display:none}
/* Acciones: una lista con filetes, sin panel alrededor (nada de tarjeta dentro de tarjeta) */
#view-acciones #osm-acc-panel{background:none;border:0;border-radius:0;padding:0}
#view-acciones .osm-acc{grid-template-columns:1fr}
#view-acciones .osm-b{border-top:1px solid var(--kz-c-border);border-bottom:0;padding:14px 4px}
#view-acciones .osm-b:last-child{border-bottom:1px solid var(--kz-c-border)}
.kzs-card p{margin:0;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);line-height:1.55}
.kzs-dos{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:14px}
.kzs-kv{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:var(--kz-fs-s);margin:0}
.kzs-kv dt{color:var(--kz-c-text-2)}.kzs-kv dd{margin:0;color:var(--kz-c-text)}
.kzs-campo{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.kzs-campo label{flex-basis:100%;font-size:var(--kz-fs-s);color:var(--kz-c-text-2)}
.kzs-campo input{flex:1 1 220px;min-height:40px;border-radius:10px;border:1px solid var(--kz-c-border-strong);background:var(--kz-c-bg);color:var(--kz-c-text);font:var(--kz-fs-s) var(--kz-font-mono);padding:0 12px}
.kzs-campo input:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:1px}
.kzs-codigo{font:600 var(--kz-fs-l) var(--kz-font-mono);color:var(--kz-c-text);background:var(--kz-c-bg);border:1px dashed var(--kz-c-border-strong);border-radius:10px;padding:10px 14px;align-self:flex-start}
.kzs-lista{list-style:none;margin:0;padding:0}
.kzs-lista li{display:flex;align-items:center;gap:10px;justify-content:space-between;padding:8px 0;border-top:1px solid var(--kz-c-border);font-size:var(--kz-fs-s)}
.kzs-lista li:first-child{border-top:0}
.kzs-lista small{color:var(--kz-c-text-2);font:var(--kz-fs-xs) var(--kz-font-mono)}
.kzs-cmd{display:flex;align-items:center;gap:10px;justify-content:space-between;border-top:1px solid var(--kz-c-border);padding:10px 0}
.kzs-cmd:first-of-type{border-top:0}
.kzs-cmd code{font:var(--kz-fs-xs) var(--kz-font-mono);color:var(--kz-c-text);overflow-wrap:anywhere}
.kzs-cmd p{font-size:var(--kz-fs-xs)}
.kzs-vacio{color:var(--kz-c-text-2);font-size:var(--kz-fs-s)}
#view-acciones #osm-acc-panel,#view-salud #osm-estado,#view-comportamiento #osm-exig{margin:0}
#kz-ini-ind .osm-vitals{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#kz-ini-ind .osm-vitals>.osm-vacio,#kz-ini-ind .osm-vitals>.kz-como{grid-column:1/-1;margin:0}
#kz-ini-ind .vital{padding:10px 12px}
#kz-ini-ind .vital .note{font-size:var(--kz-fs-xs)}
.kzs-ts{display:grid;gap:4px;font-size:var(--kz-fs-s)}
.kzs-ts span{color:var(--kz-c-text-2)}
/* celular: área táctil mínima de 44 px */
@media (max-width:600px){.kzs-fila .kz-btn,.kzs-fila .kzs-ir,.kzs-campo input{min-height:44px}}
/* Ajustes › Telegram: botones de 44 px en todos los anchos; los datos largos parten la línea en vez de desbordar */
#view-telegram .kz-btn{min-height:44px}
#view-telegram .kzs-campo input{min-height:44px}
.kzs-tg-kv dd{overflow-wrap:anywhere;min-width:0}
.kzs-tg-err{color:var(--kz-c-critical-text)}
.kzs-tg-foto{display:flex;align-items:center;gap:12px}
.kzs-tg-foto img{flex:none;border-radius:12px}
.kzs-tg-foto a{min-height:44px;display:inline-flex;align-items:center}
@media (max-width:420px){.kzs-tg-kv{grid-template-columns:1fr}.kzs-tg-kv dd{margin-bottom:6px}}
` }));

  // ---------------------------------------------------------------- secciones: encabezado común
  const col = (id) => $("#kz-col-" + id);
  // Un solo patrón de cabecera para todas las subvistas: la subpestaña ya dice dónde estás; la vista abre con una
  // entrada de una línea (para qué sirve) y, si hace falta, un «Cómo se configura» plegado con el detalle técnico.
  const cabeza = (id, lede, como) => {
    const c = col(id); if (!c) return null;
    const hijos = [lede ? el("p", { className: "kz-lede", textContent: lede }) : null,
      como ? el("details", { className: "kz-como" }, el("summary", { textContent: como[0] }), el("p", { textContent: como[1] })) : null].filter(Boolean);
    c.replaceChildren(...hijos); return c;
  };

  // ---------------------------------------------------------------- reubicar los paneles de consola-app y timesheet
  function reubicar() {
    const ind = $("#osm-ind"), cInd = $("#kz-ini-ind");
    if (ind && cInd && ind.parentElement !== cInd) { cInd.replaceChildren(el("h3", { textContent: "Indicadores" }), ind); }
    const ts = $("#tsm-panel"), cTs = col("timesheet");
    if (ts && cTs && ts.parentElement !== cTs) cTs.append(ts);
    const acc = $("#osm-acc-panel"), cAcc = col("acciones");
    if (acc && cAcc && acc.parentElement !== cAcc) cAcc.append(acc);
    const ex = $("#osm-exig"), cEx = $("#kzs-comp-exig");
    if (ex && cEx && ex.parentElement !== cEx) cEx.append(ex);
    const es = $("#osm-estado"), cEs = $("#kzs-salud-detalle");
    if (es && cEs && es.parentElement !== cEs) cEs.append(es);
  }
  cabeza("timesheet", "Arma el borrador desde la bitácora, revísalo y acéptalo cuando esté bien. Nada se escribe antes de «Aceptar».");
  cabeza("acciones", "Atajos del sistema y los tuyos propios, a un clic. Mientras corre el brief no se puede lanzar el barrido, y al revés: el brief ya barre el correo.",
    ["Cómo se agregan las tuyas", "Se declaran en el archivo config.json de Korteza, en la sección servidor → acciones: cada una con su etiqueta, una ayuda corta y el comando que corre. Aparecen aquí al recargar."]);
  const cSalud = cabeza("salud", "Cada pieza de Korteza con su estado, desde cuándo y su último resultado. Solo lee; las acciones piden confirmación cuando tardan.");
  const salBarra = el("div", { className: "kzs-barra" }, el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Actualizar", onclick: () => cargarSalud(true) }), el("span", { className: "kzs-res", id: "kzs-sal-res" }));
  const salGrupos = el("div", { className: "kzs-grupos", id: "kzs-sal-grupos" }, el("p", { className: "kzs-vacio", textContent: "Leyendo el estado…" }));
  if (cSalud) cSalud.append(salBarra, salGrupos, el("div", { id: "kzs-salud-detalle" }));
  const cComp = cabeza("comportamiento", "Cuánto insiste Korteza y si está activo en tus sesiones de Claude.");
  // Pausar o activar vive en un solo lugar: el botón de la cabecera. Aquí solo se dice el estado y dónde está.
  const osCard = el("section", { className: "kzs-ajuste" }, el("h3", { className: "kzs-tit", textContent: "Korteza en tus sesiones" }),
    el("p", { id: "kzs-os-txt", textContent: "…" }));
  // Formulario de ajustes agrupado en una columna legible (sin dos tarjetas cortas flotando en un área vacía).
  if (cComp) cComp.append(el("div", { className: "kzs-ajustes" }, el("section", { className: "kzs-ajuste", id: "kzs-comp-exig" }), osCard));
  // El texto del estado de Korteza sigue al de la cabecera, que consola-app mantiene al día.
  const espejoOs = () => { const o = $("#osm-os"), b = $("#osm-os-b"); if (!o || !b) return;
    const act = /activo/.test(o.textContent) && !/pausa/.test(o.textContent);
    $("#kzs-os-txt").textContent = (act ? "Activo: cada sesión nueva de Claude lee tu estado al arrancar." : "En pausa: las sesiones nuevas de Claude no leen tu estado.") +
      " Se pausa o se activa con el botón de la cabecera, arriba a la derecha."; };
  { const o = $("#osm-os"); if (o) new MutationObserver(espejoOs).observe(o, { childList: true, subtree: true, characterData: true }); espejoOs(); }

  // ---------------------------------------------------------------- Mantenimiento
  const cMan = cabeza("mantenimiento", "Pon al día los datos de esta consola y revisa que el servidor local arranque solo con Windows.");
  if (cMan) {
    const bRec = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Reconstruir la consola" });   // igual que en Salud del sistema
    const res = el("span", { className: "kzs-res" });
    bRec.addEventListener("click", async () => {
      if (bRec.disabled) return; bRec.disabled = true; res.textContent = "Reconstruyendo…";
      try { const j = await post("/api/accion/consola-build"); res.textContent = j.ok ? "Lista: recargando…" : "No se pudo: " + (j.mensaje || "sin detalle"); if (j.ok) setTimeout(() => location.reload(), 700); }
      catch (e) { res.textContent = "No se pudo: " + humanoE(e); }
      finally { bRec.disabled = false; }
    });
    // Cada tarea dicha para el usuario; el comando exacto queda plegado en «Ver el comando», con «Copiar» a su lado.
    const CMDS = [
      ["Ver si el servidor responde", "Dice si está en marcha, su versión y si arranca solo con Windows.", "node os-servidor.js --salud"],
      ["Arrancar el servidor", "Lo enciende si está apagado. /consola lo hace por ti.", "node os-servidor.js --asegurar"],
      ["Acceso directo en el escritorio", "Crea el ícono que abre esta consola.", "node os-servidor.js --crear-acceso"],
      ["Arranque con Windows", "El servidor arranca oculto al iniciar sesión, sin permisos de administrador.", "node os-servidor.js --instalar-tarea"],
    ];
    const lista = el("div", {});
    for (const [t, d, c] of CMDS) {
      const b = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Copiar", "aria-label": "Copiar el comando: " + t });
      b.addEventListener("click", async () => { try { await navigator.clipboard.writeText(c); b.textContent = "Copiado"; setTimeout(() => (b.textContent = "Copiar"), 1500); } catch (_) { b.textContent = "Cópialo a mano"; } });
      lista.append(el("div", { className: "kzs-cmd" }, el("div", {}, el("b", { textContent: t }), el("p", { textContent: d }),
        el("details", { className: "kz-como" }, el("summary", { textContent: "Ver el comando" }), el("div", { className: "kzs-cmd-c" }, el("code", { textContent: c }), b)))));
    }
    // Formulario agrupado en una columna: bloques separados por filete, sin tarjetas.
    cMan.append(el("div", { className: "kzs-ajustes" },
      el("section", { className: "kzs-ajuste" }, el("h3", { textContent: "Datos de la consola" }),
        el("p", { textContent: "Relee tu estado y regenera lo que ves aquí. Úsalo si la consola dice que sus datos no son de hoy." }),
        el("div", { className: "kzs-barra" }, bRec, res)),
      el("section", { className: "kzs-ajuste" }, el("h3", { textContent: "Arranque con Windows" }),
        el("p", { id: "kzs-man-arranque", textContent: "Leyendo…" })),
      el("section", { className: "kzs-ajuste" }, el("h3", { textContent: "Si prefieres la terminal" }),
        el("p", { textContent: "Copia el comando y córrelo en la carpeta scripts del plugin." }), lista)));
  }

  // ---------------------------------------------------------------- Salud del sistema
  const GRUPOS = { nucleo: "Núcleo", datos: "Datos", trabajos: "Trabajos de fondo", cerebro: "Cerebro", canales: "Canales", sesiones: "Sesiones de Claude" };
  const ESTADO_TXT = { ok: "bien", degradado: "con aviso", caido: "caído", apagado: "apagado", pendiente: "pendiente" };
  let SAL = null;
  // Nombres y frases para el usuario. El detalle del servidor (archivos, claves de configuración, comandos) no se
  // borra: queda plegado en «Ver detalle» de cada fila.
  const NOMBRE = { ram: "Vigía de memoria", grafo: "Índice de tus notas", vectores: "Búsqueda por significado", preguntas: "Preguntas por nota",
    hooks: "Registro de sesiones de hoy", agentes: "Actividad de Kores", consola: "Datos de esta consola", os: "Korteza en tus sesiones" };
  const TECNICO = /config\.json|→|\bnode\b|--[a-z]|state\.flag|\bpid\b|sqlite|aristas|##|\.md\b|\.jsonl?\b|\bhooks?\b|\bv\d+\.\d|\bjson\b/i;
  const GENERICA = { ok: "Funciona bien.", degradado: "Funciona, pero hay algo que revisar.", caido: "No funciona ahora.", apagado: "Apagado.", pendiente: "Todavía no ha corrido." };
  function legible(c) {
    const d = String(c.detalle || "");
    if (!d || !TECNICO.test(d)) return { txt: d, tec: null };
    let t = null;
    if (c.id === "servidor") t = "Responde.";
    else if (c.id === "version") t = /no coinciden/.test(d) ? "Las versiones no coinciden: reinicia el servidor o sincroniza el plugin." : "Al día.";
    else if (c.id === "os") t = c.estado === "ok" ? "Activo en todas tus sesiones de Claude." : "En pausa: las sesiones nuevas no leen tu estado.";
    else if (c.id === "arranque") t = c.estado === "ok" ? "Arranca solo al iniciar sesión." : "No arranca solo con Windows. Se instala en Ajustes › Mantenimiento.";
    else if (c.id === "hooks") t = c.estado === "ok" ? "Tus sesiones de hoy quedaron registradas." : "Hoy no quedó registro de tus sesiones: puede que no hayas abierto ninguna o que el registro no corriera.";
    else if (c.id === "grafo" && c.estado === "ok") t = "Al día: tus notas y sus enlaces están indexados.";
    else if (/equipo principal/.test(d)) t = "Corre en el equipo principal.";
    else if (/sin acción|sin config|falta|no hay acción/.test(d)) t = "Sin configurar en este equipo.";
    else if (/apagad|opcional/.test(d)) t = "Apagado a propósito.";
    if (!t) t = GENERICA[c.estado] || d;
    return { txt: t, tec: d };
  }
  function filaSalud(c) {
    const cuando = [c.en_curso ? "corriendo desde " + hora(c.desde) : null, c.ultimo_ok ? "último bien: " + hora(c.ultimo_ok) : null,
      !c.en_curso && c.desde && c.estado !== "ok" ? "desde: " + hora(c.desde) : null, c.proximo ? "próximo: " + hora(c.proximo) : null].filter(Boolean).join(" · ");
    let b = null;
    // Reconstruir vive en Mantenimiento: aquí la fila lleva allá.
    if (c.accion && c.accion.id === "consola-build") {
      b = el("button", { type: "button", className: "kz-link kzs-ir", textContent: "Ir a Mantenimiento" });
      b.addEventListener("click", () => window.KZ && KZ.ir && KZ.ir("mantenimiento"));
    } else if (c.accion) {
      b = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: c.accion.etiqueta });
      if (c.accion.trabajo) b.dataset.trabajo = c.accion.trabajo;
      b.addEventListener("click", async () => {
        if (b.disabled) return;
        if (c.accion.confirmar && !(await confirmar(c.accion.etiqueta, c.accion.confirmar, c.accion.etiqueta))) return;
        b.disabled = true;
        try {
          const j = await post("/api/accion/" + c.accion.id);
          decir((j.ok || j.en_curso ? "" : "No se pudo: ") + (j.mensaje || (j.ok ? c.accion.etiqueta + ": listo" : "sin detalle")), j.ok || j.en_curso ? (j.en_curso ? "trab" : "ok") : "error");
          if (c.accion.id === "consola-build" && j.ok) setTimeout(() => location.reload(), 700);
        } catch (e) { decir("No se pudo: " + humanoE(e), "error"); }
        finally { b.disabled = false; vigilarTrabajos(); cargarSalud(); }
      });
    }
    const lg = legible(c);
    const f = el("div", { className: "kzs-fila" }, el("span", { className: "kz-luz " + c.estado, "aria-hidden": "true" }),
      el("b", { textContent: NOMBRE[c.id] || c.nombre }), el("span", { className: "kzs-est " + c.estado, textContent: c.en_curso ? "corriendo" : ESTADO_TXT[c.estado] || c.estado }),
      b, el("div", { className: "kzs-det", textContent: lg.txt }), cuando ? el("div", { className: "kzs-cuando", textContent: cuando }) : null,
      lg.tec ? el("details", { className: "kz-como" }, el("summary", { textContent: "Ver detalle" }), el("p", { textContent: lg.tec })) : null);
    return f;
  }
  function pintarSalud() {
    if (!SAL) return;
    const porGrupo = {};
    for (const c of SAL.componentes) (porGrupo[c.grupo] = porGrupo[c.grupo] || []).push(c);
    salGrupos.replaceChildren(...Object.keys(GRUPOS).filter((g) => porGrupo[g]).map((g) =>
      el("section", { className: "kzs-grupo", "aria-label": GRUPOS[g] }, el("h3", { textContent: GRUPOS[g] }), ...porGrupo[g].map(filaSalud))));
    $("#kzs-sal-res").textContent = "Leído " + hora(SAL.generado) + ", se actualiza cada minuto"; $("#kzs-sal-res").removeAttribute("title");
    // chip de la cabecera, insignia del riel y resumen de Inicio
    const n = SAL.avisos || 0, chip = $("#kz-salud-chip");
    if (chip) {
      chip.hidden = false; chip.querySelector(".kz-luz").className = "kz-luz " + SAL.estado;
      $("#kz-salud-txt").textContent = n ? n + (n === 1 ? " aviso" : " avisos") : "Todo bien";
      chip.setAttribute("aria-label", "Salud del sistema: " + (n ? n + " avisos" : "todo bien") + ". Abrir");
      chip.onclick = () => KZ.ir && KZ.ir("salud");
    }
    const arr = SAL.componentes.find((c) => c.id === "arranque"), pa = $("#kzs-man-arranque");
    if (pa) pa.textContent = arr ? (arr.estado === "ok" ? "Instalado: el servidor arranca solo al iniciar sesión." : "No instalado. Para que el servidor arranque solo, copia el comando «Arranque con Windows» de abajo.") : "Solo aplica en Windows.";
    const ra = $("#kz-n-administracion"); if (ra) { ra.textContent = n ? String(n) : ""; ra.title = n ? n + " avisos de salud" : ""; }
    const ini = $("#kz-ini-salud");
    if (ini) {
      const malos = SAL.componentes.filter((c) => c.estado === "caido" || c.estado === "degradado");
      const h = el("h3", {}, el("span", { className: "kz-luz " + SAL.estado, "aria-hidden": "true" }), "Salud del sistema",
        el("button", { type: "button", className: "kz-link kz-mas", textContent: "Ver todo", "data-ir": "salud" }));
      ini.replaceChildren(h, malos.length
        ? el("ul", { className: "kz-sal-lista" }, ...malos.slice(0, 5).map((c) => el("li", {}, el("span", { className: "kz-luz " + c.estado, "aria-hidden": "true" }),
          el("span", { textContent: (NOMBRE[c.id] || c.nombre) + ": " + (legible(c).txt || ESTADO_TXT[c.estado]) }), el("small", { textContent: ESTADO_TXT[c.estado] }))),
          malos.length > 5 ? el("li", {}, el("span"), el("span", { textContent: "y " + (malos.length - 5) + " más" }), el("span")) : null)
        : el("p", { textContent: "Todo funciona: " + SAL.componentes.filter((c) => c.estado === "ok").length + " piezas bien, " + SAL.componentes.filter((c) => c.estado === "apagado").length + " apagadas a propósito." }));
    }
  }
  let cargando = false;
  async function cargarSalud(aMano) {
    if (cargando) return; cargando = true;
    try { SAL = await getJ("/api/salud/sistema"); pintarSalud(); if (aMano) decir("Salud del sistema actualizada", "ok"); }
    catch (e) {
      const r = $("#kzs-sal-res");
      // Con una lectura anterior se conserva y se dice, en neutro, que no se pudo actualizar; sin ella, la caja de error.
      if (SAL) { if (r) { r.textContent = "No pude actualizar a las " + new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) + "; ves lo último leído."; r.title = "Detalle técnico: " + e.message; } }
      else { if (r) r.textContent = ""; errorEn(salGrupos, "la salud del sistema", e, () => cargarSalud(true)); }
      const pa = $("#kzs-man-arranque"); if (pa && !SAL) pa.textContent = "No pude leerlo ahora: la salud del sistema no respondió. Vuelve a intentar desde Salud del sistema.";
      const chip = $("#kz-salud-chip"); if (chip) { chip.hidden = false; chip.querySelector(".kz-luz").className = "kz-luz caido"; $("#kz-salud-txt").textContent = "Sin servidor"; } }
    finally { cargando = false; }
  }

  // ---------------------------------------------------------------- candado de trabajos (uno a la vez)
  const CORRE = { brief: false, barrido: false, sueno: false };
  KZ.aplicarCandado = function () {
    document.querySelectorAll("[data-trabajo]").forEach((b) => {
      const t = b.dataset.trabajo;
      const bloq = t === "sueno" ? CORRE.sueno : CORRE.brief || CORRE.barrido;
      if (bloq) {
        if (!b.disabled) { b.disabled = true; b.dataset.kzBloq = "1"; }
        b.title = t === "sueno" ? "El repaso semanal ya está corriendo" : CORRE.brief ? "El brief está corriendo (también barre el correo): espera a que termine" : "El barrido de correo y Teams está corriendo: espera a que termine";
      } else if (b.dataset.kzBloq) { b.disabled = false; delete b.dataset.kzBloq; b.removeAttribute("title"); }
    });
  };
  let tVig = 0;
  async function vigilarTrabajos() {
    clearTimeout(tVig);
    const [b, r, s] = await Promise.all(["brief", "barrido", "sueno"].map((k) => getJ("/api/" + k + "/estado").catch(() => ({}))));
    const antes = CORRE.brief || CORRE.barrido || CORRE.sueno;
    CORRE.brief = !!b.en_curso; CORRE.barrido = !!r.en_curso; CORRE.sueno = !!s.en_curso;
    const ahora = CORRE.brief || CORRE.barrido || CORRE.sueno;
    KZ.aplicarCandado();
    if (antes && !ahora) cargarSalud();
    tVig = setTimeout(vigilarTrabajos, ahora ? 4000 : 60000);
  }
  KZ.vigilarTrabajos = vigilarTrabajos;
  // botones que aparecen después (Acciones se repinta al refrescar) también quedan bajo el candado
  new MutationObserver(() => { if (CORRE.brief || CORRE.barrido || CORRE.sueno) KZ.aplicarCandado(); }).observe(document.body, { childList: true, subtree: true });

  // ---------------------------------------------------------------- Telegram
  const cTg = cabeza("telegram", "Usa Korteza desde el celular con un bot de Telegram: pregúntale a tu cerebro, deja notas y pon a trabajar a tus PC. El bot solo responde a los chats que emparejas aquí.");
  const tgCuerpo = el("div", { className: "kzs-ajustes" }, el("p", { className: "kzs-vacio", textContent: "Leyendo…" }));
  if (cTg) cTg.append(tgCuerpo);
  let tokenIn = null, tgCodigo = null;
  async function cargarTelegram() {
    if (!cTg) return;
    // no se repinta mientras el usuario escribe el token (CO-096)
    if (tokenIn && (document.activeElement === tokenIn || tokenIn.value)) return;
    let t;
    try { t = await getJ("/api/config/telegram"); } catch (e) { errorEn(tgCuerpo, "la configuración de Telegram", e, cargarTelegram); return; }
    const vivo = t.vivo || {};
    const kv = (dt, dd) => [el("dt", { textContent: dt }), typeof dd === "string" ? el("dd", { textContent: dd }) : el("dd", {}, dd)];
    const luz = t.activo ? (t.token && !vivo.error ? "ok" : "caido") : "apagado";
    // Lo que hace cada PC ahora (solo mientras el servidor tiene el bot en marcha).
    const pcs = ["pc1", "pc2"].map((k) => {
      const x = (vivo.tareas || {})[k];
      return kv(k.toUpperCase(), x ? "trabajando desde " + hora(x.desde) + (x.tarea ? " en «" + x.tarea + "»" : "") : "libre");
    }).flat();
    const estado = el("section", { className: "kzs-ajuste" }, el("h3", { textContent: "Estado" }),
      el("dl", { className: "kzs-kv kzs-tg-kv" },
        kv("Bot", [el("span", { className: "kz-luz " + luz, "aria-hidden": "true" }), " ", t.activo ? "encendido" : "apagado"]),
        kv("Token", t.token ? "guardado en el almacén de credenciales" : "falta"),
        kv("Chats emparejados", String((t.chats || []).length)),
        kv("Última consulta", vivo.consulta ? hora(vivo.consulta) : t.activo ? "todavía ninguna desde que arrancó el servidor" : "el bot está apagado"),
        vivo.error ? kv("Último error", vivo.error) : null,
        t.activo ? pcs : null,
        kv("Aviso de avance", t.avance_min ? "cada " + t.avance_min + " min mientras un PC trabaja" : "apagado")),
      t.error ? el("p", { className: "kzs-tg-err", textContent: "No pude leer todo el estado: " + t.error }) : null);
    // Una sola acción primaria por pantalla: sin token, «Guardar token»; con token y el bot apagado, «Encender el bot».
    const bOn = el("button", { type: "button", className: "kz-btn kz-btn--s" + (t.activo ? " kz-btn--danger" : t.token ? " kz-btn--primary" : " kz-btn--secondary"), textContent: t.activo ? "Apagar el bot" : "Encender el bot" });
    bOn.addEventListener("click", async () => {
      const quiere = !t.activo;
      if (!(await confirmar(quiere ? "Encender el bot" : "Apagar el bot", quiere ? "El servidor empieza a leer los mensajes del bot y responde solo a los chats emparejados." : "El bot deja de responder hasta que lo vuelvas a encender. Los chats emparejados se conservan.", quiere ? "Encender el bot" : "Apagar el bot"))) return;
      bOn.disabled = true;
      const j = await post("/api/config/telegram/activo", { activo: quiere }).catch((e) => ({ ok: false, mensaje: humanoE(e) }));
      decir(j.ok ? (quiere ? "Bot encendido" : "Bot apagado") : "No se pudo: " + j.mensaje, j.ok ? "ok" : "error");
      cargarTelegram(); cargarSalud();
    });
    estado.append(el("div", { className: "kzs-barra" }, bOn));

    tokenIn = el("input", { type: "password", id: "kzs-tg-token", autocomplete: "off", spellcheck: "false", placeholder: t.token ? "Pega uno nuevo para reemplazarlo" : "123456:ABC…" });
    const bTok = el("button", { type: "button", className: "kz-btn kz-btn--s" + (t.token ? " kz-btn--secondary" : " kz-btn--primary"), textContent: t.token ? "Reemplazar token" : "Guardar token" });
    const resTok = el("span", { className: "kzs-res", role: "status" });
    bTok.addEventListener("click", async () => {
      if (!tokenIn.value.trim()) { resTok.textContent = "Pega el token que te dio @BotFather."; return; }
      bTok.disabled = true;
      const j = await post("/api/config/telegram/token", { token: tokenIn.value }).catch((e) => ({ ok: false, mensaje: humanoE(e) }));
      tokenIn.value = "";   // el token no se queda en la página
      bTok.disabled = false;
      resTok.textContent = j.ok ? "Token guardado." : "No se guardó: " + j.mensaje;
      if (j.ok) { tokenIn.blur(); cargarTelegram(); cargarSalud(); }
    });
    const token = el("section", { className: "kzs-ajuste" }, el("h3", { textContent: "Token del bot" }),
      el("p", { textContent: "Créalo con @BotFather en Telegram. Se guarda en el almacén de credenciales de Windows y nunca se vuelve a mostrar." }),
      el("div", { className: "kzs-campo" }, el("label", { for: "kzs-tg-token", textContent: "Token" }), tokenIn, bTok), resTok,
      el("div", { className: "kzs-tg-foto" }, el("img", { src: "/plantillas/telegram-bot.png", alt: "", width: "48", height: "48" }),
        el("p", {}, "¿Le pones foto al bot? Usa esta imagen con /setuserpic en @BotFather. ",
          el("a", { href: "/plantillas/telegram-bot.png", download: "korteza-bot.png", className: "kz-link", textContent: "Descargar la foto" }))));

    const codigoBox = el("div", {});
    // El código recién generado sigue a la vista en los refrescos mientras esté vigente y nadie lo haya usado.
    if (!t.codigo || (tgCodigo && Date.parse(tgCodigo.vence) <= Date.now())) tgCodigo = null;
    const pintarCodigo = (j) => codigoBox.replaceChildren(el("div", { className: "kzs-codigo", textContent: j.codigo }),
      el("p", { textContent: "Escríbele al bot «/emparejar " + j.codigo + "». Sirve una sola vez y vence " + hora(j.vence) + " (" + j.minutos + " min)." }));
    if (tgCodigo) pintarCodigo(tgCodigo);
    const bCod = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Generar código", disabled: !t.token });
    bCod.addEventListener("click", async () => {
      bCod.disabled = true;
      const j = await post("/api/config/telegram/codigo").catch((e) => ({ ok: false, mensaje: humanoE(e) }));
      bCod.disabled = false;
      if (!j.ok) { tgCodigo = null; codigoBox.replaceChildren(el("p", { textContent: "No se pudo: " + j.mensaje })); return; }
      tgCodigo = { codigo: j.codigo, vence: j.vence, minutos: j.minutos };
      pintarCodigo(tgCodigo);
    });
    const chats = (t.chats || []).map((c) => {
      const b = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--danger", textContent: "Revocar", "aria-label": "Revocar " + (c.nombre || c.id) });
      b.addEventListener("click", async () => {
        if (!(await confirmar("Revocar el chat", "«" + (c.nombre || c.id) + "» deja de poder hablar con el bot. Para volver tendrá que emparejarse con un código nuevo.", "Revocar el chat"))) return;
        const j = await post("/api/config/telegram/revocar", { id: c.id }).catch((e) => ({ ok: false, mensaje: humanoE(e) }));
        decir(j.ok ? "Chat revocado" : "No se pudo: " + j.mensaje, j.ok ? "ok" : "error"); cargarTelegram();
      });
      return el("li", {}, el("span", {}, c.nombre || "Chat " + c.id, " ", el("small", { textContent: c.desde ? "desde " + hora(c.desde) : "" })), b);
    });
    const emparejar = el("section", { className: "kzs-ajuste" }, el("h3", { textContent: "Emparejar un chat" }),
      el("p", { textContent: t.token ? "Genera un código de un solo uso y escríbeselo al bot desde tu Telegram." : "Primero guarda el token del bot." }),
      el("div", { className: "kzs-barra" }, bCod), codigoBox,
      el("h3", { textContent: "Chats emparejados" }),
      chats.length ? el("ul", { className: "kzs-lista" }, ...chats) : el("p", { className: "kzs-vacio", textContent: "Ninguno todavía." }));
    tgCuerpo.replaceChildren(estado, token, emparejar);
  }

  // ---------------------------------------------------------------- Timesheet corto en Inicio
  function pintarTsInicio() {
    const p = $("#kz-ini-ts"); if (!p) return;
    const d = new Date(), f = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    let b = null; try { b = JSON.parse(localStorage.getItem("os-ts-borrador-" + f) || "null"); } catch (_) { /* sin almacenamiento */ }
    const filas = b && Array.isArray(b.filas) ? b.filas.filter((x) => x.incluir !== false) : [];
    const h = el("h3", {}, "Timesheet del día", el("button", { type: "button", className: "kz-link kz-mas", textContent: "Abrir", "aria-label": "Abrir el timesheet en Operación", "data-ir": "timesheet" }));
    p.replaceChildren(h, filas.length
      ? el("div", { className: "kzs-ts" }, ...filas.slice(0, 4).map((x) => el("div", {}, el("span", { textContent: (x.desde || "") + "–" + (x.hasta || "") + " " }), (x.jira ? x.jira + " · " : "") + (x.tarea || "").slice(0, 60))),
        el("p", { textContent: filas.length + (filas.length === 1 ? " tramo en borrador, sin aceptar." : " tramos en borrador, sin aceptar.") }))
      : el("p", { textContent: "Sin borrador hoy. Ármalo desde la bitácora en Operación › Timesheet." }));
  }

  // ---------------------------------------------------------------- sello del pie: datos que no son de hoy → Reconstruir
  function botonSello() {
    const st = $("#stamp"), E = window.ESTADO || {};
    if (!st || $("#kzs-sello-rec")) return;
    const d = new Date(), hoy = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    if (!E.fecha || E.fecha === hoy) return;
    const b = el("button", { type: "button", id: "kzs-sello-rec", className: "kz-link", textContent: "Reconstruir", style: "margin-left:8px" });
    b.addEventListener("click", async () => {
      if (b.disabled) return; b.disabled = true; b.textContent = "Reconstruyendo…";
      const j = await post("/api/accion/consola-build").catch((e) => ({ ok: false, mensaje: humanoE(e) }));
      if (j.ok) location.reload(); else { b.disabled = false; b.textContent = "Reconstruir"; decir("No se pudo reconstruir: " + j.mensaje, "error"); }
    });
    st.after(b);
  }

  // ---------------------------------------------------------------- arranque
  setTimeout(botonSello, 0);
  reubicar();
  new MutationObserver(reubicar).observe(document.querySelector("main"), { childList: true, subtree: false });
  pintarTsInicio(); addEventListener("storage", pintarTsInicio); setInterval(pintarTsInicio, 30000);
  cargarSalud().then(() => cargarTelegram());
  vigilarTrabajos();
  setInterval(() => { if (!document.hidden) cargarSalud(); }, 60000);
  // Telegram se relee al entrar a su sección
  new MutationObserver(() => { const v = $("#view-telegram"); if (v && v.classList.contains("active")) cargarTelegram(); })
    .observe($("#view-telegram") || document.body, { attributes: true, attributeFilter: ["class"] });
  // …y cada 20 s mientras está a la vista (última consulta y tareas de los PC); no pisa el token que se escribe.
  setInterval(() => { const v = $("#view-telegram"); if (!document.hidden && v && v.classList.contains("active")) cargarTelegram(); }, 20000);
})();
