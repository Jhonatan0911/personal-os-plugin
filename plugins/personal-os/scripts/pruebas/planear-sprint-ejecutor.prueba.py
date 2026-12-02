"""Prueba del campo «ejecutor» de planear-sprint: se valida, sale en el HTML y un plan sin el campo sigue igual."""
import json, subprocess, sys, tempfile
from pathlib import Path

SK = Path(__file__).resolve().parents[2] / "skills" / "planear-sprint"
GEN = SK / "generar_cronograma.py"
fallos = []


def check(ok, msg):
    print(("ok   " if ok else "FALLA ") + msg)
    if not ok:
        fallos.append(msg)


def generar(plan, tmp, nombre):
    p = tmp / f"{nombre}.json"
    p.write_text(json.dumps(plan, ensure_ascii=False), encoding="utf-8")
    out = tmp / f"{nombre}.html"
    r = subprocess.run([sys.executable, "-I", str(GEN), str(p), str(out)], cwd=SK, capture_output=True, text=True, encoding="utf-8")
    return r, out


base = json.loads((SK / "plan-ejemplo.json").read_text(encoding="utf-8"))
with tempfile.TemporaryDirectory() as t:
    tmp = Path(t)
    r, out = generar(base, tmp, "valido")
    check(r.returncode == 0, "plan-ejemplo.json (con ejecutor) genera: " + (r.stderr or r.stdout).strip()[:120])
    html = out.read_text(encoding="utf-8") if out.exists() else ""
    check('"ejecutor"' in html and '"modelo":"opus"' in html.replace(" ", "") and '"modelo":"sonnet"' in html.replace(" ", ""),
          "los datos embebidos traen los dos ejecutores (sonnet y opus)")
    check("function ejHtml" in html and 'data-ej=' in html and "Guardar ejecutor" in html and "Ejecutor sugerido" in html,
          "la página trae el chip, el selector, el borrador y la línea para Jira")
    items = [i for h in base["historias"] for i in h["items"]]
    check(sum(1 for i in items if "ejecutor" in i) == 2 and sum(1 for i in items if "ejecutor" not in i) >= 1,
          "el ejemplo tiene 2 subtareas con ejecutor y al menos una sin él")

    viejo = json.loads(json.dumps(base))
    for h in viejo["historias"]:
        for i in h["items"]:
            i.pop("ejecutor", None)
    r, out = generar(viejo, tmp, "viejo")
    check(r.returncode == 0, "un plan sin «ejecutor» genera igual que antes")

    for nombre, val in (("modelo-malo", {"modelo": "gpt", "porque": "x"}), ("tamano-malo", {"modelo": "opus", "tamano": "enorme"}), ("no-dict", "opus")):
        malo = json.loads(json.dumps(base))
        malo["historias"][0]["items"][0]["ejecutor"] = val
        r, _ = generar(malo, tmp, nombre)
        check(r.returncode != 0 and "ejecutor" in (r.stderr + r.stdout), f"ejecutor inválido ({nombre}) da error claro")

print("\nRESULTADO:", "FALLÓ" if fallos else "todo en verde")
sys.exit(1 if fallos else 0)
