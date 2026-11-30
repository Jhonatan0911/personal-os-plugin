"""Prepara la pasada de /code-review (el revisor de bugs de Claude Code) sobre la rama del PR, en el clon local.

  python -I code_review.py --pr pr.json [--config fuentes.yaml] [--salida code_review.json] [--sin-fetch]

Resuelve el clon del repo en `revision_pr.code_review.clones`, comprueba que su remoto sea ese repo y trae
las ramas de origen y destino con `git fetch` (nunca checkout, nunca ejecuta nada del PR). Deja el objetivo
para /code-review: `<remoto>/<destino>...<remoto>/<rama>` (el diff contra la base común, igual que el PR).

Códigos de salida: 0 listo (imprime el JSON) · 3 no aplica (desactivado, sin clon, remoto distinto o fetch
fallido: el motivo va en el JSON; la revisión sigue sin /code-review) · 1 error de uso.
"""
import argparse, json, re, subprocess, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import comun  # noqa: E402

# Un nombre de rama que empiece por «-» o traiga caracteres raros podría leerse como opción de git.
RAMA_VALIDA = re.compile(r"^(?!-)(?!.*\.\.)[A-Za-z0-9._/+@-]+$")


def nombre_repo_de_url(url):
    """Último segmento de la URL del remoto, sin `.git`: sirve para https (…/_git/repo) y ssh (…/proyecto/repo)."""
    url = (url or "").strip().rstrip("/\\")
    if url.lower().endswith(".git"):
        url = url[:-4]
    return re.split(r"[/:\\]", url)[-1].lower() if url else ""


def limpiar_rama(rama):
    rama = (rama or "").strip()
    return rama[len("refs/heads/"):] if rama.startswith("refs/heads/") else rama


def git(clon, *args, timeout=180):
    return subprocess.run(["git", "-C", str(clon), *args], capture_output=True, text=True, encoding="utf-8",
                          errors="replace", timeout=timeout)


def preparar(pr, cfg, sin_fetch=False):
    cr = cfg.get("code_review") or {}
    repo, rama, destino = pr.get("repo") or "", limpiar_rama(pr.get("rama")), limpiar_rama(pr.get("destino"))
    remoto = cr.get("remoto") or "origin"
    r = {"aplica": False, "motivo": "", "repo": repo, "clon": None, "objetivo": None,
         "nivel": cr.get("nivel") or "high", "comando": None}
    if not cr.get("activo", True):
        r["motivo"] = "code_review.activo está apagado en la configuración."
        return r
    clones = {str(k).lower(): v for k, v in (cr.get("clones") or {}).items()}
    if not clones.get(repo.lower()):
        r["motivo"] = f"El repo «{repo}» no tiene clon en code_review.clones."
        return r
    clon = Path(clones[repo.lower()]).expanduser()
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
    ap.add_argument("--salida")
    ap.add_argument("--sin-fetch", action="store_true", help="solo valida el clon (pruebas)")
    a = ap.parse_args()
    r = preparar(comun.leer_json(a.pr), comun.cargar_config(a.config), a.sin_fetch)
    if a.salida:
        comun.escribir_json(a.salida, r)
    print(json.dumps(r, ensure_ascii=False, indent=2))
    sys.exit(0 if r["aplica"] else 3)


if __name__ == "__main__":
    main()
