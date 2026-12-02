"""Navegador de la prueba de la página del celular (lo lanza movil-pagina.prueba.js; no se corre solo).

Recibe la URL de la página con el enlace de emparejamiento y una carpeta para capturas. Empareja, pregunta, espera la
respuesta, manda una nota, recarga (el historial y la llave deben sobrevivir) y deja capturas a 390 px en tema claro y
oscuro. Imprime un JSON con lo que vio. Requiere Playwright para Python con Chromium.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

url, capturas = sys.argv[1], Path(sys.argv[2])
capturas.mkdir(parents=True, exist_ok=True)
r = {"errores_consola": []}

with sync_playwright() as p:
    nav = p.chromium.launch()
    ctx = nav.new_context(viewport={"width": 390, "height": 780}, device_scale_factor=2, color_scheme="light", locale="es-CO")
    pag = ctx.new_page()
    pag.on("console", lambda m: r["errores_consola"].append(m.text) if m.type == "error" else None)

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
    pag.screenshot(path=str(capturas / "2-chat-vacio-claro.png"))

    pag.fill("#i-texto", "¿En qué tabla se guarda la cita facturada?")
    pag.click("#b-enviar")
    pag.wait_for_selector(".esperando", timeout=10000)
    pag.screenshot(path=str(capturas / "3-esperando-claro.png"))
    pag.wait_for_selector(".msg.el", timeout=90000)
    r["respuesta"] = pag.inner_text(".msg.el")

    pag.click(".modo button[data-modo='nota']")
    pag.fill("#i-texto", "Nota de prueba desde el navegador")
    pag.click("#b-enviar")
    pag.locator(".msg.el").nth(1).wait_for(timeout=90000)   # wait_for_function usa eval: la CSP de la página lo bloquea
    r["estado_pc"] = pag.inner_text("#estado-pc")
    r["desborda"] = pag.evaluate("document.documentElement.scrollWidth > innerWidth")
    pag.screenshot(path=str(capturas / "4-respuesta-claro.png"))

    # Recargar: la llave (CryptoKey no exportable) y el historial viven en IndexedDB.
    pag.goto(url.split("#")[0])
    pag.wait_for_selector("#v-chat:not([hidden])", timeout=15000)
    r["mensajes_tras_recargar"] = pag.eval_on_selector_all(".msg", "ns => ns.map(n => n.className)")
    r["llave_exportable"] = pag.evaluate("""() => new Promise((ok) => {
        const q = indexedDB.open('mi-cerebro'); q.onsuccess = () => {
          const g = q.result.transaction('kv').objectStore('kv').get('conf');
          g.onsuccess = () => ok(g.result && g.result.clave ? g.result.clave.extractable : null); };
      })""")
    pag.emulate_media(color_scheme="dark")
    pag.screenshot(path=str(capturas / "5-respuesta-oscuro.png"))
    pag.click("#b-menu")
    pag.screenshot(path=str(capturas / "6-menu-oscuro.png"))
    ctx.close()
    nav.close()

print(json.dumps(r, ensure_ascii=False))
