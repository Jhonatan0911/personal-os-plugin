---
description: Configura el Personal OS la primera vez (o completa una instalación anterior)
---

Onboarding del Personal OS. Objetivo: dejar la carpeta de estado sembrada, la configuración escrita y
el usuario sabiendo qué completar. Todas las preguntas van con **AskUserQuestion** (2-4 opciones, la
recomendada primero; si es abierta, el usuario escribe en «Other»). Nada se pisa: el script es idempotente.

0. **¿Equipo nuevo de alguien que ya lo usa?** Antes de cualquier otra cosa, pregunta en el modal
   «¿Ya tienes un Personal OS en otro equipo?»:
   - "Sí, traer mi configuración" (Recomendada si ya lo usas)
   - "No, empezar de cero" → sigue con el paso 1.
   Si trae su configuración, **no le vuelvas a preguntar nombre, zona, festivos, clientes ni timesheet**:
   a. **Carpeta de estado.** Pregunta en el modal si su estado vive en un repo git privado. Si sí, pide la URL
      (en «Other») y la ruta que tenía en el otro equipo, y clónalo en esa misma ruta con los finales de línea tal cual (`git clone -c core.autocrlf=false <url> "<ruta>"`:
      con CRLF las notas no coinciden con las de la nube;
      si la carpeta ya existe y no está vacía, no la pises: pregúntale). Recuérdale **empujar antes el repo en el
      equipo de origen**. Si no usa repo, crea la carpeta vacía: las notas bajan de la nube en el paso d.
   b. **Config portátil.** En el equipo de origen, que corra él:
      `node "<raíz del plugin>/scripts/os-setup.js" --exportar "<archivo>"`
      y traiga el archivo **a mano** (USB, gestor de contraseñas o su propio correo; nunca por carpeta compartida
      ni Git). Aquí: `node "<raíz del plugin>/scripts/os-setup.js" --importar "<archivo>" [--estado "<ruta>"] [--rol worker|principal]`.
      `--rol` lo preguntas en el modal ("Worker: segundo equipo, sin vigías ni brief" recomendada si ya tiene un
      principal; "Principal"); sin `--rol` queda worker. `--estado` solo si la ruta cambió. Si había un
      `config.json`, queda respaldado como `config.antes-importar-<sello>.json`. Muéstrale el resumen y los avisos
      de rutas que no existen en este equipo (son avisos: se crean, se clonan o se corrigen en `config.json`).
   c. **Credenciales a mano** (nunca viajan en el archivo exportado, nunca se piden en el chat ni van en un
      comando). Si usa el cerebro en la nube, dile que corra **él mismo** en su terminal (con `!` delante en Claude Code):
      `python -I -c "import sys,getpass; sys.path.insert(0, r'<raíz del plugin>/scripts/lib'); import credenciales; credenciales.guardar('cerebro-supabase-pg', getpass.getpass('Cadena del cerebro: '))"`
      (si su conexión registrada usa otra cuenta en «credencial», esa) y luego
      `node "<raíz del plugin>/scripts/cerebro-nube.js" --llave-importar "<archivo de respaldo de la llave>"`.
      Después: `node "<raíz del plugin>/scripts/cerebro-nube.js" --registrar` y `--resumen` (la huella de la llave
      debe ser la del otro equipo). Si no usa la nube, salta c y d.
   d. **Bajar el cerebro.** `node "<raíz del plugin>/scripts/cerebro-sync.js"` (simulación) y muéstrale qué
      bajaría, qué subiría y qué chocaría; con su OK en el modal, `--aplicar`. Avísale que si el estado local es más
      viejo que la nube pueden quedar archivos `.conflicto-…` para revisar a mano (por eso conviene empujar el
      repo de estado antes de clonar).
   e. **Regenerar reglas.** Organización:
      `python -I "<raíz del plugin>/skills/reglas-organizacion/scripts/build.py" --config-dir "<carpeta de fuentes.yaml>" --estado "<stateDir>"`
      (`--config-dir` es la carpeta que tiene `fuentes.yaml` y `reglas-empresa/registro.yaml`: la que sembró el
      setup es `<stateDir>/config`; si su repo la tiene junto al estado, `<stateDir>/../config`. Búscala, no la
      supongas. Si no hay `reglas-empresa/registro.yaml` en ninguna, no tiene reglas de organización: sáltalo). Corteza: `node "<raíz del plugin>/scripts/conocimiento-build.js"`.
   f. **Salta los pasos 1, 2, 4, 5 y 6** (ya vienen en la config) y sigue con el **7** (servidor) en adelante.
      El paso 3 tampoco se corre: `--importar` ya escribió `config.json`, `state.flag` y `exigencia.json`.

1. **Carpeta de estado.** Pregunta dónde la quiere:
   - "En mi home (`~/.claude/personal-os/estado`)" — simple, privada, local. (Recomendada)
   - "En una carpeta o repo propio (le doy la ruta)" — para versionarla en git privado.
   Si ya existe `~/.claude/personal-os/config.json` con `stateDir`, ofrécele conservarla.
2. **Datos básicos** (una tanda de modales): su nombre, su zona horaria (IANA; propone la del sistema,
   p. ej. `America/Bogota`, `America/Mexico_City`, `Europe/Madrid`) y su **país para los festivos**.
   Con el país, arma la lista de festivos del año en curso y el siguiente (AAAA-MM-DD), **muéstrasela y
   pide confirmación** antes de usarla: los días hábiles del vigía y del timesheet dependen de ella.
3. **Siembra** con el script del plugin (la raíz aparece en la línea "Scripts del plugin:" del contexto):
   `node "<raíz del plugin>/scripts/os-setup.js" --estado "<ruta absoluta>" --owner "<nombre>" --zona "<zona>" --festivos "AAAA-MM-DD,AAAA-MM-DD,..."`
   Crea `riesgos/`, `compromisos/`, `decisiones/`, `alcances/`, `personas/`, `bitacora/`, `proyectos/`,
   `_datos/`, `handoff/`, `timesheet/`, `config/` (cada una con su README de contrato), `tablero.md`,
   `config/fuentes.yaml`, `config/consola-layout.json` y un `.gitignore` que deja fuera personas,
   bitácora, `_datos` y los HTML. Escribe `~/.claude/personal-os/config.json`, `state.flag` (`active`)
   y `exigencia.json` (`estricto`). Muestra al usuario el resumen que imprime.
4. **Integraciones** (`<estado>/config/fuentes.yaml`): si tiene conectado el MCP de Atlassian, ofrece
   llenar `jira.cloud_id` (getAccessibleAtlassianResources) y `jira.mi_account_id` (atlassianUserInfo)
   — **nunca los adivines**. Pregunta qué proyectos de Jira sigue y de qué cliente es cada uno, y el
   nombre del campo de personas "aprobador" en su instancia (si no lo sabe, déjalo y avísale). Si
   tiene **otra fuente externa de tareas** (p. ej. un Excel de seguimiento), exige una ruta accesible
   (carpeta sincronizada o URL, no "de memoria") y regístrala en `tareas_externas`.
5. **Equipo y timesheet** (opcional, se puede dejar para después): pregunta si lidera un equipo; si sí,
   ofrece registrar a cada persona en `fuentes.yaml → equipo` y crear su nota en `personas/`. Pregunta
   si quiere usar el timesheet: entonces ajusta en `config.json → timesheet` su jornada por día,
   categorías y clientes (los de la plantilla son de ejemplo), su pausa de almuerzo (`pausas`), si
   quiere que la primera franja del día cuente como planeación (`planeacionInicial`) y si acepta
   trabajo interno sin issue. El motor del timesheet usa Python 3; en Windows, para que respete la
   zona horaria, sugiere `pip install tzdata` (y `openpyxl` si quiere exportar a XLSX).
6. **Búsqueda en todas las fuentes** (opcional): pregunta si tiene una carpeta de documentos del
   equipo (acuerdos, actas, políticas) o una carpeta sincronizada con PDF/Office; regístrala en
   `config.json → busqueda.fuentes` / `busqueda.binarios` para que `os-buscar.js` la barra.
7. **Servidor de la consola** (sin él, `/consola` es solo un HTML suelto, sin Oficina ni ⚙ Config). Corre
   `node "<raíz del plugin>/scripts/os-servidor.js" --asegurar` y comprueba que diga «Arrancado» o «Ya corría».
   En Windows, pregunta en el modal si quiere que arranque solo al iniciar sesión y, si acepta, corre
   `node "<raíz del plugin>/scripts/os-servidor.js" --instalar-tarea` (un acceso en la carpeta Inicio, sin
   administrador, que sobrevive a las actualizaciones del plugin; se quita con `--quitar-tarea`). Escucha solo en
   127.0.0.1. En macOS/Linux, `/consola` lo arranca cuando se necesita.
7-bis. **Marcas** (opcional). La marca se usa en documentos, presentaciones, artefactos y la terminal (CORE §16-bis).
   Pregunta en el modal:
   - "Tengo un código de acceso" — su organización le dio un código que abre su marca ya preparada (colores, logo,
     ámbito laboral). **Nunca le pidas el código en el chat ni lo escribas en un comando:** dile que lo escriba en
     ⚙ Config · Marcas («¿Tienes un código de acceso?») o, si prefiere, que corra él mismo en su terminal
     `node "<raíz del plugin>/scripts/marcas.js" --desbloquear` (lo pide sin mostrarlo). Si dice que no abre, que
     confirme el código con quien se lo dio; no hay pistas ni lista de códigos.
   - "Crear mi marca desde una referencia" — pregunta si es laboral o personal y muestra las paletas de
     `node "<raíz del plugin>/scripts/marcas.js" --referencias` (un modal con hasta 4); la que elija se crea con
     `--desde-referencia <id> --ambito <laboral|personal>`. Nombre, colores y logo se ajustan en ⚙ Config · Marcas.
   - "Ahora no" — la consola le ofrecerá lo mismo en ⚙ Config · Marcas.
   Con una marca lista, pregunta si quiere el tema en su terminal: si sí, sigue `/marca-terminal` (plan sin
   `--aplicar`, y con su OK `--aplicar`), y recuérdale abrir una consola nueva y poner Claude Code en tema claro con `/theme`.
8. **(Opcional · solo Windows) Recordatorios automáticos.** Pregunta si quiere recordatorios L–V:
   8:00 (brief matutino que lanza Claude, regenera el tablero y lo abre) y 17:00 (recordatorio de
   cierre). Si acepta: `python "<raíz del plugin>/scripts/reminders/setup_reminders.py"`
   (`--uninstall` para quitarlos, `--status` para verlos). Límites: corre solo con la sesión de
   Windows iniciada; lanzar Claude consume tokens; la entrega es local. En macOS/Linux aún no está
   soportado: sugiere un recordatorio recurrente manual.
9. Cierra en 3 líneas: que conecte los MCP de Atlassian y Microsoft 365 si no lo ha hecho, que su
   estado es privado (no se comparte ni viaja con el plugin) y que arranque con **"brief"**. NO
   siembres datos de clientes: cada quien los trae de su propio Jira.
