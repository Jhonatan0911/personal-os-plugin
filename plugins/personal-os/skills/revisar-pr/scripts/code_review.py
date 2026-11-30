"""Prepara la pasada de /code-review (el revisor de bugs de Claude Code) sobre la rama del PR, en el clon local.

  python -I code_review.py --pr pr.json [--config fuentes.yaml] [--mesa <carpeta>] [--salida code_review.json] [--sin-fetch]

Dónde está el clon, en este orden:
  1. La mesa de trabajo (skill mesa-nueva): el `MESA.json` de `--mesa` o el primero hacia arriba desde la carpeta
     actual; el repo del PR en `repos[].repo` → `<mesa>/repos/<carpeta>`.
  2. `revision_pr.code_review.clones` (repo → ruta).
Comprueba que el remoto sea ese repo y trae las ramas de origen y destino con `git fetch` (nunca checkout, nunca
ejecuta nada del PR). Deja el objetivo para /code-review: `<remoto>/<destino>...<remoto>/<rama>` (el diff contra
la base común, igual que el PR). Nunca imprime la URL del remoto (puede traer el PAT).

Códigos de salida: 0 listo (imprime el JSON) · 3 no aplica (desactivado, remoto distinto, fetch fallido o sin
clon fuera de una mesa: el motivo va en el JSON; la revisión sigue sin /code-review) · 4 hay mesa pero le falta
el repo: `agregar_a_mesa` trae la entrada para `MESA.json` y se clona con `mesa-clonar.ps1 -Fase clonar`.
"""
import argparse, json, re, subprocess, sys
from pathlib import Path
from urllib.parse import unquote

sys.path.insert(0, str(Path(__file__).parent))
import comun  # noqa: E402

# Un nombre de rama que empiece por «-» o traiga caracteres raros podría leerse como opción de git.
RAMA_VALIDA = re.compile(r"^(?!-)(?!.*\.\.)[A-Za-z0-9._/+@-]+$")


def nombre_repo_de_url(url):
    """Último segmento de la URL del remoto, sin `.git`: sirve para https (…/_git/repo) y ssh (…/proyecto/repo)."""
    url = (url or "").strip().rstrip("/\\")
    if url.lower().endswith(".git"):
        url = url[:-4]
    return unquote(re.split(r"[/:\\]", url)[-1]).lower() if url else ""


def buscar_mesa(inicio):
    """La carpeta con MESA.json: `inicio` o la primera hacia arriba. None si no hay mesa."""
    p = Path(inicio).resolve()
    for d in (p, *p.parents):
        if (d / "MESA.json").is_file():
            return d
    return None


def clon_en_mesa(mesa, repo):
    """(ruta del clon o None, entrada del manifiesto o None) para el repo dentro de la mesa."""
    texto = (mesa / "MESA.json").read_text(encoding="utf-8-sig")
    for r in json.loads(texto).get("repos") or []:
        if str(r.get("repo") or "").lower() == repo.lower() or str(r.get("carpeta") or "").lower() == repo.lower():
            return mesa / "repos" / (r.get("carpeta") or r.get("repo")), r
    return None, None


def limpiar_rama(rama):
    rama = (rama or "").strip()
    return rama[len("refs/heads/"):] if rama.startswith("refs/heads/") else rama


def git(clon, *args, timeout=180):
    return subprocess.run(["git", "-C", str(clon), *args], capture_output=True, text=True, encoding="utf-8",
                          errors="replace", timeout=timeout)


def preparar(pr, cfg, sin_fetch=False, mesa=None):
    cr = cfg.get("code_review") or {}
    repo, rama, destino = pr.get("repo") or "", limpiar_rama(pr.get("rama")), limpiar_rama(pr.get("destino"))
    remoto = cr.get("remoto") or "origin"
    r = {"aplica": False, "motivo": "", "repo": repo, "mesa": str(mesa) if mesa else None, "clon": None,
         "objetivo": None, "nivel": cr.get("nivel") or "high", "comando": None, "agregar_a_mesa": None}
    if not cr.get("activo", True):
        r["motivo"] = "code_review.activo está apagado en la configuración."
        return r
    clon = None
    if mesa:
        clon, _ = clon_en_mesa(mesa, repo)
        if clon is not None and not (clon / ".git").exists():
            clon = None
    clones = {str(k).lower(): v for k, v in (cr.get("clones") or {}).items()}
    if clon is None and clones.get(repo.lower()):
        clon = Path(clones[repo.lower()]).expanduser()
    if clon is None:
        if mesa:
            r["motivo"] = f"La mesa no tiene clonado «{repo}»: agrégalo a MESA.json y clónalo con mesa-clonar.ps1."
            r["agregar_a_mesa"] = {"carpeta": repo, "org": (cfg.get("azure_devops") or {}).get("organizacion"),
                                   "proyecto": pr.get("proyecto"), "repo": repo, "legacy": None,
                                   "ramaBase": None, "stack": None, "linea": None}
        else:
            r["motivo"] = f"No hay mesa (MESA.json) ni clon de «{repo}» en code_review.clones."
        return r
    r["clon"] = str(clon)
    if not (clon / ".git").exists():
        r["motivo"] = f"{clon} no es un clon de git."
        return r
    for nombre in (rama, destino, remoto):
        if not RAMA_VALIDA.match(nombre or ""):
            r["motivo"] = f"Nombre de rama o remoto no válido: «{nombre}»."
            return r
    url = git(clon, "remote", "get-url", remoto)
    if url.returncode != 0:
        r["motivo"] = f"El clon no tiene el remoto «{remoto}»."
        return r
    if nombre_repo_de_url(url.stdout) != repo.lower():
        r["motivo"] = f"El remoto «{remoto}» del clon apunta a «{nombre_repo_de_url(url.stdout)}», no a «{repo}»."
        return r
    if not sin_fetch:
        try:
            f = git(clon, "fetch", "--no-tags", remoto,
                    f"+refs/heads/{rama}:refs/remotes/{remoto}/{rama}",
                    f"+refs/heads/{destino}:refs/remotes/{remoto}/{destino}")
        except subprocess.TimeoutExpired:
            r["motivo"] = "git fetch tardó más de 3 minutos."
            return r
        if f.returncode != 0:
            r["motivo"] = "git fetch falló: " + (f.stderr.strip().splitlines() or ["sin detalle"])[-1]
            return r
    r.update(aplica=True, objetivo=f"{remoto}/{destino}...{remoto}/{rama}")
    r["comando"] = f"/code-review {r['nivel']} {r['objetivo']}"
    return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pr", required=True)
    ap.add_argument("--config")
    ap.add_argument("--mesa", help="carpeta de la mesa (por defecto: la del primer MESA.json hacia arriba)")
    ap.add_argument("--salida")
    ap.add_argument("--sin-fetch", action="store_true", help="solo valida el clon (pruebas)")
    a = ap.parse_args()
    mesa = buscar_mesa(a.mesa or Path.cwd())
    if a.mesa and not mesa:
        sys.exit(f"{a.mesa} no tiene MESA.json.")
    r = preparar(comun.leer_json(a.pr), comun.cargar_config(a.config), a.sin_fetch, mesa)
    if a.salida:
        comun.escribir_json(a.salida, r)
    print(json.dumps(r, ensure_ascii=False, indent=2))
    sys.exit(0 if r["aplica"] else 4 if r["agregar_a_mesa"] else 3)


if __name__ == "__main__":
    main()
