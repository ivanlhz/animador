---
name: animador-vectores
description: "Cómo hacer vectores animables con animador (editor de animación vectorial que importa SVG y exporta Lottie y .riv): SVG con piezas en grupos con nombre y pivote, pocos nodos y forma fiel, comprobación de importación con scripts/import-svg.mjs, revisión a 1x y 3x, y cómo llevar las piezas a una app (Lottie, .riv o react-native-svg) y animarlas con un movimiento que se lea natural. Se dispara con 'pásalo a vector', 'hazlo animable', 'vectoriza este personaje', 'SVG para animador', 'importa en animador', 'anima a X', 'la animación no es fluida', 'cola/trenza/farol que se mueva'."
---

# Vectores animables con animador

animador es un editor de animación vectorial (navegador y escritorio). Importa SVG (File > Import SVG), se anima en el
Timeline y exporta a Lottie y a `.riv`. No tiene API ni modo sin interfaz: un agente trabaja **escribiendo el SVG**
y comprobándolo con `scripts/import-svg.mjs`, que lo importa por la interfaz real y guarda el `.animador`.

Flujo: referencia -> SVG animable -> comprobación de importación -> revisión -> paso a la app -> animación -> comprobación.

## 1. Referencia

- Parte de una imagen raster (boceto, imagen ya aprobada o una generada). Si la imagen que se publica es una versión
  cuantizada distinta de la del generador, mide y compara contra la publicada.
- Colores planos. Aplanar por código una imagen con texturas o degradados no da buenas formas: pide la referencia plana.
- Sin textos en la imagen: los textos los pone la app.
- Enséñale la referencia a quien decide antes de vectorizar.

## 2. Reglas del SVG (lo que el importador acepta)

- Solo rellenos planos y trazos. Sin gradientes, filtros, `clipPath`, `mask` ni `use`. Comandos de trazado M, L, Q, C, Z absolutos.
- **Una pieza que se mueve = un `<g id>` con nombre**, y su pivote como primer hijo: `<!-- pivot: 125 285 (hombro) -->`
  (o en un `<nombre>.pivots.json` aparte: `{ "id": [x, y] }`). File > Import SVG lee los comentarios; el `pivots.json`
  solo lo lee el servidor MCP (`svg_import`, o su parámetro `pivots`), porque el selector de archivos del navegador no ve el
  archivo vecino. En ambos, el origen de cada grupo queda en su pivote sin mover la pieza.
- Nombres estables: `eyes` > `eye-left`/`eye-right`, `eyebrows`, `mouth`, `cheeks`, `head`, `arm-*`, `leg-*`, `tail` > `tail-1..n`.
- El `<g>` solo lleva `id` y `display`: un `transform`, `fill` u `opacity` en el grupo se pierde al importar.
  Los `id` no se repiten en los `path` hijos.
- Un estado distinto (párpado cerrado, brazo saludando, cofre abierto) se dibuja como grupo aparte VISIBLE y se oculta
  con opacidad 0 en la animación: el importador descarta los grupos con `display="none"`.
- Orden de dibujo = orden en el archivo (el primero queda detrás).
- Las partes tapadas siguen por debajo de lo que las tapa (brazo bajo el cuerpo, trenza bajo la cabeza), para que al
  moverse no se abran huecos. Extensión corta (1-3 px en brazos y manos), más solo donde la pieza continúa de verdad.
- `viewBox` con margen donde la figura toca el borde, para que no se corte ningún contorno.
- Cada versión en una carpeta nueva (`<cosa>-vN-AAAA-MM-DD`): nunca sobrescribir una entrega, menos una aprobada.

## 3. Dibujar: pocos nodos y forma fiel

- Cada forma como la dibujaría un ilustrador: nodos en los extremos de curvatura y en las esquinas reales, continuidad G1
  en el resto. Orientación: ~16 segmentos por trazado como máximo, cabeza 4-8, ojos y mejillas como elipses,
  líneas finas (boca, cejas, pestañas, pliegues) como trazos de 1-3 segmentos con `stroke-linecap="round"`.
- No uses la salida cruda de potrace: da 100-240 nodos por forma y líneas que tiemblan.
- Ajustar a una máscara conserva la distancia y pierde el dibujo. Las piezas con carácter (manos, lazos, colas, trenzas,
  objetos mecánicos o simétricos, cruces de dos piezas) se dibujan a mano con nodos medidos sobre una cuadrícula ampliada
  de la referencia. Mide filas y columnas con números: leer coordenadas a ojo sobre una captura falla por 1-3 px.
- Dibuja la estructura, no los colores: una cara es una elipse completa que sigue por detrás del flequillo; un pelo es una
  cúpula detrás y un flequillo delante.
- Un color de contorno por zona (versión oscura y saturada del relleno vecino), nunca un negro para todo. El ancho del
  contorno se mide en la referencia (2 x mediana de la transformada de distancia sobre el esqueleto de la línea).
- Relleno y contorno de una pieza en el mismo `path`: el trazo va encima de su propio borde y el relleno no se sale de él.
- Una línea que acaba en punta es UNA curva central: el trazo en un tramo y la punta afilada construida sobre los nodos
  que quedan. Nunca una segunda forma dibujada aparte.
- Una zona cuyo borde sigue una línea toma esa misma curva como borde, no una paralela.
- Donde se juntan tres o más formas (nudo, alas, cola), pon debajo una forma de respaldo del color del contorno: las que solo
  se tocan dejan agujeros de subpíxel a 3x.
- Rellenos primero y trazos al final: un relleno dibujado después de un trazo lo parte por la mitad.
- Las piezas simétricas no siempre son espejos exactos en la referencia: mide el desfase.

## 4. Comprobar la importación

```
cd <repo de animador>
pnpm dev --port 5280                                   # en segundo plano
node scripts/import-svg.mjs <carpeta> <nombre> [...]   # ANIMADOR_URL para otro puerto, CHROME_PATH para otro Chrome
```

Debe imprimir `errores []` y los grupos con nombre en el árbol; deja `<nombre>.animador` y `<nombre>-animador-editor.png`
junto al SVG. Código 1 si algo falla. Al acabar, para el servidor y comprueba que nada escucha en el puerto.

## 5. Revisión antes de enseñar nada

- Renderiza a 1x y 3x en Chrome y ponlo junto a la referencia. Revisa cada unión ampliada.
- Lista: silueta, proporciones y pose iguales; cada contorno es una línea continua sin escalones, picos ni dobles; ningún
  relleno se sale del trazo; ningún contorno de una pieza tapada asoma; cara (ojos, cejas, boca, mejillas) en su sitio;
  manos y objetos sujetos limpios; nada cortado en el borde; SVG sin elementos prohibidos y con pivotes en cada grupo.
- **Huecos sobre fondo saturado, contados**: rellena la máscara alfa y cuenta los píxeles transparentes encerrados a 1x y 3x.
  Sobre blanco no se ven.
- La primera versión casi nunca pasa: cuenta con 2-3 rondas. Un revisor independiente mide mejor que quien vectorizó;
  solo cuenta lo que se mide, no un «arreglado».

## 6. Paso a la app

- **Lottie o .riv**: anima en animador y exporta (File > Export for Runtime / Export .riv).
- **react-native-svg** (animación por código): genera un componente por SVG con una ranura por cada `<g id>` y sus
  metadatos `pivot` y `bbox`, para que el código mueva cada pieza. El SVG sigue saliendo de animador; este paso no dibuja.

## 7. Animación en react-native-svg (Android)

- **`matrix` en nativo, nunca `transform` animado**: react-native-svg en Android descompone el transform y gira alrededor
  del centro de la vista. En web, `transform`.
- Compón matrices (`rotateAbout`, `scaleXYAbout`, `translate`, `multiply`). Para ondear una tela sin despegarla, inclinación
  (skewX) alrededor de su borde fijo.
- Un solo reloj a 30 fps como mucho, parado sin foco y sin animación con movimiento reducido.
- Cada prop animada vuelve a rasterizar el `<Svg>` entero: fondo estático en una capa y piezas animadas en capas pequeñas.
- Un `useAnimatedProps` por componente.
- Curvas como funciones puras del tiempo (`'worklet'`) con test. Reacción al toque = función de `reloj - momentoDelToque`.
- Lo que se balancea junto al borde de la pantalla: limita el ángulo (±1-1,5°) para que no se vea el corte.

## 8. Que el movimiento se lea natural

- Nada de dos keys por hueso con retraso: se lee rígido. Colas, trenzas, bufandas: onda viajera con fase por segmento,
  amplitud creciente hacia la punta, Ease In Out y sin tramos quietos.
- Gestos propios del objeto: un farol es un péndulo; una llama tiembla con dos senos de periodos distintos.
- Reposo discreto (±2-6°, respiración ~1 %); reacción clara (saltito con aplastar y estirar).
- Parpadeo con desfase por personaje: ojo aplastado en Y a ~0,1, o párpado dibujado si el ojo tiene blanco.
- Movimiento continuo: comprueba en test que entre fotogramas a 30 fps no hay saltos, y cuida las costuras entre fases.
- Principios: anticipación, aplastar y estirar, seguimiento, arcos y ease.

## 9. Antes de decir «hecho»

- Typecheck, lint y tests en verde.
- Míralo en un navegador real a tamaño de móvil, con hoja de contacto de fotogramas (reposo cada 0,4 s, toque cada 90 ms
  y una ráfaga para el parpadeo). Ninguna pieza se despega.
- Para movimiento fino, enseña primero una tira corta solo de ese movimiento.
