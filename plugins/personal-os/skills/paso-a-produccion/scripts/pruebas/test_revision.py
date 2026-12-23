"""El cierre obligatorio: manifiesto, pruebas del commit que sube y revisión adversarial en rondas."""
import json, subprocess, sys, tempfile, unittest
from pathlib import Path

AQUI = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AQUI))
import revision  # noqa: E402

PAQUETE = AQUI / "paquete.py"
CFG = {"paso_produccion": {
    "entregables": [{"id": "pruebas-unitarias", "nombre": "Pruebas unitarias", "archivos": ["pruebas-unitarias.*"],
                     "requiere": {"evidencia": ["pruebas-unitarias-*"], "commit_del_manifiesto": True}}],
    "aprobaciones": [],
    "revision": {"min_rondas": 6, "rondas_limpias": 2},
}}


def correr_paquete(tmp, carpeta):
    cfg = tmp / "fuentes.json"
    cfg.write_text(json.dumps(CFG), encoding="utf-8")
    exp = tmp / "requerimientos" / "demo" / "expediente.json"
    exp.parent.mkdir(parents=True, exist_ok=True)
    exp.write_text(json.dumps({"id": "demo"}), encoding="utf-8")
    r = subprocess.run([sys.executable, "-I", str(PAQUETE), "--expediente", str(exp), "--config", str(cfg),
                        "--carpeta", str(carpeta)], capture_output=True, text=True, encoding="utf-8")
    return r.returncode, json.loads((carpeta / "paquete.json").read_text(encoding="utf-8"))


def fila(res, i):
    return next(f for f in res["filas"] if f["id"] == i)


class CierreTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.p = self.tmp / "paquete"
        (self.p / "evidencias").mkdir(parents=True)
        (self.p / "sql").mkdir()
        (self.p / "sql" / "01-publicacion.sql").write_text("select 1", encoding="utf-8")
        (self.p / "evidencias" / "produccion-actual.md").write_text("bundle de hoy", encoding="utf-8")
        (self.p / "pruebas-unitarias.md").write_text("67/67 en abc1234", encoding="utf-8")
        (self.p / "evidencias" / "pruebas-unitarias-api-abc1234.log").write_text("ok", encoding="utf-8")
        self.man = {"repos": [{"repo": "api", "commit": "abc1234def", "produccion": {"evidencia": "evidencias/produccion-actual.md"},
                               "artefacto": {"publica": "sha-1", "probado": "sha-1"}}],
                    "scripts_bd": ["sql/01-publicacion.sql"]}
        self._man()

    def _man(self):
        (self.p / "despliegue.json").write_text(json.dumps(self.man), encoding="utf-8")

    def _ronda(self, hallazgos=()):
        with self.assertRaises(SystemExit) if False else _Nada():
            revision.preparar(self.p, {})
        n = len(revision.rondas(self.p))
        meta = revision.rondas(self.p)[-1][1]
        (self.p / "revision" / f"ronda-{n:02d}" / "hallazgos.json").write_text(json.dumps({
            "ronda": n, "lente": meta["lente"], "huella": meta["huella"], "veredicto": "x",
            "hallazgos": list(hallazgos)}), encoding="utf-8")

    def _disponer(self, **d):
        f = self.p / "revision" / "disposicion.json"
        actual = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
        actual.update(d)
        f.write_text(json.dumps(actual), encoding="utf-8")

    def test_sin_rondas_no_hay_cierre(self):
        rc, res = correr_paquete(self.tmp, self.p)
        self.assertEqual(rc, 1)
        self.assertEqual(fila(res, "revision")["estado"], "incompleto")
        self.assertEqual(fila(res, "manifiesto")["estado"], "listo")

    def test_seis_rondas_y_dos_limpias_cierran(self):
        self._ronda([{"id": "R01-01", "severidad": "bloqueante"}])
        self._disponer(**{"R01-01": {"estado": "corregido", "detalle": "x", "evidencia": "tecnica.md"}})
        for _ in range(5):
            self._ronda()
        ok, motivos, filas = revision.estado(self.p, {})
        self.assertTrue(ok, motivos)
        rc, res = correr_paquete(self.tmp, self.p)
        self.assertEqual(rc, 0, res)

    def test_cinco_rondas_no_bastan(self):
        for _ in range(5):
            self._ronda()
        ok, motivos, _ = revision.estado(self.p, {})
        self.assertFalse(ok)
        self.assertTrue(any("al menos 6" in m for m in motivos))

    def test_cambio_despues_de_revisar_exige_otra_ronda(self):
        for _ in range(6):
            self._ronda()
        (self.p / "pruebas-unitarias.md").write_text("67/67 en abc1234, retocado", encoding="utf-8")
        ok, motivos, _ = revision.estado(self.p, {})
        self.assertFalse(ok)
        self.assertTrue(any("cambió" in m for m in motivos))

    def test_hallazgo_sin_disposicion_bloquea_y_no_deja_preparar(self):
        self._ronda([{"id": "R01-01", "severidad": "mayor"}])
        with self.assertRaises(SystemExit):
            revision.preparar(self.p, {})

    def test_bloqueante_no_se_acepta_como_riesgo(self):
        self._ronda([{"id": "R01-01", "severidad": "bloqueante"}])
        self._disponer(**{"R01-01": {"estado": "riesgo_aceptado", "acepta": "alguien"}})
        _, motivos, _ = revision.estado(self.p, {})
        self.assertTrue(any("no se acepta como riesgo" in m for m in motivos))

    def test_ultima_ronda_con_mayor_no_cierra(self):
        for _ in range(5):
            self._ronda()
        self._ronda([{"id": "R06-01", "severidad": "mayor"}])
        self._disponer(**{"R06-01": {"estado": "refutado", "detalle": "x", "evidencia": "evidencias/a.md"}})
        ok, motivos, _ = revision.estado(self.p, {})
        self.assertFalse(ok)

    def test_pruebas_de_un_commit_viejo(self):
        self.man["repos"][0]["commit"] = "fff9999aaa"
        self._man()
        _, res = correr_paquete(self.tmp, self.p)
        f = fila(res, "pruebas-unitarias")
        self.assertEqual(f["estado"], "incompleto")
        self.assertTrue(any("fff9999" in m for m in f["motivos"]))

    def test_artefacto_probado_distinto_del_publicado(self):
        self.man["repos"][0]["artefacto"] = {"publica": "main.aaa.js", "probado": "main.bbb.js"}
        self._man()
        _, res = correr_paquete(self.tmp, self.p)
        self.assertTrue(any("no es el que se publica" in m for m in fila(res, "manifiesto")["motivos"]))

    def test_script_en_el_paquete_sin_listar(self):
        (self.p / "sql" / "02-otro.sql").write_text("select 2", encoding="utf-8")
        _, res = correr_paquete(self.tmp, self.p)
        self.assertTrue(any("02-otro.sql" in m for m in fila(res, "manifiesto")["motivos"]))

    def test_sin_manifiesto(self):
        (self.p / "despliegue.json").unlink()
        _, res = correr_paquete(self.tmp, self.p)
        self.assertEqual(fila(res, "manifiesto")["estado"], "incompleto")

    def test_pdf_anterior_a_su_fuente(self):
        import os, time
        pdf = self.p / "tecnica.pdf"
        pdf.write_bytes(b"%PDF")
        md = self.p / "tecnica.md"
        md.write_text("x", encoding="utf-8")
        os.utime(pdf, (time.time() - 100, time.time() - 100))
        _, res = correr_paquete(self.tmp, self.p)
        self.assertEqual(fila(res, "pdf-al-dia")["estado"], "incompleto")

    def test_el_encargo_no_lleva_conclusiones_y_rota_lentes(self):
        self._ronda()
        self._ronda()
        e1 = (self.p / "revision" / "ronda-01" / "encargo.md").read_text(encoding="utf-8")
        e2 = (self.p / "revision" / "ronda-02" / "encargo.md").read_text(encoding="utf-8")
        self.assertIn("No tienes contexto previo", e1)
        self.assertIn("Afirmaciones contra evidencia", e1)
        self.assertIn("Documentos contra el código", e2)


class _Nada:
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


if __name__ == "__main__":
    unittest.main()
