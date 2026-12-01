import sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from carriles import tecnicos, texto_visible, documento, Texto  # noqa: E402

SPEC = {
    "titulo": "Prueba", "etiqueta": {"interno": "PROY-1 · prueba", "cliente": "Prueba"}, "fecha": "hoy",
    "paginas": [{
        "tipo": "carriles", "titulo": "Flujo", "subtitulo": "",
        "carriles": [{"id": "a", "titulo": "Paciente", "icono": "persona", "color": "#0E9F9A"},
                     {"id": "b", "titulo": "Bases de datos", "icono": "bd", "color": "#55657F",
                      "sub": {"interno": "SQL Server · db_Prueba", "cliente": "Base de citas"}}],
        "nodos": [{"id": "n1", "carril": "a", "col": 1, "texto": "Llega", "tipo": "inicio"},
                  {"id": "n2", "carril": "b", "col": 2, "tipo": "bd",
                   "texto": {"interno": "Cola\nAgd_Cola · ACT", "cliente": "Cola de envío"}},
                  {"id": "n3", "carril": "b", "col": 4, "tipo": "param",
                   "texto": {"interno": "TiposError", "cliente": None}}],
        "flechas": [{"de": "n1.r", "a": "n2.t", "ruta": "hv"}, {"de": "n3.t", "a": "n2.r", "color": "param"}],
    }],
}


class Tecnicos(unittest.TestCase):
    def test_controles_positivos(self):
        for t in ["Rtr_Compensar_Reenvio", "db_Everest2.0", "TiposError", "ReintentoCompensar", "WSComric",
                  "estado ACT", "appsettings.json", "lee los logs", "Mongo · everestHC", "SQL Server", "VIVACO-2625"]:
            self.assertTrue(tecnicos(t), f"debió marcar: {t}")

    def test_controles_negativos(self):
        for t in ["El profesional guarda la historia clínica", "Compensar recibe el registro ambulatorio",
                  "Base de historias clínicas", "Cada 5 minutos, todo el día", "Página 1 de 3", "Everest Intelligent",
                  "¿Lo registró?", "Paso del proceso", ""]:
            self.assertEqual(tecnicos(t), [], f"no debió marcar: {t}")

    def test_permitidos_y_prohibidos(self):
        self.assertEqual(tecnicos("estado ACT", permitidos=["ACT"]), [])
        self.assertTrue(tecnicos("la cola interna", prohibidos=["cola interna"]))

    def test_texto_visible_ignora_estilos(self):
        self.assertEqual(tecnicos(texto_visible("<style>.flujo{stroke-dasharray:8}</style><p>Hola</p>")), [])


class Documento(unittest.TestCase):
    def test_cliente_sin_tecnicos_e_interno_con_ellos(self):
        cli, n = documento(SPEC, "cliente", "", "#0A1A4F", "Org")
        inter, _ = documento(SPEC, "interno", "", "#0A1A4F", "Org")
        self.assertEqual(n, 1)
        self.assertEqual(tecnicos(texto_visible(cli)), [])
        self.assertTrue(tecnicos(texto_visible(inter)))
        self.assertNotIn("TiposError", cli)          # nodo con cliente: null no sale

    def test_columna_solo_interna_no_borra_filas(self):
        spec = {"titulo": "t", "paginas": [{"tipo": "bloques", "titulo": "t", "secciones": [{"titulo": "Ajustes", "tabla": {
            "columnas": [{"interno": "Parámetro", "cliente": None}, "Qué controla"],
            "filas": [[{"interno": "IntervaloMinutos", "cliente": None}, "Cada cuánto corre"],
                      ["x", {"interno": "solo interno", "cliente": None}]]}}]}]}
        cli, _ = documento(spec, "cliente", "", "#000", "")
        self.assertIn("Cada cuánto corre", cli)
        self.assertNotIn("IntervaloMinutos", cli)
        self.assertNotIn("solo interno", cli)

    def test_texto(self):
        self.assertEqual(Texto("cliente")({"interno": "a", "cliente": "b"}), "b")
        self.assertIsNone(Texto("cliente")({"interno": "a", "cliente": None}))
        self.assertEqual(Texto("interno")("igual"), "igual")


if __name__ == "__main__":
    unittest.main()
