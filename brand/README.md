# Korteza · kit de marca

Marca visible del plugin `personal-os` desde la 6.0.0 (decisión D-085). El id técnico del plugin no cambia.
Sin «™» hasta la revisión en la SIC.

| Archivo | Uso |
|---|---|
| `logo-symbol.svg` | Isotipo «Neural Orbit» para fondo negro: órbita en degradado de cian a cian, núcleo Cloud Dancer. |
| `logo-symbol-light.svg` | El mismo isotipo para fondo claro: órbita en degradado de cian profundo, núcleo tinta. |
| `logo-primary.svg` | Isotipo + KORTEZA + lema, para fondo negro. |
| `logo-monochrome.svg` | Un solo color (`currentColor`): sellos, impresión, fondos claros. |
| `favicon.svg` | Ícono de pestaña: fondo negro y trazo más grueso para 16-32 px. |
| `tokens.css` | Colores y tipografías: la fuente única de la marca. |
| `fonts/` | Fuentes empaquetadas en woff2 (latin y latin-ext, sin red): Ubuntu 300/400/500/700 e itálica 400, Inter y JetBrains Mono variables (400-700). `fonts.css` trae los `@font-face`; licencias en `UFL.txt` (Ubuntu) y `OFL.txt` (Inter y JetBrains Mono). |
| `banner.html` | Banner 1344×756 para la landing y redes; se exporta a PNG con un navegador sin ventana. |
| `red-neuronal.js` | Motivo de fondo: «neuronas sobrias» deterministas (semilla fija) en un `<svg data-kz-red>`: núcleos pequeños sin halo, dendritas cortas y axones curvos en `currentColor` a 0,06-0,18 de opacidad, pocas sinapsis en cian sólido. Quieta por defecto; con `data-pulse` lleva un solo pulso lento (solo portadas y banner), apagado con `prefers-reduced-motion` y al imprimir. |
| `manual/index.html` | **Manual de marca e identidad**: posicionamiento, isotipo, logotipo, construcción, tamaños, versiones, usos incorrectos, paleta, «El cian es actividad», tipografía, iconografía, voz y aplicaciones. |
| `manual/design-system.html` | **Design System (Atomic Design)**: fundamentos (escalas 50-900, semánticos oscuro/claro, contraste WCAG en vivo, espacio, radios, elevación, texto), átomos, moléculas y organismos vivos con «Úsalo / Evítalo» y su HTML copiable. |
| `manual/korteza.css` | Hoja del sistema sobre `tokens.css`: escalas, variables semánticas `--kz-c-*`, tema oscuro y claro (`data-theme="light"`), componentes `kz-` e impresión A4 horizontal. |
| `manual/korteza.js` | Sin dependencias: tema (recordado y según el sistema), íconos, tabs, toast, modal, copiar HEX, menú lateral y tabla de contraste. |
| `pdf/` | `Korteza-Manual-de-marca.pdf`, `Korteza-Design-System.pdf` y `banner.png` (generados; no se editan a mano). |
| `generar-pdf.ps1` | Regenera los PDF y la captura del banner con Edge sin ventana. |

## Usar el sistema en otra página
```html
<link rel="stylesheet" href="brand/fonts/fonts.css">
<link rel="stylesheet" href="brand/manual/korteza.css">
<script src="brand/manual/korteza.js"></script>
```
`korteza.css` ya importa `fonts/fonts.css`; quien use solo `tokens.css` enlaza `brand/fonts/fonts.css` aparte (rutas relativas: copiar la carpeta `fonts/` completa).
Tema: oscuro por defecto; `<html data-theme="light">` lo fuerza claro. En las páginas del manual, `?theme=dark|light` en la URL manda sobre lo guardado.

## Regenerar los PDF
Desde la raíz del repo, en **PowerShell** (no Git Bash, que convierte las rutas):
```powershell
powershell -ExecutionPolicy Bypass -File brand\generar-pdf.ps1
```
Imprime en tema oscuro, A4 horizontal: cada sección empieza en página nueva y sus bloques no se parten. El banner sale de `pdf/banner.png`, no del iframe
animado; la red neuronal se imprime quieta.

## Reglas
- **Paleta «Implante»:** fondo negro `#000000`, superficies `#0E0E0F`, líneas `#262628`. Texto **Cloud Dancer**
  `#F0EEE9` (PANTONE 11-4201), nunca blanco puro; secundario `#A8A59E`. Sin violeta ni azul marino de fondo: los
  tonos de la Corteza solo entran como acento de tema.
- **La Corteza es multicolor.** Cada lóbulo del mapa de lecciones lleva su color por tema
  (`--kz-lobe-*` en `tokens.css`): Método `#35E0D0`, Arquitectura `#7CC4FF`, Backend `#4C9BFF`, Frontend `#A97BFF`,
  Seguridad `#FF7A9A`, Bases de datos `#F6C760`, Pruebas `#7EE0A1`, Entorno `#FF9A52`, Git `#C4A7FF`. En el lienzo
  (siempre oscuro) van vivos; fuera de él, la misma paleta es el color por tema de abajo. La neurona que se enciende pasa a cian con un
  anillo Cloud Dancer, para no confundirse con Método, y la leyenda dice que el color de cada neurona es su tema.
- **Tres capas de color, cada una con su trabajo** (decisión del 15/12/2026: la marca se veía «muy grisosa»):
  1. **Cian = acción.** El botón principal (Instalar), lo encendido, el foco y los controles activos. Nada más es cian.
  2. **Color por tema = identidad** de cada experiencia y sección: su ícono, su antetítulo, la barra corta, las
     viñetas, el filete o borde de acento y los numerales. Sale de la paleta de la Corteza por los semánticos
     `--kz-c-tema-*` de `korteza.css`, que en claro apuntan a la versión profunda (`--kz-lobe-*-deep`, AA como texto
     sobre Cloud Dancer y blanco):

     | Semántico | Para | Oscuro (sobre negro) | Claro (sobre `#F0EEE9`) |
     |---|---|---|---|
     | `--kz-c-tema-operacion` | Operación diaria, «Por qué importa» | naranja `#FF9A52` · 10,00:1 | `#A84D0C` · 4,85:1 |
     | `--kz-c-tema-ingenieria` | Ingeniería | azul `#4C9BFF` · 7,44:1 | `#2E5FC7` · 5,06:1 |
     | `--kz-c-tema-saber` | Saber, «Cómo aprende» | violeta `#A97BFF` · 6,96:1 | `#6B45C8` · 5,47:1 |
     | `--kz-c-tema-ajustes` | Ajustes, «Instalar» | verde `#7EE0A1` · 13,06:1 | `#1D7A3E` · 4,64:1 |
     | `--kz-c-tema-seguridad` | Principio, Privacidad | rosa `#FF7A9A` · 8,50:1 | `#B8325A` · 4,97:1 |
     | `--kz-c-tema-consola` | La consola | celeste `#7CC4FF` · 11,20:1 | `#1F67AD` · 5,03:1 |
     | `--kz-c-tema-kores` | Kores (el equipo) | amarillo `#F6C760` · 13,26:1 | `#8A6100` · 4,78:1 |
     | `--kz-c-tema-novedades` | Novedades | lila `#C4A7FF` · 10,32:1 | `#7C4BC9` · 4,89:1 |
     | `--kz-c-tema-corteza` | Método y la familia Korteza | turquesa `#35E0D0` · 12,72:1 | `#12776D` · 4,66:1 |

     **Un color por bloque**, nunca dos temas en la misma tarjeta, y siempre como acento: sin fondos de color a
     pantalla completa ni degradados. Nunca en botones, enlaces, foco ni estados. El turquesa no marca secciones de
     la landing porque se confunde con el cian de la acción.
  3. **Semánticos = estados** (Success, Critical, Warning, Info): solo comunican un estado.
- **Kores.** En todo lo visible, los subagentes se llaman **Kores** (singular **Kore**): un Kore es un subagente de
  Claude Code con cara, oficio y memoria. Los nombres técnicos no cambian (`agents/`, `subagent`, `memory: user`,
  `data-kz-conteo="agentes"`), y una frase que habla del mecanismo de Claude Code («subagentes», «modo agéntico»)
  sigue diciendo agente. Cada familia de Kores conserva su color: Korteza turquesa, Claude Code terracota, GSD
  amarillo; la sección de los Kores usa el amarillo como color de tema.
- **El cian `#2DDCEB` es el único color de actividad**: la órbita del logo, lo que se enciende (sinapsis, en vivo),
  la acción principal (una por pantalla), el foco y el control encendido (casilla, opción, interruptor). Si no está
  activo, no es cian. **La selección** (pestaña, ficha, página, enlace del índice) va en el color del texto, y avatares,
  contadores, barras y filetes van en neutro, en su color de estado o en el color del tema de su bloque.
- **El rojo es estado o peligro, nunca decoración.** Fuera de una etiqueta de estado (vencido, caído), el rojo solo
  aparece en una acción destructiva (borrar, quitar, descartar, revocar, desconectar) y siempre como `.kz-btn--danger`:
  en el botón que la dispara (pie del editor) y en el botón que la confirma en el diálogo, con el mismo verbo.
  **Descartar cambios sin guardar es peligro:** «Descartar» (pie del editor, respuestas, borrador) va en `.kz-btn--danger`
  y, si hay cambios, pide confirmación con «Descartar cambios»; «Cancelar» de una ficha nueva que aún no existe queda
  secundario. Nada de
  texto rojo suelto ni botones fantasma teñidos de rojo; un error de carga va en la caja de error con «Reintentar».
- **Enlaces en el color del texto, subrayados** (también `.kz-btn--link` y los del pie): el cian no marca enlaces.
  **Contadores en neutro**, también el de avisos: la urgencia la dice la etiqueta de estado, no el contador.
- **Núcleo separado:** en el isotipo, un anillo de 16/1024 en el color del fondo separa el núcleo de la órbita, para
  que no dependa del contraste entre los dos (en `#kz-mark` lo toma de `--kz-c-mark-gap`, por defecto `--kz-c-bg`).
- **Sin resplandores:** ni `glow` ni halos. Al pasar el cursor, el primario solo cambia de tono (`--kz-c-accent-hover`).
- **El único degradado es el del logo**, en la órbita del isotipo y con dos cianes cercanos a 135°: `#2DDCEB → #12B3C4`
  en oscuro (`--kz-logo-gradient`, 12,55:1 a 8,27:1 sobre negro) y `#0B6C77 → #085A63` en claro
  (`--kz-logo-gradient-light`, 5,29:1 a 6,83:1 sobre Cloud Dancer). Nunca hacia
  azul ni violeta. Botones, texto, fondos, bordes y la red van en cian sólido. El núcleo del isotipo es sólido:
  Cloud Dancer en oscuro, tinta `#121212` en claro.
- **Texto sobre el cian, siempre negro** (12,55:1); el blanco da 1,67:1 y el Cloud Dancer 1,44:1.
- **Tema claro:** fondo Cloud Dancer `#F0EEE9`, superficies blancas, texto tinta `#121212`, secundario `#55524C`; el cian
  pasa a **cian profundo `#0B6C77`** (5,29:1 sobre el fondo) con texto blanco encima (6,13:1).
- **Excepción del tema claro: los lienzos van siempre oscuros.** El mapa, la corteza, el aprendizaje y la oficina 3D de la
  consola son pantallas (llevan `data-theme="dark"`) y no cambian con el tema: la red, las neuronas y la escena se leen
  sobre negro. Lo que rodea al lienzo (cabecera, riel, paneles fuera de él) sí sigue el tema claro.
  En la oficina 3D, suelos, paredes y muebles van en grises cálidos oscuros y el cian solo se enciende en el agente que
  trabaja; los accesorios de cada agente (sombrero, casco, insignia) conservan su color porque lo identifican.
- **La red neuronal es fondo** (banner, portadas, landing): neuronas sobrias, líneas finas en el color del texto, muy
  tenues, y el cian solo en lo que se enciende. Un solo pulso, y solo en portadas y banner. Nunca como logo.
- **Escala de seis tamaños** en variables (`--kz-fs-xs` a `--kz-fs-xxl`: 12, 14, 16, 20, 28-40 y 40-72 px); ningún
  tamaño suelto ni texto por debajo de 12 px. En celular, todo control mide al menos 44 px.
- **Tipografía:** Ubuntu (títulos y cifras grandes en Medium 500, logotipo 700), Inter (interfaz), JetBrains Mono (datos y código).
  Siempre desde `fonts/fonts.css`, nunca desde Google Fonts: la marca funciona sin red.
- **Lema:** «Intelligence in Motion.» El cierre en español es «Organiza. Decide. Ejecuta. Aprende.».
- **Los textos solo prometen lo que el código hace.** Nada de «evita todos los errores» ni «trazabilidad total»
  (auditoría externa del 13/12, H1 y H11).
- **Nunca un cerebro como símbolo principal**: la marca es la órbita, que tiene que leerse a 24 px.
- **Estados:** Vigente = Success, Vencido = Critical, En QA = Info, Bloqueado = Warning. Solo comunican estados.
- **Datos de ejemplo siempre ficticios:** Ana Ejemplo, Proyecto Demo, DEMO-123.
- Histórico: hasta el 14/12/2026 la paleta fue «Intelligence Spectrum» (degradado cian → azul → violeta sobre azul
  marino); se retiró porque se veía genérica. Sus alias (`--kz-gradient`, `--kz-deep-space`, `--kz-light`,
  `--kz-cyan-dot`, `.kz-gradient-text`) se retiraron el 15/12/2026, cuando la landing y la consola dejaron de usarlos.
