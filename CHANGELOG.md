# Changelog

## 6.4.0 · El paquete de paso a producción no sale sin revisores sin contexto

- **Cierre obligatorio en `paso-a-produccion`:** antes de dar el paquete por listo o de ofrecer el correo al aprobador, lo revisan al menos seis agentes nuevos, sin la conversación, uno por lente: afirmaciones contra evidencia, documentos contra el código, lo que corre hoy en producción contra lo que sube, scripts de base de datos y su reversa, el ojo de quien aprueba y lo que se le dice a usuarios y soporte. Las dos últimas rondas deben salir sin hallazgos bloqueantes ni mayores, sobre el paquete tal como está, y cada hallazgo queda corregido o refutado con evidencia. Lo hace `scripts/revision.py` y lo exige `paquete.py`.
- **Manifiesto del despliegue (`despliegue.json`):** repos y commits que suben, qué corre hoy en producción y con qué evidencia se comparó, el artefacto probado frente al que se publica y la lista completa de scripts. `paquete.py` rechaza un artefacto probado distinto del publicado y un script que está en el paquete sin listar, o al revés.
- **Pruebas del commit que sube:** con `requiere.commit_del_manifiesto`, las pruebas unitarias, el impacto y la técnica deben citar el commit que se publica.
- **PDF al día:** un PDF más viejo que su `.md`, `.html` o `.json` deja el paquete incompleto.

## 6.3.0 · La terminal te avisa cuando te espera

- **Rojo cuando te espera:** si usas el tema de la terminal y Claude Code necesita un permiso o te hace una pregunta, el ícono de la pestaña de Windows Terminal pasa a un anillo rojo, el botón de la barra de tareas se pone rojo y la franja de la marca dice «TE ESPERA». Al responder vuelve a la normalidad.
- **Notificación de Windows:** si esa pestaña no tiene el foco, sale un aviso con el logo de tu marca en rojo, el nombre que le pusiste a la pestaña y lo que te pide: la pregunta o el permiso. Al hacerle clic te lleva a esa pestaña.

## 6.2.1 · El mapa vuelve a verse completo

- **La Prioridad #1 ya no tapa el mapa:** en Operación · Mapa la tarjeta muestra solo dos líneas del título y dos de la nota; el texto completo sale al pasar el mouse y sigue entero en Inicio. Con una prioridad larga, la tarjeta medía unos 320 px y escondía los proyectos de la esquina derecha.

## 6.2.0 · Landing nueva y la consola con la paleta de la landing

- **Landing de una sola página:** al cargar, las neuronas se juntan en un cerebro que se abre en sus nueve lóbulos mientras bajas. Debajo vienen la Corteza real con lecciones de ejemplo, la lección para responder con flechas o arrastrando y los seis Kores animados. Ya no tiene videos.
- **Un solo acento en la consola:** el cian sube a `#00E5FF` y es el único color de las secciones; el rosado y los demás colores por experiencia desaparecen de bordes, cifras y la Prioridad #1. Los nueve colores de lóbulo quedan solo en la Corteza, y vencido, nivel 3 y avisos conservan su rojo y su ámbar.
- **Ubuntu en toda la interfaz:** los textos de la consola pasan de Inter a Ubuntu, la misma letra de los títulos.
- El logo y el favicon pasan al cian nuevo.
## 6.1.5 · La Corteza vuelve a pensar en colores

- **Cada neurona conserva el color de su lóbulo:** al encenderse ya no pasa a cian sólido ni crece ni le sale un anillo blanco; solo se aviva su halo. Antes, con varias neuronas disparándose por segundo, el cerebro entero se veía azul y con destellos.
- **La información viaja entre los nodos:** el pulso recorre cada sinapsis con el color del lóbulo de donde sale y una estela suave, como en la 3.17. Con «reducir movimiento» no hay halos ni pulsos.

## 6.1.4 · Inicio con jerarquía: los números ya no gritan más que la Prioridad #1

- **Cifras de Inicio a 24 px:** las tarjetas Vence hoy, Vencidos, Nivel 3 y Todos bajan de 28-40 px a 24 px; la Prioridad #1 (20 px) vuelve a ser lo primero que se lee.
- **«Todos» cuenta bien los proyectos:** el grupo «sin proyecto» ya no se cuenta como un proyecto («en 1 proyectos · 109 sin proyecto» pasa a «109 sin proyecto»), y el singular dice «proyecto».

## 6.1.3 · El bot de Telegram guarda notas sin negarlo y no responde por trozos

- **Ya no niega que guarda notas:** las instrucciones del texto libre listan lo que sabe hacer (`nota:`, «guarda esto:», `/pc1`, `/pc2`, `/estado`, `/cancelar`, `/nueva`, `/ayuda`), y preguntas como «¿puedes guardar notas?» las contesta el propio bot sin pasar por el modelo.
- **Guardar en lenguaje natural:** «guarda esto: …», «anótalo en el cerebro: …», «anota que …» y «apunta …» guardan directo. Un texto largo pegado sin orden (1.500+ caracteres) ya no va al modelo: el bot pregunta si lo guarda como nota y espera «sí» o «no» hasta 30 min.
- **Mensajes partidos:** los trozos en que Telegram corta un texto largo se juntan (ventana de 2,5 s, tope 15 s) y se atienden como uno solo; los mensajes cortos y los comandos no esperan.
- **Notas largas enteras y sin secretos:** `guardarNota` tapa los secretos (y lo avisa) y una nota de más de 1.000 caracteres o 5 líneas va completa a su propio archivo en `capturas/`, enlazada desde la línea del día.

## 6.1.2 · El brief y el barrido nunca corren a la vez, y la Prioridad #1 con letra a su medida

- **Candado en el servidor:** el brief no se lanza mientras corre el barrido de correo y Teams, ni el barrido mientras corre el brief, tampoco por la acción directa de la API. La respuesta dice qué está corriendo y desde qué hora (`ocupado` en el JSON). Antes solo lo frenaba el botón.
- **Prioridad #1 en Inicio:** el texto pasa del tamaño de cifra grande (28-40 px) al de título de tarjeta (20 px); una frase larga ya no ocupa media pantalla.

## 6.1.1 · El botón «Generar brief» responde y la Corteza se ve con color

- **«Generar brief» ya no se queda mudo:** mientras corría el barrido de correo y Teams el botón se deshabilitaba en silencio y el clic no hacía nada. Ahora tiene su propio candado contra el doble disparo y responde al instante («Comprobando…», «Lanzando…», «Generando… m:ss»). Si ya hay un brief en curso se engancha a él; si corre el barrido, el brief queda en cola y se lanza solo al terminar (el mismo botón cancela la espera); si falla, muestra el error real del servidor. Al terminar recarga la consola y el aviso se recalcula.
- **Corteza con color:** las líneas entre neuronas toman el color de su lóbulo (en degradado si unen dos lóbulos) en vez de un gris casi invisible, y el contorno exterior da la vuelta con el color de cada lóbulo. Las circunvoluciones internas ganan contraste.

## 6.1.0 · Telegram responde al instante y el celular queda solo en Telegram

Desde el celular, Korteza se usa con el bot de Telegram. La página «Mi cerebro» y su conexión por enlace y QR se retiran.

- **El bot acusa recibo enseguida:** cuando le mandas trabajo a uno de tus PC contesta al momento, en el chat se ve que está escribiendo mientras el PC trabaja y cada 5 minutos avisa que sigue trabajando. Con `/pc1` o `/pc2` responde «📥 Recibido. PC1 se pone a trabajar en …» y luego «⏳ PC1 sigue trabajando (10 min).». El aviso se cambia o se apaga con `config.json → telegram.avance_min` (0 lo apaga). Ya no sale el «▶ en curso».
- **Ajustes › Telegram más completo:** además del token, el código para emparejar, los chats y el botón de encender, muestra la última consulta del bot, el último error y qué está haciendo cada PC; se actualiza solo mientras la tienes abierta y conserva a la vista el código recién generado. Trae la foto del bot para ponérsela con @BotFather.
- **Se retira «Mi cerebro» en el celular:** la página del celular, su conexión por QR y su trabajador en el PC ya no vienen en el plugin; tampoco sus rutas en el servidor (`/api/config/movil…`). La copia del cerebro en la nube sigue igual. Si tenías `movil.activo` encendido, ya no hace nada y puedes borrarlo.
- **Las respuestas del bot salen de un módulo propio** (`scripts/lib/cerebro-respuestas.js`): busca en tu cerebro local y redacta con tu Claude, como antes. Sus ajustes (`tope_notas`, `excluir`, `contexto_reciente`, `modelo`) se leen de `config.json → telegram` y, si no están, de la sección vieja `movil`.
- **Pruebas:** la del bot comprueba que el acuse llega antes que el resultado, que el aviso de avance se detiene al terminar y que con el PC ocupado no hay acuse; la del servidor, las rutas de Ajustes › Telegram con y sin el token de la consola y que el token del bot nunca sale en la respuesta ni en el log.

## 6.0.3 · El Mapa a la vista y títulos con más cuerpo

- **El Mapa tiene su propia pestaña:** es la primera de Operación diaria (Mapa · Pendientes · Bitácora · Timesheet · Acciones) y es lo que se abre al entrar. Pendientes queda solo como lista. Los enlaces viejos (`#pendientes/mapa`, `#operacion`) llevan al Mapa.
- **Títulos y cifras grandes en Ubuntu Medium (500):** la Prioridad #1, las cifras de Inicio, Salud, Uso de IA y Aprendizaje, y los titulares de la landing dejan el Light 300, que a ese tamaño se veía muy delgado.
- **La consola instalada se pone al día de verdad:** una copia vieja de la plantilla en `config/consola.html` se tomaba por personalizada (el propio comentario de la plantilla nombraba la marca) y nunca se actualizaba. Ahora la marca de diseño propio es una etiqueta `<meta name="consola-personalizada">`.
- El aviso de prioridad sin fijar dice «arriba en Inicio».

## 6.0.2 · Los Kores y cada experiencia recuperan su color

- **Kores:** los subagentes se llaman Kores en todo lo que se ve, en la consola, la landing y los videos (un Kore es un subagente de Claude Code con cara, oficio y memoria). Los nombres técnicos, las rutas y la API no cambian (`#config&agentes`, `/api/config/agentes`, `agents/`).
- **Los Kores vuelven a su color:** cada familia recupera el suyo (Korteza turquesa, Claude terracota, GSD amarillo y los sueltos violeta) y los nombres de color de la ficha vuelven a ser rojo, azul, verde, amarillo, violeta, naranja, rosa y turquesa. Las claves guardadas no cambian.
- **Más color: cada experiencia con su color.** Inicio rosa, Operación diaria naranja, Ingeniería azul, Saber violeta y Ajustes verde, en la consola (ícono del riel, título del grupo, subpestaña activa, rótulos y borde superior de las tarjetas) y en cada sección de la landing. El cian queda solo para la acción principal y el foco, y los colores de estado solo para estados. En claro, cada color pasa a un tono más oscuro de su familia que se lee bien sobre el fondo (`--kz-c-tema-*` en `brand/`).
- **La Oficina queda quieta de verdad** con «reducir movimiento»: los Kores ya no giran al entrar y las paredes no se funden, también si la preferencia cambia con la Oficina abierta.
- **Celular:** las casillas de herramientas y «Borrar Kore» miden 44 px para tocarlas sin errar.
- **Videos y capturas:** «Tiene equipo» y la captura de la Oficina muestran a los Kores a color y con su nombre nuevo; el audio no cambia.
- **Tablero de la célula** (`status-celula`): modo cliente nuevo, sin la vista de Frentes y con lo cerrado fuera.

## 6.0.1 · La Corteza vuelve a ser colorida y la consola queda más pulida

- **Corteza a color:** cada tema del mapa de lecciones vuelve a tener su color (Método, Arquitectura, Backend, Frontend, Seguridad, Bases de datos, Pruebas, Entorno y Git), la misma paleta que da color a cada experiencia.
- **La lección encendida se distingue:** se pinta en cian con un anillo claro, y la leyenda explica que el color de cada neurona es su tema.
- **Errores iguales en todas partes:** cuando algo no carga sale la misma caja con «Reintentar» y el detalle técnico aparte; los mensajes dicen qué pasó, sin jerga.
- **Borrar se ve como peligro:** borrar, quitar y descartar usan el botón de peligro en el pie y en el diálogo de confirmación.
- **Celular y tableta:** el aviso de memoria ya no se sale de la pantalla, Aprendizaje no tapa su lienzo, el Mapa y la Oficina no amontonan nombres y hay enlace para saltar al contenido.
- **Movimiento reducido:** con «reducir movimiento» del sistema, Aprendizaje y la Oficina quedan quietos como el resto.
- **Videos:** «Cómo aprende» y «Ahora sueña» muestran la Corteza a color.

## 6.0.0 · Korteza: marca nueva, consola por experiencias y bot de Telegram

El plugin ahora se llama **Korteza** (antes Personal OS). Por dentro sigue siendo `personal-os`: no hay que reinstalar ni cambiar comandos.

- **Marca nueva:** fondo negro, texto en blanco cálido y un solo color de acento, el cian, para lo que está activo (la excepción es la Corteza, donde cada tema conserva su color); en modo claro, fondo blanco cálido y un cian más oscuro. El logo es una órbita en dos tonos de cian con un punto sólido, y el fondo, una red de neuronas sobria. Las letras (Ubuntu, Inter y JetBrains Mono) vienen dentro del plugin y no se descargan de internet. Trae manual de marca y sistema de diseño, en tema claro y oscuro y con el contraste comprobado, también en PDF (en `brand/`). Se retira la paleta anterior de cian, azul y violeta.
- **Consola ordenada por lo que quieres hacer:** una barra lateral con Inicio y las cuatro experiencias (Operación diaria, Ingeniería, Saber y Ajustes), tema claro y oscuro y un aviso a la vista cuando algo del sistema falla. En la tableta la barra muestra solo iconos y en el celular va abajo. Las confirmaciones usan un solo diálogo. La pestaña Mandos desaparece: lo que tenía se repartió entre las experiencias, y los enlaces viejos siguen llevando a su lugar nuevo. El tema elegido se recuerda en el navegador (`kz-consola-tema`).
- **Salud del sistema:** una pantalla nueva que dice qué dejó de funcionar, desde cuándo y qué hacer, sin cambiar nada (`GET /api/salud/sistema`).
- **Telegram:** pantalla nueva en Saber para conectar un bot con el que le preguntas a tu cerebro desde el celular y le mandas notas y tareas a tus computadores. La clave del bot nunca se muestra. «Desconectar celulares» pasó a esta pantalla y solo aparece si el acceso desde el celular sigue encendido (`movil.activo`). Se retiran de Config › Celular: Generar enlace, QR, Copiar, Cancelar y Guardar clave publicable.
- **Brief, barrido y sueño** corren de a uno: si ya hay uno en marcha, no se lanza otro.
- **Oficina 3D** y three.js vienen en el plugin, sin red; el hook `agente-log.js` (SubagentStart y SubagentStop) también. Si lo tenías registrado en tu `settings.json`, quítalo de ahí: si no, cada evento de agente se anota dos veces.
- **Marca sincronizada:** `scripts/sincronizar-marca.js` copia la marca de `brand/` a `plantillas/marca/` y la incrusta en la consola; `--comprobar` falla si algo difiere. Prueba nueva `marca-sincronizada.prueba.js`.
- **Mascotas de los agentes** en tonos neutros cálidos (sin cian); los nombres de color de Config cambian, las claves guardadas no.
- **Landing:** rehecha con el design system; la consola de demostración embebida ya no arrastra la página al cargar; textos de privacidad que dicen la verdad (vectores, ruta y título legibles en Supabase, Telegram sin cifrado de extremo a extremo, la pasada nocturna, el guardia que deja pasar si falla). Versión y conteos estampados con `scripts/estampar-version.js` y novedades desde este archivo con `scripts/generar-novedades.js`.
- **Demo:** `demo/generar.js` acepta `--salida` y `--conservar`.

## 5.3.3 · El último sueño se dice solo con su fecha

- **Pestaña Aprendizaje:** la cabecera muestra «último sueño: <fecha y hora>» sin el código de semana ISO, que no le decía nada a quien lo lee.

## 5.3.2 · Las lecciones del sueño entran sin pisar la nota que amplían, y se puede soñar desde Aprendizaje

- **Normalización de las propuestas (`corteza-aprender.js --normalizar`, y sola en `listar` y antes de `decidir`):** el sueño es un modelo y a veces escribe `**Regla (se suma a CO-0xx).**`, `**Regla (amplía CO-0xx).**` o `**Casos nuevos.**`. Ahora se llevan a la forma canónica (`**Regla.** Se suma a CO-0xx: …`, `**Caso de origen.**` y `ajusta: CO-0xx` en el frontmatter). Antes, esas propuestas no pasaban `conocimiento-build.js --check` y, peor, `decidir` no las reconocía como agregado y **reemplazaba la nota vigente con el fragmento**. Es idempotente y respeta el fin de línea del archivo.
- **Botón «Soñar» en la pestaña Aprendizaje:** lanza la acción `sueno` de `config.json → servidor.acciones` como trabajo de fondo, uno a la vez (también desde Mandos), con confirmación. Se ve aunque no haya ninguna lección, y la cabecera dice cuándo fue el último sueño, de qué semana y si sus lecciones pasaron la revisión. Nuevo `GET /api/sueno/estado`; `/api/aprendizaje` suma `sueno`. Con respuestas sin aplicar, al terminar no se recarga la lista.
- **Pruebas:** `corteza-aprender.prueba.js` (14 controles): las variantes del sueño se normalizan, lo que ya está en forma y un archivo roto no se tocan, se respeta CRLF, es idempotente y al aplicar el ajuste la regla vigente se conserva, se suma lo nuevo y la versión anterior queda en `_historial`.

## 5.3.1 · La bitácora de dos equipos se une sola

- **Cerebro en la nube:** si dos equipos escriben la bitácora del mismo día entre una sincronización y la siguiente, ya no queda un archivo `.conflicto`: se unen por bloques `## HH:MM`. Los bloques que solo tiene un lado entran por su hora; un mismo bloque junta las líneas de los dos; los encabezados repetidos se emparejan por orden y se respeta el formato del archivo. Antes de escribir se comprueba que no se perdió ninguna línea de ninguno de los dos lados; si falta alguna, queda el conflicto de siempre. La unión sube y el otro equipo la baja como un anexo. Solo aplica a la bitácora: cualquier otra nota cambiada en los dos lados sigue en conflicto.

## 5.3.0 · El worker compila y prueba solo, y el otro equipo sabe en qué quedaste

- **`probar-en-worker.js` y el comando `/probar-en-pc2`:** lo empujado en este equipo se trae en el worker, se compila y se prueba allá y el resumen vuelve. `node probar-en-worker.js --repo <ruta> [--repo …] [--alias <alias>] [--sin-npm-ci] [--simular]`. El alias sale de `config.json → equipo.worker.ssh` (nuevo en la plantilla, vacío por defecto); sin alias se detiene y dice cómo configurarlo. Paso 0 en este equipo: rama (no HEAD separado), sin cambios sin commit (los lista: el worker no los ve), `git fetch` y nada sin subir ni por traer respecto al upstream; si falla, se detiene con código 2 y **no empuja** (el comando pregunta en el modal si empuja la rama, nunca a develop, qa, staging, main ni master). En el worker, por repo: la carpeta existe y es repo (no clona), sin cambios en archivos rastreados, `git checkout <rama>` si hace falta, `git pull --ff-only` y el mismo commit que este equipo. Según el árbol del commit: un `.sln` en la raíz (o uno solo en el primer nivel) → `dotnet build` + `dotnet test --no-build`; `package.json` → `npm ci` (salvo `--sin-npm-ci`, o si `package-lock.json` no cambió y existe `node_modules`), `npm test` (`-- --silent` con jest) y `npm run lint` si existen. No levanta servidores. Resumen por repo y paso: OK/FALLO, pruebas pasadas/total (dotnet en español o inglés, jest), duración, últimas líneas del error y la RAM libre del worker; la salida completa de cada paso queda en `<OS_HOME>/_worker/<fecha-hora>/<repo>-<paso>.log`. Un build que falla por avisos de NuGet (NU19xx) tratados como error se marca como hallazgo real del repo. Los comandos viajan como `ssh <alias> "powershell -NoProfile -EncodedCommand …"` con `BatchMode`, sin credenciales interactivas (`GIT_TERMINAL_PROMPT=0`, `GCM_INTERACTIVE=never`), y la salida pasa por un filtro de secretos y de CLIXML. Topes: 20 min para build, test y `npm ci`. Si ssh no conecta, no insiste con los demás pasos. Salida: 0 todo OK · 1 algún paso falló · 2 detenido en el paso 0.
- **La bitácora viaja por el cerebro:** la sincronización con la nube tiene su propia lista de carpetas fuera (`SALTAR_SYNC` en `lib/cerebro-sync.js`), que ya no excluye `bitacora`; el grafo sigue sin indexarla. La bitácora vieja (`bitacora/_archivo`) y `historial` (copias de versiones anteriores de notas que ya viajan) siguen fuera. Como la bitácora es de solo anexar, cuando una versión es la otra más líneas al final no se arma conflicto: se toma la más larga. Dos anexos distintos siguen siendo conflicto, sin pisar nada.
- **El handoff viaja por el cerebro:** `handoff.js espejo` deja una copia en `<estado>/handoffs/<clave>.md` (multi-frente: `<estado>/handoffs/<clave>/<frente>.md`; el home es `home`) con `ruta_origen`, `equipo`, `actualizado` (ISO con zona) y `frente`; `handoff.js set` la deja sola para su frente. Nunca pisa un espejo más nuevo con otro contenido (avisa y sale 3). `handoff.js elegir` dice si leer el local o el espejo: si el local no existe o es más viejo, el espejo, con «retomado del cerebro, escrito en <equipo> a las <hora>»; en multi-frente suma los frentes que solo están en el cerebro. Las skills checkpoint y retomar lo usan; retomar solo lee.
- **La memoria de Claude viaja por el cerebro:** tercera raíz de la sincronización, `memoria` = `~/.claude/projects` (`config.json → cerebro.memoria_claude`, con `activo` y `dir`). Solo los `.md` de `<proyecto>/memory/`; las transcripciones `.jsonl`, los subagentes y cualquier otra cosa de projects nunca suben ni se escriben al bajar. El primer encuentro con dos versiones distintas usa el conflicto de siempre: la de aquí se queda y la otra va al lado como `.conflicto-…`; no se borra nada.
- **Pruebas:** `probar-en-worker.prueba.js` (repos git temporales y un ejecutor ssh falso): paso 0 (sin commit, sin subir, remota adelante, HEAD separado, sin upstream), detección de `.sln` y `package.json`, cifras de dotnet en español e inglés y de jest, logs sin secretos, códigos 0/1/2, `npm ci` omitido o no, NU1903, otro commit en el worker, ssh caído y `--simular` sin ejecutar nada. La prueba sin red del cerebro suma la bitácora (viaja y el grafo la sigue dejando fuera, anexos con y sin conflicto), la memoria (los `memory/*.md` sí, los `.jsonl` no, primer encuentro sin borrar) y el espejo del handoff (se escribe, elegir toma el más nuevo y nunca pisa uno más nuevo). La instalación limpia suma `equipo.worker.ssh` en la plantilla y el alto de `probar-en-worker` sin alias.

## 5.2.2 · El log dice por qué falló la sincronización del cerebro

- **Servidor de la consola:** cuando la pasada horaria de `cerebro-nube.js --sync --aplicar` falla, el log ya no queda en «Command failed»: anota el código de salida, si se cortó por tiempo, las últimas líneas de la salida de error y los FALLOS que imprimió la pasada. Nació de un equipo que dejó de sincronizar solo durante horas sin que el log dijera la causa.

## 5.2.1 · El cerebro no arma conflictos por los finales de línea

- **`cerebro-sync`:** una nota que en este equipo solo difiere de la nube en los finales de línea (CRLF frente a LF) ya no es conflicto: se toma la versión de la nube tal cual. Pasaba al traer el estado a un equipo nuevo clonando el repo con `core.autocrlf=true`: más de mil `.conflicto-…` falsos en la primera pasada. Un cambio real sigue siendo conflicto, como siempre.
- **`/os-setup`, paso 0-a:** el repo de estado se clona con `git clone -c core.autocrlf=false`.
- **Pruebas:** la prueba sin red suma un tercer equipo con las notas en CRLF (sin conflictos y quedan iguales a la nube) y el control de que un cambio real sí se marca.

## 5.2.0 · /os-setup lleva un Personal OS que ya existe a otro equipo

- **`/os-setup`, paso 0:** antes de todo pregunta en el modal «¿Ya tienes un Personal OS en otro equipo?». Si sí, trae la configuración en vez de preguntar todo desde cero (antes, en un segundo equipo, volvía a pedir nombre, zona, festivos, clientes y timesheet y sembraba la plantilla con clientes de ejemplo): (a) clona el repo privado de estado en la misma ruta o deja la carpeta vacía para que las notas bajen de la nube; (b) exporta e importa la config portátil; (c) las credenciales se cargan a mano en el almacén del equipo nuevo (cadena del cerebro con `lib/credenciales.py` y `getpass`, llave con `cerebro-nube.js --llave-importar`), y luego `--registrar` y `--resumen`; (d) `cerebro-sync.js` en simulación y, con OK, `--aplicar`, con el aviso de los `.conflicto-…` si el estado local es más viejo que la nube; (e) regenera las reglas de la organización (`build.py` de reglas-organizacion) y la corteza (`conocimiento-build.js`); (f) salta los pasos 1, 2, 4, 5 y 6 y sigue con el servidor.
- **`os-setup.js --exportar <archivo>`:** copia de `config.json` con el encabezado `_personal_os_portatil`, la fecha, el nombre del equipo y su home. Quita (recursivo) toda clave cuyo nombre lleve token, secret, password, apikey o llave, y «pat» como palabra (`azurePat`, `azure_pat`; «path» y «patrones» no cuentan), y dice cuáles quitó. `equipo.rol` no viaja. No pisa un archivo que no sea una exportación. El archivo se lleva a mano (USB, gestor de contraseñas, correo propio), nunca por carpeta compartida ni Git.
- **`os-setup.js --importar <archivo> [--estado <ruta>] [--rol worker|principal] [--dry]`:** valida el encabezado (un JSON cualquiera se rechaza sin tocar nada), reescribe las rutas que empiezan por el home de origen al home de este equipo respetando `/` y `\`, `--estado` manda sobre `stateDir` (y mueve lo que colgaba del estado anterior), `--rol` fija `equipo.rol` (por defecto `worker`). Un `config.json` previo se respalda como `config.antes-importar-<sello>.json` antes de escribir; si ya era igual, no se toca ni se respalda (idempotente). Escribe `state.flag` y `exigencia.json` si faltan e imprime owner, zona, stateDir, rol y, como aviso, las rutas que no existen en este equipo.
- **Pruebas:** la instalación limpia suma exportar → importar entre dos homes temporales: encabezado, secretos quitados (con el control de que «path» y «patrones» se quedan), sin `equipo.rol`, rutas reescritas con los dos separadores, lo ajeno al home intacto, rol worker, respaldo del config previo, avisos de rutas ausentes, idempotencia, `--estado` y `--rol`, y el rechazo de un archivo sin encabezado.

## 5.1.0 · Dos equipos: vigía de RAM, modo worker y derivar al segundo PC

- **Rol del equipo:** `config.json → equipo.rol` = `"principal"` (por defecto) o `"worker"`. En un worker no corren el barrido automático de correo y Teams, los vigías de arranque (correo, compromisos, reglas, hitos), el brief (ni desde la consola ni como acción del servidor) ni el reloj de RAM; el arranque lo dice en una línea: «equipo worker: vigías apagados». El núcleo de reglas de la organización sí se sigue cargando, porque aplica al código que se construye ahí. Un rol desconocido cuenta como principal y el arranque lo denuncia. `os-setup --rol worker` marca el segundo equipo; la clave se edita en `config.json` (aún no tiene sección en ⚙ Config).
- **Vigía de RAM (`ram-vigia.js`):** el servidor de la consola mide cada minuto la memoria libre y total y escribe `_hooks/ram.json` con latido, nivel (verde, amarillo, rojo), GB libres y totales y los 5 procesos que más pesan (nombre y MB, agrupados por nombre; sin rutas ni argumentos). Umbrales en `config.json → ram` (`amarillo_pct` 15, `rojo_pct` 8, `sostenido_min` 2, `activo`): un nivel sube solo si se sostiene esos minutos y baja en cuanto mejora. La notificación de Windows es nativa (globo de `System.Windows.Forms` en un PowerShell oculto, sin módulos) y sale solo al subir de nivel. Los umbrales y el rol se leen de nuevo en cada ciclo: cambiarlos no exige reiniciar el servidor. `node ram-vigia.js --probar` corre la autocomprobación.
- **Consola:** franja arriba de todas las pestañas en amarillo (memoria baja y qué pesa) y en rojo (además, propone derivar al PC2), y si el reloj deja de latir más de 5 min. Se puede ocultar hasta que cambie el nivel. Nueva ruta `GET /api/ram/estado`.
- **Hook de cada prompt:** en rojo con latido de menos de 3 min inyecta «⚠️ PC1 sin RAM (x GB libres): propón derivar el frente al PC2: primero la skill checkpoint, luego derivar.js»; con el latido de más de 5 min dice que el vigía de RAM no late (CO-070). En verde, en pausa o en un worker no dice nada.
- **`derivar.js`:** pasa el frente al segundo equipo. Simula por defecto; con `--aplicar` lo hace. (a) La rama debe ser `feature|bugfix|hotfix/<CLAVE>-<n>` y no develop/qa/staging/main/master: si no, se detiene sin tocar nada. (b) Agrega por nombre los cambiados y los no rastreados que no estén ignorados (nunca `git add -A`), commit «WIP <CLAVE>: derivado al PC2» y `git push -u origin <rama>`, sin `--force` ni `--no-verify`. (c) personal-os: empuja solo lo ya commiteado y solo si es fast-forward; lo que está sin commit se lista y no se toca. (d) `cerebro-sync --aplicar`. (e) Una línea en la bitácora con la hora y la rama. Cada paso que falla se reporta y los demás siguen.
- **Pruebas:** la instalación limpia suma la elección de nivel con sostenido, la notificación única al subir, el aviso del prompt y el testigo, el modo worker, la validación de rama de `derivar` (protegidas y sin clave se detienen) y que `derivar` sin `--aplicar` no escriba nada en un repo temporal con remoto local.

## 5.0.1 · Tablero de la célula: dos líderes revisan, según quién abre la página

- **status-celula:** `roles.lider` de la célula acepta una lista (p. ej. `["lider1", "lider2"]`). Manda el primero; cuando la página sabe quién la abrió (por su correo o por «¿quién eres?») y esa persona está en la lista, las colas de Revisar y Publicar pasan a su carril. Un texto suelto sigue funcionando igual. La validación de ⚙ Configuración revisa cada nombre de la lista.
- **status-celula · Gantt:** abre en ancho **Compacto** y con el panel de pendientes **oculto** (se abre con «◨ Mostrar pendientes» y se recuerda en el navegador). **Corregido:** estirar o mover una barra no hacía nada porque al tomarla no se calculaban sus columnas de inicio y fin; el asa del borde derecho es más ancha (12 px) y se resalta al pasar el cursor.
- **status-celula · Backlog: la cola no pierde el scroll.** Cambiar de tarjeta ya no redibuja la cola (solo marca la elegida y carga su ficha); al redibujar por aplicar, filtrar o cambios de otros, la cola y la página conservan su posición y la elegida se trae a la vista solo si quedó fuera.
- **status-celula · Backlog: «Sprint activo» primero.** Nuevo alcance (el que abre por defecto) con lo abierto de los sprints activos de los proyectos cliente (`sprint in openSprints()`, campo `jira.campo_sprint`, por defecto `customfield_10020`), agrupado bajo «Sprint activo · nombre · hasta fecha» y luego «Fuera de sprint». Los tableros kanban no tienen sprint: si ningún proyecto tiene uno abierto, pasa solo a «Sin asignar» y lo dice.
- **status-celula · Modo oscuro grafito:** el fondo azul marino pasa a grises neutros (#121417 / #1F2328) con texto #E6E8EB, bordes y acentos más legibles; las cabeceras de día y de tablas también.
- **status-celula · Panel de etiquetas con estilo propio:** ya no depende de los estilos del modal (en «Backlog sin dueño» salía con controles del navegador): chips redondeados con punto de color, creación de etiqueta en una píldora, comentario con foco suave, interruptor para «También en Jira» e historial en tarjetas.
- **status-celula · Etiquetas y notas del equipo:** en la ficha de cada issue (Revisión 1 a 1, Gantt y demás vistas que la abren) y en «Backlog sin dueño» hay un panel para ponerle etiquetas (las base: Nuevo requerimiento, Pausado, Pendiente del cliente, Bloqueado, Duplicado, Revisar con el líder; se crean más con nombre y color) y dejar comentarios del equipo. Todo se guarda en la base del tablero (`etiquetas`, `notas`, `comentarios`) y no toca Jira; cada comentario puede marcarse «También en Jira» (doble confirmación) o pasarse después con «Pasar a Jira». Las etiquetas se ven en las listas y filtran las dos vistas; los cambios de otros llegan en vivo sin pisar lo que se escribe.
- **status-celula · Cabecera en una línea:** el subtítulo ya no se parte (se recorta con «…» y se ve completo al pasar el cursor) y la línea de estado tampoco. Salen «Calendario al …» (solo aparece si el calendario falla) y «Plan compartido» (solo se ve mientras conecta, en solo lectura o si hay un error).
- **status-celula · Días fuera del equipo:** ⚙ Configuración › Calendario tiene una lista de días con **motivo obligatorio** (`celula.dias_fuera: [{fecha, motivo}]`), para una reunión interna o una jornada de la empresa. Ese día no tiene jornada, igual que un festivo: el Gantt no le carga horas, las barras se parten ahí y no cuenta en los días hábiles de colas y SLA. La cabecera y la fila de carga dicen «fuera» y el motivo sale al pasar el cursor. Un día sin motivo no se guarda (validación de la página) ni se arma (`status-celula-tablero.js` sale con error).

## 5.0.0 · «Cerebro real»: el cerebro aprende lo que le dices y lo encuentra por significado

Cierra el plan «Cerebro real» (4.12 a 4.33): grafo, búsqueda por significado con embeddings locales, preguntas por nota, hechos que se destilan solos, nodos de código, modo agéntico, copia cifrada en la nube y «Mi cerebro» en el celular. La medición de tokens del 08-09/12 queda como seguimiento.

- **Landing · «Ahora aprende»:** video de 47 s hecho con HyperFrames (fuente editable en `video/como-aprende/`). La primera vez, sin conocimiento, Claude clona y busca en el código; se le enseña una vez («Para facturar usa APIFacturacion»); eso queda como nota, se parte en trozos y se vuelve vectores; la próxima vez la pregunta se compara con todos los trozos y va directo. Ejemplo ilustrativo, sin datos reales. La cabecera pasa a v5.0.0 y las Novedades resumen 4.12 – 5.0.
- **Uso de IA:** cada sesión guarda cómo nació (`entrada`: `cli` la abrió el usuario, `sdk-cli` un `claude -p` automático como el celular, el barrido de correo o las preguntas del cerebro), para separar las automáticas al medir el ahorro. El índice sube a la versión 2 y se reindexa solo.
- **paso-a-produccion:** en una mesa con varios requerimientos, el paquete puede ir en `final/<CLAVE>/` (antes exigía `final/` a secas).

## 4.33.1 · «Mi cerebro»: selector más chico y letra más compacta en el celular

- El selector Pregunta/Nota es un segmento plano: sin borde por fuera ni por dentro, más bajo y en ~42 % del ancho a 390 px (antes más de la mitad).
- En el celular, la respuesta y la pregunta van a 15 px (antes 17 y 16) y la cabecera a 16 px.

## 4.33.0 · «Mi cerebro» responde con lo de hoy y se actualiza sola

- **Lo de hoy entra a la respuesta:** antes de las notas de la búsqueda, el PC agrega la bitácora del día (y la del último día anterior): solo los resúmenes y los pedidos del usuario, sin notificaciones de tareas, con su hora; primero lo que nombra la pregunta. También agrega el handoff de los frentes que coinciden (`handoff.js match`; raíz en `config.json → movil.handoff_raiz`, por defecto la carpeta del usuario), con el estado actual y los pendientes. Cada nota viaja con su fecha y el modelo sabe qué día es: si dos notas chocan, manda la más reciente. Antes respondía con un plan de días atrás aunque ya se hubiera publicado (`movil.contexto_reciente: false` lo apaga).
- **La página se actualiza sin F5:** el service worker pide siempre lo último publicado (sin la caché HTTP) y, al volver a la app, busca una versión nueva; cuando la encuentra, la página se recarga sola (si hay texto a medio escribir, espera). La app instalada se había quedado con el código de la 4.31 y pintaba «[object Object]» en las fuentes.
## 4.32.0 · «Mi cerebro» rediseñada: la respuesta como ficha

Auditoría UX/UI en cuatro rondas con evaluador independiente y capturas reales: UX 62,5 → 97,5 %, UI 63,6 → 100 %, Marca 75 → 100 %.

- **Fuentes con fecha:** el PC envía cada fuente como `{ titulo, fecha }` (del frontmatter `actualizado`/`fecha`/`creado`, o la fecha de modificación) y la página muestra «Título · 28 nov». El historial viejo, con fuentes como texto, se sigue viendo. El trabajador lee como mucho 16 KB de cada nota y el título también pasa por el filtro de salida.
- **PC apagado a tiempo:** el PC late cada 30 s (antes 60) y la página lo da por apagado a los 75 s (antes 150). Una pregunta que el PC no toma en 60 s lo dice. «Visto hace» y «tardó» se miden con la hora del servidor (cabecera `Date` de Supabase), sin mezclar el reloj del PC con el del celular.
- **Lectura:** el SQL se parte en líneas en el celular, la tabla en lista pone etiqueta y valor en la misma línea, los códigos seguidos no se pisan al tocarlos y en escritorio los párrafos van a 70 caracteres.

- **La respuesta se lee como documento:** la pregunta va como título y la respuesta a todo el ancho, sin burbuja. Bloques de código con «Copiar», tablas (en el celular, como lista de clave y valor), títulos y listas numeradas. Tocar un `código` lo copia; cada respuesta trae «Copiar respuesta». Las fuentes van como lista bajo «Según tus notas».
- **Estado de cada pregunta:** Enviada, En cola, Buscando · N s (suele tardar ~30 s), Respondida · tardó N s, o Sin enviar. Las horas llevan fecha fuera de hoy y hay separadores de día. Franja fija cuando el PC está apagado y cabecera honesta sin red.
- **Corregido:** el modo Nota se quedaba pegado y la siguiente pregunta se guardaba como nota sin responderse; «tardó N s» era falso porque el PC sellaba la respuesta al empezar su vuelta y no al terminar (`cerebro-movil.js`).
- **Aviso honesto:** «Cada pregunta va sola: da contexto». El PC responde cada pregunta sin las anteriores.
- **Sin red:** lo que mandes queda «Sin enviar» y se reenvía al volver la conexión. El borrador sobrevive a una recarga. «Borrar historial» se puede deshacer durante 8 s. Diálogo propio en lugar de `confirm()`.
- **Conectar:** la bienvenida y la pantalla de «desconectado» aceptan pegar el enlace; ya no muestran el comando ni nombres del sistema.
- **Accesibilidad:** bordes de control y verde de estado con contraste AA, Pregunta/Nota de 44 px con flechas, áreas táctiles de 44 px, un solo anuncio para lectores de pantalla, menú y diálogo con teclado. Tokens de espacio, tipo y radios. Caché del service worker `mi-cerebro-v4`.
- La prueba de punta a punta (`movil-pagina.prueba.js`) pasa de 9 a 35 controles.

## 4.31.1 · planear-sprint: los botones flotantes ya no tapan «Preguntar al analista»

- **«🗺 Mapa y flujo esperados» y «Mockups» se apilan encima del botón del analista.** Antes los tres compartían la esquina de abajo a la derecha y el de diagramas quedaba montado sobre «Preguntar al analista». Ahora el del analista va abajo, el primero de los otros a 76 px y el segundo a 124 px (constante `PILA_ABAJO` en `generar_cronograma.py`), con el mismo margen y zona segura del celular que el botón del analista.
- **El panel del chat los tapa al abrirse.** Bajan a `z-index` 69 (el botón del analista es 70 y el chat 71); antes estaban en 9998 y quedaban encima del chat.

## 4.31.0 · El cerebro en el celular, tercera parte: ⚙ Config · Celular

- **Pestaña «Celular» en ⚙ Config de la consola.** Dice qué falta para usar el cerebro desde el celular (Supabase, llave de cifrado del PC, clave publicable y si el PC está respondiendo, con su última vuelta) en el orden en que se arregla.
- **Conectar un celular con un QR.** «Generar enlace» crea el código de un solo uso y lo muestra como QR (más «Copiar enlace»), con cuenta regresiva de 10 minutos. Al conectarse un celular, el QR desaparece solo. El enlace vive solo en esa pantalla: no se guarda ni se escribe en ningún registro.
- **Clave publicable desde la consola.** Se pega en la misma pestaña y va al almacén de credenciales de Windows. El servidor rechaza la clave secreta (`sb_secret_…`) y cualquier JWT que no sea `anon`: esas nunca salen del PC.
- **Celulares conectados**, con «Desconectar» (pide confirmación) y los ya desconectados aparte.
- **Codificador QR** de Kazuhiko Arase (MIT) en `scripts/lib/qr-arase/`, copiado sin cambios con su licencia. Lo envuelve `lib/qr.js`, que devuelve la matriz de módulos; la consola pinta su propio SVG, a píxeles enteros por módulo para que la cámara lo lea.
- `cerebro-movil.js` expone `estadoConsola`, `codigoConsola`, `revocarConsola` y `guardarPublicable`; el CLI (`--codigo`, `--revocar`) usa las mismas funciones. Nuevas rutas del servidor: `GET /api/config/movil` y `POST /api/config/movil/{codigo,publicable,revocar}`, con el mismo token y origen que el resto.
- Pruebas sin red: validación de la clave publicable con sus controles (secreta, service_role, vacía), el código que va al buzón solo como hash y con tope de 60 min, la forma del QR y un id de dispositivo que no es uuid y no llega al buzón.

## 4.30.0 · El cerebro en el celular, segunda parte: la página

- **Página «Mi cerebro»** en `movil/` (GitHub Pages del plugin, la misma para todos; no guarda nada en el servidor que la sirve). Se instala en la pantalla de inicio (PWA) en Android y iPhone. Chat con tu cerebro: escribes una pregunta, tu PC la responde con su IA y te muestra las notas en que se basó; el modo «Nota» guarda lo que escribas en `estado/capturas/`. Muestra si tu PC está conectado; lo que mandes con el PC apagado queda en cola y llega marcado «respondida tarde».
- **Emparejar con un enlace de un solo uso** (`node cerebro-movil.js --codigo`). Sus datos viajan en el fragmento `#`, que nunca llega a ningún servidor, y la página lo borra de la barra al conectar. El celular crea su propio par de llaves y guarda la clave del dispositivo como CryptoKey **no exportable** en IndexedDB.
- **Seguridad de la página:** política CSP estricta (sin scripts en línea ni `eval`, conexiones solo a `*.supabase.co`), sin referer, no corre dentro de otra página, y el texto de las respuestas se escapa antes de darle formato. El service worker solo guarda la cáscara de la página; nunca las llamadas al buzón.
- **Prueba de punta a punta** `pruebas/movil-pagina.prueba.js`: sirve la página en local, la abre en Chromium (Playwright), empareja, pregunta, manda una nota y recarga, contra Supabase real en un esquema de prueba que se borra al final, con capturas a 390 px en tema claro y oscuro.

## 4.29.0 · El cerebro en el celular, primera parte: el buzón cifrado y el trabajador del PC

Base para preguntarle al cerebro desde el celular («¿en qué tabla guardo la cita facturada?») y recibir una respuesta redactada por la IA de tu propio PC. La página del celular llega en la 4.30.0.

- **Buzón cifrado de punta a punta en Supabase.** `cerebro-nube.js --inicializar` crea, junto al esquema del cerebro, las tablas del buzón (privadas, con RLS) y cuatro funciones para el celular (emparejar, enviar, recibir, estado) que exigen el token del dispositivo. Las funciones del PC solo las ejecuta `service_role`. Límite de 30 mensajes cada 10 minutos y 64 KB por mensaje.
- **Cifrado ECDH P-256 + AES-256-GCM, compatible con WebCrypto.** Cada celular tiene su propio par de llaves; la clave de cada dispositivo sale de HKDF atada a su id. Supabase solo ve texto cifrado y horas. La llave privada del PC vive en el almacén de credenciales (`cerebro-movil-llave-pc`).
- **Trabajador del PC (`cerebro-movil.js`).** Corre dentro del servidor de la consola con `config.json → movil.activo: true` (apagado por defecto), cada 10 s: recoge, descifra, busca en el cerebro local (`os-buscar --significado`), redacta con `claude -p` sin herramientas ni hooks (Sonnet por defecto), filtra secretos y números con forma de documento, y responde cifrado citando solo las notas que usó. `nota: …` queda en `estado/capturas/`. Deja un latido para que el celular sepa si el PC está conectado; lo que llegue con el PC apagado se responde al volver, marcado «tarde».
- **Comandos:** `--llave-nueva`, `--codigo` (enlace de emparejamiento de un solo uso), `--dispositivos`, `--revocar <id>`, `--una-vez` y `--preguntar "<pregunta>"` para probar la respuesta sin buzón.
- **Pruebas:** `pruebas/movil-sin-red.js` (cifrado contra WebCrypto, filtro, ciclo contra un buzón falso; entra en la instalación limpia) y `pruebas/movil.prueba.js` contra Supabase real en un esquema de prueba que se borra al final.

## 4.28.0 · La copia en la nube se pone al día sola

- **Sincronización desde el servidor de la consola.** Con `config.json → cerebro.nube_auto.activo: true`, el servidor corre `cerebro-nube.js --sync --aplicar` cada hora, después del grafo. Sin tareas programadas: vive en el mismo reloj que el grafo y los vectores.
- **Seguro por defecto.** Nunca corren dos sincronizaciones a la vez, los borrados locales no se suben solos (falta `--confirmar-borrados` a propósito) y un conflicto no pisa nada: queda en su archivo aparte. El resultado de cada pasada queda en `servidor.log` como `nube: …`.
- Apagado por defecto; requiere el esquema y la llave ya creados (`--inicializar`, `--llave-nueva`).

## 4.27.0 · Las marcas de lo importado viven en el índice

- **Hook más rápido otra vez.** Las marcas `importado` y `duplica` se leen del frontmatter completo al indexar la nota y se guardan como columnas del grafo. `vecinos()` y la búsqueda rápida ya no abren el archivo de cada nota en cada prompt. En una base con cerca de 2.500 notas, la mediana del hook bajó de 138 ms a 50 ms, con el mismo acierto. Una base anterior recibe las columnas sola y se relee una vez.
- **Arreglo.** Las marcas se leían solo de los primeros 2 KB del archivo. Una nota con muchos objetos de código en el frontmatter perdía su marca de importada. Ahora se lee el frontmatter completo al indexar y, como respaldo, hasta 16 KB.

## 4.26.0 · Lo importado de otra herramienta no tapa lo propio

Al traer notas de otra herramienta de memoria al cerebro, la búsqueda las dejaba delante de las notas propias. Ahora una nota marcada como importada pesa menos y un duplicado se omite si su original también salió.

- **Marca `importado`.** Una nota con `importado: <origen>` en el frontmatter pesa por defecto 0,7 veces lo que una propia con el mismo puntaje, tanto en `os-buscar` (texto y significado) como en las notas que se inyectan en cada prompt (`cerebro-grafo.js` → `relevantes`). Se configura en `config.json → cerebro.peso_importadas` (entre 0 y 1; por defecto 0,7).
- **Marca `duplica`.** Una nota con `duplica: "[[ID]]"` se omite del resultado si la nota original también salió; si el original no salió, se conserva.
- **Genérico.** Ningún nombre propio en el código: solo lee las claves del frontmatter (`lib/comun.js` → `pesoImportadas`, `marcasNota`, `marcasArchivo`).
- **Prueba.** La instalación limpia comprueba que con dos notas iguales la propia sale antes que la importada, que un duplicado cuyo original salió se omite y que uno cuyo original no existe se conserva.

## 4.25.0 · El cerebro puede vivir también en la nube, cifrado

El cerebro puede tener una copia en Postgres con pgvector (por ejemplo Supabase), sincronizada entre equipos. El contenido de cada nota se cifra en el equipo antes de subir. Los `.md` siguen siendo la fuente, y el motor local sigue siendo el de por defecto: nada cambia hasta elegir el de la nube.

- **Motor a elección.** `config.json → cerebro.motor = "local" | "supabase"` (por defecto `local`). Los motores implementan la misma interfaz: guardar nota, traer cambios desde una marca, buscar por significado y buscar por palabra. El de la nube habla Postgres normal por `cerebro-nube-pg.py`, que corre con psycopg en su propio venv (`cerebro.nube.python`). Con el motor de la nube, `os-buscar` busca el significado en pgvector.
- **Esquema propio.** `cerebro-nube-esquema.sql`, idempotente y con su rollback, crea el esquema `cerebro` (no `public`) con notas, trozos con `vector(<dimensión real del modelo>)` e índice HNSW, enlaces, dispositivos y meta. Las tablas tienen RLS activo y no dan ningún permiso a `anon` ni a `authenticated`. Lo crea el motor con `node cerebro-nube.js --inicializar`, en una transacción.
- **Cifrado en el equipo.** AES-256-GCM con un nonce aleatorio en cada versión, y la ruta de la nota como dato autenticado. Si cambia un solo byte, el descifrado falla, y sin la llave no se puede leer. Los embeddings, la ruta, el título y el tipo quedan legibles (riesgo aceptado). `--llave-nueva` genera la llave, la guarda en el almacén de credenciales (`cerebro-llave-cifrado`) y deja un archivo de respaldo. `--llave-importar <archivo>` la lleva a otro equipo. Cada equipo comprueba la huella de su llave antes de subir.
- **Sincronización (`cerebro-sync.js`, simula por defecto, `--aplicar`).** Sube lo cambiado según su huella y baja lo que cambió otro equipo. Si los dos cambiaron la misma nota, la versión remota queda en `<nota>.conflicto-<equipo>-<fecha>.md`: se lista y no se pisa nada. Al borrar ese archivo, el conflicto queda resuelto. Un borrado sube como marca, y en los otros equipos el archivo solo va a la papelera con `--confirmar-borrados`. La sincronización se puede reanudar: trabaja por lotes, guarda el estado después de cada lote, y un fallo no detiene el resto ni hace avanzar la marca más allá de lo que no se aplicó.
- **⚙ Config.** `node cerebro-nube.js --registrar` registra la conexión `cerebro` en Bases de datos con `password_en: "almacen"` y la cuenta del almacén en `credencial`. Para Claude fuera del motor, la lectura queda en «me pregunta» y la escritura bloqueada. `--resumen` muestra el motor, la llave, la conexión y lo que hay en la nube.
- **Pruebas.** `cerebro-nube-sin-red.js` entra en la instalación limpia: cifrado, llave en el almacén, motor local intacto y sincronización contra un motor falso en memoria (sube, baja, conflicto, borrado y reanudación). `cerebro-nube.prueba.js` prueba contra Postgres real en un esquema de prueba que crea y borra. Usa notas sintéticas y comprueba que lo guardado en la base no contiene el texto en claro.

## 4.24.0 · Cada subtarea dice con qué modelo de IA ejecutarla

- **planear-sprint: campo `ejecutor`.** Cada subtarea de código trae el modelo sugerido para ejecutarla (Sonnet u Opus) y su porqué, sacados del mapa de criticidad con `criticidad.py --modulos <ids> --modelo --tamano`. Sin mapa de criticidad, la sugerencia es Sonnet. Las reuniones, los documentos y las pruebas manuales no llevan ejecutor. El campo `modelo` sigue siendo el modelo de base de datos.
- **En el cronograma.** El ejecutor se ve como un chip con su porqué. El líder lo cambia entre Sonnet y Opus como borrador, «sin guardar», hasta pulsar «Guardar ejecutor» o aceptar la subtarea. En Jira entra como una línea de la descripción («Ejecutor sugerido»), sin campos nuevos.
- **Validación.** `generar_cronograma.py` valida el campo y da un error claro si viene mal. Un plan sin `ejecutor` se genera igual que antes. Prueba nueva: `scripts/pruebas/planear-sprint-ejecutor.prueba.py`.

## 4.23.0 · Pasada nocturna: la bitácora del día se destila en hechos

Lo importante de un día de conversación queda como hecho aunque nadie haya hecho checkpoint, sin duplicar lo que ya tiene nota.

- **`destilar-bitacora.js` (nuevo).** Lee la bitácora del día y la lista de hechos que ya existen con esa fecha, le pide a `claude -p` (solo lectura: Read, Glob, Grep) un arreglo JSON de 0 a 8 hechos y los escribe el código con `hecho-nuevo.js`. El modelo no escribe archivos. Descarta los títulos que ya existen ese día, los hechos cuyos objetos ya están en uno de hoy (lo dejó el checkpoint), los inválidos y los que parecen traer un secreto. Simula por defecto; con `--aplicar` escribe, deja `hechos/_destilado.json` y una línea en la bitácora. Trae `--probar` con 13 casos de control y no llama al modelo.
- **`hecho-nuevo.js` acepta hechos generales.** `--general` (o `codigo:false` en `procesar`) no exige repo ni objetos; todo lo demás se valida igual.
- **Reloj en el servidor de la consola.** Una vez por noche, pasada la hora configurada, el servidor lanza el destilado (sin tareas programadas de Windows ni rutinas en la nube) y no corre mientras hay brief o barrido. Un fallo espera 2 horas antes de reintentar. Estado en `GET /api/destilado/estado`.
- **Apagado por defecto.** `config.json → cerebro.destilar_auto = { "activo": false, "hora": "22:00" }`; añade `"modelo"` para elegir el modelo. `/os-setup` deja la clave sin pisar lo existente.
- **Prueba de instalación limpia.** Comprueba de punta a punta, con una respuesta simulada del modelo, que un hecho general se escribe y entra al grafo, y que el servidor respeta la hora configurada.
- **El cerebro antes que el código (núcleo §18 y resumen de arranque).** Antes de leer el código de un SP, una tabla, un archivo o un repo, se busca su nombre con `os-buscar`; si los hechos responden, no se lee el código, y lo aprendido se deja como hecho en el checkpoint.

## 4.22.0 · El checkpoint deja lo aprendido del código

Lo que una sesión aprende del código ya no se pierde al cerrar: el checkpoint lo deja como hecho y la próxima sesión llega a él por el nombre del objeto.

- **Paso nuevo en el checkpoint (2-bis).** Si el tramo tocó o leyó código, la skill propone de 1 a 5 hechos de código: qué hace un procedimiento, de qué tabla lee una pantalla o la causa de un error. Cada hecho lleva `repo` y `objetos`. Los muestra y los escribe solo con tu OK. Un tramo sin código no deja hechos.
- **`hecho-nuevo.js`.** Toma la propuesta en JSON y resuelve el id `H-AAAAMMDD-NN`, la ruta del mes y el frontmatter del contrato. Simula por defecto y escribe con `--aplicar`. Si un hecho existente ya nombra el mismo objeto, avisa para ampliarlo en vez de duplicarlo. Valida los identificadores y no escribe nada si alguna propuesta trae errores. Trae `--probar` con 9 casos de control.
- **Prueba de instalación limpia.** Comprueba de punta a punta que un hecho escrito por el checkpoint entra al grafo como nodo de código.

## 4.21.0 · El código tiene nodos

Lo que una sesión descubre del código (qué procedimiento valida qué, de qué tabla lee una pantalla) queda en un hecho o una memoria. Ahora ese saber se encuentra por el nombre del objeto, sin releer el código.

- **Nodos de código.** Las claves `repo` y `objetos` del frontmatter (procedimientos, tablas, archivos y endpoints, escritos tal cual en el código) crean nodos `repo:<nombre>` y `obj:<nombre>`, con una arista `nombra` desde cada nota. Los nodos que ya nadie nombra se quitan.
- **En cada prompt.** Si el texto nombra un repo u objeto conocido, el hook trae primero su nodo y las notas que lo nombran (máximo 2 objetos), antes de los temas y de la búsqueda de texto. La coincidencia es exacta y no distingue mayúsculas. No se buscan identificadores de menos de 4 caracteres. Un prompt sin identificadores recibe lo mismo que antes.
- **Frontmatter.** Ahora se leen listas en bloque YAML (`- valor`) además de las listas en línea.
- **Arreglo.** `--completo` no vaciaba el texto completo: las notas borradas antes de reconstruir seguían saliendo en la búsqueda rápida.
- **Rendimiento.** `vecinos`, `relevantes` y la búsqueda por ruta leen solo las notas que necesitan, no todas.

## 4.20.0 · El cerebro tiene los mismos temas que el mapa

El grafo del cerebro (4.13.0) importaba las notas pero no los temas grandes del mapa de la consola (los nodos de `consola-layout.json`). Un `proyecto: "[[personal-os]]"` quedaba como enlace roto y nombrar un tema no llevaba a ningún nodo.

- **Temas como nodos.** `cerebro-grafo.js` lee `consola-layout.json`. Si un tema ya tiene su nota o su frente, esa nota es el nodo; si no, se crea un nodo de tema (`tema:<id>`). Sus alias (id, nombre y `mapa_proyecto_a_nodo`) resuelven los enlaces que antes se perdían, y los subtemas se unen a su tema padre.
- **Pertenencia.** El `proyecto`/`cliente` de cada nota la cuelga de su tema, igual que en la consola.
- **Frentes del handoff.** Si existe `~/handoff/_indice.json`, cada frente entra al grafo; un frente con el nombre de un tema (`personal-os`) hace de nodo de ese tema y sus menciones son sus conexiones.
- **En cada prompt.** Un comando con argumentos (`/retomar personal os`) busca con sus argumentos (antes se descartaba). Si el texto nombra un tema, se traen el nodo y sus conexiones más recientes, más la búsqueda de texto con el nombre del tema.
- **Relectura segura.** Cambiar lo que se extrae de cada nota fuerza una relectura completa, pero solo en una pasada sin tope de tiempo: el arranque de sesión (2,5 s) nunca borra el grafo.

## 4.19.1 · Los encargos de un script no van a la bitácora

Un `claude -p` que lanza un script propio (el brief, el sueño semanal) hereda los hooks del usuario, y el hook de cada prompt anotaba el encargo en la bitácora como si lo hubiera escrito la persona.

- `prompt-hook.js` se salta el paso de la bitácora cuando el proceso trae `PERSONAL_OS_ENCARGO=1`; el resto de los pasos sigue igual.
- `reminders/brief_matutino.ps1` marca su encargo con esa variable.
- No se usa `disableAllHooks`: el brief necesita el vigía que deja el hook de arranque, y el guardia de bases de datos y producción debe seguir activo.

## 4.19.0 · Modo agéntico: el hilo planea, los agentes leen y ejecutan

Fase 4 del plan «Cerebro real», donde está el ahorro de tokens: en una medición real, el 97 % de los tokens era re-lectura del hilo y el 80 % del consumo salía de sesiones de 300 peticiones o más.

- **`contexto.js`, testigo de contexto en el hook de cada prompt.** Lee de la transcripción cuántos tokens entraron en la última petición (solo la cola del archivo) y deja una línea al cruzar `config.json → contexto.aviso` (200 mil) y otra al cruzar `contexto.fuerte` (400 mil). Avisa una vez por umbral y por sesión.
  - Al aviso: las lecturas grandes pasan a subagentes.
  - Al aviso fuerte: se ofrece checkpoint y `/clear` al cerrar el tramo.
- **`criticidad.py --modelo [--tamano chico|medio|grande]`** (skill `mapa-criticidad`) propone el modelo del agente que ejecuta un cambio, con su porqué. La propuesta va en el plan y el usuario la cambia antes de aprobar.
  - Opus si algún eje de la criticidad combinada llega a `ejecutor.umbral_opus` (4); si no, Sonnet.
  - Un cambio chico (textos, estilos, configuración, una función sin lógica de dinero ni de norma) va con Sonnet aunque el módulo sea crítico. Sin esa regla, un mapa real mandaba 18 de 22 módulos a Opus.
  - Un módulo sin calificar va con Sonnet y un aviso.
- **CORE §18 y preámbulo:**
  - Lecturas grandes y barridos van a un subagente que devuelve la conclusión, y lo puntual se abre por rango de líneas.
  - El código de 2 archivos o más se hace con plan y ejecutor, con el modelo que propone el mapa.
  - El hilo revisa el diff real y la prueba, nunca el resumen del agente.
- Prueba de instalación limpia: el testigo no avisa por debajo del umbral, avisa al cruzar 200 mil y 400 mil, y no repite.

## 4.18.0 · Cada prompt trae sus notas

Fase 3 del plan «Cerebro real»: Claude ya no tiene que acordarse de buscar; las notas relevantes llegan con el prompt.

- **Búsqueda de texto completo en el grafo:** `cerebro-grafo.js` mantiene en `cerebro.db` una tabla FTS5 (BM25, sin tildes) con el título, el cuerpo y **las preguntas que responde cada nota**, y la actualiza por partes junto con el grafo. Las preguntas generadas traen los sinónimos, así que esta búsqueda de milisegundos recupera casi lo mismo que la de significado.
  - `relevantes(texto)` busca con prefijos, para las formas de una misma palabra, y les baja el peso a los índices.
  - `--relevantes "<texto>"` la expone por línea de comandos.
- **`prompt-hook.js`, paso «cerebro»:** inyecta punteros (ID, título y ruta) a las 3 o 4 notas más relevantes, con un tope propio de 1.500 caracteres, en unos 60 ms.
  - No inyecta nada si el prompt tiene menos de 5 palabras, si es un comando (`/…`) o si es un aviso de agente (`<…>`).
  - Se apaga con `config.json → cerebro.inyeccion.activo = false`.
- **Medido** con las preguntas de prueba, mirando lo que se inyectaría:

  | Conjunto | Nota correcta entre las inyectadas | En 1.er lugar |
  |---|---|---|
  | Prueba (30) | 20 (67 %) | 15 |
  | Validación (15) | 11 (73 %) | 10 |
- **`cerebro-vectores.py --pasada-preguntas` lanza a Claude con los hooks apagados** (`--settings '{"disableAllHooks": true}'`). Con los hooks encendidos, el prompt-logger anotaba el encargo en la bitácora como si fuera un prompt del usuario, y los hooks le inyectaban contexto que no aportaba. `--bare` no sirve porque exige clave de API.
- **Prueba de instalación limpia:** una pregunta real trae su decisión, y ni un prompt corto ni un comando inyectan nada.

## 4.17.0 · Las notas nuevas reciben sus preguntas solas

Sin esto la búsqueda se degradaba: cada nota nueva o cambiada quedaba sin las preguntas que la hacen encontrable con otras palabras.

- **`cerebro-vectores.py --pasada-preguntas`** escribe las preguntas de las notas pendientes (sin preguntas, o con huella distinta a la de cuando se escribieron), une e indexa.
  - **Claude corre en modo headless y SIN herramientas:** el código lee el comienzo de cada nota, arma el encargo, valida la respuesta línea por línea y escribe el archivo; el modelo solo redacta. No hay permisos que abrir.
  - Deja un testigo en `_preguntas/ultima.json`: cuándo corrió, cuántas notas, cuántas líneas ilegibles y cuántas quedan.
- **El servidor de la consola la dispara** después del grafo y los vectores de cada hora, solo si `config.json → cerebro.preguntas.auto` es `true`, en día hábil y en jornada, y como mucho una vez cada `cada_horas` (24 por defecto).
  - `tope_notas` (40 por defecto) limita cada pasada.
  - `excluir` deja fuera rutas, por ejemplo la carpeta de un conjunto de prueba.
  - `modelo` es `sonnet` por defecto.
- Prueba de vectores: controles de la reparación del doble codificado (repara lo dañado y no toca un texto sano con tildes).

## 4.16.0 · Cada nota sabe qué preguntas responde

La búsqueda combinada se quedó en una meseta: la nota correcta salía entre las 5 primeras en 20 de 30 preguntas. Lo que faltaba eran huecos de vocabulario que un modelo chico no cruza solo («reporto las horas» contra «timesheet»).

- **Preguntas por nota (técnica doc2query):** para cada nota, agentes escriben de 4 a 6 preguntas que la nota responde, con otras palabras. Se guardan aparte, en `<os-home>/cerebro-preguntas.json`, atadas a la huella de la nota: **las notas no se tocan**. Al indexar, cada pregunta es un trozo más.
  - `cerebro-vectores.py --unir-preguntas` une las partes `_preguntas/lote-*-parte-*.jsonl` y repara el texto con doble codificado (UTF-8 leído como Latin-1, típico de scripts en Windows); dice cuántas preguntas reparó y si alguna sigue dañada.
  - `--pendientes` lista las notas sin preguntas o con preguntas viejas, para la pasada periódica.
- **Síntesis como trozo propio:** el título legible (el H1, o el nombre del archivo sin guiones) más el resumen del frontmatter (`description`, `tema`, `titulo`) forman un trozo aparte. Antes se perdían al quitar el frontmatter.
- **`os-buscar.js` usa las palabras de la pregunta:** con `--significado`, las palabras con contenido de la pregunta entran a la búsqueda exacta como términos secundarios, a la mitad de peso. Una nota sin el término pero con dos o más de esas palabras también entra.
- **Los índices pesan menos:** `MEMORY.md`, el handoff, el tablero y los archivos viejos de decisiones, riesgos y compromisos apuntan a la respuesta, pero no la contienen (CO-121), y le quitaban lugares arriba a la fuente.
- **Medido:**

  | Conjunto | Entre las 5 primeras | En 1.er lugar | Encuentra |
  |---|---|---|---|
  | Prueba (30 preguntas reales) | 18 → **24 (80 %)** | 13 → **18** | 23 → **27** |
  | Validación (15 preguntas que no se usaron para ajustar) | 9 → **11 (73 %)** | 5 → **9** | — |

  Se probó y se descartó: propagar relevancia por el grafo (en primer lugar bajaba de 15 a 9), una raíz liviana del español (sumaba ruido) y más peso semántico (bajaba «encuentra»).

## 4.15.0 · La búsqueda entiende el significado

Fase 2 del plan «Cerebro real»: encontrar lo que se escribió con otras palabras.

- **`cerebro-vectores.py`**: trocea las notas del grafo (unos 900 caracteres por trozo, sin frontmatter), calcula el embedding de cada trozo con un modelo local en CPU y lo guarda en `cerebro.db` (tabla `trozos`). Reindexa solo las notas cuya huella cambió.
  - **Búsqueda:** embeber la pregunta y ordenar por el mejor trozo de cada nota (coseno, fuerza bruta).
  - **Modelo elegido midiendo** contra 30 preguntas reales: `potion-multilingual-128M`, un modelo estático. Acertó más que MiniLM (entre los 5 primeros, 14 contra 12; sinónimos, 6 de 12 contra 4), indexó 896 notas en 23 s contra 692 s y usa menos memoria.
  - **Cálculo liviano:** las consultas no cargan `fastembed`. Usan `tokenizers` y `numpy` con la tabla del modelo en `mmap`, y dan exactamente el mismo vector (prueba `cerebro-vectores.prueba.py`). Importar `fastembed` y cargar el modelo tomaba de 7 a 12 s por consulta; ahora, unos 4 s, casi todo en cargar el tokenizador.
- **`os-buscar.js` fusiona** la búsqueda exacta con la de significado por posiciones (RRF). Lo hallado solo por significado sale con «≈» y su fragmento. Con `--significado "<pregunta>"` la parte semántica recibe la pregunta completa; con menos de 4 palabras pesa 0,35, porque con una palabra suelta es débil. CORE y preámbulo ya piden buscar con la pregunta.
  - **Medido:** encuentra 23 de 30 (antes 14), en primer lugar 13 (antes 6), entre las 5 primeras 18 (antes 12), y encuentra 7 de 12 preguntas escritas con otras palabras (antes 0).
- El servidor de la consola reindexa los vectores cada hora, después del grafo.
- **Opcional, se activa en `config.json → cerebro.embeddings`:**
  - `python`: el Python de un venv propio con `fastembed` y `numpy`;
  - `modelo`: por defecto, el de potion;
  - `dir_modelo`: carpeta local con `model.safetensors` y `tokenizer.json`, para no depender del caché temporal.
  
  Sin esa configuración, la búsqueda sigue siendo la exacta. La indexación usa 2 hilos y lotes chicos para equipos con poca RAM libre.

## 4.14.0 · La búsqueda ordena por relevancia

- **`os-buscar.js` da una sola lista ordenada por relevancia**, no secciones por carpeta en el orden en que se recorrían (el estado primero, con la bitácora entera). El puntaje lo calcula el código:
  - por cada término, aparecer en el nombre, el título o el `id`/`name` del frontmatter vale mucho más que en el cuerpo, y en el cuerpo cuenta 1 + log(1 + veces);
  - se premia que aparezcan varios términos distintos;
  - las notas-objeto (decisiones, alcances, riesgos, compromisos, normativas, requerimientos, personas) y la memoria pesan más; la bitácora y los registros por día, mucho menos;
  - se compensa el largo y lo reciente recibe un empujón leve.
- **Muestra los 25 primeros** (`--todo` muestra todo) y cuenta cuántos quedaron fuera y cuántos de ellos son de la bitácora. Una búsqueda devolvía hasta 500 archivos; ahora, como máximo, 25 más los vecinos, con menos tokens.
- Los vecinos del grafo salen de las 5 notas más relevantes, no de las que más veces repiten la palabra.
- Medido con la prueba de recuperación (30 preguntas de casos reales): la nota correcta entre las 5 primeras pasó de 1 a 12 y en primer lugar de 0 a 6; en las preguntas con la palabra exacta, de 1 a 11 de 15 entre las 5 primeras.
- Prueba de instalación limpia: una decisión con el término en el título le gana a una bitácora que lo repite 40 veces.

## 4.13.0 · El cerebro tiene grafo

Hasta aquí los enlaces `[[...]]` entre notas solo servían para dibujar la consola: nada los recorría para decidir qué leer. Es la fase 1 del plan «Cerebro real».

- **`cerebro-grafo.js`**: los nodos son las notas del estado, la corteza, la memoria persistente y las carpetas de `busqueda.fuentes`. Las aristas son los `[[enlaces]]` (tipo «enlaza») y las menciones de IDs en el texto, como «ver D-068» (tipo «menciona», pesan menos). La bitácora y los registros por día (`whatsapp/`, `correo/`) quedan fuera: mencionan todo. Los bloques de código no cuentan como enlaces, y un `[[AAAA-MM-DD]]` apunta a la bitácora, no a otra nota con esa fecha.
- **Almacén:** el SQLite integrado de Node (`node:sqlite`, Node 22+) en `<os-home>/cerebro.db`; donde no existe, el mismo grafo en `cerebro-grafo.json`. Se actualiza por partes: solo vuelve a leer la nota cuyo tamaño, fecha y huella cambiaron.
- **Consultas:** `--vecinos <ID|ruta>` (con `--json`, `--tope` y `--con-hechos`) y `--testigo`. `os-buscar.js` agrega «vecinos en el grafo»: notas a un salto de las que más coinciden, que no tienen la palabra buscada (`--sin-vecinos` las quita).
- **Actualización:** `session-init.js` lo pone al día al arrancar, con 2,5 s de presupuesto, y el servidor de la consola lo hace cada hora en un proceso aparte. Si queda a medias, viejo o falla, el arranque lo dice en una línea (testigo).
- **Hechos destilados:** contrato `estado/hechos/README.md` para guardar como notas propias y enlazadas los hechos que solo quedaron en la bitácora. Las notas de tipo `hecho` no salen como vecinos salvo con `--con-hechos`.
- Prueba de instalación limpia: el grafo se construye en una instalación nueva, resuelve un enlace, ignora el de un bloque de código y deja el testigo callado.

## 4.12.0 · Lo que inyectan los hooks llega entero

Claude Code corta en 10.000 caracteres cada salida de hook (no se puede subir): lo que pasa de ahí lo guarda en un archivo y al modelo solo le llega la ruta con una vista previa de 2.000 caracteres, sin pedirle que lo lea. En una instalación con uso real se perdían así, en silencio, la mitad del preámbulo y el núcleo de la empresa (unos 15.000 caracteres en el arranque), casi todo el vigía de compromisos (más de 60.000) y los hitos de cada prompt (unos 15.000).

- `lib/comun.js`: `salidaHook(texto, nombre)` y `topeHook(nombre)`. Cada salida de hook pasa por un tope (9.000 caracteres, 4.000 los hitos; se ajusta en `config.json → hooks.topes`, nunca por encima de 9.500). El texto completo queda siempre en `<os-home>/_hooks/<nombre>.md`. Si no cabe, se corta en un salto de línea y se agrega un testigo con lo omitido y la ruta para leerlo.
- `session-init.js`: ya no inyecta el núcleo de reglas de la organización. Ahora lo entrega `reglas-scan.js`, con su propio tope (cada hook se mide por separado). El vigía va primero y, si algo se recorta, es la cola del núcleo. `--sin-nucleo` da solo el vigía.
- `alcances-scan.js`: si el informe no cabe, el hook entrega un **vigía compacto**: una línea por alcance con sus dos primeros hallazgos y cuántos más hay, los críticos primero. El detalle y la acción de cada hallazgo quedan en `_hooks/vigia.md`. `--completo` da el informe entero a mano.
- Hitos de cada prompt **ordenados por urgencia**: hoy, mañana, antes del próximo día hábil, avisos y al final lo vencido (lo más reciente primero). Antes salían en el orden de las notas y lo de mañana podía quedar fuera de la vista previa.
- `os-buscar.js` barre también la **corteza** (`config.json → conocimiento.dir`) cuando vive fuera del estado. Antes ninguna lección CO-### aparecía en la búsqueda; lo destapó la prueba de recuperación del plan 5.0.
- Prueba de instalación limpia: controles de `salidaHook` (lo que cabe sale intacto, lo largo queda bajo el tope con su aviso y su archivo, vacío no produce nada) y que la salida de cada hook de arranque y de cada prompt quede por debajo de 10.000 caracteres.

## 4.11.1 · La hora de los hitos se ve en el vigía

- `alcances-scan.js`: en la 4.11.0 un hito con hora (`2026-12-02 07:30 | …`) se reconocía pero perdía la hora en el texto del aviso. Ya la muestra delante.

## 4.11.0 · El brief y la prioridad #1 desde la consola

- **Barra del brief arriba de la pestaña HOY, con el botón «Generar brief»** (`plantillas/brief-consola.js`; solo en HOY, en las otras pestañas no aporta): dice de cuándo es el último brief, lanza la acción `brief` de `config.json → servidor.acciones` en segundo plano, muestra el avance con barra animada y reloj, y recarga la consola al terminar. Un brief a la vez: un segundo clic devuelve el que ya corre. Si no hay acción `brief` configurada, el botón no aparece.
- **La consola pregunta la prioridad #1 del día**, como hacía el brief en la sesión: en HOY, con las 2-4 opciones que el brief deja en `estado/_datos/prioridad-propuesta.json` (la recomendada primero) más «Otra». Nada se guarda hasta «Guardar»; «Ahora no» la calla hasta la próxima propuesta. Debajo de la prioridad, «Fijar / Cambiar la prioridad de hoy» la abre cuando se quiera.
- `os-servidor.js`: acciones propias `brief-consola` y `prioridad-fijar` y `GET /api/brief/estado`. Al terminar el brief reconstruye la consola. La prioridad elegida se escribe en `_datos/prioridad.json` (conserva los otros ámbitos si son de hoy), la propuesta queda marcada como resuelta y la elección va a la bitácora, y dice si fue distinta de la recomendada.
- `build-consola.js`: el aviso de «prioridad sin fijar» manda al botón «Generar brief». Y un ámbito sin #1 propia muestra la del día que sí esté fijada: con el filtro en «Ambas» y la #1 fijada en «Laboral», la consola decía «sin fijar».
- **`brief-diario` mira en qué está trabajando el usuario antes de proponer la #1**: lee las líneas `OS:` de la bitácora de hoy y de ayer y el índice de frentes del handoff. El frente con más trabajo del día entra siempre como opción, y lo que se entrega o presenta mañana a primera hora cuenta como de hoy. Nació de un brief que propuso cuatro #1 sin la que llevaba todo el día en otra sesión.
- `consola.html`: la caja amarilla de avisos ya no se pinta vacía en HOY cuando no hay avisos (`display:grid` le ganaba al atributo `hidden`).
- `alcances-scan.js`: un hito con hora (`2026-12-02 07:30 | …`) ya no se descarta en silencio; la hora va delante del texto del hito.
- **Para usarlo**, el comando de la acción `brief` debe correr Claude en headless y escribir la propuesta en `prioridad-propuesta.json` (`{fecha, generado, opciones:[{ambito, v, note, recomendada}]}`) en lugar de preguntar.
### Barrido automático de correo y Teams

- **El servidor de la consola barre el correo y Teams solo**, cada `correo.barrido_auto.cada_min` minutos (por defecto 60) en días hábiles y dentro de `correo.jornada`, contados desde el último barrido registrado: si se barrió a mano, el reloj se corre. Corre la acción `barrido` de `servidor.acciones` con `-Modelo <correo.barrido_auto.modelo>` (un modelo ligero gasta menos del límite), nunca mientras corre el brief y sin reintentar en bucle si falla. `GET /api/barrido/estado` y la acción propia `barrido-ahora` para lanzarlo a mano.
- **Lo nuevo sale en cualquier chat, una vez por chat**: `correo-scan.js` lee `correo/novedades.json` (lo urgente y de prioridad del día que deja el barrido) y el hook de cada prompt lo muestra en la primera respuesta de cada sesión; lo ya mostrado se apunta por `session_id` en `correo/vistos.json` (se poda a 2 días). `prompt-hook.js` le pasa el evento.
- **Se acabó el «no has revisado el correo hace X horas»** con el barrido automático encendido: solo avisa si el automático se atrasa más de 2,5 intervalos (servidor caído o barrido fallando) o si el buzón leído no es el del dueño.
- `os-servidor.js`: brief y barrido comparten un solo administrador de trabajos en segundo plano (uno de cada tipo a la vez, estado consultable, reconstruye la consola al terminar).
## 4.10.0 · Mapa y flujo de lo esperado dentro del cronograma del planning

- **`planear-sprint` pone siempre, dentro del cronograma, lo que se espera del desarrollo**: botón «🗺 Mapa y flujo esperados» con dos pestañas. El dev ve ahí dónde va cada cosa y qué flujo se espera, sin archivos sueltos. Se marca «propuesta» y cada pieza sale del código leído en la Fase 1.
  - **Mapa de componentes** con un fork de Archify (repo, clase, tabla, SP, servicio externo; lo nuevo con etiqueta «NUEVO» o «CAMBIA»; tarjetas «Qué cambia», «Qué revisar» y «Dónde tocar»).
  - **Flujo esperado** con el motor de carriles de `paso-a-produccion`. El mismo `flujo.json` se actualiza al final con lo construido.
- **Fork de Archify** (`planear-sprint/vendor/archify`, desde github.com/tt-a1i/archify, commit `3dccf81`, licencia MIT), auditado antes de incorporarlo: sin el análisis de código ni la subida de imágenes a GitHub, sin consulta de actualizaciones ni avisos remotos, y su SKILL.md no se registra como skill. Origen y cambios en `ORIGEN.md`.
- **`scripts/mapa_esperado.py`** rechaza los specs que sacarían información del equipo (logos con URL, `meta.repository`, `sources`), fuerza el español y quita los enlaces de feedback del autor, y solo corre `finalize`. Requiere Node 18+ y Chrome o Edge.
- `generar_cronograma.py`: campo opcional `diagramas` en `plan.json` (se publica con `files`, como los mockups).
- `carriles.py`: `--versiones interno` para la planeación, la hoja se adapta al ancho en pantalla (el PDF no cambia) y el pie dice «versión interna».
- Auditor de `maestro-skills`: ignora el código de terceros en `vendor/` y `node_modules/`, y ya no toma una versión de npm (`paquete@3.15.0`) por un correo.

## 4.9.0 · Flujograma de carriles interno y para el cliente en todo paquete

- **Nuevo entregable obligatorio `flujograma` en `paso-a-produccion`** y **anexo obligatorio en `informe-desarrollo`**: un diagrama de carriles (swimlane, flujograma interfuncional, BPMN simplificado) del flujo de punta a punta, con una franja por actor, pasos numerados, decisiones, lo que termina bien, lo que falla y lo parametrizable.
- **Dos versiones desde un solo archivo**: `flujograma-interno` (con tablas, servidores y bases) y `flujograma-cliente` (sin nada técnico: ni tablas, servidores, bases, archivos, parámetros, nombres de servicios ni códigos de estado). Cada texto técnico lleva su variante `{"interno": …, "cliente": …}`.
- **`scripts/carriles.py`** genera HTML animado y PDF A3 con la marca de `paso_produccion.marca`, una imagen por hoja en `carriles-vista/` para revisarla, y **no escribe la versión cliente mientras quede algo técnico** (dice qué texto corregir). Formato del spec en su docstring: hojas de carriles y hojas de bloques (línea de tiempo del día, estados, tablas, notas).
- Para recibirlo en un paquete existente, agrega a `paso_produccion.entregables` la línea `flujograma` de `config-ejemplo.yaml`. 7 pruebas nuevas, con controles positivos y negativos del verificador.

## 4.8.1 · /code-review de revisar-pr usa los repos de la mesa

- **El clon sale de la mesa de trabajo**: `code_review.py` busca el `MESA.json` de la carpeta actual o hacia arriba (o `--mesa`) y usa `repos/<carpeta>` del repo del PR. `code_review.clones` queda solo para revisar fuera de una mesa.
- **Si a la mesa le falta el repo** sale con código 4 y deja en `agregar_a_mesa` la entrada para `MESA.json`; el líder lo baja con `mesa-clonar.ps1 -Fase clonar` (salta lo que ya existe y el PAT no pasa por el chat).
- Los nombres de repo con espacios codificados en la URL (`%20`) se comparan decodificados. 28 pruebas en verde.

## 4.8.0 · revisar-pr suma la pasada de /code-review de Claude Code

- **Paso 3b de `revisar-pr`: `/code-review` sobre la rama del PR, en las tres variantes** (completa, IA + humana y regla mínima). Corre en el clon local del líder sobre `<remoto>/<destino>...<remoto>/<rama>`, el mismo diff que el PR contra la base común. Solo `git fetch`: nunca checkout, `--fix` ni `--comment` (publicar en Azure DevOps no está documentado).
- **`scripts/code_review.py`** resuelve el clon en `revision_pr.code_review.clones` (repo → ruta), comprueba que el remoto del clon sea ese repo, valida los nombres de rama (nada que git lea como opción) y hace el fetch. Si no aplica (apagado, sin clon, remoto distinto, fetch fallido) sale con código 3 y el motivo; la revisión sigue sin esa pasada y el informe lo dice.
- **Sus hallazgos pasan el mismo filtro que los demás**: se anclan en la vista numerada tachada (grupo `code-review`), pasan por `verificar_hallazgos.py` y, en la variante completa, por el refutador; se marcan «(/code-review)» en el informe y en el expediente. En la regla mínima piden «revisa esto», nunca devuelven el PR solos, y los CA siguen siendo del líder.
- **Excepción de seguridad declarada**: `/code-review` lee la rama sin tachar (los subagentes revisores siguen viendo solo el diff tachado). Se apaga con `code_review.activo: false`. La `cita` de cada hallazgo se copia de la vista tachada, nunca de la salida de `/code-review`.
- **Sección hermana `revision_pr_local`** en `fuentes.yaml`: lo propio del usuario (los clones) se suma encima de `revision_pr` cuando esa sección la genera otra herramienta (`reglas-organizacion`), sin que la regeneración lo borre.
- `revision_ia.py unir --code-review "<una línea>"` deja en el informe si corrió y cuántos hallazgos trajo, o por qué se saltó.
- Pruebas: control positivo con fetch real contra un repo local, y controles negativos (apagado, sin clon, ruta que no es git, remoto de otro repo, rama que empieza por «-»). 25 en verde.

## 4.7.0 · Pestaña Uso de IA: tokens por semana, por ámbito y lo que cuesta el Personal OS

- **Pestaña Uso de IA en la consola** (`plantillas/uso.js`). Límite semanal del plan con su reinicio y la ventana de 5 horas; tokens de la semana (cuánto es contexto re-leído y cuánto salida); costo equivalente por API; barras por día repartidas en laboral, personal y mixto (con leyenda, detalle al pasar el mouse y vista de tabla); reparto por ámbito; las 15 sesiones que más gastaron; y el costo estimado del Personal OS. Selector de semana (lunes a domingo, en la zona del usuario).
- **`scripts/uso-ia.js`** lee los registros de Claude Code (`~/.claude/projects/**/*.jsonl`): la primera vez los indexa en `<os-home>/_uso/indice.json` (en segundo plano; la pestaña muestra el avance) y después solo lee lo que se agregó, en menos de un segundo. El ámbito de cada sesión sale de `config.json → ambitos.carpetas`; las de la carpeta central se clasifican por tema con `config.json → uso.temas.{laboral,personal}` (título y primeros prompts) y lo que no tiene tema claro queda como mixto. El costo del OS suma lo fijo de cada petición (`uso.fijos`: instrucciones globales, reglas sin `paths`, núcleo) y lo que inyectan los hooks y se vuelve a leer; se presenta como estimado.
- **`scripts/uso-limites.js`**: Claude Code solo entrega el uso del plan (`rate_limits.five_hour` y `seven_day`) a la línea de estado. Este script se pone como línea de estado envolviendo la que ya exista (`node uso-limites.js -- <tu línea de estado>`), guarda el dato en `<os-home>/_uso/limites.json` y le pasa el mismo JSON a la original. Si algo falla, la línea de estado sigue igual.
- Servidor: `GET /api/uso[?semana=AAAA-MM-DD]`.
- **Timesheet del día en Mandos** (`plantillas/timesheet-mandos.js`): «Generar borrador» pide al comando del usuario (`config.json → servidor.timesheet.borrador`) los tramos del día armados desde la bitácora; se revisan y editan en una tabla (horas, clave, categoría, cliente, qué se hizo, huecos para completar) y solo «Aceptar y llevar al libro» los manda a `servidor.timesheet.aceptar`. El borrador sin aceptar se guarda en el navegador por fecha. Servidor: `GET /api/timesheet/borrador?fecha=` y `POST /api/timesheet/aceptar` (token y origen; solo la fecha y los tramos, sin argumentos libres).
## 4.6.0 · Pestaña Aprendizaje: las lecciones del sueño se responden como una lección

- **Pestaña Aprendizaje en la consola** (`plantillas/aprendizaje.js`, la inyecta `os-servidor.js`). La aureola (un átomo con cara que reacciona a cada respuesta) en el centro, la corteza repartida por toda la pantalla y una tarjeta por cada propuesta del sueño: → aprender, ↑ como criterio, ← descartar (deslizando, con los botones o con las flechas; Ctrl+Z deshace). Mientras se responde, solo llevan nombre las notas con las que se conectaría la lección actual y las que se acaban de enlazar; la leyenda de las tres respuestas va arriba a la izquierda.
- **Nada se escribe hasta «Finalizar lección»** (CO-045): las respuestas son un borrador visible («N sin aplicar») que se puede deshacer o descartar, y al confirmar se aplican de una vez. Al final, una animación muestra las lecciones nuevas en elipse, enlazadas a las notas que ya existían, con el resumen de aprendidas, criterios, conexiones y archivadas.
- **`scripts/corteza-aprender.js`** lee las propuestas pendientes y aplica las decisiones con el procedimiento de la curaduría: un ajuste guarda la nota anterior en `_historial/` y la reescribe; una nueva pasa a la corteza con `estado: vigente` y `aprobada`; criterio fija `nivel: criterio`; descartar la mueve a `_propuestas/_descartadas/`. Nada se borra; cada decisión se aísla (si una falla, las demás siguen y se informa cuál) y todo se valida antes de tocar un archivo. Queda registro en `_propuestas/_decisiones-<fecha>.json`. Las propuestas que una revisión a mano dejó esperando más casos salen como «en espera» y solo se incluyen si se marca la casilla.
- Servidor: `GET /api/aprendizaje` y la acción `aprendizaje-decidir` (token y origen, como todas); después de aplicar regenera las reglas de la corteza (`conocimiento-build.js`, sin eso lo aprobado no llega a las sesiones) y reconstruye la consola.
- **Omitir (↓):** deja la propuesta sin decidir; sigue pendiente para la próxima lección. «Finalizar lección» aplica lo respondido aunque no se haya terminado: lo que falta queda pendiente.
- **Las respuestas sin aplicar sobreviven a una recarga:** se guardan en el navegador como borrador y se recuperan al volver a la pestaña; se borran al aplicar o al descartar.
- **Un ajuste que es solo un agregado se suma, no reemplaza.** Si la propuesta dice «Se suma a CO-0xx: …», la nota vigente conserva título y regla, recibe el párrafo nuevo y los casos nuevos, une fuentes y casos. Elegir «criterio» para el agregado de una nota dura no baja la nota: marca solo ese párrafo como _(criterio)_. Las propuestas curadas como nota completa siguen reemplazando a la vigente, con la anterior en `_historial/`.
## 4.5.0 · Tema de la terminal según la marca activa

- **La terminal se viste con la marca, desde la configuración.** `<stateDir>/config/marca/terminal.json` guarda una o varias marcas (colores, logo para marca de agua, ícono) y cuál está activa. `scripts/marca-terminal.js` lo aplica todo: sin `--aplicar` muestra el plan; `--iniciar` crea el archivo desde la plantilla; `--marca <id>` aplica otra. Comando `/marca-terminal`.
- **Windows Terminal:** esquema y tema «Marca <nombre>» (barra de pestañas en el color principal, pestaña activa clara), ícono y marca de agua en todos los perfiles. Las imágenes se copian con un sufijo por contenido, porque Windows Terminal guarda en caché la imagen por ruta y no mostraba los cambios.
- **Claude Code:** un mod (`plantillas/marca-terminal-mod/`) que se copia a `~/.claude/marca-terminal/mod/` y se carga en toda sesión por `CLAUDE_CODE_PLUGIN_DIRS`. Pinta la línea de estado en el color principal y en negrita con una franja de la marca, pone una barra vertical en las respuestas, quita el fondo gris de los mensajes del usuario (barra gris y negrita) y escribe la marca sobre la bienvenida. Los colores van en `hooks/marca.ts`, que el script genera: la plantilla no lleva colores propios.
- **PowerShell y CMD:** prompt con el bloque de la marca, la carpeta y la rama de git. En `$PROFILE` va entre marcadores y en ASCII (PowerShell 5.1 lee sin BOM como ANSI); el resto del perfil no se toca. CMD usa la variable de usuario `PROMPT`.
- **Si la ventana se cierra sin querer, no se pierden las pestañas.** Windows Terminal queda con `firstWindowPreference: persistedLayoutAndContent`: al reabrir vuelven las mismas pestañas, cada una en su carpeta y con su texto; el prompt de PowerShell y el de CMD le informan la carpeta (OSC 9;9). Cerrar varias pestañas pide confirmación (`warning.confirmCloseAllTabs`). Las sesiones de Claude Code no se reabren solas: la pestaña vuelve a su carpeta y se retoma con `claude --continue`.
- **Se prende, se apaga y se previsualiza en ⚙ Config · Terminal.** Dos interruptores («Tema de la marca» y «Restaurar pestañas al reabrir») y el selector de marca; la previsualización (Claude Code y PowerShell con los colores de la marca, o como vienen de fábrica) sigue a lo que eliges y nada se aplica hasta Guardar. Apagar el tema deja Windows Terminal, PowerShell y CMD como de fábrica y Claude Code deja de cargar el mod; si restaurar sigue prendido, los prompts quedan normales pero siguen informando la carpeta. Servidor: `GET/POST /api/config/terminal`; script: `--estado` y `--config-dir`.
- **Tus marcas se ven y se editan en la misma pestaña.** Lista de marcas con sus colores, «+ Nueva marca» y un editor por marca: nombre, nombre corto (la franja), lema, los 12 colores con selector y código, la marca de agua y el ícono (se suben como PNG, hasta 2 MB, y se verifica la firma), la opacidad y la posición. La previsualización, en una columna fija a la derecha, sigue al borrador con las imágenes reales. Guardar la marca activa con el tema prendido la reaplica; la activa no se puede quitar. Enlace directo `#config&terminal/<marca>`. Servidor: `POST /api/config/terminal/marca` y `GET /api/config/terminal/imagen`.
- **Marcas protegidas con código de acceso y paletas de referencia.** Una organización puede repartir su marca (colores, logo e ícono) dentro del plugin, cifrada: `marca-terminal.js --empaquetar <id> --salida plantillas/marcas-protegidas/<id>.marca` (AES-256-GCM con clave derivada por scrypt; el código no se guarda en ninguna parte). Quien tenga el código la abre en ⚙ Config · Terminal («¿Tienes un código de acceso?») o con `--desbloquear`, que lo lee por stdin o lo pide sin mostrarlo; el código se normaliza (sin tildes, mayúsculas, espacios ni signos) y uno equivocado no abre nada. Quien no tenga código parte de una de las 5 paletas de `plantillas/marca-terminal-referencias.json` (`--referencias`, `--iniciar --referencia <id>`), sin logo. `/os-setup` tiene el paso 7-bis para esto y nunca pide el código en el chat. Servidor: `POST /api/config/terminal/agregar` (el código va al script por stdin y no se registra).
- **Las marcas son transversales: pestaña propia ⚙ Config · Marcas.** El registro `<config>/marca/marcas.json` (`scripts/lib/marcas.js` y el comando `scripts/marcas.js`) guarda cada marca con su **ámbito, laboral o personal**, sus 12 colores, el **logo para documentos**, la marca de agua y el ícono, y una predeterminada por ámbito. Sirve para documentos, presentaciones, artefactos y la terminal: **CORE §16-bis** pide, antes de generar un entregable, `marcas.js --elegir --ambito <laboral|personal>` y, si hay más de una, preguntar en el modal con todas las opciones, la del ámbito preseleccionada y «Sin marca»; `--obtener <id>` da colores y rutas de logo. La pestaña Marcas tiene las marcas agrupadas por ámbito, el editor (con ámbito y «predeterminada»), el código de acceso y una previsualización de un documento y de la terminal; ⚙ Config · Terminal queda solo con la activación. `terminal.json` guarda solo `activa`, `encendido` y `restaurar_pestanas`; el formato anterior (marcas dentro de terminal.json) se migra solo. Servidor: `GET/POST /api/config/marcas` y `GET /api/config/marcas/imagen`.
- Respaldo `.respaldo-AAAA-MM-DD` de cada archivo que toca, una vez por día.
## 4.4.0 · Permisos de base de datos por acción: el ejecutor corre lo que la consola deja

- **Las seis acciones tienen tres modos.** En ⚙ Config · Bases de datos, leer, crear, actualizar, borrar, estructura y ejecutar se pueden dejar bloqueadas, en «me pregunta» o en automático, por conexión. Una escritura sin modo guardado queda bloqueada. Reemplaza lo de la 4.3.x, donde las escrituras quedaban fijas en «Claude entrega el script».
- **Claude no conecta a la base: lo hace el ejecutor.** Claude deja un plan en `<OS_HOME>/bd-planes/<id>/` (`plan.json` con conexión, base y explicación; `consulta.sql`; `rollback.sql` si escribe) y lo corre `scripts/bd-ejecutar.py <id>`. Lecturas en READ UNCOMMITTED y con límite de filas; escrituras en una transacción (si un lote falla, se deshace todo) y nunca sin su rollback. `--rollback` corre el rollback del plan con su propio permiso; `--simular` valida sin conectar. Deja `resultado.json` en el plan y una línea en `bd-ejecutor.log`, sin contraseñas. Por ahora, SQL Server.
- **Un diálogo de confirmación que se entiende.** En «me pregunta», el diálogo de Claude Code muestra la base de datos destino, el servidor y su IP, el usuario, qué hace, el **impacto** (tablas que modifica, tablas que lee, estructura y procedimientos que toca, aviso de SQL dinámico), si corre en transacción y el SQL (15 líneas como máximo). Nada de rutas ni de Python.
- **El permiso no se puede saltar cambiando el plan.** El guardia deja un pase de un solo uso atado a la huella del plan; si el SQL cambia después del OK, el ejecutor no corre. Un comentario o un texto con `DELETE` no cuenta como borrar.
- **La consola manda.** Para una conexión registrada vale lo de la consola, también sobre las listas de servidores de la organización; un servidor de producción que no se registre sigue bloqueado. La consola pide confirmar cuando una conexión con etiqueta de producción queda con alguna acción en automático.
- **Las contraseñas salen de los archivos.** Se guardan en el almacén de credenciales del sistema: el Administrador de credenciales de Windows, el Llavero en macOS o Secret Service en Linux, sin instalar nada (`scripts/lib/credenciales.py`). El JSON de la conexión solo lleva `"password_en": "almacen"`. Una conexión vieja con la contraseña en claro se sigue leyendo y pasa al almacén al guardarla en la consola, o de una vez con `python lib/credenciales.py migrar --aplicar`, que también limpia los respaldos `.antes-consola` y la papelera. Al quitar una conexión creada por la consola se borra su credencial.
- **El servidor se reinicia cuando cambia su código**, aunque la versión sea la misma (huella de sus archivos en `/salud`); `--reiniciar` lo fuerza. Antes, después de un sync seguía sirviendo el código viejo y la consola rechazaba lo que la versión nueva ya permitía.
- Las escrituras por cualquier otro camino (sqlcmd, `dbread`, `sqltest write`) se siguen negando y remiten al ejecutor. `mesa-nueva` documenta el ejecutor y trae `mesa-clonar.ps1` con rama de trabajo por repo.
- **Pruebas:** guardia 51 controles (17 del ejecutor), `bd-impacto.prueba.js` 11, `credenciales.prueba.py` 12, servidor 69 (las contraseñas, en un espacio de nombres propio del almacén), lectores 16.

## 4.3.2 · /consola abre el navegador también cuando el servidor ya corría

- **La app se abre de verdad y la salida lo dice.** Con el servidor ya encendido, `os-servidor.js --asegurar --abrir` lanzaba `cmd start` en segundo plano y salía a los 300 ms. En equipos donde la herramienta cierra el árbol del comando al terminar, la ventana nunca se abría y la salida no lo decía. Ahora el navegador se lanza de forma síncrona y, en Windows, por WMI, fuera del árbol, igual que el servidor. Si WMI falla, usa `cmd start`. La salida imprime «Navegador: abierto (WMI)» o «✖ Navegador: no se pudo abrir (motivo)» con la URL para abrirla a mano.

## 4.3.1 · Permisos de base de datos completos: también los lectores obedecen la consola

- **`dbread.ps1` y `mongoread.py` leen ⚙ Config · Bases de datos.** Si el servidor y la base están registrados, manda su permiso de Leer: bloqueado no se consulta; «me pregunta» y automático se permiten, y el guardia pide el OK cuando toca. Así una base de staging registrada ya se puede leer, aunque su nombre no diga «test». Si no está registrada, sigue la regla de siempre (solo una base con «test» o «prueba»). Un servidor de producción de las reglas de la organización se bloquea siempre: gana la más estricta. La misma base en otro servidor no hereda el permiso.
- **EXEC ya no se abre con `-AllowExec`.** Un procedimiento puede escribir, así que se entrega como script, como cualquier escritura. `mongoread.py` hace las validaciones y el `--DryRun` sin necesitar pymongo instalado.
- **El guardia reconoce `sqltest`.** `sqltest.py write` se niega siempre, aunque el SQL venga en un archivo, y `sqltest.py read` respeta el permiso de la conexión.
- **Pruebas:** `pruebas/wrappers-bd.prueba.js` (15 controles, siempre en modo de simulación y con datos ficticios) y 21 controles en la del guardia.
- Las mesas creadas antes conservan su `dbread.ps1` viejo, que es más estricto (solo TEST): siguen seguras y toman el nuevo al copiar el de `mesa-nueva/assets`.

## 4.3.0 · La consola y las propuestas se abren solas, y los permisos de base de datos se cumplen

- **`/consola` ya no depende del modelo para abrir la app.** En la 4.2.2 abrir la app era un paso aparte que el modelo podía saltarse, y en equipos nuevos se seguía abriendo el HTML suelto. Ahora `build-consola.js --abrir` hace todo: arma la consola, arranca el servidor (o lo pone al día) y abre la app. Solo abre el HTML si el servidor no arranca, y entonces imprime el motivo.
- **La Corteza funciona desde la primera instalación.** `os-setup` copiaba los valores de ejemplo de la plantilla de `config.json` (`/ruta/a/tu/estado/../conocimiento`, carpetas de ámbitos, fuentes de búsqueda, «Nombre de un cliente») como si fueran datos reales, y la Corteza salía «no configurada». Ahora `os-setup` los quita (también de un `config.json` ya sembrado, sin tocar lo del usuario) y crea la corteza en `<estado>/conocimiento`. La consola usa esa carpeta si la declarada no existe, y una corteza vacía dice cómo se llena en lugar de pedir que se edite el config.
- **Prueba de instalación limpia** (`pruebas/instalacion-limpia.prueba.js`, 22 controles): instala el plugin como un cliente nuevo en carpetas temporales y recorre `os-setup`, el arranque de sesión, el hook de cada prompt, la consola, el servidor y sus vistas. Contra la versión anterior da 5 fallas, las mismas que vieron los clientes. Desde ahora se corre antes de cada versión.
- **En Windows el servidor nace fuera de Claude Code.** Se lanza por WMI (`Win32_Process.Create`, sin ventana), así que no muere cuando termina el comando que lo lanzó. Se comprobó que su proceso padre es el servicio de WMI y que sigue vivo después. Sus errores de arranque (puerto ocupado, excepciones) quedan en `<OS_HOME>/servidor.log`.
- **auditar-ux-ui abre las propuestas A/B/C con su selector de ancho.** La página de comparación (pestañas A · B · C · Actual, ficha de cada propuesta y selector Escritorio 1440 · Tableta 768 · Celular 390) ya no la arma el modelo a mano en cada auditoría, que en otros equipos terminaba en un informe escrito sin página. La arma `scripts/propuestas.py` desde `plantillas/comparador.html`: valida que haya 2 o 3 propuestas, sus archivos, sus capturas y el viewport, y la abre en el navegador. La página se abre **siempre**, en todos los modos y con cualquier veredicto (al pulir, A es la vista con toda la brecha aplicada y B una variante de carácter), y no se pregunta en el modal sin la página abierta. Se probó con Playwright de 390 a 1440 px.
- **auditar-ux-ui entrega un informe visual** en HTML (veredicto, los tres %, capturas, brecha por severidad), no un texto en el chat, y sabe auditar un **archivo de Figma** por su conector oficial: frames como capturas, variables como marca y propuestas como página nueva, sin tocar los frames originales.
- **Permisos de base de datos, fase 2: el guardia hace cumplir la consola.** Reconoce la conexión por su servidor o por su base, también cuando se usa `dbread.ps1` o `mongoread.py`, que antes no veía. Leer bloqueado se niega, «me pregunta» pide OK y automático pasa. Gana siempre la regla más estricta entre la consola y las reglas de la organización: una réplica o un servidor de producción del registro siguen preguntando o bloqueados aunque la consola diga automático. Lo cubren 18 controles en `pruebas/guardia.prueba.js`, incluidos controles negativos.
- **Claude nunca ejecuta escrituras, tampoco en test.** Crear, actualizar, borrar, estructura y ejecutar (con `EXEC` y `SELECT … INTO`) se niegan en todas las bases y se entregan como script de publicación y rollback. En ⚙ Config esas acciones ya no tienen modo: quedan en «Claude entrega el script». Leer conserva sus tres modos. La ayuda «?» lo explica.

## 4.2.2 · /consola abre la app también en equipos nuevos

- **`/consola` arranca el servidor si no corre.** Hasta ahora `/consola` solo abría la app si el servidor de la consola ya estaba vivo; si no, abría el `consola.html` suelto, sin Oficina ni ⚙ Config. En el equipo del autor el servidor arrancaba con Windows, pero nadie lo instalaba en los demás, así que quien instalaba el plugin solo veía el HTML. Lo reportaron las primeras personas que lo probaron. Ahora `/consola` corre `os-servidor.js --asegurar --abrir`: si el servidor no corre, lo lanza en segundo plano y espera a que responda; si corre una versión más vieja del plugin, lo reinicia con la nueva, y si corre la misma o una más nueva, no lo toca. Después abre la app en una pestaña. El HTML suelto queda solo como respaldo si el servidor no arranca, y se dice por qué.
- **El arranque con Windows sobrevive a las actualizaciones.** `--instalar-tarea` ya no apunta a la carpeta de la versión instalada, que al actualizar puede desaparecer y dejar el servidor sin arrancar en silencio. Ahora apunta a un lanzador estable, `<OS_HOME>/arrancar-servidor.js`, que en cada arranque busca en `installed_plugins.json` la versión instalada. Se probó en una caché simulada: con la carpeta original borrada, el lanzador levantó la versión nueva. También se probó que una copia más vieja no reemplaza a la que corre y una más nueva sí.
- **`/os-setup` deja el servidor listo.** Un paso nuevo lo arranca y, en Windows, ofrece instalar el arranque al iniciar sesión.

## 4.2.1 · Un solo hook por prompt: se acabaron los «hook timed out»

- **`prompt-hook.js` reemplaza a los cuatro hooks de `UserPromptSubmit`.** Antes, la bitácora, el correo, las reuniones y los hitos arrancaban cada uno su propio node en cada prompt. Claude Code los lanza en paralelo junto con los hooks de otros plugins y, con el antivirus revisando cada arranque, se pasaban de sus 3-5 s: el aviso se perdía y, si el caído era la bitácora, el prompt quedaba sin registrar sin que nadie lo notara. Lo reportaron varias personas que prueban el plugin. Ahora un solo node lee el evento una vez y corre todo en proceso: primero la bitácora, después correo, reunión e hitos. Con datos reales tarda unos 0,6 s y el timeout queda en 15 s.
- **Testigo de la bitácora.** Si el registro del prompt falla, el hook lo dice en contexto («este prompt NO quedó registrado») para que se anexe a mano, en vez de dejar el hueco en silencio.
- **Cada paso aislado.** Un paso que falla no tumba a los demás ni al prompt. Los opcionales no arrancan si se agota el presupuesto (6 s). Con `--medir` se ve cuánto tardó cada uno.
- **Los scripts siguen funcionando solos.** `prompt-logger.js`, `reunion-detector.js`, `correo-scan.js --prompt` y `alcances-scan.js --hitos` exportan su función y conservan su línea de comandos. Se comprobó contra la versión anterior con el mismo evento y una copia del estado, incluido un control negativo: misma salida, misma línea de bitácora y los mismos modos de arranque (`--json`, `--marcar`).
- **Instalación suelta:** en `settings.json` cambia los cuatro comandos de `UserPromptSubmit` por `node "<carpeta>/prompt-hook.js"` con `timeout: 15`.

## 4.2.0 · ⚙ Config se ordena: agentes, skills y permisos de base de datos

- **⚙ Config con pestañas reales: Agentes · Skills · Bases de datos.** Cada pestaña es una lista con ficha al lado (en celular, la lista primero y la ficha con «‹ volver»), con enlaces directos como `#config&skills/<skill>`, `#config&bd/<id>` o `#config&agentes/<nombre>`. Barras de desplazamiento con el tema, escala de espaciado y tipografía en tokens, y el menú de vistas queda centrado igual que en las demás pestañas.
- **Skills.** Lista todas las skills del Personal OS con su nombre y qué hace (`GET /api/config/skills`). Las que tienen ajustes se abren para configurarse: `paso-a-produccion` muestra una casilla por entregable con su etiqueta corta (`corto` en `fuentes.yaml`). Se guarda sola al marcar, con «guardado a las · Deshacer».
- **Permisos de base de datos, fase 1.** Cada conexión tiene una ficha con servidor, base, usuario y contraseña (oculta; se muestra con el botón de ojo y nunca viaja en la lista), etiquetas libres (producción, staging, qa y develop de base, más las que crees) y una tabla de permisos por acción: leer, crear, actualizar, borrar, estructura y ejecutar, cada una en bloqueado, me pregunta o automático. Las conexiones se agregan y se quitan desde la consola, con Guardar/Descartar explícitos y copia de respaldo. La ayuda «?» explica por qué pueden salir alertas. En esta fase lo automático de escritura queda deshabilitado hasta que el guardia lo haga cumplir (fase 2).
- **auditar-ux-ui, reescrita.** Ahora la skill da primero un veredicto de dirección: pulir, reestructurar o rediseñar, incluso pasar de tarjetas a dashboard, tabla o gráfica. Siempre mide contra la marca y evalúa con capturas reales a 390, 768, 1024 y 1440 px. Cierra la brecha completa en una ronda, sin repartirla en un Top 5 por vuelta. Las varas fijas viven en `varas.md` y los antipatrones en `antipatrones.md`. Ante un cambio grande arma primero maquetas HTML/CSS con alternativas A/B/C para que elijas.
- **Pruebas:** `os-servidor.prueba.js` llega a 63 controles (skills, permisos, etiquetas, revelar, guardar y quitar conexiones).

## 4.1.1 · Las capturas esperan el estado, no el reloj

- **`capturas.py` espera estados.** `{"accion": "esperar", "selector": ...}` espera a que algo aparezca (o, con `"estado": "hidden"`, a que desaparezca un spinner), y `"espera"` en un `clic` espera su resultado. Nació en la primera prueba real de la nueva `auditar-ux-ui` (25/11/2026): una captura de «no existe» salió con el botón todavía cargando.
- **La sede por nombre ya no rompe el guion.** Si la sede pedida ya no está en la lista del usuario, `capturas.py` avisa y toma la primera en vez de quedarse bloqueado detrás del diálogo.
- **`auditar-ux-ui`** pide en el paso 2 que cada captura espere su estado y que, dentro de un shell con sede o cuenta, el guion entre solo con la cuenta de TEST del perfil.

## 4.1.0 · El paquete completo, a la medida de cada quien

- **paso-a-produccion genera el paquete completo por defecto.** `config-ejemplo.yaml` trae los 16 entregables (funcional, técnica, impacto, diagramas, pruebas unitarias, ruta crítica, funcionales, QA, plan, apertura, manual, guía de soporte, guía de datos, comunicado y video) y tres aprobaciones. La revisión ya no mira solo el nombre del archivo: `requiere` exige PDF, N capturas, textos con regex, evidencia en `evidencias/` o un MP4 medido con ffprobe, y los marcadores de borrador dejan el entregable 🟡. Dentro de una mesa, el paquete vive en `<mesa>/final/`.
- **Cada quien elige qué genera.** `paso_produccion.omitir: [ids]` (o `genera: false`) deja un entregable en «⚪ no se genera», sin exigirlo. `con: <id>` lo ata a otro: el video se omite con el comunicado. Un id desconocido en `omitir` se denuncia y no se ignora. Las aprobaciones no se omiten.
- **⚙ Config · Paso a producción.** Es un panel nuevo en la consola con una casilla por entregable (el video va anidado bajo el comunicado). Guarda al marcar. `GET/POST /api/config/paso-produccion` reescribe solo la línea `omitir:` de `fuentes.yaml`: deja una copia `.antes-omitir`, escribe de forma atómica y conserva el BOM y el CRLF. Lo cubren 14 pruebas nuevas en `os-servidor.prueba.js`.
- **Comunicado, manual y video con material real.** Hay cinco scripts nuevos:
  - `capturas.py`: Playwright con un guion; hace login con credenciales de TEST fuera del repo, selecciona sede y menú, y no escribe en la base sin `--permitir-escritura`.
  - `pdf.py`: PDF con la marca, con Mermaid.
  - `comunicado.py`: boletín de una página en HTML, PNG y PDF.
  - `verificar_pdf.py`: revisa páginas, franjas blancas y desborde.
  - `musica.py`: MusicGen local.
- **`video.py`: el video tutorial sale de un guion JSON.** El guion lleva gancho, un paso por captura con foco de cámara y clic, beneficios y cierre con logo. El script valida antes de escribir que ningún foco deje ver lo que `video.recorte` oculta (el menú, o la cabecera con el usuario) ni se salga de la captura, que las capturas existan y que dure entre 20 y 90 s. La plantilla `plantillas/video-tutorial/` es neutral (sonidos, package.json y `guion-ejemplo.json`). Los videos anteriores se declaran como referencia en `video.ejemplos`.

## 4.0.1

- **Vigía de compromisos · alcances traspasados:** un alcance con `estado: traspasado` (más `traspasado_a` y `traspasado_el`) deja de vigilarse como propio (entrega, fuente viva y puntos sin dueño) cuando otro líder lo hereda. Solo siguen sonando, como «HITO TUYO EN UN ALCANCE TRASPASADO», los hitos con fecha que nombran al usuario (`nombreCorto()`), hasta que los cierre o los reasigne en la nota. El resumen cuenta los traspasados aparte. Los expedientes de requerimiento aceptan `traspasado_a` con la misma regla: sus compromisos con el cliente pasan al nuevo líder y de sus cortes solo suenan los que nombran al usuario como responsable.

## 4.0.0 · Ahora tiene equipo

Versión mayor: la consola pasa a ser **la app** del Personal OS y los subagentes de Claude Code ganan identidad, ficha y memoria.

- **La consola es la app.** `os-servidor.js` sirve la consola y le inyecta `plantillas/consola-app.js`, que suma las pestañas **Oficina**, **Mandos** y **⚙ Config** a su propia barra (sin cascarón ni iframe de la consola). Abierta como archivo, la consola queda igual que siempre. Se retira `plantillas/app.html`. `/consola` abre la app si el servidor responde, como una pestaña del navegador por defecto; `--crear-acceso` deja un acceso `.url` en el Escritorio.
- **Agentes con identidad (modelo Grok Bot / Muse, adaptado a Claude Code).** En ⚙ Config cada agente tiene:
  - **Mascota SVG por familia** (`plantillas/identidad-agente.js`, una sola fórmula para la consola, la oficina, la landing y el video): la familia fija cuerpo, color base y emblema (Personal OS, Claude Code integrados, GSD, otros); el nombre da ojos, boca y matiz; el oficio, el accesorio. Respira, parpadea y rebota cuando el agente trabaja de verdad.
  - **Ficha**: oficio, lema, objetivo, meta de cierre y límites, más el campo oficial `color`. Panel en tres capas: lista, ficha y registro.
  - **Actividad real** desde los hooks (`_runtime/agentes-*.jsonl`): usos de 7 y 30 días, última vez, si corre ahora y sus últimas ejecuciones. Los integrados de Claude Code se listan aunque no tengan archivo.
  - **Memoria en Markdown** con la memoria nativa de Claude Code (`memory: user` → `~/.claude/agent-memory/<agente>/`): **conocimiento** que escribe el usuario (se indexa solo en `MEMORY.md`) y **experiencia** que escribe el agente.
  - Los tuyos se crean, editan y borran (a la papelera, fuera de la carpeta que escanea Claude Code); los del Personal OS y los de terceros llevan candado. Claude Code toma los cambios en caliente.
- **Oficina** (pestaña): la escena 3D se carga solo con la pestaña abierta y se apaga con un botón para aliviar carga; los residentes (tuyos y del Personal OS) tienen escritorio fijo y los demás entran de visita mientras trabajan. El servidor sirve `/_vendor` y la oficina deja de necesitar un servidor aparte.
- **RAM en el pie de la consola**: memoria real del servidor y la que reporta la página.
- **Seguridad del servidor**: 22 pruebas de control en `scripts/pruebas/os-servidor.prueba.js` (Host, Origin, token, lista cerrada, traversal también por `/_vendor`).
- **Landing**: sección «Ahora tiene equipo» con video (HyperFrames, datos ficticios), galería viva de familias y la oficina.
- **mesa-nueva · carpetas de entrega:** toda mesa nace con `revision-pr/` (una carpeta `AAAA-MM-DD-<persona>/` por cada entrega del equipo, con su `ENTREGA.md` y los adjuntos tal como llegaron; ahí se anota el veredicto de `revisar-pr`) y `final/` (el paquete de paso a producción). El `README.md` de `final/` se genera desde `paso_produccion.entregables` y `.aprobaciones` de `fuentes.yaml`, con archivos `<id>.*` y `aprobaciones/`, para que `paso-a-produccion` lo verifique con `paquete.py --carpeta <mesa>/final`.

## 3.19.0

- **Consola unificada (primera entrega):** una sola app en el navegador con las pestañas **Consola** (la consola neuronal de siempre), **Mandos** (estado del OS, exigencia, indicadores y acciones) y **⚙ Configuración** (los agentes llegan en la próxima versión). La sirve `scripts/os-servidor.js`, un servidor local en Node puro, sin dependencias, de unos 47 MB.
  - **Seguridad:** solo `127.0.0.1`; se validan `Host` (contra DNS rebinding) y `Origin`, y se exige un token aleatorio por arranque que solo viaja dentro de la página. Hay una lista cerrada de acciones (ninguna ruta ni comando libre) y los estáticos salen sin traversal. 18 pruebas de control en `scripts/pruebas/os-servidor.prueba.js`.
  - **Acciones propias:** pausar o activar el OS, mover la exigencia (por `exigencia.js`), reconstruir la consola y abrir el tablero, la bitácora de hoy o la carpeta de estado. Las tuyas se declaran en `config.json → servidor.acciones` (`{etiqueta, ayuda, confirmar, cmd: [...], esperar, mostrar_si, ocultar_si}`, con `${STATE}`, `${OS_HOME}`, `${SCRIPTS}` y `${NODE}`).
  - **Indicadores:** `servidor.indicadores` (`[{id, etiqueta, cmd}]`). Cada comando imprime una línea JSON `{valor, detalle, tono}`; si falla, la app lo muestra en rojo con la causa, nunca un número inventado.
  - **Arranque y testigo:** `node os-servidor.js --instalar-tarea` lo deja oculto al iniciar sesión (acceso en la carpeta Inicio; no pide administrador) y `--crear-acceso` pone en el Escritorio una ventana propia (Edge en modo app), sin pisar un acceso ajeno. Con `servidor.activo: true`, el arranque de Claude avisa si no está corriendo.

  ```json
  "servidor": { "activo": true, "puerto": 7318, "acciones": {}, "indicadores": [] }
  ```

## 3.18.2

- **Corteza · un ajuste por nota:** `conocimiento-build.js --check` rechaza dos propuestas de ajuste a la misma nota vigente y las que dicen «ajustar» sin decir qué nota (`ajusta: CO-###`). El sueño semanal corre por semanas y abría un ajuste nuevo en cada una en vez de sumarle el caso al pendiente; ponerse al día con cuatro semanas dejó 23 ajustes para 13 notas, casi todos sin el párrafo **Regla.** completo.

## 3.18.1

- **Consola · la plantilla se actualiza sola:** si el usuario tiene una copia en `<estado>/config/consola.html` distinta a la del plugin, `build-consola.js` la reemplaza por la del plugin y deja respaldo (`consola.html.antes-AAAA-MM-DD`). Así nadie se queda con un diseño viejo sin saberlo. Una copia marcada con `consola-personalizada` se respeta.

## 3.18.0

- **Consola · auditoría de UX/UI en 13 rondas (de UX 35 % / UI 44 % a UX 92,5 % / UI 80-89 %, sin bloqueantes).**
  - **Pestaña Hoy** (la de entrada): la prioridad #1 con su fecha (si no es de hoy lo dice en naranja), cuatro cifras que filtran (vence hoy, vencidos con su antigüedad, nivel 3, todos) y «Lo que pide atención» ordenado; cada fila abre su tarjeta. Franja de frescura si los datos o el hito no son de hoy; avisos del build en una lista, no en un tooltip.
  - **Datos honestos en el build:** quita los comentarios YAML del frontmatter (alcances cumplidos ya no cuentan como activos), fecha la prioridad y el hito, días de atraso por ítem, texto completo de la nota y su ruta, avisos de proyectos sin mapear agrupados en uno, «Sin proyecto» en un hueco libre y visible en ambos ámbitos.
  - **Mapa:** proyectos con muchos ítems muestran los 3 más graves y una insignia con el total; clic o toque en nodo, nombre, insignia o ítem abre su tarjeta; rótulos que no chocan; tooltips que nunca salen de la pantalla.
  - **Tarjetas:** filtros, búsqueda con vacío y «Limpiar», 8 ítems por tarjeta con «Ver los N restantes», «Ver todo» a lo ancho y «Abrir ↗» la nota.
  - **Corteza:** la búsqueda y los lóbulos listan lecciones como botones (teclado y lector), «Abrir la lección ↗», controles del panel con su detalle, lectura a pantalla completa en celular con «Volver».
  - **Celular, accesibilidad y movimiento:** cabecera compacta con las 5 pestañas, ámbito como selector, objetivos de 44 px, foco gestionado tras cada acción, anuncios `aria-live`, URL que recuerda vista y ámbito, y todo quieto con «reducir movimiento».

## 3.17.0

- **Consola · pestaña Corteza:** el cerebro se ve. `build-consola.js` lee las notas `CO-###` de `conocimiento.dir` (regla, porqué, cuándo no aplica, casos, versiones del historial y sus «Ver también»), las propuestas del sueño y las semanas ya consolidadas, y las pinta como lóbulos por tema con sinapsis reales entre notas. Arriba, la capa de control (núcleo de la empresa, vigías, guardia); al cambiar el ámbito a Personal se apaga el control de la empresa y el saber queda entero. Búsqueda, detalle de cada lección al tocarla, filtro por lóbulo y enlace directo `consola.html#corteza&personal`. Sin corteza configurada, la pestaña explica cómo activarla.
- **Landing · «Ahora sueña»:** video de 34 s hecho con HyperFrames (fuente editable en `video/ahora-suena/`): la bitácora de la semana se vuelve una lección mientras el OS duerme y, al cambiar a Personal, se apaga el control y queda el saber. Sin datos reales.
- **Landing · consola en vivo:** «El cerebro» incrusta la consola **real** generada por el mismo build con un estado y una corteza de ejemplo (`demo/generar.js` → `demo/consola.html`), con la pestaña Corteza abierta. Novedades de la 3.14 a la 3.17.

## 3.16.1

- **conocimiento-build.js · índice liviano:** las notas de método del índice (que entra en todas las sesiones) van solo con su título —que ya es la afirmación— y el nombre de su archivo; la regla completa se lee de la nota. Con 61 notas el índice bajó de 22,7 KB a 3,8 KB.

## 3.16.0

- **El sueño: consolidación y olvido.** `bitacora-rotate.js` ya no borra: **archiva** en `bitacora/_archivo/AAAA-MM/` los diarios vencidos y solo si su semana ISO ya tiene `resumen-AAAA-Www.md` (nada se olvida sin consolidar; el timesheet y la búsqueda siguen encontrándolos). El arranque avisa cuando hay lecciones propuestas en `<conocimiento>/_propuestas/` esperando aprobación, y si alguna no pasó la validación. CORE §7-quater describe el sueño semanal y cómo se revisan las propuestas (aprobar, ajustar una nota con un caso más —3+ casos sube a `duro`—, archivar o rechazar). `conocimiento-build.js` acepta «Por que» sin tilde.

## 3.15.0

- **El cerebro: corteza de saber común (`conocimiento-build.js`).** El saber técnico propio del usuario vive como notas atómicas `CO-###` (título = la afirmación, porqué, caso de origen abstraído, procedencia, `aplica_a`, `nivel` duro|criterio, `estado` propuesta|vigente|archivada) y se genera a `~/.claude/rules/conocimiento/` por tipo de archivo, para que aplique en **cualquier** proyecto, de la empresa o personal. Valida la forma (`--check`), exige el porqué y **bloquea los términos confidenciales** de `conocimiento.terminosProhibidos` (integridad contextual: lo que cruza de contexto es la lección abstraída). El índice siempre presente lleva las notas de método y la regla de pedir el criterio del usuario antes de proponer arquitectura. CORE §7-quater.
- **reglas-organizacion · núcleo por ámbito:** `salida.nucleo` en el registro escribe el núcleo fuera de las reglas que Claude Code carga siempre; `session-init.js` lo inyecta desde `<os-home>/nucleo-empresa.md` solo en sesiones de la empresa. El hook guardia sigue en todas.
- Fundamento (investigación del 21/11/2026): el cerebro separa por contexto el control, no el saber (corteza prefrontal vs neocórtex); lo que se transfiere entre dominios es la lección abstraída (ReasoningBank, ACE); integridad contextual (Nissenbaum).

## 3.14.0

- **Frontera personal/laboral por carpeta (`config.json → ambitos`):** el ámbito de la sesión sale de la carpeta donde se abrió (gana el prefijo más largo; sin coincidencia = `central`). En una sesión personal (proyectos propios, universidad) **callan** el vigía de correo, el de reglas de la organización y el de reuniones con issue; el de compromisos solo muestra los alcances personales (`ambito: personal` o un cliente de `clientesPersonales`), sin expedientes, sin compromisos de la empresa y sin rastreo de la bitácora. En las `laboral` y la `central` todo sigue igual. El arranque inyecta «Ámbito de esta sesión». Sin `ambitos`, el comportamiento es el de siempre. Nació de que el vigía de correo (3.13.0) se exigía antes del tema también en sesiones personales.

## 3.13.2

- **status-celula · avisos fijos solo de «sin tareas»:** se quitan los avisos de «X está sobrecargado hoy»; quedan solo los de quien está sin tareas o se queda sin ellas (pedido del 20/11/2026). La carga del día sigue visible en la franja «Hoy» y en la fila de carga de cada carril.

## 3.13.1

- **status-celula · títulos de hoy entendibles:** la regla pasa a «tipo de trabajo + sobre qué», 3 a 6 palabras («Dashboard del validador de derechos», «Integración de pruebas rápidas con Compensar»); una reunión se nombra como reunión; sin recortes que cambien el sentido ni siglas sin contexto. Guía nueva `references/titulos-hoy.md` (fórmula, tabla de tipos de trabajo, ejemplos buenos y malos) y `status-celula-hoy.js` con más contexto por grupo (tipo de cada issue, historias, pista de reunión o seguimiento) y `--validar`, obligatorio antes de subir.

## 3.13.0

- **Vigía de correo (regla dura, CORE §7-ter):** script nuevo `correo-scan.js` en los hooks de arranque y de cada prompt. Avisa cuando el buzón lleva más de `correo.horasMaxSinBarrer` horas sin barrer en jornada (3 por defecto), cuando el último barrido leyó un buzón que no es el del dueño (`correo.buzon` en config.json) o cuando hay urgentes abiertos; `--marcar` registra cada barrido en `<stateDir>/correo/barrido.json`. Nació de un urgente del cliente con plazo que llegó después del brief y se descubrió dos días tarde con el conector abierto en otra cuenta.
- **brief-diario · paso 0-bis «Barrido de urgentes»:** identidad del buzón primero, entrantes desde el último barrido con términos de urgencia, y cada urgente con fecha se vuelve alcance o hito el mismo día. Lo hace también cualquier sesión cuando el vigía lo pide.
- **brief-outlook:** se detiene y lo dice en la primera línea si el buzón es ajeno; la sección URGENTES abre el digest.
- **retomar:** el vigía de correo se atiende antes del frente.
## 3.12.0

- **status-celula · el título dice lo que se hace hoy:** cada global de «Ocupación de hoy» se muestra con un título corto (2 a 4 palabras) de lo que la persona hace ese día («Correcciones doble RIPS», «Validador de derechos»), no con el nombre largo del macro, que queda al pasar el cursor. Regla fija de la skill: paso 7-bis de §C con el script nuevo `status-celula-hoy.js`, que lista por persona y global las tareas de hoy para escribir `datos.jira.cortos` (`"<carril>|<GLOBAL>"` y uno genérico por global); `status-celula-compartido.js` lo sube a `jira/cortos`. Sin títulos escritos, la página acorta sola (sin paréntesis, [GLPI-…], «HU-xx ·», nombre del cliente; 6 palabras máximo).

## 3.11.3

- **status-celula · Ocupación de hoy, texto más corto:** «X % terminado, Y % en revisión» sin el prefijo «Proyecto:» y sin el aviso «trayendo de Jira…»; un error de Jira queda solo en el detalle al pasar el cursor.

## 3.11.2

- **status-celula · Ocupación de hoy, textos y un solo botón:** se quita el botón «traer de Jira / actualizar» de cada global; el avance se trae solo al desplegar y «Actualizar Jira y calendario» lo renueva. Textos sin abreviaturas: «Proyecto: X % terminado, Y % en revisión» y «Hoy le dedica N h» («Hoy: … en reuniones»).

## 3.11.1

- **status-celula · Ocupación de hoy, diseño:** la línea de globales ya no ensancha las tarjetas (vuelven a caber todas a primera vista); el desplegable ▾ va debajo de su propia tarjeta y con su mismo ancho, compacto (global, %, barra, «% hecho · % en revisión · horas de hoy»; el detalle al pasar el cursor) y con alto máximo. Los globales con el mismo título (una issue y su espejo en otro proyecto) se muestran como uno, con el avance de los dos.

## 3.11.0

- **status-celula · qué hace hoy cada persona:** cada tarjeta de «Ocupación de hoy» lleva una línea con los globales en que trabaja hoy (macro; si no hay, la historia; si no tiene padre, la propia tarea), ordenados por horas y con las reuniones al final. La flecha ▾ despliega una barra por global con su avance en Jira por etapas (terminado · revisión o por publicar · en curso · sin iniciar) sobre todas sus hojas, por horas si todas están estimadas o por cantidad si no; `Redefinido` se cuenta aparte. Trae el global en vivo con el conector de quien mira y, sin conector, usa la foto y lo dice. Regla en SKILL.md §C-5-bis.
- **status-celula · foto con padres:** `status-celula-compartido.js` sube el padre y el tipo de cada issue y un documento `jira/padres` con los ancestros (lo que no vino en la lectura del equipo llega en `datos.jira.padres`), para que el global se vea desde la foto de la skill y no solo tras «Actualizar». Nuevo paso 4 en la lectura de Jira (§B).

## 3.10.1

- **reglas-organizacion · página de convenciones para el equipo:** campos opcionales `texto_equipo` y `fuente_equipo` por regla. La página (`--vista`) muestra la norma como la lee el equipo y la fuente por su nombre real, y oculta las etiquetas de cumplimiento del asistente; `regla` y `fuente` siguen siendo lo que cumple Claude. Sin esos campos, la página usa el texto de siempre.

## 3.10.0

- **Nueva skill `reglas-organizacion`:** registro único de las reglas de la organización (`<config>/reglas-empresa/registro.yaml` + `repos.yaml`, plantillas en la skill). `scripts/build.py` genera por capas: núcleo siempre presente y reglas por tipo de archivo en `~/.claude/rules/<salida>/` (con `paths:`), `reglas_empresa.por_skill` y `revision_pr` en `fuentes.yaml`, la configuración del hook y del vigía, y con `--vista` una página de convenciones con la marca de la organización. Valida antes de escribir (ids, campos, tope de 40 reglas en el núcleo, secciones escritas a mano) y no toca nada si falla.
- **Hook `guardia-empresa.js` (PreToolUse, Bash | PowerShell):** niega comandos que conectan a servidores de producción declarados, pregunta por réplicas de lectura, niega push a ramas protegidas o sin clave de Jira (solo en los remotos de `remotos_org`) y niega escrituras SQL/Mongo fuera de los servidores de test. Sin configuración generada, deja pasar todo.
- **Vigía `reglas-scan.js` (SessionStart):** despliegues a producción con fecha sin paquete completo (`paso-a-produccion`), documentos fuente que cambiaron o versiones nuevas en carpetas vigiladas (`--aceptar` marca la revisión) y registro editado sin regenerar. Solo imprime si hay hallazgos.
- **CORE §17:** reglas de la organización: normativas, registro único y cumplimiento por capas; nunca reglas inyectadas en cada prompt.
## 3.9.0

- **brief-diario · reglas de la organización sobre correo:** si `fuentes.yaml` trae `reglas_empresa.por_skill.brief-diario`, `brief-outlook` recibe esas reglas y devuelve las solicitudes de requerimiento o de estimación de los últimos 3 días hábiles con su fecha de llegada, si se respondieron en el hilo y si llegaron por el canal y con las copias exigidas. Cada regla incumplida entra al brief como riesgo con su `id`.
## 3.8.0

- **Nueva skill `paso-a-produccion`:** arma y verifica el paquete que la organización exige antes de desplegar a producción. La lista de entregables y aprobaciones vive en la sección `paso_produccion` de `fuentes.yaml` (ejemplo en `config-ejemplo.yaml`); `scripts/paquete.py` la cruza contra el expediente (campos con contenido) y la carpeta del paquete (archivos por prefijo), escribe `paquete.json` y `paquete.md` y sale con 0 (completo), 1 (falta algo) o 2 (sin expediente o configuración). Guía para producir los faltantes técnicos desde el código (impacto por `git diff`, diagramas en Mermaid) y borrador del correo de aprobación. Nunca despliega ni envía.
- **Reglas de la organización por skill:** clave nueva `reglas_empresa.por_skill.<skill>` en `fuentes.yaml`, una lista de `{id, titulo, regla, fuente}` (suele generarse desde un registro de reglas). `planear-sprint` aplica las suyas como verificaciones en el paso 0, la descomposición y el resumen; `mesa-nueva` las lleva al `CLAUDE.md` de la mesa y marca como nuevos (con sus guías de arquitectura) los repos de `revision_pr.proyectos_nuevos.repos_nuevos`; `paso-a-produccion` nombra la regla que exige el paquete.
- **mesa-nueva · PowerShell 5.1:** `dbread.ps1`, `mesa-clonar.ps1` y `mesa-status.ps1` resuelven su ruta por defecto dentro del script, porque en PS 5.1 `` puede llegar vacío en los valores por defecto de `param()` (la corrección ya estaba en la copia instalada y no en el plugin).

## 3.7.0

- **planear-sprint · mockups dentro del cronograma:** campo opcional `mockups` en el plan (`{archivo, titulo}`, ruta `.html` relativa al plan). El generador pinta un botón fijo «🖼» que abre la página de mockups en un panel con **Pantalla completa** y **Descargar HTML** (capacidad `downloads`), y avisa cómo publicarla con `files`. Sobrevive a cada regeneración.
- Documentado en `references/cronograma.md`: armar una sola página de mockups desde el HTML de Stitch (`download_file`, no PNG), limpiarla de lo inventado fuera del alcance, y el gotcha de no enlazar el archivo en otra pestaña (claude.ai lo bloquea con `ERR_BLOCKED_BY_RESPONSE`).

## 3.6.0

- **planear-sprint · modo requerimiento multi-sprint:** un solo cronograma para todo un requerimiento de varios sprints. Se activa con `sprints` en el plan (sin ese campo, todo igual que antes). Campos nuevos opcionales: `sprints[]` (estado, responsable, inicio mínimo, avance, fases), `meta` (fin de desarrollo y entrega), `escenarios[]` de personas (quién toma cada sprint y desde cuándo entra la persona nueva); en la historia `sprint` y `keys`; en el ítem `id`, `responsable`, `depende`, `cierre` y `comparte`.
- **Calendario por persona** en el generador y en la página (mismo algoritmo): sprints en orden, revisión y pruebas al final de cada sprint, dependencias, capacidad diaria con festivos y préstamos, lo en espera sin fecha. El desborde frente a la meta sale como atraso (horas que no caben y fin estimado), nunca se comprime.
- **Vista general** (abre por defecto con sprints): Gantt por persona con una barra por sprint y color por estado, líneas de meta y entrega, totales y holgura o atraso por persona, selector de escenario, reasignar un sprint completo (recalcula, queda guardado y anotado), «Aplicar fechas del escenario» y piezas que se repiten entre sprints. **Vista de sprint**: la página de siempre filtrada por sprint y por persona. La exportación a Jira no cambia.
- El generador valida los campos nuevos (historia sin sprint, sprint inexistente, escenario con un sprint desconocido, dependencias rotas, ids repetidos) e imprime el resumen por sprint, por persona y por escenario. Ejemplo ficticio: `plan-multisprint-ejemplo.json`.
- **Fase 1:** si la mesa tiene `MESA.json` con `compararClientes`, el buscador de reutilización revisa cada pieza en el cliente base y en cada cliente de `otros` (carpetas locales, solo lectura) y la tabla de piezas lleva una columna por cliente.

## 3.5.2

- **planear-sprint · el paso 1 del exportador ya no reescribe lo revisado:** «Interpretar y redactar descripciones» solo redacta las subtareas sin descripción; las ya redactadas se conservan tal cual. Con borrador, el analista ya no recorta a 150 palabras: conserva pasos, reglas con sus cifras, valores de catálogos, «Qué NO tocar», criterios CA-n, contexto, condicionados, bloqueos de terceros, la nota del mockup y «Si dudas, pregunta». No inventa campos ni cifras, no vuelve fijo lo configurable y no da por adjunto ni por resuelto lo que no lo está.

## 3.5.1

- **planear-sprint:** nueva clave `planeacion.reglas_org` en `fuentes.yaml`: reglas de la organización (quién corre scripts y jobs, convenciones de BD…) que la skill lee en la Fase 0 y cumple en toda subtarea.

## 3.5.0

- **planear-sprint · el modelo de BD llega completo a Jira:** la descripción de la subtarea lleva una tabla por cada tabla de BD (columna, tipo, PK, referencia, null), las tablas existentes que se leen y la lista de relaciones. El diagrama va como imagen: `modelo_png.py` la genera con el mismo dibujo de la página (Edge o Chrome headless, doble resolución) y la skill la sube e incrusta en la descripción con `uploadAttachmentToJiraIssue` + `editJiraIssue` (con OK del líder). En la página, el botón «⬇ Imagen PNG» del visor descarga la misma imagen.

## 3.4.1

- **planear-sprint:** «+ Modelo de BD» abre un borrador que no se guarda hasta darle «Guardar»; antes, un clic dejaba guardada una tabla vacía «Nueva_Tabla». El editor tiene «Quitar el modelo».

## 3.4.0

- **planear-sprint · modelo de BD por subtarea:** el ítem acepta `modelo` (tablas nuevas y existentes, columnas con llave, referencia y null). En la página se abre como diagrama de relaciones con zoom y un editor para borrar o agregar tablas y columnas, guardar (queda como decisión) y aprobar; el modelo sale en la descripción de Jira. El generador lo valida.
- **Panel de la subtarea más claro:** «Análisis previo de la IA y notas del líder» (no va a Jira) y, siempre visible debajo, «Descripción que se crea en Jira» como tarjeta. Corregido el fondo oscuro que heredaba la cabecera de la descripción.
- **Las notas del líder mandan:** el analista de la página las sigue sobre el borrador y el expediente («Ajustar con el analista a mis notas»), y la skill exige leer la base de la página antes de regenerar y dar `id` a toda subtarea escrita a mano.

## 3.3.2

- **planear-sprint**: la observación de cada subtarea se escribe en lenguaje claro desde el primer análisis, con tres partes fijas («Qué hace · Horas · Depende de», o «Por qué está en espera»). La traza técnica (tipo de matriz, factores, confianza, ajustes del revisor y del refutador) pasa a `obs_tecnica`. `generar_cronograma.py` avisa por cada observación que no empiece con «Qué hace:».

## 3.3.1

- status-celula: en la pestaña ⚙ Configuración, la lista «Carriles que se ven en el celular» (y toda casilla de la pestaña) se veía rota en el celular, porque el ancho completo de los campos de texto también se aplicaba a las casillas. Ahora cada carril es una pastilla con su casilla al lado, y las pastillas se reparten en filas según el ancho de la pantalla.

## 3.3.0

El tablero de planeación se configura desde la propia página: nadie tiene que editar JSON a mano.

- **Pestaña ⚙ Configuración** en el tablero (solo la ve el dueño): página y logo, equipo con búsqueda del
  accountId en Jira, Jira y Microsoft 365, clientes, jornada, festivos, SLA, pestañas, asistente, sprint,
  ajustes del motor y lo prometido al cliente. Valida con las mismas reglas del armador antes de guardar y
  conserva las claves que el formulario no conoce (hay un editor de JSON completo para el resto).
- **Guardar y listo:** la célula y la organización van a la colección `config` de la base y la página las
  aplica al abrir, para todos; los extras y el motor van a `privado` y entran al regenerar.
- **`status-celula-config.js`** (nuevo) baja lo guardado en la página a los archivos antes de regenerar, con
  respaldo y en el mismo orden de claves; si alguien editó un archivo a mano después, prepara la subida.
- `status-celula-tablero.js` acepta `--extras` y `--motor` para que la pestaña los precargue; `motor.json`
  manda sobre el bloque `status_celula:` de `fuentes.yaml`.
- Un tablero ya publicado necesita la regla `config` (lectura: view, escritura: owner): la skill la agrega
  una sola vez al republicar (`tablero-compartido.md` §4).
- `prueba-igualdad.js` acepta `--ignorar "<selector>"` para probar que todo lo demás pinta igual.
- Corregidos los nombres de skills que salían rotos en «Cuándo no se usa» de status-celula.

## 3.2.2

- **planear-sprint** estima horas de atención cuando la matriz trae `factor_atencion_aplicado`: la generación
  del agente es tiempo de máquina, las cifras no se vuelven a multiplicar ni se suben por legado (eso va en
  `rango`) y la revisión y las pruebas no se recortan.
- **planear-sprint** planea varios frentes en paralelo por dev (`planeacion.frentes_paralelos`, por defecto 3):
  nunca propone dedicación exclusiva ni dice que un frente le quita horas a otro.
- Las referencias de tamaño salen siempre de la matriz, no del texto de la skill.
- La matriz por defecto (`matriz-tiempos-ejemplo.yaml`) pasa a ser la del autor: 28 tipos con cifras de
  planeaciones reales, ya en horas de atención (×0,5). Sin datos de personas ni de clientes: ajústala a tu equipo.

## 3.2.1

- **migrar-ramas** y **redactar** vuelven a dispararse solas: su descripción tenía «: » sin comillas, el
  encabezado YAML no se podía leer y Claude Code no sabía cuándo usarlas.

## 3.2.0

El tablero de planeación de la célula sale de la skill, y seis herramientas del líder entran al plugin,
todas configurables.

- **status-celula** arma y publica el **tablero de planeación compartido** (Gantt por persona, colas de
  revisión, certificación y publicación, macros, modo cliente, ocupación de hoy y festivos). La plantilla
  lee la célula (`status_celula.tablero` → `celula.json`, `extras.json`) y la organización
  (`organizacion.json`: marca, conectores) de la configuración; los módulos que no uses (calendario,
  timesheets, bandeja) se apagan solos. `status-celula-tablero.js` arma la página, `prueba-igualdad.js`
  compara contra una publicada y `/status-celula ejemplo` la muestra con una célula de ejemplo. Quién revisa
  y quién certifica (`roles`), el sitio de Jira (`jira.sitio`) y los carriles del celular (`carriles_movil`)
  también salen de la configuración: la plantilla no trae nombres de ninguna célula.
- **migrar-ramas**: nota por líder, `coordinador` opcional para las dudas sin dueño y recordatorio de
  revocar el token al cerrar la migración. **mesa-nueva** usa `raiz_mesas` para encontrar una mesa vecina
  con la configuración ya apuntando a pruebas. **redactar** lee entera la sección del perfil para escribir
  fuera de la organización. **regresion-guiada**: forma de `DEPENDENCIAS_EXTERNAS.json`, más reglas del
  reglamento (relaciones entre datos, tipos de prueba, formato del Excel, orden por riesgo) y la plantilla
  del Excel sin nombres de cliente.
- **informe-desarrollo**: informe de orientación (o diagnóstico, si se pide) de un desarrollo ya
  construido, con levantamiento por subagentes y auditoría de un dev sin contexto. Sección opcional
  `informe_desarrollo`.
- **redactar**: textos que salen a tu nombre, en tu voz, desde tu perfil de voz (`rutas.perfil_voz`).
  Nunca envía.
- **auditar-ux-ui**: auditoría de UX, UI y marca con tres porcentajes y modo «hasta la meta», con el
  perfil de marca de tu organización (`organizacion.marca`).
- **mesa-nueva**: monta una mesa de trabajo multi-repo de Azure DevOps (clonado con el PAT fuera del
  chat, rama base elegida por el líder, mapas por repo, contratos, wrappers de BD de solo lectura). La
  organización, la rama de trabajo y el catálogo de repos salen de la sección `mesa_nueva` de
  `fuentes.yaml`; el catálogo vive fuera del plugin.
- **migrar-ramas**: depuración y migración de repos entre proyectos de Azure DevOps (Branching V2) con
  página de decisiones por repo. La organización, el proyecto transversal, las ramas V2, los alias de
  proyecto y la tabla de líderes salen de la sección `migrar_ramas`; los scripts reciben `--org`.
- **`regresion-guiada`** (nueva): conduce en 10 fases la regresión de un sistema antes de publicarlo —
  reparto por persona, ramas, base de conocimiento por proyecto, lectura del periodo de referencia en
  staging, arranque en localhost con aislamiento de red (proxy-sumidero, relevo de terceros, guardia, firewall
  opcional), reproducción por API y por pantalla con el mismo usuario, errores por causa, revisión con el
  responsable y cobertura por inventario. Lo del cliente (repos, periodo, publicación, bases legadas, ventana
  de escritura) va en la sección `regresion` de `fuentes.yaml` y en un perfil (`regresion.perfil_dir`).
  La lectura de staging pide OK por consulta salvo excepción registrada (`staging.lectura_autonoma`).

## 3.1.1

La Worklist del líder se lee más fácil:

- El expediente abre en un **Resumen**: tarjetas con el paso actual, el compromiso con el cliente, las dudas
  abiertas, lo que está por revisar y el avance en Jira, y debajo los pasos, «Lo que está frenando» y las notas.
- El resto va en **pestañas** con su conteo (Ficha e impacto, Dudas, Plan, Técnica, Historias, Calidad). El
  detalle corto de los niveles que lo usan no cambia.
- El **chat del analista** pasa a un botón flotante por caso, con su propio hilo y borrador; en el celular
  ocupa la pantalla.
- Lista lateral más limpia (punto de criticidad y una línea de estado; etiquetas solo cuando importan) y
  filtros plegados. Tablas con encabezado claro y más aire.

## 3.1.0

Cada célula adapta el flujo del líder sin copiar el de otra: niveles de caso, normas por país y
capacidad real, todo por configuración. Sin la sección `flujo`, nada cambia.

### Nuevo
- **worklist-lider**: la cabina del líder como skill genérica (lista + expediente + chat), con filtro
  por nivel y detalle corto para los casos pequeños. Paleta neutra; marca y conectores por configuración.
- **Niveles de caso** (`flujo` en `fuentes.yaml`, contrato en `planear-sprint/references/niveles.md`):
  qué pasos recorre cada nivel y en qué versión (`corto`, `completo`, `ia_y_humana`, `evidencia`…).
- **Expediente**: `nivel`, `ficha_corta`, `compromisos[]` con historial de fechas y cortes con
  `responsable`, `tipo` (incluye `acta`) y `fuente`.

### Cambiado
- **refutador-requerimiento**: modo corto (norma y alcance, máx. 5 puntos) y filtro por
  `normas.jurisdicciones`; las reglas de la tabla llevan `jurisdiccion`.
- **planear-sprint**: paso 0 clasifica el nivel y resuelve los casos cortos con la ficha corta; el
  cronograma muestra cuántas personas producen PR y avisa de subtareas en días de préstamo.
- **revisar-pr**: capas según el nivel; en `ia_y_humana` no hay segunda pasada y la regla mínima (rama
  con clave, BD con rollback) devuelve el PR.
- **certificar-funcional**: con `evidencia`, una sola fila con la evidencia de cierre.
- **Vigía** (`alcances-scan.js`): persigue también los cortes pendientes y los compromisos vigentes de
  los expedientes, con la cadena de fechas movidas y sin duplicar lo que ya trae una nota de alcance.
- **status-celula**: `produce_pr` y `prestado` en el carril y en la capacidad.

## 3.0.0

Salto mayor: el plugin pasa a cubrir el flujo completo del líder técnico por requerimiento, de entender
y aceptar hasta certificar, y la instalación local y el plugin quedan unidos en una sola fuente.

### Nuevo
- **maestro-skills**: crea, audita (con un auditor determinista y puntaje de 0 a 100), generaliza y
  publica Agent Skills.
- **mapa-criticidad**: calificación de cada módulo en cinco ejes (transaccionalidad, dinero, norma,
  usuarios y reversibilidad) con evidencia citada y validación del líder.
- **revisar-pr**: revisión de un PR de Azure DevOps contra los criterios de aceptación, en tres capas
  (máquina, IA y segunda pasada que verifica cada hallazgo). Enmascara secretos y datos de personas y no
  publica nada.
- **certificar-funcional**: matriz de pruebas desde la especificación, verificación de evidencias,
  veredicto funcional y retro en borrador.
- Agente **refutador-requerimiento**: separa lo que se acepta de lo que va contra una norma, degrada el
  producto o se sale del alcance, y da siempre una alternativa con su costo.

### Cambiado
- **planear-sprint**: paso 0 (entender y aceptar) con el refutador, ficha de impacto, escenarios de
  calidad con medida, subtareas como instrucción con criterios CA-n y cortes de seguimiento.
- **timesheet** une el genérico con el perfil de organización (plantilla corporativa, cortes de horas
  extra).
- **status-celula**, **brief-diario** (2.1.0), **tablero-diario** (pestaña ORDEN), **consola-neuronal**
  (`--config-dir`) y los scripts de los hooks se unieron con las mejoras de la instalación local.
- **checkpoint**: commit local agregando archivos por nombre (nunca `git add -A`) y push solo con OK.
## 2.0.0

Salto mayor: de "brief + tablero" a un núcleo de control completo. Todo lo específico de una empresa
salió a configuración del usuario.

### Nuevo
- **Vigía de compromisos** (`alcances-scan.js`, hook `SessionStart`, comando `/vigia`): un alcance con
  fecha = una nota en `estado/alcances/` con su fuente viva; se cruza punto por punto contra Jira y
  avisa lo que va a fallar. Detecta en la bitácora promesas con fecha que no tienen nota.
- **Hitos con fecha en cada prompt** (`alcances-scan.js --hitos`, hook `UserPromptSubmit`).
- **Búsqueda en todas las fuentes** (`os-buscar.js`, `/buscar`) y hook `Stop`
  (`verificar-ausencia.js`) que bloquea una vez la respuesta que afirma una ausencia sin buscar.
- **Bitácora**: `prompt-logger.js` registra cada prompt; `bitacora-append.js` añade el resumen y las
  líneas `TS` validadas; `bitacora-rotate.js` aplica la retención.
- **Timesheet trazable** (skill y comando `timesheet`): arma el día desde las líneas `TS`, mide la
  cobertura con issue, declara huecos y exporta. Categorías, clientes y jornada configurables.
- **Dial de exigencia** (`exigencia.js`, `/exigencia`): fácil · normal · estricto · cuartel.
- **Consola neuronal** (`build-consola.js`, `/consola`) con plantilla y layout de ejemplo.
- **Módulo de personas** (`personas-*.js`, skill `personas`, `/quien`).
- **Status de la célula** con Gantt (`/status-celula`).
- **Planear sprint** (skill `planear-sprint`) con matriz de tiempos y agente `revisor-estimacion`.
- **Checkpoint / retomar** multi-frente (`handoff.js`).
- Agentes `brief-jira`, `brief-outlook`, `brief-teams` y `redactor-correos`.
- `/os-setup` reescrito sobre `os-setup.js`: siembra todas las carpetas con su contrato, plantilla
  `fuentes.yaml` (cloudId, accountId, proyectos, equipo, matriz de tiempos) y `config.json` (zona
  horaria, festivos del país, timesheet, carpetas de búsqueda). Idempotente: nunca pisa nada.

### Cambia
- **Estado en notas-objeto**: una nota por riesgo, compromiso, decisión, alcance y persona (antes,
  `riesgos.md` / `compromisos.md` únicos). Si vienes de la 1.x, tus archivos viejos no se tocan;
  pásalos a notas cuando quieras (el brief puede ayudarte).
- Días hábiles con los **festivos que configures** y hora en tu **zona horaria**.
- Hooks con `node` portable y rutas por `${CLAUDE_PLUGIN_ROOT}`; el vigía sale con 0 para que su
  bloque llegue al contexto (`--exit-code` para usarlo en scripts).
- El email del autor ya no figura en los manifiestos. Archivos en UTF-8 sin BOM.

### Quita
- La fuente externa de tareas propia de una empresa: ahora es genérica (`tareas_externas` en `fuentes.yaml`).

## 1.4.0
Fuentes externas de tareas, roles (responsable · líder · aprobador) y consultas de Jira ampliadas.

## 1.3.0
Brief con seguimiento verificado (cierre por evidencia).

## 1.2.0
Tarjeta Ayer/Hoy en el tablero y apertura automática; recordatorios locales.
