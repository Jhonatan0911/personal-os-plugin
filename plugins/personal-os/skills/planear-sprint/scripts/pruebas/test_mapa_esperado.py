import sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mapa_esperado import rechazos, ARCHIFY  # noqa: E402

BUENO = {"schema_version": 1, "diagram_type": "architecture", "meta": {"title": "t", "output": "m.html"},
         "components": [{"id": "a", "type": "backend", "label": "API"}], "connections": []}


class Rechazos(unittest.TestCase):
    def test_control_negativo_spec_limpio(self):
        self.assertEqual(rechazos(BUENO), [])

    def test_controles_positivos(self):
        casos = [
            dict(BUENO, meta={"title": "t", "repository": {"url": "https://x"}}),
            dict(BUENO, components=[{"id": "a", "type": "backend", "label": "A", "brand": {"url": "https://logo", "sha256": "0"}}]),
            dict(BUENO, components=[{"id": "a", "type": "backend", "label": "A", "sources": [{"path": "src/a.cs"}]}]),
            dict(BUENO, diagram_type="explainer"),
        ]
        for c in casos:
            self.assertTrue(rechazos(c), f"debió rechazar: {c}")

    def test_brand_sin_url_se_permite(self):
        self.assertEqual(rechazos(dict(BUENO, components=[{"id": "a", "type": "backend", "label": "A", "brand": {"name": "x"}}])), [])

    def test_fork_presente_y_sin_partes_quitadas(self):
        raiz = ARCHIFY.parent.parent
        self.assertTrue(ARCHIFY.is_file())
        self.assertFalse((raiz / "modules").exists(), "el fork no debe traer el análisis de código")
        self.assertFalse((raiz / "pr").exists(), "el fork no debe traer la subida de imágenes a PR")
        self.assertFalse((raiz / "SKILL.md").exists(), "el SKILL.md de Archify no debe registrarse como skill")
        self.assertIn("PERSONAL OS (fork)", (raiz / "bin" / "delivery-update.mjs").read_text(encoding="utf-8"))
        self.assertIn("PERSONAL OS (fork)", (raiz / "bin" / "update-notice.mjs").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
