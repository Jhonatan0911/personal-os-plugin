"""Navegador de la prueba de la página del celular (lo lanza movil-pagina.prueba.js; no se corre solo).

Recibe la URL de la página con el enlace de emparejamiento y una carpeta para capturas. Empareja, pregunta, espera la
respuesta (con tabla y bloque de código), prueba copiar, manda una nota (el modo debe volver a Pregunta), pregunta sin
red (debe quedar «Sin enviar» y salir sola al volver la red, sin duplicarse), recarga (el historial y la llave deben
sobrevivir) y deja capturas a 390 y 1440 px en tema claro y oscuro. Imprime un JSON con lo que vio.
Requiere Playwright para Python con Chromium.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

url, capturas = sys.argv[1], Path(sys.argv[2])
capturas.mkdir(parents=True, exist_ok=True)
r = {"errores_consola": [], "csp": []}
ORIGEN = url.split("/index.html")[0]

# Escucha de violaciones de CSP (los init scripts de Playwright no pasan por la CSP de la página).
ESCUCHA_CSP = """
window.__csp = [];
document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + (e.blockedURI || '')));
"""


def portapapeles(pag):
    # El portapapeles de Windows devuelve \r\n: se normaliza para comparar.
    return pag.evaluate("() => navigator.clipboard.readText()").replace("\r\n", "\n")


with sync_playwright() as p:
    nav = p.chromium.launch()
    ctx = nav.new_context(viewport={"width": 390, "height": 780}, device_scale_factor=2, color_scheme="light", locale="es-CO")
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGEN)
    ctx.add_init_script(ESCUCHA_CSP)
    pag = ctx.new_page()
    pag.on("console", lambda m: r["errores_consola"].append(m.text) if m.type == "error" else None)
    pag.on("pageerror", lambda e: r["errores_consola"].append(f"pageerror: {e}"))

    pag.goto(url)
    try:
        pag.wait_for_selector("#v-emparejar:not([hidden])", timeout=15000)
    except Exception:
        pag.screenshot(path=str(capturas / "0-error.png"))
        visibles = pag.eval_on_selector_all(".vista", "ns => ns.filter(n => !n.hidden).map(n => n.id)")
        print(json.dumps({"error": "no abrió la vista de emparejar", "visibles": visibles, "consola": r["errores_consola"]}, ensure_ascii=False))
        sys.exit(3)
    pag.screenshot(path=str(capturas / "1-emparejar-claro.png"))
    pag.fill("#i-nombre", "Celular de prueba")
    pag.click("#b-emparejar")
    pag.wait_for_selector("#v-chat:not([hidden])", timeout=30000)
    r["hash_limpio"] = pag.evaluate("location.hash") == ""
    r["enterkeyhint"] = pag.get_attribute("#i-texto", "enterkeyhint")
    r["aria_live"] = pag.eval_on_selector_all("[aria-live]", "ns => ns.map(n => n.id || n.className)")
    pag.screenshot(path=str(capturas / "2-chat-vacio-claro.png"))

    # Segmento Pregunta/Nota con flechas (radiogroup).
    pag.focus(".modo button[data-modo='pregunta']")
    pag.keyboard.press("ArrowRight")
    con_flecha = pag.get_attribute(".modo button[data-modo='nota']", "aria-checked")
    foco_nota = pag.evaluate("document.activeElement.dataset.modo")
    pag.keyboard.press("ArrowLeft")
    r["flechas"] = con_flecha == "true" and foco_nota == "nota" and pag.get_attribute(".modo button[data-modo='pregunta']", "aria-checked") == "true"

    # Pregunta → ficha pendiente → respuesta con formato.
    pag.fill("#i-texto", "¿En qué tabla se guarda la cita facturada?")
    pag.click("#b-enviar")
    pag.wait_for_selector(".ficha .r.pend", timeout=10000)
    r["meta_pendiente"] = pag.inner_text(".ficha .meta")
    pag.screenshot(path=str(capturas / "3-esperando-claro.png"))
    pag.wait_for_selector(".ficha .doc", timeout=90000)
    r["respuesta"] = pag.inner_text(".ficha")
    r["meta_respondida"] = pag.inner_text(".ficha .meta")
    r["pre"] = pag.eval_on_selector_all(".ficha .doc .bloque pre code", "ns => ns.map(n => n.textContent)")
    r["tabla"] = pag.eval_on_selector_all(".ficha .doc .tw table th", "ns => ns.map(n => n.textContent)")
    r["chips"] = pag.eval_on_selector_all(".ficha .fuentes .fuente", "ns => ns.map(n => n.textContent.trim())")
    # A 390 px la tabla se lee como lista clave/valor: sin desborde interno y con la columna 2 a la vista.
    r["tabla_390"] = pag.evaluate("""() => {
        const tw = document.querySelector('.ficha .doc .tw'); if (!tw) return null;
        const caja = tw.getBoundingClientRect();
        const c2 = [...tw.querySelectorAll('td')].filter((td) => td.cellIndex === 1 || td.dataset.col === 'Qué guarda');
        const visibles = c2.filter((td) => { const b = td.getBoundingClientRect(); return b.width > 0 && b.left >= caja.left - 1 && b.right <= caja.right + 1; });
        return { scroll: tw.scrollWidth, cliente: tw.clientWidth, col2: c2.length, col2_visibles: visibles.length,
                 etiqueta: c2.length ? getComputedStyle(c2[0], '::before').content : null, texto: c2.map((td) => td.textContent) };
    }""")
    r["code_partido"] = pag.eval_on_selector_all(".doc p code:not(.largo)", "ns => ns.map(n => getComputedStyle(n).overflowWrap)")
    # A 390 px el bloque de código envuelve sus líneas: nada queda escondido a la derecha.
    r["bloque_390"] = pag.evaluate("""() => { const p = document.querySelector('.ficha .bloque pre'); if (!p) return null;
        return { scroll: p.scrollWidth, cliente: p.clientWidth, ws: getComputedStyle(p.querySelector('code')).whiteSpace }; }""")
    # Dos códigos copiables en ítems seguidos: el toque en el centro de cada uno, y a 2 px de la mitad del camino
    # hacia el otro, cae en el suyo (elementFromPoint ve el área táctil del ::after).
    r["toques"] = pag.evaluate("""() => {
        const cs = [...document.querySelectorAll('.ficha .doc li.con-code code[role=button]')].slice(0, 2);
        if (cs.length < 2) return [];
        cs[0].scrollIntoView({ block: 'center' });
        const bs = cs.map((c) => c.getBoundingClientRect());
        const cy = bs.map((b) => b.top + b.height / 2), paso = cy[1] - cy[0];
        const altos = cs.map((c) => parseFloat(getComputedStyle(c, '::after').height));
        const solape = Math.round(altos[0] / 2 + altos[1] / 2 - paso);
        return cs.map((c, i) => {
          const x = bs[i].left + Math.min(bs[i].width / 2, 20);
          const en = (y) => { const e = document.elementFromPoint(x, y); return !!e && e.closest('code') === c; };
          // borde: 6 px antes de la mitad del camino hacia el vecino (sigue siendo «la altura» de su línea).
          const borde = en(i === 0 ? cy[0] + paso / 2 - 6 : cy[1] - paso / 2 + 6);
          return { texto: c.textContent, centro: en(cy[i]), borde: borde && solape <= 0, paso: Math.round(paso), alto_toque: altos[i], solape };
        });
    }""")

    # Copiar: código en línea, bloque y respuesta completa.
    pag.click(".ficha .doc p code")
    pag.wait_for_selector("#toast:not([hidden])", timeout=3000)
    r["toast_copiar"] = pag.inner_text("#toast .txt")
    r["copia_codigo"] = portapapeles(pag)
    pag.click(".ficha .copiar-bloque")
    r["copia_bloque"] = portapapeles(pag)
    pag.click(".ficha .copiar-resp")
    r["copia_respuesta"] = portapapeles(pag)

    # Nota: el compositor cambia y, al enviarla, el modo vuelve a Pregunta.
    pag.click(".modo button[data-modo='nota']")
    r["nota_boton"] = pag.inner_text("#b-enviar")
    r["nota_ayuda"] = pag.inner_text("#ayuda")
    pag.fill("#i-texto", "Nota de prueba desde el navegador")
    pag.screenshot(path=str(capturas / "4-modo-nota-claro.png"))
    pag.click("#b-enviar")
    pag.wait_for_selector(".nota-g", timeout=10000)
    r["modo_tras_nota"] = pag.get_attribute(".modo button[data-modo='pregunta']", "aria-checked")
    r["placeholder_tras_nota"] = pag.get_attribute("#i-texto", "placeholder")
    pag.locator(".nota-g", has_text="guardada en tu PC").wait_for(timeout=90000)   # wait_for_function usa eval: la CSP lo bloquea

    # Sin red: queda «Sin enviar» y sale sola al volver la red, una sola vez.
    ctx.set_offline(True)
    pag.fill("#i-texto", "¿Qué tengo pendiente esta semana?")
    pag.click("#b-enviar")
    pag.locator(".ficha .meta", has_text="Sin enviar").wait_for(timeout=10000)
    r["sin_red_meta"] = pag.locator(".ficha .meta", has_text="Sin enviar").inner_text()
    r["estado_sin_red"] = pag.inner_text("#estado-pc")
    pag.screenshot(path=str(capturas / "5-sin-red-claro.png"))
    ctx.set_offline(False)
    pag.locator(".ficha", has_text="¿Qué tengo pendiente esta semana?").locator(".doc").wait_for(timeout=90000)
    pag.wait_for_timeout(4000)   # un par de ciclos más: si se duplicara, aparecería aquí
    r["fichas_sin_red"] = pag.locator(".ficha", has_text="¿Qué tengo pendiente esta semana?").count()
    r["estado_pc"] = pag.inner_text("#estado-pc")
    r["desborda_390"] = pag.evaluate("document.documentElement.scrollWidth > innerWidth")

    # Recargar: la llave (CryptoKey no exportable), el historial y el borrador del compositor viven en IndexedDB.
    pag.fill("#i-texto", "Borrador que debe sobrevivir")
    pag.wait_for_timeout(900)
    csp_antes = pag.evaluate("window.__csp")
    pag.goto(url.split("#")[0])
    pag.wait_for_selector("#v-chat:not([hidden])", timeout=15000)
    pag.wait_for_timeout(500)
    r["borrador_tras_recargar"] = pag.input_value("#i-texto")
    pag.fill("#i-texto", "")
    pag.wait_for_timeout(600)
    r["tras_recargar"] = {
        "fichas": pag.locator(".ficha").count(),
        "notas": pag.locator(".nota-g").count(),
        "dias": pag.eval_on_selector_all(".dia", "ns => ns.map(n => n.textContent)"),
    }
    r["hist_guardado"] = pag.evaluate("""() => new Promise((ok) => {
        const q = indexedDB.open('mi-cerebro'); q.onsuccess = () => {
          const g = q.result.transaction('kv').objectStore('kv').get('hist');
          g.onsuccess = () => ok(g.result ? g.result.hist.map((m) => m.dir + ':' + (m.tipo || '') + ':' + (m.estado || '')) : null); };
      })""")
    r["llave_exportable"] = pag.evaluate("""() => new Promise((ok) => {
        const q = indexedDB.open('mi-cerebro'); q.onsuccess = () => {
          const g = q.result.transaction('kv').objectStore('kv').get('conf');
          g.onsuccess = () => ok(g.result && g.result.clave ? g.result.clave.extractable : null); };
      })""")

    # Compatibilidad: el historial que ya está en celulares reales guardó las fuentes como strings. Se mete en el
    # almacén una respuesta así (más una fuente nueva sin fecha) y, tras recargar, se ve solo con el título.
    pag.evaluate("""() => new Promise((ok) => {
        const q = indexedDB.open('mi-cerebro'); q.onsuccess = () => {
          const st = q.result.transaction('kv', 'readwrite').objectStore('kv'); const g = st.get('hist');
          g.onsuccess = () => { const h = g.result;
            h.hist.push({ id: 999999, dir: 'el', tipo: 'respuesta', texto: 'Respuesta guardada por una versión anterior.',
              fuentes: ['Nota vieja sin fecha', { titulo: 'Nota nueva sin fecha', fecha: null }], tarde: false, ts: new Date().toISOString(), responde_a: null });
            st.put(h, 'hist').onsuccess = () => ok(true); }; };
      })""")
    csp_antes += pag.evaluate("window.__csp")
    pag.goto(url.split("#")[0])
    pag.wait_for_selector("#v-chat:not([hidden])", timeout=15000)
    pag.locator(".ficha", has_text="Respuesta guardada por una versión anterior.").wait_for(timeout=10000)
    r["fuentes_viejas"] = pag.locator(".ficha", has_text="Respuesta guardada por una versión anterior.").locator(".fuente").evaluate_all("ns => ns.map(n => n.textContent.trim())")

    # Capturas finales: 390 y 1440, claro y oscuro (alto suficiente para ver la conversación entera).
    for ancho, alto in ((390, 1500), (1440, 1100)):
        pag.set_viewport_size({"width": ancho, "height": alto})
        for tema, nombre in (("light", "claro"), ("dark", "oscuro")):
            pag.emulate_media(color_scheme=tema)
            pag.evaluate("() => { const c = document.querySelector('#mensajes'); c.scrollTop = 0; }")
            pag.wait_for_timeout(300)
            pag.screenshot(path=str(capturas / f"final-{ancho}-{nombre}.png"))
        r[f"desborda_{ancho}"] = pag.evaluate("document.documentElement.scrollWidth > innerWidth")
    pag.set_viewport_size({"width": 390, "height": 780})
    pag.click("#b-menu")
    pag.screenshot(path=str(capturas / "6-menu-oscuro.png"))
    pag.keyboard.press("Escape")
    r["menu_cierra_esc"] = pag.is_hidden("#menu")
    pag.click("#b-menu")
    pag.click("#b-desconectar")
    pag.wait_for_selector("#dlg[open]", timeout=3000)
    r["dialogo"] = pag.inner_text("#dlg")
    pag.screenshot(path=str(capturas / "7-desconectar-oscuro.png"))
    pag.click("#dlg-no")
    r["csp"] = csp_antes + pag.evaluate("window.__csp")
    ctx.close()
    nav.close()

print(json.dumps(r, ensure_ascii=False))
