"""Personal OS — PUENTE A POSTGRES del motor «supabase» del cerebro (plan 5.0, fase 2).

Lo llama lib/cerebro-motores.js, una operación por proceso: la operación va en --op, sus datos por stdin (JSON) y la
respuesta sale por stdout (JSON). Corre con el Python de su propio venv (config.json → cerebro.nube.python), que solo
trae psycopg; nada se instala en el Python del sistema.

La cadena de conexión se lee AQUÍ del almacén de credenciales del sistema (lib/credenciales.py, cuenta
`cerebro-supabase-pg` o la que diga la conexión registrada); nunca pasa por argumentos, por el entorno ni por la salida.
Los mensajes de error se limpian de cualquier cosa que parezca una cadena de conexión.

Operaciones: inicializar, borrar_esquema (solo esquemas de prueba), estado, meta, guardar, cambios, huellas,
buscar_vector, buscar_palabra, dispositivo, crudo (para la prueba: el contenido tal cual quedó en la base),
permisos (para la prueba: RLS y grants), ping.
Todas las consultas van parametrizadas; el nombre del esquema se valida contra una lista cerrada de formas.
"""
import json
import os
import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI / "lib"))

RE_ESQUEMA = re.compile(r"^cerebro(_[a-z0-9_]{1,40})?$")
RE_PRUEBA = re.compile(r"^cerebro_prueba(_[a-z0-9]{1,30})?$")
SQL_ESQUEMA = AQUI / "cerebro-nube-esquema.sql"
SQL_ROLLBACK = AQUI / "cerebro-nube-esquema.rollback.sql"
SQL_MOVIL = AQUI / "cerebro-movil-esquema.sql"            # buzón del celular (4.29.0), misma transacción
SQL_MOVIL_ROLLBACK = AQUI / "cerebro-movil-esquema.rollback.sql"


class Error(Exception):
    pass


def limpiar(msg):
    """Quita de un mensaje cualquier cosa que parezca una cadena de conexión o una contraseña."""
    s = str(msg)
    s = re.sub(r"postgres(?:ql)?://\S+", "postgres://***", s, flags=re.I)
    s = re.sub(r"(password|pwd)\s*=\s*\S+", r"\1=***", s, flags=re.I)
    s = re.sub(r"\bpostgres\.[a-z0-9]{10,}\b", "postgres.***", s, flags=re.I)   # usuario del pooler: trae el proyecto
    s = re.sub(r"\b[a-z0-9]{20}\.supabase\.co\b", "***.supabase.co", s, flags=re.I)
    return s[:600]


def esquema_valido(e):
    e = str(e or "")
    if not RE_ESQUEMA.match(e):
        raise Error(f"nombre de esquema no permitido: {e!r} (debe ser cerebro o cerebro_<minúsculas, dígitos o _>)")
    return e


def conectar(datos):
    import psycopg
    import credenciales
    cuenta = datos.get("credencial") or "cerebro-supabase-pg"
    try:
        dsn = credenciales.leer(cuenta)
    except credenciales.NoExiste:
        raise Error(f"no hay cadena de conexión en el almacén de credenciales (cuenta {cuenta})")
    except OSError:
        raise Error("no se pudo leer el almacén de credenciales del sistema")
    try:
        # El secreto pudo guardarse desde PowerShell con BOM al inicio (pasó con la de este proyecto): se quita.
        cn = psycopg.connect(dsn.replace("\ufeff", "").strip(), connect_timeout=15, application_name="personal-os-cerebro", autocommit=False)
    except Exception as e:  # el mensaje del driver puede traer el host o el usuario: se limpia
        raise Error("no se pudo conectar: " + limpiar(e))
    return cn


def esquema_vector(cur):
    cur.execute("select n.nspname from pg_extension x join pg_namespace n on n.oid = x.extnamespace where x.extname = 'vector'")
    f = cur.fetchone()
    return f[0] if f else None


def preparar(cur, esquema):
    """search_path con el esquema propio y el de la extensión (para el operador <=>)."""
    vext = esquema_vector(cur)
    if not vext:
        raise Error("la extensión vector no está activa: corre --inicializar primero")
    cur.execute("select set_config('search_path', %s, true)", (f"{esquema}, {vext}, public",))
    return vext


def existe_esquema(cur, esquema):
    cur.execute("select 1 from pg_namespace where nspname = %s", (esquema,))
    return cur.fetchone() is not None


def plantilla(ruta, esquema, dim=None, vext=None):
    sql = ruta.read_text(encoding="utf-8")
    sql = sql.replace("__ESQUEMA__", esquema)
    if dim is not None:
        sql = sql.replace("__DIM__", str(int(dim)))
    if vext is not None:
        if not re.match(r"^[a-z_][a-z0-9_]*$", vext):
            raise Error("esquema de la extensión vector con nombre inesperado")
        sql = sql.replace("__VEXT__", vext)
    return sql


# ── operaciones ───────────────────────────────────────────────────────────────────────────────────
def op_ping(cn, d):
    with cn.cursor() as cur:
        cur.execute("select current_setting('server_version'), (select extversion from pg_extension where extname = 'vector')")
        v, vec = cur.fetchone()
    return {"postgres": v, "vector": vec}


def op_inicializar(cn, d):
    esquema = esquema_valido(d.get("esquema"))
    dim = int(d.get("dim") or 0)
    if not 8 <= dim <= 4000:
        raise Error(f"dimensión de vectores inválida: {dim}")
    with cn.cursor() as cur:
        creado = not existe_esquema(cur, esquema)
        if not esquema_vector(cur):
            cur.execute("create schema if not exists extensions")
            cur.execute("create extension if not exists vector with schema extensions")
        vext = esquema_vector(cur)
        if not creado:
            cur.execute("select to_regclass(%s)", (f"{esquema}.meta",))
            if cur.fetchone()[0]:
                cur.execute(f'select v from "{esquema}".meta where k = %s', ("dim",))
                f = cur.fetchone()
                if f and int(f[0]) != dim:
                    raise Error(f"el esquema {esquema} ya existe con vectores de {f[0]} dimensiones y el modelo da {dim}")
        cur.execute(plantilla(SQL_ESQUEMA, esquema, dim, vext))
        cur.execute(plantilla(SQL_MOVIL, esquema))
    cn.commit()
    return {"esquema": esquema, "creado": creado, "dim": dim, "extension": vext, "movil": True}


def op_borrar_esquema(cn, d):
    esquema = esquema_valido(d.get("esquema"))
    if not RE_PRUEBA.match(esquema):
        raise Error("solo se borran por código los esquemas de prueba (cerebro_prueba…); el real se borra a mano")
    with cn.cursor() as cur:
        cur.execute(plantilla(SQL_MOVIL_ROLLBACK, esquema))   # primero las funciones de public, que el cascade no ve
        cur.execute(plantilla(SQL_ROLLBACK, esquema))
    cn.commit()
    return {"borrado": esquema}


def op_movil_permisos(cn, d):
    """Para la prueba: quién puede ejecutar cada función del buzón y si las tablas quedaron cerradas."""
    esquema = esquema_valido(d.get("esquema"))
    out = {}
    with cn.cursor() as cur:
        cur.execute("""select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                       where n.nspname = 'public' and p.proname like %s order by 1""", (f"{esquema}\\_movil\\_%",))
        funciones = [f[0] for f in cur.fetchall()]
        cur.execute("select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')")
        roles = [r[0] for r in cur.fetchall()]
        for f in funciones:
            acc = {}
            for r in roles:
                cur.execute("select has_function_privilege(%s, %s, 'execute')", (r, f))
                acc[r] = bool(cur.fetchone()[0])
            cur.execute("select has_function_privilege('public', %s, 'execute')", (f,))
            acc["public"] = bool(cur.fetchone()[0])
            out[f] = acc
        tablas = {}
        cur.execute("""select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
                       where n.nspname = %s and c.relkind = 'r' and c.relname like 'movil\\_%%' order by 1""", (esquema,))
        for t, rls in cur.fetchall():
            acc = {}
            for r in [x for x in roles if x != "service_role"]:
                cur.execute("select has_table_privilege(%s, %s, 'select') or has_table_privilege(%s, %s, 'insert')",
                            (r, f"{esquema}.{t}", r, f"{esquema}.{t}"))
                acc[r] = bool(cur.fetchone()[0])
            tablas[t] = {"rls": bool(rls), "roles_publicos": acc}
    cn.rollback()
    return {"funciones": out, "tablas": tablas}


def op_estado(cn, d):
    esquema = esquema_valido(d.get("esquema"))
    with cn.cursor() as cur:
        if not existe_esquema(cur, esquema):
            return {"existe": False}
        preparar(cur, esquema)
        cur.execute("select count(*) filter (where not borrada), count(*) filter (where borrada), coalesce(max(version), 0) from notas")
        vivas, borradas, version = cur.fetchone()
        cur.execute("select count(*) from trozos")
        trozos = cur.fetchone()[0]
        cur.execute("select k, v from meta")
        meta = dict(cur.fetchall())
        cur.execute("select id, nombre, marca, visto from dispositivos order by visto desc")
        disp = [{"id": a, "nombre": b, "marca": c, "visto": e.isoformat()} for a, b, c, e in cur.fetchall()]
    cn.rollback()
    return {"existe": True, "notas": vivas, "borradas": borradas, "version": version, "trozos": trozos, "meta": meta,
            "dispositivos": disp}


def op_meta(cn, d):
    esquema = esquema_valido(d.get("esquema"))
    with cn.cursor() as cur:
        preparar(cur, esquema)
        if "valor" in d:
            cur.execute("insert into meta (k, v) values (%s, %s) on conflict (k) do update set v = excluded.v",
                        (str(d["clave"]), str(d["valor"])))
            cn.commit()
            return {"valor": str(d["valor"])}
        cur.execute("select v from meta where k = %s", (str(d["clave"]),))
        f = cur.fetchone()
    cn.rollback()
    return {"valor": f[0] if f else None}


def vector_txt(v):
    return "[" + ",".join(f"{float(x):.6g}" for x in v) + "]"


def op_guardar(cn, d):
    """Guarda un lote de notas con concurrencia optimista: cada nota trae la huella que el equipo cree que hay en la
    base (`huella_previa`, null = «no debería existir»). Si en la base hay otra cosa, NO se pisa: vuelve como
    conflicto. Todo el lote va en una transacción con un candado, para que las versiones crezcan en orden de commit."""
    esquema = esquema_valido(d.get("esquema"))
    disp = str(d.get("dispositivo") or "")
    if not disp:
        raise Error("falta el id del dispositivo")
    res = []
    with cn.cursor() as cur:
        preparar(cur, esquema)
        cur.execute("select pg_advisory_xact_lock(hashtext(%s))", (f"personal-os/{esquema}/escritura",))
        for it in d.get("items") or []:
            ruta = str(it["ruta"])
            cur.execute("select huella, borrada from notas where ruta = %s for update", (ruta,))
            f = cur.fetchone()
            previa = it.get("huella_previa")
            nueva = str(it.get("huella") or "")
            borrar = bool(it.get("borrada"))
            if f:
                h_rem, b_rem = f
                igual = (b_rem and borrar) or (not b_rem and not borrar and h_rem == nueva)
                if igual:
                    res.append({"ruta": ruta, "ok": True, "sin_cambio": True})
                    continue
                # Lo que hay en la base debe ser lo que el equipo vio por última vez. Una lápida (borrada) sin base
                # previa se puede reemplazar: la nota se volvió a crear.
                if not ((previa is not None and h_rem == previa and not b_rem) or (b_rem and previa is None)):
                    res.append({"ruta": ruta, "ok": False, "conflicto": True, "huella_remota": None if b_rem else h_rem,
                                "borrada_remota": bool(b_rem)})
                    continue
            elif previa is not None and not borrar:
                pass   # el equipo la tenía como subida y en la base no está: se vuelve a subir
            elif borrar:
                res.append({"ruta": ruta, "ok": True, "sin_cambio": True})   # lápida de algo que nunca subió
                continue
            cur.execute("select nextval('version_seq')")
            version = cur.fetchone()[0]
            cur.execute("""insert into notas (ruta, huella, contenido, titulo, tipo, borrada, version, dispositivo, actualizado)
                           values (%s, %s, %s, %s, %s, %s, %s, %s, now())
                           on conflict (ruta) do update set huella = excluded.huella, contenido = excluded.contenido,
                             titulo = excluded.titulo, tipo = excluded.tipo, borrada = excluded.borrada,
                             version = excluded.version, dispositivo = excluded.dispositivo, actualizado = now()""",
                        (ruta, "" if borrar else nueva, "" if borrar else str(it.get("contenido") or ""),
                         "" if borrar else str(it.get("titulo") or "")[:300], "" if borrar else str(it.get("tipo") or "")[:60],
                         borrar, version, disp))
            cur.execute("delete from trozos where ruta = %s", (ruta,))
            cur.execute("delete from enlaces where origen = %s", (ruta,))
            if not borrar:
                trozos = it.get("trozos") or []
                if trozos:
                    cur.executemany("insert into trozos (ruta, n, embedding) values (%s, %s, %s::vector)",
                                    [(ruta, i, vector_txt(v)) for i, v in enumerate(trozos)])
                enl = {(str(e.get("destino"))[:300], str(e.get("tipo") or "enlaza")[:20]) for e in (it.get("enlaces") or []) if e.get("destino")}
                if enl:
                    cur.executemany("insert into enlaces (origen, destino, tipo) values (%s, %s, %s) on conflict do nothing",
                                    [(ruta, a, b) for a, b in enl])
            res.append({"ruta": ruta, "ok": True, "version": version})
    cn.commit()
    return {"resultados": res}


def op_cambios(cn, d):
    esquema = esquema_valido(d.get("esquema"))
    desde = int(d.get("desde") or 0)
    limite = max(1, min(int(d.get("limite") or 200), 1000))
    with cn.cursor() as cur:
        preparar(cur, esquema)
        cur.execute("""select ruta, huella, contenido, titulo, tipo, borrada, version, dispositivo from notas
                       where version > %s order by version limit %s""", (desde, limite))
        filas = [{"ruta": a, "huella": b, "contenido": c, "titulo": t, "tipo": ti, "borrada": bo, "version": v, "dispositivo": di}
                 for a, b, c, t, ti, bo, v, di in cur.fetchall()]
    cn.rollback()
    return {"cambios": filas}


def op_huellas(cn, d):
    esquema = esquema_valido(d.get("esquema"))
    rutas = [str(r) for r in (d.get("rutas") or [])]
    with cn.cursor() as cur:
        preparar(cur, esquema)
        cur.execute("select ruta, huella, borrada, version from notas where ruta = any(%s)", (rutas,))
        out = {a: {"huella": b, "borrada": c, "version": v} for a, b, c, v in cur.fetchall()}
    cn.rollback()
    return {"huellas": out}


def op_buscar_vector(cn, d):
    esquema = esquema_valido(d.get("esquema"))
    tope = max(1, min(int(d.get("tope") or 10), 100))
    v = vector_txt(d.get("vector") or [])
    with cn.cursor() as cur:
        preparar(cur, esquema)
        cur.execute("""with c as (select ruta, embedding <=> %s::vector as dist from trozos order by embedding <=> %s::vector limit %s)
                       select c.ruta, n.titulo, n.tipo, 1 - min(c.dist) as sim from c join notas n on n.ruta = c.ruta
                       where not n.borrada group by c.ruta, n.titulo, n.tipo order by sim desc limit %s""",
                    (v, v, tope * 8, tope))
        out = [{"ruta": a, "titulo": b, "tipo": c, "similitud": round(float(s), 3)} for a, b, c, s in cur.fetchall()]
    cn.rollback()
    return {"resultados": out}


def op_buscar_palabra(cn, d):
    esquema = esquema_valido(d.get("esquema"))
    tope = max(1, min(int(d.get("tope") or 10), 100))
    palabras = [p for p in re.split(r"\s+", str(d.get("texto") or "").strip()) if len(p) >= 2][:8]
    if not palabras:
        return {"resultados": []}
    with cn.cursor() as cur:
        preparar(cur, esquema)
        # Cada palabra debe estar en la ruta, el título o el tipo (el cuerpo va cifrado y no se puede buscar).
        cond = " and ".join(["(ruta ilike %s or titulo ilike %s or tipo ilike %s)"] * len(palabras))
        params = []
        for p in palabras:
            patron = "%" + p.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
            params += [patron, patron, patron]
        cur.execute(f"select ruta, titulo, tipo from notas where not borrada and {cond} order by version desc limit %s",
                    params + [tope])
        out = [{"ruta": a, "titulo": b, "tipo": c} for a, b, c in cur.fetchall()]
    cn.rollback()
    return {"resultados": out}


def op_dispositivo(cn, d):
    esquema = esquema_valido(d.get("esquema"))
    with cn.cursor() as cur:
        preparar(cur, esquema)
        cur.execute("""insert into dispositivos (id, nombre, marca, visto) values (%s, %s, %s, now())
                       on conflict (id) do update set nombre = excluded.nombre, marca = excluded.marca, visto = now()""",
                    (str(d["id"]), str(d.get("nombre") or d["id"])[:80], int(d.get("marca") or 0)))
    cn.commit()
    return {}


def op_crudo(cn, d):
    """Para la prueba: el contenido tal cual quedó guardado (debe ser ilegible)."""
    esquema = esquema_valido(d.get("esquema"))
    if not RE_PRUEBA.match(esquema):
        raise Error("crudo solo sobre esquemas de prueba")
    with cn.cursor() as cur:
        preparar(cur, esquema)
        cur.execute("select ruta, contenido from notas where ruta = any(%s)", ([str(r) for r in d.get("rutas") or []],))
        out = dict(cur.fetchall())
    cn.rollback()
    return {"contenido": out}


def op_permisos(cn, d):
    """Para la prueba: RLS activo en cada tabla y si anon / authenticated pueden leerlas."""
    esquema = esquema_valido(d.get("esquema"))
    out = {}
    with cn.cursor() as cur:
        cur.execute("""select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
                       where n.nspname = %s and c.relkind = 'r' order by 1""", (esquema,))
        tablas = cur.fetchall()
        cur.execute("select rolname from pg_roles where rolname in ('anon', 'authenticated')")
        roles = [r[0] for r in cur.fetchall()]
        for t, rls in tablas:
            acc = {}
            for r in roles:
                cur.execute("select has_table_privilege(%s, %s, 'select') or has_table_privilege(%s, %s, 'insert')",
                            (r, f"{esquema}.{t}", r, f"{esquema}.{t}"))
                acc[r] = bool(cur.fetchone()[0])
            out[t] = {"rls": bool(rls), "roles_publicos": acc}
        uso = {}
        for r in roles:
            cur.execute("select has_schema_privilege(%s, %s, 'usage')", (r, esquema))
            uso[r] = bool(cur.fetchone()[0])
    cn.rollback()
    return {"tablas": out, "uso_esquema": uso}


OPS = {"ping": op_ping, "inicializar": op_inicializar, "borrar_esquema": op_borrar_esquema, "estado": op_estado,
       "meta": op_meta, "guardar": op_guardar, "cambios": op_cambios, "huellas": op_huellas,
       "buscar_vector": op_buscar_vector, "buscar_palabra": op_buscar_palabra, "dispositivo": op_dispositivo,
       "crudo": op_crudo, "permisos": op_permisos, "movil_permisos": op_movil_permisos}


def main(argv):
    if len(argv) != 2 or argv[0] != "--op" or argv[1] not in OPS:
        print(json.dumps({"ok": False, "error": "uso: cerebro-nube-pg.py --op <" + "|".join(OPS) + ">  (datos por stdin)"}))
        return 2
    try:
        datos = json.loads(sys.stdin.buffer.read().decode("utf-8-sig") or "{}")
    except ValueError:
        print(json.dumps({"ok": False, "error": "la entrada no es JSON"}))
        return 2
    cn = None
    try:
        cn = conectar(datos)
        r = OPS[argv[1]](cn, datos)
        print(json.dumps(dict(r, ok=True), ensure_ascii=False))
        return 0
    except Error as e:
        print(json.dumps({"ok": False, "error": limpiar(e)}, ensure_ascii=False))
        return 1
    except Exception as e:
        try:
            if cn:
                cn.rollback()
        except Exception:
            pass
        print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {limpiar(e)}"}, ensure_ascii=False))
        return 1
    finally:
        if cn:
            try:
                cn.close()
            except Exception:
                pass


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
