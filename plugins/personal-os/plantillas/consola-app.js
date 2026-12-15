/*
 * consola-app.js — convierte la consola neuronal en LA app del Personal OS (D-065).
 *
 * Lo inyecta os-servidor.js al servir la consola, ANTES del script de la consola: así los botones y las
 * vistas que se agregan aquí ya existen cuando ella engancha sus pestañas (`.seg.tabs button[data-view]`,
 * `.view#view-<id>`), y los maneja como propias (cambio de vista, #mandos en la URL). La plantilla de la
 * consola no se toca: abierta como archivo, sin servidor, sigue igual que siempre.
 *
 * Suma dos pestañas: MANDOS (estado, exigencia, indicadores, acciones) y CONFIG (agentes), y en el pie el
 * estado del OS. Clases propias con prefijo osm- (CO-099); el resto reutiliza las de la consola.
 */
(function () {
  "use strict";
  if (!window.OS_TOKEN) return;
  const TOKEN = window.OS_TOKEN;
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, props, ...hijos) => { const e = document.createElement(tag); Object.assign(e, props || {}); for (const h of hijos) if (h != null) e.append(h); return e; };

  // ------------------------------------------------------------ estilos (variables de la consola)
  // Generales y MANDOS arriba; CONFIG en su bloque (propuesta A del 25/11/2026: pestañas, filas sin borde, ajustes
  // planos). Una sola definición por componente: nada de capas por ronda ni !important salvo [hidden].
  document.head.append(el("style", { textContent: `
#view-oficina [hidden],#view-config [hidden],#view-mandos [hidden]{display:none!important}
.osm-col{width:min(var(--kz-ret-ancho),100%);margin:0;padding:18px var(--kz-ret-pad) 30px;display:flex;flex-direction:column;gap:16px;overflow:auto;flex:1 1 auto;min-height:0}
.osm-k{font:var(--kz-text-h4);color:var(--kz-c-text);margin:0 0 12px}
.osm-panel{background:var(--kz-c-surface);border:1px solid var(--kz-c-border);border-radius:var(--kz-radius-lg);padding:20px}
.osm-dos{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
.osm-vitals{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.osm-vitals .vital .v{font-size:var(--kz-fs-l)}
.osm-vitals .vital[data-tono=ok] .v{color:var(--kz-c-success-text)}.osm-vitals .vital[data-tono=aviso] .v{color:var(--kz-c-warning-text)}.osm-vitals .vital[data-tono=error] .v{color:var(--kz-c-critical-text)}
.osm-vitals .vital[data-tono=aviso]::before{background:var(--kz-c-warning-text)}.osm-vitals .vital[data-tono=error]::before{background:var(--kz-c-critical-text)}
.osm-fila{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;padding:9px 0;border-bottom:1px solid var(--kz-c-border);font-size:var(--kz-fs-s)}
.osm-fila:last-child{border-bottom:0}.osm-fila .et{color:var(--kz-c-text-2)}.osm-fila .val{font-family:var(--kz-font-mono);margin-left:auto;text-align:right}
.osm-aviso{color:var(--kz-c-warning-text)}.osm-error{color:var(--kz-c-critical-text)}.osm-ok{color:var(--kz-c-success-text)}
.osm-panel .seg{display:grid;grid-template-columns:repeat(4,1fr);width:100%}
.osm-panel .seg button[aria-pressed="true"]{color:var(--kz-c-text);background:var(--kz-c-hover);box-shadow:inset 0 0 0 1px var(--kz-c-text)}
.osm-nota{font-size:var(--kz-fs-xs);color:var(--kz-c-text-2);margin:10px 0 0;line-height:1.5}
/* Acciones: lista en dos columnas con filete, no una cuadrícula de tarjetas */
.osm-acc{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:0 28px}
.osm-b{appearance:none;text-align:left;display:flex;flex-direction:column;gap:3px;background:transparent;border:0;border-bottom:1px solid var(--kz-c-border);border-radius:0;padding:12px 4px;min-height:44px;color:var(--kz-c-text);font:inherit;cursor:pointer;transition:background var(--kz-dur)}
.osm-b:hover{background:var(--kz-c-hover)}.osm-b b{font-size:var(--kz-fs-s);font-weight:600}.osm-b span{font-size:var(--kz-fs-s);color:var(--kz-c-text-2)}
.osm-b:has(>.osm-b-v){flex-direction:row;align-items:center;justify-content:space-between;gap:16px}
.osm-b .osm-b-t{display:flex;flex-direction:column;gap:3px;min-width:0;color:inherit}.osm-b .osm-b-t b{color:var(--kz-c-text)}
.osm-b .osm-b-v{flex:none;font:600 var(--kz-fs-s) var(--kz-font-ui);color:var(--kz-c-text);border:1px solid var(--kz-c-border-strong);border-radius:var(--kz-radius-md,10px);padding:6px 14px;min-height:36px;display:inline-flex;align-items:center}
.osm-b:hover .osm-b-v{border-color:var(--kz-c-text)}
.osm-b[aria-busy=true]{color:var(--kz-c-text-2);cursor:progress}
/* Botones: todos los del DS (kz-btn). Lo destructivo (borrar, quitar, revocar) va con kz-btn--danger, en el pie y en su confirmación. */
.kz-btn--danger:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
/* Deshabilitado: el rótulo se sigue leyendo (AA) aunque el botón no responda */
.kz-btn:disabled{color:var(--kz-c-text-2)}
.osm-b:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
/* Oficina 3D: la escena ocupa toda la vista; el interruptor flota abajo con fondo propio para leerse sobre la escena */
.osm-of-marco{position:absolute;inset:0;width:100%;height:100%;border:0;background:var(--kz-c-bg)}
.osm-of-btn{position:absolute;bottom:14px;right:14px;z-index:2;background:var(--kz-c-surface)}
.osm-of-apagada{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:24px}
.osm-of-apagada .osm-nota{max-width:460px;margin:0}
.osm-ico-c{display:inline-flex}.osm-min0{min-width:0}.osm-mt2{margin-top:8px}.osm-mt3{margin-top:var(--sp-3,12px)}.osm-mt5{margin-top:var(--sp-5,24px)}.osm-mb3{margin-bottom:var(--sp-3,12px)}.osm-ver-alto{max-height:60vh}
.osm-cab-fila{display:flex;align-items:center;gap:8px;justify-content:space-between}
.osm-pie{display:inline-flex;align-items:center;gap:10px}
.osm-pie .luz{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--kz-c-text-2);margin-right:6px}
.osm-pie .luz.on{background:var(--kz-c-success-text);box-shadow:none}.osm-pie .luz.off{background:var(--kz-c-warning-text)}
.osm-pie button{appearance:none;font:inherit;background:none;border:1px solid var(--kz-c-border-strong);border-radius:8px;color:var(--kz-c-text-2);padding:2px 8px;cursor:pointer}
.osm-pie button:hover{color:var(--kz-c-text);border-color:var(--kz-c-accent)}
#osm-linea{}#osm-linea.ok{color:var(--kz-c-success-text)}#osm-linea.error{color:var(--kz-c-critical-text)}#osm-linea.trab{color:var(--kz-c-accent)}
/* diálogo: kz-modal__dialog del design system sobre <dialog> nativo */
dialog.osm-dlg{color:var(--kz-c-text);margin:auto}
dialog.osm-dlg:not([open]){display:none}
dialog.osm-dlg::backdrop{background:var(--kz-c-overlay)}dialog.osm-dlg h2{margin:0;font:var(--kz-text-h4)}dialog.osm-dlg p{margin:0;color:var(--kz-c-text-2);font:var(--kz-text-body)}
/* botones de los diálogos: los mismos de Config (sans, sin mayúsculas); el diálogo vive en <body> */
.osm-pie-f{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px}.osm-pie-f .esp{flex:1}
.osm-vacio{color:var(--kz-c-text-2);font-size:var(--kz-fs-s)}
.osm-saltar{position:absolute;top:0;left:0;width:1px;height:1px;padding:0;margin:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
@media (max-width:900px){button.osm-saltar{display:none}}   /* en una columna la ficha reemplaza a la lista: no hay a dónde saltar */
button.osm-saltar:focus{position:static;width:auto;height:auto;overflow:visible;clip-path:none;margin:0 0 var(--sp-2,8px);align-self:flex-start;border:1px solid var(--kz-c-focus)}
/* barras de desplazamiento de las vistas de la app, con el tema */
#view-config *,#view-mandos *,#view-oficina *{scrollbar-width:thin;scrollbar-color:var(--kz-c-border-strong) transparent}
#view-config ::-webkit-scrollbar,#view-mandos ::-webkit-scrollbar,#view-oficina ::-webkit-scrollbar{width:6px;height:6px}
#view-config ::-webkit-scrollbar-track,#view-mandos ::-webkit-scrollbar-track,#view-oficina ::-webkit-scrollbar-track{background:transparent}
#view-config ::-webkit-scrollbar-thumb,#view-mandos ::-webkit-scrollbar-thumb,#view-oficina ::-webkit-scrollbar-thumb{background:var(--kz-c-border-strong);border-radius:6px}
#view-config ::-webkit-scrollbar-thumb:hover,#view-mandos ::-webkit-scrollbar-thumb:hover,#view-oficina ::-webkit-scrollbar-thumb:hover{background:var(--kz-c-text-2)}
/* la barra de vistas de la consola se desplaza de lado en pantallas angostas (el ámbito lo oculta consola.html donde no filtra) */
@media (max-width:800px){.seg.tabs{overflow-x:auto;scrollbar-width:none;scroll-padding-inline:12px}.seg.tabs::-webkit-scrollbar{display:none}}
.seg.tabs button .osm-ico{width:13px;height:13px;vertical-align:-2px;margin-right:6px}
/* pie de la consola: hasta 1100 px, una sola línea con lo esencial (sin RAM ni página) */
@media (max-width:1100px){footer .osm-pie-extra{display:none}}

/* ==================================================================== CONFIG (propuesta A) */
#view-config{--sp-1:var(--kz-space-1);--sp-2:var(--kz-space-2);--sp-3:var(--kz-space-3);--sp-4:var(--kz-space-4);--sp-5:var(--kz-space-6);--sp-6:var(--kz-space-8)}
#view-config .osm-cfg{width:100%;margin:0;gap:0;padding:var(--sp-5) var(--kz-ret-pad) var(--sp-6);font:var(--kz-fs-s)/1.5 var(--kz-font-ui);scroll-padding-bottom:96px}
.osm-cfg>*{flex-shrink:0}
.osm-cfg-h{margin:0 0 var(--sp-1);font:var(--kz-text-h1);color:var(--kz-c-text)}
.osm-lede{margin:0 0 var(--sp-5);font-size:var(--kz-fs-s);color:var(--kz-c-text-2);max-width:70ch}
/* pestañas reales: una sección a la vez */
.osm-tabs{display:flex;gap:var(--sp-5);border-bottom:1px solid var(--kz-c-border);margin:0 0 var(--sp-5);overflow-x:auto;scrollbar-width:none}
.osm-tabs::-webkit-scrollbar{display:none}
.osm-tabs button{appearance:none;background:none;border:0;border-bottom:2px solid transparent;padding:var(--sp-3) 2px;min-height:44px;font:600 var(--kz-fs-s) var(--kz-font-ui);color:var(--kz-c-text-2);cursor:pointer;white-space:nowrap}
.osm-tabs button:hover{color:var(--kz-c-text)}
.osm-tabs button[aria-selected=true]{color:var(--kz-c-text);border-bottom-color:var(--kz-c-text)}
.osm-tabs .n{font:var(--kz-fs-xs) var(--kz-font-mono);color:var(--kz-c-text-2);margin-left:6px}
.osm-tabs button:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:-2px;border-radius:6px}
.osm-tp-h{display:flex;flex-wrap:wrap;align-items:center;gap:var(--sp-2) var(--sp-3);margin:0 0 var(--sp-4)}
.osm-tp-h p{margin:0;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);flex:0 1 auto;max-width:75ch}
/* Sin marcas todavía: el vacío ocupa la fila, alineado a la izquierda como en las demás vistas */
.osm-tm>.osm-vacio-caja:only-child{grid-column:1/-1}
/* lista + ficha */
.osm-split{display:grid;grid-template-columns:minmax(280px,360px) 1fr;gap:var(--sp-6);align-items:start}
.osm-lista{position:relative;display:flex;flex-direction:column;min-width:0}
/* lista vacía: un solo vacío a todo el ancho; la ficha solo aparece cuando hay un formulario (p. ej. conexión nueva) */
.osm-split-vacio .osm-search{display:none}
.osm-split-vacio:has(>.osm-det>.osm-vacio-caja:only-child){grid-template-columns:1fr}
.osm-split-vacio>.osm-det:has(>.osm-vacio-caja:only-child){display:none}
.osm-det{min-width:0}
/* Escritorio ancho: la lista crece y se reparte en columnas, y la ficha (o su vacío) ocupa toda su columna */
@media (min-width:1280px){
  .osm-split{grid-template-columns:minmax(340px,1fr) minmax(0,1.1fr)}
  .osm-lista .osm-ul{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));column-gap:var(--sp-2)}
  .osm-det>.osm-vacio-caja{max-width:none}
}
/* escritorio: la ficha se queda a la vista junto a la lista y se desplaza sola si es larga (al elegir no se mueve la página) */
@media (min-width:901px){.osm-det{position:sticky;top:0;max-height:var(--cfg-h,80vh);overflow:auto;overscroll-behavior:contain;padding-right:var(--sp-2)}}
.osm-search{display:flex;align-items:center;gap:var(--sp-2);background:var(--kz-c-bg);border:1px solid var(--kz-c-control-border);border-radius:var(--kz-radius-md);padding:0 var(--sp-3);min-height:42px;margin:0 0 var(--sp-2)}
.osm-search:focus-within{border-color:var(--kz-c-focus);box-shadow:0 0 0 3px color-mix(in srgb,var(--kz-c-focus) 28%,transparent)}
.osm-search input{flex:1;min-width:0;background:transparent;border:0;outline:0;color:var(--kz-c-text);font:var(--kz-fs-s) var(--kz-font-ui);min-height:40px}
.osm-search svg{color:var(--kz-c-text-2)}
.osm-cuenta{font:var(--kz-text-caption);color:var(--kz-c-text-2);margin:0 var(--sp-3) var(--sp-1)}
.osm-grp{display:flex;align-items:center;gap:6px;margin:var(--sp-4) 0 var(--sp-1);padding:0 var(--sp-3);font:600 var(--kz-fs-s)/1.4 var(--kz-font-ui);color:var(--kz-c-text-2)}
.osm-grp:first-of-type{margin-top:var(--sp-2)}
.osm-grp-n{font:var(--kz-fs-xs) var(--kz-font-mono);color:var(--kz-c-text-2)}
.osm-ul{list-style:none;margin:0;padding:0}
/* fila: sin borde en reposo; seleccionada con fondo suave y filete en el color del texto (la selección no es actividad) */
.osm-row{appearance:none;position:relative;display:flex;align-items:flex-start;gap:var(--sp-3);width:100%;text-align:left;background:transparent;border:0;border-radius:10px;padding:10px var(--sp-3);color:var(--kz-c-text);font:inherit;cursor:pointer;transition:background .15s}
.osm-row:hover{background:var(--kz-c-hover)}
.osm-row[aria-current=true]{background:var(--kz-c-hover)}
.osm-row[aria-current=true]::before{content:"";position:absolute;left:0;top:10px;bottom:10px;width:2px;border-radius:2px;background:var(--kz-c-text)}
.osm-row:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:1px}
.osm-row-c{flex:1;min-width:0}
.osm-row-t{display:block;font:600 var(--kz-fs-s)/1.35 var(--kz-font-ui);color:var(--kz-c-text)}
.osm-row-s{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;margin-top:1px;font-size:var(--kz-fs-s);line-height:1.4;color:var(--kz-c-text-2)}
.osm-row-e{flex:none;font:var(--kz-fs-xs) var(--kz-font-mono);color:var(--kz-c-text-2);text-align:right;white-space:nowrap;margin-top:3px}
.osm-row-e.vivo{color:var(--kz-c-accent)}
.osm-tag{flex:none;font:600 var(--kz-fs-xs)/1.4 var(--kz-font-ui);color:var(--kz-c-text-2);white-space:nowrap;margin-top:3px}
.osm-row[aria-current=true] .osm-tag{color:var(--kz-c-text)}
.osm-row-d{display:block;margin-top:2px;font:var(--kz-fs-xs) var(--kz-font-mono);color:var(--kz-c-text-2)}.osm-row-d .vivo,.osm-row-d.vivo{color:var(--kz-c-accent)}
.osm-punto{flex:none;width:8px;height:8px;border-radius:50%;background:var(--kz-c-warning-text);margin-top:7px}
.osm-row .osm-m{margin-top:1px}
/* grupos plegables de agentes */
details.osm-g>summary{list-style:none;cursor:pointer}
details.osm-g>summary::-webkit-details-marker{display:none}
details.osm-g>summary::before{content:"";width:0;height:0;border-left:5px solid currentColor;border-top:4px solid transparent;border-bottom:4px solid transparent;transition:transform .15s}
details.osm-g[open]>summary::before{transform:rotate(90deg)}
details.osm-g>summary:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px;border-radius:6px}
.osm-grp-nota{margin:0 var(--sp-3) var(--sp-1);font-size:var(--kz-fs-s);color:var(--kz-c-text-2)}
/* ficha plana */
.osm-det-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px var(--sp-3);margin:0 0 var(--sp-2)}
.osm-ficha-h{margin:0;font:var(--kz-text-h2);color:var(--kz-c-text);word-break:break-word}
.osm-ficha-h:focus,.osm-ficha-h:focus-visible{outline:none}   /* destino de foco del lector (tabindex -1), no un control */
.osm-slug{font:var(--kz-fs-s) var(--kz-font-mono);color:var(--kz-c-text-2)}
.osm-resumen{margin:0 0 var(--sp-4);color:var(--kz-c-text-2);max-width:70ch}
details.osm-mas{margin:0 0 var(--sp-4)}
details.osm-mas>summary{display:inline-flex;align-items:center;gap:6px;cursor:pointer;list-style:none;color:var(--kz-c-text);font-weight:500;min-height:32px;text-decoration:underline;text-underline-offset:3px}
details.osm-mas>summary::-webkit-details-marker{display:none}
details.osm-mas>summary::before{content:"";border-left:5px solid currentColor;border-top:4px solid transparent;border-bottom:4px solid transparent;transition:transform .15s}
details.osm-mas[open]>summary::before{transform:rotate(90deg)}
details.osm-mas>summary:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px;border-radius:4px}
.osm-mas-c{margin:var(--sp-2) 0 0;display:grid;gap:var(--sp-2);max-width:70ch}
.osm-mas-c p{margin:0;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);line-height:1.55}.osm-mas-c b{color:var(--kz-c-text-2);font-weight:600}
.osm-gh{display:flex;align-items:center;gap:var(--sp-3);margin:var(--sp-5) 0 var(--sp-1);font:600 var(--kz-fs-xs)/1.4 var(--kz-font-ui);color:var(--kz-c-text-2)}
.osm-gh::after{content:"";flex:1;height:1px;background:var(--kz-c-border)}
.osm-p{margin:0 0 var(--sp-3);color:var(--kz-c-text-2);line-height:1.55;max-width:70ch}
.osm-sub{margin:var(--sp-5) 0 var(--sp-2);font:600 var(--kz-fs-s) var(--kz-font-ui);color:var(--kz-c-text)}
.osm-lim{margin:0;padding-left:18px;color:var(--kz-c-text-2);line-height:1.6}
.osm-lnk.osm-back{display:none}
.osm-lnk{appearance:none;background:none;border:0;padding:0;color:var(--kz-c-text);font:500 var(--kz-fs-s) var(--kz-font-ui);cursor:pointer;display:inline-flex;align-items:center;gap:6px;text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}
.osm-lnk:hover{text-decoration-thickness:2px}.osm-lnk:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px;border-radius:4px}
.osm-lnk[disabled]{color:var(--kz-c-text-2);cursor:not-allowed;text-decoration:none}
/* ajustes de paso a producción: planos, dos columnas, sin cajas */
.osm-ajh{display:flex;flex-wrap:wrap;align-items:center;gap:var(--sp-2) var(--sp-4);margin-top:var(--sp-5);padding:var(--sp-3) 0;border-top:1px solid var(--kz-c-border);border-bottom:1px solid var(--kz-c-border)}
.osm-ajh h4{margin:0;font:600 var(--kz-fs-m) var(--kz-font-ui);color:var(--kz-c-text)}
.osm-ajh .osm-tag{color:var(--kz-c-text-2);margin:0}
.osm-ajh .st{margin-left:auto;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px}
.osm-ajh .st .pto{color:var(--kz-c-success-text)}.osm-ajh .st.error{color:var(--kz-c-critical-text)}.osm-ajh .st.error .pto{color:var(--kz-c-critical-text)}
.osm-ajh .st .osm-lnk{font-size:var(--kz-fs-s)}
.osm-cols{columns:2 300px;column-gap:var(--sp-6);margin-top:var(--sp-4)}
.osm-bloque{break-inside:avoid;padding-bottom:var(--sp-4)}
.osm-cols .osm-gh{margin-top:0}
.osm-chk{display:flex;gap:var(--sp-3);align-items:flex-start;padding:9px 0;min-height:44px;cursor:pointer;color:var(--kz-c-text);font-size:var(--kz-fs-s);line-height:1.4}
.osm-chk.hijo{padding-left:32px}
.osm-chk.bloq{cursor:not-allowed;color:var(--kz-c-text-2)}
.osm-chk small{display:block;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);margin-top:2px}
#view-config input[type=checkbox]{appearance:none;width:20px;height:20px;margin:1px 0 0;flex:none;border:1.5px solid var(--kz-c-control-border);border-radius:6px;background:transparent;display:grid;place-content:center;cursor:pointer}
#view-config input[type=checkbox]::after{content:"";width:10px;height:6px;border-left:2px solid var(--kz-c-accent);border-bottom:2px solid var(--kz-c-accent);transform:rotate(-45deg) translate(1px,-1px);opacity:0}
#view-config input[type=checkbox]:checked{border-color:color-mix(in srgb,var(--kz-c-accent) 70%,transparent)}
#view-config input[type=checkbox]:checked::after{opacity:1}
#view-config input[type=checkbox]:disabled{border-style:dashed;cursor:not-allowed;opacity:.7}
#view-config input[type=checkbox]:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
.osm-aviso-l{min-height:1.2em;margin:var(--sp-2) 0 0;font-size:var(--kz-fs-s);color:var(--kz-c-warning-text)}
.osm-nota-i{display:flex;gap:var(--sp-2);align-items:flex-start;margin:var(--sp-3) 0 0;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);line-height:1.5}
.osm-nota-i svg{flex:none;margin-top:1px;color:var(--kz-c-text-2)}
/* campos: rótulo en sans, sin mayúsculas */
.osm-f{display:flex;flex-direction:column;gap:6px;margin-bottom:var(--sp-4);min-width:0}
.osm-f>label,.osm-f>.l{font-size:var(--kz-fs-s);font-weight:500;color:var(--kz-c-text-2)}
.osm-f input[type=text],.osm-f input[type=password],.osm-f select,.osm-f textarea{width:100%;box-sizing:border-box;background:var(--kz-c-bg);color:var(--kz-c-text);border:1px solid var(--kz-c-control-border);border-radius:10px;padding:0 var(--sp-3);min-height:42px;font:var(--kz-fs-s) var(--kz-font-ui)}
.osm-f textarea{padding:var(--sp-2) var(--sp-3);min-height:190px;resize:vertical;font-family:var(--kz-font-mono);font-size:var(--kz-fs-s);line-height:1.5}
.osm-f textarea.corta{min-height:72px;font-family:var(--kz-font-ui);font-size:var(--kz-fs-s)}
.osm-f :is(input,select,textarea):focus{border-color:var(--kz-c-focus)}
.osm-f :is(input,select,textarea):focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:1px}
.osm-f small{font-size:var(--kz-fs-s);color:var(--kz-c-text-2)}
.osm-f small.err{color:var(--kz-c-critical-text)}
#view-config [aria-invalid=true]{border-color:var(--kz-c-critical-text)}
.osm-rej{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0 var(--sp-4)}
.osm-pw{position:relative;display:flex;gap:var(--sp-2);align-items:center}.osm-f .osm-pw input{flex:1;min-width:0;font-family:var(--kz-font-mono);padding-right:52px}
.osm-ibtn{appearance:none;display:grid;place-items:center;width:44px;height:42px;flex:none;border-radius:10px;border:1px solid var(--kz-c-control-border);background:var(--kz-c-surface);color:var(--kz-c-text-2);cursor:pointer}
.osm-ibtn:hover{border-color:var(--kz-c-text-2);background:var(--kz-c-hover)}.osm-ibtn[aria-pressed=true]{color:var(--kz-c-accent);border-color:var(--kz-c-accent)}
.osm-ibtn:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
.osm-ojo-t{position:absolute;right:64px;top:50%;transform:translateY(-50%);pointer-events:none;font:var(--kz-fs-xs) var(--kz-font-mono);color:var(--kz-c-text-2)}
.osm-toggles{display:flex;flex-wrap:wrap;gap:var(--sp-2)}
.osm-pill{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--kz-c-border-strong);border-radius:999px;background:transparent;color:var(--kz-c-text-2);padding:2px var(--sp-2);font:var(--kz-fs-xs) var(--kz-font-ui);white-space:nowrap}
.osm-pill.mono{font-family:var(--kz-font-mono);border-radius:7px}
.osm-pill.w{border-color:color-mix(in srgb,var(--kz-c-warning) 45%,transparent);color:var(--kz-c-warning-text)}.osm-pill.x{border-color:var(--kz-c-critical);color:var(--kz-c-critical-text)}
.osm-pill.osm-tg{appearance:none;color:var(--kz-c-text);border-color:var(--kz-c-control-border);padding:0 var(--sp-3);min-height:36px;font-size:var(--kz-fs-s);cursor:pointer}
.osm-tg:hover{border-color:var(--kz-c-text-2);background:var(--kz-c-hover)}
.osm-tg[aria-pressed=true]{border-color:var(--kz-c-accent);color:var(--kz-c-accent);background:var(--kz-c-brand-subtle)}
.osm-tg.prod[aria-pressed=true]{border-color:var(--kz-c-critical-text);color:var(--kz-c-critical-text);background:var(--kz-c-critical-subtle)}
.osm-tg.add{border-style:dashed;color:var(--kz-c-text-2)}
.osm-tg:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
@media (max-width:600px){#view-config :is(.osm-pill.osm-tg,.osm-casillas label,.osm-pg .kz-btn){min-height:44px}}   /* en el celular, 44 px de área táctil */
.osm-nueva-e{display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap;margin-top:var(--sp-2)}.osm-nueva-e input{flex:1;min-width:160px}
/* tabla de permisos: radios propios con 44 px de área táctil */
table.osm-perm{width:100%;border-collapse:collapse}
.osm-perm th{font:600 var(--kz-fs-xs)/1.4 var(--kz-font-ui);color:var(--kz-c-text-2);text-align:center;padding:var(--sp-2) var(--sp-1);border-bottom:1px solid var(--kz-c-border)}
.osm-perm th:first-child{text-align:left}
.osm-perm td{border-bottom:1px solid var(--kz-c-border);padding:0;text-align:center}
.osm-perm th[scope=row]{text-align:left;padding:10px var(--sp-1);font:600 var(--kz-fs-s) var(--kz-font-ui);color:var(--kz-c-text);border-bottom:1px solid var(--kz-c-border)}
.osm-perm th[scope=row] small{display:block;font:400 var(--kz-fs-s) var(--kz-font-ui);color:var(--kz-c-text-2)}
.osm-perm label{display:grid;place-items:center;min-width:44px;min-height:52px;cursor:pointer}
.osm-perm label.no{cursor:not-allowed}
.osm-perm input{appearance:none;width:20px;height:20px;margin:0;border-radius:50%;border:1.5px solid var(--kz-c-control-border);display:grid;place-content:center;cursor:pointer;background:transparent}
.osm-perm input:checked{border-color:var(--kz-c-accent)}
.osm-perm input:checked::after{content:"";width:10px;height:10px;border-radius:50%;background:var(--kz-c-accent)}
.osm-perm input:disabled{border-style:dashed;cursor:not-allowed}
.osm-perm input:disabled:checked{border-color:var(--kz-c-warning-text)}.osm-perm input:disabled:checked::after{background:var(--kz-c-warning-text)}
.osm-perm input:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:3px}
.osm-perm td.osm-perm-script{text-align:left;padding:10px var(--sp-2);color:var(--kz-c-text-2);font:400 var(--kz-fs-s) var(--kz-font-ui)}
.osm-perm .sh{display:none}.osm-perm abbr{text-decoration:none;cursor:help}
.osm-aviso-c{display:flex;gap:var(--sp-3);align-items:flex-start;border-radius:12px;padding:var(--sp-3) var(--sp-4);margin:0 0 var(--sp-4);font-size:var(--kz-fs-s);line-height:1.5;color:var(--kz-c-text-2);background:var(--kz-c-critical-subtle)}
.osm-aviso-c.amb{background:var(--kz-c-warning-subtle)}
.osm-aviso-c svg{flex:none;margin-top:1px;color:var(--kz-c-critical-text)}.osm-aviso-c.amb svg{color:var(--kz-c-warning-text)}
/* pie de guardado: [Quitar] … [estado] [Descartar] [Guardar]; fijo abajo mientras hay cambios */
.kz-btn[aria-busy=true]{cursor:progress}
.osm-pg{display:flex;align-items:center;gap:var(--sp-3);flex-wrap:wrap;margin-top:var(--sp-5);padding-top:var(--sp-4);border-top:1px solid var(--kz-c-border);background:var(--kz-c-bg)}
.osm-pg .est{margin-left:auto;font-size:var(--kz-fs-s);color:var(--kz-c-text-2)}
.osm-pg .est.sucio{color:var(--kz-c-warning-text)}.osm-pg .est.ok{color:var(--kz-c-success-text)}.osm-pg .est.err{color:var(--kz-c-critical-text)}
.osm-pg.sucio{position:sticky;bottom:0;z-index:3;padding-bottom:var(--sp-3);box-shadow:0 -14px 18px -6px var(--kz-c-bg),0 16px 0 0 var(--kz-c-bg)}
/* estados: carga, vacío y error */
/* cargando: bloque quieto que late despacio (sin brillo ni degradado) */
.osm-esq{height:46px;border-radius:var(--kz-radius-md);margin:0 0 var(--sp-1);background:var(--kz-c-hover);animation:osm-late 1.6s ease-in-out infinite}
@keyframes osm-late{50%{opacity:.5}}
/* Un solo patrón de vacío en toda la consola (Agentes, Skills, BD, Terminal, Uso de IA, Timesheet): mismo borde,
   mismo relleno y alineado a la izquierda. Fuera de Config no existen --sp-*, por eso lleva los espaciados de la marca. */
.osm-vacio-caja{display:flex;flex-direction:column;align-items:flex-start;gap:var(--kz-space-3);padding:var(--kz-space-8) var(--kz-space-6);border:1px dashed var(--kz-c-border-strong);border-radius:14px;max-width:60ch;color:var(--kz-c-text-2);line-height:1.5}
.osm-vacio-caja b{color:var(--kz-c-text);font-size:var(--kz-fs-m);font-weight:600}
/* Sin skill elegida: una indicación tranquila junto a la lista, no un panel de relleno con borde punteado */
.osm-det-skills>.osm-vacio-caja{border:0;padding:var(--sp-2) 0;background:none}
.osm-err-caja{display:flex;gap:var(--sp-3);align-items:flex-start;padding:var(--sp-3) var(--sp-4);border-radius:12px;background:var(--kz-c-critical-subtle);color:var(--kz-c-text-2);font-size:var(--kz-fs-s);line-height:1.5}
.osm-err-caja>svg{color:var(--kz-c-critical-text);flex:none;margin-top:2px}
.osm-err-caja>div{display:grid;gap:var(--sp-2);justify-items:start}
.osm-err-caja b{color:var(--kz-c-text);font-size:var(--kz-fs-s)}
.osm-err-caja details summary{cursor:pointer;color:var(--kz-c-text-2)}.osm-err-caja code{font:var(--kz-fs-xs) var(--kz-font-mono);color:var(--kz-c-text-2);word-break:break-word}
.osm-err{color:var(--kz-c-critical-text);font-size:var(--kz-fs-s);margin:0 0 var(--sp-3)}
/* Config · Terminal: activación, marcas (lista + editor) y previsualización fija (prefijo osm-tm-) */
.osm-tm{display:grid;grid-template-columns:minmax(300px,520px) minmax(0,1fr);gap:var(--sp-6);align-items:start;max-width:1280px}
@media (max-width:1100px){.osm-tm{grid-template-columns:1fr}}
.osm-tm-izq{display:grid;gap:var(--sp-5);min-width:0}
.osm-tm-der{position:sticky;top:0;display:grid;gap:var(--sp-3);min-width:0}
@media (max-width:1100px){.osm-tm-der{position:static}}
.osm-tm-sec{display:grid;gap:var(--sp-1)}
.osm-tm-sec>h3{margin:0 0 var(--sp-2);font:600 var(--kz-fs-s) var(--kz-font-ui);color:var(--kz-c-text)}
.osm-tm-sec select,.osm-tm-ed input[type=text],.osm-tm-ed select{font:var(--kz-fs-s) var(--kz-font-ui);min-height:40px;padding:0 var(--sp-3);border-radius:10px;border:1px solid var(--kz-c-control-border);background:var(--kz-c-surface-raised);color:var(--kz-c-text);width:100%;max-width:420px;box-sizing:border-box}
.osm-tm-l{font-size:var(--kz-fs-s);color:var(--kz-c-text-2);margin:var(--sp-2) 0 var(--sp-1);display:block}
/* Config · Celular (prefijo osm-mv-) */
.osm-mv-reqs,.osm-mv-lista{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-2)}
.osm-mv-req{display:flex;gap:var(--sp-3);align-items:flex-start;padding:var(--sp-3) 0;border-bottom:1px solid var(--kz-c-border)}
.osm-mv-req>span:last-child{display:grid;gap:2px;min-width:0;flex:1}
.osm-mv-req b,.osm-mv-disp b{color:var(--kz-c-text);font:600 var(--kz-fs-s) var(--kz-font-ui)}
.osm-mv-req small,.osm-mv-disp small{color:var(--kz-c-text-2);font-size:var(--kz-fs-s);line-height:1.45;overflow-wrap:anywhere}
.osm-mv-pto{flex:none;width:10px;height:10px;border-radius:50%;margin-top:6px;background:var(--kz-c-warning-text)}
.osm-mv-req.ok .osm-mv-pto{background:var(--kz-c-success-text)}
.osm-mv-pub{display:grid;gap:var(--sp-2);margin-top:var(--sp-2)}
.osm-mv-pub label{font-size:var(--kz-fs-s);color:var(--kz-c-text-2)}
.osm-mv-pub input{font:var(--kz-fs-s) var(--kz-font-mono);min-height:40px;padding:0 var(--sp-3);border-radius:10px;border:1px solid var(--kz-c-control-border);background:var(--kz-c-surface-raised);color:var(--kz-c-text);width:100%;max-width:420px;box-sizing:border-box}
.osm-mv-msg{font-size:var(--kz-fs-s);color:var(--kz-c-text-2)}.osm-mv-msg.err{color:var(--kz-c-critical-text)}
.osm-mv-disp{display:flex;align-items:center;gap:var(--sp-3);padding:var(--sp-2) var(--sp-3);border:1px solid var(--kz-c-border);border-radius:10px}
.osm-mv-disp>span{display:grid;gap:2px;flex:1;min-width:0}.osm-mv-disp.ina{opacity:.7}
.osm-mv-nada{margin:0;color:var(--kz-c-text-2);font-size:var(--kz-fs-s)}
.osm-mv-ina summary{cursor:pointer;color:var(--kz-c-text-2);font-size:var(--kz-fs-s);margin:var(--sp-2) 0}
.osm-mv-con{padding:var(--sp-4);border:1px solid var(--kz-c-border);border-radius:14px;background:var(--kz-c-surface)}
.osm-mv-qr{background:var(--kz-white);border-radius:12px;padding:var(--sp-2);justify-self:center;max-width:100%;overflow:auto}
.osm-mv-qr svg{display:block}
.osm-mv-acc{display:flex;align-items:center;gap:var(--sp-3);flex-wrap:wrap;justify-content:center}
.osm-mv-cuenta{font:600 var(--kz-fs-s) var(--kz-font-mono);color:var(--kz-c-text-2)}
.osm-mv-vacio{display:grid;gap:var(--sp-2);justify-items:start;padding:var(--sp-4) 0}
.osm-tm-sw{display:flex;gap:var(--sp-3);align-items:flex-start;padding:10px 0;min-height:44px;cursor:pointer;color:var(--kz-c-text);font-size:var(--kz-fs-s);line-height:1.4}
#view-config .osm-tm-sw input[type=checkbox]{appearance:none;display:block;flex:none;width:42px;height:24px;border:0;border-radius:12px;background:var(--kz-c-border-strong);position:relative;cursor:pointer;margin-top:1px;transition:background .15s}
#view-config .osm-tm-sw input[type=checkbox]::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border:0;border-radius:50%;background:var(--kz-white);opacity:1;transform:none;transition:transform .15s}
#view-config .osm-tm-sw input[type=checkbox]:checked{background:var(--kz-c-accent)}
#view-config .osm-tm-sw input[type=checkbox]:checked::after{transform:translateX(18px)}
#view-config .osm-tm-sw input[type=checkbox]:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
.osm-tm-sw small{display:block;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);margin-top:2px}
.osm-tm-marcas{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp-2)}
.osm-tm-mc{appearance:none;width:100%;display:flex;align-items:center;gap:var(--sp-3);padding:10px var(--sp-3);min-height:52px;border-radius:12px;border:1px solid var(--kz-c-control-border);background:transparent;color:var(--kz-c-text);text-align:left;cursor:pointer;font:var(--kz-fs-s) var(--kz-font-ui)}
.osm-tm-mc:hover{border-color:var(--kz-c-text-2);background:var(--kz-c-hover)}.osm-tm-mc[aria-current=true]{border-color:var(--kz-c-text);background:var(--kz-c-hover)}
.osm-tm-mc .n{flex:1;min-width:0}.osm-tm-mc .n small{display:block;color:var(--kz-c-text-2);font-size:var(--kz-fs-s)}
.osm-tm-sws{display:flex;flex:none;border-radius:6px;overflow:hidden;border:1px solid color-mix(in srgb,var(--kz-c-text) 15%,transparent)}
.osm-tm-sws i{width:14px;height:24px}
.osm-tm-tag{font:600 var(--kz-fs-xs)/1.4 var(--kz-font-ui);padding:2px 10px;border-radius:999px;background:var(--kz-c-success-subtle);color:var(--kz-c-success-text);flex:none}
.osm-tm-ed{display:grid;gap:var(--sp-1);padding:var(--sp-4);border:1px solid var(--kz-c-control-border);border-radius:14px}
.osm-tm-ed>h3{margin:0 0 var(--sp-2);font:600 var(--kz-fs-m) var(--kz-font-ui);color:var(--kz-c-text)}
.osm-tm-cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:var(--sp-2) var(--sp-4)}
.osm-tm-col{display:flex;align-items:center;gap:var(--sp-2);min-height:40px}
.osm-tm-col input[type=color]{flex:none;width:40px;height:32px;padding:0;border:1px solid var(--kz-c-control-border);border-radius:8px;background:transparent;cursor:pointer}
.osm-tm-col input[type=text]{width:90px;min-height:32px;font:var(--kz-fs-s) var(--kz-font-mono);padding:0 8px;border-radius:8px;border:1px solid var(--kz-c-control-border);background:var(--kz-c-surface-raised);color:var(--kz-c-text)}
.osm-tm-col span{font-size:var(--kz-fs-s);color:var(--kz-c-text-2);line-height:1.25}
.osm-tm-ed details{margin-top:var(--sp-2)}.osm-tm-ed summary{cursor:pointer;color:var(--kz-c-text-2);font-size:var(--kz-fs-s);padding:6px 0}
.osm-tm-img{display:flex;align-items:center;gap:var(--sp-3);flex-wrap:wrap;min-height:44px}
.osm-tm-img .pv{width:120px;height:44px;border:1px dashed var(--kz-c-control-border);border-radius:8px;display:grid;place-items:center;background:var(--kz-white);overflow:hidden;color:var(--kz-neutral-600);font-size:var(--kz-fs-xs)}
.osm-tm-img .pv img{max-width:112px;max-height:40px;width:auto;height:auto;object-fit:contain}.osm-tm-img.ico .pv img{max-width:40px}
.osm-tm-img.ico .pv{width:44px}
.osm-tm-rango{display:flex;align-items:center;gap:var(--sp-3)}.osm-tm-rango input{flex:1;max-width:260px}
.osm-tm-prev-h{display:flex;align-items:baseline;gap:var(--sp-3);flex-wrap:wrap;margin:0}
.osm-tm-prev-h b{font-size:var(--kz-fs-s);color:var(--kz-c-text)}.osm-tm-prev-h span{font-size:var(--kz-fs-s);color:var(--kz-c-text-2)}
.osm-tm-win{border-radius:10px;overflow:hidden;box-shadow:var(--kz-shadow-2);border:1px solid color-mix(in srgb,var(--kz-c-text) 6%,transparent)}
.osm-tm-tabs{display:flex;align-items:flex-end;gap:2px;height:34px;padding:0 6px;font:var(--kz-fs-xs) var(--kz-font-ui);overflow:hidden}
.osm-tm-tab{padding:7px 12px;border-radius:7px 7px 0 0;display:flex;gap:6px;align-items:center;white-space:nowrap}
.osm-tm-tab.on{font-weight:600}
.osm-tm-ico{width:12px;height:12px;border-radius:50%;flex:none;object-fit:contain}
.osm-tm-body{position:relative;padding:10px 12px 12px;font:var(--kz-fs-xs)/1.55 "Cascadia Code",Consolas,var(--kz-font-mono);white-space:pre-wrap;min-height:210px;overflow:hidden}
.osm-tm-agua{position:absolute;inset:10px;display:flex;pointer-events:none}
.osm-tm-agua img{width:34%;height:auto;align-self:inherit}
.osm-tm-agua b{font:700 var(--kz-fs-l) var(--kz-font-ui)}
.osm-tm-txt{position:relative}
.osm-tm-bar{display:flex;gap:8px;margin:6px 0}.osm-tm-bar i{flex:none;width:3px;border-radius:2px}
.osm-tm-bar div{flex:1;min-width:0}
.osm-tm-st{margin-top:10px;padding-top:6px;font-weight:700}
.osm-tm-nota{display:flex;gap:var(--sp-2);align-items:center;margin:0;font-size:var(--kz-fs-s);color:var(--kz-c-text-2)}
.osm-tm-plan{margin:var(--sp-2) 0 0;padding-left:1.2em;font-size:var(--kz-fs-s);color:var(--kz-c-text-2);line-height:1.6}
.osm-tm-cod{display:flex;gap:var(--sp-2);flex-wrap:wrap;align-items:center}
.osm-tm-cod input{font:var(--kz-fs-s) var(--kz-font-ui);min-height:40px;padding:0 var(--sp-3);border-radius:10px;border:1px solid var(--kz-c-control-border);background:var(--kz-c-surface-raised);color:var(--kz-c-text);flex:1 1 200px;max-width:300px}
.osm-tm-mc:disabled{background:var(--kz-c-surface);border-color:var(--kz-c-border);color:var(--kz-c-text-2);cursor:progress}
/* Config · Marcas: documento de ejemplo con la marca (prefijo osm-mc-) */
.osm-mc-doc{border-radius:10px;padding:18px 20px 14px;box-shadow:var(--kz-shadow-2);font:var(--kz-fs-s)/1.5 var(--kz-font-ui)}
.osm-mc-cab{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-bottom:10px;margin-bottom:12px}
.osm-mc-logo{max-height:34px;max-width:170px;object-fit:contain}
.osm-mc-kick{margin:0;font:600 var(--kz-fs-xs) var(--kz-font-mono)}
.osm-mc-doc h4{margin:2px 0 4px;font:700 var(--kz-fs-m)/1.3 var(--kz-font-ui)}
.osm-mc-doc p{margin:0 0 10px}
.osm-mc-tab{width:100%;border-collapse:collapse;font-size:var(--kz-fs-xs)}
.osm-mc-tab th,.osm-mc-tab td{text-align:left;padding:6px 8px}
.osm-mc-pie{margin:12px 0 0!important;padding-top:8px;font-size:var(--kz-fs-xs)}
.osm-mc-ok{margin:0;padding:10px 14px;border-radius:var(--kz-radius-md);background:var(--kz-c-success-subtle);color:var(--kz-c-text);font-size:var(--kz-fs-s)}
.osm-tm-tag.sec{background:color-mix(in srgb,var(--kz-c-text) 18%,transparent);color:var(--kz-c-text-2)}
.osm-mc-chk{margin-top:var(--sp-2)}
/* ayuda «?» */
.osm-ayuda{appearance:none;position:relative;display:inline-grid;place-items:center;width:32px;height:32px;border-radius:50%;border:1px solid var(--kz-c-control-border);background:transparent;color:var(--kz-c-text-2);font:600 var(--kz-fs-s) var(--kz-font-ui);cursor:pointer}
  @media (max-width:600px){.osm-ayuda{width:44px;height:44px}}
.osm-ayuda::after{content:"";position:absolute;inset:-8px}
.osm-ayuda:hover{border-color:var(--kz-c-text-2);background:var(--kz-c-hover);color:var(--kz-c-text)}.osm-ayuda:focus-visible{outline:2px solid var(--kz-c-focus);outline-offset:2px}
dialog.osm-dlg.ancho{max-width:600px}
.osm-ayuda-t p{color:var(--kz-c-text-2);font-size:var(--kz-fs-s);line-height:1.55;margin:0 0 var(--sp-3)}.osm-ayuda-t b{color:var(--kz-c-text)}
/* agentes: héroe, chips, herramientas, actividad y memoria */
.osm-heroe{display:flex;gap:var(--sp-5);align-items:center;margin:0 0 var(--sp-3)}
.osm-lema{font-style:italic;color:var(--kz-c-text-2);margin:var(--sp-1) 0 0;font-size:var(--kz-fs-s)}
.osm-pills{display:flex;flex-wrap:wrap;gap:6px;margin-top:var(--sp-2)}
.osm-herr{display:flex;flex-wrap:wrap;gap:6px}
.osm-num{display:flex;gap:var(--sp-5);flex-wrap:wrap;margin-bottom:var(--sp-2)}.osm-num div{font:300 var(--kz-fs-xl)/1.1 var(--kz-font-display);font-variant-numeric:tabular-nums}.osm-num small{display:block;font:400 var(--kz-fs-xs) var(--kz-font-ui);color:var(--kz-c-text-2)}
.osm-tabla{width:100%;border-collapse:collapse;font:var(--kz-fs-xs) var(--kz-font-mono)}.osm-tabla td{padding:6px;border-bottom:1px solid var(--kz-c-border);color:var(--kz-c-text-2)}
.osm-mem{display:flex;flex-direction:column;gap:2px}
.osm-mem .osm-row{padding:var(--sp-2) var(--sp-3)}
.osm-ver{white-space:pre-wrap;font:var(--kz-fs-s)/1.6 var(--kz-font-mono);color:var(--kz-c-text-2);background:var(--kz-c-surface);border:1px solid var(--kz-c-border);border-radius:10px;padding:11px;max-height:42vh;overflow:auto}
.osm-casillas{display:flex;flex-wrap:wrap;gap:var(--sp-1) var(--sp-4)}.osm-casillas label{display:flex;align-items:center;gap:var(--sp-2);min-height:36px;font-size:var(--kz-fs-s);color:var(--kz-c-text)}
.osm-colores{display:flex;gap:var(--sp-2);flex-wrap:wrap}.osm-colores label{position:relative;cursor:pointer;display:grid;place-items:center;width:36px;height:36px}
.osm-colores input{position:absolute;opacity:0;width:1px;height:1px}
.osm-colores span{display:block;width:26px;height:26px;border-radius:50%;border:2px solid transparent;box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--kz-black) 25%,transparent)}
.osm-colores span.auto{border:2px dashed var(--kz-c-text-2);box-shadow:none}
.osm-colores input:checked+span{border-color:var(--kz-c-text)}.osm-colores input:focus-visible+span{outline:2px solid var(--kz-c-focus);outline-offset:2px}
.osm-prev{display:flex;align-items:center;gap:var(--sp-4);margin-bottom:var(--sp-3)}
.osm-mono{font-family:var(--kz-font-mono)}
.osm-etq{display:inline-block;font:var(--kz-text-caption);color:var(--kz-c-text-2);margin:0 0 var(--sp-1)}
/* movimiento sutil */
.osm-det.entra{animation:osm-entra .18s ease-out}
@keyframes osm-entra{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.osm-pg.sucio{animation:osm-sube .16s ease-out}
@keyframes osm-sube{from{transform:translateY(6px);opacity:.6}to{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){#view-config *,#view-config *::before,#view-config *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
/* una columna: lista o ficha, con «volver» */
@media (max-width:900px){
  .osm-split{grid-template-columns:1fr}
  .osm-split.ver-det>.osm-lista{display:none}
  .osm-split:not(.ver-det)>.osm-det{display:none}
  .osm-lnk.osm-back{display:inline-flex;margin:0 0 var(--sp-3);min-height:44px}

}
@media (max-width:600px){
  #view-config .osm-cfg{padding:var(--sp-4) 16px var(--sp-6)}
  .osm-tabs{gap:var(--sp-4)}
  .osm-heroe{gap:var(--sp-3)}
  .osm-pg{gap:var(--sp-2)}
  .osm-pg .est{flex:1 1 100%;margin-left:0}
  .osm-pg .g,.osm-pg .d{flex:1;min-height:44px}
  .osm-pg .q{order:9;flex:1 1 100%;justify-content:flex-start;text-align:left;min-height:40px}
  .osm-perm .lg{display:none}.osm-perm .sh{display:inline}
  .osm-pill.osm-tg,details.osm-mas>summary{min-height:44px}
  .kz-btn{min-height:44px}.osm-search,.osm-search input{min-height:44px}
  details.osm-g>summary.osm-grp{min-height:44px;margin:var(--sp-1) 0 0}
  #view-config select,#view-config input[type=text],#view-config input[type=password],#view-config input[type=color]{min-height:44px}
}
` }));

  // ------------------------------------------------------------ pestañas y vistas (las maneja la consola)
  const tabs = $(".seg.tabs"), main = $("main"), footer = $("footer");
  if (!tabs || !main) return;
  for (const [v, t] of [["oficina", "Oficina"], ["mandos", "Mandos"], ["config", "⚙ Config"]]) {
    const b = el("button", { type: "button", textContent: t }); b.dataset.view = v; b.setAttribute("aria-pressed", "false"); tabs.append(b);
  }

  const vMandos = el("section", { className: "view", id: "view-mandos", ariaLabel: "Mandos de Korteza" });
  const vConfig = el("section", { className: "view", id: "view-config", ariaLabel: "Configuración" });
  const vOficina = el("section", { className: "view", id: "view-oficina", ariaLabel: "Oficina 3D de los Kores" });
  main.append(vOficina, vMandos, vConfig);

  // Por si la consola de este usuario no engancha botones nuevos (plantilla propia): el cambio de vista
  // también se hace aquí, con el mismo efecto que el suyo.
  // En el celular la barra de pestañas se desplaza de lado: la pestaña elegida se trae a la vista para que no quede
  // cortada por la máscara del borde (pasaba con CONFIG, la última).
  // La primera pestaña visible empieza siempre en su borde (nunca cortada) y el degradado sale solo del lado donde hay
  // más pestañas (clases izq/der); la elegida queda entera a la vista.
  const bordes = () => { const d = tabs.scrollWidth > tabs.clientWidth + 2; tabs.classList.toggle("osm-desliza", d);
    tabs.classList.toggle("izq", d && tabs.scrollLeft > 2); tabs.classList.toggle("der", d && tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 2); };
  const verPestana = (b) => {
    bordes(); if (!b || tabs.scrollWidth <= tabs.clientWidth + 2) return;
    const fin = b.offsetLeft + b.offsetWidth - tabs.offsetLeft, l = [...tabs.querySelectorAll("button")];
    const primera = l.find((x) => fin - (x.offsetLeft - tabs.offsetLeft) <= tabs.clientWidth - 24) || b;   // 24 px: el degradado derecho
    tabs.scrollTo({ left: Math.max(0, primera.offsetLeft - tabs.offsetLeft - (primera === l[0] ? 0 : 20)), behavior: "auto" });
    bordes();
  };
  tabs.addEventListener("scroll", bordes, { passive: true });
  addEventListener("resize", () => verPestana(tabs.querySelector('button[aria-pressed="true"]')));
  tabs.addEventListener("click", (ev) => { const b = ev.target.closest("button[data-view]"); if (b) setTimeout(() => verPestana(b), 0); });
  setTimeout(() => verPestana(tabs.querySelector('button[aria-pressed="true"]')), 300);
  tabs.addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-view]"); if (!b || !["oficina", "mandos", "config"].includes(b.dataset.view)) return;
    setTimeout(() => {
      if ($("#view-" + b.dataset.view).classList.contains("active")) return;
      tabs.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      document.querySelectorAll(".view").forEach((x) => x.classList.toggle("active", x.id === "view-" + b.dataset.view));
    }, 0);
  });

  // ------------------------------------------------------------ OFICINA 3D (con interruptor para aliviar carga)
  // La escena solo existe mientras la pestaña está a la vista Y la oficina está encendida: al salir de la pestaña o
  // apagarla, el iframe se vacía (about:blank) y la GPU y la RAM de three.js se liberan. La elección se recuerda.
  const OF_CLAVE = "os-oficina";
  const ofEncendida = () => { try { return localStorage.getItem(OF_CLAVE) !== "off"; } catch (_) { return true; } };
  // Absoluto a toda la vista: como ítem flex el iframe se quedaba en sus 150 px por defecto.
  // La oficina es un lienzo: siempre oscura, también con el tema claro (como Mapa, Corteza y Aprendizaje), así sus
  // controles superpuestos toman los colores del tema oscuro y se leen sobre la escena.
  vOficina.dataset.theme = "dark";
  const ofMarco = el("iframe", { title: "Oficina 3D de los Kores", className: "osm-of-marco" });
  const ofBoton = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary osm-of-btn" });   // abajo: arriba están los chips de la escena
  const ofApagada = el("div", { className: "osm-of-apagada" },
    el("p", { className: "osm-k", textContent: "Oficina apagada" }),
    el("p", { className: "osm-nota", textContent: "Está apagada para aliviar la carga: no corre la escena 3D ni usa GPU. Tus Kores siguen trabajando igual; su estado lo ves en Ingeniería › Kores." }),
    el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--primary", textContent: "Encender la oficina", onclick: () => ofFijar(true) }));
  // La vista ya es position:absolute (inset:0) por la consola: es el contenedor de la escena; no se le cambia el position.
  vOficina.append(ofBoton, ofMarco, ofApagada);
  const ICONO_APAGAR = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M12 3v8"/><path d="M6.3 7.3a8 8 0 1 0 11.4 0"/></svg>';
  let ofCargando = false, ofEspera = 0;
  function ofSync() {
    const on = ofEncendida(), visible = vOficina.classList.contains("active");
    ofBoton.innerHTML = ICONO_APAGAR + "<span>Apagar la oficina</span>"; ofBoton.hidden = !on;
    ofApagada.hidden = on; ofMarco.hidden = !on;
    const quiere = on && visible ? "/estado/oficina.html?embebida=1" : "about:blank";
    // Si se sale mientras la escena todavía carga, se vacía al terminar de cargar: cortarla a medias deja
    // peticiones fallidas (hojas y módulos abortados) sin ganar nada.
    if (quiere === "about:blank" && ofCargando) return pintarRam();
    // Con peticiones de la oficina en curso, se espera a que termine (máx. ~3 s) antes de vaciar el marco.
    if (quiere === "about:blank" && !ofMarco.src.endsWith(quiere) && ofEspera < 30) {
      let ocupada = false; try { ocupada = !!(ofMarco.contentWindow && ofMarco.contentWindow.__ofiEnVuelo > 0); } catch (_) { /* otro origen */ }
      if (ocupada) { ofEspera++; setTimeout(ofSync, 100); return pintarRam(); }
    }
    ofEspera = 0;
    if (!ofMarco.src.endsWith(quiere)) { ofMarco.src = quiere; ofCargando = quiere !== "about:blank"; }
    pintarRam();
  }
  ofMarco.addEventListener("load", () => { if (!ofCargando) return; ofCargando = false; ofSync(); });
  function ofFijar(on) { try { localStorage.setItem(OF_CLAVE, on ? "on" : "off"); } catch (_) { /* sin almacenamiento: vale para esta visita */ } decir(on ? "oficina encendida" : "oficina apagada: se liberó la escena 3D", "ok"); ofSync(); }
  ofBoton.addEventListener("click", () => ofFijar(false));
  new MutationObserver(ofSync).observe(vOficina, { attributes: true, attributeFilter: ["class"] });

  // ------------------------------------------------------------ pie: estado del OS y línea de resultado
  const pie = el("span", { className: "osm-pie" },
    el("span", { id: "osm-os" }, el("span", { className: "luz" }), "…"), el("button", { type: "button", id: "osm-os-b", textContent: "…" }),
    el("span", { id: "osm-ram", className: "osm-pie-extra", title: "" }), el("span", { id: "osm-linea" }));
  // Consumo de RAM del Personal OS: el servidor (memoria real de su proceso) y esta página (memoria JavaScript que
  // reporta el navegador, solo en los basados en Chromium; es una aproximación). La GPU no se puede medir desde aquí.
  function pintarRam() {
    try {
      const r = $("#osm-ram"); if (!r) return;
      const srv = window.__osRec && window.__osRec.servidor_mb;
      const pag = performance && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
      const of = ofEncendida() ? (vOficina.classList.contains("active") ? "la oficina está corriendo" : "la oficina está en pausa") : "la oficina está apagada";
      // En el pie, una frase de usuario; el desglose (servidor y página) queda en el detalle al pasar el cursor.
      const total = (srv || 0) + (pag || 0);
      const frase = [total ? `Korteza usa unos ${total} MB de memoria` : null, of].filter(Boolean).join("; ");
      r.textContent = frase.charAt(0).toUpperCase() + frase.slice(1) + ".";
      r.title = "Detalle: " + [srv != null ? `servidor local ${srv} MB (memoria real del proceso)` : null, pag != null ? `esta página ~${pag} MB (memoria JavaScript que reporta el navegador; no incluye GPU)` : null].filter(Boolean).join(" · ") + ". La oficina solo consume mientras su pestaña está abierta y encendida.";
    } catch (_) { /* el pie nunca rompe la consola */ }
  }
  if (footer) footer.insertBefore(pie, footer.lastElementChild);
  const decir = (t, tono, detalle) => { const l = $("#osm-linea"); l.textContent = t ? "· " + t : ""; l.className = tono || ""; if (detalle) l.title = detalle; else l.removeAttribute("title"); };

  const dlg = el("dialog", { className: "osm-dlg kz-modal__dialog" }, el("h2", { className: "kz-modal__title" }), el("p", { className: "kz-modal__text" }),
    el("div", { className: "kz-modal__actions" }, el("button", { type: "button", className: "kz-btn kz-btn--secondary", textContent: "Cancelar" }), el("button", { type: "button", className: "kz-btn kz-btn--primary", textContent: "Confirmar" })));
  document.body.append(dlg);
  // Verbos que destruyen o quitan algo: su confirmación va con el botón de peligro (marca: el rojo es estado o peligro).
  const VERBO_PELIGRO = /^(Borrar|Quitar|Eliminar|Descartar|Revocar|Desconectar|Apagar|Reemplazar|Sí, descartar|Sí, cambiar)/i;
  function confirmar(titulo, texto, textoSi, opc) {
    dlg.querySelector("h2").textContent = titulo; dlg.querySelector("p").textContent = texto;
    const [no, si] = dlg.querySelectorAll("button");
    si.textContent = textoSi || "Confirmar";
    const peligro = opc && opc.peligro != null ? !!opc.peligro : VERBO_PELIGRO.test(si.textContent);
    si.className = "kz-btn " + (peligro ? "kz-btn--danger" : "kz-btn--primary");
    dlg.classList.toggle("peligro", peligro);
    return new Promise((ok) => {
      const fin = (v) => { dlg.close(); si.onclick = no.onclick = null; ok(v); };
      si.onclick = () => fin(true); no.onclick = () => fin(false);
      dlg.addEventListener("cancel", () => fin(false), { once: true });
      dlg.showModal(); no.focus();
    });
  }
  // El mismo diálogo para toda la consola (timesheet, salud, Telegram): una sola forma de confirmar.
  window.KZ = window.KZ || {};
  window.KZ.confirmar = confirmar;
  window.KZ.decir = (t, tono, detalle) => decir(t, tono, detalle);

  const reportar = (m) => { try { fetch("/api/log", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify({ m: String(m).slice(0, 1500) }) }); } catch (_) { /* nada */ } };
  addEventListener("error", (e) => reportar(`${e.message} @${e.filename}:${e.lineno}`));
  addEventListener("unhandledrejection", (e) => reportar(e.reason));

  async function accion(id, cuerpo) {
    const r = await fetch(`/api/accion/${id}`, { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify(cuerpo || {}) });
    let j; try { j = await r.json(); } catch (_) { j = { ok: false, mensaje: mensajeHttp(r.status), codigo: "HTTP " + r.status }; }
    if (r.status === 403) j.mensaje = "el servidor se reinició: recarga la página (Ctrl+R)";
    return j;
  }
  async function correr(id, o) {
    o = o || {};
    if (o.confirmar && !(await confirmar(o.etiqueta || id, o.confirmar, o.verbo || o.etiqueta || "Confirmar", o.peligro != null ? { peligro: o.peligro } : null))) return;
    if (o.boton) o.boton.setAttribute("aria-busy", "true");
    decir(`${o.etiqueta || id}: en marcha…`, "trab");
    try {
      const r = await accion(id, o.cuerpo);
      decir(`${o.etiqueta || id}: ${r.mensaje || (r.ok ? "hecho" : "no se pudo")}`, r.ok ? "ok" : "error", r.codigo ? "Detalle técnico: " + r.codigo : null);
      if (r.ok && o.recargar) setTimeout(() => location.reload(), 600);
    } catch (e) { decir(`${o.etiqueta || id}: la consola no logra hablar con su servidor local; vuelve a abrirla con /consola`, "error", "Detalle técnico: " + e.message); }
    finally { if (o.boton) o.boton.removeAttribute("aria-busy"); refrescar(); }
  }

  // ------------------------------------------------------------ MANDOS
  const col = el("div", { className: "osm-col" });
  vMandos.append(col);
  const pInd = el("div", { className: "osm-vitals", id: "osm-ind" }, el("p", { className: "osm-vacio", textContent: "Cargando…" }));
  const pEstado = el("div", { className: "osm-panel", id: "osm-estado" }, el("p", { className: "osm-k", textContent: "Estado" }));
  const filas = {};
  for (const [k, t] of [["os", "Korteza"], ["tablero", "Tablero del día"], ["consola", "Datos de la consola"], ["servidor", "Servidor"]]) {
    filas[k] = el("span", { className: "val", textContent: "…" });
    pEstado.append(el("div", { className: "osm-fila" }, el("span", { className: "et", textContent: t }), filas[k]));
  }
  const segEx = el("div", { className: "seg", role: "group", ariaLabel: "Nivel de exigencia" });
  const tonoEx = el("p", { className: "osm-nota" });
  const pEx = el("div", { className: "osm-panel", id: "osm-exig" }, el("p", { className: "osm-k", textContent: "Exigencia" }), segEx, tonoEx,
    el("p", { className: "osm-nota", textContent: "Gradúa todo el sistema: cuánto insiste, cuántos días tolera un compromiso sin cruzar y cuántos vencidos lista. Aplica en la próxima sesión de Claude." }));
  const pAcc = el("div", { className: "osm-acc", id: "osm-acc" });
  col.append(el("div", {}, el("p", { className: "osm-k", textContent: "Hoy" }), pInd), el("div", { className: "osm-dos" }, pEstado, pEx),
    el("div", { className: "osm-panel", id: "osm-acc-panel" }, el("p", { className: "osm-k", textContent: "Acciones" }), pAcc));

  const fmt = (iso) => { if (!iso) return null; const d = new Date(iso); return { t: d.toLocaleString("es-CO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), hoy: d.toDateString() === new Date().toDateString() }; };
  let est = null, inds = [];

  function pintar() {
    if (!est) return;
    const act = est.os.activo;
    const os = $("#osm-os"); os.replaceChildren(el("span", { className: "luz " + (act ? "on" : "off") }), act ? "Korteza activo" : "Korteza en pausa");
    // En la cabecera el estado va dentro del propio botón (punto verde = activo, ámbar = en pausa): sin rótulo aparte.
    const ob = $("#osm-os-b"); ob.replaceChildren(el("span", { className: "luz " + (act ? "on" : "off"), ariaHidden: "true" }), act ? "Pausar" : "Activar");
    ob.setAttribute("aria-label", act ? "Korteza está activo. Pausar Korteza" : "Korteza está en pausa. Activar Korteza");
    ob.title = act ? "Korteza activo en todas las sesiones" : "Korteza en pausa";
    filas.os.textContent = act ? "activo" : "en pausa"; filas.os.className = "val " + (act ? "osm-ok" : "osm-aviso");
    for (const [k, iso, falta] of [["tablero", est.tablero.md, "no existe"], ["consola", est.consola, "sin construir"]]) {
      const f = fmt(iso); filas[k].textContent = f ? f.t + (f.hoy ? "" : " · no es de hoy") : falta;
      filas[k].className = "val " + (!f ? "osm-error" : f.hoy ? "" : "osm-aviso");
    }
    filas.servidor.textContent = "en línea · v" + est.version; filas.servidor.className = "val osm-ok";

    if (!segEx.children.length) for (const n of est.exigencia.niveles) {
      const b = el("button", { type: "button", textContent: n.etiqueta }); b.dataset.nivel = n.clave;
      b.addEventListener("click", () => correr("exigencia", { etiqueta: `Exigencia ${n.etiqueta}`, cuerpo: { nivel: n.clave } }));
      segEx.append(b);
    }
    for (const b of segEx.children) b.setAttribute("aria-pressed", b.dataset.nivel === est.exigencia.nivel);
    tonoEx.textContent = (est.exigencia.aviso ? `⚠ ${est.exigencia.aviso}. ` : "") + (est.exigencia.tono || "");

    const valorDe = (id) => (inds.find((i) => i.id === id) || {}).valor;
    const cumple = (c) => c && valorDe(c.indicador) === c.valor;
    // «Reconstruir la consola» vive solo en Ajustes › Mantenimiento (Salud enlaza ahí): aquí no se repite.
    const propias = [
      { id: "abrir", etiqueta: "Tablero del día", ayuda: "abre la vista del día", cuerpo: { destino: "tablero" } },
      { id: "abrir", etiqueta: "Bitácora de hoy", ayuda: "abre la nota de hoy", cuerpo: { destino: "bitacora-hoy" } },
      { id: "abrir", etiqueta: "Carpeta de estado", ayuda: "abre la carpeta de tu estado en el explorador", cuerpo: { destino: "estado" } },
    ];
    const delUsuario = est.acciones.filter((a) => (!a.mostrar_si || cumple(a.mostrar_si)) && !cumple(a.ocultar_si));
    // Brief, barrido y sueño corren como trabajo de fondo con candado (uno a la vez, CO-104): el botón queda
    // deshabilitado mientras corren (lo maneja salud.js por data-trabajo) y un segundo clic no lanza otro.
    const COMO_TRABAJO = { brief: "brief-consola", barrido: "barrido-ahora", sueno: "sueno-lanzar" };
    pAcc.replaceChildren(...propias.concat(delUsuario).map((a) => {
      // La fila entera es el botón; a la derecha dice qué hace al pulsarla (Abrir o Ejecutar).
      const verbo = a.id === "abrir" ? "Abrir" : "Ejecutar";
      const b = el("button", { type: "button", className: "osm-b" }, el("span", { className: "osm-b-t" }, el("b", { textContent: a.etiqueta }), el("span", { textContent: a.ayuda || "" })),
        el("span", { className: "osm-b-v", textContent: verbo, ariaHidden: "true" }));
      b.setAttribute("aria-label", `${verbo}: ${a.etiqueta}${a.ayuda ? ", " + a.ayuda : ""}`);
      const idReal = COMO_TRABAJO[a.id] || a.id;
      if (COMO_TRABAJO[a.id]) b.dataset.trabajo = a.id;
      b.addEventListener("click", async () => {
        if (b.disabled) return;
        await correr(idReal, { etiqueta: a.etiqueta, confirmar: a.confirmar || null, cuerpo: a.cuerpo, boton: b, recargar: a.recargar });
        if (b.dataset.trabajo && window.KZ && window.KZ.vigilarTrabajos) window.KZ.vigilarTrabajos();
      });
      return b;
    }));
    if (window.KZ && window.KZ.aplicarCandado) window.KZ.aplicarCandado();
  }

  function pintarInd() {
    if (!inds.length) {
      const como = el("details", { className: "kz-como" }, el("summary", { textContent: "Cómo se configuran" }),
        el("p", { textContent: "Se declaran en el archivo config.json de Korteza, en la sección servidor → indicadores: cada uno con su etiqueta y el comando que da su valor." }));
      pInd.replaceChildren(el("p", { className: "osm-vacio", textContent: "Todavía no tienes indicadores: cifras tuyas que se leen al abrir la consola, como los PR que esperan revisión." }), como);
      return;
    }
    pInd.replaceChildren(...inds.map((i) => {
      const d = el("div", { className: "vital" }, el("div", { className: "k", textContent: i.etiqueta }), el("div", { className: "v", textContent: i.valor }), el("div", { className: "note", textContent: i.detalle || "" }));
      d.dataset.tono = i.tono || "neutro"; return d;
    }));
  }

  async function refrescar() {
    try {
      const leer = (u) => fetch(u).then((r) => { if (!r.ok) { const x = new Error("HTTP " + r.status + " en " + u); x.status = r.status; throw x; } return r.json(); });
      const [e, i] = await Promise.all([leer("/api/estado"), leer("/api/indicadores")]);
      inds = Array.isArray(i) ? i : []; est = e; window.__osRec = e.recursos || null; pintarInd(); pintar(); pintarRam();
    } catch (x) {
      if (x && x.status) {
        filas.servidor.textContent = "con error"; filas.servidor.className = "val osm-error";
        decir("el servidor local tuvo un error al leer el estado; vuelve a intentar en un momento", "error", "Detalle técnico: " + x.message);
      } else {
        filas.servidor.textContent = "sin respuesta"; filas.servidor.className = "val osm-error";
        decir("la consola no logra hablar con su servidor local; vuelve a abrirla con /consola en Claude Code", "error", "Detalle técnico: GET /api/estado sin respuesta (" + (x && x.message) + "). Comprobación por terminal: node os-servidor.js --salud");
      }
    }
  }
  $("#osm-os-b").addEventListener("click", () => {
    if (!est) return; const act = est.os.activo;
    correr("os-flag", { etiqueta: act ? "Pausar Korteza" : "Activar Korteza", cuerpo: { activo: !act },
      confirmar: act ? "Se pausa en TODAS las sesiones: deja de leer el estado y de recordarte riesgos y compromisos al abrir." : null });
  });

  // ==================================================================== CONFIG (propuesta A, 25/11/2026)
  // Tres pestañas reales, una sección a la vez: Agentes · Skills · Bases de datos. Cada una es lista + ficha plana;
  // en una columna (≤900 px) se ve la lista o la ficha, con «volver». Enlace directo: #config&skills/<slug>,
  // #config&bd/<id>, #config&agentes/<nombre> (la consola separa el hash por «&» y solo mira la vista).
  const SVG = {
    lupa: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    atras: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="m15 18-6-6 6-6"/></svg>',
    info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
    alerta: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="M12 3 2 21h20L12 3z"/><path d="M12 10v4M12 17h.01"/></svg>',
    aviso: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="M12 3 2 21h20L12 3z"/><path d="M12 10v4M12 17h.01"/></svg>',
    candado: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    lapiz: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    memoria: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
    ojo: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    engranaje: '<svg class="osm-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  };
  const svg = (k) => { const s = el("span", { className: "osm-ico-c" }); s.innerHTML = SVG[k]; return s.firstChild; };
  // La pestaña de la consola: icono SVG en vez del emoji (AP-18)
  { const b = tabs.querySelector('button[data-view="config"]'); if (b) { b.textContent = "Config"; b.prepend(svg("engranaje")); b.setAttribute("aria-label", "Configuración"); } }

  // ---- piezas comunes
  const hora = () => new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const enColumna = () => matchMedia("(max-width:900px)").matches;
  const sinMovimiento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Pie de guardado único (CO-045): [Quitar] … [estado] [Descartar] [Guardar]. Guardar arranca deshabilitado.
  function pieGuardar(quitar, o) {
    o = o || {};
    const est = el("span", { className: "est", role: "status" }); est.setAttribute("aria-live", "polite");
    const g = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--primary g", textContent: "Guardar", disabled: true });
    // «Descartar» pierde cambios sin guardar: botón de peligro, y confirma si hay cambios (mismo verbo en el diálogo).
    // «Cancelar» (ficha nueva) cierra el formulario: secundario, y también confirma si ya se escribió algo.
    const d = el("button", { type: "button", className: "kz-btn kz-btn--s d " + (o.cancelar ? "kz-btn--secondary" : "kz-btn--danger"), textContent: o.cancelar ? "Cancelar" : "Descartar", disabled: !o.cancelar });
    const q = quitar ? el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--danger q", textContent: quitar }) : null;
    const caja = el("div", { className: "osm-pg" }, ...[q, est, d, g].filter(Boolean));
    return { caja, est, g, d, q,
      sucio() { est.textContent = "● Sin guardar"; est.className = "est sucio"; g.disabled = false; d.disabled = false; caja.classList.add("sucio"); },
      limpio(t) { est.textContent = t ? `${t} a las ${hora()}` : "Sin cambios"; est.className = t ? "est ok" : "est"; g.disabled = true; d.disabled = !o.cancelar; caja.classList.remove("sucio"); },
      error(t) { est.textContent = t; est.className = "est err"; },
      ocupado(t) { est.textContent = t; est.className = "est"; g.disabled = true; } };
  }
  const buscador = (ph, alCambiar) => {
    const i = el("input", { type: "search", placeholder: ph, ariaLabel: ph, autocomplete: "off" });
    i.addEventListener("input", () => alCambiar(i.value.trim().toLowerCase()));
    return el("label", { className: "osm-search" }, svg("lupa"), i);
  };
  const esqueleto = (n) => Array.from({ length: n || 4 }, () => { const d = el("div", { className: "osm-esq" }); d.setAttribute("aria-hidden", "true"); return d; });
  const conEsqueleto = (caja, n) => { caja.setAttribute("aria-busy", "true"); caja.replaceChildren(...esqueleto(n), el("span", { className: "osm-saltar", role: "status", textContent: "Cargando…" })); };
  // Error en lenguaje claro; el mensaje técnico va plegado
  // Un solo modelo de error en toda la consola (lo usan también Salud, Telegram, Uso y Aprendizaje por KZ.errorCarga):
  // qué no se pudo leer, qué hacer, «Reintentar» y el código técnico plegado en «Detalle técnico».
  const errorCarga = (caja, que, e, reintentar, titulo) => {
    caja.removeAttribute("aria-busy");
    const msg = String(e && e.message || e || "");
    const red = /fetch|network|Failed|abort/i.test(msg) && !/respuesta \d|HTTP \d/.test(msg);
    caja.replaceChildren(el("div", { className: "osm-err-caja", role: "alert" }, svg("alerta"), el("div", {},
      el("b", { textContent: titulo || `No pude leer ${que}.` }),
      el("span", { textContent: red ? "La consola no logra hablar con su servidor local. Vuelve a abrirla con /consola en Claude Code y reintenta." : "El servidor local respondió con un error. Vuelve a intentar; si sigue, el detalle técnico ayuda a revisarlo." }),
      reintentar ? el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Reintentar", onclick: reintentar }) : "",
      el("details", {}, el("summary", { textContent: "Detalle técnico" }), el("code", { textContent: msg || "sin detalle" })))));
  };
  window.KZ.errorCarga = errorCarga;
  // Mensaje humano para una respuesta HTTP sin cuerpo legible; el código queda para el detalle técnico.
  const mensajeHttp = (status) => status === 403 ? "el servidor se reinició: recarga la página (Ctrl+R)"
    : status === 404 ? "esa función no está en este servidor: vuelve a abrir la consola con /consola"
      : status >= 500 ? "el servidor local tuvo un error; vuelve a intentar en un momento"
        : "el servidor local no respondió como se esperaba; vuelve a intentar";
  window.KZ.mensajeHttp = mensajeHttp;
  // Un fallo de red o un código HTTP no se le muestran al usuario tal cual: se dice qué pasó y qué hacer.
  // Como errorCarga: sin respuesta (red) es «no logra hablar con su servidor»; con un código HTTP, el servidor respondió
  // con un error y se dice cuál en palabras (mensajeHttp).
  const humano = (e) => {
    const m = String(e && e.message || e || ""), cod = m.match(/^(?:HTTP|respuesta) (\d{3})/i);
    if (cod) return mensajeHttp(+cod[1]);
    return /Failed to fetch|NetworkError|Load failed/i.test(m) ? "la consola no logra hablar con su servidor local; vuelve a abrirla con /consola" : m;
  };
  window.KZ.humano = humano;
  // El componente de vacío de toda la consola: título, una línea y, si hay, su acción. Lo usan también Uso, Timesheet
  // y Terminal por KZ.vacio (una sola forma de decir «aquí todavía no hay nada»).
  const vacio = (titulo, texto, ...acciones) => el("div", { className: "osm-vacio-caja" }, el("b", { textContent: titulo }), el("span", { textContent: texto }), ...acciones.filter(Boolean));
  window.KZ = window.KZ || {}; window.KZ.vacio = vacio;
  const fila = (o) => {   // fila de lista: { titulo, sub, extra, actual, alClic, antes }
    const b = el("button", { type: "button", className: "osm-row" }, o.antes || "",
      el("span", { className: "osm-row-c" }, el("span", { className: "osm-row-t", textContent: o.titulo }), o.sub ? el("span", { className: "osm-row-s", textContent: o.sub }) : "", o.debajo || ""),
      o.extra || "");
    b.setAttribute("aria-current", String(!!o.actual));
    if (o.title) b.title = o.title;
    b.addEventListener("click", o.alClic);
    return el("li", {}, b);
  };
  const grupoLista = (id, titulo, filas, extra) => { const h = el("p", { className: "osm-grp", id }, titulo, extra || ""); const u = el("ul", { className: "osm-ul" }, ...filas); u.setAttribute("aria-labelledby", id); return [h, u]; };
  const gh = (t) => el("p", { className: "osm-gh", textContent: t });
  const notaI = (...hijos) => el("p", { className: "osm-nota-i" }, svg("info"), el("span", {}, ...hijos));

  // ---- página: título, pestañas y paneles
  const cfg = el("div", { className: "osm-col osm-cfg" });
  const TABS = [["agentes", "Kores"], ["skills", "Skills"], ["bd", "Bases de datos"], ["marcas", "Marcas"], ["terminal", "Terminal"]];
  const tabBar = el("div", { className: "osm-tabs", role: "tablist", ariaLabel: "Secciones de configuración" });
  const paneles = {}, cuentas = {}, splits = {};
  for (const [id, t] of TABS) {
    cuentas[id] = el("span", { className: "n" });
    const b = el("button", { type: "button", role: "tab", id: "osm-tab-" + id }, t, cuentas[id]);
    b.dataset.tab = id; b.setAttribute("aria-controls", "osm-tp-" + id); b.setAttribute("aria-selected", "false"); b.tabIndex = -1;
    tabBar.append(b);
    paneles[id] = el("section", { className: "osm-tp", id: "osm-tp-" + id, role: "tabpanel", hidden: true });
    paneles[id].setAttribute("aria-labelledby", b.id);
  }
  cfg.append(el("h2", { className: "osm-cfg-h", textContent: "Configuración" }),
    el("p", { className: "osm-lede", textContent: "Ajusta tus Kores, lo que generan tus skills, qué puede hacer Claude en cada base de datos, tus marcas y cómo se ve tu terminal." }),
    tabBar, ...TABS.map(([id]) => paneles[id]));
  vConfig.append(cfg);
  // Alto visible de Config: tope de la ficha fija en escritorio
  try { new ResizeObserver(() => cfg.style.setProperty("--cfg-h", Math.max(320, cfg.clientHeight - 16) + "px")).observe(cfg); } catch (_) { /* sin ResizeObserver: 80vh */ }
  const split = (id, lista, det) => { splits[id] = el("div", { className: "osm-split" }, lista, det); return splits[id]; };

  // Recordar la pestaña y la ficha abiertas (preferencia de este navegador; si falla, no pasa nada)
  const ULT = "os-config-ult";
  const ult = (() => { try { return JSON.parse(localStorage.getItem(ULT) || "{}") || {}; } catch (_) { return {}; } })();
  const recordar = (k, v) => { ult[k] = v; try { localStorage.setItem(ULT, JSON.stringify(ult)); } catch (_) { /* sin almacenamiento */ } };
  // Enlace directo: lo que va después de #config&
  const leerEnlace = () => { const m = location.hash.match(/^#config&([^&]+)/); if (!m) return null; const [tab, ...r] = decodeURIComponent(m[1]).split("/"); return { tab, id: r.join("/") || null }; };
  const escribirEnlace = (tab, id) => { if (!vConfig.classList.contains("active")) return; try { history.replaceState(null, "", "#config&" + tab + (id ? "/" + encodeURIComponent(id) : "")); } catch (_) { /* nada */ } };
  let tabActual = null;
  function irTab(id, foco) {
    if (!paneles[id]) id = "agentes";
    tabActual = id;
    tabBar.querySelectorAll("[role=tab]").forEach((b) => { const s = b.dataset.tab === id; b.setAttribute("aria-selected", String(s)); b.tabIndex = s ? 0 : -1; if (s && foco) b.focus(); });
    for (const [k] of TABS) paneles[k].hidden = k !== id;
    recordar("tab", id);
    const sel = id === "agentes" ? ag.actual && ag.actual.nombre : id === "skills" ? sk.actual : id === "bd" ? bd.actual : null;
    escribirEnlace(id === "agentes" ? "agentes" : id, sel || null);
    cfg.scrollTop = 0;
    cargarTab(id);
  }
  tabBar.addEventListener("click", (ev) => { const b = ev.target.closest("[role=tab]"); if (b) irTab(b.dataset.tab); });
  tabBar.addEventListener("keydown", (ev) => {   // flechas, Inicio y Fin (patrón de pestañas de ARIA)
    const l = [...tabBar.querySelectorAll("[role=tab]")], i = l.findIndex((b) => b.dataset.tab === tabActual);
    const j = ev.key === "ArrowRight" ? (i + 1) % l.length : ev.key === "ArrowLeft" ? (i - 1 + l.length) % l.length : ev.key === "Home" ? 0 : ev.key === "End" ? l.length - 1 : -1;
    if (j < 0) return; ev.preventDefault(); irTab(l[j].dataset.tab, true);
  });
  // Al abrir una ficha: aparición suave; en una columna se muestra la ficha (sin la lista) y el foco va a su título.
  function mostrarFicha(tab, det, restaurando) {
    det.classList.remove("entra"); void det.offsetWidth; det.classList.add("entra");
    if (enColumna()) { if (!restaurando) { splits[tab].classList.add("ver-det"); cfg.scrollTop = 0; } }
    else det.scrollTop = 0;   // escritorio: la ficha es fija junto a la lista; la página no se mueve
    const h = det.querySelector(".osm-ficha-h"); if (h && !restaurando) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }
  const volver = (tab, texto, elegido) => {
    const b = el("button", { type: "button", className: "osm-lnk osm-back" }, svg("atras"), texto);
    b.addEventListener("click", () => { splits[tab].classList.remove("ver-det"); cfg.scrollTop = 0; const x = elegido(); if (x) { x.scrollIntoView({ block: "center" }); x.focus({ preventScroll: true }); } });
    return b;
  };
  const saltar = (det) => el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary osm-saltar", textContent: "Saltar a la ficha", onclick: () => { const h = det.querySelector(".osm-ficha-h") || det; h.tabIndex = -1; h.focus(); } });

  // ==================================================================== CONFIG · agentes
  // Lista por familia (filas con mascota y estado real) y ficha plana (objetivo, meta, límites, equipo, actividad,
  // memoria). La mascota sale de identidad-agente.js (la comparten consola, oficina, landing y video).
  // Las descripciones de los agentes del plugin todavía nombran el producto por su nombre interno: en pantalla va la marca.
  const marcaVisible = (lista) => (lista || []).forEach((a) => { for (const k of Object.keys(a)) if (typeof a[k] === "string") a[k] = a[k].replace(/\b(del|el|al) Personal OS\b/g, (m, p) => (p === "el" ? "" : "de ") + "Korteza").replace(/Personal OS/g, "Korteza").replace(/^ /, ""); });
  const AG_GRUPOS = { mios: "Tuyo", propios: "De Korteza", terceros: "De terceros", integrados: "Integrado de Claude Code" };
  const AG_HERR = { lectura: "Leer archivos", edicion: "Editar archivos", terminal: "Terminal", web: "Web" };
  const AG_MODELOS = { inherit: "El de la sesión", sonnet: "Sonnet", opus: "Opus", haiku: "Haiku", fable: "Fable" };
  const IA = window.IdentidadAgente;
  const PALETA = IA.PALETA, familiaDe = IA.familiaDe, FAMILIAS = IA.FAMILIAS;
  const COLOR_ES = { red: "rojo", blue: "azul", green: "verde", yellow: "amarillo", purple: "violeta", orange: "naranja", pink: "rosa", cyan: "turquesa" };
  const ACC_ES = { gafas: "Gafas", lupa: "Lupa", pluma: "Pluma", casco: "Casco", boina: "Boina", auriculares: "Auriculares", escudo: "Escudo", portapapeles: "Portapapeles", corbatin: "Corbatín", brujula: "Brújula" };
  const RIESGO = { escribe: new Set(["Write", "Edit", "NotebookEdit", "MultiEdit"]), ejecuta: new Set(["Bash", "PowerShell"]) };
  // Qué es cada familia, en palabras de quien lee (los nombres técnicos confunden: «GSD», «integrados»)
  const FAMILIA_NOTA = { gsd: "Los del flujo de planeación por fases (GSD) que tienes instalado.", integrados: "Vienen con Claude Code: no tienen archivo y no se editan." };

  document.head.append(el("style", { textContent: `
.osm-m{display:inline-block;position:relative;flex:none;line-height:0}
.osm-m svg{width:100%;height:100%;overflow:visible}
.osm-m .cu{transform-box:fill-box;transform-origin:50% 100%;animation:osm-resp 4.2s ease-in-out infinite}
.osm-m .oj{transform-box:fill-box;transform-origin:50% 50%;animation:osm-parp 6.5s infinite}
.osm-m.trabajando .cu{animation:osm-bote .7s ease-in-out infinite}
.osm-m.trabajando .oj{animation:osm-mira 1.4s ease-in-out infinite}
.osm-m .chispa{opacity:0}.osm-m.trabajando .chispa{animation:osm-chis 1.2s ease-in-out infinite}
.osm-m .ok{opacity:0;transition:opacity .4s}.osm-m.listo .ok{opacity:1}
.osm-m .punto{position:absolute;right:-1px;bottom:-1px;width:28%;height:28%;max-width:12px;max-height:12px;border-radius:50%;border:2px solid var(--kz-c-bg);background:var(--kz-c-text-2)}
.osm-m.trabajando .punto{background:var(--kz-c-accent);box-shadow:0 0 8px var(--kz-c-accent)}.osm-m.listo .punto{background:var(--kz-c-success-text)}
@keyframes osm-resp{0%,100%{transform:scale(1,1)}50%{transform:scale(1.025,.975)}}
@keyframes osm-parp{0%,94%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes osm-bote{0%,100%{transform:translateY(0) scale(1,1)}40%{transform:translateY(-5%) scale(.98,1.03)}}
@keyframes osm-mira{0%,100%{transform:translateX(0)}30%{transform:translateX(-6%)}70%{transform:translateX(6%)}}
@keyframes osm-chis{0%{opacity:0;transform:translateY(0) scale(.6)}50%{opacity:1}100%{opacity:0;transform:translateY(-10px) scale(1)}}
@media (prefers-reduced-motion:reduce){.osm-m *{animation:none!important}}
` }));
  function mascota(a, tam, estado) {
    const r = IA.svg(a), h = r.semilla;
    const caja = el("span", { className: "osm-m " + (estado || "reposo") });
    caja.style.width = caja.style.height = tam + "px";
    caja.innerHTML = r.svg + '<span class="punto"></span>';
    caja.querySelectorAll(".oj,.cu").forEach((g) => { g.style.animationDelay = `-${(h % 4000) / 1000}s`; });   // cada una a su ritmo
    caja.dataset.agente = a.nombre || "";
    caja.setAttribute("aria-hidden", "true");
    return caja;
  }
  const hace = (iso) => {
    if (!iso) return "sin uso";
    const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
    if (s < 60) return "hace segundos"; if (s < 3600) return `hace ${Math.round(s / 60)} min`;
    if (s < 86400) return `hace ${Math.round(s / 3600)} h`; return `hace ${Math.round(s / 86400)} d`;
  };
  const actDe = (n) => (ag.datos && ag.datos.actividad && ag.datos.actividad.porTipo[n]) || null;
  const estadoDe = (n) => { const t = actDe(n); if (!t) return { clase: "reposo", texto: "sin uso en 30 días" };
    if (t.corriendo) return { clase: "trabajando", texto: `trabajando · ${hace(t.desde).replace("hace ", "")}` };
    if (t.ultima && Date.now() - Date.parse(t.ultima) < 10 * 60000) return { clase: "listo", texto: `terminó ${hace(t.ultima)}` };
    return { clase: "reposo", texto: hace(t.ultima) }; };
  function aplicarEstados() {
    document.querySelectorAll("#view-config .osm-m[data-agente]").forEach((m) => {
      const e = estadoDe(m.dataset.agente);
      m.classList.remove("reposo", "trabajando", "listo"); m.classList.add(e.clase); m.title = `${m.dataset.agente}: ${e.texto}`;
    });
    document.querySelectorAll("#view-config [data-estado-de]").forEach((s) => { const e = estadoDe(s.dataset.estadoDe); s.textContent = e.texto; s.classList.toggle("vivo", e.clase === "trabajando"); });
  }

  const ag = { datos: null, actual: null, sucio: false, filtro: "" };
  const agLista = el("div", {});
  const agDet = el("div", { className: "osm-det" });
  // Mientras la lista carga no hay con qué validar el nombre del agente nuevo: el botón espera.
  const bNuevo = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Cargando…", disabled: true });
  const bNuevoListo = () => { bNuevo.disabled = false; bNuevo.textContent = "+ Nuevo Kore"; };
  // En pantalla, el nombre legible; el identificador del archivo queda como dato tenue.
  const MAYUS = { jira: "Jira", outlook: "Outlook", teams: "Teams", claude: "Claude", code: "Code", pr: "PR", bd: "BD", ui: "UI", ux: "UX", sql: "SQL" };
  const tituloAg = (a) => (window.IdentidadAgente && window.IdentidadAgente.titulo) ? window.IdentidadAgente.titulo(a) : a.oficio || String(a.nombre || "").split(/[-_\s]+/).filter(Boolean)
    .map((p, i) => MAYUS[p.toLowerCase()] || (i ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())).join(" ");
  const vacioDet = () => agDet.replaceChildren(vacio("Elige un Kore", "Verás su oficio, su objetivo, sus límites y su memoria. Los tuyos se editan aquí; los demás tienen candado. Para crear uno, usa «+ Nuevo Kore»."));
  vacioDet();
  paneles.agentes.append(
    el("div", { className: "osm-tp-h" }, el("p", { textContent: "Cada Kore tiene su ficha, su mascota con el estado real y su memoria. Claude Code toma los cambios en segundos." }), bNuevo),
    split("agentes", el("div", { className: "osm-lista" }, saltar(agDet), buscador("Buscar Kore", (q) => { ag.filtro = q; if (ag.datos) agPintar(); }), agLista), agDet));
  conEsqueleto(agLista, 4);

  async function agCargar(sel) {
    if (!ag.datos) conEsqueleto(agLista, 4);
    try { const r = await fetch("/api/config/agentes"); if (!r.ok) throw new Error("respuesta " + r.status); ag.datos = await r.json(); marcaVisible(ag.datos.agentes); }
    catch (e) {
      // Un solo mensaje: la caja de error. Sin «Cargando…» en el botón ni la ficha vacía al lado.
      errorCarga(agLista, "los Kores", e, () => agCargar(sel));
      bNuevo.hidden = true; agDet.hidden = true; return;
    }
    agLista.removeAttribute("aria-busy"); bNuevo.hidden = false; agDet.hidden = false; bNuevoListo();
    cuentas.agentes.textContent = ag.datos.agentes.length;
    agPintar();
    const quiere = sel || (!ag.restaurado && ag.pedido) || (!ag.restaurado && ult.ag);
    const desdeEnlace = !sel && !ag.restaurado && !!ag.pedido;
    ag.restaurado = true;
    if (quiere === "nuevo" && !sel) { agForm(null); return; }
    const a = quiere && ag.datos.agentes.find((x) => x.nombre === quiere);
    if (a) agVer(a, true, !sel && !desdeEnlace);
    else if (!sel && !ag.actual && !enColumna()) {
      // En dos columnas la ficha no queda vacía: se abre el primer agente de la lista (el tuyo, si hay).
      const n = (agLista.querySelector(".osm-row[data-agente]") || {}).dataset, p = n && ag.datos.agentes.find((x) => x.nombre === n.agente);
      if (p) agVer(p, true, true);
    }
  }
  function agPintar() {
    const orden = (a, b) => { const ea = actDe(a.nombre) || {}, eb = actDe(b.nombre) || {};
      return (eb.corriendo ? 1 : 0) - (ea.corriendo ? 1 : 0) || String(eb.ultima || "").localeCompare(String(ea.ultima || "")) || a.nombre.localeCompare(b.nombre); };
    const q = ag.filtro || "";
    const pasa = (a) => !q || (a.nombre + " " + (a.oficio || "") + " " + (a.descripcion || "")).toLowerCase().includes(q);
    const hijos = []; let hay = 0;
    for (const g of Object.keys(FAMILIAS)) {
      const l = ag.datos.agentes.filter((a) => familiaDe(a) === g && pasa(a)).sort(orden);
      if (!l.length && (g !== "mios" || q)) continue;
      hay += l.length;
      const tieneActual = ag.actual && l.some((a) => a.nombre === ag.actual.nombre);
      const sec = el("details", { className: "osm-g", open: q || tieneActual ? true : l.length <= 5 });
      const sum = el("summary", { className: "osm-grp" }, FAMILIAS[g].titulo, el("span", { className: "osm-grp-n", textContent: String(l.length) }));
      if (g !== "mios") sum.append(svg("candado"));
      sec.append(sum);
      if (FAMILIA_NOTA[g]) sec.append(el("p", { className: "osm-grp-nota", textContent: FAMILIA_NOTA[g] }));
      if (!l.length) sec.append(el("p", { className: "osm-grp-nota", textContent: "Todavía no has creado ninguno." }));
      sec.append(el("ul", { className: "osm-ul" }, ...l.map((a) => {
        const t = actDe(a.nombre);
        const est = el("span", {}); est.dataset.estadoDe = a.nombre;
        const li = fila({ antes: mascota(a, 34), titulo: tituloAg(a), sub: a.lema ? `«${a.lema}»` : a.que_hace || "",
          debajo: el("span", { className: "osm-row-d" }, est, t && t.usos7 ? `, ${t.usos7} esta semana` : ""),
          actual: ag.actual && ag.actual.nombre === a.nombre, title: a.nombre + (a.que_hace ? ": " + a.que_hace : ""), alClic: () => agVer(a) });
        li.firstChild.dataset.agente = a.nombre;
        return li;
      })));
      hijos.push(sec);
    }
    if (q) hijos.unshift(el("p", { className: "osm-cuenta", role: "status", textContent: hay ? `${hay} coinciden` : `Ningún Kore coincide con «${q}».` }));
    agLista.replaceChildren(...hijos);
    aplicarEstados();
  }
  const agPuede = async () => !ag.sucio || confirmar("Cambios sin guardar", "Tienes cambios sin guardar en este Kore. ¿Los descartas?", "Descartar cambios");

  async function agVer(a, forzar, restaurando) {
    if (!forzar && !(await agPuede())) return;
    ag.actual = a; ag.sucio = false; agPintar(); recordar("ag", a.nombre);
    if (tabActual === "agentes") escribirEnlace("agentes", a.nombre);
    const t = actDe(a.nombre);
    const pills = el("div", { className: "osm-pills" },
      el("span", { className: "osm-pill" }, a.candado ? svg("candado") : svg("lapiz"), a.candado ? AG_GRUPOS[a.grupo] : "Tuyo"),
      a.oficio ? el("span", { className: "osm-pill", textContent: a.oficio }) : null,
      el("span", { className: "osm-pill", textContent: "Modelo: " + (AG_MODELOS[a.modelo] || a.modelo) }),
      a.memoria ? el("span", { className: "osm-pill" }, svg("memoria"), "Con memoria") : null);
    const estado = el("span", { className: "osm-row-e" }); estado.dataset.estadoDe = a.nombre;
    const heroe = el("div", { className: "osm-heroe" }, mascota(a, 96),
      el("div", { className: "osm-min0" }, el("h3", { className: "osm-ficha-h", textContent: tituloAg(a) }), el("span", { className: "osm-slug", title: "Identificador del Kore", textContent: a.nombre }), a.lema ? el("p", { className: "osm-lema", textContent: `«${a.lema}»` }) : null, pills,
        el("p", { className: "osm-etq osm-mt2" }, estado)));
    const herr = a.herramientas || [];
    const equipo = el("div", { className: "osm-herr" }, ...(herr.length ? herr : ["todas (hereda las de la sesión)"]).map((h) => el("span", { className: "osm-pill mono" + (RIESGO.escribe.has(h) ? " w" : RIESGO.ejecuta.has(h) ? " x" : ""), textContent: h, title: RIESGO.escribe.has(h) ? "escribe archivos" : RIESGO.ejecuta.has(h) ? "ejecuta comandos" : "" })));
    const dato = (titulo, ...hijos) => [el("h4", { className: "osm-sub", textContent: titulo }), ...hijos];
    const cuando = (a.cuando || a.no_es) ? el("details", { className: "osm-mas" }, el("summary", { textContent: "Cuándo se usa" }),
      el("div", { className: "osm-mas-c" },
        a.cuando ? el("p", {}, el("b", { textContent: "Claude lo llama " }), paraLector(a.cuando).replace(/^./, (x) => x.toLowerCase())) : "",
        a.no_es ? el("p", {}, el("b", { textContent: "No es para… " }), a.no_es.replace(/^No es para\s*/i, "")) : "")) : "";
    const act = [
      el("div", { className: "osm-num" }, el("div", {}, String(t ? t.usos7 : 0), el("small", { textContent: "esta semana" })), el("div", {}, String(t ? t.usos30 : 0), el("small", { textContent: "en 30 días" })), el("div", {}, t ? hace(t.ultima) : "—", el("small", { textContent: "última vez" }))),
      t && t.ejecuciones.length ? el("table", { className: "osm-tabla" }, ...t.ejecuciones.map((x) => el("tr", {},
        el("td", { textContent: new Date(x.inicio).toLocaleString("es-CO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) }),
        el("td", { textContent: x.duracion_s == null ? "sin cierre" : x.duracion_s < 60 ? `${x.duracion_s} s` : `${Math.round(x.duracion_s / 60)} min` }),
        el("td", { textContent: x.tarea || "tarea no registrada" }), el("td", { textContent: "sesión " + (x.sesion || "?") })))) : el("p", { className: "osm-vacio", textContent: "Sin ejecuciones registradas." })];
    const mem = el("div", {});
    const crudo = el("details", { className: "osm-mas osm-mt5" }, el("summary", { textContent: "Instrucciones completas" }), el("div", { className: "osm-ver osm-mt2", textContent: a.instrucciones || "" }));
    const pie = a.candado ? notaI(a.grupo === "propios" ? "Lo mantiene el plugin de Korteza: un cambio a mano se pierde en la próxima actualización."
      : a.grupo === "integrados" ? "Viene integrado en Claude Code: no tiene archivo y no se edita." : "Lo mantiene otra herramienta o lo instalaste aparte. No se edita desde aquí.")
      : el("div", { className: "osm-pg" }, el("span", { className: "est" }), el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Editar ficha", onclick: () => agForm(a) }));
    agDet.replaceChildren(volver("agentes", "Kores", () => agLista.querySelector('.osm-row[aria-current="true"]')), heroe,
      ...(a.objetivo ? dato("Objetivo", el("p", { className: "osm-p", textContent: a.objetivo })) : []),
      ...(a.meta ? dato("Meta de cierre", el("p", { className: "osm-p", textContent: a.meta })) : []),
      ...(a.limites && a.limites.length ? dato("Límites", el("ul", { className: "osm-lim" }, ...a.limites.map((l) => el("li", { textContent: l })))) : []),
      ...dato("Qué hace", el("p", { className: "osm-p", textContent: a.que_hace || a.descripcion || a.error || "—" }), cuando),
      ...dato("Equipo (herramientas)", equipo), ...dato("Actividad (de tus hooks, últimos 30 días)", ...act), mem, crudo, pie);
    aplicarEstados();
    if (a.memoria) agMemoria(a, mem);
    mostrarFicha("agentes", agDet, restaurando);
  }
  async function agMemoria(a, caja) {
    let m; try { m = await fetch(`/api/config/memoria?agente=${encodeURIComponent(a.nombre)}`).then((r) => r.json()); } catch (_) { return; }
    const lista = (g) => m.archivos.filter((f) => f.grupo === g).map((f) => fila({ titulo: f.titulo, sub: `${Math.max(1, Math.round(f.bytes / 1024))} KB · ${hace(f.modificado)}`, alClic: () => agArchivo(a, f) }));
    const con = lista("conocimiento"), exp = lista("experiencia");
    caja.replaceChildren(el("h4", { className: "osm-sub", textContent: `Memoria · índice ${m.lineas_indice}/200 líneas` }),
      el("div", { className: "osm-rej" },
        el("div", {}, el("p", { className: "osm-etq", textContent: "Conocimiento (lo escribes tú)" }), con.length ? el("ul", { className: "osm-ul osm-mem" }, ...con) : el("p", { className: "osm-vacio", textContent: "Sin conocimiento todavía." }),
          a.candado ? null : el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary osm-mt2", textContent: "+ Conocimiento", onclick: () => agConocimiento(a, null) })),
        el("div", {}, el("p", { className: "osm-etq", textContent: "Experiencia (la escribe el Kore)" }), exp.length ? el("ul", { className: "osm-ul osm-mem" }, ...exp) : el("p", { className: "osm-vacio", textContent: "Aún no ha guardado experiencia." }))),
      m.indice ? el("details", { className: "osm-mas osm-mt3" }, el("summary", { textContent: "MEMORY.md (lo que el Kore ve al arrancar)" }), el("div", { className: "osm-ver osm-mt2", textContent: m.indice })) : "");
  }
  async function agArchivo(a, f) {
    const r = await fetch(`/api/config/memoria?agente=${encodeURIComponent(a.nombre)}&ruta=${encodeURIComponent(f.ruta)}`).then((x) => x.json());
    const editable = f.grupo === "conocimiento" && !a.candado;
    agDet.replaceChildren(
      el("button", { type: "button", className: "osm-lnk osm-mb3", onclick: () => agVer(a, true) }, svg("atras"), "Volver a la ficha"),
      el("div", { className: "osm-det-h" }, el("h3", { className: "osm-ficha-h", textContent: f.titulo }), el("span", { className: "osm-slug", textContent: `${a.nombre} · ${f.ruta}` })),
      el("div", { className: "osm-ver osm-ver-alto", textContent: r.contenido || "" }),
      editable ? el("div", { className: "osm-pg" },
        el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--danger q", textContent: "Borrar", onclick: async () => {
          if (!(await confirmar(`Borrar «${f.titulo}»`, "Se mueve a la papelera de Korteza y sale del índice del Kore.", "Borrar"))) return;
          const x = await accion("agente-conocimiento-borrar", { agente: a.nombre, slug: f.ruta.split("/")[1].slice(0, -3) }); decir(x.mensaje, x.ok ? "ok" : "error"); if (x.ok) agVer(a, true);
        } }), el("span", { className: "est" }),
        el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--primary", textContent: "Editar", onclick: () => agConocimiento(a, { slug: f.ruta.split("/")[1].slice(0, -3), titulo: f.titulo, contenido: r.contenido }) })) : "");
  }
  const slugDe = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  const campo = (lab, ctl, ayuda) => { const ay = ayuda ? el("small", { id: ctl.id + "-ay", textContent: ayuda }) : null; if (ay) ctl.setAttribute("aria-describedby", ay.id);
    return el("div", { className: "osm-f" }, el("label", { htmlFor: ctl.id, textContent: lab }), ctl, ay); };
  function agConocimiento(a, c) {
    ag.sucio = false;
    const iT = el("input", { type: "text", id: "osm-c-t", value: c ? c.titulo : "", placeholder: "p. ej. Convenciones del repo de lista de espera" });
    const iS = el("input", { type: "text", id: "osm-c-s", value: c ? c.slug : "", spellcheck: false, placeholder: "se arma solo desde el título" });
    const iC = el("textarea", { id: "osm-c-c", value: c ? c.contenido.replace(/^#\s+.*\n+/, "") : "", placeholder: "Markdown: reglas, decisiones, ejemplos, enlaces a las guías…" });
    iC.style.minHeight = "300px";
    let slugTocado = !!c;
    iS.addEventListener("input", () => { slugTocado = true; });
    iT.addEventListener("input", () => { if (!slugTocado) iS.value = slugDe(iT.value); });
    const err = el("p", { className: "osm-err", hidden: true, role: "alert" });
    const P = pieGuardar(null, { cancelar: true });
    P.g.addEventListener("click", async () => {
      err.hidden = true; P.ocupado("Guardando…");
      const x = await accion("agente-conocimiento", { agente: a.nombre, slug: iS.value.trim(), titulo: iT.value, contenido: iC.value, original: c ? c.slug : null });
      if (!x.ok) { err.textContent = x.mensaje; err.hidden = false; P.sucio(); return; }
      ag.sucio = false; decir(x.mensaje, "ok"); agVer(a, true);
    });
    P.d.addEventListener("click", async () => { if (await agPuede()) { ag.sucio = false; agVer(a, true); } });
    const f = el("div", {}, el("div", { className: "osm-det-h" }, el("h3", { className: "osm-ficha-h", textContent: c ? "Editar conocimiento" : "Nuevo conocimiento" }), el("span", { className: "osm-slug", textContent: `para ${a.nombre}` })), err,
      campo("Título", iT), campo("Archivo", iS, "Queda en conocimiento/<archivo>.md y se agrega solo al índice MEMORY.md."),
      campo("Contenido", iC, "El Kore lo lee cuando aplica a la tarea. Mejor un tema por archivo, sin secretos ni datos de personas."), P.caja);
    f.addEventListener("input", () => { ag.sucio = true; P.sucio(); });
    agDet.replaceChildren(f); iT.focus();
  }
  function agForm(a) {
    const nuevo = !a; ag.actual = a || null; ag.sucio = false;
    const herr = new Set((a && a.herramientas) || []);
    const G = ag.datos.grupos_herramientas;
    const grupos = Object.keys(AG_HERR).filter((g) => (G[g] || []).every((t) => herr.has(t)));
    const enG = new Set(grupos.flatMap((g) => G[g]));
    const id = (s) => "osm-f-" + s;
    const txt = (k, v, ph) => el("input", { type: "text", id: id(k), value: v || "", autocomplete: "off", placeholder: ph || "" });
    const iN = txt("n", a && a.nombre, "p. ej. revisor-de-correos"); iN.spellcheck = false;
    const iOf = txt("of", a && a.oficio, "p. ej. Arquitecto frontend");
    const iLe = txt("le", a && a.lema, "su frase, p. ej. «Si no lo medí, no lo optimicé»");
    const iOb = el("textarea", { id: id("ob"), className: "corta", value: a ? a.objetivo : "", placeholder: "Para qué existe: el trabajo que hace." });
    const iMe = el("textarea", { id: id("me"), className: "corta", value: a ? a.meta : "", placeholder: "Cuándo da por terminado: «entrega X con Y verificado»." });
    const iLi = el("textarea", { id: id("li"), className: "corta", value: a ? (a.limites || []).join("\n") : "", placeholder: "Uno por línea: lo que nunca hace (p. ej. «no escribe en bases de datos»)." });
    const iD = el("textarea", { id: id("d"), className: "corta", value: a ? a.descripcion : "", placeholder: "Qué hace y cuándo debe llamarlo Claude." });
    const iO = txt("o", [...herr].filter((t) => !enG.has(t)).join(", "), "nombres exactos separados por coma, p. ej. mcp__servidor__herramienta"); iO.spellcheck = false;
    const iM = el("select", { id: id("m") }, ...Object.entries(AG_MODELOS).map(([v, t]) => el("option", { value: v, textContent: t, selected: (a ? a.modelo : "inherit") === v })));
    const iAc = el("select", { id: id("ac") }, el("option", { value: "", textContent: "Según el oficio (automático)" }), ...ag.datos.accesorios.map((x) => el("option", { value: x, textContent: ACC_ES[x] || x, selected: a && a.accesorio === x })));
    const iMem = el("input", { type: "checkbox", id: id("mem"), checked: !!(a && a.memoria) });
    const iI = el("textarea", { id: id("i"), value: a ? a.instrucciones : "", placeholder: "Eres… Tu trabajo es… Devuelve…" });
    const colorIni = (a && a.color) || "";
    const colores = el("div", { className: "osm-colores", role: "radiogroup", ariaLabel: "Color" },
      el("label", { title: "automático" }, el("input", { type: "radio", name: "osm-col", value: "", checked: !colorIni, ariaLabel: "automático" }), el("span", { className: "auto" })),
      ...ag.datos.colores.map((c) => el("label", { title: COLOR_ES[c] }, el("input", { type: "radio", name: "osm-col", value: c, checked: colorIni === c, ariaLabel: COLOR_ES[c] }), el("span", { style: `background:${PALETA[c]}` }))));
    const cas = el("div", { className: "osm-casillas", role: "group", ariaLabel: "Herramientas" },
      ...Object.entries(AG_HERR).map(([g, t]) => el("label", {}, el("input", { type: "checkbox", value: g, checked: grupos.includes(g) }), `${t} (${G[g].join(", ")})`)));
    const prev = el("div", { className: "osm-prev" });
    const pintarPrev = () => {
      const col = (colores.querySelector("input:checked") || {}).value || "";
      prev.replaceChildren(mascota({ nombre: iN.value || "nuevo", oficio: iOf.value, color: col, accesorio: iAc.value }, 84),
        el("div", {}, el("b", { className: "osm-mono", textContent: iN.value || "nuevo-kore" }), el("p", { className: "osm-lema", textContent: iLe.value ? `«${iLe.value}»` : "sin lema" }),
          el("small", { className: "osm-etq", textContent: "La forma y la cara salen del nombre; el accesorio, del oficio." })));
    };
    const err = el("p", { className: "osm-err", hidden: true, role: "alert" });
    const P = pieGuardar(nuevo ? null : "Borrar Kore", { cancelar: nuevo });
    P.limpio();
    const bG = P.g, bD = P.d, bB = P.q;
    const f = el("div", {},
      el("div", { className: "osm-det-h" }, el("h3", { className: "osm-ficha-h", textContent: nuevo ? "Nuevo Kore" : `Ficha de ${tituloAg(a)}` }), el("span", { className: "osm-slug", textContent: nuevo ? "Tuyo, sin guardar" : a.nombre })), err, prev,
      el("div", { className: "osm-rej" }, campo("Nombre", iN, "Minúsculas, números y guiones. Es como Claude lo invoca."), campo("Oficio", iOf, "La etiqueta bajo el nombre.")),
      campo("Lema", iLe, "Su personalidad en una línea."),
      el("div", { className: "osm-rej" }, el("div", { className: "osm-f" }, el("span", { className: "l", textContent: "Color (el oficial de Claude Code)" }), colores), campo("Accesorio", iAc)),
      campo("Objetivo", iOb), campo("Meta de cierre", iMe), campo("Límites", iLi),
      campo("Cuándo lo llama Claude", iD, "Claude lee esto para decidir si lo llama: di qué hace y en qué situaciones."),
      el("div", { className: "osm-f" }, el("span", { className: "l", textContent: "Herramientas" }), cas, el("small", { textContent: "Sin ninguna marcada ni escrita, el Kore hereda todas las de la sesión." })),
      el("div", { className: "osm-rej" }, campo("Otras herramientas", iO), campo("Modelo", iM)),
      el("div", { className: "osm-f" }, el("label", { className: "osm-chk" }, iMem, el("span", {}, "Memoria persistente", el("small", { textContent: "Conocimiento (lo escribes tú) y experiencia (la escribe el Kore), con la memoria nativa de Claude Code (memory: user)." })))),
      campo("Instrucciones", iI, "El prompt del Kore: quién es, qué hace, qué no hace y qué devuelve."),
      P.caja);
    agDet.replaceChildren(f); pintarPrev();
    f.addEventListener("input", () => { ag.sucio = true; P.sucio(); pintarPrev(); });
    f.addEventListener("change", () => { ag.sucio = true; P.sucio(); pintarPrev(); });
    bD.addEventListener("click", async () => { if (!(await agPuede())) return; ag.sucio = false; if (nuevo) { ag.actual = null; vacioDet(); agPintar(); } else agVer(a, true); });
    bG.addEventListener("click", async () => {
      err.hidden = true; bG.setAttribute("aria-busy", "true"); P.ocupado("Guardando…");
      const c = { nombre: iN.value.trim(), descripcion: iD.value, instrucciones: iI.value, modelo: iM.value, otras: iO.value,
        grupos: [...cas.querySelectorAll("input:checked")].map((x) => x.value), original: nuevo ? null : a.nombre,
        oficio: iOf.value, lema: iLe.value, objetivo: iOb.value, meta: iMe.value, limites: iLi.value,
        color: (colores.querySelector("input:checked") || {}).value || "", accesorio: iAc.value, memoria: iMem.checked };
      try {
        const r = await accion("agente-guardar", c);
        if (!r.ok) { err.textContent = r.mensaje; err.hidden = false; err.scrollIntoView({ block: "nearest" }); decir("Kore: " + r.mensaje, "error"); P.sucio(); return; }
        ag.sucio = false; decir(r.mensaje, "ok"); await agCargar(c.nombre);
      } catch (e) { err.textContent = humano(e); err.hidden = false; P.sucio(); }
      finally { bG.removeAttribute("aria-busy"); }
    });
    if (bB) bB.addEventListener("click", async () => {
      if (!(await confirmar(`Borrar «${a.nombre}»`, "Se mueve a la papelera de Korteza (no se pierde) y Claude Code deja de usarlo en unos segundos. Su memoria se conserva.", "Borrar Kore"))) return;
      const r = await accion("agente-borrar", { nombre: a.nombre }); decir(r.mensaje, r.ok ? "ok" : "error");
      if (r.ok) { ag.sucio = false; ag.actual = null; vacioDet(); await agCargar(); }
    });
    if (enColumna()) splits.agentes.classList.add("ver-det");
    iN.focus();
  }
  bNuevo.addEventListener("click", async () => { if (await agPuede()) { ag.actual = null; if (!ag.datos) await agCargar(); agPintar(); agForm(null); } });

  // ==================================================================== CONFIG · skills
  // Filas por uso (Diario, Requerimientos, Equipo, Sistema) con nombre humano y qué hace en una línea; el grupo, el
  // título y la línea los da el servidor (META_SKILL). La ficha trae los ajustes de la skill que los declare.
  const sk = { datos: null, actual: null, filtro: "" };
  const skLista = el("div", {});
  const skDet = el("div", { className: "osm-det osm-det-skills" });
  const skVacio = () => skDet.replaceChildren(vacio("Elige una skill", "Verás qué hace y cuándo se usa. Las que dicen cuántos entregables generan tienen ajustes que puedes prender o apagar.",
    el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Abrir los ajustes de Paso a producción", hidden: !(sk.datos && sk.datos.skills.some((x) => x.ajustes)), onclick: () => { const s = sk.datos && sk.datos.skills.find((x) => x.ajustes); if (s) skVer(s); } })));
  skVacio();
  paneles.skills.append(el("div", { className: "osm-tp-h" }, el("p", { textContent: "Qué hace cada skill y qué genera. Solo algunas tienen ajustes." })), split("skills", el("div", { className: "osm-lista" }, saltar(skDet), buscador("Buscar skill", (q) => { sk.filtro = q; if (sk.datos) skPintar(); }), skLista), skDet));
  conEsqueleto(skLista, 6);

  async function skCargar() {
    if (!sk.datos) conEsqueleto(skLista, 6);
    try { const r = await fetch("/api/config/skills"); if (!r.ok) throw new Error("respuesta " + r.status); sk.datos = await r.json(); }
    catch (e) { errorCarga(skLista, "las skills", e, skCargar); skDet.hidden = true; return; }
    skLista.removeAttribute("aria-busy"); skDet.hidden = false;
    cuentas.skills.textContent = sk.datos.skills.length;
    const atajo = skDet.querySelector(".osm-vacio-caja .kz-btn"); if (atajo) atajo.hidden = !sk.datos.skills.some((x) => x.ajustes);
    skPintar();
    if (!pp.datos && sk.datos.skills.some((s) => s.ajustes && s.ajustes.panel === "paso-produccion")) ppCargar().then(skPintar);
    if (!sk.restaurado) {
      sk.restaurado = true;
      const quiere = sk.pedido || ult.sk, s = quiere && sk.datos.skills.find((x) => x.nombre === quiere);
      if (s) skVer(s, !sk.pedido);
    }
  }
  const generados = () => { if (!pp.datos || !pp.datos.entregables) return null; const off = ppEfectivos(); return { on: pp.datos.entregables.length - off.size, total: pp.datos.entregables.length }; };
  function skPintar() {
    const todas = sk.datos.skills || [];
    if (!todas.length) { skLista.replaceChildren(el("p", { className: "osm-vacio", textContent: "No encontré skills de Korteza instaladas." })); return; }
    const q = sk.filtro || "";
    const l = q ? todas.filter((s) => [s.nombre, s.titulo, s.corto, s.que_hace, s.cuando].join(" ").toLowerCase().includes(q)) : todas;
    const hijos = [];
    if (q) hijos.push(el("p", { className: "osm-cuenta", role: "status", textContent: l.length ? `${l.length} de ${todas.length}` : `Ninguna skill coincide con «${q}».` }));
    const g = generados();
    for (const grupo of sk.datos.grupos || [...new Set(todas.map((s) => s.grupo))]) {
      const del = l.filter((s) => s.grupo === grupo); if (!del.length) continue;
      hijos.push(...grupoLista("osm-skg-" + slugDe(grupo), grupo, del.map((s) => {
        const tag = s.ajustes && s.ajustes.panel === "paso-produccion" && g && g.total ? el("span", { className: "osm-tag", textContent: `${g.on} de ${g.total} entregables` }) : "";
        const li = fila({ titulo: s.titulo || s.nombre, sub: s.corto || s.que_hace, extra: tag, actual: sk.actual === s.nombre, alClic: () => skVer(s) });
        li.firstChild.dataset.skill = s.nombre;
        return li;
      })));
    }
    skLista.replaceChildren(...hijos);
  }
  // «Úsala cuando digan "x", "y"… o se planee…» le habla a Claude; quien lee necesita «Se activa con …».
  const paraLector = (t) => {
    let x = String(t || "").replace(/^Úsal[ao]\s+(?:también\s+)?cuando\s+(?:el usuario\s+|te\s+)?(?:digan?|diga|pidan?|escriban?)\s*/i, "").replace(/^Úsal[ao]\s+/i, "").trim();
    const m = x.match(/^(.*["»”])\s*,?\s+o\s+(.+)$/s);
    if (m) {
      let cola = m[2].replace(/\.\s*$/, "").trim();
      cola = /^(cuando|al|si|antes|después)\b/i.test(cola) ? cola : (/^(se|el|la|los|las|haya|pase|pida|llegue)\b/i.test(cola) ? "cuando " + cola : cola);
      x = `${m[1]}. También ${cola}.`;
    }
    return x.replace(/^./, (c) => c.toUpperCase());
  };
  function skVer(s, restaurando) {
    sk.actual = s.nombre; skPintar(); recordar("sk", s.nombre);
    if (tabActual === "skills") escribirEnlace("skills", s.nombre);
    const mas = el("details", { className: "osm-mas" }, el("summary", { textContent: "Cuándo se usa y qué no hace" }),
      el("div", { className: "osm-mas-c" },
        el("p", {}, el("b", { textContent: "Comando. " }), el("span", { className: "osm-slug", textContent: "/" + s.nombre })),
        s.que_hace && s.corto && s.que_hace !== s.corto ? el("p", {}, el("b", { textContent: "En detalle. " }), s.que_hace) : "",
        s.cuando ? el("p", {}, el("b", { textContent: "Se activa con " }), paraLector(s.cuando).replace(/^./, (c) => c.toLowerCase())) : "",
        s.no_es ? el("p", {}, el("b", { textContent: "No es para… " }), s.no_es.replace(/^No es para\s*/i, "")) : ""));
    const hijos = [volver("skills", "Skills", () => skLista.querySelector('.osm-row[aria-current="true"]')),
      el("div", { className: "osm-det-h" }, el("h3", { className: "osm-ficha-h", textContent: s.titulo || s.nombre })),
      el("p", { className: "osm-resumen", textContent: s.corto || s.que_hace || "" }),
      s.error ? el("p", { className: "osm-err", textContent: s.error === "no está instalada" ? "Esta skill no está instalada en este equipo." : "No pude leer la descripción de esta skill." }) : "",
      mas];
    if (s.ajustes && s.ajustes.panel === "paso-produccion") { hijos.push(ppPanel); if (!pp.datos) ppCargar(); else ppPintar(); }
    else hijos.push(notaI("Esta skill no tiene ajustes: Claude la usa cuando la tarea lo pide."));
    skDet.replaceChildren(...hijos.filter(Boolean));
    mostrarFicha("skills", skDet, restaurando);
  }

  // ---- ajustes de paso-a-produccion: qué se genera (autoguardado con «Deshacer»)
  // Una casilla por entregable de `paso_produccion` (fuentes.yaml). Desmarcar = su id entra en `omitir`; por
  // defecto se genera todo. Un entregable con `con: <padre>` se omite con su padre.
  const pp = { datos: null, reloj: null, deshacer: null, relojD: null, guardadoA: null };
  const ppCuerpo = el("div", { className: "osm-cols" }, ...esqueleto(3));
  const ppCuenta = el("span", { className: "osm-tag" });
  const ppEst = el("span", { className: "st", role: "status" }); ppEst.setAttribute("aria-live", "polite");
  const ppAvisoHijo = el("p", { className: "osm-aviso-l", role: "status" }); ppAvisoHijo.setAttribute("aria-live", "polite");
  const ppTodo = el("button", { type: "button", className: "osm-lnk", textContent: "Generar todo" });
  const ppPanel = el("div", { id: "osm-pp-panel", role: "group" },
    el("div", { className: "osm-ajh" }, el("h4", { id: "osm-pp-tit", textContent: "Qué se genera" }), ppCuenta, ppEst),
    ppAvisoHijo, ppCuerpo,
    notaI("Lo que apagues deja de generarse y de exigirse en el paquete. Es tu preferencia: no afecta a nadie más. ", ppTodo));
  ppPanel.setAttribute("aria-labelledby", "osm-pp-tit");
  function ppEstado(t, tono) {
    // «● Se guarda solo · guardado a las hh:mm · Deshacer»: la hora queda como prueba del último guardado
    const hijos = [el("span", { className: "pto", textContent: "●" })];
    if (tono === "error") hijos.push(t);
    else {
      hijos.push(t || "Se guarda solo");
      if (pp.guardadoA && !t) hijos.push(` · guardado a las ${pp.guardadoA}`);
      else if (!t && pp.datos && pp.datos.actualizado) hijos.push(" · guardado el " + new Date(pp.datos.actualizado).toLocaleString("es-CO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
      if (pp.deshacer && !t) { hijos.push(" ·"); hijos.push(el("button", { type: "button", className: "osm-lnk", textContent: "Deshacer", onclick: ppDeshacer })); }
    }
    ppEst.className = "st" + (tono === "error" ? " error" : "");
    ppEst.replaceChildren(...hijos);
  }
  const ppEfectivos = () => {
    const d = pp.datos; if (!d || !d.entregables) return new Set();
    const off = new Set(d.entregables.filter((e) => e.omitido).map((e) => e.id));
    let cambio = true;
    while (cambio) { cambio = false; for (const e of d.entregables) if (!off.has(e.id) && e.con && off.has(e.con)) { off.add(e.id); cambio = true; } }
    return off;
  };
  async function ppCargar() {
    if (!pp.datos) ppCuerpo.replaceChildren(...esqueleto(3));
    try { const r = await fetch("/api/config/paso-produccion"); if (!r.ok) throw new Error("respuesta " + r.status); pp.datos = await r.json(); }
    catch (e) { ppCuerpo.className = ""; errorCarga(ppCuerpo, "tus ajustes de paso a producción", e, ppCargar); return; }
    ppPintar();
  }
  const corto = (n) => n.split(/[,(:]| que /)[0].trim();
  function ppPintar() {
    const d = pp.datos; if (!d) return;
    if (!d.ruta_existe || !d.seccion || !d.entregables.length) {
      ppTodo.hidden = true; ppCuenta.textContent = ""; ppCuerpo.className = "";
      ppCuerpo.replaceChildren(vacio("Todavía no hay entregables", !d.ruta_existe
        ? "No encuentro tu archivo de fuentes (fuentes.yaml) en la carpeta de configuración de Korteza. Corre una vez la skill paso-a-produccion: la primera vez lo prepara y aquí aparecerán los entregables."
        : "Tu fuentes.yaml todavía no tiene la lista de entregables de paso a producción. Corre una vez la skill paso-a-produccion (o copia su config-ejemplo.yaml) y aquí podrás prender y apagar cada uno."));
      return;
    }
    const ids = new Set(d.entregables.map((e) => e.id));
    const off = ppEfectivos();
    ppCuenta.textContent = `${d.entregables.length - off.size} de ${d.entregables.length}`;
    ppTodo.hidden = off.size === 0;
    const casilla = (e, hijo) => {
      const padreOff = hijo && off.has(e.con);
      const inp = el("input", { type: "checkbox", id: "osm-pp-" + e.id, checked: !off.has(e.id), disabled: !!padreOff });
      inp.dataset.id = e.id;
      const padre = hijo ? d.entregables.find((x) => x.id === e.con) : null;
      const pn = padre ? (padre.corto || corto(padre.nombre)).toLowerCase() : "";
      const motivo = hijo ? el("small", { id: "osm-pp-m-" + e.id, textContent: padreOff ? `No se genera porque «${pn}» está apagado: préndelo para elegir este.` : `Va con «${pn}»: si lo apagas, este también se apaga.` }) : "";
      if (motivo) inp.setAttribute("aria-describedby", motivo.id);
      const lab = el("label", { htmlFor: inp.id, className: "osm-chk" + (hijo ? " hijo" : "") + (padreOff ? " bloq" : ""), title: e.corto && e.corto !== e.nombre ? e.nombre : "" }, inp, el("span", {}, e.corto || e.nombre, motivo));
      return lab;
    };
    const BLOQUES = [["especificacion", "Especificación y diseño"], ["pruebas", "Pruebas y QA"], ["despliegue", "Despliegue"], ["comunicacion", "Comunicación y manuales"], ["otros", "Otros"]];
    const DE = { funcional: "especificacion", tecnica: "especificacion", impacto: "especificacion", "diagrama-clases": "especificacion", "modelo-er": "especificacion",
      "pruebas-unitarias": "pruebas", "ruta-critica": "pruebas", "pruebas-funcionales": "pruebas", qa: "pruebas",
      "plan-despliegue": "despliegue", apertura: "despliegue",
      "manual-usuario": "comunicacion", "guia-soporte": "comunicacion", "guia-datos": "comunicacion", comunicado: "comunicacion", video: "comunicacion" };
    const padres = d.entregables.filter((e) => !e.con || !ids.has(e.con));
    const bloqueDe = (e) => { const g = String(e.grupo || DE[e.id] || "otros").toLowerCase(); return BLOQUES.some(([k]) => k === g) ? g : "otros"; };
    ppCuerpo.className = "osm-cols";
    ppCuerpo.replaceChildren(...BLOQUES.map(([k, t]) => {
      const ps = padres.filter((p) => bloqueDe(p) === k); if (!ps.length) return null;
      const hId = "osm-pp-b-" + k;
      const b = el("div", { className: "osm-bloque", role: "group" }, el("p", { className: "osm-gh", id: hId, textContent: t }),
        ...ps.flatMap((p) => [casilla(p, false), ...d.entregables.filter((h) => h.con === p.id).map((h) => casilla(h, true))]));
      b.setAttribute("aria-labelledby", hId);
      return b;
    }).filter(Boolean));
    ppEstado();
  }
  async function ppGuardar(omitir, foco, deshacible) {
    const antes = pp.datos.entregables.filter((e) => e.omitido).map((e) => e.id);
    ppCuerpo.setAttribute("aria-busy", "true"); ppEstado("Guardando…");
    try {
      const r = await fetch("/api/config/paso-produccion", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify({ omitir }) });
      let j; try { j = await r.json(); } catch (_) { j = { ok: false, mensaje: mensajeHttp(r.status), codigo: "HTTP " + r.status }; }
      if (r.status === 403) j.mensaje = "el servidor se reinició: recarga la página (Ctrl+R)";
      if (!j.ok) throw new Error(j.mensaje || "no se pudo guardar");
      const set = new Set(j.omitir);
      for (const e of pp.datos.entregables) e.omitido = set.has(e.id);
      pp.guardadoA = hora();
      clearTimeout(pp.relojD);
      pp.deshacer = deshacible ? antes : null;
      if (pp.deshacer) pp.relojD = setTimeout(() => { pp.deshacer = null; ppEstado(); }, 10000);   // «Deshacer» dura 10 s
      ppPintar(); if (sk.datos) skPintar();
      const vuelta = foco && $("#osm-pp-" + foco); if (vuelta) vuelta.focus();
      return true;
    } catch (e) { ppEstado("No se guardó: " + humano(e), "error"); return false; }
    finally { ppCuerpo.removeAttribute("aria-busy"); }
  }
  async function ppDeshacer() {
    const v = pp.deshacer; if (!v) return;
    pp.deshacer = null; clearTimeout(pp.relojD);
    if (await ppGuardar(v, null, false)) { ppAvisoHijo.textContent = "Se deshizo el último cambio."; clearTimeout(pp.reloj); pp.reloj = setTimeout(() => { ppAvisoHijo.textContent = ""; }, 4000); }
  }
  ppCuerpo.addEventListener("change", async (ev) => {
    const inp = ev.target.closest("input[data-id]"); if (!inp || !pp.datos) return;
    const id = inp.dataset.id;
    const antes = pp.datos.entregables.filter((e) => e.omitido).map((e) => e.id);
    const omitir = inp.checked ? antes.filter((x) => x !== id) : [...antes, id];
    const ok = await ppGuardar(omitir, id, true);
    if (!ok) { inp.checked = !inp.checked; return; }
    const hijos = pp.datos.entregables.filter((h) => h.con === id).map((h) => (h.corto || corto(h.nombre)).toLowerCase());
    clearTimeout(pp.reloj);
    ppAvisoHijo.textContent = hijos.length ? (inp.checked ? `También se volvió a generar: ${hijos.join(", ")}.` : `También se dejó de generar: ${hijos.join(", ")}.`) : "";
    if (hijos.length) pp.reloj = setTimeout(() => { ppAvisoHijo.textContent = ""; }, 6000);
  });
  ppTodo.addEventListener("click", async () => {
    const n = ppEfectivos().size; if (!n) return;
    if (!(await confirmar("Generar todo el paquete", `Vuelven a generarse y a exigirse los ${n} entregables que tenías apagados. Se guarda al aceptar y puedes deshacerlo durante 10 segundos.`, "Generar todo"))) return;
    await ppGuardar([], null, true); ppAvisoHijo.textContent = "";
  });

  // ==================================================================== CONFIG · bases de datos (permisos por conexión)
  // Una ficha por conexión con su permiso por acción. Son decisiones con efecto: nada se guarda hasta Guardar
  // (CO-045). La contraseña nunca llega por GET: el ojo la pide con token y se oculta a los 30 s o al salir.
  const bd = { datos: null, actual: null, sucio: false, reloj: null, tic: null, filtro: "" };
  const bdLista = el("div", {});
  const bdDet = el("div", { className: "osm-det" });
  const bdNueva = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "+ Nueva conexión" });
  const bdVacio = () => bdDet.replaceChildren(vacio("Elige una conexión", "Verás sus datos y qué puede hacer Claude en ella: leer, escribir o cambiar la estructura. Para agregar una, usa «+ Nueva conexión»."));
  bdVacio();
  conEsqueleto(bdLista, 2);
  const bdAyudaBtn = el("button", { type: "button", className: "osm-ayuda", textContent: "?", ariaLabel: "Cómo funcionan los permisos de bases de datos" });
  const bdAyuda = el("dialog", { className: "osm-dlg ancho", ariaLabel: "Cómo funcionan los permisos de bases de datos" },
    el("h2", { textContent: "Bases de datos: cómo funcionan los permisos" }),
    el("div", { className: "osm-ayuda-t" },
      el("p", { textContent: "Cada conexión guarda su servidor, usuario, contraseña, las bases que puede usar y sus permisos. Las que ya usaban tus herramientas se quedan donde estaban; las que creas aquí quedan en la carpeta de Korteza. El nombre y las etiquetas los pones tú: la etiqueta dice qué es (producción, staging, QA o una tuya)." }),
      el("p", {}, el("b", { textContent: "Cada acción tiene tres modos. " }), el("b", { textContent: "Bloqueado" }), ": Claude no la hace en esa base. ",
        el("b", { textContent: "Me pregunta" }), ": antes de correr te muestra la base de datos destino, el servidor y su IP, el usuario, qué hace y el SQL, y espera que aceptes. ",
        el("b", { textContent: "Automático" }), ": la corre sin preguntarte."),
      el("p", {}, el("b", { textContent: "Claude no se conecta a la base. " }), "Escribe el SQL y lo corre el ejecutor de Korteza, que solo arranca si el permiso de esta tabla lo deja. Las lecturas traen un máximo de filas; las escrituras corren en una transacción (si algo falla se deshace todo) y no arrancan sin su script de rollback."),
      el("p", {}, el("b", { textContent: "Quién lo hace cumplir. " }), "El guardia de Claude Code revisa cada comando antes de correrlo y el ejecutor vuelve a revisar el plan: si el SQL cambió después de tu OK, no corre. Los lectores de los proyectos (dbread, mongoread) leen esta misma tabla."),
      el("p", {}, el("b", { textContent: "Esta tabla manda. " }), "Para una conexión registrada aquí, lo que elijas vale también sobre las reglas de tu organización, incluso en producción. Los servidores que no registres siguen con las reglas de la organización."),
      el("p", {}, el("b", { textContent: "La contraseña. " }), "Se guarda en el almacén de credenciales de tu sistema (en Windows, el Administrador de credenciales), no en un archivo. No viaja al abrir la página. El botón del ojo la pide al servidor local de tu computador solo cuando lo pulsas y se vuelve a ocultar a los 30 segundos o al salir de la ficha. Para cambiarla, escribe la nueva y guarda; si dejas el campo vacío se conserva la que hay.")),
    el("div", { className: "osm-pie-f" }, el("span", { className: "esp" }), el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--primary", textContent: "Entendido" })));
  document.body.append(bdAyuda);
  bdAyudaBtn.addEventListener("click", () => { bdAyuda.showModal(); bdAyuda.querySelector("button").focus(); });
  bdAyuda.querySelector("button").addEventListener("click", () => bdAyuda.close());
  bdAyuda.addEventListener("close", () => bdAyudaBtn.focus());   // con «Entendido» o con Escape
  paneles.bd.append(
    el("div", { className: "osm-tp-h" }, el("p", { textContent: "Las conexiones que Claude puede usar y qué puede hacer en cada una." }), bdAyudaBtn, bdNueva),
    split("bd", el("div", { className: "osm-lista" }, saltar(bdDet), buscador("Buscar conexión", (q) => { bd.filtro = q; if (bd.datos) bdPintar(); }), bdLista), bdDet));

  const ESCRITURA = ["crear", "actualizar", "borrar", "estructura", "ejecutar"];
  const MODO_ES = { bloqueado: "Bloqueado", preguntar: "Me pregunta", automatico: "Automático" };
  const MODO_CORTO = { bloqueado: "bloqueado", preguntar: "pregunta", automatico: "automático" };
  const MOTOR_ES = { sqlserver: "SQL Server", mongodb: "MongoDB", mongo: "MongoDB", postgres: "PostgreSQL", postgresql: "PostgreSQL", mysql: "MySQL", oracle: "Oracle", sqlite: "SQLite" };
  const ETQ_ES = { produccion: "producción" };   // el valor guardado no cambia; solo cómo se lee
  const etqTxt = (t) => ETQ_ES[t] || t;
  const ACC_DESC = { leer: "consultar datos", crear: "agregar filas", actualizar: "cambiar filas", borrar: "eliminar filas", estructura: "tablas, columnas, índices", ejecutar: "procedimientos almacenados" };
  const resumenPerm = (p) => {
    p = p || {};
    const esc = ESCRITURA.map((a) => p[a] || "bloqueado");
    const iguales = esc.every((m) => m === esc[0]);
    return `Leer: ${MODO_CORTO[p.leer || "preguntar"]} · escribir: ${iguales ? MODO_CORTO[esc[0]] : "mixto"}`;
  };
  async function bdCargar(sel) {
    if (!bd.datos) conEsqueleto(bdLista, 2);
    try { const r = await fetch("/api/config/bd"); if (!r.ok) throw new Error("respuesta " + r.status); bd.datos = await r.json(); }
    catch (e) { errorCarga(bdLista, "las conexiones", e, () => bdCargar(sel)); bdDet.hidden = true; return; }
    bdLista.removeAttribute("aria-busy"); bdDet.hidden = false;
    cuentas.bd.textContent = bd.datos.conexiones.length;
    bdPintar();
    if (sel) { const c = bd.datos.conexiones.find((x) => x.id === sel); if (c) bdVer(c, true, true); return; }
    if (!bd.restaurado) {
      bd.restaurado = true;
      const quiere = bd.pedido || ult.bd, c = quiere && bd.datos.conexiones.find((x) => x.id === quiere);
      if (c) bdVer(c, true, !bd.pedido);
    }
  }
  function bdPintar() {
    const todas = bd.datos.conexiones || [];
    // Sin conexiones: un solo vacío con su acción (sin buscador ni «Elige una conexión» al lado).
    splits.bd.classList.toggle("osm-split-vacio", !todas.length);
    // Una sola «Nueva conexión» a la vista: sin conexiones, la del vacío; con conexiones, la de la cabecera.
    bdNueva.style.display = todas.length ? "" : "none";
    if (!todas.length) { bdLista.replaceChildren(vacio("No hay conexiones todavía", "Agrega la primera con su servidor, usuario y permisos.",
      el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--primary", textContent: "Nueva conexión", onclick: () => bdNueva.click() }))); return; }
    const q = bd.filtro || "";
    const l = q ? todas.filter((c) => [c.nombre, ...(c.etiquetas || [])].join(" ").toLowerCase().includes(q)) : todas;
    const hijos = q ? [el("p", { className: "osm-cuenta", role: "status", textContent: l.length ? `${l.length} de ${todas.length}` : `Ninguna conexión coincide con «${q}».` })] : [];
    const u = el("ul", { className: "osm-ul", ariaLabel: "Conexiones" }, ...l.map((c) => {
      const sucia = bd.sucio && bd.actual === c.id;
      const li = fila({ titulo: c.nombre, sub: [(c.etiquetas || []).length ? c.etiquetas.map(etqTxt).join(" · ") : "sin etiqueta", resumenPerm(c.permisos)].join(" · "),
        extra: sucia ? el("span", { className: "osm-punto", title: "Cambios sin guardar", ariaLabel: "cambios sin guardar" }) : "",
        actual: bd.actual === c.id, alClic: () => bdVer(c) });
      li.firstChild.dataset.id = c.id; li.firstChild.classList.add("osm-bd-it");
      return li;
    }));
    bdLista.replaceChildren(...hijos, u);
  }
  function bdOcultarClave() { clearTimeout(bd.reloj); clearInterval(bd.tic); bd.reloj = null; bd.tic = null; }
  async function bdVer(c, forzar, restaurando) {
    if (bd.sucio && !forzar && !(await confirmar("Descartar cambios", "Esta conexión tiene cambios sin guardar. ¿Los descartas?", "Descartar cambios"))) return;
    bdOcultarClave();
    bd.actual = c ? c.id : null; bd.sucio = false; bdPintar();
    if (c) { recordar("bd", c.id); if (tabActual === "bd") escribirEnlace("bd", c.id); }
    const nueva = !c;
    c = c || { id: null, nombre: "", motor: (bd.datos.motores || ["sqlserver"])[0], servidor: "", usuario: "", catalogos: [], etiquetas: [], password_guardada: false,
      permisos: { leer: "preguntar" } };
    const P = pieGuardar(nueva ? null : "Quitar conexión", { cancelar: nueva });
    P.limpio();
    if (bd.guardadoEn && bd.guardadoEn.id === c.id) { P.est.textContent = `Guardado a las ${bd.guardadoEn.hora}`; P.est.className = "est ok"; }
    let tocadoSensible = false;   // permisos o contraseña: descartarlos pide confirmación
    const marcar = () => { const antes = bd.sucio; bd.sucio = true; P.sucio(); avisoProd(); if (!antes) bdPintar(); };
    const campoV = (id, rot, input, ayuda, obligatorio) => {
      input.id = id;
      const err = el("small", { className: "err", id: id + "-err", hidden: true });
      const ay = ayuda ? el("small", { id: id + "-ay", textContent: ayuda }) : null;
      input.setAttribute("aria-describedby", [ay ? ay.id : "", err.id].filter(Boolean).join(" "));
      if (obligatorio) input.required = true;
      const caja = el("div", { className: "osm-f" }, el("label", { htmlFor: id, textContent: rot + (obligatorio ? " *" : "") }), input, ay, err);
      caja.error = (t) => { err.textContent = t || ""; err.hidden = !t; input.setAttribute("aria-invalid", String(!!t)); };
      return caja;
    };
    const iNombre = el("input", { type: "text", value: c.nombre, maxLength: 60, placeholder: "p. ej. Base de pruebas", autocomplete: "off" });
    const iMotor = el("select", {}, ...(bd.datos.motores || []).map((m) => el("option", { value: m, textContent: MOTOR_ES[m] || m, selected: m === c.motor })));
    const iServ = el("input", { type: "text", value: c.servidor, maxLength: 200, autocomplete: "off", placeholder: "nombre o dirección del servidor" });
    const iUsu = el("input", { type: "text", value: c.usuario, maxLength: 200, autocomplete: "off" });
    const iCat = el("input", { type: "text", value: c.catalogos.join(", "), placeholder: "p. ej. ventas, ventas_historico" });
    const fNombre = campoV("osm-bd-nom", "Nombre", iNombre, null, true), fMotor = campoV("osm-bd-mot", "Motor", iMotor);
    const fServ = campoV("osm-bd-srv", "Servidor", iServ, null, true), fUsu = campoV("osm-bd-usu", "Usuario", iUsu, null, true);
    const fCat = campoV("osm-bd-cat", "Bases que puede usar", iCat, "Separadas por coma.");
    const iPwd = el("input", { type: "password", id: "osm-bd-pwd", autocomplete: "new-password", placeholder: c.password_guardada ? "•••••••• guardada" : "sin contraseña guardada" });
    iPwd.setAttribute("aria-describedby", "osm-bd-pwd-ay");
    let pwdEditada = false, pwdRevelada = false;
    const bOjo = el("button", { type: "button", className: "osm-ibtn", ariaLabel: "Mostrar la contraseña" }, svg("ojo"));
    bOjo.setAttribute("aria-pressed", "false");
    const ojoT = el("span", { className: "osm-ojo-t" });
    const ocultar = () => { bdOcultarClave(); ojoT.textContent = ""; if (pwdRevelada && !pwdEditada) iPwd.value = ""; pwdRevelada = false; iPwd.type = "password"; bOjo.ariaLabel = "Mostrar la contraseña"; bOjo.setAttribute("aria-pressed", "false"); };
    bOjo.addEventListener("click", async () => {
      if (iPwd.type === "text") { ocultar(); return; }
      if (!pwdEditada && c.id && c.password_guardada) {
        try {
          const r = await fetch("/api/config/bd/revelar", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify({ id: c.id }) });
          const j = await r.json();
          if (!j.ok) throw new Error(r.status === 403 ? "el servidor se reinició: recarga la página" : j.mensaje || "no se pudo leer");
          iPwd.value = j.password; pwdRevelada = true;
        } catch (e) { P.error(humano(e)); return; }
      }
      iPwd.type = "text"; bOjo.ariaLabel = "Ocultar la contraseña"; bOjo.setAttribute("aria-pressed", "true");
      let quedan = 30; ojoT.textContent = quedan + " s";
      bd.tic = setInterval(() => { quedan -= 1; ojoT.textContent = quedan > 0 ? quedan + " s" : ""; }, 1000);
      bd.reloj = setTimeout(ocultar, 30000);
    });
    iPwd.addEventListener("input", () => { pwdEditada = true; pwdRevelada = false; tocadoSensible = true; marcar(); });
    // etiquetas: estándar + propias como botones que se prenden; «+ Nueva etiqueta» abre su campo (Enter la crea)
    const sel = new Set(c.etiquetas);
    const rotEtq = el("span", { className: "l", id: "osm-bd-etq-rot", textContent: "Etiquetas" });
    const cajaEtq = el("div", { className: "osm-toggles", role: "group" });
    cajaEtq.setAttribute("aria-labelledby", rotEtq.id);
    const todasEtq = () => [...bd.datos.etiquetas_estandar, ...bd.datos.etiquetas_propias];
    const iEtq = el("input", { type: "text", id: "osm-bd-etq", maxLength: 30, placeholder: "nombre de la etiqueta", autocomplete: "off" });
    const errEtq = el("small", { className: "err", id: "osm-bd-etq-err", hidden: true });
    iEtq.setAttribute("aria-describedby", errEtq.id);
    const bEtq = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Crear" });
    const cajaNueva = el("div", { className: "osm-nueva-e", hidden: true }, el("label", { htmlFor: "osm-bd-etq", className: "osm-saltar", textContent: "Nueva etiqueta" }), iEtq, bEtq);
    const bMas = el("button", { type: "button", className: "osm-pill osm-tg add", textContent: "+ Nueva etiqueta" });
    bMas.setAttribute("aria-expanded", "false");
    bMas.addEventListener("click", () => { cajaNueva.hidden = !cajaNueva.hidden; bMas.setAttribute("aria-expanded", String(!cajaNueva.hidden)); if (!cajaNueva.hidden) iEtq.focus(); });
    const pintarEtq = () => cajaEtq.replaceChildren(...todasEtq().map((t) => {
      const b = el("button", { type: "button", className: "osm-pill osm-tg" + (t === "produccion" ? " prod" : ""), textContent: etqTxt(t) });
      b.setAttribute("aria-pressed", String(sel.has(t)));
      b.addEventListener("click", async () => {
        const prender = !sel.has(t);
        const autos = Object.keys(perm).filter((k) => perm[k] === "automatico");
        if (prender && t === "produccion" && autos.length
          && !(await confirmar("Base de producción con acciones automáticas", `Esta conexión tiene en automático: ${autos.join(", ")}. Si la marcas como producción, Claude lo hará en producción sin preguntarte. ¿La marcas igual?`, "Marcar como producción"))) return;
        if (prender) sel.add(t); else sel.delete(t);
        b.setAttribute("aria-pressed", String(prender)); marcar();
      });
      return b;
    }), bMas);
    pintarEtq();
    const crearEtq = async () => {
      const v = iEtq.value.trim(); errEtq.hidden = true; iEtq.removeAttribute("aria-invalid"); if (!v) return;
      if (todasEtq().some((t) => t.toLowerCase() === v.toLowerCase())) { errEtq.textContent = `«${v}» ya existe: márcala arriba.`; errEtq.hidden = false; iEtq.setAttribute("aria-invalid", "true"); return; }
      try {
        const r = await fetch("/api/config/bd/etiqueta", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify({ etiqueta: v }) });
        const j = await r.json(); if (!j.ok) throw new Error(j.mensaje);
        bd.datos.etiquetas_propias = j.etiquetas_propias; sel.add(j.etiqueta); iEtq.value = ""; cajaNueva.hidden = true; bMas.setAttribute("aria-expanded", "false"); pintarEtq(); marcar();
      } catch (e) { errEtq.textContent = humano(e); errEtq.hidden = false; }
    };
    bEtq.addEventListener("click", crearEtq);
    iEtq.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); crearEtq(); } if (ev.key === "Escape") { cajaNueva.hidden = true; bMas.setAttribute("aria-expanded", "false"); bMas.focus(); } });
    // permisos (D-073): cada acción es un radiogroup con sus tres modos; escritura sin modo = bloqueado
    const perm = {};
    for (const a of bd.datos.acciones) perm[a.id] = (c.permisos && c.permisos[a.id]) || (a.id === "leer" ? "preguntar" : "bloqueado");
    const CORTO = { bloqueado: "Bloq.", preguntar: "Pregunta", automatico: "Auto" };
    const thModo = (m) => { const th = el("th", { scope: "col" }, el("span", { className: "lg", textContent: MODO_ES[m] }), el("abbr", { className: "sh", title: MODO_ES[m], textContent: CORTO[m] }));
      th.setAttribute("aria-label", MODO_ES[m]); return th; };
    const tabla = el("table", { className: "osm-perm" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", textContent: "Acción" }), ...bd.datos.modos.map(thModo))),
      el("tbody", {}, ...bd.datos.acciones.map((a) => {
        const thId = "osm-bd-a-" + a.id;
        const cab = el("th", { scope: "row", id: thId, title: a.sql || "" }, a.nombre, el("small", { textContent: ACC_DESC[a.id] || a.sql }));
        const tr = el("tr", { role: "radiogroup" }, cab,
          ...bd.datos.modos.map((m) => {
            const r = el("input", { type: "radio", name: "osm-bd-" + a.id, value: m, checked: perm[a.id] === m,
              ariaLabel: `${a.nombre}: ${MODO_ES[m]}` });
            r.addEventListener("change", async () => {
              const verbo = a.id === "leer" ? "consultaría" : `haría «${a.nombre.toLowerCase()}»`;
              if (m === "automatico" && sel.has("produccion")
                && !(await confirmar(`${a.nombre} automático en producción`, `Claude ${verbo} en esta base de producción sin preguntarte. ¿Lo dejas así?`, "Dejar en automático"))) {
                const prev = tr.querySelector(`input[value="${perm[a.id]}"]`); if (prev) prev.checked = true; return;
              }
              perm[a.id] = m; tocadoSensible = true; marcar();
            });
            return el("td", {}, el("label", {}, r));
          }));
        tr.setAttribute("aria-labelledby", thId);
        return tr;   // los radios de la fila comparten name: el navegador ya los agrupa
      })));
    const notaTabla = notaI("Las escrituras corren en una transacción y necesitan su script de rollback. Lo corre el ejecutor, no Claude.");
    notaTabla.querySelector("span").id = "osm-bd-nota-esc";
    const notaNueva = nueva ? notaI("Por defecto, Leer te pregunta cada vez y las escrituras quedan bloqueadas.") : "";
    const avisoHeredado = "";
    const aviso = el("div", { className: "osm-aviso-c", role: "note", hidden: true });
    const avisoProd = () => {
      const autos = bd.datos.acciones.filter((a) => perm[a.id] === "automatico").map((a) => a.nombre.toLowerCase());
      aviso.hidden = !(sel.has("produccion") && autos.length);
      const escribe = autos.some((x) => x !== "leer");
      aviso.replaceChildren(svg("alerta"), el("span", { textContent: `Ojo: esta conexión está etiquetada como producción y Claude puede ${autos.join(", ")} en ella sin preguntarte${escribe ? ", incluidas escrituras" : ""}. Esta tabla manda sobre las reglas de tu organización: revísalo antes de guardar.` }));
    };
    avisoProd();
    for (const i of [iNombre, iServ, iUsu, iCat]) i.addEventListener("input", marcar);
    iMotor.addEventListener("change", marcar);
    const validar = () => {
      let ok = true;
      const nom = iNombre.value.trim();
      const repetido = nom && bd.datos.conexiones.some((x) => x.id !== c.id && x.nombre.trim().toLowerCase() === nom.toLowerCase());
      fNombre.error(!nom ? "Ponle un nombre a la conexión." : repetido ? `Ya hay una conexión llamada «${nom}».` : ""); if (!nom || repetido) ok = false;
      fServ.error(iServ.value.trim() ? "" : "Falta el servidor."); if (!iServ.value.trim()) ok = false;
      fUsu.error(iUsu.value.trim() ? "" : "Falta el usuario."); if (!iUsu.value.trim()) ok = false;
      return ok;
    };
    P.d.addEventListener("click", async () => {
      if (bd.sucio && !(await confirmar("Descartar cambios", tocadoSensible ? "Cambiaste permisos o la contraseña de esta conexión. Si descartas, se pierden. ¿Los descartas?" : "Esta conexión tiene cambios sin guardar. ¿Los descartas?", "Descartar cambios"))) return;
      bd.sucio = false;
      if (nueva) { bd.actual = null; bdPintar(); bdVacio(); splits.bd.classList.remove("ver-det"); } else bdVer(bd.datos.conexiones.find((x) => x.id === c.id), true, true);
    });
    P.g.addEventListener("click", async () => {
      if (!validar()) { const x = bdDet.querySelector("[aria-invalid=true]"); if (x) x.focus(); P.error("Revisa los campos marcados."); return; }
      const cuerpo = { id: c.id || undefined, nombre: iNombre.value.trim(), motor: iMotor.value, servidor: iServ.value.trim(), usuario: iUsu.value.trim(),
        catalogos: iCat.value.split(",").map((s) => s.trim()).filter(Boolean), etiquetas: [...sel], permisos: perm };
      if (pwdEditada && iPwd.value) cuerpo.password = iPwd.value;
      P.ocupado(""); P.g.textContent = "Guardando…"; P.g.setAttribute("aria-busy", "true");
      try {
        const r = await fetch("/api/config/bd/guardar", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify(cuerpo) });
        let j; try { j = await r.json(); } catch (_) { j = { ok: false, mensaje: mensajeHttp(r.status), codigo: "HTTP " + r.status }; }
        if (r.status === 403) j.mensaje = "el servidor se reinició: recarga la página (Ctrl+R)";
        if (!j.ok) throw new Error(j.mensaje || "no se pudo guardar");
        bd.sucio = false; bd.guardadoEn = { id: j.id, hora: hora() }; await bdCargar(j.id);
      } catch (e) { P.error(humano(e)); P.g.disabled = false; }
      finally { P.g.textContent = "Guardar"; P.g.removeAttribute("aria-busy"); }
    });
    if (P.q) P.q.addEventListener("click", async () => {
      if (!(await confirmar("Quitar conexión", `«${c.nombre}» sale de la lista. Su archivo se respalda en la papelera de conexiones; si lo usaba otra herramienta, el archivo se queda donde está.`, "Quitar conexión"))) return;
      try {
        const r = await fetch("/api/config/bd/quitar", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify({ id: c.id }) });
        const j = await r.json(); if (!j.ok) throw new Error(j.mensaje);
        bd.sucio = false; bd.actual = null; await bdCargar();
        bdDet.replaceChildren(vacio("Conexión quitada", j.mensaje));
      } catch (e) { P.error(humano(e)); }
    });
    const motorTxt = MOTOR_ES[c.motor] || c.motor;
    bdDet.replaceChildren(
      volver("bd", "Conexiones", () => bdLista.querySelector('.osm-row[aria-current="true"]')),
      el("div", { className: "osm-det-h" }, el("h3", { className: "osm-ficha-h", textContent: nueva ? "Nueva conexión" : c.nombre }),
        el("span", { className: "osm-slug", textContent: [motorTxt, (c.etiquetas || []).length ? c.etiquetas.map(etqTxt).join(" · ") : "sin etiqueta"].join(" · ") })),
      el("p", { className: "osm-resumen", textContent: "Qué datos usa Claude para conectarse y qué puede hacer en esta base." }),
      c.error && !nueva ? el("p", { className: "osm-err", textContent: c.error }) : "",
      aviso, avisoHeredado,
      fNombre, el("div", { className: "osm-rej" }, fMotor, fServ, fUsu), fCat,
      el("div", { className: "osm-f" }, el("label", { htmlFor: "osm-bd-pwd", textContent: "Contraseña" }), el("div", { className: "osm-pw" }, iPwd, bOjo, ojoT),
        el("small", { id: "osm-bd-pwd-ay", textContent: c.password_guardada ? "Guardada. Escribe una nueva solo si quieres cambiarla; el ojo la muestra 30 segundos." : "Sin contraseña guardada todavía." })),
      el("div", { className: "osm-f" }, rotEtq, cajaEtq, cajaNueva, errEtq),
      gh("Qué puede hacer Claude"), tabla, notaTabla, notaNueva,
      P.caja);
    mostrarFicha("bd", bdDet, restaurando);
  }
  bdNueva.addEventListener("click", () => bdVer(null));

  // ==================================================================== CONFIG · marcas y terminal
  // Marcas: registro transversal (documentos, artefactos, terminal) en marca/marcas.json, con su ámbito (laboral o
  // personal) y la predeterminada de cada ámbito. Terminal: interruptores y cuál marca usa (marca/terminal.json).
  // Cada formulario con efecto tiene su Guardar (CO-045); las previsualizaciones siguen al borrador.
  const TM_COLS = [
    ["principal", "Principal", "títulos, encabezados, pestañas, línea de estado"], ["acento", "Acento", "énfasis, enlaces, prompt"],
    ["fondo", "Fondo", "fondo de páginas y consola"], ["texto", "Texto", "texto principal"],
    ["acento_vivo", "Resaltado", "ícono, cursor, detalles"], ["claro", "Claro", "selección y zonas suaves"],
    ["fondo_suave", "Fondo suave", "tarjetas y filas alternas"], ["gris", "Gris", "texto secundario"],
    ["gris_suave", "Gris suave", "bordes y metadatos"], ["ok", "Éxito", "estado cumplido"],
    ["error", "Error", "estado crítico"], ["alerta", "Advertencia", "estado pendiente"],
  ];
  const TM_POS = [["center", "Centro"], ["top", "Arriba"], ["bottom", "Abajo"], ["left", "Izquierda"], ["right", "Derecha"],
    ["topLeft", "Arriba a la izquierda"], ["topRight", "Arriba a la derecha"], ["bottomLeft", "Abajo a la izquierda"], ["bottomRight", "Abajo a la derecha"]];
  const AMB = { laboral: "Laboral", personal: "Personal" };
  const mc = { datos: null, ed: null, ver: Date.now(), pedido: null };
  const tm = { datos: null, borrador: null, sucio: false, plan: null };
  const mcCaja = el("div", { className: "osm-tm" });
  const tmCaja = el("div", { className: "osm-tm" });
  paneles.marcas.append(el("div", { className: "osm-tp-h" }, el("p", { textContent: "Tus marcas para todo lo que genera Korteza: documentos, presentaciones, artefactos y la terminal. Cada una es laboral o personal; al generar algo se te pregunta cuál usar, con la del ámbito ya marcada." })), mcCaja);
  paneles.terminal.append(el("div", { className: "osm-tp-h" }, el("p", { textContent: "Prende o apaga el tema de una de tus marcas en Windows Terminal, Claude Code, PowerShell y CMD, y decide qué pasa con tus pestañas si la ventana se cierra sin querer." })), tmCaja);
  const tmPie = pieGuardar(null);
  const mcPie = pieGuardar("Quitar marca");
  tmPie.limpio();

  const tmFoco = (id) => { const v = $("#" + id); if (v) v.focus(); };
  const mcImg = (id, tipo) => `/api/config/marcas/imagen?marca=${encodeURIComponent(id)}&tipo=${tipo}&v=${mc.ver}`;
  const tmDesdeDatos = () => ({ encendido: tm.datos.encendido, restaurar_pestanas: tm.datos.restaurar_pestanas, activa: tm.datos.activa });
  const tmSwatch = (cols) => el("span", { className: "osm-tm-sws", ariaHidden: "true" }, ...["principal", "acento", "fondo", "texto"].map((k) => el("i", { style: `background:${(cols || {})[k] || "#888"}` })));
  const estilo = (o) => Object.entries(o).map(([k, v]) => `${k}:${v}`).join(";");

  // ---- carga: las dos pestañas comparten datos; se piden juntos una vez
  let mcCargando = null;
  function mcCargar() { if (!mcCargando) mcCargando = mcCargarYa().finally(() => { mcCargando = null; }); return mcCargando; }
  async function mcCargarYa() {
    conEsqueleto(mcCaja, 3); conEsqueleto(tmCaja, 3);
    try {
      const [a, b] = await Promise.all([fetch("/api/config/marcas"), fetch("/api/config/terminal")]);
      if (!a.ok) throw new Error("respuesta " + a.status); if (!b.ok) throw new Error("respuesta " + b.status);
      mc.datos = await a.json(); tm.datos = await b.json();
    } catch (e) { errorCarga(mcCaja, "tus marcas", e, mcCargar); errorCarga(tmCaja, "la configuración de tu terminal", e, mcCargar); return; }
    mcCaja.removeAttribute("aria-busy"); tmCaja.removeAttribute("aria-busy");
    tm.borrador = tmDesdeDatos(); tm.sucio = false; mc.ver = Date.now();
    mcPintar(); tmPintar();
    const p = mc.pedido; mc.pedido = null;   // enlace directo #config&marcas/<marca> (o /nueva)
    if (p) { const x = mc.datos.marcas.find((y) => y.id === p); if (x || p === "nueva") mcEditar(x || null); }
  }

  // ---- previsualizaciones. m: { nombre, corto, lema, colores, logoUrl, aguaUrl, iconoUrl, opacidad, posicion }
  const mcVista = (x) => x && { nombre: x.nombre, corto: x.corto, lema: x.lema, ambito: x.ambito, colores: x.colores, opacidad: x.marca_agua_opacidad, posicion: x.marca_agua_posicion,
    logoUrl: x.con_logo ? mcImg(x.id, "logo") : null, aguaUrl: x.con_marca_agua ? mcImg(x.id, "agua") : null, iconoUrl: x.con_icono ? mcImg(x.id, "icono") : null };
  function mcVistaEd() {
    const e = mc.ed, b = e.marca, x = e.id ? mc.datos.marcas.find((y) => y.id === e.id) : null;
    const url = (tipo, con) => e.imgs[tipo] === null ? null : e.imgs[tipo] ? e.imgs[tipo] : (x && con ? mcImg(x.id, tipo) : null);
    return { nombre: b.nombre, corto: b.corto, lema: b.lema, ambito: b.ambito, colores: b.colores, opacidad: b.marca_agua_opacidad, posicion: b.marca_agua_posicion,
      logoUrl: url("logo", x && x.con_logo), aguaUrl: url("agua", x && x.con_marca_agua), iconoUrl: url("icono", x && x.con_icono) };
  }

  // Página de documento de ejemplo con la marca (encabezado, título, tabla y estados)
  function mcDocumento(m) {
    const c = m.colores, sp = (t, o) => el("span", { textContent: t, style: estilo(o || {}) });
    const marca = m.logoUrl ? el("img", { src: m.logoUrl, alt: "Logo de " + (m.nombre || "la marca"), className: "osm-mc-logo" }) : sp(m.nombre || "Tu marca", { color: c.principal, "font-weight": "700", "font-size": "15px" });
    const fila = (a, b, est, color) => el("tr", {}, el("td", { textContent: a }), el("td", { textContent: b }), el("td", {}, sp(est, { color: "#fff", background: color, padding: "1px 8px", "border-radius": "999px", "font-size": "11px" })));
    return el("div", { className: "osm-mc-doc", role: "img", ariaLabel: "Documento de ejemplo con la marca " + (m.nombre || ""), style: estilo({ background: c.fondo, color: c.texto }) },
      el("div", { className: "osm-mc-cab", style: estilo({ "border-bottom": `3px solid ${c.principal}` }) }, marca, sp("Informe de avance · " + new Date().toLocaleDateString("es-CO"), { color: c.gris, "font-size": "11px" })),
      el("p", { className: "osm-mc-kick", style: estilo({ color: c.acento }) }, "01 · ESTADO"),
      el("h4", { textContent: "El alcance va en tiempo; dos puntos dependen del cliente", style: estilo({ color: c.principal }) }),
      el("p", { textContent: "Así se ven títulos, texto y tablas de un documento o presentación generado con esta marca.", style: estilo({ color: c.gris }) }),
      el("table", { className: "osm-mc-tab" },
        el("thead", {}, el("tr", { style: estilo({ background: c.principal, color: "#fff" }) }, el("th", { textContent: "Punto" }), el("th", { textContent: "Responsable" }), el("th", { textContent: "Estado" }))),
        el("tbody", {}, fila("Validación de fechas", "Equipo A", "Cumplido", c.ok), (() => { const r = fila("Envío de autorizaciones", "Equipo B", "Pendiente", c.alerta); r.style.background = c.fondo_suave; return r; })(), fila("Datos del cliente", "Cliente", "Bloqueado", c.error))),
      m.lema ? el("p", { className: "osm-mc-pie", textContent: m.lema, style: estilo({ color: c.gris, "border-top": `1px solid ${c.gris_suave}` }) }) : "");
  }

  // Ventana simulada de Windows Terminal (o la de fábrica si on es false)
  function tmVentana(m, on, cual) {
    const c = on && m ? m.colores : { principal: "#202020", acento: "#3A96DD", claro: "#264F78", fondo: "#0C0C0C", fondo_suave: "#1E1E1E", texto: "#CCCCCC", gris: "#767676", gris_suave: "#767676", ok: "#13A10E", error: "#C50F1F", alerta: "#C19C00", acento_vivo: "#3B78FF" };
    const sp = (t, o) => el("span", { textContent: t, style: estilo(o || {}) });
    const ico = () => on && m && m.iconoUrl ? el("img", { className: "osm-tm-ico", src: m.iconoUrl, alt: "" }) : el("span", { className: "osm-tm-ico", style: estilo({ background: on ? c.acento_vivo : "#9a9a9a" }) });
    const tab = (t, activa) => el("span", { className: "osm-tm-tab" + (activa ? " on" : ""), style: estilo(activa ? { background: c.fondo, color: on ? c.principal : "#fff" } : { color: on ? c.claro : "#9a9a9a" }) }, ico(), t);
    const tabs = el("div", { className: "osm-tm-tabs", style: estilo({ background: on ? c.principal : "#2b2b2b" }) },
      tab("Claude Code", cual === "claude"), tab("PowerShell", cual === "ps"), tab("Símbolo del sistema", false));
    const cuerpo = el("div", { className: "osm-tm-body", style: estilo({ background: c.fondo, color: c.texto }) });
    if (on && m && m.aguaUrl) {
      const p = m.posicion || "center";
      const v = /^top/i.test(p) ? "flex-start" : /^bottom/i.test(p) ? "flex-end" : "center";
      const h = /left$/i.test(p) ? "flex-start" : /right$/i.test(p) ? "flex-end" : "center";
      cuerpo.append(el("div", { className: "osm-tm-agua", style: estilo({ "align-items": v, "justify-content": h, opacity: String(m.opacidad ?? 0.18) }) }, el("img", { src: m.aguaUrl, alt: "" })));
    }
    const txt = el("div", { className: "osm-tm-txt" });
    const barra = (color, ...hijos) => el("div", { className: "osm-tm-bar" }, el("i", { style: estilo({ background: color }) }), el("div", {}, ...hijos));
    if (cual === "claude") {
      if (on && m) txt.append(el("div", {}, sp("▲ " + (m.nombre || "tu marca"), { color: c.principal, "font-weight": "700" })), m.lema ? el("div", {}, sp("  " + m.lema, { color: c.gris })) : "");
      txt.append(el("div", { style: "height:6px" }));
      const tuyo = on ? barra(c.gris_suave, sp("revisa el servicio de citas", { "font-weight": "700" })) : el("div", { style: estilo({ background: "#2a2a2a", padding: "2px 6px", margin: "6px 0" }) }, sp("> revisa el servicio de citas"));
      txt.append(tuyo,
        barra(on ? c.principal : "transparent", sp("● "), sp("La validación de la fecha falta en "), sp("citas.service.ts:58", { color: c.acento, "font-weight": "700" })),
        el("div", {}, sp("● ", { color: c.ok }), sp("Update", { "font-weight": "700" }), sp("(citas.service.ts)", { color: c.gris })),
        el("div", { style: estilo({ background: on ? "#FBE9E7" : "#4b1818", color: on ? c.error : "#ffb4b4" }) }, sp("- console.log('agendando', fecha)")),
        el("div", { style: estilo({ background: on ? "#E6F4EA" : "#183b1f", color: on ? c.ok : "#b4f0be" }) }, sp("+ if (fecha <= ahora) throw new Error('Fecha pasada')")),
        el("div", { className: "osm-tm-st", style: estilo({ "border-top": `1px solid ${on ? c.fondo_suave : "#333"}` }) },
          on ? sp(` ▲ ${m.corto || m.nombre || "Marca"} `, { background: c.principal, color: "#fff" }) : "", sp(on ? "  develop · Opus" : "develop · Opus", { color: on ? c.principal : c.gris, "font-weight": on ? "700" : "400" })));
    } else {
      const prompt = () => on && m
        ? el("span", {}, sp(" ▲ PS ", { background: c.principal, color: "#fff", "font-weight": "700" }), sp(" C:\\proyectos\\citas ", { background: c.claro, color: c.acento }), sp(" ⎇ develop ", { background: c.fondo_suave, color: c.gris }), sp(" "))
        : sp("PS C:\\proyectos\\citas> ");
      txt.append(el("div", {}, prompt(), sp("git status")), el("div", {}, sp("\tmodified:   src/citas.service.ts", { color: c.error })),
        el("div", {}, sp("\tnew file:   src/fecha.spec.ts", { color: c.ok })), el("div", { style: "height:8px" }),
        el("div", {}, prompt(), sp("dotnet build")), el("div", {}, sp("warning CS8618: propiedad sin valor", { color: c.alerta })), el("div", {}, sp("Build succeeded.", { color: c.ok })),
        el("div", { style: "height:8px" }), el("div", {}, prompt(), sp("▌", { color: c.acento })));
    }
    cuerpo.append(txt);
    return el("div", { className: "osm-tm-win", role: "img", ariaLabel: (cual === "claude" ? "Claude Code" : "PowerShell") + (on ? " con el tema de " + (m.nombre || "la marca") : " como viene de fábrica") }, tabs, cuerpo);
  }

  // ==================================================================== pestaña MARCAS
  async function mcEnviar(cuerpo) {
    const r = await fetch("/api/config/marcas", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify(cuerpo) });
    let j; try { j = await r.json(); } catch (_) { j = { ok: false, mensaje: mensajeHttp(r.status), codigo: "HTTP " + r.status }; }
    if (r.status === 403) j.mensaje = "el servidor se reinició: recarga la página (Ctrl+R)";
    if (!j.ok) throw new Error(j.mensaje || "no se pudo");
    return j;
  }
  // Tras un cambio en el registro: la pestaña Terminal relee su estado (su selector lista las marcas).
  async function mcRefrescarTerminal() { try { const r = await fetch("/api/config/terminal"); if (r.ok) { tm.datos = await r.json(); if (!tm.sucio) tm.borrador = tmDesdeDatos(); tmPintar(); } } catch (_) { /* la pestaña avisará al entrar */ } }

  function mcFormCodigo() {
    const id = "osm-mc-cod";
    const i = el("input", { type: "password", id, autocomplete: "off", maxLength: 100, placeholder: "Código de acceso", spellcheck: false });
    const aviso = el("p", { className: "osm-err", role: "alert", hidden: true });
    const b = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Desbloquear" });
    const ir = async () => {
      aviso.hidden = true; if (!i.value.trim()) { aviso.textContent = "Escribe el código."; aviso.hidden = false; return; }
      b.disabled = true; b.textContent = "Probando…";
      try { const j = await mcEnviar({ accion: "codigo", codigo: i.value }); i.value = ""; mc.datos = j; mc.ver = Date.now(); mc.aviso = `${j.mensaje[0].toUpperCase()}${j.mensaje.slice(1)}. Ya puedes usarla en tus documentos y elegirla en la pestaña Terminal.`; mcPintar(); mcRefrescarTerminal(); }
      catch (e) { i.value = ""; aviso.textContent = humano(e); aviso.hidden = false; b.disabled = false; b.textContent = "Desbloquear"; }
    };
    b.addEventListener("click", ir); i.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); ir(); } });
    return el("section", { className: "osm-tm-sec" },
      el("h3", { textContent: "¿Tienes un código de acceso?" }),
      el("label", { className: "osm-tm-l", htmlFor: id, textContent: "Abre una marca que tu organización ya preparó, con sus colores y su logo." }),
      el("div", { className: "osm-tm-cod" }, i, b), aviso);
  }

  function mcPintar() {
    const d = mc.datos; if (!d) return;
    const izq = el("div", { className: "osm-tm-izq" });
    if (mc.aviso) izq.append(el("p", { className: "osm-mc-ok", role: "status", textContent: mc.aviso }));
    if (!d.existe || !d.marcas.length) {
      const amb = el("select", { id: "osm-mc-ref-amb" }, el("option", { value: "laboral", textContent: "Laboral" }), el("option", { value: "personal", textContent: "Personal" }));
      const refs = (d.referencias || []).map((r) => {
        const btn = el("button", { type: "button", className: "osm-tm-mc" }, tmSwatch(r.colores), el("span", { className: "n" }, r.nombre, el("small", { textContent: `${r.colores.principal} · sin logo: lo subes después` })));
        btn.addEventListener("click", async () => { btn.disabled = true; try { const j = await mcEnviar({ accion: "referencia", referencia: r.id, ambito: amb.value }); mc.datos = j; mc.aviso = null; mcPintar(); mcRefrescarTerminal(); mcEditar(j.marcas.find((y) => y.id === j.id)); } catch (e) { btn.disabled = false; mcPie.error(humano(e)); } });
        return el("li", {}, btn);
      });
      izq.append(el("section", { className: "osm-tm-sec" }, el("h3", { textContent: "Crea tu primera marca" }),
        el("label", { className: "osm-tm-l", htmlFor: "osm-mc-ref-amb", textContent: "¿Para qué es?" }), amb,
        el("p", { className: "osm-tm-l", textContent: "Elige una paleta de referencia para empezar; después cambias nombre, colores y logos en el editor." }),
        el("ul", { className: "osm-tm-marcas" }, ...refs)), mcFormCodigo());
      mcCaja.replaceChildren(izq);
      return;
    }
    const grupo = (amb) => {
      const xs = d.marcas.filter((x) => x.ambito === amb);
      return el("section", { className: "osm-tm-sec", ariaLabel: "Marcas " + AMB[amb].toLowerCase() + "es" },
        el("h3", { textContent: amb === "laboral" ? "Laborales" : "Personales" }),
        xs.length ? el("ul", { className: "osm-tm-marcas" }, ...xs.map((x) => {
          const btn = el("button", { type: "button", className: "osm-tm-mc" }, tmSwatch(x.colores),
            el("span", { className: "n" }, x.nombre, el("small", { textContent: [x.con_logo ? "con logo" : "sin logo", x.con_marca_agua ? "marca de agua" : "", x.con_icono ? "ícono" : ""].filter(Boolean).join(" · ") })),
            x.predeterminada ? el("span", { className: "osm-tm-tag", textContent: "predeterminada", title: `Se propone primero en lo ${amb}` }) : "",
            tm.datos && tm.datos.activa === x.id && tm.datos.encendido ? el("span", { className: "osm-tm-tag sec", textContent: "terminal" }) : "");
          btn.setAttribute("aria-current", String(!!(mc.ed && mc.ed.id === x.id)));
          btn.addEventListener("click", () => mcEditar(x));
          return el("li", {}, btn);
        })) : el("p", { className: "osm-tm-l", textContent: amb === "laboral" ? "Ninguna todavía." : "Ninguna todavía. Lo personal (universidad, proyectos propios) usará esta." }));
    };
    const nueva = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "+ Nueva marca" });
    nueva.addEventListener("click", () => mcEditar(null));
    izq.append(grupo("laboral"), grupo("personal"), el("div", {}, nueva), mc.ed ? mcEditor() : "", mcFormCodigo());
    mcCaja.replaceChildren(izq, mcPrevia());
  }

  function mcPrevia() {
    const ed = mc.ed;
    const m = ed ? mcVistaEd() : mcVista(mc.datos.marcas.find((x) => x.predeterminada && x.ambito === "laboral") || mc.datos.marcas[0]);
    if (!m) return "";
    return el("div", { className: "osm-tm-der" },
      el("div", { className: "osm-tm-prev-h" }, el("b", { textContent: "Previsualización de " + (m.nombre || "la marca nueva") }), el("span", { textContent: ed && ed.sucio ? "Así quedaría al guardar." : `${AMB[m.ambito] || ""}` })),
      mcDocumento(m), tmVentana(m, true, "claude"));
  }
  const mcRefrescarPrevia = () => { const d = mcCaja.querySelector(".osm-tm-der"); if (d) d.replaceWith(mcPrevia()); };

  async function mcEditar(x) {
    if (mc.ed && mc.ed.sucio && !(await confirmar("Cambios sin guardar", `Tienes cambios sin guardar en «${mc.ed.marca.nombre || "la marca nueva"}». ¿Los descartas?`, "Descartar cambios"))) return;
    const base = x || mc.datos.marcas.find((y) => y.predeterminada) || mc.datos.marcas[0];
    mc.ed = { id: x ? x.id : null, sucio: false, imgs: {},
      marca: { nombre: x ? x.nombre : "", corto: x ? x.corto : "", lema: x ? x.lema : "", ambito: x ? x.ambito : "laboral", predeterminada: x ? x.predeterminada : false,
        colores: Object.assign({}, base ? base.colores : (mc.datos.referencias[0] || {}).colores), marca_agua_opacidad: x ? x.marca_agua_opacidad : 0.18, marca_agua_posicion: x ? x.marca_agua_posicion : "center" } };
    mc.aviso = null;
    mcPie.limpio(); mcPie.q.hidden = !x;
    mcPintar(); tmFoco("osm-mc-nombre");
    try { history.replaceState(null, "", "#config&marcas/" + (x ? encodeURIComponent(x.id) : "nueva")); } catch (_) { /* nada */ }
  }
  const mcSucio = () => { mc.ed.sucio = true; mcPie.sucio(); };

  function mcEditor() {
    const e = mc.ed, mk = e.marca;
    const campo = (id, etiqueta, valor, max, ayuda, poner) => {
      const i = el("input", { type: "text", id, value: valor || "", maxLength: max, autocomplete: "off" });
      i.addEventListener("input", () => { poner(i.value); mcSucio(); mcRefrescarPrevia(); });
      return [el("label", { className: "osm-tm-l", htmlFor: id, textContent: etiqueta + (ayuda ? ` · ${ayuda}` : "") }), i];
    };
    const color = ([k, t, ayuda]) => {
      const ic = el("input", { type: "color", id: "osm-mc-c-" + k, value: mk.colores[k] || "#000000", ariaLabel: t });
      const it = el("input", { type: "text", value: mk.colores[k] || "", maxLength: 7, ariaLabel: t + " en hexadecimal", spellcheck: false });
      const poner = (v) => { mk.colores[k] = v.toUpperCase(); mcSucio(); mcRefrescarPrevia(); };
      ic.addEventListener("input", () => { it.value = ic.value.toUpperCase(); poner(ic.value); });
      it.addEventListener("input", () => { if (/^#[0-9A-Fa-f]{6}$/.test(it.value)) { ic.value = it.value; poner(it.value); } });
      return el("div", { className: "osm-tm-col", title: ayuda }, ic, it, el("span", { textContent: t }));
    };
    const imagen = (tipo, titulo, ayuda, cuadrado) => {
      const x = e.id ? mc.datos.marcas.find((y) => y.id === e.id) : null;
      const tiene = x && { logo: x.con_logo, agua: x.con_marca_agua, icono: x.con_icono }[tipo];
      const actual = e.imgs[tipo] === null ? null : e.imgs[tipo] || (tiene ? mcImg(x.id, tipo) : null);
      const f = el("input", { type: "file", accept: "image/png", hidden: true });
      f.addEventListener("change", () => {
        const a = f.files && f.files[0]; if (!a) return;
        if (a.type !== "image/png") { mcPie.error("La imagen debe ser PNG."); return; }
        if (a.size > 2 * 1024 * 1024) { mcPie.error("La imagen pasa de 2 MB."); return; }
        const r = new FileReader(); r.onload = () => { e.imgs[tipo] = r.result; mcSucio(); mcPintar(); }; r.readAsDataURL(a);
      });
      const subir = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: actual ? "Cambiar" : "Subir PNG" }); subir.addEventListener("click", () => f.click());
      const quitar = actual ? el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--danger q", textContent: "Quitar" }) : "";
      if (quitar) quitar.addEventListener("click", () => { e.imgs[tipo] = null; mcSucio(); mcPintar(); });
      return [el("p", { className: "osm-tm-l", textContent: `${titulo} · ${ayuda}` }),
        el("div", { className: "osm-tm-img" + (cuadrado ? " ico" : "") }, el("span", { className: "pv" }, actual ? el("img", { src: actual, alt: titulo }) : "sin imagen"), subir, quitar, f)];
    };
    const amb = el("select", { id: "osm-mc-amb" }, ...Object.entries(AMB).map(([v, t]) => el("option", { value: v, textContent: t, selected: v === mk.ambito })));
    amb.addEventListener("change", () => { mk.ambito = amb.value; mcSucio(); mcPintar(); tmFoco("osm-mc-amb"); });
    const pre = el("input", { type: "checkbox", id: "osm-mc-pre", checked: !!mk.predeterminada });
    pre.addEventListener("change", () => { mk.predeterminada = pre.checked; mcSucio(); });
    let partir = "";
    if (!e.id && (mc.datos.referencias || []).length) {
      const ps = el("select", { id: "osm-mc-partir" }, el("option", { value: "", textContent: "Los colores de tu marca predeterminada" }),
        ...mc.datos.referencias.map((r) => el("option", { value: r.id, textContent: `Referencia: ${r.nombre}`, selected: e.desde === r.id })));
      ps.addEventListener("change", () => {
        const r = mc.datos.referencias.find((y) => y.id === ps.value), b = mc.datos.marcas.find((y) => y.predeterminada) || mc.datos.marcas[0];
        e.desde = ps.value; mk.colores = Object.assign({}, r ? r.colores : b.colores); mcSucio(); mcPintar(); tmFoco("osm-mc-partir");
      });
      partir = el("div", {}, el("label", { className: "osm-tm-l", htmlFor: "osm-mc-partir", textContent: "Partir de" }), ps);
    }
    const op = el("input", { type: "range", id: "osm-mc-op", min: 0, max: 40, step: 1, value: Math.round((mk.marca_agua_opacidad ?? 0.18) * 100) });
    const opV = el("span", { textContent: `${op.value} %` });
    op.addEventListener("input", () => { mk.marca_agua_opacidad = op.value / 100; opV.textContent = `${op.value} %`; mcSucio(); mcRefrescarPrevia(); });
    const pos = el("select", { id: "osm-mc-pos" }, ...TM_POS.map(([v, t]) => el("option", { value: v, textContent: t, selected: v === mk.marca_agua_posicion })));
    pos.addEventListener("change", () => { mk.marca_agua_posicion = pos.value; mcSucio(); mcRefrescarPrevia(); });
    const cerrar = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Cerrar" });
    cerrar.addEventListener("click", async () => { if (e.sucio && !(await confirmar("Cambios sin guardar", "Si cierras el editor se pierden los cambios de esta marca. ¿Los descartas?", "Descartar cambios"))) return; mc.ed = null; mcPintar(); });
    return el("section", { className: "osm-tm-ed", ariaLabel: "Editar marca" },
      el("div", { className: "osm-cab-fila" }, el("h3", { textContent: e.id ? `Editar «${mk.nombre}»` : "Nueva marca" }), cerrar),
      partir,
      ...campo("osm-mc-nombre", "Nombre", mk.nombre, 60, "en documentos y en la bienvenida de Claude Code", (v) => { mk.nombre = v; }),
      ...campo("osm-mc-corto", "Nombre corto", mk.corto, 24, "franjas y etiquetas", (v) => { mk.corto = v; }),
      ...campo("osm-mc-lema", "Lema", mk.lema, 90, "opcional, pie de documentos", (v) => { mk.lema = v; }),
      el("label", { className: "osm-tm-l", htmlFor: "osm-mc-amb", textContent: "Ámbito · lo laboral propone primero las laborales; lo personal, las personales" }), amb,
      el("label", { className: "osm-tm-sw osm-mc-chk", htmlFor: "osm-mc-pre" }, pre, el("span", {}, `Predeterminada para lo ${mk.ambito}`, el("small", { textContent: "Queda marcada cuando se te pregunte qué marca usar en un documento de ese ámbito." }))),
      el("p", { className: "osm-tm-l", textContent: "Colores principales" }),
      el("div", { className: "osm-tm-cols" }, ...TM_COLS.slice(0, 4).map(color)),
      el("details", {}, el("summary", { textContent: "Más colores (8)" }), el("div", { className: "osm-tm-cols" }, ...TM_COLS.slice(4).map(color))),
      ...imagen("logo", "Logo", "PNG transparente; va en documentos, presentaciones y artefactos", false),
      ...imagen("agua", "Marca de agua de la terminal", "PNG transparente de unos 340 px de ancho; se usa tal cual", false),
      el("label", { className: "osm-tm-l", htmlFor: "osm-mc-op", textContent: "Opacidad de la marca de agua" }), el("div", { className: "osm-tm-rango" }, op, opV),
      el("label", { className: "osm-tm-l", htmlFor: "osm-mc-pos", textContent: "Posición de la marca de agua" }), pos,
      ...imagen("icono", "Ícono", "PNG cuadrado de 64 a 96 px; pestañas de la terminal", true),
      mcPie.caja);
  }

  mcPie.g.addEventListener("click", async () => {
    const e = mc.ed; if (!e) return;
    if (!e.marca.nombre.trim()) { mcPie.error("La marca necesita un nombre."); tmFoco("osm-mc-nombre"); return; }
    mcPie.ocupado("Guardando…");
    try {
      const imagenes = {}; for (const k of ["logo", "agua", "icono"]) if (k in e.imgs) imagenes[k] = e.imgs[k];
      const j = await mcEnviar({ accion: "guardar", id: e.id, marca: e.marca, imagenes });
      mc.datos = j; mc.ver = Date.now(); mc.ed = null;
      await mcEditar(j.marcas.find((y) => y.id === j.id));
      mcPie.limpio(j.plan ? "Guardada y aplicada a la terminal" : "Guardada");
      mcRefrescarTerminal();
    } catch (err) { mcPie.error("No se guardó: " + humano(err)); mcPie.g.disabled = false; }
  });
  mcPie.d.addEventListener("click", async () => {
    const e = mc.ed; if (!e) return;
    if (e.sucio && !(await confirmar("Descartar cambios", `Tienes cambios sin guardar en «${e.marca.nombre || "la marca nueva"}». ¿Los descartas?`, "Descartar cambios"))) return;
    mc.ed = null; mcEditar(e.id ? mc.datos.marcas.find((y) => y.id === e.id) : null);
  });
  mcPie.q.addEventListener("click", async () => {
    const e = mc.ed; if (!e || !e.id) return;
    if (!(await confirmar("Quitar marca", `Se borra «${e.marca.nombre}» de tus marcas. Sus imágenes quedan en la carpeta de marcas por si las necesitas.`, "Quitar marca"))) return;
    try { mc.datos = await mcEnviar({ accion: "quitar", id: e.id }); mc.ed = null; mc.ver = Date.now(); mc.aviso = "Marca quitada."; mcPintar(); mcRefrescarTerminal(); }
    catch (err) { mcPie.error("No se quitó: " + humano(err)); }
  });

  // ==================================================================== pestaña TERMINAL
  function tmPintar() {
    const d = tm.datos; if (!d) return;
    if (!d.marcas || !d.marcas.length) {
      const ir = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--primary", textContent: "Ir a Marcas" }); ir.addEventListener("click", () => irTab("marcas", true));
      tmCaja.replaceChildren(vacio("Primero necesitas una marca", "Crea una desde una paleta de referencia o abre la de tu organización con su código de acceso en la pestaña Marcas. Después la eliges aquí para tu terminal.", ir));
      return;
    }
    const b = tm.borrador;
    const sw = (id, on, titulo, ayuda, cambio) => {
      const i = el("input", { type: "checkbox", id, checked: on, role: "switch" });
      i.addEventListener("change", () => { cambio(i.checked); tm.sucio = true; tmPintar(); tmPie.sucio(); tmFoco(id); });
      return el("label", { className: "osm-tm-sw", htmlFor: id }, i, el("span", {}, titulo, el("small", { textContent: ayuda })));
    };
    const sel = el("select", { id: "osm-tm-marca", disabled: !b.encendido },
      ...["laboral", "personal"].map((amb) => { const xs = d.marcas.filter((x) => x.ambito === amb); return xs.length ? el("optgroup", { label: amb === "laboral" ? "Laborales" : "Personales" }, ...xs.map((x) => el("option", { value: x.id, textContent: x.nombre, selected: x.id === b.activa }))) : null; }).filter(Boolean));
    sel.addEventListener("change", () => { b.activa = sel.value; tm.sucio = true; tmPintar(); tmPie.sucio(); tmFoco("osm-tm-marca"); });
    const editar = el("button", { type: "button", className: "kz-btn kz-btn--s kz-btn--secondary", textContent: "Editar esta marca" });
    editar.addEventListener("click", () => { irTab("marcas"); const x = mc.datos && mc.datos.marcas.find((y) => y.id === b.activa); if (x) mcEditar(x); });
    const izq = el("div", { className: "osm-tm-izq" }, el("section", { className: "osm-tm-sec", ariaLabel: "Activación" },
      el("h3", { textContent: "Activación" }),
      sw("osm-tm-on", b.encendido, "Tema de la marca", "Colores, ícono y marca de agua en Windows Terminal; línea de estado, barras de mensajes y bienvenida en Claude Code; prompt de PowerShell y CMD.", (v) => { b.encendido = v; }),
      el("label", { className: "osm-tm-l", htmlFor: "osm-tm-marca", textContent: "Marca de la terminal" }), el("div", { className: "osm-tm-cod" }, sel, editar),
      sw("osm-tm-rest", b.restaurar_pestanas, "Restaurar pestañas al reabrir", "Si la ventana se cierra sin querer, al abrirla vuelven las mismas pestañas, cada una en su carpeta. Cerrar varias pide confirmación. Claude no se reabre solo: en la pestaña, «claude --continue».", (v) => { b.restaurar_pestanas = v; }),
      tm.plan && !tm.sucio ? el("ul", { className: "osm-tm-plan" }, ...tm.plan.map((t) => el("li", { textContent: t }))) : "",
      tmPie.caja));
    const m = (() => { const x = d.marcas.find((y) => y.id === b.activa) || d.marcas[0]; return x && { nombre: x.nombre, corto: x.corto, lema: x.lema, colores: x.colores, opacidad: x.marca_agua_opacidad, posicion: x.marca_agua_posicion,
      aguaUrl: x.con_marca_agua ? mcImg(x.id, "agua") : null, iconoUrl: x.con_icono ? mcImg(x.id, "icono") : null }; })();
    const der = el("div", { className: "osm-tm-der" },
      el("div", { className: "osm-tm-prev-h" }, el("b", { textContent: "Previsualización" }), el("span", { textContent: tm.sucio ? "Así quedaría al guardar." : "Así está ahora." })),
      tmVentana(m, b.encendido, "claude"), tmVentana(m, b.encendido, "ps"),
      el("p", { className: "osm-tm-nota" }, svg("info"), el("span", { textContent: b.restaurar_pestanas ? "Al reabrir Windows Terminal: vuelven tus pestañas, cada una en su carpeta." : "Al reabrir Windows Terminal: arranca con una sola pestaña nueva." })));
    tmCaja.replaceChildren(izq, der);
  }

  tmPie.d.addEventListener("click", async () => {
    if (tm.sucio && !(await confirmar("Descartar cambios", "Tienes cambios sin guardar en el tema de la terminal. ¿Los descartas?", "Descartar cambios"))) return;
    tm.borrador = tmDesdeDatos(); tm.sucio = false; tm.plan = null; tmPintar(); tmPie.limpio();
  });
  tmPie.g.addEventListener("click", async () => {
    if (!tm.borrador.encendido && tm.datos.encendido && !(await confirmar("Apagar el tema de la marca", "Windows Terminal vuelve a sus colores de fábrica, Claude Code deja de cargar el mod en las sesiones nuevas y PowerShell y CMD vuelven a su prompt normal. Puedes volver a prenderlo aquí cuando quieras.", "Apagar el tema"))) return;
    tmPie.ocupado("Aplicando…"); tmPie.g.setAttribute("aria-busy", "true");
    try {
      const r = await fetch("/api/config/terminal", { method: "POST", headers: { "Content-Type": "application/json", "X-OS-Token": TOKEN }, body: JSON.stringify(tm.borrador) });
      let j; try { j = await r.json(); } catch (_) { j = { ok: false, mensaje: mensajeHttp(r.status), codigo: "HTTP " + r.status }; }
      if (r.status === 403) j.mensaje = "el servidor se reinició: recarga la página (Ctrl+R)";
      if (!j.ok) throw new Error(j.mensaje || "no se pudo aplicar");
      tm.datos = j; tm.plan = j.plan || null; tm.sucio = false; tm.borrador = tmDesdeDatos();
      tmPintar(); tmPie.limpio("Aplicado. Abre una consola nueva para verlo"); if (mc.datos) mcPintar();
    } catch (e) { tmPie.error("No se aplicó: " + humano(e)); tmPie.g.disabled = false; }
    finally { tmPie.g.removeAttribute("aria-busy"); }
  });

  // El Celular («Mi cerebro») se retiró de la consola en Korteza 6: su lugar es Conocimiento › Telegram (salud.js).

  // ---- carga de cada pestaña (una vez; el refresco nunca toca un formulario, CO-096)
  function cargarTab(id) {
    if (id === "agentes" && !ag.datos) agCargar();
    if (id === "skills" && !sk.datos) skCargar();
    if (id === "bd" && !bd.datos) bdCargar();
    if ((id === "marcas" || id === "terminal") && !mc.datos) mcCargar();
  }
  // Al entrar a Config: la pestaña del enlace o la última usada; las cuentas de las otras se llenan en segundo plano.
  function entrarConfig() {
    const e = leerEnlace();
    if (e && e.id) { if (e.tab === "skills") sk.pedido = e.id; else if (e.tab === "bd") bd.pedido = e.id; else if (e.tab === "marcas") mc.pedido = e.id; else ag.pedido = e.id; }
    let tab = ult.tab || "agentes";
    if (e) { if (paneles[e.tab]) tab = e.tab; else { ag.pedido = e.tab; tab = "agentes"; } }   // enlaces viejos: #config&nuevo y #config&<agente>
    irTab(paneles[tab] ? tab : "agentes");
    setTimeout(() => { for (const [k] of TABS) cargarTab(k); }, 300);
  }
  let yaEntro = false;
  new MutationObserver(() => {
    if (vConfig.classList.contains("active")) { if (!yaEntro) { yaEntro = true; entrarConfig(); } }
    else { const p = $("#osm-bd-pwd"); if (p && p.type === "text") p.closest(".osm-pw").querySelector("button").click(); }   // la contraseña revelada se borra al salir
  }).observe(vConfig, { attributes: true, attributeFilter: ["class"] });
  if (vConfig.classList.contains("active")) setTimeout(() => { if (!yaEntro) { yaEntro = true; entrarConfig(); } }, 0);
  addEventListener("hashchange", () => { const e = leerEnlace(); if (!e || !vConfig.classList.contains("active")) return;
    if (paneles[e.tab]) { irTab(e.tab); if (e.id) { if (e.tab === "skills" && sk.datos) { const s = sk.datos.skills.find((x) => x.nombre === e.id); if (s) skVer(s); } else if (e.tab === "bd" && bd.datos) { const c = bd.datos.conexiones.find((x) => x.id === e.id); if (c) bdVer(c); } else if (e.tab === "agentes" && ag.datos) { const a = ag.datos.agentes.find((x) => x.nombre === e.id); if (a) agVer(a); } } } });

  addEventListener("beforeunload", (e) => { if (ag.sucio || bd.sucio || tm.sucio || (mc.ed && mc.ed.sucio)) { e.preventDefault(); e.returnValue = ""; } });
  // Cambiar de vista de la consola con una ficha sucia en Config pregunta antes (diálogo de la casa). Va en captura,
  // antes del cambio de vista; si se acepta, se descartan los cambios y se repite el clic.
  let tabPermitida = null;
  tabs.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button[data-view]");
    if (!b || b === tabPermitida || b.dataset.view === "config" || !vConfig.classList.contains("active") || !(ag.sucio || bd.sucio)) { tabPermitida = null; return; }
    ev.preventDefault(); ev.stopImmediatePropagation();
    const que = [ag.sucio ? "la ficha del Kore" : "", bd.sucio ? "la conexión de base de datos" : ""].filter(Boolean).join(" y ");
    if (!(await confirmar("Cambios sin guardar", `Tienes cambios sin guardar en ${que}. Si sales de Config se pierden. ¿Los descartas?`, "Descartar cambios"))) return;
    ag.sucio = false; bd.sucio = false;
    if (ag.actual) agVer(ag.actual, true, true); else vacioDet();
    const c = bd.actual && bd.datos ? bd.datos.conexiones.find((x) => x.id === bd.actual) : null;
    if (c) bdVer(c, true, true); else if (bd.actual === null && bdDet.querySelector(".osm-pg")) bdVacio();
    tabPermitida = b; b.click();
  }, true);

  // Estado real cada 15 s mientras Config está a la vista: solo cambia mascotas y textos, nunca un formulario (CO-096).
  const sondeoCtl = { ab: null };
  const sondeo = setInterval(async () => {
    if (document.hidden || !vConfig.classList.contains("active") || !ag.datos) return;
    sondeoCtl.ab = new AbortController();
    try { ag.datos.actividad = await fetch("/api/config/actividad", { signal: sondeoCtl.ab.signal }).then((r) => r.json()); aplicarEstados(); } catch (_) { /* el pie avisa */ }
    finally { sondeoCtl.ab = null; }
  }, 15000);
  addEventListener("pagehide", () => { clearInterval(sondeo); if (sondeoCtl.ab) sondeoCtl.ab.abort(); });

  // ------------------------------------------------------------ refresco: cada 30 s solo con la página visible
  let reloj = null;
  const prog = () => { clearInterval(reloj); if (!document.hidden) reloj = setInterval(refrescar, 30000); };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refrescar(); prog(); });
  refrescar(); prog();
})();
