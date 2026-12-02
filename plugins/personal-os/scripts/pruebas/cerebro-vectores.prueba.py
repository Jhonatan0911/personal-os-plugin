"""Prueba de cerebro-vectores.py: el cálculo liviano (Estatico) da el mismo vector que fastembed.

Corre con el Python del venv de embeddings (config.json → cerebro.embeddings.python). Si no está configurado o no
hay fastembed, se salta y lo dice (no es un fallo: la búsqueda por significado es opcional).
  <python-del-venv> -I cerebro-vectores.prueba.py
"""
import importlib.util, json, os, sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
AQUI = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("cv", AQUI.parent / "cerebro-vectores.py")
cv = importlib.util.module_from_spec(spec)
sys.argv = ["prueba"]
spec.loader.exec_module(cv)

emb = (cv.config().get("cerebro") or {}).get("embeddings") or {}
carpeta = emb.get("dir_modelo")
try:
    import numpy as np
    from fastembed import TextEmbedding
except Exception as e:
    print(f"SALTADA: falta numpy/fastembed en este Python ({e})."); sys.exit(0)
if not carpeta or not (Path(carpeta) / "model.safetensors").exists():
    print("SALTADA: no hay cerebro.embeddings.dir_modelo con un modelo estático."); sys.exit(0)

fallos = 0
def v(nombre, ok, detalle=""):
    global fallos
    fallos += 0 if ok else 1
    print(f"{'OK   ' if ok else 'FALLO'} {nombre}{'' if ok else ' · ' + str(detalle)}")

textos = ["hola mundo", "La salida de una persona del equipo y la reasignación de sus tareas", "",
          "reintentos del envío cuando el servicio del cliente no responde " * 40, "ñandú café PROY-123 ¿quién renunció?"]
a = list(cv.Estatico(carpeta).embed(textos))
b = list(TextEmbedding(emb.get("modelo") or cv.MODELO_POR_DEFECTO, specific_model_path=carpeta).embed(textos))
for t, x, y in zip(textos, a, b):
    if np.linalg.norm(y) == 0:
        v(f"vacío da vector cero: {t[:30]!r}", np.linalg.norm(x) == 0)
    else:
        c = float(np.dot(x, y) / (np.linalg.norm(x) * np.linalg.norm(y)))
        v(f"igual a fastembed (coseno {c:.6f}): {t[:30]!r}", c > 0.99999, c)
# Reparación del doble codificado (4.16.0/4.17.0): repara lo dañado y no toca lo sano.
dañado = "¿Qué pasó?".encode("utf-8").decode("cp1252")
v("reparar: el doble codificado vuelve a «¿Qué pasó?»", cv.reparar(dañado) == ("¿Qué pasó?", True), cv.reparar(dañado))
v("control: un texto sano con tildes no se toca", cv.reparar("Año, acción, ñandú") == ("Año, acción, ñandú", False))
# Control negativo (CO-030): dos textos distintos NO dan el mismo vector.
v("control: textos distintos dan vectores distintos", float(np.dot(a[0], a[1])) < 0.99)
print(f"\n{'Los controles pasan.' if not fallos else f'{fallos} FALLO(S).'}")
sys.exit(1 if fallos else 0)
