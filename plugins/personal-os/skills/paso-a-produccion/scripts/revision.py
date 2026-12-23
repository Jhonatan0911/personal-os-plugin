"""Revisión adversarial del paquete de paso a producción: el cierre obligatorio antes de pedir la aprobación.

Por qué existe: un paquete que «pasaba» porque sus archivos existían llegó al aprobador con afirmaciones sin
evidencia, pruebas de un commit viejo, errores vistos y no explicados, la lista de scripts equivocada y
documentos que describían algo que no se publicaba. Lo encontró en minutos un revisor sin contexto. Este script
obliga a que eso pase ANTES, varias veces, y a que nada de lo encontrado se pierda.

Cómo funciona (cada ronda):
  1. python -I revision.py preparar --carpeta <P> [--config fuentes.yaml]
       Calcula la huella del paquete, elige la lente de la ronda y escribe
       <P>/revision/ronda-NN/encargo.md (el prompt COMPLETO para el revisor) y ronda.json.
  2. Quien orquesta lanza UN agente nuevo (general-purpose, nunca un fork: sin la conversación) con el texto de
     encargo.md tal cual, sin agregarle conclusiones propias. El agente escribe él mismo
     <P>/revision/ronda-NN/hallazgos.json; su resultado no pasa por el resumen de nadie.
  3. Cada hallazgo se corrige en el paquete o en el código y se registra en <P>/revision/disposicion.json:
       {"R01-03": {"estado": "corregido|refutado|riesgo_aceptado", "detalle": "...", "evidencia": "ruta o commit",
                   "acepta": "nombre (solo riesgo_aceptado de un hallazgo mayor)"}}
  4. Siguiente ronda (otra lente, otro agente) sobre el paquete corregido.

  python -I revision.py estado --carpeta <P> [--config fuentes.yaml]   -> 0 si el cierre se cumple, 1 si no.

El cierre se cumple cuando:
  - hay al menos `min_rondas` rondas con resultado (por defecto 6) y se cubrieron todas las lentes;
  - las últimas `rondas_limpias` rondas (por defecto 2) no traen hallazgos bloqueantes ni mayores;
  - esas rondas limpias se hicieron sobre la huella ACTUAL del paquete (nada cambió después de revisarlo);
  - todo hallazgo de todas las rondas tiene disposición: un bloqueante solo se corrige o se refuta con
    evidencia; un mayor puede quedar como riesgo aceptado solo con el nombre de quien lo acepta.

Configuración opcional en `paso_produccion.revision`: {min_rondas: 6, rondas_limpias: 2, activa: true}.
"""
import argparse, datetime, hashlib, json, re, sys
from pathlib import Path

for _f in (sys.stdout, sys.stderr):
    try:
        _f.reconfigure(encoding="utf-8")
    except AttributeError:
        pass

SEVERIDADES = ("bloqueante", "mayor", "menor")

# Lentes en el orden en que se recorren. La ronda N usa LENTES[N-1]; de la séptima en adelante, barrido completo.
LENTES = [
    ("evidencia", "Afirmaciones contra evidencia",
     "Toma cada afirmación verificable del paquete (casos «OK», resultados, conteos, estados, «sin cambios», "
     "«ya probado», «igual que producción») y busca el archivo de evidencia que la respalda. Una afirmación sin "
     "evidencia, con evidencia de otra fecha, de otro ambiente o de otra versión, o con capturas repetidas que "
     "dicen probar casos distintos, es un hallazgo. Revisa que las fechas de las corridas sean posteriores al "
     "commit que se publica."),
    ("codigo", "Documentos contra el código que se publica",
     "Compara los documentos técnicos (especificación, impacto, diagramas, guías) con el código del commit del "
     "manifiesto en cada repo (`git show`, `git diff <base>..<commit>`). Busca: archivos, rutas archivo:línea, "
     "tablas, procedimientos, endpoints o pantallas que no existen o no dicen lo que el documento afirma; cambios "
     "del diff que ningún documento menciona; commits citados que no son el que se publica; conteos de pruebas o "
     "de archivos que no cuadran con el diff real."),
    ("produccion", "Lo que corre hoy en producción contra lo que sube",
     "Establece qué corre HOY en producción (la rama, el commit o el artefacto que el manifiesto declara y su "
     "evidencia) y si lo que se publica lo contiene. Cualquier funcionalidad que está en producción y no en lo "
     "que sube es una regresión: hallazgo bloqueante. Revisa que el artefacto probado sea exactamente el que se "
     "publica, que la configuración por ambiente (URLs, claves de configuración, interruptores) sea la de "
     "producción y que la base que se usó para comparar sea la real y no una supuesta."),
    ("datos", "Scripts de base de datos y reversa",
     "Revisa cada script de base de datos del paquete: que la lista del manifiesto, la del plan de despliegue y "
     "la del correo coincidan con los archivos y con el orden de dependencia; que sean idempotentes, atómicos y "
     "tengan su reversa; que la reversa de verdad devuelva el estado anterior (o diga por escrito por qué no y "
     "cómo se recupera); que lo que dependa de datos del ambiente se verifique antes (preflight); y qué procesos "
     "o reportes leen las tablas tocadas."),
    ("aprobador", "El ojo de quien aprueba",
     "Lee el correo de solicitud y el paquete como lo haría quien debe aprobar el despliegue y quiere "
     "encontrar por qué NO aprobarlo. Busca: errores vistos durante las pruebas (consola, respuestas HTTP 4xx o "
     "5xx, mensajes de la aplicación) que el paquete no explica o descarta sin evidencia; casos de la ruta "
     "crítica sin probar; riesgos que no se declaran; contradicciones entre documentos; lo que el correo promete "
     "o afirma (aprobaciones, pruebas, alcance) y el paquete no sostiene."),
    ("usuario", "Lo que se le dice a usuarios, soporte y datos",
     "Revisa el manual, el comunicado, las guías de soporte y de datos y el flujograma de cliente: cada menú, "
     "rótulo, paso, comportamiento y mensaje que describen debe existir en lo que se publica (no en otra rama, "
     "ni en un script que no va). Una guía de soporte debe cubrir las fallas que el propio paquete reconoce."),
]
COMPLETO = ("completo", "Barrido completo",
            "Revisa el paquete completo con todas las lentes anteriores a la vez y busca lo que las rondas previas "
            "no vieron. No repitas hallazgos ya corregidos salvo que la corrección no se sostenga.")

EXCLUIR_DIRS = {"revision", "adjuntos", "carriles-vista", "video", "video.anterior", "node_modules", "__pycache__"}
EXCLUIR_ARCH = {"paquete.json", "paquete.md"}
EXCLUIR_EXT = {".pdf", ".mp4", ".zip", ".tmp"}


def leer_cfg(ruta):
    if not ruta:
        return {}
    texto = Path(ruta).read_text(encoding="utf-8")
    if str(ruta).lower().endswith((".yaml", ".yml")):
        import yaml
        datos = yaml.safe_load(texto) or {}
    else:
        datos = json.loads(texto)
    pp = datos.get("paso_produccion") or datos
    return pp.get("revision") or {}


def parametros(rcfg):
    return int(rcfg.get("min_rondas", 6)), int(rcfg.get("rondas_limpias", 2))


def archivos_paquete(carpeta):
    carpeta = Path(carpeta)
    out = []
    for p in sorted(carpeta.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(carpeta)
        if set(rel.parts[:-1]) & EXCLUIR_DIRS or rel.name in EXCLUIR_ARCH or p.suffix.lower() in EXCLUIR_EXT:
            continue
        out.append(rel)
    return out


def huella(carpeta):
    """sha256 del contenido del paquete. Los PDF, videos y adjuntos se excluyen: se generan desde sus fuentes,
    que sí entran (regenerar un PDF no obliga a revisar de nuevo; cambiar su .md sí)."""
    h = hashlib.sha256()
    for rel in archivos_paquete(carpeta):
        h.update(rel.as_posix().encode("utf-8") + b"\0")
        h.update((Path(carpeta) / rel).read_bytes())
        h.update(b"\0")
    return h.hexdigest()[:16]


def dir_rev(carpeta):
    return Path(carpeta) / "revision"


def rondas(carpeta):
    d = dir_rev(carpeta)
    if not d.exists():
        return []
    out = []
    for r in sorted(d.glob("ronda-*")):
        meta = r / "ronda.json"
        if meta.exists():
            out.append((r, json.loads(meta.read_text(encoding="utf-8"))))
    return out


def lente_de(n):
    return LENTES[n - 1] if n <= len(LENTES) else COMPLETO


def manifiesto_resumen(carpeta):
    p = Path(carpeta) / "despliegue.json"
    if not p.exists():
        return "No hay `despliegue.json` (manifiesto). Su ausencia ya es un hallazgo bloqueante."
    return "```json\n" + p.read_text(encoding="utf-8") + "\n```"


def listar_agrupado(rels, carpeta=None):
    """Lista cada archivo de texto (documentos, SQL, logs, trazas). Las capturas van por carpeta y un reporte de
    cobertura HTML (carpeta con lcov.info o prettify.js) en una línea: el revisor las abre si las necesita."""
    from collections import Counter, defaultdict
    IMG = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
    cob = {r.parent.as_posix() for r in rels if r.name in ("lcov.info", "prettify.js")}
    imgs = defaultdict(int)
    lineas, vistas = [], set()
    for r in rels:
        pos = r.as_posix()
        c = next((d for d in sorted(cob, key=len) if pos.startswith(d + "/")), None)
        if c:
            if c not in vistas:
                vistas.add(c)
                n = sum(1 for x in rels if x.as_posix().startswith(c + "/"))
                lineas.append(f"- {c}/ (reporte de cobertura HTML, {n} archivos)")
            continue
        if r.suffix.lower() in IMG and len(r.parts) > 1:
            d = r.parent.as_posix()
            if d not in vistas:
                vistas.add(d)
                n = sum(1 for x in rels if x.parent.as_posix() == d and x.suffix.lower() in IMG)
                lineas.append(f"- {d}/ ({n} capturas; lista la carpeta para verlas)")
            continue
        lineas.append(f"- {pos}")
    return "\n".join(lineas)


def encargo(carpeta, n, lente, h):
    clave, titulo, foco = lente
    salida = (dir_rev(carpeta) / f"ronda-{n:02d}" / "hallazgos.json").as_posix()
    lista = listar_agrupado(archivos_paquete(carpeta))
    return f"""# Revisión adversarial del paquete de paso a producción — ronda {n} · lente «{titulo}»

Eres un revisor independiente. **No tienes contexto previo y no debes buscarlo en conversaciones**: lo que sabes
del cambio lo sacas del paquete, del código y de la evidencia. Tu trabajo es encontrar fallas y debilidades que
harían que quien aprueba el despliegue lo rechace, o que el despliegue falle o dañe producción. **No confíes en
los resúmenes del paquete**: cada afirmación se comprueba contra su fuente. Si algo no se puede comprobar, eso es
un hallazgo, no un supuesto a favor.

## Qué revisar en esta ronda
**{titulo}.** {foco}

Si de paso ves un problema fuera de esta lente, repórtalo también.

## Material
- Carpeta del paquete: `{Path(carpeta).as_posix()}` (huella {h}). Archivos que la componen:
{lista}
- Manifiesto del despliegue (repos, commits, artefactos, scripts):
{manifiesto_resumen(carpeta)}
- Los repos están en las rutas del manifiesto. Puedes usar git en modo lectura (`git show`, `git log`, `git diff`,
  `git grep`, `git fetch` solo si hace falta) y leer cualquier archivo. Los PDF son copias de sus `.md`/`.html`/`.json`:
  revisa la fuente.

## Reglas
- **Solo lectura.** No modifiques el paquete ni los repos, no hagas commits, no conectes a bases de datos ni a
  servidores de producción, no envíes nada. Lo único que escribes es tu archivo de resultado.
- No copies contraseñas, tokens, cadenas de conexión ni datos reales de personas en tu resultado.
- Cada hallazgo cita **dónde** (archivo y línea, o commit) y **la evidencia** que lo prueba. Sin evidencia no hay
  hallazgo; con evidencia, no se suaviza.
- Severidad: **bloqueante** = el despliegue no debería hacerse así (regresión, dato dañado, afirmación falsa al
  aprobador, artefacto distinto del probado, sin reversa). **mayor** = el aprobador lo rechazaría o soporte
  quedaría sin respuesta. **menor** = calidad del documento sin efecto en la decisión.

## Resultado
Escribe `{salida}` (UTF-8) con exactamente esta forma:
```json
{{"ronda": {n}, "lente": "{clave}", "huella": "{h}", "revisor": "agente sin contexto",
  "veredicto": "apto | no apto",
  "hallazgos": [{{"id": "R{n:02d}-01", "severidad": "bloqueante|mayor|menor", "archivo": "ruta:línea o commit",
                  "afirmacion": "lo que el paquete dice", "evidencia": "lo que encontraste y dónde",
                  "problema": "por qué falla", "correccion": "qué hay que hacer"}}]}}
```
Numera los ids R{n:02d}-01, R{n:02d}-02… Si no encuentras nada, `hallazgos` vacío y di en `veredicto` por qué es apto.
Al terminar responde solo con la ruta del archivo y el conteo por severidad.
"""


def preparar(carpeta, rcfg):
    carpeta = Path(carpeta).resolve()  # el revisor puede correr en otro directorio
    previas = rondas(carpeta)
    if previas:
        r, meta = previas[-1]
        if not (r / "hallazgos.json").exists():
            sys.exit(f"La ronda {meta['ronda']} no tiene resultado ({r / 'hallazgos.json'}). "
                     "Lanza su revisor antes de preparar otra.")
        pend = sin_disposicion(carpeta)
        if pend:
            sys.exit("Hay hallazgos sin disposición en revision/disposicion.json: " + ", ".join(pend))
    n = len(previas) + 1
    lente = lente_de(n)
    h = huella(carpeta)
    d = dir_rev(carpeta) / f"ronda-{n:02d}"
    d.mkdir(parents=True, exist_ok=True)
    texto = encargo(carpeta, n, lente, h)
    (d / "encargo.md").write_text(texto, encoding="utf-8")
    (d / "ronda.json").write_text(json.dumps({
        "ronda": n, "lente": lente[0], "huella": h, "creada": datetime.datetime.now().isoformat(timespec="seconds"),
        "encargo_sha": hashlib.sha256(texto.encode("utf-8")).hexdigest()[:16]}, ensure_ascii=False, indent=2),
        encoding="utf-8")
    print(f"Ronda {n} · lente «{lente[1]}» · huella {h}")
    print(f"Encargo: {(d / 'encargo.md').as_posix()}")
    print("Lanza UN agente nuevo (general-purpose, nunca fork) con el texto del encargo TAL CUAL, sin agregar "
          "conclusiones propias. El agente escribe hallazgos.json; no lo resumas a favor: léelo del archivo.")


def leer_hallazgos(r):
    p = r / "hallazgos.json"
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except ValueError:
        return {"_error": "hallazgos.json no es JSON válido"}


def leer_disposicion(carpeta):
    p = dir_rev(carpeta) / "disposicion.json"
    if not p.exists():
        return {}
    return json.loads(p.read_text(encoding="utf-8"))


def todos_los_hallazgos(carpeta):
    for r, meta in rondas(carpeta):
        res = leer_hallazgos(r) or {}
        for x in res.get("hallazgos") or []:
            yield meta["ronda"], x


def sin_disposicion(carpeta):
    disp = leer_disposicion(carpeta)
    return [x.get("id", "?") for _, x in todos_los_hallazgos(carpeta) if x.get("id") not in disp]


def estado(carpeta, rcfg=None):
    """(cumple, motivos, filas) — filas: una por ronda para mostrar."""
    rcfg = rcfg or {}
    min_r, limpias = parametros(rcfg)
    carpeta = Path(carpeta)
    actual = huella(carpeta)
    disp = leer_disposicion(carpeta)
    motivos, filas, hechas = [], [], []
    for r, meta in rondas(carpeta):
        res = leer_hallazgos(r)
        if res is None:
            motivos.append(f"la ronda {meta['ronda']} no tiene resultado del revisor")
            continue
        if res.get("_error"):
            motivos.append(f"ronda {meta['ronda']}: {res['_error']}")
            continue
        if str(res.get("huella")) != str(meta.get("huella")):
            motivos.append(f"ronda {meta['ronda']}: el resultado no corresponde a su encargo (huella distinta)")
            continue
        cuenta = {s: 0 for s in SEVERIDADES}
        for x in res.get("hallazgos") or []:
            s = str(x.get("severidad", "mayor")).lower()
            cuenta[s if s in cuenta else "mayor"] += 1
        hechas.append((meta, cuenta))
        filas.append({"ronda": meta["ronda"], "lente": meta["lente"], "huella": meta["huella"],
                      "vigente": meta["huella"] == actual, **cuenta})
    if len(hechas) < min_r:
        motivos.append(f"van {len(hechas)} rondas con resultado; se exigen al menos {min_r}")
    cubiertas = {m["lente"] for m, _ in hechas}
    faltan = [k for k, _, _ in LENTES if k not in cubiertas]
    if faltan:
        motivos.append("lentes sin revisar: " + ", ".join(faltan))
    ult = hechas[-limpias:] if limpias else []
    if len(ult) < limpias or any(c["bloqueante"] or c["mayor"] for _, c in ult):
        motivos.append(f"las últimas {limpias} rondas deben salir sin hallazgos bloqueantes ni mayores")
    if any(m["huella"] != actual for m, _ in ult) or (hechas and hechas[-1][0]["huella"] != actual):
        motivos.append("el paquete cambió después de la última revisión limpia: hace falta otra ronda sobre lo actual")
    for ronda, x in todos_los_hallazgos(carpeta):
        hid, sev = x.get("id", "?"), str(x.get("severidad", "mayor")).lower()
        d = disp.get(hid)
        if not d:
            motivos.append(f"{hid} ({sev}) sin disposición")
            continue
        est = d.get("estado")
        if est not in ("corregido", "refutado", "riesgo_aceptado"):
            motivos.append(f"{hid}: estado de disposición inválido «{est}»")
        elif est in ("corregido", "refutado") and not str(d.get("evidencia") or "").strip():
            motivos.append(f"{hid}: «{est}» sin evidencia")
        elif est == "riesgo_aceptado" and sev == "bloqueante":
            motivos.append(f"{hid}: un bloqueante no se acepta como riesgo; se corrige o se refuta con evidencia")
        elif est == "riesgo_aceptado" and sev == "mayor" and not str(d.get("acepta") or "").strip():
            motivos.append(f"{hid}: riesgo mayor aceptado sin el nombre de quien lo acepta")
    return (not motivos), motivos, filas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("accion", choices=["preparar", "estado", "huella"])
    ap.add_argument("--carpeta", required=True)
    ap.add_argument("--config")
    a = ap.parse_args()
    rcfg = leer_cfg(a.config)
    if a.accion == "huella":
        print(huella(a.carpeta))
        return
    if a.accion == "preparar":
        preparar(a.carpeta, rcfg)
        return
    ok, motivos, filas = estado(a.carpeta, rcfg)
    print("| Ronda | Lente | Bloqueantes | Mayores | Menores | Sobre el paquete actual |")
    print("|---|---|---|---|---|---|")
    for f in filas:
        print(f"| {f['ronda']} | {f['lente']} | {f['bloqueante']} | {f['mayor']} | {f['menor']} | "
              f"{'sí' if f['vigente'] else 'no'} |")
    print("\nCIERRE " + ("CUMPLIDO" if ok else "NO CUMPLIDO"))
    for m in motivos:
        print(f"- {m}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
