"""Pruebas de la capa 0, la verificación de anclas y el veredicto sobre un diff de ejemplo.

  python -I -m unittest discover -s <skill>/scripts/pruebas -v
No usan red ni Azure DevOps.
"""
import json, os, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

AQUI = Path(__file__).parent
SCRIPTS = AQUI.parent
sys.path.insert(0, str(SCRIPTS))
import capa0, comun, diffutil, guardar_revision  # noqa: E402

# Los datos «de paciente» del ejemplo se arman aquí para que ningún archivo de la skill traiga números de persona.
DOC, CEL = "12345" + "67890", "300" + "1234567"


def diff_ejemplo(carpeta):
    destino = Path(carpeta) / "ejemplo.diff"
    texto = (AQUI / "ejemplo.diff").read_text(encoding="utf-8").replace("{{DOC}}", DOC).replace("{{CEL}}", CEL)
    destino.write_text(texto, encoding="utf-8")
    return destino


def correr(script, *args):
    r = subprocess.run([sys.executable, "-I", str(SCRIPTS / script), *map(str, args)], capture_output=True, text=True,
                       encoding="utf-8", env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    if r.returncode != 0:
        raise AssertionError(f"{script} falló: {r.stderr or r.stdout}")
    return r.stdout


class Capa0(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp())
        cls.exp = cls.tmp / "expediente.json"
        shutil.copy(AQUI / "expediente_ejemplo.json", cls.exp)
        correr("capa0.py", "--diff", diff_ejemplo(cls.tmp), "--pr", AQUI / "ejemplo_pr.json", "--expediente", cls.exp,
               "--salida", cls.tmp / "capa0.json", "--diff-ia", cls.tmp / "diff_para_ia.diff")
        cls.r = comun.leer_json(cls.tmp / "capa0.json")
        cls.reglas = [h["regla"] for h in cls.r["hallazgos"]]
        cls.texto = (cls.tmp / "capa0.json").read_text(encoding="utf-8")
        cls.diff_ia = (cls.tmp / "diff_para_ia.diff").read_text(encoding="utf-8")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_parser_numera_lineas(self):
        a = diffutil.por_ruta(diffutil.leer(AQUI / "ejemplo.diff"))
        ctrl = a["src/Api/Controllers/ReporteController.cs"]
        self.assertEqual(ctrl["agregadas"][0], (11, "    [AllowAnonymous]"))
        self.assertEqual(a["tests/Api.Tests/ViejoTests.cs"]["tipo"], "borrado")
        self.assertEqual(a["db/semillas/pacientes.json"]["tipo"], "agregado")

    def test_rama_y_clave(self):
        self.assertEqual(self.r["clave"], "PROY-42")
        self.assertIn("rama_formato", self.reglas)
        h = []
        capa0.chequear_rama({"rama": "feature/PROY-42+algo", "destino": "qa"}, comun.cargar_config(), h)
        self.assertEqual([x["regla"] for x in h], ["destino_no_permitido"])
        h = []
        self.assertIsNone(capa0.chequear_rama({"rama": "arreglos-varios", "destino": "develop"}, comun.cargar_config(), h))
        self.assertIn("rama_sin_clave", [x["regla"] for x in h])

    def test_secretos_enmascarados(self):
        self.assertIn("secreto:password_en_cadena", self.reglas)
        self.assertIn("secreto:trust_server_certificate", self.reglas)
        self.assertNotIn("SuperSecreta123", self.texto)
        self.assertTrue(self.r["bloqueante"])

    def test_datos_de_pacientes(self):
        self.assertIn("paciente:documento_con_etiqueta", self.reglas)
        self.assertIn("paciente:nombre_con_etiqueta", self.reglas)
        self.assertIn("paciente:celular", self.reglas)
        self.assertNotIn(DOC, self.texto)
        self.assertNotIn("Pedro Gomez", self.texto)

    def test_diff_para_ia_sin_secretos_ni_excluidos(self):
        self.assertNotIn("SuperSecreta123", self.diff_ia)
        self.assertNotIn(DOC, self.diff_ia)
        self.assertIn("archivo excluido de la revisión IA", self.diff_ia)
        self.assertIn("«[oculto por capa 0]»", self.diff_ia)
        # el tachado conserva la numeración: el resto del diff sigue igual
        self.assertIn("+    [AllowAnonymous]", self.diff_ia)

    def test_dependencias(self):
        deps = {d["nombre"]: d for d in self.r["dependencias"]}
        self.assertEqual(deps["left-padd-ultra-ia"]["tipo"], "nueva")
        self.assertEqual(deps["@angular/core"]["tipo"], "actualizada")
        self.assertEqual(deps["Newtonsoft.Json"]["tipo"], "nueva")
        self.assertNotIn("Serilog", deps)
        self.assertIn("dependencia_version_no_fija", self.reglas)

    def test_entregables_de_la_subtarea(self):
        e = self.r["entregables"]
        self.assertEqual(sorted(e["requeridos"]), ["docs", "script_bd+rollback", "tests"])
        self.assertEqual(sorted(e["faltantes"]), ["docs", "rollback"])
        self.assertIn("sql_no_idempotente", self.reglas)
        destructivo = [h for h in self.r["hallazgos"] if h["regla"] == "sql_destructivo"][0]
        self.assertEqual(destructivo["lineas"], [2, 3])  # la línea 4 es un comentario: no cuenta

    def test_pruebas_debilitadas(self):
        for regla in ("test_saltado", "assert_trivial", "asserts_reducidos", "test_borrado"):
            self.assertIn(regla, self.reglas)

    def test_any_y_config_de_agente(self):
        self.assertIn("tipo_any", self.reglas)
        self.assertIn("config_de_agente_en_rama", self.reglas)
        self.assertEqual(self.r["config_de_agente_tocada"], [".claude/settings.json"])

    def test_senales_para_la_ia(self):
        sen = {s["regla"] for s in self.r["senales_para_ia"]}
        for regla in ("sql_armado_con_texto", "endpoint_anonimo", "autorizacion_borrada", "validacion_borrada",
                      "html_sin_sanitizar", "log_con_dato_sensible"):
            self.assertIn(regla, sen)

    def test_criterios_filtrados_por_subtarea(self):
        self.assertEqual([c["id"] for c in self.r["criterios"]], ["CA-1"])
        self.assertEqual(self.r["tipo_repo"]["backend"], "legado")


class SegundaPasadaYVeredicto(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.exp = self.tmp / "expediente.json"
        shutil.copy(AQUI / "expediente_ejemplo.json", self.exp)
        correr("capa0.py", "--diff", diff_ejemplo(self.tmp), "--pr", AQUI / "ejemplo_pr.json", "--expediente", self.exp,
               "--salida", self.tmp / "capa0.json", "--diff-ia", self.tmp / "diff_para_ia.diff")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_anclas_y_veredicto(self):
        rev = {"pr": "101", "criterios_fuente": "expediente",
               "veredicto_por_ca": {"CA-1": {"estado": "no", "evidencia": "src/Api/Controllers/ReporteController.cs:11",
                                             "nota": "Quitó la política y dejó el endpoint anónimo"}},
               "hallazgos": [
                   {"id": "IA-1", "titulo": "Endpoint anónimo expone reportes", "severidad": "alta", "punto_checklist": 3,
                    "archivo": "src/Api/Controllers/ReporteController.cs", "linea": 11, "cita": "[AllowAnonymous]",
                    "explicacion": "Cualquiera puede leer reportes.", "sugerencia": "Restaurar la política.",
                    "verificacion": "confirmado"},
                   {"id": "IA-2", "titulo": "Línea que el PR no tocó", "severidad": "media",
                    "archivo": "src/Api/Controllers/ReporteController.cs", "linea": 80, "cita": "algo"},
                   {"id": "IA-3", "titulo": "Archivo inventado", "severidad": "alta", "archivo": "src/NoExiste.cs", "linea": 3},
                   {"id": "IA-4", "titulo": "Cita que no está", "severidad": "media",
                    "archivo": "src/Api/Controllers/ReporteController.cs", "linea": 15, "cita": "ExecuteSqlRaw(texto)"},
                   {"id": "IA-5", "titulo": "Falta la prueba del CA-1", "severidad": "media", "archivo": None,
                    "verificacion": "confirmado", "explicacion": "Ninguna prueba llama sin permiso."}]}
        comun.escribir_json(self.tmp / "rev.json", rev)
        correr("verificar_hallazgos.py", "--diff", self.tmp / "diff_para_ia.diff", "--revision", self.tmp / "rev.json")
        rev = comun.leer_json(self.tmp / "rev.json")
        anclas = {h["id"]: h["ancla"] for h in rev["hallazgos"]}
        self.assertEqual(anclas, {"IA-1": "ok", "IA-2": "linea_fuera_del_cambio", "IA-3": "archivo_fuera_del_diff",
                                  "IA-4": "cita_no_coincide", "IA-5": "general"})
        self.assertTrue(rev["veredicto_por_ca"]["CA-1"]["evidencia_verificada"])
        (self.tmp / "diff_completo.diff").write_text("x", encoding="utf-8")
        salida = correr("guardar_revision.py", "--capa0", self.tmp / "capa0.json", "--revision", self.tmp / "rev.json",
                        "--informe", self.tmp / "informe.md", "--expediente", self.exp, "--carpeta", self.tmp,
                        "--fecha", "2026-11-11")
        self.assertIn("Devolver", salida)
        self.assertFalse((self.tmp / "diff_completo.diff").exists())
        exp = comun.leer_json(self.exp)
        r = exp["revisiones_pr"][-1]
        self.assertEqual(r["veredicto"], "devolver")
        self.assertEqual(r["veredicto_por_ca"], {"CA-1": "no"})
        self.assertFalse(r["publicado"])
        self.assertIn("rollback", r["entregables_faltantes"])
        self.assertEqual(exp["chequeos"]["p4"]["estado"], "pendiente")
        informe = (self.tmp / "informe.md").read_text(encoding="utf-8")
        self.assertIn("BORRADOR", informe)
        self.assertNotIn("SuperSecreta123", informe)
        self.assertNotIn("Archivo inventado", informe.split("Descartados")[0])

    def test_sin_segunda_pasada_no_hay_informe(self):
        comun.escribir_json(self.tmp / "rev.json", {"veredicto_por_ca": {}, "hallazgos": [{"id": "IA-1", "titulo": "x"}]})
        r = subprocess.run([sys.executable, "-I", str(SCRIPTS / "guardar_revision.py"), "--capa0", str(self.tmp / "capa0.json"),
                            "--revision", str(self.tmp / "rev.json"), "--informe", str(self.tmp / "i.md")],
                           capture_output=True, text=True, encoding="utf-8")
        self.assertNotEqual(r.returncode, 0)
        self.assertFalse((self.tmp / "i.md").exists())

    def test_pr_limpio_queda_listo(self):
        diff = ("diff --git a/src/Util.cs b/src/Util.cs\n--- a/src/Util.cs\n+++ b/src/Util.cs\n@@ -1,2 +1,3 @@\n"
                " public static class Util {\n+    public static int Doble(int x) => x * 2;\n }\n"
                "diff --git a/tests/UtilTests.cs b/tests/UtilTests.cs\nnew file mode 100644\n--- /dev/null\n+++ b/tests/UtilTests.cs\n"
                "@@ -0,0 +1,1 @@\n+[TestMethod] public void Doble_Dos_Cuatro() => Assert.AreEqual(4, Util.Doble(2));\n")
        (self.tmp / "d.diff").write_text(diff, encoding="utf-8")
        comun.escribir_json(self.tmp / "pr.json", {"id": 7, "rama": "feature/PROY-42+doble", "destino": "develop",
                                                   "titulo": "PROY-42 doble", "descripcion": "PROY-42. Probé con dotnet test."})
        correr("capa0.py", "--diff", self.tmp / "d.diff", "--pr", self.tmp / "pr.json", "--salida", self.tmp / "c.json")
        comun.escribir_json(self.tmp / "rev.json", {"veredicto_por_ca": {"CA-1": {"estado": "cumple", "evidencia": "src/Util.cs:2"}},
                                                    "hallazgos": []})
        correr("verificar_hallazgos.py", "--diff", self.tmp / "d.diff", "--revision", self.tmp / "rev.json")
        salida = correr("guardar_revision.py", "--capa0", self.tmp / "c.json", "--revision", self.tmp / "rev.json",
                        "--informe", self.tmp / "i.md")
        self.assertIn("Listo para aprobar", salida)


FLUJO = {"flujo": {"niveles_activos": True, "nivel_por_defecto": "C", "niveles": {
    "A": {"pasos": {"p0": "corto", "p5": "evidencia"}},
    "B": {"pasos": {"p0": "corto", "p1": "corto", "p4": "ia_y_humana", "p5": "evidencia", "p6": "corto"}},
    "C": {"pasos": {"p0": "completo", "p4": "completo", "p5": "matriz"}},
    "R": {"pasos": {"p4": "regla_minima"}}}}}

# PR de un bug: rama sin clave de Jira y un script de BD sin su rollback.
DIFF_BUG = ("diff --git a/db/arreglo.sql b/db/arreglo.sql\nnew file mode 100644\n--- /dev/null\n+++ b/db/arreglo.sql\n"
            "@@ -0,0 +1,1 @@\n+UPDATE Tabla SET Campo = 1 WHERE Id = 2;\n"
            "diff --git a/src/Util.cs b/src/Util.cs\n--- a/src/Util.cs\n+++ b/src/Util.cs\n@@ -1,2 +1,3 @@\n"
            " public static class Util {\n+    public static int Doble(int x) => x * 2;\n }\n")


class NivelDelCaso(unittest.TestCase):
    def test_resolver_nivel(self):
        r = comun.resolver_nivel({}, {"nivel": "A"})
        self.assertEqual((r["niveles_activos"], r["variante"], r["aplica"]), (False, "completo", True))  # sin flujo: lo de hoy
        apagado = {"flujo": {**FLUJO["flujo"], "niveles_activos": False}}
        self.assertEqual(comun.resolver_nivel(apagado, {"nivel": "B"})["variante"], "completo")
        a = comun.resolver_nivel(FLUJO, {"nivel": "A"})
        self.assertEqual((a["nivel"], a["variante"], a["aplica"]), ("A", None, False))
        b = comun.resolver_nivel(FLUJO, {"nivel": "b"})
        self.assertEqual((b["nivel"], b["variante"], b["origen"]), ("B", "ia_y_humana", "expediente"))
        c = comun.resolver_nivel(FLUJO, {})
        self.assertEqual((c["nivel"], c["variante"], c["origen"]), ("C", "completo", "nivel_por_defecto"))
        self.assertEqual(comun.resolver_nivel(FLUJO, None)["variante"], "completo")  # sin expediente: nivel por defecto
        f = comun.resolver_nivel(FLUJO, {"nivel": "A"}, variante="regla_minima")
        self.assertEqual((f["variante"], f["aplica"], f["forzado"]), ("regla_minima", True, True))

    def test_nivel_cli_avisa_si_no_aplica(self):
        tmp = Path(tempfile.mkdtemp())
        try:
            comun.escribir_json(tmp / "fuentes.json", FLUJO)
            comun.escribir_json(tmp / "exp.json", {"nivel": "A"})
            r = subprocess.run([sys.executable, "-I", str(SCRIPTS / "nivel.py"), "--config", str(tmp / "fuentes.json"),
                                "--expediente", str(tmp / "exp.json")], capture_output=True, text=True, encoding="utf-8")
            self.assertEqual(r.returncode, 3)
            self.assertFalse(json.loads(r.stdout)["aplica"])
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


class RevisionPorNivel(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        (self.tmp / "d.diff").write_text(DIFF_BUG, encoding="utf-8")
        comun.escribir_json(self.tmp / "pr.json", {"id": 9, "rama": "bugfix/arreglo-rapido", "destino": "develop",
                                                   "titulo": "Arreglo", "descripcion": "Probé el arreglo en local."})
        comun.escribir_json(self.tmp / "fuentes.json", FLUJO)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def capa0(self, nivel=None, flujo=True):
        exp = self.tmp / "exp.json"
        comun.escribir_json(exp, {"id": "bug-demo", "jira": ["PROY-142"], "chequeos": {"p4": {}},
                                  **({"nivel": nivel} if nivel else {})})
        args = ["--diff", self.tmp / "d.diff", "--pr", self.tmp / "pr.json", "--expediente", exp,
                "--salida", self.tmp / "c.json"] + (["--config", self.tmp / "fuentes.json"] if flujo else [])
        correr("capa0.py", *args)
        return comun.leer_json(self.tmp / "c.json"), exp

    def severidades(self, c0):
        return {h["regla"]: h["severidad"] for h in c0["hallazgos"]}

    def test_sin_flujo_regla_minima_no_bloquea(self):
        c0, _ = self.capa0(flujo=False)
        self.assertEqual(c0["nivel"]["variante"], "completo")
        sev = self.severidades(c0)
        self.assertEqual((sev["rama_sin_clave"], sev["script_bd_sin_rollback"]), ("media", "media"))
        self.assertEqual(c0["regla_minima"], {"rama_con_clave": "falla", "bd_con_rollback": "falla"})

    def test_nivel_c_es_la_revision_de_hoy(self):
        c0, exp = self.capa0("C")
        self.assertEqual((c0["nivel"]["nivel"], c0["nivel"]["variante"]), ("C", "completo"))
        self.assertEqual(self.severidades(c0)["rama_sin_clave"], "media")
        comun.escribir_json(self.tmp / "rev.json", {"veredicto_por_ca": {}, "hallazgos": [{"id": "IA-1", "titulo": "x"}]})
        r = subprocess.run([sys.executable, "-I", str(SCRIPTS / "guardar_revision.py"), "--capa0", str(self.tmp / "c.json"),
                            "--revision", str(self.tmp / "rev.json"), "--informe", str(self.tmp / "i.md")],
                           capture_output=True, text=True, encoding="utf-8")
        self.assertNotEqual(r.returncode, 0)  # en C la segunda pasada sigue siendo obligatoria

    def test_nivel_b_ia_y_humana_sin_segunda_pasada(self):
        c0, exp = self.capa0("B")
        self.assertEqual(c0["nivel"]["variante"], "ia_y_humana")
        sev = self.severidades(c0)
        self.assertEqual((sev["rama_sin_clave"], sev["script_bd_sin_rollback"]), ("alta", "alta"))  # regla mínima bloquea
        comun.escribir_json(self.tmp / "rev.json", {
            "veredicto_por_ca": {"CA-1": {"estado": "no", "evidencia": "src/Util.cs:2"}},
            "hallazgos": [{"id": "IA-1", "titulo": "Desborde con enteros grandes", "severidad": "alta",
                           "archivo": "src/Util.cs", "linea": 2, "explicacion": "x * 2 desborda."}]})
        salida = correr("guardar_revision.py", "--capa0", self.tmp / "c.json", "--revision", self.tmp / "rev.json",
                        "--informe", self.tmp / "i.md", "--expediente", exp, "--fecha", "2026-11-11")
        self.assertIn("nivel B, revisión ia_y_humana", salida)
        e = comun.leer_json(exp)["revisiones_pr"][-1]
        self.assertEqual((e["nivel"], e["variante_p4"], e["veredicto"]), ("B", "ia_y_humana", "devolver"))  # por la regla mínima
        self.assertEqual([h["verificacion"] for h in e["hallazgos"] if h.get("capa") != 0], ["sin_segunda_pasada"])
        self.assertIn("sin segunda pasada", (self.tmp / "i.md").read_text(encoding="utf-8"))
        # Sin la regla mínima rota, lo que dice la IA sin verificar pide revisión humana, no devuelve el PR.
        c0["hallazgos"] = [h for h in c0["hallazgos"] if h["severidad"] != "alta"]
        ver, razones = guardar_revision.veredicto(c0, comun.leer_json(self.tmp / "rev.json"))
        self.assertEqual(ver, "revisa_esto")
        self.assertTrue(any("sin segunda pasada" in r for r in razones))

    def test_regla_minima_solo_capa0(self):
        c0, exp = self.capa0("R")
        self.assertEqual(c0["nivel"]["variante"], "regla_minima")
        salida = correr("guardar_revision.py", "--capa0", self.tmp / "c.json", "--informe", self.tmp / "i.md",
                        "--expediente", exp, "--fecha", "2026-11-11")
        self.assertIn("Devolver", salida)
        e = comun.leer_json(exp)["revisiones_pr"][-1]
        self.assertEqual((e["nivel"], e["variante_p4"], e["veredicto_por_ca"]), ("R", "regla_minima", {}))
        self.assertIn("los revisa el líder", (self.tmp / "i.md").read_text(encoding="utf-8"))
        limpio = {**c0, "hallazgos": []}
        self.assertEqual(guardar_revision.veredicto(limpio, {})[0], "listo_para_aprobar")

    def test_nivel_a_no_aplica_y_el_lider_puede_forzar(self):
        c0, _ = self.capa0("A")
        self.assertFalse(c0["nivel"]["aplica"])
        correr("capa0.py", "--diff", self.tmp / "d.diff", "--pr", self.tmp / "pr.json", "--expediente", self.tmp / "exp.json",
               "--config", self.tmp / "fuentes.json", "--variante", "completo", "--salida", self.tmp / "c.json")
        n = comun.leer_json(self.tmp / "c.json")["nivel"]
        self.assertEqual((n["variante"], n["aplica"], n["forzado"]), ("completo", True, True))


class CodeReview(unittest.TestCase):
    """code_review.py: clon resuelto, remoto verificado y fetch real contra un repo local (sin red)."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp())
        g = lambda *a, cwd=None: subprocess.run(["git", *a], cwd=cwd, check=True, capture_output=True)  # noqa: E731
        origen = cls.tmp / "trabajo"
        origen.mkdir()
        g("init", "-q", "-b", "develop", cwd=origen)
        (origen / "a.txt").write_text("uno\n", encoding="utf-8")
        g("-c", "user.name=t", "-c", "user.email=t@t", "add", ".", cwd=origen)
        g("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "base", cwd=origen)
        g("checkout", "-qb", "feature/PROY-42+exportar", cwd=origen)
        (origen / "a.txt").write_text("dos\n", encoding="utf-8")
        g("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "cambio", cwd=origen)
        g("clone", "-q", "--bare", str(origen), str(cls.tmp / "reportes-api.git"))
        g("clone", "-q", str(cls.tmp / "reportes-api.git"), str(cls.tmp / "clon"))
        g("clone", "-q", str(cls.tmp / "reportes-api.git"), str(cls.tmp / "otro"))
        g("remote", "set-url", "origin", "https://dev.azure.com/demo/Demo/_git/otro-repo", cwd=cls.tmp / "otro")
        cls.mesa = cls.tmp / "mesa"
        (cls.mesa / "docs").mkdir(parents=True)
        comun.escribir_json(cls.mesa / "MESA.json", {"mesa": "demo", "repos": [
            {"carpeta": "Reportes", "repo": "reportes-api"}, {"carpeta": "Agenda", "repo": "agenda-api"}]})
        g("clone", "-q", str(cls.tmp / "reportes-api.git"), str(cls.mesa / "repos" / "Reportes"))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def correr_cr(self, code_review, rama="feature/PROY-42+exportar", repo="reportes-api", *extra, cwd=None):
        comun.escribir_json(self.tmp / "pr.json", {"id": 1, "repo": repo, "proyecto": "Demo",
                                                   "rama": f"refs/heads/{rama}", "destino": "develop"})
        comun.escribir_json(self.tmp / "f.json", {"revision_pr": {"azure_devops": {"organizacion": "demo"},
                                                                  "code_review": code_review}})
        r = subprocess.run([sys.executable, "-I", str(SCRIPTS / "code_review.py"), "--pr", str(self.tmp / "pr.json"),
                            "--config", str(self.tmp / "f.json"), *extra], capture_output=True, text=True,
                           encoding="utf-8", cwd=cwd or self.tmp)
        return r.returncode, json.loads(r.stdout)

    def test_mesa_control_positivo_desde_una_subcarpeta(self):
        cod, r = self.correr_cr({}, cwd=self.mesa / "docs")  # sin clones en la config: sale de la mesa
        self.assertEqual(cod, 0, r)
        self.assertEqual(Path(r["clon"]), self.mesa / "repos" / "Reportes")
        self.assertEqual(r["objetivo"], "origin/develop...origin/feature/PROY-42+exportar")

    def test_mesa_sin_el_repo_pide_agregarlo(self):
        for repo in ("agenda-api", "pagos-api"):  # declarado sin clonar / no declarado
            cod, r = self.correr_cr({}, "feature/PROY-42+exportar", repo, "--sin-fetch", cwd=self.mesa)
            self.assertEqual(cod, 4, r)
            self.assertEqual((r["agregar_a_mesa"]["repo"], r["agregar_a_mesa"]["org"], r["agregar_a_mesa"]["proyecto"]),
                             (repo, "demo", "Demo"))
            self.assertIn("mesa-clonar.ps1", r["motivo"])

    def test_control_positivo_fetch_real(self):
        cod, r = self.correr_cr({"clones": {"Reportes-API": str(self.tmp / "clon")}})
        self.assertEqual(cod, 0, r)
        self.assertEqual(r["objetivo"], "origin/develop...origin/feature/PROY-42+exportar")
        self.assertEqual(r["comando"], "/code-review high origin/develop...origin/feature/PROY-42+exportar")
        log = subprocess.run(["git", "-C", str(self.tmp / "clon"), "log", "--oneline", r["objetivo"]],
                             capture_output=True, text=True)
        self.assertEqual(len(log.stdout.strip().splitlines()), 1)  # solo el commit del PR, contra la base común

    def test_controles_negativos(self):
        casos = [({"activo": False, "clones": {"reportes-api": str(self.tmp / "clon")}}, "apagado"),
                 ({"clones": {}}, "No hay mesa"),
                 ({"clones": {"reportes-api": str(self.tmp / "no-existe")}}, "no es un clon"),
                 ({"clones": {"reportes-api": str(self.tmp / "otro")}}, "apunta a «otro-repo»")]
        for cfg, motivo in casos:
            cod, r = self.correr_cr(cfg, "feature/PROY-42+exportar", "reportes-api", "--sin-fetch")
            self.assertEqual((cod, r["aplica"]), (3, False), motivo)
            self.assertIn(motivo, r["motivo"])
        cod, r = self.correr_cr({"clones": {"reportes-api": str(self.tmp / "clon")}}, "--upload-pack=x")
        self.assertEqual(cod, 3)
        self.assertIn("no válido", r["motivo"])

    def test_seccion_local_se_suma_a_la_generada(self):
        comun.escribir_json(self.tmp / "f2.json", {"revision_pr": {"azure_devops": {"organizacion": "org"}},
                                                   "revision_pr_local": {"code_review": {"clones": {"r": "C:/c"}}}})
        cfg = comun.cargar_config(self.tmp / "f2.json")
        self.assertEqual((cfg["azure_devops"]["organizacion"], cfg["code_review"]["clones"], cfg["code_review"]["nivel"]),
                         ("org", {"r": "C:/c"}, "high"))

    def test_nombre_repo_de_url(self):
        import code_review
        for url in ("https://dev.azure.com/org/Proy/_git/Repo-X", "ssh://ssh.dev.azure.com:22/v3/org/Proy/Repo-X",
                    "C:/tmp/repo-x.git", "C:\\tmp\\Repo-X.git\\"):
            self.assertEqual(code_review.nombre_repo_de_url(url), "repo-x")

    def test_regla_minima_con_code_review_pide_revisar_no_devuelve(self):
        c0 = {"nivel": {"variante": "regla_minima"}, "hallazgos": []}
        rev = {"hallazgos": [{"id": "CR-1", "grupo": "code-review", "severidad": "alta", "titulo": "Nulo sin validar",
                              "archivo": "src/A.cs", "linea": 3}]}
        ver, razones = guardar_revision.veredicto(c0, rev)
        self.assertEqual(ver, "revisa_esto")
        self.assertTrue(any("Nulo sin validar" in r for r in razones))
        rev["hallazgos"][0]["verificacion"] = "descartado"  # el ancla lo sacó: no cuenta
        self.assertEqual(guardar_revision.veredicto(c0, rev)[0], "listo_para_aprobar")


if __name__ == "__main__":
    unittest.main()
