> **15/12/2026 · marca Korteza «Implante»:** solo cambió lo visual; guion, tiempos y música iguales. Manda sobre el LOOK de abajo:
> negro #000000, superficies #0E0E0F, líneas #262628/#3A3A3D, texto Cloud Dancer #F0EEE9 y secundario #A8A59E; el cian #2DDCEB
> solo en lo activo; títulos en Ubuntu 300 con la palabra de énfasis en peso 500 (nunca en color); UI en Inter y JetBrains Mono
> (fuentes en assets/fonts); red neuronal quieta de brand/red-neuronal.js de fondo; cierre con el isotipo y KORTEZA 6.0.
> La pregunta va en Cloud Dancer y el barrido y las 10 encendidas en cian. Los lóbulos (neuronas y rótulos)
> van en el color de su tema, como la Corteza de la consola: Método #35e0d0, Arquitectura #7cc4ff, Backend #4c9bff,
> Frontend #a97bff, Seguridad #ff7a9a, Datos #f6c760, Pruebas #7ee0a1, Entorno #ff9a52, Git #c4a7ff.

> **03/12 · v2:** el ejemplo de CO-077 se reemplazó por el de APIFacturacion (antes y después de aprender). Escenas: chat 0-14, nota 14-22, vectores 22-28.5, cerebro 28.5-42.5, cierre 42.5-47. Lo de abajo es la v1.

GOAL:    quien lo ve entiende en 45 s cómo aprende y cómo busca el cerebro del Personal OS: el texto queda en una nota .md,
         la nota se parte en trozos, cada trozo se vuelve un vector; al preguntar, la pregunta se vuelve vector, se compara
         con TODOS los trozos en milisegundos y solo se encienden las 10 notas más parecidas.
OUTPUT:  HyperFrames, 1920 x 1080, 30 fps, 45 s = 1350 frames. Loop silencioso (como «Ahora sueña»).
FACTS:   (cerebro real, 03/12/2026) 1.610 notas · 13.744 trozos · modelo minishlab/potion-multilingual-128M, local en CPU.
         CO-077 tiene 8 trozos: 0 síntesis, 1 Regla, 2 Por qué, 3 Ver también, 4-7 preguntas que responde.
         Pregunta «¿Los totales del informe los saca la IA o el código?» → 1.º CO-077 (0,562) por su trozo 5
         «¿Por qué los cálculos van en código y no en el prompt?»; 5.º CO-029 (0,514). Los valores del vector son ilustrativos
         (rotulado en pantalla). Las demás 8 notas encendidas van sin título (traen nombres de clientes).
LOOK:    el de «Ahora sueña»: ground #070b12 con tintes radiales; paneles #0f1622, borde rgba(120,150,200,.22), radio 18 px.
         ink #e6ecf7, tenue #7688a4. SABER/notas = cian #35e0d0; PREGUNTA = ámbar #f6c760; preguntas de la nota = violeta #a97bff.
         Display Inter 900; UI JetBrains Mono.
MOTION:  llegadas expo.out 0.5-0.7 s; salidas power3.in 40 % más cortas; títulos por palabra blur 6→0, 0.13 s, 0.07 s entre palabras.
         Tecleo con steps() (un carácter = 18 px de JetBrains Mono a 30 px).
SHOTS:   0-6    escribe: bitácora, se teclea «Hoja de horas: el total lo sacó el chat y no cuadraba». «Todo empieza como una línea de texto.»
         6-15   nota: la tarjeta .md de CO-077 (frontmatter, Regla, Por qué, Ver también) + «4 preguntas que responde»;
                líneas de corte, se separa en 8 trozos en rejilla 4x2. «Lo aprendido queda en una nota .md» / «Se parte en trozos de ~900 caracteres» / «Más las preguntas que la nota responde».
         15-23  vectores: cada trozo entra al chip del modelo y sale como fila de barras; las filas se vuelven 8 puntos.
                «Cada trozo se vuelve números: su significado.» / «El modelo corre en tu PC, sin servidor ni API.»
         23-41  cerebro: los 8 puntos rodean el nodo CO-077, sinapsis «ver también» a CO-029, CO-037, CO-019; contador real.
                La pregunta se teclea arriba (ámbar), se vuelve vector, un radar barre TODOS los puntos (contador a 13.744),
                todo se atenúa y se encienden 10 notas con líneas a la pregunta; ranking con similitudes reales; gana CO-077.
         41-45  cierre: «Busca por significado.» + lockup Personal OS 4.33 + chip «os-buscar --significado».
BANNED:  mascotas de Anana; datos reales de clientes o personas; tres tarjetas en fila; logo en esquina; partículas decorativas;
         todo entrando con fade + slide-up; números inventados presentados como reales.
QA:      f90 (tecleo), f300 (nota legible), f420 (8 trozos), f570 (vectores), f760 (nodo y ver también), f1000 (radar),
         f1110 (10 encendidas + ranking), f1200 (trozo ganador), f1300 (cierre).
