"""Diagrama de carriles (swimlane, flujograma interfuncional, BPMN simplificado) en dos versiones.

  python -I carriles.py --spec <flujo.json> --carpeta <P> [--config <fuentes.yaml>] [--nombre flujograma]
                        [--versiones interno,cliente | interno]

Escribe en <P>: <nombre>-interno.{html,pdf} y <nombre>-cliente.{html,pdf} (A3 horizontal, una hoja por
página del spec; el HTML anima las flechas en pantalla) y una vista PNG por hoja en <P>/carriles-vista/ para
revisarla a ojo. La marca (logo y color) sale de `paso_produccion.marca` de la configuración.
Sale con 0 si todo cumple, 1 si la versión cliente nombra algo técnico o el PDF no salió, y 2 si el spec no
es válido. La versión cliente NO se escribe mientras nombre algo técnico.

Formato del spec (JSON). Todo texto T es "texto" (igual en las dos versiones) o
{"interno": "...", "cliente": "..."}; con "cliente": null el elemento no sale en la versión cliente (fila de
tabla, nota, sección, nodo de parámetros). Saltos de línea con \\n.

{
  "titulo": T, "etiqueta": T,            # etiqueta = chip de la cabecera (clave del requerimiento, producto)
  "fecha": "diciembre de 2026",
  "cliente_permitidos": ["HC"],          # palabras que el verificador deja pasar en la versión cliente
  "cliente_prohibidos": ["Rtr_"],        # además de los patrones técnicos por defecto (ver TECNICO)
  "paginas": [ <carriles> | <bloques> ]
}
<carriles> = {"tipo": "carriles", "titulo": T, "subtitulo": T, "escala": null (auto),
  "carriles": [{"id", "titulo": T, "sub": T, "icono": "persona|documento|bd|engranaje|edificio|reloj|app",
                "color": "#hex", "alto": 110, "filas": 1|2}],
  "nodos": [{"id", "carril", "col": 1..9, "fila": 1|2, "texto": T, "paso": n,
             "tipo": "proceso|inicio|bd|ok|error|atencion|neutro|param|nota|decision|conector",
             "ancho": 134, "alto": null, "dx": 0}],
  "flechas": [{"de": "id.lado", "a": "id.lado", "ruta": "recta|hv|vh", "etiqueta": T,
               "color": "gris|ok|error|atencion|param", "pos": 0.5, "desplaza": [0, -9]}]}
  Lados: l r t b. hv = primero horizontal y luego vertical. Las columnas van de 1 a 9 a lo ancho (col puede ser
  decimal); una flecha vertical que cruza carriles debe pasar por columnas vacías.
<bloques> = {"tipo": "bloques", "titulo": T, "subtitulo": T, "secciones": [
  {"titulo": T, "ancho": "completo|mitad", y UNO de:
     "linea_tiempo": {"bandas": [{"titulo": T, "sub": T, "cada_min": 5, "rotulo": T}
                                | {"titulo": T, "sub": T, "tramos": [{"de": 7, "a": 22, "rotulo": T, "color": "#hex"}],
                                   "hitos": [{"hora": 7, "titulo": T, "sub": T, "color": "#hex"}]}]},
     "estados": {"nodos": [{"id", "x": 0..800, "y": 0..400, "titulo": T, "sub": T, "tipo": "ok|error|atencion|neutro|info"}],
                 "transiciones": [["a", "b"]], "bucles": [{"id": "a", "rotulo": T}]},
     "tabla": {"columnas": [T], "filas": [[T]]},
     "nota": T}]}
"""
import argparse, base64, html, json, re, sys
from pathlib import Path

MODOS = ("interno", "cliente")
W, X0, LABEL_W = 1800, 14, 250
NODE_W, NODE_H = 134, 66
ALTO_OBJETIVO = 1085          # alto del lienzo que llena una hoja A3 horizontal bajo la cabecera y la leyenda
OK, ERR, WARN, MUTE, CFG, GRIS = "#1E8E5A", "#C0392B", "#C77700", "#6B7280", "#6D28D9", "#475569"
COLORES = {"gris": GRIS, "ok": OK, "error": ERR, "atencion": WARN, "param": CFG}
SUAVE = {"ok": ("#E8F6EE", OK, "#14532D"), "error": ("#FBEAE8", ERR, "#7F1D1D"),
         "atencion": ("#FDF3E1", WARN, "#7A4A00"), "neutro": ("#F1F2F4", MUTE, "#374151"),
         "info": ("#EDE9FE", "#6D28D9", "#4C1D95")}

ICONOS = {
    "persona": '<circle cx="0" cy="-5" r="4.6"/><path d="M-8.5 9 C-8.5 0.5 8.5 0.5 8.5 9"/>',
    "documento": '<rect x="-6.5" y="-8.5" width="13" height="17" rx="2"/><path d="M-3.5 -3.5h7M-3.5 0.5h7M-3.5 4.5h4.5"/>',
    "bd": '<ellipse cx="0" cy="-6" rx="7.5" ry="3"/><path d="M-7.5 -6v12c0 4 15 4 15 0v-12M-7.5 0c0 4 15 4 15 0"/>',
    "engranaje": '<circle cx="0" cy="0" r="3.4"/><circle cx="0" cy="0" r="8" stroke-dasharray="3.2 2.1" stroke-width="3.4"/>',
    "edificio": '<rect x="-7.5" y="-8" width="15" height="16.5" rx="1"/><path d="M-4 -4h2M2 -4h2M-4 0h2M2 0h2M-1.5 8.5v-4h3v4"/>',
    "reloj": '<circle cx="0" cy="0" r="8.5"/><path d="M0 -5v5l3.5 2.5"/>',
    "app": '<rect x="-9" y="-7.5" width="18" height="12.5" rx="1.5"/><path d="M-4 9h8M0 5v4"/>',
}

# Lo que la versión cliente no puede nombrar: tablas, servidores, bases, archivos, parámetros, servicios y códigos.
TECNICO = [
    (r"\b\w+_\w+\b", "identificador con guion bajo (tabla, columna, base)"),
    (r"\b[a-záéíóúñ]+[A-Z]\w*\b", "nombre en camelCase (parámetro o variable)"),
    (r"\b[A-Z][a-záéíóúñ]+[A-Z]\w*\b", "nombre en PascalCase (servicio, clase o parámetro)"),
    (r"\b[A-Z]{2,}[a-z]\w*\b", "nombre de servicio o componente"),
    (r"\b[A-ZÁÉÍÓÚÑ]{3,}\b", "código o sigla en mayúsculas (estado, sistema, clave)"),
    (r"\b[\w-]+\.(?:json|ya?ml|xml|sql|cs|py|js|ts|exe|dll|config|asmx|csproj|svc)\b", "nombre de archivo"),
    (r"(?i)\b(?:sql|mongo\w*|xml|json|api|endpoint|worker|logs?|servidor(?:es)?|server|query|script|stored|"
     r"procedimiento almacenado|appsettings|cron|https?|url|soap|rest|webservice|backend|frontend)\b", "término técnico"),
]


def tecnicos(texto, permitidos=(), prohibidos=()):
    """Lista de (fragmento, motivo) técnicos que aparecen en un texto visible."""
    perm = {p.lower() for p in permitidos}
    hallados = []
    for patron, motivo in TECNICO:
        for m in re.finditer(patron, texto):
            if m.group(0).lower() not in perm:
                hallados.append((m.group(0), motivo))
    for p in prohibidos:
        if p and p.lower() in texto.lower():
            hallados.append((p, "prohibido en el spec"))
    vistos, unicos = set(), []
    for h in hallados:
        if h[0] not in vistos:
            vistos.add(h[0]); unicos.append(h)
    return unicos


def texto_visible(doc_html):
    t = re.sub(r"(?s)<(style|script)\b.*?</\1>", " ", doc_html)
    t = re.sub(r"(?s)<[^>]+>", " ", t)
    return html.unescape(re.sub(r"\s+", " ", t))


def esc(t):
    return html.escape(t, quote=True)


class Texto:
    """Resuelve un T del spec según la versión (interno o cliente)."""
    def __init__(self, modo):
        self.modo = modo

    def __call__(self, v):
        if isinstance(v, dict):
            return v.get(self.modo)
        return v


def bloque_texto(x, y, lineas, size=12.5, negrita=True, color="#1F2937", lh=15):
    out, y0 = [], y - (len(lineas) - 1) * lh / 2 + size * 0.35
    for i, ln in enumerate(lineas):
        fw = "700" if (i == 0 and negrita) else "400"
        out.append(f'<text x="{x:.1f}" y="{y0 + i * lh:.1f}" text-anchor="middle" font-size="{size}" '
                   f'font-weight="{fw}" fill="{color}">{esc(ln)}</text>')
    return "".join(out)


def col_x(c):
    return 330 + 163 * (float(c) - 1)


# ---------------------------------------------------------------- carriles
def svg_carriles(pag, T, marca_color):
    carriles, total = {}, sum(c.get("alto", 110) for c in pag["carriles"])
    escala = pag.get("escala") or max(1.0, ALTO_OBJETIVO / total)
    y = 8
    for i, c in enumerate(pag["carriles"]):
        h = c.get("alto", 110) * escala
        carriles[c["id"]] = dict(c, y=y, h=h, i=i)
        y += h
    alto = y + 8

    def fila_y(cid, fila=1):
        L = carriles[cid]
        if L.get("filas", 1) == 1:
            return L["y"] + L["h"] / 2
        return L["y"] + L["h"] * (0.30 if fila == 1 else 0.75)

    nodos, fg, aristas, orden = {}, [], [], 0
    for n in pag["nodos"]:
        texto = T(n.get("texto", ""))
        if texto is None:
            continue
        orden += 1
        L = carriles[n["carril"]]
        color = L["color"]
        x = col_x(n["col"]) + n.get("dx", 0)
        yc = fila_y(n["carril"], n.get("fila", 1))
        tipo = n.get("tipo", "proceso")
        lineas = texto.split("\n")
        anim = f'class="nodo" style="animation-delay:{0.12 * orden:.2f}s"'
        if tipo == "conector":
            nodos[n["id"]] = dict(x=x, y=yc, w=28, h=28)
            fg.append(f'<g {anim}><circle cx="{x}" cy="{yc}" r="14" fill="#fff" stroke="{marca_color}" stroke-width="2"/>'
                      f'<text x="{x}" y="{yc + 4.5}" text-anchor="middle" font-size="13" font-weight="700" fill="{marca_color}">{esc(texto)}</text></g>')
            continue
        if tipo == "decision":
            w, h = n.get("ancho", 124), n.get("alto") or 84
            nodos[n["id"]] = dict(x=x, y=yc, w=w, h=h)
            g = [f'<g {anim}><polygon points="{x},{yc - h / 2} {x + w / 2},{yc} {x},{yc + h / 2} {x - w / 2},{yc}" '
                 f'fill="#FFFBEB" stroke="{WARN}" stroke-width="1.8"/>',
                 bloque_texto(x, yc, lineas, size=11.8, lh=14, color="#5B3A00")]
            if n.get("paso"):
                g.append(_paso(x - w / 2 + 18, yc - h / 2 + 14, n["paso"], marca_color))
            fg.append("".join(g) + "</g>")
            continue
        w = n.get("ancho", NODE_W)
        h = n.get("alto") or max(NODE_H, 22 + 15 * len(lineas))
        if tipo == "bd":
            h += 12
        nodos[n["id"]] = dict(x=x, y=yc, w=w, h=h)
        x0, y0, tcolor, ty = x - w / 2, yc - h / 2, "#1F2937", yc
        g = [f'<g {anim}>']
        if tipo == "proceso":
            g.append(f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="9" fill="#fff" stroke="{color}" stroke-width="1.6"/>'
                     f'<rect x="{x0}" y="{y0}" width="6" height="{h}" rx="3" fill="{color}"/>')
        elif tipo in SUAVE:
            fill, borde, tcolor = SUAVE[tipo]
            g.append(f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="9" fill="{fill}" stroke="{borde}" stroke-width="1.8"/>')
        elif tipo == "inicio":
            g.append(f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="{h / 2}" fill="{color}"/>')
            tcolor = "#fff"
        elif tipo == "bd":
            r = 9
            g.append(f'<path d="M{x0} {y0 + r} v{h - 2 * r} a{w / 2} {r} 0 0 0 {w} 0 v{-(h - 2 * r)}" fill="#EEF2F9" stroke="{color}" stroke-width="1.6"/>'
                     f'<ellipse cx="{x}" cy="{y0 + r}" rx="{w / 2}" ry="{r}" fill="#DCE4F2" stroke="{color}" stroke-width="1.6"/>')
            ty = yc + 5
        elif tipo == "param":
            g.append(f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="9" fill="#F5F3FF" stroke="{CFG}" stroke-width="1.5" stroke-dasharray="5 4"/>')
            tcolor = "#3B0764"
        elif tipo == "nota":
            g.append(f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="9" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.2"/>')
            tcolor = "#334155"
        else:
            raise ValueError(f"nodo {n['id']}: tipo desconocido {tipo}")
        g.append(bloque_texto(x + (3 if tipo == "proceso" else 0), ty, lineas, color=tcolor))
        if n.get("paso"):
            g.append(_paso(x0 + 4, y0 + 2, n["paso"], marca_color))
        fg.append("".join(g) + "</g>")

    def punto(ref):
        if isinstance(ref, list):
            return tuple(ref)
        nid, lado = ref.rsplit(".", 1)
        if nid not in nodos:
            return None
        n = nodos[nid]
        return {"l": (n["x"] - n["w"] / 2, n["y"]), "r": (n["x"] + n["w"] / 2, n["y"]),
                "t": (n["x"], n["y"] - n["h"] / 2), "b": (n["x"], n["y"] + n["h"] / 2)}[lado]

    for f in pag.get("flechas", []):
        a, b = punto(f["de"]), punto(f["a"])
        if a is None or b is None:   # el nodo no sale en esta versión
            continue
        ruta = f.get("ruta", "recta")
        pts = [a, b] if ruta == "recta" else ([a, (b[0], a[1]), b] if ruta == "hv" else [a, (a[0], b[1]), b])
        color = COLORES[f.get("color", "gris")]
        cls = "cfgedge" if f.get("color") == "param" else "flujo"
        d = "M" + " L".join(f"{p[0]:.1f} {p[1]:.1f}" for p in pts)
        aristas.append(f'<path class="{cls}" d="{d}" fill="none" stroke="{color}" stroke-width="2" marker-end="url(#m-{f.get("color", "gris")})"/>')
        et = T(f.get("etiqueta"))
        if et:
            p, q = max(zip(pts, pts[1:]), key=lambda s: abs(s[0][0] - s[1][0]) + abs(s[0][1] - s[1][1]))
            pos, (dx, dy) = f.get("pos", 0.5), f.get("desplaza", [0, 0])
            at = (p[0] + (q[0] - p[0]) * pos + dx, p[1] + (q[1] - p[1]) * pos + dy)
            lineas = et.split("\n")
            wb, hb = max(len(l) for l in lineas) * 6.3 + 12, 15 * len(lineas) + 5
            aristas.append(f'<rect x="{at[0] - wb / 2:.1f}" y="{at[1] - hb / 2:.1f}" width="{wb:.1f}" height="{hb}" rx="5" '
                           f'fill="#fff" fill-opacity="0.95" stroke="{color}" stroke-width="0.8"/>')
            aristas.append(bloque_texto(at[0], at[1], lineas, size=11, negrita=False,
                                        color=color if color != GRIS else "#334155", lh=14))

    fondo = []
    for L in carriles.values():
        y, h, c = L["y"], L["h"], L["color"]
        fondo.append(f'<rect x="{X0}" y="{y}" width="{W - X0 - 10}" height="{h}" fill="{"#FFFFFF" if L["i"] % 2 else "#F6F8FC"}" stroke="#E2E8F0"/>'
                     f'<rect x="{X0}" y="{y}" width="{LABEL_W}" height="{h}" fill="{c}" fill-opacity="0.07" stroke="#E2E8F0"/>'
                     f'<rect x="{X0}" y="{y}" width="6" height="{h}" fill="{c}"/>')
        cy = y + h / 2
        fondo.append(f'<circle cx="{X0 + 36}" cy="{cy}" r="20" fill="{c}"/><g transform="translate({X0 + 36} {cy})" fill="none" '
                     f'stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">{ICONOS[L.get("icono", "app")]}</g>')
        tl, sl = (T(L["titulo"]) or "").split("\n"), (T(L.get("sub", "")) or "").split("\n")
        ty = cy - (len(tl) * 17 + len(sl) * 14 + 4) / 2 + 13
        for t in tl:
            fondo.append(f'<text x="{X0 + 66}" y="{ty:.1f}" font-size="14.5" font-weight="700" fill="{marca_color}">{esc(t)}</text>'); ty += 17
        ty += 3
        for s in sl:
            fondo.append(f'<text x="{X0 + 66}" y="{ty:.1f}" font-size="11.2" fill="#475569">{esc(s)}</text>'); ty += 14
    defs = "".join(f'<marker id="m-{k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
                   f'orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="{c}"/></marker>' for k, c in COLORES.items())
    return (f'<svg viewBox="0 0 {W} {alto:.0f}" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, Arial, sans-serif">'
            f'<defs>{defs}</defs>{"".join(fondo)}{"".join(aristas)}{"".join(fg)}</svg>')


def _paso(cx, cy, n, color):
    return (f'<circle cx="{cx}" cy="{cy}" r="11" fill="{color}" stroke="#fff" stroke-width="2"/>'
            f'<text x="{cx}" y="{cy + 4}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#fff">{n}</text>')


# ---------------------------------------------------------------- bloques
def svg_linea_tiempo(lt, T, marca_color):
    x0, x1 = 120, 1740
    X = lambda h: x0 + (x1 - x0) * h / 24
    bandas = lt["bandas"]
    alto = 60 + 95 * len(bandas)
    s = [f'<svg viewBox="0 0 1800 {alto}" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, Arial, sans-serif">']
    for h in range(0, 25, 3):
        s.append(f'<text x="{X(h)}" y="24" text-anchor="middle" font-size="11.5" fill="#64748B">{h:02d}:00</text>'
                 f'<line x1="{X(h)}" y1="30" x2="{X(h)}" y2="{alto - 40}" stroke="#CBD5E1" stroke-dasharray="2 4"/>')
    for i, b in enumerate(bandas):
        y = 40 + 95 * i
        fill = "#EEF2F9" if i % 2 == 0 else "#F5F3FF"
        s.append(f'<rect x="{x0}" y="{y}" width="{x1 - x0}" height="46" rx="8" fill="{fill}"/>'
                 f'<text x="{x0 - 10}" y="{y + 20}" text-anchor="end" font-size="13" font-weight="700" fill="{marca_color}">{esc(T(b["titulo"]) or "")}</text>'
                 f'<text x="{x0 - 10}" y="{y + 36}" text-anchor="end" font-size="11" fill="#475569">{esc(T(b.get("sub", "")) or "")}</text>')
        if b.get("cada_min"):
            n = int(24 * 60 / b["cada_min"])
            for k in range(n):
                xx = X(k * 24 / n)
                s.append(f'<line class="tick" style="animation-delay:{(k % 24) * 0.05:.2f}s" x1="{xx:.1f}" y1="{y + 8}" x2="{xx:.1f}" y2="{y + 38}" '
                         f'stroke="#134095" stroke-opacity="0.55" stroke-width="1.6"/>')
            rot = T(b.get("rotulo"))
            if rot:
                wr = len(rot) * 7 + 30
                s.append(f'<rect x="{X(12) - wr / 2}" y="{y + 10}" width="{wr}" height="26" rx="13" fill="#fff" stroke="#134095"/>'
                         f'<text x="{X(12)}" y="{y + 28}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#134095">{esc(rot)}</text>')
        for t in b.get("tramos", []):
            c = t.get("color", "#7C3AED")
            de, a = t["de"], t["a"]
            segs = [(de, a)] if de <= a else [(de, 24), (0, a)]
            for p, q in segs:
                s.append(f'<path class="flujo" d="M{X(p)} {y + 23} L{X(q)} {y + 23}" stroke="{c}" stroke-width="3" fill="none"/>')
            rot = T(t.get("rotulo"))
            if rot:
                p, q = max(segs, key=lambda z: z[1] - z[0])
                s.append(f'<text x="{(X(p) + X(q)) / 2}" y="{y + 16}" text-anchor="middle" font-size="12" fill="{c}">{esc(rot)}</text>')
        for hto in b.get("hitos", []):
            c = hto.get("color", marca_color)
            s.append(f'<circle cx="{X(hto["hora"])}" cy="{y + 23}" r="11" fill="{c}" stroke="#fff" stroke-width="2.5"/>'
                     f'<text x="{X(hto["hora"])}" y="{y + 66}" text-anchor="middle" font-size="12.5" font-weight="700" fill="{c}">{esc(T(hto["titulo"]) or "")}</text>'
                     f'<text x="{X(hto["hora"])}" y="{y + 82}" text-anchor="middle" font-size="12" fill="#334155">{esc(T(hto.get("sub", "")) or "")}</text>')
    return "".join(s) + "</svg>"


def svg_estados(es, T):
    nodos = {n["id"]: n for n in es["nodos"]}
    s = ['<svg viewBox="0 0 800 400" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, Arial, sans-serif">',
         '<defs><marker id="me" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">'
         '<path d="M0 0 L10 5 L0 10 z" fill="#64748B"/></marker></defs>']
    for a, b in es.get("transiciones", []):
        ax, ay, bx, by = nodos[a]["x"] + 80, nodos[a]["y"], nodos[b]["x"] - 82, nodos[b]["y"]
        mx = (ax + bx) / 2
        s.append(f'<path class="flujo" d="M{ax} {ay} C{mx} {ay} {mx} {by} {bx} {by}" fill="none" stroke="#64748B" stroke-width="1.7" marker-end="url(#me)"/>')
    for bu in es.get("bucles", []):
        x, y = nodos[bu["id"]]["x"], nodos[bu["id"]]["y"]
        s.append(f'<path d="M{x - 30} {y - 24} C{x - 30} {y - 62} {x + 30} {y - 62} {x + 30} {y - 24}" fill="none" stroke="{WARN}" stroke-width="1.7" marker-end="url(#me)"/>'
                 f'<text x="{x}" y="{y - 56}" text-anchor="middle" font-size="10.5" fill="{WARN}">{esc(T(bu.get("rotulo", "")) or "")}</text>')
    for n in es["nodos"]:
        fill, borde, col = SUAVE.get(n.get("tipo", "neutro"), SUAVE["neutro"])
        s.append(f'<rect x="{n["x"] - 82}" y="{n["y"] - 22}" width="164" height="44" rx="10" fill="{fill}" stroke="{borde}" stroke-opacity="0.6"/>'
                 f'<text x="{n["x"]}" y="{n["y"] - 3}" text-anchor="middle" font-size="12.5" font-weight="700" fill="{col}">{esc(T(n["titulo"]) or "")}</text>'
                 f'<text x="{n["x"]}" y="{n["y"] + 12}" text-anchor="middle" font-size="10.5" fill="#475569">{esc(T(n.get("sub", "")) or "")}</text>')
    return "".join(s) + "</svg>"


def html_bloques(pag, T, marca_color):
    completos, mitades = [], []
    for sec in pag["secciones"]:
        tit = T(sec.get("titulo", ""))
        if tit is None:
            continue
        cuerpo = ""
        if "linea_tiempo" in sec:
            cuerpo = f'<div class="tl">{svg_linea_tiempo(sec["linea_tiempo"], T, marca_color)}</div>'
        elif "estados" in sec:
            cuerpo = svg_estados(sec["estados"], T)
        elif "tabla" in sec:
            # Una columna con cliente: null sale entera; una fila sale si alguna celda visible es null.
            cols = [T(c) for c in sec["tabla"]["columnas"]]
            vis = [i for i, c in enumerate(cols) if c is not None]
            filas = [[T(c) for c in f] for f in sec["tabla"]["filas"]]
            filas = [[f[i] for i in vis] for f in filas if all(f[i] is not None for i in vis)]
            th = "".join(f"<th>{esc(cols[i])}</th>" for i in vis)
            tb = "".join("<tr>" + "".join(f"<td>{esc(c)}</td>" for c in f) + "</tr>" for f in filas)
            cuerpo = f"<table><thead><tr>{th}</tr></thead><tbody>{tb}</tbody></table>"
        elif "nota" in sec:
            nota = T(sec["nota"])
            if nota is None:
                continue
            cuerpo = f'<p class="nota">{esc(nota)}</p>'
        bloque = f'<div class="caja"><h2>{esc(tit)}</h2>{cuerpo}</div>'
        (completos if sec.get("ancho", "completo") == "completo" else mitades).append(bloque)
    return "".join(completos) + (f'<div class="dos">{"".join(mitades)}</div>' if mitades else "")


# ---------------------------------------------------------------- documento
def leyenda(T):
    items = [("proc", "Paso del proceso"), ("dia", "Decisión"), ("store", T({"interno": "Base de datos o tabla", "cliente": "Información guardada"})),
             ("ok", "Terminó bien"), ("err", "Error"), ("warn", "Atención"), ("cfg", T({"interno": "Parametrizable", "cliente": "Configurable"}))]
    return ('<div class="leyenda">' + "".join(f'<span><i class="k {k}"></i>{esc(t)}</span>' for k, t in items)
            + '<span><b class="num">1</b>Orden de lectura</span></div>')


def css(color):
    return f'''@page {{ size: 420mm 297mm; margin: 0; }} * {{ box-sizing: border-box; }}
body {{ margin: 0; background: #E5E9F0; font-family: "Segoe UI", Arial, sans-serif; color: #1F2937; }}
.page {{ width: 420mm; height: 297mm; background: #fff; margin: 0 auto 12px; display: flex; flex-direction: column; page-break-after: always; overflow: hidden; }}
header {{ background: {color}; color: #fff; display: flex; align-items: center; gap: 22px; padding: 14px 30px; }}
header img {{ height: 40px; }} header h1 {{ margin: 0; font-size: 23px; }} header p {{ margin: 3px 0 0; font-size: 13.5px; color: #C7D2FE; }}
header .tag {{ margin-left: auto; background: rgba(255,255,255,.16); padding: 6px 14px; border-radius: 20px; font-size: 12.5px; white-space: nowrap; }}
main {{ flex: 1; padding: 10px 24px 4px; display: flex; flex-direction: column; min-height: 0; }}
.dia {{ flex: 1; min-height: 0; }} .dia svg {{ width: 100%; height: 100%; }}
footer {{ display: flex; justify-content: space-between; padding: 7px 30px; font-size: 11px; color: #64748B; border-top: 1px solid #E2E8F0; }}
.leyenda {{ display: flex; flex-wrap: wrap; gap: 18px; font-size: 12px; color: #334155; padding: 2px 6px 6px; align-items: center; }}
.leyenda span {{ display: inline-flex; align-items: center; gap: 6px; }}
.k {{ display: inline-block; width: 22px; height: 14px; border-radius: 4px; border: 1.6px solid; }}
.k.proc {{ border-color: #134095; border-left-width: 5px; }} .k.dia {{ transform: rotate(45deg) scale(.7); background: #FFFBEB; border-color: {WARN}; width: 15px; height: 15px; }}
.k.store {{ background: #DCE4F2; border-color: #55657F; border-radius: 50%/30%; }} .k.ok {{ background: #E8F6EE; border-color: {OK}; }}
.k.err {{ background: #FBEAE8; border-color: {ERR}; }} .k.warn {{ background: #FDF3E1; border-color: {WARN}; }}
.k.cfg {{ background: #F5F3FF; border-color: {CFG}; border-style: dashed; }}
.num {{ display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: {color}; color: #fff; font-size: 11px; }}
h2 {{ font-size: 17px; color: {color}; margin: 8px 4px 6px; }}
.caja {{ border: 1px solid #E2E8F0; border-radius: 12px; padding: 4px 14px 10px; margin-bottom: 10px; }}
.dos {{ display: grid; grid-template-columns: 1fr 1fr; gap: 26px; }}
table {{ width: 100%; border-collapse: collapse; font-size: 12.8px; }} th {{ text-align: left; background: #EEF2F9; color: {color}; padding: 7px 8px; }}
td {{ padding: 6.5px 8px; border-bottom: 1px solid #EEF2F6; vertical-align: top; }}
.nota {{ font-size: 12.8px; background: #F8FAFC; border-left: 4px solid #134095; padding: 8px 12px; border-radius: 6px; margin: 6px 0 0; }}
.cfgedge {{ stroke-dasharray: 5 4; }}
@media screen {{ .page {{ width: min(420mm, 100%); height: auto; aspect-ratio: 420 / 297; }}
  .flujo {{ stroke-dasharray: 8 6; animation: corre 1.1s linear infinite; }} .nodo {{ animation: entra .5s ease-out both; }}
  .tick {{ animation: late 1.2s ease-in-out infinite alternate; }} }}
@keyframes corre {{ to {{ stroke-dashoffset: -28; }} }} @keyframes entra {{ from {{ opacity: 0; transform: translateY(6px); }} to {{ opacity: 1; transform: none; }} }}
@keyframes late {{ from {{ stroke-opacity: .25; }} to {{ stroke-opacity: .85; }} }}'''


def documento(spec, modo, logo, color, org):
    T = Texto(modo)
    paginas = [p for p in spec["paginas"] if T(p.get("titulo")) is not None]
    hojas = []
    for i, p in enumerate(paginas, 1):
        if p["tipo"] == "carriles":
            cuerpo = leyenda(T) + f'<div class="dia">{svg_carriles(p, T, color)}</div>'
        elif p["tipo"] == "bloques":
            cuerpo = html_bloques(p, T, color)
        else:
            raise ValueError(f"página {i}: tipo desconocido {p['tipo']}")
        img = f'<img src="{logo}" alt="">' if logo else ""
        etq = T(spec.get("etiqueta"))
        hojas.append(f'''<section class="page"><header>{img}<div><h1>{esc(T(p["titulo"]))}</h1><p>{esc(T(p.get("subtitulo", "")) or "")}</p></div>
{f'<span class="tag">{esc(etq)}</span>' if etq else ""}</header><main>{cuerpo}</main>
<footer><span>{esc(" · ".join(x for x in [org, "Flujograma de carriles", "versión " + {"interno": "interna"}.get(modo, modo), spec.get("fecha", "")] if x))}</span><span>Página {i} de {len(paginas)}</span></footer></section>''')
    titulo = T(spec.get("titulo")) or "Flujograma"
    return (f'<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{esc(titulo)}</title><style>{css(color)}</style></head><body>{"".join(hojas)}</body></html>'), len(paginas)


def marca(config):
    if not config or not Path(config).exists():
        return "", "#0A1A4F", ""
    import yaml
    m = ((yaml.safe_load(Path(config).read_text(encoding="utf-8")) or {}).get("paso_produccion") or {}).get("marca") or {}
    logo = ""
    if m.get("logo") and Path(m["logo"]).exists():
        logo = "data:image/png;base64," + base64.b64encode(Path(m["logo"]).read_bytes()).decode()
    return logo, m.get("color", "#0A1A4F"), (m.get("subtitulo") or "").split(" · ")[0]


def imprimir(html_path, pdf_path, vista_dir, paginas):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        pg = b.new_page(viewport={"width": 1588, "height": 1123})
        pg.goto(html_path.resolve().as_uri(), wait_until="load")
        pg.pdf(path=str(pdf_path), prefer_css_page_size=True, print_background=True)
        pg.emulate_media(media="print")
        vista_dir.mkdir(exist_ok=True)
        for i, el in enumerate(pg.query_selector_all("section.page"), 1):
            el.screenshot(path=str(vista_dir / f"{pdf_path.stem}-p{i}.png"))
        b.close()
    try:
        import pymupdf
        n = pymupdf.open(str(pdf_path)).page_count
        return [] if n == paginas else [f"el PDF tiene {n} hojas y se esperaban {paginas}"]
    except ImportError:
        return []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--carpeta", required=True)
    ap.add_argument("--config")
    ap.add_argument("--nombre", default="flujograma")
    ap.add_argument("--versiones", default="interno,cliente",
                    help="interno,cliente (paquete e informe) o interno (planeación: insumo para el dev)")
    a = ap.parse_args()
    modos = [m for m in MODOS if m in a.versiones.split(",")]
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except AttributeError:
        pass
    try:
        spec = json.loads(Path(a.spec).read_text(encoding="utf-8-sig"))
        logo, color, org = marca(a.config)
        docs = {m: documento(spec, m, logo, color, org) for m in modos}
    except (ValueError, KeyError, json.JSONDecodeError) as e:
        print(f"spec inválido: {e}")
        return 2
    P = Path(a.carpeta); P.mkdir(parents=True, exist_ok=True)
    hall = tecnicos(texto_visible(docs["cliente"][0]), spec.get("cliente_permitidos", []),
                    spec.get("cliente_prohibidos", [])) if "cliente" in docs else []
    fallos = 0
    for modo in modos:
        if modo == "cliente" and hall:
            print("cliente · NO se escribe: nombra algo técnico. Dale variante \"cliente\" a estos textos:")
            for frag, motivo in hall:
                print(f"  - «{frag}»: {motivo}")
            fallos += 1
            continue
        doc, n = docs[modo]
        h = P / f"{a.nombre}-{modo}.html"
        h.write_text(doc, encoding="utf-8")
        pr = imprimir(h, P / f"{a.nombre}-{modo}.pdf", P / "carriles-vista", n)
        print(f"{modo} · {a.nombre}-{modo}.pdf · {n} hojas · " + ("OK" if not pr else "REVISAR: " + "; ".join(pr)))
        fallos += bool(pr)
    if not fallos:
        print(f"Mira cada hoja en {P / 'carriles-vista'} antes de entregar (textos que se salen, flechas que cruzan bloques).")
    return 1 if fallos else 0


if __name__ == "__main__":
    sys.exit(main())
