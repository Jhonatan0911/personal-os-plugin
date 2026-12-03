# Cómo aprende el cerebro · tres storylines

Una idea: **lo que escribes se vuelve nota, la nota se parte en trozos con significado, y al preguntar se compara
tu pregunta con todos los trozos en milisegundos y solo se encienden las notas que de verdad responden.**

Hechos de la fuente (`cerebro-vectores.py`, 03/12/2026): trozos de ~900 caracteres por encabezado o párrafo; trozo 0 =
título + resumen; las preguntas que responde la nota son trozos propios; modelo local `potion-multilingual-128M`, en la CPU;
búsqueda = coseno contra todos los trozos (fuerza bruta), cada nota cuenta por su mejor trozo, tope 10.
Estado real: 1.610 notas · 13.744 trozos. Ojo: **sí compara contra todo**; lo que se enciende son solo las que coinciden.

## A · «Una frase hace el viaje» (recomendada: un solo ejemplo de punta a punta, se entiende a la primera)
Dispositivo: el ejemplo trabajado. Forma: cadena objeto a objeto (cada plano termina en lo que abre el siguiente).
Una frase real de la bitácora viaja: se escribe → se vuelve tarjeta .md → la tarjeta se corta en trozos → cada trozo
se vuelve una fila de números (vector) → cae como neurona en el cerebro. Luego, una pregunta con otras palabras entra,
se vuelve vector, un barrido recorre los 13.744 trozos en un parpadeo y solo se encienden 10, con la frase original arriba.
- Primeros 2 s: terminal de la bitácora con el cursor escribiendo «17:30 · Hoja de horas: el total lo sacó el chat y no cuadraba».
- Beats: frase → nota .md → trozos → vectores → neurona en su lóbulo → pregunta «¿Los totales del informe los saca la IA o el código?» → vector →
  barrido por todo → 10 se encienden → la respuesta → cierre «Busca por significado, no por palabra».
- Look: la consola neuronal de «Ahora sueña» (fondo #070b12, paneles #0f1622, cian del saber, ámbar para la pregunta).
- Sonido: lazo silencioso para la landing, como «Ahora sueña»; pista de música aparte opcional.

## B · «La biblioteca que lee el sentido»
Dispositivo: antes y después. Forma: pantalla dividida que se vuelve una.
Izquierda, la búsqueda por palabra: «renunció» no encuentra «la salida de una persona del equipo», cero resultados.
Derecha, el cerebro: la misma pregunta se vuelve vector y encuentra la nota. Luego la pantalla se une y se explica el porqué
(trozos, vectores, coseno) en el lado ganador.
- Primeros 2 s: dos buscadores lado a lado con «renunció» tecleado en ambos.
- Beats: dos buscadores → izquierda falla → derecha acierta → zoom al cerebro: troceo y vectores → barrido → cierre.
- Look: el mismo de la consola; el lado viejo en gris apagado.
- Sonido: silencioso.

## C · «Un mapa de significados» (la arriesgada)
Dispositivo: el objeto es la explicación. Forma: un vuelo por un solo mundo.
El cerebro es un mapa: cada trozo es una estrella puesta donde cae su significado (los parecidos quedan cerca). La cámara
vuela: una nota nueva se parte y sus trozos caen en distintas constelaciones; luego la pregunta cae como un cometa ámbar
en el mapa y el radar mide la distancia a todas; las 10 más cercanas se encienden y forman un camino.
- Primeros 2 s: un campo de 13.744 puntos tenues; un rótulo «cada punto es un trozo de lo que sabes».
- Beats: el mapa → una nota entra y se dispersa por significado → la pregunta cae → radar a todo → 10 cercanas → cierre.
- Look: el mapa sobre el fondo de la consola, puntos coloreados por lóbulo.
- Sonido: silencioso.
