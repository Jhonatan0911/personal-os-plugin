"""Personal OS — VECTORES DEL CEREBRO (plan «Cerebro real», fase 2: búsqueda por significado).

La búsqueda por palabra exacta no encuentra nada que se haya escrito con otras palabras («renunció» no lleva a
«la salida de una persona del equipo»). Este script trocea las notas que ya indexa el grafo (cerebro-grafo.js, tabla `notas` de
<os-home>/cerebro.db), calcula el embedding de cada trozo con un modelo local en CPU (fastembed / ONNX, sin
servidor ni API) y lo guarda en la misma base (tabla `trozos`). Buscar = embeber la pregunta y ordenar las notas
por la similitud de su mejor trozo (coseno, fuerza bruta: unos miles de vectores tardan milisegundos).

Corre con el Python de su propio venv (config.json → cerebro.embeddings.python), no con el del sistema:
  <python-del-venv> -I cerebro-vectores.py --indexar            # incremental: solo las notas cuya huella cambió
  <python-del-venv> -I cerebro-vectores.py --indexar --completo # desde cero (al cambiar de modelo)
  <python-del-venv> -I cerebro-vectores.py --buscar "<pregunta>" [--tope 10] [--json]
  <python-del-venv> -I cerebro-vectores.py --estado
Configuración: config.json → cerebro.embeddings = { python, modelo }. Sin ella el OS sigue con la búsqueda exacta.
"""
import argparse, json, os, re, sqlite3, sys, time
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
OS_HOME = Path(os.environ.get("PERSONAL_OS_HOME") or Path.home() / ".claude" / "personal-os")
DB = OS_HOME / "cerebro.db"
# Elegido midiendo (01/12/2026, 30 preguntas reales, CPU sin GPU): potion (embeddings estáticos) acertó más que
# MiniLM (top 5: 14 contra 12; sinónimos 6/12 contra 4/12), indexó 896 notas en 23 s contra 692 s y usa menos RAM.
MODELO_POR_DEFECTO = "minishlab/potion-multilingual-128M"


def config():
    try:
        return json.loads((OS_HOME / "config.json").read_text(encoding="utf-8-sig"))
    except Exception:
        return {}


def modelo_cfg():
    return ((config().get("cerebro") or {}).get("embeddings") or {}).get("modelo") or MODELO_POR_DEFECTO


def trozos(texto, tope=900):
    """Partes de ~900 caracteres por encabezado o párrafo; el frontmatter no se embebe."""
    texto = re.sub(r"^﻿?---\r?\n.*?\r?\n---\r?\n", "", texto, flags=re.S)
    partes, actual = [], ""
    for bloque in re.split(r"\n(?=#)|\n\s*\n", texto):
        b = bloque.strip()
        if not b:
            continue
        if len(actual) + len(b) > tope and actual:
            partes.append(actual)
            actual = ""
        actual = (actual + "\n" + b).strip()
        while len(actual) > tope * 1.5:
            partes.append(actual[:tope])
            actual = actual[tope:]
    if actual:
        partes.append(actual)
    return partes


def abrir():
    if not DB.exists():
        sys.exit("No existe cerebro.db: corre primero cerebro-grafo.js (las notas salen del grafo).")
    db = sqlite3.connect(DB)
    db.execute("""CREATE TABLE IF NOT EXISTS trozos (ruta TEXT, n INTEGER, huella TEXT, modelo TEXT, texto TEXT,
                  vector BLOB, PRIMARY KEY (ruta, n))""")
    db.execute("CREATE INDEX IF NOT EXISTS trozos_ruta ON trozos(ruta)")
    return db


class Estatico:
    """Embedding de un modelo estático (model2vec, como potion) sin fastembed: el mismo cálculo que su
    StaticTextEmbedding (tokenizar sin tokens especiales hasta 512, quitar el token desconocido, sumar las filas
    de la tabla con su mapeo y pesos, normalizar), con la tabla en mmap. Importar fastembed y cargar el modelo
    tomaba 7-12 s por consulta en un equipo con antivirus; esto, menos de 1 s, y solo ocupa las filas que toca."""

    def __init__(self, carpeta):
        import numpy as np
        from tokenizers import Tokenizer
        self.np = np
        carpeta = Path(carpeta)
        self.tabla = self._safetensors(carpeta / "model.safetensors")
        self.emb = self.tabla["embeddings"]
        self.pesos = self.tabla.get("weights")
        self.mapa = self.tabla.get("mapping")
        self.tok = Tokenizer.from_file(str(carpeta / "tokenizer.json"))
        self.tok.enable_truncation(max_length=512)
        self.tok.no_padding()
        # El id del token desconocido se saca una vez del tokenizer.json (17 MB, ~1 s de leer) y queda al lado.
        cache = carpeta / "unk.json"
        try:
            self.unk = json.loads(cache.read_text(encoding="utf-8"))["unk"]
        except Exception:
            modelo = json.loads((carpeta / "tokenizer.json").read_text(encoding="utf-8"))["model"]
            self.unk = modelo.get("unk_id") if modelo.get("type") == "Unigram" else (modelo.get("vocab") or {}).get(modelo.get("unk_token"))
            try:
                cache.write_text(json.dumps({"unk": self.unk}), encoding="utf-8")
            except Exception:
                pass

    def _safetensors(self, ruta):
        np = self.np
        tipos = {"F64": "<f8", "F32": "<f4", "F16": "<f2", "I64": "<i8", "I32": "<i4", "I16": "<i2", "I8": "i1", "U8": "u1"}
        with open(ruta, "rb") as f:
            n = int.from_bytes(f.read(8), "little")
            cab = json.loads(f.read(n))
        cab.pop("__metadata__", None)
        out = {}
        for nombre, info in cab.items():
            a, b = info["data_offsets"]
            forma = tuple(info["shape"])
            if info["dtype"] == "BF16":
                crudo = np.memmap(ruta, dtype="<u2", mode="r", offset=8 + n + a, shape=forma)
                out[nombre] = (crudo.astype(np.uint32) << 16).view(np.float32)
            else:
                out[nombre] = np.memmap(ruta, dtype=tipos[info["dtype"]], mode="r", offset=8 + n + a, shape=forma)
        return out

    def embed(self, textos, batch_size=None):
        np = self.np
        for t in textos:
            ids = np.array(self.tok.encode(t, add_special_tokens=False).ids, dtype=np.int64)
            if self.unk is not None:
                ids = ids[ids != self.unk]
            if not ids.size:
                yield np.zeros(self.emb.shape[1], dtype=np.float32)
                continue
            filas = ids if self.mapa is None else np.asarray(self.mapa[ids])
            v = np.asarray(self.emb[filas], dtype=np.float32)
            if self.pesos is not None:
                v = v * np.asarray(self.pesos[ids], dtype=np.float32)[:, None]
            s = v.sum(axis=0)
            yield s / (np.linalg.norm(s) + 1e-12)


def cargar_modelo(nombre):
    """El modelo estático desde su carpeta local (config.json → cerebro.embeddings.dir_modelo) sin fastembed; si no
    hay carpeta, fastembed (lo descarga la primera vez). Liviano: el equipo tiene poca RAM libre."""
    carpeta = ((config().get("cerebro") or {}).get("embeddings") or {}).get("dir_modelo")
    if carpeta and (Path(carpeta) / "model.safetensors").exists():
        return Estatico(carpeta)
    from fastembed import TextEmbedding
    return TextEmbedding(nombre, mmap=True)


def indexar(completo=False):
    import numpy as np
    t0 = time.time()
    db = abrir()
    modelo = modelo_cfg()
    if completo:
        db.execute("DELETE FROM trozos")
    notas = dict(db.execute("SELECT ruta, huella FROM notas").fetchall())
    hechas = dict(db.execute("SELECT ruta, huella || '|' || modelo FROM trozos WHERE n = 0").fetchall())
    pendientes = [r for r, h in notas.items() if hechas.get(r) != f"{h}|{modelo}"]
    borradas = [r for r in hechas if r not in notas]
    for r in borradas:
        db.execute("DELETE FROM trozos WHERE ruta = ?", (r,))
    filas = []
    for r in pendientes:
        try:
            t = Path(r).read_text(encoding="utf-8")
        except Exception:
            continue
        titulo = Path(r).stem
        for i, tz in enumerate(trozos(t) or [titulo]):
            filas.append((r, i, notas[r], f"{titulo}\n{tz}"))
    if filas:
        m = cargar_modelo(modelo)
        vecs = m.embed([f[3] for f in filas], batch_size=8)
        for r in {f[0] for f in filas}:
            db.execute("DELETE FROM trozos WHERE ruta = ?", (r,))
        for (r, i, h, tx), v in zip(filas, vecs):
            v = np.asarray(v, dtype=np.float32)
            v /= (np.linalg.norm(v) + 1e-9)
            db.execute("INSERT INTO trozos VALUES (?,?,?,?,?,?)", (r, i, h, modelo, tx, v.tobytes()))
    db.execute("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)")
    db.execute("INSERT OR REPLACE INTO meta VALUES ('vectores_actualizado', ?)", (time.strftime("%Y-%m-%dT%H:%M:%S"),))
    db.execute("INSERT OR REPLACE INTO meta VALUES ('vectores_modelo', ?)", (modelo,))
    db.commit()
    total = db.execute("SELECT COUNT(*) FROM trozos").fetchone()[0]
    print(f"Vectores ({modelo.split('/')[-1]}): {len(pendientes)} nota(s) reindexadas, {len(filas)} trozos nuevos, "
          f"{len(borradas)} borradas · {total} trozos en total · {time.time() - t0:.1f} s")


def buscar(pregunta, tope=10):
    import numpy as np
    db = abrir()
    modelo = modelo_cfg()
    filas = db.execute("SELECT ruta, texto, vector FROM trozos WHERE modelo = ?", (modelo,)).fetchall()
    if not filas:
        return {"modelo": modelo, "resultados": [], "aviso": "sin vectores: corre --indexar"}
    D = np.frombuffer(b"".join(f[2] for f in filas), dtype=np.float32).reshape(len(filas), -1)
    q = np.asarray(next(iter(cargar_modelo(modelo).embed([pregunta]))), dtype=np.float32)
    q /= (np.linalg.norm(q) + 1e-9)
    sim = D @ q
    mejor = {}
    for i in np.argsort(-sim):
        r = filas[i][0]
        if r not in mejor:
            mejor[r] = {"ruta": r, "similitud": round(float(sim[i]), 3),
                        "fragmento": re.sub(r"\s+", " ", filas[i][1].split("\n", 1)[-1])[:180]}
        if len(mejor) >= tope:
            break
    return {"modelo": modelo, "resultados": list(mejor.values())}


def estado():
    db = abrir()
    n = db.execute("SELECT COUNT(DISTINCT ruta), COUNT(*) FROM trozos").fetchone()
    meta = dict(db.execute("SELECT k, v FROM meta WHERE k LIKE 'vectores_%'").fetchall()) if db.execute(
        "SELECT name FROM sqlite_master WHERE name='meta'").fetchone() else {}
    print(f"{n[0]} notas · {n[1]} trozos · modelo {meta.get('vectores_modelo', '-')} · actualizado {meta.get('vectores_actualizado', 'nunca')}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--indexar", action="store_true")
    ap.add_argument("--completo", action="store_true")
    ap.add_argument("--buscar")
    ap.add_argument("--tope", type=int, default=10)
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--estado", action="store_true")
    a = ap.parse_args()
    if a.indexar:
        indexar(a.completo)
    elif a.buscar:
        r = buscar(a.buscar, a.tope)
        if a.json:
            print(json.dumps(r, ensure_ascii=False))
        else:
            for x in r["resultados"]:
                print(f"  {x['ruta']}  ({x['similitud']})\n    {x['fragmento']}")
    else:
        estado()
