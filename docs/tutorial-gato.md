# Tutorial: un gato negro kawaii con los ojos que siguen al ratón

![El gato terminado en Play SM: las pupilas siguen al ratón, la cola se mece, respira y parpadea](media/tutorial-gato.gif)

Referencia visual: un gato negro sentado sobre fondo amarillo anaranjado, con la cabeza grande y redonda, dos orejas triangulares, ojos blancos ovalados con pupilas ovaladas, una nariz pequeña naranja, tres bigotes a cada lado, el cuerpo pequeño, la cola curvada a la derecha y una sombra suave en el suelo. Este tutorial lo construye entero con las herramientas del editor, sin importar nada, y le da tres animaciones (respirar, mecer la cola y parpadear) y unos ojos que siguen al ratón.

Los ojos usan lo de F73 (`docs/rive-flujo.md` §5.11): un **listener Pointer Move** con el artboard de target, una acción **Align Target** por pupila y un **Distance Constraint** (Closer) que no deja que la pupila se aleje más de 12 px del centro de su ojo. Las otras tres animaciones van cada una en su layer de la misma State Machine y no tocan las pupilas.

`pnpm tutorial:gato` hace todo el recorrido en Chrome, por la interfaz (ratón y teclado reales, el documento no se inyecta), con `pnpm dev` en otra terminal. Con `$env:UPDATE_EXAMPLES='1'` antes del comando copia además el documento guardado a `examples\gato.anim.json`, que ya está en el repositorio: si quieres abrirlo hecho, File > Open. Con `$env:ANIMADOR_URL='http://127.0.0.1:5283/'` cambia la dirección del servidor.

Los valores que siguen son los del script. Las posiciones son coordenadas del artboard (400 x 400, origen arriba a la izquierda).

## Paso a paso

### Dibujar

1. **Artboard.** Sin nada seleccionado, el Inspector enseña el artboard. **Name** `Gato`, **Size** W 400 y H 400 y **Background** HEX `#FBB82A`. Pulsa **F** para encuadrarlo.
2. **Sombra.** Tecla **O** y arrastra en el Stage. En el Inspector, **Size** W 170 / H 24, **Position** X 200 / Y 354 y **Fill** `#D9961A`. Doble clic en su fila de Hierarchy y renómbrala `Sombra`. Todo lo que dibujas queda encima de lo anterior, así que el orden de los pasos es el orden de capas, de atrás hacia delante.
3. **Cola.** Tecla **P** (Pluma). Una curva con tres vértices: pulsa y arrastra en (248, 348) hasta (278, 352), en (296, 316) hasta (296, 292) y en (300, 276) hasta (316, 270). Cada arrastre saca el manejador de la curva. **Enter** termina. En el Inspector, **Stroke** `#17141C`, **Thickness** 16 (la Pluma deja el relleno apagado y el trazo con los extremos redondos) y renómbrala `Cola`. Para que gire sobre su base y no sobre su centro, escribe en **Origin** el desplazamiento que lleva el origen a (248, 348): X = 248 menos la X de Position e Y = 348 menos la Y de Position. Al moverlo, Position pasa a 248 / 348 y la cola no se mueve de sitio.
4. **Cuerpo.** Tecla **R** y arrastra. **Size** 100 x 120, **Corner** R 42, **Position** 200 / 300, **Fill** `#17141C`. Renómbralo `Cuerpo` y pon **Origin** Y en 60: el origen queda en la base y Position pasa a 200 / 360. Así, al respirar, el cuerpo crece hacia arriba y no se hunde en la sombra.
5. **Orejas.** Botón **Polygon** de la barra y arrastra. **Points** 3, **Radius** 42, **Corner** R 6, **Position** 146 / 120, **Rotation** -14 y **Fill** `#17141C`. Renómbrala `Oreja izq`. **Ctrl+D** la duplica: renombra la copia `Oreja der` y pon **Position** X 254 y **Rotation** 14.
6. **Cabeza.** **O**, **Size** 232 x 196, **Position** 200 / 206, **Fill** `#17141C`, nombre `Cara`. Tapa la base de las orejas.
7. **Un ojo.** Dos elipses con **O**. La primera es el blanco: `Blanco izq`, **Size** 52 x 64, **Position** 160 / 196 y **Fill** `#FFFFFF`. La segunda es la pupila: `Pupila izq`, **Size** 20 x 28, **Position** 160 / 196 y **Fill** `#0B0B10`. Con la pupila seleccionada, **Ctrl+clic** en `Blanco izq` en Hierarchy y **Ctrl+G**: renombra el grupo `Ojo izq`. El grupo nace con su origen en el centro de lo que agrupa (Position 160 / 196) y sus hijos no se mueven de sitio.
8. **Distance Constraint.** Selecciona `Pupila izq`. En el Inspector, sección **Constraints**, **+ Distance**. **Target** `Blanco izq`, **Distance** 12 y **Closer** (el valor por defecto): la pupila puede acercarse todo lo que quiera, pero no estar a más de 12 px del centro del blanco. Con 12 px de recorrido, una pupila de 20 x 28 no sale nunca de un blanco de 52 x 64.
9. **El otro ojo.** Selecciona `Ojo izq` y **Ctrl+D**: la copia lleva la restricción apuntando al blanco de la copia, no al del ojo izquierdo. Renómbrala `Ojo der`, **Position** X 240 y renombra sus hijos `Pupila der` y `Blanco der`. Mira en el Inspector de `Pupila der` que el Target es `Blanco der`.
10. **Párpados.** Una elipse del color de la cabeza que tapará cada ojo al parpadear: `Párpado izq`, **Size** 58 x 70, **Position** 160 / 196, **Fill** `#17141C`. **Ctrl+D**, `Párpado der` y **Position** X 240. Selecciona los dos, **Ctrl+G** y renombra el grupo `Párpados`. Pon su **Scale** Y en 0: con los ojos abiertos no se ve. (Por qué no se aplasta el grupo de los ojos: ver «Decisiones» más abajo.)
11. **Nariz.** **O**, **Size** 16 x 11, **Position** 200 / 226, **Fill** `#F58A1F`, nombre `Nariz`.
12. **Bigotes.** **R** y un rectángulo fino: `Bigote 1`, **Size** 50 x 3, **Corner** R 1.5, **Position** 84 / 224, **Rotation** 12, **Fill** `#17141C`. **Ctrl+D** dos veces para los otros dos: `Bigote 2` con **Position** Y 235 y **Rotation** 0, y `Bigote 3` con **Position** Y 246 y **Rotation** -12. Clic en `Bigote 3` y **Shift+clic** en `Bigote 1`, **Ctrl+G** y `Bigotes izq`. **Ctrl+D** y `Bigotes der`: **Position** X = 400 menos la X del grupo izquierdo (316) y **Scale** X -100 %. Reflejado, no dibujado otra vez.
13. **Grupo Cabeza.** Clic en `Oreja izq` y **Shift+clic** en `Bigotes der` (todo lo de la cabeza, de abajo a arriba), **Ctrl+G** y `Cabeza`. `Cuerpo`, `Cola` y `Sombra` quedan fuera. La jerarquía queda: `Cabeza` (`Bigotes der`, `Bigotes izq`, `Nariz`, `Párpados`, `Ojo der`, `Ojo izq`, `Cara`, `Oreja der`, `Oreja izq`), `Cuerpo`, `Cola` y `Sombra`.

### Animar (cada animación, en su Timeline)

14. **Tab** para pasar a Animate. Selecciona `Cabeza`, **Presets > Float**: crea una animación de 120 frames (2 s a 60 fps) en bucle con tres keys de Y (sube 8 px y vuelve). En **Animations**, doble clic y renómbrala `Respirar`.
15. **El cuerpo también respira.** Con `Respirar` abierta, selecciona `Cuerpo`. En el frame 0, el rombo de **Scale** Y (key a 100 %). Escribe 60 en **Current** y Scale Y 104; escribe 120 y Scale Y 100. Clic en una key, **Shift+clic** en las otras cinco (las de la cabeza y las del cuerpo) y **F8** (Cubic Ease In Out). El panel **Interpolation** dice «6 keys» y tiene marcado **Cubic**.
16. **Cola.** **+ Timeline** y renómbrala `Cola`. **Duration** 90 y, en la barra del Timeline, **Ping-Pong**. Selecciona `Cola`: en el frame 0, **Rotation** -10 (crea la key); en el frame 90, **Rotation** 12. Selecciona las dos keys y **F8**. Ping-Pong va y vuelve solo: 1,5 s de ida y 1,5 s de vuelta, sin keys de vuelta.
17. **Parpadeo.** **+ Timeline**, `Parpadeo`, **Duration** 240 (4 s) y **Loop** (el valor por defecto). Selecciona `Párpados`. Rombo de **Scale** Y en el frame 0 (key a 0 %); mismo rombo en el 200 (otra key a 0 %); Scale Y 100 en el 208 (cerrado del todo) y Scale Y 0 en el 216 (abierto otra vez). Cuatro keys lineales: los párpados se ven 16 frames (0,27 s), así que el ojo está abierto unos 3,7 s de cada 4.

### State Machine y ojos

18. **State Machine con tres layers.** En Animations, **+ State Machine**: ya trae `Respirar` (la primera animación) unida a Entry y se llama `State Machine 1` (renómbrala `Gato`). Doble clic en la pestaña `Layer 1` y `Respirar`. Después, dos veces: **+** junto a las pestañas (nueva layer), doble clic para renombrarla `Cola` o `Parpadeo`, **+ State** con la animación del mismo nombre y arrastrar desde el círculo del borde derecho de Entry hasta el estado. Las tres layers funcionan a la vez: cada una reproduce la suya y ninguna toca las pupilas.
19. **Listener Pointer Move.** Sin nada seleccionado, pestaña **Listeners** junto al Graph y **+ Listener**. **Name** `Seguir al ratón`, **Listen to** Pointer Move y **Target** `Gato (artboard)`: el evento se dispara con el puntero en cualquier punto del artboard, sin una zona invisible. Bajo el Graph, en **Actions**, **+ > Align Target** dos veces: la primera con Target `Pupila izq` y la segunda con `Pupila der`. Con **Preserve offset** apagado, la pupila salta al puntero (en el espacio de su padre, el ojo) y la restricción de distancia la recorta al radio de 12 px, en la dirección del puntero.
20. **Play SM.** Con el ratón sobre el Stage, las pupilas siguen al puntero: dentro de los 12 px quedan justo debajo de él y fuera quedan en el borde del recorrido y mirando hacia él. Sin Play SM el diseño no se toca (las pupilas siguen en el centro).
21. **File > Save** descarga el `.anim.json`.
22. **File > Export .riv** descarga el `.riv`, sin avisos: listener, Align Target, restricciones, las tres animaciones y la State Machine van en el archivo.

## Lo que comprueba el script

Lo que el script da por bueno se puede repetir a mano:

- Cada paso deja su captura numerada en `evidence\tutorial-gato\` (`01-...png` a `22-...png`, más una por mirada) y una comprobación. Esos PNG no se commitean (`evidence\` está ignorado).
- La jerarquía queda como la del paso 13. La restricción de la copia apunta a `Blanco der`.
- Respirar son 6 keys Cubic (3 en la cabeza y 3 en el cuerpo), Cola son 2 keys Cubic con Ping-Pong y Parpadeo son 4 keys lineales. Las duraciones: 2 s, 1,5 s y 4 s a 60 fps.
- **Las 9 miradas, medidas en los píxeles del Stage con Play SM.** El puntero va al punto medio entre los ojos (centro), a 150 px en las 8 direcciones (este, sureste, sur, suroeste, oeste, noroeste, norte, noreste) y encima del centro del ojo izquierdo. En cada una se mide, para cada ojo, el centro del blanco (píxeles blancos), el centroide de la pupila (píxeles oscuros dentro del blanco) y su área, y se comprueba que:
  - la pupila queda donde manda la fórmula: en el puntero si está a menos de 12 px del centro del ojo y, si no, a 12 px de él en la dirección del puntero (error menor de 2,5 px de pantalla);
  - no sale del ojo: se mueve como mucho 12 px y su área oscura sigue siendo la de una pupila entera (entre el 85 % y el 115 %);
  - con el puntero lejos, la dirección de la pupila coincide con la del puntero a menos de 4 grados.
  Si en ese momento el gato está parpadeando, la medición espera a que termine.
- En reposo, y tras Stop SM, las pupilas están en el centro de su ojo.
- **File > Save** guarda tres animaciones (`Respirar:120:loop`, `Cola:90:pingPong`, `Parpadeo:240:loop`), las tres layers, un listener `pointerMove` con target el artboard y dos acciones `alignTarget`, y un Distance Closer de 12 px en cada pupila hacia su blanco. Ninguna animación tiene keys en las pupilas. Dos ejecuciones seguidas dejan el mismo documento (misma huella sin contar los ids).
- **El `.riv` en el runtime oficial** (`@rive-app/canvas-advanced`, el de `pnpm check:ojos`): carga sin avisos, con una State Machine y tres animaciones. Sin puntero, la cabeza sube 8 px a 1 s y vuelve a 2 s, el cuerpo se estira un 4 %, la cola va de -10° a 12° y vuelve a -10° a los 3 s (Ping-Pong) y los párpados se cierran del todo a los 3,47 s. Con el puntero en las 10 posiciones de arriba, la matriz de mundo de cada pupila coincide con la fórmula (error menor de 1e-5 px), no sale del radio y los píxeles que dibuja Rive tienen la pupila donde dice la matriz.

## Medios

Todo se genera en `evidence\tutorial-gato\`: `tutorial-gato.mp4` (el proceso entero con el cursor falso de `scripts\lib\fake-cursor.mjs` y un rótulo por paso), `gato-clip.mp4` y `gato-clip.gif` (el gato en Play SM con el ratón moviéndose y los ojos siguiéndolo), `gato.anim.json`, `gato.riv`, `resumen.json` y `tutorial-gato.log`. El clip, que pesa poco, se copia además a `docs\media\tutorial-gato.mp4` y `docs\media\tutorial-gato.gif` (el de esta página). El vídeo y el GIF los codifica ffmpeg (tiene que estar en el PATH) a partir de capturas del navegador, como `scripts\record-readme-media.mjs`.

## Decisiones y diferencias con la referencia

- **El parpadeo no aplasta los ojos.** Lo primero que se probó fue escalar en Y un grupo con los dos ojos. Hace que `Align Target` calcule la posición local de la pupila con una escala de 0,08: al volver la escala a 1 la pupila acaba en otra dirección hasta que el ratón se mueve otra vez. Con los párpados (formas aparte, que no son padres de las pupilas) las pupilas no se enteran del parpadeo.
- **El mismo gato que `examples\gato-ojos.anim.json`, pero no el mismo documento.** El de `gato-ojos` es el ejemplo mínimo de F73 (generado por código, naranja, una cola que se mece y un nodo vacío en el centro de cada ojo como target). `gato.anim.json` es el del tutorial: negro, hecho por la interfaz, con tres animaciones en tres layers, párpados y sombra, y el blanco del ojo como target del Distance (sin nodos vacíos). Los dos conviven: `check:ojos` sigue usando el primero. Los nombres de los nodos son distintos (`Pupila izq` y `Pupila izquierda`).
- **La pupila sigue al puntero a 1:1** dentro del radio y se queda en el borde fuera de él; no hay retardo ni suavizado, porque Align Target salta al puntero (limitación de F73, ver §5.11).
- **Respecto a la imagen:** el fondo es un amarillo liso (el del original es un degradado radial suave), la sombra es una elipse sin desenfoque, el cuerpo es un rectángulo redondeado (el original es más alto y estrecho por arriba), la cola es un trazo de grosor fijo (la del original se afina hacia la punta), los ojos son simétricos y sin inclinación, y los bigotes son rectángulos finos rectos.
- **Lottie** no lleva State Machines ni restricciones: exportar este gato a Lottie avisa y sale sin los ojos que siguen al ratón. El `.riv` es el formato para esto.
