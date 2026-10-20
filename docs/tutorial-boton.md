# Tutorial: el botón de "Rive 101 - Build a simple button" en animador

Vídeo: https://www.youtube.com/watch?v=hlEPcxhc2pI (Rive, septiembre de 2025, 7 min 47 s). Transcripción por pasos: https://rive101.com/en/lesson/6-14/. Las lecciones 6.9 (Listeners) y 6.6 (Conditions) de rive101.com explican las piezas que usa.

El botón tiene un grupo dentro de otro: `hover` (fuera) escala al 110 % y cambia el color, y `click` (dentro) hace el rebote. Así las dos animaciones tocan la escala de grupos distintos y no se pisan. La State Machine tiene dos layers que funcionan a la vez, `hover` y `click`, y un View Model con un Boolean `bool` y un Trigger `trig`.

`node scripts\check-tutorial-button.mjs` hace todo el recorrido en Chrome, por la interfaz. Con `pnpm dev` en otra terminal, prueba el resultado con el ratón real y comprueba lo que descarga File > Save. Con `$env:UPDATE_EXAMPLES='1'` antes del comando lo copia además a `examples\boton-rive101.anim.json`. Ese archivo ya está en el repositorio: si quieres abrirlo hecho, usa File > Open.

## Paso a paso

| Minuto | En el vídeo (Rive) | En animador | ¿Igual? |
|---|---|---|---|
| 00:04 | Rectángulo (herramienta Shape), relleno negro, esquinas redondeadas con el asa del vértice, centrado en el artboard. Texto "Aceptar" encima | Tecla **R** y arrastrar en el Stage. En el Inspector: **Size** W 240 / H 80, **Corner** R 24 y **Fill**: clic en la muestra, HEX `#000000`. Centrar con **Shift+H** y **Shift+V** (Align Center y Middle). Renombrar a `button` con doble clic en Hierarchy. Después el texto: tecla **T** y clic sobre el botón. Sale `Text` seleccionado: escribe `Aceptar` (sustituye a `Text`) y pulsa **Esc**. En el Inspector, **Fill** `#FFFFFF` y, en la sección **Text**, **Size** 24. Con el texto seleccionado, **Shift+H** y **Shift+V** lo centran en el artboard, es decir, en el botón | Sí. Las esquinas se cambian con el campo Corner, no arrastrando un asa en el Stage. Para corregir el texto, doble clic sobre él |
| 00:33 | Seleccionar las capas, **Cmd+G**, y otra vez **Cmd+G** para meter el grupo en otro. Renombrar el de fuera `hover` y el de dentro `click` | Clic en `button` en Hierarchy y **Ctrl+clic** en `Text`. **Ctrl+G** dos veces. Doble clic en cada fila de Hierarchy: la de arriba es `hover` y la de dentro `click` | Sí (Ctrl en Windows). El grupo nace con el origen en el centro de lo que agrupa, así que escala en su sitio |
| 01:18 | **Tab** para Animate y tres timelines: `no hover`, `hover` y `click` | **Tab**. En **Animations**, **+ Timeline** tres veces y doble clic para renombrar | Sí |
| 01:36 | `no hover`: key de escala al 100 % del grupo y key del relleno negro. `hover`: escala al 110 % y relleno azul | Clic en `no hover`. En Hierarchy, `hover` y los rombos de **Scale** X e Y (key con el valor actual). Luego `button` y el rombo de **Fill**. Clic en `hover`: grupo `hover`, Scale X 1.1 e Y 1.1 (crea las keys), y `button` con Fill `#2563EB` (crea la key de color) | Sí. Si activas la cadena de Scale, con X basta: Y cambia en la misma proporción |
| 02:13 | `click`: grupo `click`, **U** para ver las keys, y la escala 90 % → 105 % → 98 % → 101 % → 100 %. Seleccionar todas las keys y Cubic | Clic en `click`. Grupo `click`, **One-Shot** en la barra del Timeline y rombos de Scale X e Y en el frame 0. Después, para cada frame (6, 14, 22, 30, 38) escribes el frame en **Current** y pones Scale X e Y a 0.9, 1.05, 0.98, 1.01 y 1. Clic en la primera key, **Shift+clic** en las demás y **F8** (Cubic Ease In Out). Que son Cubic se ve en el panel **Interpolation**, a la derecha del Timeline: dice "12 keys" y tiene marcado **Cubic**. Shift+clic en un rombo de la fila resumen (la del grupo) solo añade sus keys, nunca las quita | Casi. **U** no existe porque el Timeline ya enseña las keys de todo lo animado. Los valores del vídeo son orientativos: el script usa estos frames |
| 02:57 | Separar las keys y desplazarlas un poco para dar el efecto "Liquid Bounce" | Arrastrar las keys en el Timeline (con Shift se seleccionan varias) | Sí, a mano. El script no lo hace porque es una cuestión de gusto |
| 03:25 | State Machine. Renombrar la layer base a `hover`. `no hover` queda en Entry. Arrastrar `hover` al Graph y unir ida y vuelta | En Animations, **+ State Machine**: como en Rive, ya trae `no hover` (la primera animación) unida a Entry. Doble clic en la pestaña `Layer 1` para renombrarla `hover`. Arrastrar `hover` desde Animations al Graph (o **+ State > hover** en la barra del Graph, o clic derecho). Para cada flecha, acercar el cursor al borde del estado hasta que sale el **círculo** y arrastrarlo al destino: no hover → hover y hover → no hover | Sí |
| 03:56 | Seleccionar el artboard y crear un View Model, que se asigna al artboard. En el panel **Data**, propiedades `bool` (Boolean) y `trig` (Trigger) | Un archivo nuevo ya trae **ViewModel1** con la instancia **Instance** asignada al artboard, como los archivos nuevos de Rive. Se ve en el Inspector del artboard (sin nada seleccionado): **View Model** e **Instance**. En la pestaña **Data** (Ctrl+2), el **+** junto a ViewModel1 (Add View Model Property) > Boolean y > Trigger. Doble clic en cada nombre para renombrar `bool` y `trig` | Sí. Si el artboard no tiene View Model, **+ > View Model** en Data lo crea y se lo asigna |
| 04:19 | Condiciones: `bool == true` hacia hover y `bool == false` de vuelta. 500 ms y curva Cubic en las dos. Probar con las casillas de datos | Clic en el círculo central de la flecha no hover → hover. **+ Condition** ya propone `bool == true` (la primera propiedad del View Model). **Duration** 500 ms e **Interpolation** Ease In Out. En la de vuelta, + Condition y Valor `false`. Para probar: **Play SM** y marcar o desmarcar `bool` en Data | Sí. Durante Play, Data enseña y cambia los valores en vivo. Al parar, la instancia guardada sigue como estaba |
| 05:07 | Listeners `enter` y `exit` con target `button`: Pointer Enter → `bool = true`, Pointer Exit → `bool = false` | Selecciona `button` en Hierarchy. Junto al Graph, pestaña **Listeners** > **+ Listener** (o el icono de listeners junto a la State Machine en Animations y su +). En el Inspector: Name `enter` y **Listen to** Pointer Enter. En el panel **Actions** bajo el Graph, **+ > View Model Change**: `bool` `= true`. Repite con `exit`, Pointer Exit y `= false` | Sí. Input Change sigue en el menú, marcado como deprecated |
| 05:57 | Nueva layer `click`. Arrastrar la timeline `click` dos veces al Graph y unirlas en bucle desde Entry | **+** junto a las pestañas de layers, doble clic para renombrar `click`. **+ State > click** dos veces: el segundo queda debajo del primero, con hueco para las dos flechas. Renombra el segundo estado `click 2` en el Inspector (Name). Flechas Entry → click, click → click 2 y click 2 → click | Sí. El nombre `click 2` solo sirve para distinguirlos en el Graph |
| 06:29 | Seleccionar las tres transiciones a la vez y ponerles la condición `trig` | Selecciona cada transición y pulsa **+ Condition**. En el primer desplegable de la condición elige `trig` (sin operador: "se dispara") | No del todo: animador no selecciona varias transiciones a la vez, así que la condición se pone en las tres una por una |
| 07:13 | Listener `click trig` sobre `button`: Pointer Down → disparar `trig`. Probar hover y clics rápidos | **+ Listener** con `button` seleccionado: Name `click trig`, Listen to Pointer Down, **+ > View Model Change** y propiedad `trig` (Fire). **Play SM** (o Shift+Space): el ratón sobre el botón lo pone azul y al 110 % en 500 ms, cada clic rebota (click → click 2 → click) sin esperar a que acabe el anterior y al salir vuelve a negro | Sí |

## Lo que comprueba el script

Lo que el script da por bueno se puede repetir a mano:

- **T** y un clic crean un texto en edición. Lo que se escribe va al lienzo y **Esc** termina. Blanco, a 24 px y centrado con Shift+H y Shift+V, la tinta del texto queda en el centro del botón, medida en los píxeles del Stage.
- La jerarquía queda `hover > click > Text > button`. Las tres timelines tienen sus keys (12 en `click`, todas Cubic). Shift+clic en todas las keys y después en los rombos resumen deja "12 keys" en el panel Interpolation.
- La máquina nueva trae `no hover` unida a Entry. El segundo **+ State** de la layer `click` queda a 80 px o más del primero.
- El Graph vacío enseña "Arrastra una animación aquí o usa +".
- Al acercar el cursor al borde de un estado sale un círculo de 16 px.
- Mientras arrastras se ve una flecha provisional y el destino válido se resalta.
- La ida y la vuelta entre no hover y hover se dibujan separadas, a 28 px.
- `+ Condition` propone `bool == true`. Las dos transiciones de la layer `hover` duran 500 ms con Ease In Out.
- Durante Play, la casilla de `bool` en Data mueve la máquina. Al parar no ha cambiado el valor guardado.
- Con el ratón real:
  - En reposo el botón es negro. El ancho y el color se miden en una fila de píxeles bajo el texto.
  - Al entrar, `hover` se activa y Data marca `bool = true`. A los 500 ms el botón es azul y un 10 % más ancho (medido en los píxeles del Stage).
  - Al pulsar, la layer `click` pasa de Entry a `click`. El botón encoge más de un 4 % mientras `hover` sigue al 110 %. Un segundo clic va a `click 2` y un tercero vuelve a `click`.
  - Al salir, el botón vuelve a negro y a su ancho.
- File > Save guarda el texto `Aceptar` en blanco dentro del grupo `click`, ViewModel1 con `bool` y `trig`, las layers `hover` y `click` y los tres listeners con View Model Change.

Capturas en `evidence\`:

- `29-graph-vacio-*`: Graph vacío con la pista.
- `30-asa-al-acercar-el-cursor-*`: el círculo al acercar el cursor.
- `31-flecha-provisional-*`: la flecha provisional y el destino resaltado.
- `32-panel-data-*`: el panel Data.
- `33-boton-en-play-hover-*` y `33-boton-en-play-click.png`: el botón en Play.

Cada una está en tema oscuro y claro (sufijos `-oscuro` y `-claro`), salvo la del clic. El registro completo queda en `evidence\tutorial-boton.log`.

## Lo que no tiene equivalente

- **U** para revelar keys: no hace falta, porque el Timeline enseña siempre las keys de lo animado.
- **Seleccionar varias transiciones** para editarlas a la vez: se editan una a una.
- **Exportar el botón a una app**: File > Export .riv lleva el botón entero: las tres animaciones, la State Machine con su View Model (bool y trig), los listeners y el texto "Aceptar" con su fuente. La app debe enlazar la instancia del View Model (`dataBinding={AutoBind(true)}` en rive-react-native, o `artboard.bindViewModelInstance` y `machine.bindViewModelInstance` en la web), si no el hover no ocurre. El texto se cambia con `setTextRunValue("Text", "...")`. Se comprueba en el runtime oficial midiendo píxeles (hover al 110 % en azul y rebote de cada pulsación, `pnpm check:riv`; ver `docs/rive-flujo.md` §5.7 y §5.8). Lottie no lleva State Machines.
