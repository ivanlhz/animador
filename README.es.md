# animador

English documentation: [README.md](README.md)

![animador, editor con tema oscuro](docs/media/hero-dark.png)

Editor de animaciones vectoriales, en el navegador y como app de escritorio (Windows, macOS y Linux), con un flujo de trabajo inspirado en el de Rive (Design / Animate, Hierarchy, Inspector, Timeline, keys e Interpolation). Exporta a Lottie para usarlas en apps móviles y al formato `.riv`.

> **Aviso de marca.** animador es un proyecto independiente, no afiliado ni respaldado por Rive, Inc. Rive es una marca de sus respectivos titulares. animador exporta al formato .riv usando el runtime abierto de Rive. No usa código, logos ni formatos internos de Rive; los nombres de la interfaz (Artboard, State Machine, View Model...) y las menciones a Rive en estas páginas son descriptivas.

Licencia [MIT](LICENSE). Las fuentes incluidas van bajo la SIL Open Font License y las dependencias con la suya: ver [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Para colaborar, [CONTRIBUTING.md](CONTRIBUTING.md); para avisar de una vulnerabilidad, [SECURITY.md](SECURITY.md).

## Así se ve

![animador, editor con tema claro](docs/media/hero-light.png)

### Dibujar e inspeccionar

![Dibujar formas](docs/media/draw-and-inspect.gif)

Se dibujan un rectángulo, una elipse y una estrella, se cambia un relleno con el selector de color y se gira con los manejadores. El selector lleva un cuentagotas con lupa: un círculo junto al puntero con los píxeles ampliados 10 veces, una retícula en el píxel central y el HEX debajo (clic coge el color, Esc cancela). Sobre el Stage muestrea un render limpio, sin gizmos, selección ni tablero de cuadros (el color del documento sobre blanco, el mismo HEX en Chrome y en Electron); en la app de escritorio el resto de la ventana sale de una captura. Un segundo botón ofrece el selector nativo de Chrome para cualquier punto de la pantalla.

### Timeline y keys

![Timeline y keys](docs/media/timeline-keyframes.gif)

En modo Animate, los rombos del Inspector ponen las primeras keys en el frame 0; mover la forma en el frame 30 crea las siguientes y después se reproduce la animación.

### Presets

![Presets](docs/media/presets.gif)

El menú Presets aplica una animación de un clic hecha de keys normales, editables después.

### State Machine

![State Machine](docs/media/state-machine.gif)

El grafo de la State Machine del botón de ejemplo: con Play SM, el hover y el clic del ratón mueven los estados.

### Herramienta de texto

![Herramienta de texto](docs/media/text-tool.gif)

Con la herramienta Text se escribe sobre el lienzo y se cambian la fuente y el tamaño en el Inspector.

### Preview y exportación

![Preview y exportación](docs/media/preview-and-export.gif)

Preview en un marco de móvil, Test Lottie comparando con lottie-web y el menú File con Export for Runtime (Lottie) y Export .riv.

## Instalar la app de escritorio

Descarga el instalador de tu sistema desde la página de [Releases](https://github.com/usuario-github/animador/releases) (el usuario de GitHub es un placeholder hasta que se publique el repositorio).

| Sistema | Archivo | Cómo instalar |
|---|---|---|
| Windows | `animador-Setup-<versión>-x64.exe` | Instalador por usuario, sin administrador: eliges carpeta y listo. `animador-Portable-<versión>-x64.exe` no instala nada: se ejecuta tal cual |
| macOS (Intel y Apple Silicon) | `animador-<versión>-mac-x64.dmg` o `-arm64.dmg` | Abre el dmg y arrastra animador a Aplicaciones |
| Linux | `animador-<versión>-linux-x86_64.AppImage`, `.deb` o `.rpm` | AppImage: `chmod +x` y ejecuta. deb: `sudo apt install ./animador-….deb`. rpm: `sudo dnf install ./animador-….rpm` |

Las builds todavía **no están firmadas** (la firma de pago no está contratada), así que los sistemas avisan:

- **Windows (SmartScreen):** al abrir el instalador sale "Windows protegió tu PC". Pulsa **Más información** y después **Ejecutar de todas formas**. Desaparecerá cuando haya firma (ver Firma, más abajo).
- **macOS (Gatekeeper):** la app lleva solo una firma ad hoc y no está notarizada. La primera vez, ábrela desde **Ajustes del Sistema > Privacidad y seguridad**, baja hasta el aviso de animador y pulsa **Abrir igualmente**. También sirve quitar la cuarentena desde la terminal: `xattr -dr com.apple.quarantine /Applications/animador.app`.
- **Linux:** no hay aviso. El AppImage necesita FUSE (`libfuse2`) en algunas distribuciones; si no arranca, `./animador-….AppImage --appimage-extract-and-run`.

**Actualizaciones.** En Windows (instalador) y Linux (AppImage) la app busca versiones nuevas al arrancar, las descarga y las instala al cerrar. En macOS (sin firma no es posible), con el portable de Windows y con deb/rpm solo avisa de que hay una versión nueva, con un enlace a su página. En desarrollo no hace nada.

**Archivos `.animador`.** Es el mismo JSON que el antiguo `.anim.json`: File > Open abre los dos y se guarda por defecto como `.animador`. El instalador asocia `.animador` (doble clic para abrir; con la app ya abierta, el archivo se abre en la misma ventana). `.anim.json` no se asocia porque registraría todos los `.json`. El menú File > Open Recent lista los últimos proyectos.

## Arrancar (desarrollo)

Requisitos: Node 22 y pnpm.

```powershell
pnpm install
pnpm dev
```

Abre http://localhost:5280. El proyecto se autoguarda en el navegador (IndexedDB, con localStorage de respaldo; ver Imágenes grandes y errores). Para guardarlo en disco usa File > Save (Ctrl+S): con la File System Access API (Chrome y Edge), File > Save As… elige el archivo y los Save siguientes escriben en él; sin ella, descarga un `.animador`.

### App de escritorio en desarrollo

```powershell
pnpm electron:dev     # Vite con HMR en el puerto 5291 y Electron apuntando a él
pnpm electron:start   # build completo y Electron cargando app://animador/ (como la app empaquetada)
pnpm check:electron   # prueba de humo con Playwright (hace falta pnpm desktop:build antes)
```

### Compilar los instaladores en local

```powershell
pnpm dist:win     # release\animador-Setup-<versión>-x64.exe y animador-Portable-<versión>-x64.exe
pnpm dist:mac     # solo en macOS: dmg x64 y arm64
pnpm dist:linux   # solo en Linux: AppImage, deb y rpm (el rpm necesita el paquete rpm)
```

Cada uno hace `pnpm build`, compila el proceso principal (`dist-electron\`), genera `build\icon.png` y llama a electron-builder (salida en `release\`). Con el antivirus de Windows activo, la descompresión de Electron puede fallar con `EPERM ... rename`: usa la copia local con `pnpm dist:win -c.electronDist=node_modules/electron/dist`. macOS y Linux se compilan en CI (no se pueden empaquetar desde Windows). Antes de publicar, `pnpm notices` regenera THIRD_PARTY_NOTICES.md si cambiaron las dependencias o las fuentes.

### Publicar una versión

1. Sube la versión en `package.json` y haz commit.
2. Crea y sube la etiqueta: `git tag v0.1.0` y `git push origin v0.1.0`.
3. El workflow [release.yml](.github/workflows/release.yml) compila en Windows, macOS y Linux y sube los instaladores a una **release en borrador** de GitHub. Revísala y pulsa Publicar. También se puede lanzar a mano desde Actions > Release > Run workflow.

El `appId` (`io.github.<usuario>.animador`) y el destino de la release salen del dueño del repositorio en CI; para compilar en local con tu usuario cambia `usuario-github` en `electron-builder.yml`, en `homepage` de `package.json` y en `APP_REPOSITORY_URL` de `src\appInfo.ts`. El workflow [ci.yml](.github/workflows/ci.yml) pasa los tests y el build en cada pull request.

### Firma

Hoy no hay firma de pago. El plan:

- **Windows:** pedir la firma gratuita de [SignPath Foundation](https://signpath.org/) para proyectos de código abierto cuando el repositorio sea público (exige repositorio público, licencia OSI y las releases construidas en CI), y, si compensa, publicar también en la Microsoft Store, que firma ella misma.
- **macOS:** seguir con firma ad hoc hasta tener una cuenta de Apple Developer (99 USD al año) para firmar y notarizar.
- **Linux:** no hace falta.

Otros comandos:

| Comando | Qué hace |
|---|---|
| `pnpm test` | Tests (motor, easings, geometría, SVG, exportador Lottie verificado contra lottie-web, store, ejemplos) |
| `pnpm build` | Type-check y build de producción en `dist\` |
| `pnpm notices` | Regenera `THIRD_PARTY_NOTICES.md` (dependencias de producción y las 23 fuentes OFL con su copyright y Reserved Font Name); con `--check` solo comprueba que está al día (lo usa el CI) |
| `pnpm check:electron` | Prueba de humo de la app de escritorio con Playwright `_electron.launch` (Electron sin empaquetar tras `pnpm desktop:build`, o `node scripts\check-electron.mjs --exe <animador.exe>` contra una app empaquetada): aislamiento y origen `app://animador`, el Stage pinta, crear una forma, Guardar / Guardar como / Abrir (`.animador` y `.anim.json`), título con `*`, menú nativo, Abrir reciente, Acerca de, exports Lottie y `.riv` (validado con el runtime de Rive), confirmación al cerrar con cambios, autoguardado tras "actualizar" (otra ruta y versión) y abrir con argumento o segunda instancia. Los diálogos nativos se mockean en el proceso principal; código 1 si algo falla |
| `pnpm examples` | Regenera los ejemplos de `examples\` (`.anim.json` y su Lottie) |
| `node scripts\screenshots.mjs` | Recorrido en Chrome con capturas en `evidence\` (ignorada) (con `pnpm dev` arrancado); sale con código 1 si falla una comprobación |
| `node scripts\capture-hierarchy.mjs` | Capturas de Hierarchy (reposo, hover, selección múltiple y arrastre) en los dos temas en `evidence\` (ignorada); sale con código 1 si algo falla |
| `node scripts\check-state-machine.mjs` | State Machine en Chrome: la crea por la interfaz (estados, transición con condición, input, listener), la reproduce, pasa el ratón real por el botón del ejemplo y comprueba los cambios de estado; capturas en `evidence\` (ignorada) y código 1 si algo falla. Con otro puerto: `$env:ANIMADOR_URL='http://127.0.0.1:5281/'` antes del comando |
| `pnpm check:boton` | El botón "Continuar" (`scripts\build-boton-continuar.ts`) en el runtime oficial de Rive. Con `PRESS_DELAY_MODEL=<fichero>` comprueba además el `PRESS_DELAY_MS` que declare una app |
| `node scripts\check-tutorial-button.mjs` | Reproduce por la interfaz el botón de "Rive 101 - Build a simple button" (grupos, timelines, View Model, dos layers y listeners). Lo prueba con el ratón real, midiendo color y tamaño en los píxeles del Stage, y comprueba lo que descarga File > Save. Con `$env:UPDATE_EXAMPLES='1'` lo copia además a `examples\boton-rive101.anim.json`. Deja capturas en `evidence\` (ignorada) y sale con código 1 si algo falla. Paso a paso en `docs\tutorial-boton.md` |
| `pnpm tutorial:gato` | Construye por la interfaz el gato negro kawaii: ojos que siguen al ratón (Pointer Move, Align Target y Distance Constraint), respiración, cola en Ping-Pong y parpadeo en tres layers. Mide las 9 miradas en los píxeles del Stage y el `.riv` exportado en el runtime de Rive. Deja capturas, el vídeo del proceso y el clip en `evidence\tutorial-gato\` (ignorada) y el clip ligero en `docs\media\`. `$env:TUTORIAL_RAPIDO='1'` lo ejecuta sin pausas ni vídeo; `$env:UPDATE_EXAMPLES='1'` copia el documento a `examples\gato.anim.json`. Paso a paso en `docs\tutorial-gato.md` |
| `node scripts\check-fase-rapida.mjs` | Fondo transparente (ojo y tablero de cuadros), curva Elastic en Interpolation y presets nuevos, por la interfaz en Chrome; capturas en `evidence\` (ignorada) y código 1 si algo falla (con `pnpm dev` arrancado) |
| `node scripts\check-doble-clic-grupo.mjs` | Doble clic real con el ratón en Chrome sobre un grupo de tres rectángulos solapados (el hijo correcto en cada posición) y sobre grupos anidados (un nivel por doble clic), clic entre hermanos, Esc, vacío, marquee al nivel de la selección y el mismo doble clic en modo Animate; captura en `evidence\` (ignorada) y código 1 si algo falla (`pnpm check:grupo`) |
| `node scripts\check-cuentagotas.mjs` | Cuentagotas con lupa del selector de color (F75, F77) en Chrome por la interfaz real, sin simular nada: el ratón real se mueve sobre una forma de color conocido, la lupa aparece con el HEX correcto, el clic lo aplica y Esc cancela. Fill, Stroke, stops de degradado, fondo del artboard, selección múltiple, un solo Ctrl+Z, alfa conservado, una key en Animate, el color real bajo los gizmos, precisión de píxel en el borde con DPR 2 y el Stage ampliado. Se lanza contra vite en un puerto libre (`ANIMADOR_URL`). `check-electron.mjs` comprueba que `capturePage` devuelve los píxeles de la ventana y la lupa en la ventana real |
| `node scripts\fetch-catalog-fonts.mjs` | Descarga (o comprueba) el catálogo de fuentes libres en `src\text\fonts\catalog` con su URL y SHA-256; falla si cambia un hash (`--update` lo acepta) |
| `node scripts\measure-startup.mjs <dist>` | Mide el arranque de un build: bytes, peticiones de fuentes y tiempo hasta pintar el Stage, con caché vacía |
| `pnpm check:ojos` | El gato con ojos que siguen al ratón (F73) en el runtime oficial de Rive: exporta `examples\gato-ojos` a .riv, mueve el puntero por 24 puntos y compara con el motor las matrices de mundo de pupilas, centros y ojos y los píxeles, mide que la pupila nunca sale del radio y mira al puntero, y prueba además un rectángulo transparente como target, un target pequeño (el Pointer Move solo se dispara dentro de él), Preserve offset y orígenes, giro y escala. Con `$env:ANIMADOR_URL='http://127.0.0.1:5291/'` (un servidor de `pnpm dev`) también reproduce el gato en el editor con el ratón real, midiendo las pupilas en los píxeles del Stage, y comprueba el Inspector (Constraints, Pointer Move, Align Target) y deshacer; capturas en `evidence\` (ignorada); código 1 si algo falla |
| `pnpm check:huesos` | Huesos y Bind (F61) por la interfaz real en Chrome (necesita un servidor de `pnpm dev`; `$env:ANIMADOR_URL='http://127.0.0.1:5281/'` si no está en el puerto 5280): dibuja una cinta con la Pluma, construye una cadena de 3 huesos con la tecla B, la enlaza desde la selección, edita los pesos de un vértice (siguen sumando 100 %), gira un hueso con el anillo del gizmo y mueve la raíz con sus flechas en Animate, reproduce y mide la deformación en los píxeles del Stage (contra el ángulo de la key y contra el motor en 8 instantes del Play), comprueba que un hueso hijo no se puede mover, cuelga una forma de un hueso en Hierarchy y verifica su posición con el motor y en píxeles, y exporta (aviso de Test Lottie y objetos del `.riv`) y recarga. Capturas en `evidence\` (ignorada); código 1 si algo falla |
| `pnpm check:clip` | Recortes (F79) por la interfaz real en Chrome (necesita `pnpm dev`; `$env:ANIMADOR_URL` para otro puerto): dibuja un círculo y un rectángulo, recorta el rectángulo con el círculo desde el Inspector, mide píxeles dentro y fuera, Invert, el círculo oculto (sigue recortando) y apagar el recorte, que un clic en lo recortado pasa a lo de detrás, anima el círculo en Animate y mide con el playhead y en Play, deshacer y borrar el círculo; después guarda y exporta, y compara el Lottie con el Stage en lottie-web (SVG) junto con las escenas `clip-*`. Las esperas son por estado, así que es estable ejecución tras ejecución; código 1 si algo falla |
| `pnpm check:vertices` | Edit Vertices (F76) por la interfaz real en Chrome (necesita un servidor: `pnpm dev --port 5311 --strictPort` y `$env:ANIMADOR_URL='http://127.0.0.1:5311/'`): dibuja un trazado con la Pluma y le pone stroke, entra con Enter (insignia del Stage, fila de Hierarchy y sección del Inspector), selecciona con clic, Shift+clic y rectángulo, mueve arrastrando y con las flechas (un Ctrl+Z por gesto), cambia el tipo de vértice y arrastra asas, añade un vértice con la Pluma y borra con Supr, abre y cierra el trazado, sale y vuelve a entrar, y en Animate pone key a todos los vértices con Shift+K, mueve uno en otro frame y mide los vértices del motor y los píxeles del Stage en los frames 0, 15 y 30. Espera por estado, nunca por tiempo; código 1 si algo falla |
| `node scripts\check-imagenes.mjs` | Imágenes en Chrome, de principio a fin (`pnpm check:imagenes`): genera PNG con alfa con el canvas del navegador, los suelta en el Stage (uno y varios a la vez, con eventos drop y `File` reales), los importa con File > Import Image (selector de archivos real) y pegándolos, comprueba Hierarchy, Inspector, Assets (un solo asset por imagen distinta), deshacer y rehacer, la selección por píxeles opacos (el clic sobre lo transparente pasa a lo de detrás), el marquee, el candado, el doble clic en un grupo, mover con el ratón y animar posición, escala, giro y opacidad en Animate. Después guarda y exporta (.anim.json, Lottie y .riv) y reproduce lo exportado en otra página: el Lottie con lottie-web (canvas) y el .riv con el runtime oficial de Rive, comparando sus píxeles con los del editor en cuatro fotogramas. Las descargas van a una carpeta temporal y las capturas a `evidence\` (ignorada); código 1 si algo falla |
| `node scripts\measure-imagenes.mjs` | Mide el coste de una imagen grande en Chrome (`SIDE=4096` por defecto): importar, decodificar, cuánto bloquea el hilo principal, memoria de la máscara del hit-test, autoguardado en localStorage o IndexedDB y que la máscara coincide con el alfa completo. Imprime un JSON; sirve para repetir la tabla de `docs\rive-flujo.md` (5.10) |
| `pnpm check:campos` | Campos numéricos (F78) en Chrome con el ratón real: arrastra la etiqueta Thickness de un stroke midiendo el cambio en el documento autoguardado y en píxeles del Stage, Shift, Ctrl y límites, los steppers (clic y mantener), la rueda con y sin foco, las flechas, un Ctrl+Z por gesto y la key en Animate; código 1 si algo falla |
| `pnpm check:colores` | Colores del artboard (F83) en Chrome por la interfaz real: dibuja tres formas con el ratón (dos del mismo color con alfa distinto en Fill y Stroke, y un degradado), comprueba la lista y los recuentos con el artboard seleccionado, cambia un color midiendo los píxeles del Stage en todas sus apariciones, el arrastre en vivo, el alfa (conservado o aplicado a todas), un solo Ctrl+Z, el botón de seleccionar y, en Animate, que la key se reemplaza y no se crea ninguna; código 1 si algo falla. Se lanza contra vite en un puerto libre (`ANIMADOR_URL`) |
| `pnpm check:colores-seleccion` | Selected Colors (F84) en Chrome por la interfaz real: un grupo con dos formas y formas fuera con los mismos colores; la lista del grupo, el cambio dentro del grupo sin tocar el de fuera (medido en píxeles), el arrastre en vivo, un solo Ctrl+Z, el botón de seleccionar, lo mismo con multi-selección por marquee, y que con una sola forma no sale. |
| `node scripts\check-interactions.mjs` | Comprobaciones en Chrome de manejadores, Hierarchy (candado, orden, menú contextual, arrastre), keys, atajos, Interpolation, selector de color, Align, tema con contraste medido y texto (T, edición en el lienzo, fuente y peso, deshacer y fuente local); capturas en `evidence\` (ignorada); sale con código 1 si alguna falla |
| `node scripts\record-readme-media.mjs` | Graba en Chrome los GIF y las capturas del README en `docs\media` (con `pnpm dev` arrancado; `ANIMADOR_URL` para otro puerto; necesita ffmpeg en el PATH o un codificador JS puro, ver la cabecera del script) |

## Cómo se usa

1. **Design** (Tab cambia de modo): dibuja con R (Rectangle), O (Ellipse), P (Pen), polígono y estrella (con **Corner** para redondear sus esquinas, p. ej. el triángulo del icono de play; en un trazado de la pluma, **Vertex** y su radio en el Inspector), escribe con T (Text), o importa un SVG o una imagen desde File (ver Imágenes, más abajo). Mueve, gira y escala con los manejadores; el punto con cruz es el origen (pivote) y se arrastra sin desplazar la forma. En el Inspector, sin nada seleccionado, cambias el tamaño del artboard (presets iPhone, Android e Icon). Todos los campos numéricos (F78) se cambian sin teclear: arrastra en horizontal su prefijo (o la etiqueta de la fila, o el propio input sin foco, en los campos sin prefijo como Thickness o los del Timeline), 1 paso cada 2 px con Shift x10 y Ctrl x0,1; pulsa o mantén las flechitas que salen al pasar el ratón (solo en campos con sitio; los pares estrechos W/H y X/Y usan la etiqueta, la rueda o las flechas del teclado); usa la rueda del ratón con el campo enfocado, o las flechas arriba y abajo (Shift x10, Ctrl x0,1). Cada gesto es un solo paso de deshacer y en Animate crea la key. Los campos enteros redondean.
2. **Animate**: elige o crea una animación en la pestaña Animations (+ Timeline). Con una animación seleccionada, cualquier cambio en el Stage o en el Inspector crea una key en el playhead. El rombo junto a cada propiedad añade o quita la key (gris: sin animar, contorno azul: animada, relleno azul: key en el playhead). La duración de la animación siempre llega hasta su última key: arrastrar keys más allá del final, aplicar un preset cerca del final o crear una key fuera la alargan automáticamente (un solo deshacer restaura keys y duración). Nunca se acorta sola; redúcela a mano en el campo Duration.
3. **Interpolation**: selecciona keys en el timeline. A la derecha aparece el panel con Linear, Cubic (curva editable y 4 números), Elastic y Hold, más presets (Ease In, Ease Out, Back, Bounce). **Elastic** es el ElasticInterpolator de Rive: se pasa del valor y oscila hasta asentarse; el panel enseña su curva y tiene Amplitude (A), Period (P) y el modo Ease In, Ease Out o Ease In Out. En el `.riv` va exacto (se mide en el runtime con `pnpm check:riv`); Lottie no tiene Elastic, así que se hornea en keys lineales intermedias (unas 70 por tramo con los valores por defecto, error máximo 0,05 % del salto del tramo) y el exportador lo avisa. Atajos: F6 Hold, F7 Linear, F8 Ease In Out, Shift+F8 Ease In, Ctrl+Shift+F8 Ease Out, F10 Elastic (F9 es Cubic Value en Rive y aquí no existe).
4. **Presets**: el botón Presets aplica a la capa seleccionada una animación hecha de keys normales (editables después). Entradas: Fade + Slide In, Pop, Slide In Left / Right / Top / Bottom, Zoom In, Bounce In (con Elastic) y Drop In. Salidas: Fade Out, Slide Out, Pop Out y Zoom Out. Atención: Pulse, Shake, Wiggle, Heartbeat, Float (flote en bucle), Tada, Jello y Like Heartbeat. Además Loading Spin (giro en bucle) y Draw Stroke (Trim Path). El menú tiene scroll.
5. **Preview** la enseña en un marco de móvil y **Test Lottie** reproduce el Lottie exportado con lottie-web al lado del editor y compara fotogramas.
6. **File > Export for Runtime (Lottie)** descarga la animación seleccionada como JSON (las imágenes van como capas de imagen con su bitmap embebido).

7. **Color**: un clic en la muestra de color de Fill, Stroke, los stops de degradado o el fondo del artboard abre el selector propio: cuadrado de saturación y brillo, tono, alpha, HEX (#RGB, #RRGGBB o #RRGGBBAA), modos RGB y HSL y el color anterior junto al nuevo (clic en el anterior para volver a él). Un arrastre es un solo paso de deshacer; en Animate crea la key de color.
   **Fondo transparente** (como el Fill del artboard en Rive): junto a Background, en el Inspector del artboard, el ojo quita y pone el fondo. Al ponerlo vuelve el último color. El Stage enseña un tablero de cuadros bajo el artboard cuando el fondo está quitado o tiene alfa menor que 1. En Lottie no se exporta la capa Background y en el `.riv` no se escribe el Fill del artboard (se mide en el runtime con `pnpm check:riv`). Se guarda en el `.anim.json`.
   **Colores del artboard** (F83): con el artboard seleccionado (o sin nada seleccionado), el Inspector tiene una sección **Colors** con todos los colores sólidos que usa el artboard: Fill y Stroke de formas y textos (solo los activos), paradas de degradado, el fondo y los colores de las keys de las animaciones. Se agrupan por RGBA exacto (el mismo color con otro alfa es otra fila) y cada fila enseña su muestra, el HEX, el alfa si no es 100 % y cuántas veces se usa, de más a menos. Un clic en la muestra abre el selector de siempre (con cuentagotas y lupa) y cambiar el color reemplaza todas sus apariciones a la vez, las keys incluidas, en un solo paso de deshacer; mientras arrastras el selector el Stage se ve en vivo. Se escribe el color que da el selector: el alfa solo cambia si lo tocas en el selector. El botón de la flecha de cada fila selecciona, en el Stage y en Hierarchy, lo que usa ese color (como el "select matching" de Figma; un color que solo usa el fondo selecciona el artboard). Funciona igual en Design y en Animate: reemplaza los valores de diseño y los de las keys que ya existen y nunca crea keys. Un Fill o Stroke apagado no se lista, así que si lo reactivas después de cambiar un color vuelve con su color antiguo. Es solo edición: el modelo no cambia y la exportación es la misma.
   **Selected Colors** (F84): con un grupo, un hueso o varios elementos seleccionados, el Inspector tiene una sección **Selected Colors** que funciona igual que Colors pero solo con los colores de lo seleccionado y de sus descendientes (keys incluidas, sin el fondo). Cambiar un color no toca ese mismo color fuera de la selección. Con una sola forma no sale: ya están Fill y Stroke.
8. **Capas**: en Hierarchy, el ojo oculta y el candado bloquea. Una capa bloqueada no se selecciona ni se mueve desde el Stage (el clic pasa a lo que haya detrás) pero se edita desde Hierarchy y el Inspector; bloquear un grupo bloquea a sus hijos y el estado se guarda en el `.anim.json`. En Hierarchy, Ctrl+clic añade o quita filas y Shift+clic selecciona el rango visible desde la última fila pulsada (saltando los grupos plegados). Hierarchy es un árbol de capas con guías, triángulos de plegado, ojo y candado al hover; el candado de un hijo bloqueado por su grupo está desactivado (se desbloquea desde el grupo) y una capa oculta se ve con el ojo tachado y el nombre atenuado. Orden: Ctrl+] / Ctrl+[ suben y bajan un puesto, Ctrl+Alt+] / Ctrl+Alt+[ van al tope y al fondo (en teclado español, donde [ y ] llevan AltGr, usa Ctrl+↑ / Ctrl+↓ y Ctrl+Shift+↑ / Ctrl+Shift+↓), clic derecho en una fila abre Bring to Front, Bring Forward, Send Backward y Send to Back, y arrastrar admite soltar encima, debajo y en la zona libre bajo la lista (última posición).
   **Doble clic en un grupo** (Select o Translate): entra en el grupo y selecciona el elemento que hay bajo el puntero, como en Figma y Rive. Con grupos anidados cada doble clic baja un nivel (grupo exterior, grupo interior, forma). Ya dentro, un clic elige entre los hermanos de ese nivel y el marquee trabaja a ese nivel. Esc sube un nivel (al padre) y, en el primer nivel, selecciona el artboard; un clic en el vacío deselecciona y el siguiente clic vuelve al primer nivel. Ctrl+clic sigue siendo el Deep Select directo. El doble clic baja igual en Design que en Animate. Con varias capas seleccionadas el nivel actual lo marca la más profunda de las que contienen la forma bajo el puntero, sin importar el orden de selección; si ninguna la contiene, se entra por el primer nivel. Las capas bloqueadas, ocultas o con opacidad 0 no cuentan: el doble clic baja a lo que haya debajo. Un texto dentro de un grupo se alcanza en dos pasos: el primer doble clic baja al texto (lo selecciona) y el segundo, ya seleccionado, lo edita. Sobre un trazado de la pluma ya seleccionado, el doble clic entra en Edit Vertices (más abajo).

   **Edit Vertices** (F76): con un trazado de la pluma seleccionado, **Enter** o doble clic edita sus vértices, como en Rive; **Esc**, **Enter** o **Done Editing** en el Inspector salen. El Stage pinta el contorno (tenga stroke, fill o ninguno), los vértices y las asas de los seleccionados; Hierarchy marca la fila y el Inspector abre una sección **Edit Vertices**. Clic, Shift+clic y rectángulo seleccionan; arrastrar o las flechas (Shift = 10) mueven; arrastrar un asa respeta el tipo del vértice (**Straight**, **Mirrored**, **Detached** o **Asymmetric**, que se cambia en el Inspector); Ctrl+clic alterna Mirrored y Straight. Con la pluma (P) dentro del modo, un clic sobre un tramo añade un vértice; Supr borra los seleccionados; **Open Path** / **Close Path** en el Inspector. Añadir, borrar y cambiar el tipo solo se hace en Design. En Animate, mover un vértice o un asa crea una key y **Shift+K** pone key a todos los vértices; la posición (x, y) y la rotación y distancia de las asas son pistas del Timeline, interpoladas en polar como el runtime de Rive. Mover vértices de un trazado enlazado conserva el Bind; añadirlos o quitarlos lo quita con un aviso. Rive no documenta el doble clic para alternar recto y curvo, así que no existe. `pnpm check:riv` mide los vértices animados contra el runtime oficial (escenas `vertices-*`) y Lottie los exporta como un shape con keys, verificado contra lottie-web.
9. **Cadena de proporción**: a la derecha de Scale (X/Y), de Size (W/H) de rectángulos y elipses y de Size del artboard hay un botón de cadena. Activada, cambiar un valor (escribiendo, arrastrando el prefijo, con las flechas o con los manejadores del Stage) escala el otro en la misma proporción, en un solo paso de deshacer; en Animate, Scale crea las keys de X e Y a la vez. Scale y Size tienen cadenas independientes, se guardan en el `.anim.json` (`lockScale`, `lockAspect`) y empiezan desactivadas.
10. **Align**: la sección Align del Inspector alinea a izquierda, centro, derecha, arriba, medio y abajo. Un elemento se alinea al artboard; varios, a la caja que los envuelve. Distribute (horizontal y vertical) reparte espacios iguales y necesita 3 elementos para mover algo. Atajos de Rive: Shift+A / D (izquierda, derecha), Shift+W / S (arriba, abajo), Shift+H (centro horizontal) y Shift+V (medio vertical). En Animate crea keys de posición.
11. **Tema**: el botón de la barra (sol, luna o monitor) elige Light, Dark o System. El oscuro es el predeterminado y la preferencia se guarda en el navegador.
12. **State Machine** (como en Rive; se edita y se prueba dentro del editor y File > Export .riv la lleva al archivo de Rive):
    - En Animations, **+ State Machine** crea una y el **Graph** sustituye al Timeline. Como en Rive, la primera animación del artboard ya viene unida a Entry. Doble clic renombra y la papelera la borra. El icono de listeners junto a la máquina despliega sus listeners con su +.
    - **Estados**: arrastra una animación de la lista al Graph, o clic derecho en el Graph (Add Empty State o Add State: nombre). Entry, Any State y Exit están siempre (no se borran). Los nodos se arrastran.
    - **Estados sin cambiar de pestaña**: **+ State** en la barra del Graph (Empty State o una animación). Con el Graph vacío, una pista lo recuerda.
    - **Transiciones**: acerca el cursor al borde del estado hasta que sale el círculo y arrástralo hasta el destino. Mientras arrastras ves la flecha provisional y el destino válido se resalta. El estado seleccionado enseña su asa, y los que no tienen salidas la enseñan a media opacidad. Ida y vuelta se dibujan separadas, con un círculo de dirección en el centro que también sirve para seleccionarlas. Son de un solo sentido; si hay varias entre los mismos estados, la flecha lleva un contador y valen como OR. En el Inspector: **Conditions** (AND; la fuente es una propiedad del View Model o un Input legacy; Boolean, String y Enum con == / !=, Number con ==, !=, >, >=, <, <=, Trigger sin operador), **Duration** de la mezcla en ms o en %, **Exit Time** opcional en ms o en %, **Interpolation** y **Allow Exit During Transition**. Supr borra el estado o la transición seleccionados.
    - **Layers**: pestañas encima del Graph con +, doble clic para renombrar, flechas para reordenar y papelera. Cada layer reproduce un estado a la vez; si dos animan la misma propiedad gana la de la derecha (la de abajo en Rive).
    - **Inputs (legacy)** (pestaña junto al Graph): + Input crea Boolean, Number o Trigger. Doble clic renombra y el control fija el valor por defecto. Rive los marca como legacy; los tutoriales actuales usan Data.
    - **Listeners**: selecciona la capa en Hierarchy o en el Stage y pulsa + Listener (junto al Graph o bajo la máquina en Animations). En el Inspector eliges Name, Target (o Use selection) y Listen to (Pointer Enter, Exit, Down, Up, Move o Click; el target también puede ser el artboard). Las acciones van en el panel **Actions** bajo el Graph: + View Model Change (fijar, alternar, poner un número o disparar un Trigger), + Align Target (lleva un nodo al puntero, en el espacio de su padre; Preserve offset suma solo lo que se mueve el puntero) o + Input Change (deprecated). **Pointer Move** se dispara mientras el puntero se mueve sobre el target. `examples\gato-ojos.anim.json` es un gato cuyas pupilas siguen al ratón: un Pointer Move con el artboard de target, un Align Target por pupila y un Distance Constraint (Closer) de cada pupila al centro de su ojo.
    - **Play SM** (o Shift+Space; Space con el Graph abierto) ejecuta la máquina en el Stage: el ratón dispara los listeners, Data e Inputs cambian valores y disparan triggers en vivo, y el Graph marca el estado activo (borde verde y barra de progreso), el que se abandona (discontinuo) y la transición en curso.
    - Semántica del runtime de Rive: Any State se evalúa primero, gana la primera transición permitida de la lista, los triggers se apagan al final de cada frame y, mientras dura una mezcla, no se sale del estado salvo con Allow Exit During Transition. El ejemplo `examples\boton.anim.json` (Idle, Hover, Press con hover y press) lo usa en las mezclas de hover para que un clic rápido no se pierda.

13. **Text** (T, como en Rive):
    - Con **T**, un clic crea un texto de ancho Auto y arrastrar uno de ancho fijo con ajuste de línea. Nace en edición con `Text` seleccionado: lo que escribes lo sustituye. Enter mete un salto de línea y **Esc** o un clic fuera terminan. Crear y escribir es un solo paso de deshacer.
    - **Doble clic** sobre un texto lo edita en el lienzo, con caret y selección (Shift+flechas, doble clic para una palabra), sin tocar su posición, giro ni escala.
    - En el Inspector, la sección **Text**: Font, Weight, Size, Line Height (Auto o px), Letter Spacing, Align y Width (Auto o Fixed). Debajo, Fill y Stroke como en cualquier forma. Se anima como una forma: posición, escala, rotación, opacidad y colores.
    - **Fuentes**: Inter y Space Grotesk vienen en el repositorio y se sirven como archivos aparte (la app las carga antes de pintar) (`src\text\fonts`, licencia OFL al lado) y funcionan sin conexión. El **+** junto a Font, o **Load font…** en Assets, carga una fuente propia (.ttf, .otf o .woff) y la guarda dentro del `.anim.json`. Se avisa de su tamaño: con más de 1 MB pesa en cada copia del autoguardado. Assets la lista y la papelera la quita. Si la fuente propia no declara la SIL OFL (tabla `name`, nameID 13 y 14), se embebe igual pero avisa, y exportar a Lottie o .riv con una fuente embebida no OFL avisa de que su licencia puede no permitir distribuirla (no se bloquea nada).
    - **Catálogo de fuentes libres** (solo SIL OFL 1.1, para poder distribuirlas en tus apps): el selector Font agrupa por estilo (Sans, Serif, Display, Redondeadas, Mono y Pixel) y enseña cada nombre en su propia fuente. Los archivos están en `src\text\fonts\catalog` y **no engordan el arranque**: se descargan al abrir el selector (solo el Regular de cada familia, para la vista previa), al elegir una familia (todos sus pesos) o al abrir un documento que la usa. Exportan bien: Lottie lleva los contornos y el .riv la fuente embebida como FontAsset (convertida a .ttf). Cada familia tiene Regular y, si la tiene, Bold; las de un solo peso (Bebas Neue, Lobster, Pacifico, Press Start 2P) solo Regular. Son los `.woff` estáticos latinos de Fontsource 5.3.0 (la fuente variable de google/fonts, instanciada en pesos fijos: el modelo de texto y el .riv usan un archivo por peso, sin ejes). `node scripts\fetch-catalog-fonts.mjs` los vuelve a bajar y falla si algún hash cambia; `src\text\fonts\catalog\SOURCES.json` guarda la URL, el tamaño y el SHA-256 de cada archivo y de su `OFL-*.txt` (el de google/fonts en un commit fijado).
    - El texto se pinta y se exporta a **Lottie** con los contornos de la fuente: el JSON no depende de las fuentes del móvil. Al **.riv** va como Text de Rive con su fuente embebida y su run con nombre (ver "Usar el .riv en una app").
    - Limitaciones: un estilo por texto, sin ligaduras ni shaping (un glifo por carácter; el kerning de pares sí se aplica, leído del GPOS de la fuente, también el de clases dentro de Extension que opentype.js no lee), sin texto de derecha a izquierda y sin emojis en color.

14. **Data** (Data Binding, como en Rive; Ctrl+2):
    - Un archivo nuevo trae **ViewModel1** con su instancia **Instance**, asignado al artboard. El Inspector del artboard (sin nada seleccionado) enseña **View Model** e **Instance**.
    - **+ > View Model** crea otro.
    - El **+** junto a su nombre (Add View Model Property) añade Boolean, Number, String, Trigger o Enum; las opciones del Enum se escriben separadas por comas.
    - Doble clic renombra, la papelera borra y borrar una propiedad quita también las condiciones y acciones que la usan.
    - Los controles editan los valores de la instancia activa. Hay +, renombrar y borrar instancias.
    - Durante Play SM, los controles muestran y cambian los valores en vivo (Fire dispara un Trigger) sin tocar la instancia guardada.
    - Tutorial con todo esto: `docs\tutorial-boton.md`.

15. **Imágenes** (PNG con transparencia, JPG y WebP; el primer paso del rigging de un personaje por partes):
    - **Importar**: arrastra uno o varios archivos al Stage (caen centrados bajo el puntero), **File > Import Image…** (o el botón en Assets) o pega una imagen del portapapeles (Ctrl+V; entra centrada en el artboard). Cada archivo es una capa **Image** en Hierarchy, con su icono, y queda seleccionada; varios a la vez son un solo paso de deshacer (Ctrl+Z los quita todos). Nacen a su tamaño original con el origen en el centro del bitmap, como en Rive.
    - **Se tratan como una forma**: se seleccionan, se mueven, giran y escalan con los manejadores y el Inspector (posición, rotación, escala, opacidad y origen), se animan en Animate (posición, escala, rotación y opacidad, también con los presets de movimiento), se alinean, se agrupan, se bloquean y se ocultan, y el doble clic en un grupo baja hasta ellas. Para dibujar encima o debajo, se ordenan como cualquier capa.
    - **Selección**: en el Stage se elige lo que se ve: un clic sobre un píxel transparente del PNG pasa a lo que hay detrás (alfa de 10 sobre 255 o más cuenta como sólido, con una ventana de ±1 px de pantalla para poder pulsar un trazo fino). El marquee usa la caja del bitmap. Los listeners de la State Machine usan la caja entera, como `Image::hitTest` de Rive (que no mira el alfa).
    - **Inspector**: sección **Image** con el tamaño original (el del bitmap, que no cambia), el tamaño que ocupa en el artboard (el original por Scale) y el asset del que sale.
    - **Assets**: la lista **Images** enseña cada asset con su tamaño, su peso y cuántas capas lo usan; **Insertar** añade otra capa con el mismo asset sin duplicar los bytes, y la papelera lo quita si ninguna capa lo usa.
    - **Se guarda** dentro del `.anim.json` (`images` a nivel de documento, el archivo original en base64, sin recodificar; las capas lo referencian por id). Importar el mismo archivo dos veces, duplicar una imagen o Insertar comparten un solo asset. Los documentos anteriores abren igual. Se avisa de un archivo de más de 1 MB: pesa un 33 % más en base64 y cada copia del autoguardado lo incluye, guarda con File > Save.
    - **Exportación**: el `.riv` lleva un `ImageAsset` con su `FileAssetContents` (el PNG tal cual) y un `Image` por capa, y se mide contra el runtime oficial con `pnpm check:riv` (0,000 % de píxeles distintos, también con transformación animada y alfa parcial). Lottie lleva una capa de imagen (`ty` 2) con el asset en un data URI; dentro de un grupo, o con x/y o escala que no se pueden emparejar, se hornea la transformación fotograma a fotograma, y una imagen dentro de un grupo con escala no uniforme y giro pierde la inclinación (se avisa). Detalles y medidas en `docs\rive-flujo.md` (5.10).
    - **Imágenes grandes y errores**:
        - Decodificar un PNG de 4096 × 4096 ya no bloquea el hilo principal: la decodificación va con `createImageBitmap` y la máscara del hit-test se lee por franjas de ~1 Mpx, cediendo el hilo entre una y otra. La máscara es de 1 bit por píxel (2 MB en vez de 16 MB) y da exactamente lo mismo que el alfa completo (el script lo comprueba píxel a píxel). Al cambiar de documento (New, Open) y al quitar un asset se cierran los `ImageBitmap`. Mediciones repetibles con `node scripts\measure-imagenes.mjs` (antes y después en `docs
ive-flujo.md`, 5.10).
        - El autoguardado es un **historial de copias recuperables** en IndexedDB. Cada sesión del editor (cada pestaña, cada carga de la página) escribe solo en su propia entrada (id, fecha, nombre, tamaño y texto), y **cargar otro documento entero (File > New, File > Open, abrir una copia de Recuperar) empieza una entrada nueva**: la anterior queda en el historial. Nunca escribe en la entrada de otra sesión. No guarda el documento con el que se arrancó, y una entrada **trivial** (equivale al documento vacío de `createDocument`, comparado sin ids) no se restaura, no se avisa y no cuenta para nada. **Arranque**: se restaura la copia no trivial más reciente de una sesión que veía el historial; las de sesiones que arrancaron a ciegas (IndexedDB colgada o rota) se ofrecen pero no se restauran mientras haya otra, y si todas lo son, se restaura la más reciente. Se avisa una sola vez ("Hay N copias recuperables: Ver") de toda copia no trivial, distinta de la abierta, que el usuario aún no haya visto; "vista" se marca **por id de entrada**, no por fecha, y solo cuando el usuario ha mirado: la copia restaurada y las que lista File > Recuperar (al abrirlo o al pulsar Ver). Avisar no basta: un aviso tapado o ignorado no vuelve podable la copia, y se repite en cada arranque hasta que se mira el diálogo. **File > Recuperar…** lista fecha, nombre, tamaño y si es de esta sesión o un respaldo. **Abrir** carga la copia con un paso de deshacer y no borra nada; **Borrar** pide confirmación dentro del diálogo. **Poda** (solo tras un guardado correcto): las triviales sobran siempre; de las demás se conservan las 10 más recientes y todas las de los últimos 7 días, con un tope de 200 MB en total. Solo se poda lo que el usuario ya vio: una copia no trivial sin ver no se quita nunca, y si por tamaño habría que quitarla, no se poda y se avisa ("El historial ocupa X MB, revisa File > Recuperar"). Nunca se quita una entrada de la sesión actual ni la más reciente de las demás. Cuando la poda quita algo se avisa ("Se quitaron N copias antiguas"). Límite con varias pestañas: la protección de "sesión actual" es la de la pestaña que guarda, así que el tope de 200 MB puede quitar la entrada viva de otra pestaña si el usuario ya la había visto en File > Recuperar (hace falta pasar de 200 MB con todo lo no visto protegido); no se protege por antigüedad. **Cuota**: si IndexedDB se llena al guardar, se intenta hacer sitio con esa misma poda (una vez) y, si no basta, se guarda en el respaldo de localStorage diciendo que es por espacio y no por falta de respuesta. **Respaldo**: si IndexedDB no existe, no responde (tope de 1,5 s) o falla, el editor arranca igual, avisa, y la sesión guarda en una clave propia de localStorage por entrada (`animador:autosave:<id>`, ~5 MB, solo la última de ese documento); el siguiente arranque sano la mueve a IndexedDB (se escribe, se lee de vuelta y solo si coincide se quita de localStorage; si una copia no se puede migrar, por espacio por ejemplo, se avisa con el motivo, se queda donde estaba y se sigue). Las copias del formato anterior (`animador:autosave` y `animador:autosave-session` de localStorage; `document` y `session` de IndexedDB) se importan igual y, mientras no se migren, también salen en la lista. Cubierto por `src/persistence/autosave*.test.ts` (incluidas 200 secuencias aleatorias con tiempo simulado, cuota llena, fallos de lectura y de escritura por separado y migraciones corruptas: toda copia no trivial sigue listable y abrible salvo borrado explícito o poda de una ya vista) y por `pnpm check:arranque` (IndexedDB colgada y luego sana, abrir desde Recuperar, deshacer, otro documento y dos pestañas reales).
        - Una imagen dañada (base64 de longitud inválida, bytes que no son PNG/JPG/WebP, cabecera truncada, formato o tamaño que no coinciden con los bytes, o un archivo que el navegador no puede decodificar) no tumba el proyecto: se abre, avisa de cuál es, Assets la marca como **Dañada** y el Stage dibuja en su sitio una caja roja discontinua con una cruz. Si una capa la usa, **no se exporta** (ni .riv ni Lottie): el mensaje dice qué imágenes son y qué hacer; una dañada que nadie usa no estorba. Un fallo del navegador al decodificar se avisa una sola vez, no en cada fotograma.
        - Todas las acciones de archivo (New, Save, Open, importar SVG, imagen o fuente, exportar Lottie y .riv, arrastrar y pegar imágenes) capturan sus errores y los muestran en una notificación con lo que se intentaba y por qué falló; cancelar el selector de archivos ya no deja la acción colgada.
    - Todavía no: mesh (F62), Auto Trace (F63), Feather (F66) ni propiedades de imagen en el View Model.
16. **Bones** (B, como en Rive; el segundo paso del rigging, después de las imágenes): los huesos mueven y deforman trazados vectoriales.
    - **Crear**: pulsa **B** (herramienta Bone). El primer clic fija el origen del primer hueso y el segundo su punta; cada clic más crea un hueso hijo que nace en la punta del anterior. Un clic en la punta de un hueso que ya existe sigue la cadena desde él. **Enter** o **Esc** terminan la cadena. Los huesos son nodos con su propia rama en Hierarchy (Bone 1 > Bone 2 > Bone 3), se dibujan encima de las formas en el Stage (solo en el editor, nunca en el Preview ni en las exportaciones) y se eligen con un clic en el Stage o en Hierarchy.
    - **Propiedades**: un hueso tiene Rotation y **Length**, las dos animables. Solo el hueso **raíz** (el que no cuelga de otro hueso) tiene Position propia (X, Y), también animable; un hueso hijo nace en la punta de su padre (su X es la longitud del padre), así que alargar un hueso mueve a sus hijos y un hijo no se puede arrastrar. En Animate, gíralo con el anillo de rotación del gizmo y mueve la raíz con sus flechas: cada gesto crea una key en el playhead.
    - **Parenting rígido**: arrastra una forma, grupo, texto o imagen sobre un hueso en Hierarchy y cuelga de él sin moverse en pantalla; lo sigue sin deformarse. El `.riv` lo escribe como hijo del `Bone` y Lottie como una transformación normal (sin aviso, porque no hay deformación).
    - **Bind**: selecciona un **trazado** (BezierPath) y uno o varios huesos (Ctrl+clic en Hierarchy) y pulsa **Bind** en el Inspector. La pose de diseño actual pasa a ser la de reposo y cada vértice recibe por defecto el **100 % del hueso cuyo segmento queda más cerca**. En el Inspector del trazado enlazado, **Vertex** elige un vértice y **Weights** enseña su peso por hueso: editable a mano y siempre normalizado a 100 % (lo que no escribes se redistribuye en proporción; como mucho 4 huesos por vértice). **Unbind** lo deshace. Solo se enlazan trazados: un rectángulo, elipse, polígono o estrella hay que convertirlo antes a trazado, como en Rive, y el Inspector lo dice. Añadir o quitar vértices a un trazado enlazado le quita el Bind.
    - **Skinning**: lineal, como el runtime de Rive (`skin.cpp`, `weight.cpp`): cada vértice y cada punto de control se mueve con la mezcla ponderada de `mundo del hueso × inversa del bind`, con los pesos en bytes que suman 255 como los guarda Rive. El trazado se calcula en el espacio del artboard y se pinta así, de modo que mover la forma después del Bind no mueve el trazado.
    - **Exportación**: solo el `.riv` deforma (`RootBone`, `Bone`, `Skin`, `Tendon` y un `Weight` o `CubicWeight` por vértice). `pnpm check:riv` corre dos escenas en el runtime oficial (`bones-cinta`, una cinta de 14 vértices sobre una cadena de 3 huesos con rotación, posición de la raíz y longitud animadas, y `bones-rigido`, parenting rígido): los vértices que el runtime entrega a su renderer coinciden con los nuestros a 5e-5 px, también las matrices de los huesos, y los píxeles al 0,000 %. Lottie no puede mover vértices con huesos: el trazado enlazado se exporta sin deformar y el exportador lo avisa, y la longitud animada de un hueso tampoco viaja (otro aviso).
    - **Comprobación por la interfaz real**: `pnpm check:huesos` (con `pnpm dev` en marcha) construye la cadena con la tecla B, enlaza una cinta, edita pesos, anima con el anillo y las flechas, reproduce y mide la deformación en los píxeles del Stage, cuelga una forma de un hueso, exporta y recarga.
    - Todavía no: pincel de pesos y Auto Weight (F64), IK y demás constraints sobre huesos (F65) y deformación con mesh de imágenes (F62).
17. **Recortes** (Clipping, como en Rive, F79): una forma recorta a otros nodos.
    - **Cómo se usa**: selecciona una forma, un grupo, una imagen o un texto, pulsa **+** en la sección **Clipping** del Inspector y elige en el selector la forma que recorta (cualquier forma que no sea texto ni el propio nodo). Un recorte afecta al nodo y a todo lo que cuelga de él: recortar un grupo recorta a todos sus hijos. El Stage lo pinta recortado, respetando la jerarquía y las transformaciones animadas de las dos formas, también si la que recorta está deformada por huesos (F61).
    - **Opciones de cada recorte**: **Invert** (solo se ve lo que queda fuera de la forma) y **Activo** (apaga el recorte sin quitarlo: `ClippingShape.isVisible` de Rive). Varios recortes en un nodo se intersecan. La papelera quita uno.
    - **Una forma oculta sigue recortando**: medido en el runtime 2.45.0, la forma recorta con su trazado aunque esté oculta con su ojo de Hierarchy (como aconseja la documentación de Rive: ocúltala para que no tape el dibujo); ocultarla solo evita que se pinte. Su opacidad no cuenta. Su **Trim Path sí** (medido en el runtime 2.45.0: el `TrimPath` cuelga del Fill y el recorte usa el trazado ya recortado), mientras su Fill esté activo; con el Fill apagado la forma se exporta sin Trim y recorta entera.
    - **Clic**: el hit-test del Stage ignora lo recortado (el clic pasa a lo de detrás). Los listeners de la State Machine no: el runtime oficial no mira el recorte al acertar el puntero (medido en la escena `clip-listener`), así que animador hace lo mismo y el Play SM del editor se comporta como el archivo exportado.
    - **Borrar la forma que recorta** quita el recorte y deshacer devuelve las dos cosas. Duplicar conserva los recortes (si se duplican juntas la forma y su fuente, la copia sigue a la copia de la fuente) y desagrupar pasa los recortes del grupo a cada hijo.
    - **Se guarda** en el `.anim.json` (`clips` en el nodo), con validación al abrir; los documentos anteriores abren igual.
    - **Exportación**: el `.riv` escribe un `ClippingShape` (hijo del nodo recortado, `sourceId` la forma que recorta). Rive no tiene una casilla de Invert: por cada forma que recorta por fuera, animador hace solo lo que cuenta la documentación de Rive: un Node auxiliar junto a la fuente con dos formas ocultas, una copia de la fuente (mismo trazado, transformación, restricciones, Bind, Fill y Trim Path, con sus pistas de posición, escala, giro y trim repetidas) y un rectángulo enorme aparte (para que el Trim Path no lo recorte), y el ClippingShape apunta al Node y usa Even-Odd. Lottie usa track mattes (una capa matte con la forma que recorta en blanco opaco y la capa recortada con un matte alfa o alfa invertido; varios recortes van en una composición y se intersecan): sigue animación y jerarquía sin hornear nada. Una forma enlazada a huesos o restringida se exporta sin deformar ni restringir, y `exportWarnings` dice cuál.
    - **Comprobaciones**: `pnpm check:riv` corre doce escenas `clip-*` en el runtime oficial (fuente oculta y visible, fuente dentro de grupos girados y con escala no uniforme, animada, Invert, dos recortes a la vez, un recorte apagado, una cinta enlazada a huesos con y sin Invert, una forma que recorta con Trim Path estático y animado con y sin Invert y con el Fill apagado, y un listener) comparando píxeles en varios instantes; `pnpm check:clip` (con `pnpm dev` en marcha) lo hace por la interfaz real y contra lottie-web.

La lista completa de atajos está en File > Shortcuts (Shift+/).

## Fuentes incluidas: atribución y licencias

Todas bajo la SIL Open Font License 1.1 (texto completo en `src\text\fonts\OFL-*.txt` y `src\text\fonts\catalog\OFL-*.txt`, tomado del `OFL.txt` de cada familia en [google/fonts](https://github.com/google/fonts) y verificado con su `METADATA.pb`). Las copias de `.woff` vienen de [Fontsource](https://fontsource.org) 5.3.0. La licencia permite usarlas, incluirlas y distribuirlas (también dentro de un Lottie o un .riv); no se pueden vender solas. Los nombres reservados de cada fuente siguen siendo de sus autores.

| Familia | Estilo | Copyright (primera línea de su OFL.txt) |
|---|---|---|
| Inter | Sans | Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter) |
| Space Grotesk | Sans | Copyright 2020 The Space Grotesk Project Authors (https://github.com/floriankarsten/space-grotesk) |
| Nunito | Redondeadas | Copyright 2014 The Nunito Project Authors (https://github.com/googlefonts/nunito) |
| Fredoka | Redondeadas | Copyright 2016 The Fredoka Project Authors (https://github.com/hafontia/Fredoka-One) |
| Poppins | Sans | Copyright 2020 The Poppins Project Authors (https://github.com/itfoundry/Poppins) |
| Montserrat | Sans | Copyright 2024 The Montserrat.Git Project Authors (https://github.com/JulietaUla/Montserrat.git) |
| Open Sans | Sans | Copyright 2020 The Open Sans Project Authors (https://github.com/googlefonts/opensans) |
| Lato | Sans | Copyright (c) 2010-2014 by tyPoland Lukasz Dziedzic (team@latofonts.com) with Reserved Font Name "Lato" |
| Roboto | Sans | Copyright 2011 The Roboto Project Authors (https://github.com/googlefonts/roboto-classic) |
| Raleway | Sans | Copyright 2010 The Raleway Project Authors (impallari@gmail.com), with Reserved Font Name "Raleway". |
| Quicksand | Redondeadas | Copyright 2011 The Quicksand Project Authors (https://github.com/andrew-paglinawan/QuicksandFamily), with Reserved Font Name “Quicksand”. |
| Baloo 2 | Redondeadas | Copyright 2019 The Baloo 2 Project Authors (https://github.com/EkType/Baloo2) |
| DM Sans | Sans | Copyright 2014 The DM Sans Project Authors (https://github.com/googlefonts/dm-fonts) |
| Outfit | Sans | Copyright 2021 The Outfit Project Authors (https://github.com/Outfitio/Outfit-Fonts) |
| Oswald | Display | Copyright 2016 The Oswald Project Authors (https://github.com/googlefonts/OswaldFont) |
| Bebas Neue | Display | Copyright © 2010 by Dharma Type. |
| Comfortaa | Redondeadas | Copyright 2011 The Comfortaa Project Authors (https://github.com/alexeiva/comfortaa), with Reserved Font Name "Comfortaa". |
| Playfair Display | Serif | Copyright 2017 The Playfair Display Project Authors (https://github.com/clauseggers/Playfair-Display), with Reserved Font Name "Playfair Display" |
| Merriweather | Serif | Copyright 2020 The Merriweather Project Authors (https://github.com/EbenSorkin/Merriweather4) with Reserved Font Name "Merriweather". |
| Lobster | Display | Copyright 2010 The Lobster Project Authors (https://github.com/impallari/The-Lobster-Font), with Reserved Font Name "Lobster". |
| Pacifico | Display | Copyright 2018 The Pacifico Project Authors (https://github.com/googlefonts/Pacifico) |
| Press Start 2P | Pixel | Copyright 2012 The Press Start 2P Project Authors (cody@zone38.net), with Reserved Font Name "Press Start 2P". |
| JetBrains Mono | Mono | Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono) |

## Usar el .riv en una app

File > Export .riv descarga el documento como `.riv` de Rive: formas, trazados de la pluma, relleno, trazo y degradados, Trim Path, texto con su fuente embebida, imágenes con su bitmap embebido, huesos con su Bind (`Bone`, `RootBone`, `Skin`, `Tendon`, `Weight`), animaciones, State Machines (inputs y View Models) y listeners. Se prueba en el runtime oficial de Rive con `pnpm check:riv`. Los avisos del exportador dicen lo que se omite o se aproxima; la nota sobre enlazar el View Model no es un aviso.

### React Native (rive-react-native)

Probado el 20/10/2026 con rive-react-native 9.8.6 en un emulador Android (API 35, RN 0.86, nueva arquitectura) dentro de una app Expo SDK 57: carga, `AutoBind`, `setTextRunValue` y `onStateChanged` funcionan. Un botón de menú (`scripts/build-boton-continuar.ts`) también se probó con el dedo real en un Android físico (vivo V2348, 21/10/2026). iOS, sin probar.

```bash
npx expo install rive-react-native   # en Expo hace falta un build de desarrollo (no vale Expo Go)
```

Expo no trata `.riv` como asset: añade `metro.config.js` para poder hacer `require('./x.riv')`:

```js
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('riv');
module.exports = config;
```

**En táctil no hay hover.** En la primera prueba (botón del tutorial, 20/10/2026), poner el dedo llevó al estado de hover (se ve como "pulsado") y levantarlo a `no hover`, pero el estado de click, disparado por un listener de **Click**, no llegó nunca. Se sospechó que al soltar llegan Pointer Up y Pointer Exit juntos y gana la salida, pero **no se ha confirmado**: el 21/10/2026, con un `.riv` de prueba con listeners Enter, Down, Up, Click y Exit separados (`scripts/build-riv-listeners-test.ts`), rive-react-native 9.8.6 y rive-android 11.14.3, el Click SÍ llegó, en el emulador Android (API 35) y con el dedo real en un vivo V2348: Click entra 1-7 ms después de Up y Exit entre 0 y 55 ms después de Click, nunca antes; si se suelta fuera de la forma no hay Up ni Click. El orden de los gestos de la prueba con dedo es incierto: Iván hizo los cuatro pedidos y algunos extra, y solo se da por medido el patrón de eventos de cada gesto. Por tanto la causa del fallo original sigue sin saberse (hipótesis sin probar: rive-android 11.10.0, que traía entonces rive-react-native, o el diseño de la State Machine del tutorial). Para un botón de móvil sigue valiendo disparar la acción con **Pointer Down**, que es lo que usa el botón de `scripts/build-boton-continuar.ts` (`pnpm check:boton`; con `PRESS_DELAY_MODEL=<fichero>` también comprueba el `PRESS_DELAY_MS` de una app que lo declare).

```tsx
import { useRef } from 'react';
import Rive, { AutoBind, type RiveRef } from 'rive-react-native';

export function Boton() {
  const rive = useRef<RiveRef>(null);
  return (
    <>
      <Rive
        ref={rive}
        source={require('./assets/boton.riv')}
        // Sin enlazar la instancia del View Model, la State Machine no reacciona (hover, clics).
        dataBinding={AutoBind(true)}
        style={{ width: 240, height: 120 }}
      />
      {/* Texto: el run lleva el nombre de la capa de texto del documento. */}
      <Button title="Cancelar" onPress={() => rive.current?.setTextRunValue('Text', 'Cancelar')} />
    </>
  );
}
```

- **autoBind**: el `.riv` lleva el View Model con su instancia por defecto (la que el artboard tiene activa en el editor). `dataBinding={AutoBind(true)}` (rive-react-native) o `autoBind: true` (rive-react) la enlaza. En el runtime web hace falta `artboard.bindViewModelInstance(instance)` y `machine.bindViewModelInstance(instance)`; `pnpm check:riv` mide que sin ese paso el botón del tutorial no hace hover.
- **Propiedades del View Model** (Boolean, Number, String, Enum y Trigger): `rive.current?.setBoolean('hover', true)`, `setNumber`, `setString`, `setEnum('modo', 'Opcion')` y `trigger('trig')`. El nombre es el de la propiedad en la pestaña Data. Un Trigger del View Model es en el runtime un contador que cada disparo incrementa. En Android (rive-android 11.14.3, medido el 21/10/2026 en emulador y en un vivo), `trigger('trig')` desde código con la State Machine en reposo no cambia de estado hasta que otro evento (un puntero o `fireState`) la despierta, y entonces varios disparos previos cuentan como uno; con la máquina ya activa, cada `trigger` cambia de estado en unos 30-70 ms. `fireState` del input legacy sí funciona siempre. La causa no está confirmada.
- **Inputs (legacy)**: `setInputState('State Machine 1', 'hover', true)` y `fireState('State Machine 1', 'click')`.
- **Texto**: `setTextRunValue(nombre, valor)`. El run del texto exportado se llama como la capa de texto del documento (en el botón del tutorial, `Text`); renómbrala en Hierarchy antes de exportar si quieres otro nombre y no repitas nombres entre textos. Se comprueba en el runtime web con `artboard.textRun(nombre).text = valor`.
- Lo que el modelo de animador no tiene y por tanto no se exporta: DataBind de propiedades de elementos (clic derecho > Data Bind), conversores, propiedades Color, List, Image, Artboard y View Model anidado, Opaque Target, listeners Drag, Focus y de teclado, blend states y varios rellenos o trazos por forma. De las restricciones solo existe Distance (F73); las demás son de F65.

## Usar el Lottie en una app

Cada animación se exporta en un JSON. El modo de bucle viaja en `meta.loop` y lo aplica el reproductor: `oneShot` es `loop = false`; `loop` y `pingPong` son `loop = true` (Ping-Pong ya va horneado en el JSON, ida y vuelta). Si la animación tiene Playback Speed negativo, `meta.direction` vale `-1`: Lottie no guarda la dirección y hay que pedirla al reproductor (`speed={-1}` en lottie-react-native, `setDirection(-1)` en web, velocidad negativa en Android e iOS). El editor avisa al exportar.

### React Native (lottie-react-native)

```bash
pnpm add lottie-react-native
cd ios && pod install
```

```tsx
import LottieView from 'lottie-react-native';

export function LikeButton() {
  return (
    <LottieView
      source={require('./assets/me-gusta-like.lottie.json')}
      autoPlay
      loop={false}
      style={{ width: 120, height: 120 }}
    />
  );
}
```

Para controlarla desde código: `const ref = useRef<LottieView>(null)` y `ref.current?.play()` / `reset()`.

### Android (lottie-android)

En `build.gradle` del módulo: `implementation("com.airbnb.android:lottie:6.6.0")` (o la versión actual). Copia el JSON a `res/raw/` con un nombre válido de recurso (minúsculas y guiones bajos, p. ej. `me_gusta_like.json`).

Vistas XML:

```xml
<com.airbnb.lottie.LottieAnimationView
    android:layout_width="120dp"
    android:layout_height="120dp"
    app:lottie_rawRes="@raw/me_gusta_like"
    app:lottie_autoPlay="true"
    app:lottie_loop="false" />
```

Jetpack Compose (`com.airbnb.android:lottie-compose`):

```kotlin
val composition by rememberLottieComposition(LottieCompositionSpec.RawRes(R.raw.cargando_spin))
LottieAnimation(composition, iterations = LottieConstants.IterateForever)
```

### iOS (lottie-ios)

Añade el paquete con Swift Package Manager: `https://github.com/airbnb/lottie-spm`. Arrastra el JSON al proyecto (por ejemplo `cargando-spin.json`, sin el `.lottie` intermedio para que `named:` lo encuentre).

UIKit:

```swift
let view = LottieAnimationView(name: "cargando-spin")
view.loopMode = .loop
view.play()
```

SwiftUI:

```swift
LottieView(animation: .named("me-gusta-like"))
  .playing(loopMode: .playOnce)
```

## MCP: animar desde un agente

animador trae un servidor [MCP](https://modelcontextprotocol.io) que trabaja directamente sobre el modelo, el motor y los exportadores, sin abrir el editor. Un agente puede crear o abrir un documento, importar un SVG con sus pivotes, poner keys, consultar cómo queda en un instante, pintar un fotograma a PNG y exportar a Lottie y `.riv`.

Registrarlo en Claude Code (cambia `<repo>` por la ruta de este repositorio):

```
claude mcp add animador -- node <repo>/mcp/launch.mjs
```

o, desde el repositorio, `pnpm mcp` (stdio). Variables de entorno:

- `ANIMADOR_MCP_ROOTS`: carpetas donde puede leer y escribir, separadas por `;` en Windows y `:` en el resto. Por defecto, la carpeta desde la que se lanza. Cualquier ruta fuera de ellas se rechaza.
- `CHROME_PATH`: Chrome para pintar PNG (por defecto `C:/Program Files/Google/Chrome/Application/chrome.exe`). Sin Chrome solo falla `render_frame`.

Herramientas: `doc_new`, `doc_open`, `doc_save`, `svg_import`, `tree_get`, `animation_create`, `keyframe_set`, `state_at`, `render_frame`, `export_lottie` y `export_riv`. Un nodo se indica por id o por nombre; un instante, por fotograma o por segundos.

Los pivotes de un SVG se leen de un comentario `<!-- pivot: x y -->` dentro de cada `<g id>` o de un `<nombre>.pivots.json` junto al SVG (`{ "id": [x, y] }`) o del parámetro `pivots` de `svg_import`. File > Import SVG lee solo los comentarios: el selector de archivos del navegador no ve el archivo vecino. `pnpm check:mcp` (con `pnpm dev` en marcha) recorre el servidor real de punta a punta. Plan y fases: [docs/mcp-plan.md](docs/mcp-plan.md).

## Estructura

```
src/model        Documento propio (Artboard, Shape, Text, Group, Fill, Stroke, Trim Path, Animation, Track, Keyframe, State Machine, View Models, fuentes embebidas), árbol y orden de capas, Align
src/text         Fuentes (incluidas y embebidas, leídas con opentype.js) y layout del texto: medida, ajuste de línea, contornos de los glifos, caret y selección
src/engine       Evaluación de keys en el tiempo, easings, modos de bucle y motor de la State Machine (sin React)
src/geometry     Matrices, primitivas como béziers (mismo arranque que lottie-web), Trim Path y hit-testing sin canvas (listeners)
src/render       Pintado Canvas2D
src/export       Exportador Lottie y la sonda que lee lo que pinta lottie-web
src/importers    Importador de SVG
src/presets      Presets de un clic
src/store        Estado del editor con deshacer/rehacer
src/features     Interfaz por zonas (toolbar, sidebar, data, stage, inspector, timeline, stateMachine, dialogs), con la lógica en hooks
electron         Proceso principal (main.ts), preload, menú nativo, protocolo app://animador, recientes y actualizaciones de la app de escritorio
src/platform     Puerto de archivos (navegador o Electron), archivo en curso y "sin guardar", menú nativo como datos y puente con la ventana
src/ui           Textos (labels.ts), atajos (shortcuts.ts), medidas (layout.ts), color (color.ts) y tema (theme.ts, variables CSS en styles.css) en un solo sitio
docs/rive-flujo.md  Mapa del flujo de Rive en el que se basa la interfaz
docs/tutorial-boton.md  El botón de "Rive 101 - Build a simple button" paso a paso en animador
docs/tutorial-gato.md   El gato negro kawaii con ojos que siguen al ratón, paso a paso
```
