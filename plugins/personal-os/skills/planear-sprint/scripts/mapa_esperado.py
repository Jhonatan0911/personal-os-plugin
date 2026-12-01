"""Mapa de componentes de lo esperado en un requerimiento, con el fork de Archify del Personal OS.

  python -I mapa_esperado.py --spec <mapa.json> --salida <mapa.html>

El spec es el JSON de arquitectura de Archify (esquema en vendor/archify/schemas/architecture.schema.json,
ejemplos en vendor/archify/examples/). Componentes: frontend|backend|database|cloud|security|messagebus|external;
conexiones con variant default|emphasis|security|dashed; "layout": {"mode": "auto"} acomoda solo.
Antes de dibujar se rechaza lo que sacaría información del equipo o del repo: logos con URL (`brand`),
`meta.repository`, `sources` y `--repo-root`. Fuerza `meta.locale: es` y `meta.feedback_links: false` (sin
enlaces al GitHub ni al correo del autor) y deja el spec final en <mapa>.spec.json. Corre solo `finalize` (nunca pr, code-analysis, start ni preview)
y con la consulta de actualizaciones apagada. Sale con 0 si las validaciones de Archify pasan, 1 si no y 2 si el
spec se rechaza.
"""
import argparse, json, os, shutil, subprocess, sys
from pathlib import Path

ARCHIFY = Path(__file__).resolve().parent.parent / "vendor" / "archify" / "bin" / "archify.mjs"


def rechazos(spec):
    """Lo que no puede llevar el spec: devuelve la lista de motivos (vacía si se puede dibujar)."""
    motivos = []
    meta = spec.get("meta") or {}
    if "repository" in meta:
        motivos.append("meta.repository deja el origen y el commit del repo dentro del HTML")

    def recorrer(o, ruta):
        if isinstance(o, dict):
            for k, v in o.items():
                if k == "brand" and isinstance(v, dict) and v.get("url"):
                    motivos.append(f"{ruta}.brand.url descarga un logo de internet")
                if k == "sources":
                    motivos.append(f"{ruta}.sources cita rutas del repo dentro del HTML")
                recorrer(v, f"{ruta}.{k}")
        elif isinstance(o, list):
            for i, v in enumerate(o):
                recorrer(v, f"{ruta}[{i}]")
    recorrer(spec, "spec")
    if spec.get("diagram_type") not in ("architecture", "erd"):
        motivos.append("diagram_type debe ser architecture o erd")
    return motivos


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--salida", required=True)
    a = ap.parse_args()
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except AttributeError:
        pass
    spec = json.loads(Path(a.spec).read_text(encoding="utf-8-sig"))
    motivos = rechazos(spec)
    if motivos:
        print("spec rechazado:")
        for m in motivos:
            print(f"  - {m}")
        return 2
    node = shutil.which("node")
    if not node:
        print("falta Node 18 o superior en el PATH")
        return 1
    env = dict(os.environ, ARCHIFY_UPDATE_CHECK_DISABLED="1", ARCHIFY_UPDATE_NOTICE_DISABLED="1")
    salida = Path(a.salida).resolve()
    salida.parent.mkdir(parents=True, exist_ok=True)
    # Siempre en español y sin el pie de enlaces a GitHub y al correo del autor de Archify.
    meta = spec.setdefault("meta", {})
    meta.setdefault("locale", "es")
    meta["feedback_links"] = False
    meta["output"] = salida.name
    # Archify no pisa los recibos de una corrida anterior; son de este mismo mapa, así que se regeneran.
    for suf in (".browser-check.json", ".delivery.json", ".finalize.json", ".finalize-summary.json"):
        salida.with_suffix(suf).unlink(missing_ok=True)
    (salida.parent / ".archify-delivery-lock.json").unlink(missing_ok=True)
    final = salida.with_suffix(".spec.json")
    final.write_text(json.dumps(spec, ensure_ascii=False, indent=1), encoding="utf-8")
    r = subprocess.run([node, str(ARCHIFY), "finalize", spec["diagram_type"], str(final), str(salida),
                        "--quality", "showcase", "--json"], cwd=salida.parent, env=env, capture_output=True,
                       text=True, encoding="utf-8")
    try:
        res = json.loads(r.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        print("archify no devolvió un resultado legible:", (r.stderr or r.stdout)[-800:])
        return 1
    print(f"{res.get('status')} · {salida.name} · validaciones: {res.get('gates')}")
    for d in res.get("diagnostics", [])[:10]:
        print("  -", d.get("message") or d)
    rec = res.get("visualReviewRecommendation") or {}
    for h in rec.get("hints", [])[:5]:
        print("  revisar:", h)
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
