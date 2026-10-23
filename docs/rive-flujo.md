# Rive: flujo de trabajo del editor (referencia para el editor "animador")

Fecha: 2026-10-19. Marcas: [OK] = confirmado en doc oficial (URL al final de cada sección). [?] = no confirmado en doc, inferido o de otra fuente.

## 1. Disposición de la interfaz
Áreas del editor [OK] (https://rive.app/docs/editor/interface-overview/overview.md):
- Toolbar: arriba. Contiene, de forma confirmada, el Editor menu (Revision History, Export for Runtime, Export for Backup, Share and Embed, Render to Video or Image), las Tools, Invite, Publish, el toggle "Preview bound values" y el Mode Toggle. La posición exacta de cada sección en pantalla NO está documentada [?]. Lo habitual es: menú a la izquierda, tools al centro, Invite, Publish y Mode a la derecha.
- Sidebar: a la izquierda. Sus 4 paneles son Hierarchy (Ctrl+1), Data (Ctrl+2), Assets (Ctrl+3) y Animations (Ctrl+4). Hay un quinto panel, Agent (Ctrl+5), que se puede ignorar (https://rive.app/docs/editor/interface-overview/sidebar). animador tiene los cuatro en ese orden y con esos atajos desde la fase 2c.
- Viewport / Stage: en el centro. Es el lienzo donde se crean los artboards. También puede mostrar scripts.
- Inspector: a la derecha. Muestra las propiedades de la selección.
- Timeline: abajo, solo en Animate mode. Lleva los controles de reproducción, los ajustes y los keyframes, y permite cambiar de timeline.
- State Machine graph: sustituye al Timeline cuando se selecciona una State Machine.
- Interpolation panel: aparece a la derecha del Timeline al seleccionar keys.

Por modo (https://rive.app/docs/editor/fundamentals/design-vs-animate-mode):
- Tab y el Mode Toggle alternan entre Design y Animate.
- Design mode: crear, editar, importar y rigear (mover, redimensionar, colorear, bones, constraints, assets). Sidebar + Stage + Inspector, y sin Timeline.
- Animate mode: Timeline o State Machine graph abajo, lista de Animations, keys, transitions y listeners. Editar propiedades animables con un timeline seleccionado CREA KEYS. La doc recomienda pasar a Design o deseleccionar el timeline antes de hacer cambios de diseño.
- Sin selección, el Inspector muestra las propiedades del archivo: colores de fondo del Stage para Design y Animate, Default interpolation, Tags y otras.
- Cada artboard tiene su propia jerarquía.

## 2. Herramientas y atajos
Todo lo siguiente está [OK] en https://rive.app/docs/editor/keyboard-shortcuts.md.

Tools:
- V Select, Q Translate, W Rotate, E Scale, R Rectangle, O Ellipse, P Pen, T Text.
  - animador tiene T desde la fase 2d (F36): clic crea un texto de ancho Auto, arrastrar uno de ancho fijo, y un clic con T sobre un texto lo edita. Con cualquier herramienta, doble clic sobre un texto lo edita en el lienzo; Enter mete un salto de línea y Esc o un clic fuera terminan.
- A Artboards, N Components, G Groups, B Bones, Shift+B Weight.
- Shift+U Bucket, Shift+M Shape Builder, I Color Picker.
- L Layouts, Shift+R Row, Shift+C Column, S Solos, J Joysticks, Shift+E Events, Y Freeze/Origin.
- D Dependency Graph, H (mantener) Help.

Editor:
- Tab cambia de modo.
- Shift restringe ángulo o proporción. Shift+clic multiselecciona. Ctrl+clic hace Deep Select. Alt selecciona lo de detrás.
- Flechas empujan 1 unidad y Shift+flechas 10. (Animador: en Animate con un Timeline, ← y → mueven el playhead y las empujan con Alt+← / →; ↑ y ↓ empujan siempre. Ver «Decisiones de interfaz».)
- Enter edita vértices de un path. (Animador: Enter con un trazado seleccionado, o doble clic sobre él; Esc o Enter salen. Ver §5.13.) Ctrl+G agrupa. Ctrl+Shift+G desagrupa.
- Ctrl+D duplica. Shift+X intercambia Fill y Stroke. 1 a 0 fija la opacidad en pasos del 10 %.
- Ctrl+] y Ctrl+[ cambian el orden de capa. Con Alt van al tope o al fondo. (Animador añade Ctrl+↑/↓ y Ctrl+Shift+↑/↓ para teclado español, donde AltGr escribe [ y ].)
- Ctrl+Z / Ctrl+Shift+Z deshacen y rehacen. Ctrl+C / V / X copian, pegan y cortan. Ctrl+Alt+C / V copian y pegan estilo.
- Alt arrastrando duplica. Alt crea o redimensiona desde el centro u origen.
- Ctrl+K o Ctrl+F abre Search. Ctrl+A selecciona todo.
- U revela las keys de la selección.
- T / P / S / R / O filtran propiedades de transform / position / scale / rotation / opacity.

Playback y general:
- Space reproduce. Shift+Space reproduce la State Machine por defecto.
- Backspace borra. ` cambia el display mode. ; muestra u oculta rulers y guides. Shift+/ abre el panel de atajos.

Timeline:
- , y . mueven el playhead 1 frame. Con Shift, 10 frames.
- Ctrl+Shift+, o . lleva el playhead al inicio o al final. (Animador añade ← / → y Inicio / Fin.)
- Alt+, o . mueve las keys seleccionadas.
- Ctrl+, o . salta de key en key.
- Shift+K keya todos los vértices. (Animador lo tiene desde F76: x e y de todos los vértices del trazado seleccionado y las asas de los curvos.)
- Alt+arrastrar redimensiona la selección de keys. Mantener Ctrl+Alt escalona (stagger) las keys.
- PageUp / PageDown pasan a la animación anterior o siguiente.
- Ctrl+M desactiva una layer de State Machine.

Interpolación (sobre keys seleccionadas):
- F6 Hold, F7 Linear.
- F8 Ease In Out (Cubic), Shift+F8 Ease In, Ctrl+Shift+F8 Ease Out.
- F9 / Shift+F9 / Ctrl+Shift+F9 son las variantes Cubic Value.
- F10 Elastic (implementado en animador con amplitud 1, periodo 0,5 y Ease Out).

Vista:
- F encuadra la selección. + y - hacen zoom. Ctrl+0 pone el zoom a 100 %. Z mantenido hace zoom por marquee.
- Pan con clic derecho + arrastrar o con Space + arrastrar.
- Shift+F3 abre o cierra el Graph Editor. Shift+G cambia el tipo de gráfica. Shift+F auto-zoom de altura.

Hierarchy:
- Esc selecciona el padre. Enter selecciona el primer hijo. X hace scroll hasta la selección. Ctrl+R renombra.

Align y Origin [OK] (misma página, sección "Align and origin"). La doc da pares "A / B" y el orden de cada par es el de la tecla:
- Align Top / Bottom: Shift+W / Shift+S.
- Align Left / Right: Shift+A / Shift+D.
- Align Center / Middle: Shift+H / Shift+V. Center centra en horizontal y Middle en vertical (por los nombres de Rive; la tabla no lo dice con más palabras) [?].
- Origin Top / Bottom, Left / Right, Center / Middle: lo mismo con Alt en lugar de Shift.
- Las formas con Shift de los filtros de propiedades (T/P/S/R/O) comparten tecla con estas: la doc avisa de que Shift+S es Align Bottom y Shift+R es Row, y que el filtro solo actúa con objetos seleccionados.
- Distribute: la tabla no le da atajo [?]. Align and Distribute [OK] (https://rive.app/docs/editor/fundamentals/align-and-distribute.md): con un objeto alinea al artboard; con varios, entre ellos; Distribute aparece con varios objetos y reparte a espacios iguales. Rive añade el "Key Object" (clic otra vez en uno de los seleccionados para que los demás se alineen a él): no está implementado.

NO confirmados [?]: atajos de los menús contextuales y de los gizmos. Tampoco hay una tecla confirmada para "Set key" ni para "Autokey".

## 3. Keyframes, interpolación, loop, work area, autokey
Fuentes [OK]: .../animate-mode/keys.md, interpolation-easing.md, timeline.md.
- Crear una key, de tres maneras: (a) manipular el objeto en el Stage con un timeline seleccionado, (b) cambiar el valor en el Inspector, (c) pulsar el botón de key junto a una propiedad animable.
- Estados del botón de key: trazo gris = sin key, trazo azul = propiedad animada, relleno azul = hay key en la posición del playhead.
- Editar keys: las keys azules (una propiedad) y las grises (fila colapsada, todas las propiedades) se arrastran. Alt+arrastrar redimensiona la selección. Se pueden copiar keys de un objeto a otro. Una key admite Data Bind.
- Autokey: en el editor actual no es un interruptor. Con un timeline seleccionado en Animate, tocar una propiedad la keya. En Design mode, o sin timeline seleccionado, no. El manual antiguo (Flare) hablaba de un AutoKey activado por defecto [?, fuente obsoleta].
- Tipos de interpolación [OK]:
  - Linear (por defecto).
  - Cubic: dos handles y una Interpolation field con 4 números (0 a 1, y con Y libre).
  - Cubic Value: handles directos en el Graph Editor, que pueden pasarse de los valores.
  - Hold.
  - Elastic: parámetros Amplitude y Period. Implementado con las fórmulas de `src/animation/elastic_ease.cpp` de rive-runtime (modos Ease In, Out e In Out; periodo 0 vale 0,5).
  - Presets con nombre de curvas Cubic: la documentación pública (interpolation-easing.md) no lista ninguno; solo los cuatro tipos y la Interpolation field de 4 números. Los de animador (Ease In, Back, Bounce...) son convenciones propias.
- Interpolation panel: aparece a la derecha del Timeline al seleccionar keys. Se puede fijar la Default interpolation con "Set as default" o con nada seleccionado.
- Curve editor = Graph Editor (Shift+F3). Sustituye al timeline y solo muestra los objetos seleccionados.
- Loop modes [OK]: One-Shot (el playhead se detiene al final), Loop, Ping-Pong.
- Work Area: limita la reproducción a un tramo.
- Playback Speed: 1x por defecto, y negativo reproduce al revés.
- Duration y Current: duración total y posición del playhead.
- Snap Keys: por defecto 1/60 s. Un ajuste de FPS NO está documentado en esa página [?].
- Show Only Selected: muestra solo las keys de lo seleccionado.
- Scroll y zoom con la barra horizontal arriba del timeline.
- Animating Draw Order existe como página propia (animate-mode/animating-draw-order.md).

## 4. Inspector por tipo de objeto
Fuentes: https://rive.app/docs/editor/fundamentals/artboards, fill-and-stroke, https://rive.app/docs/editor/manipulating-shapes/trim-path, https://rive.app/docs/editor/fundamentals/procedural-shapes.
- Artboard [OK]: Transform (position, size, scale, rotation, origin), Layout, Fill (color de fondo), Model (view model), Clip (recorta lo que sale del artboard). Se crea con la tool A y arrastrando. Ctrl+D lo duplica con contenido. Las dimensiones son unidades, no píxeles.
- Shape (capa de estilo) [OK]: define fill y stroke. Un shape contiene 1 o más paths. En el Inspector: Transform y un panel "Fill and Stroke" con botón "+". El resto, incluida Opacity, no está documentado en una página [?].
- Path / procedural shape [OK]:
  - Size (W/H) y Origin en todos.
  - Corner (radio) en rectángulos.
  - Radius y Points en polígonos y estrellas. Angle en estrellas. Corner (radio de esquina) también en polígonos y estrellas, y radio por vértice en los trazados de la pluma (ver §5.9).
  - Enter lo convierte a path editable y pierde esas propiedades y sus animaciones.
  - Pen tool y Edit Vertices: no confirmado el detalle [?].
- Group [OK]: Style = Group (por defecto) o Target (icono seleccionable en el Stage, útil con constraints). Se crea con G + clic, con Ctrl+G, o arrastrando en la Hierarchy.
- Fill [OK]:
  - Name, Blend (hereda del shape), Fill Rule (Non-Zero, Even-Odd, Clockwise) y Feather.
  - Tipo: Solid, Linear Gradient o Radial Gradient. Cada gradiente empieza con 2 stops, que se añaden con clic y se borran con Delete.
  - Orden de render por arrastre.
- Stroke [OK]:
  - Lo mismo que Fill, más Cap (Butt, Round, Square), Join (Round, Bevel, Miter) y Apply Transformations.
  - Stroke Type: Solid, Trim o Dashed.
  - El grosor numérico (thickness) no aparece en la página [?], aunque existe en el editor.
- Text [?] (no se ha podido contrastar página por página con la doc de Rive; es lo que enseñan los tutoriales):
  - Rive separa el Text (contenido en runs, alineación, Sizing Auto Width / Auto Height / Fixed, Overflow y Wrap) del Text Style (fuente, tamaño, line height y letter spacing), y las fuentes van en Assets.
  - animador (F34 a F38) lo simplifica a un estilo por texto. Sección **Text**: Font (Inter y Space Grotesk incluidas, más las locales embebidas, con el botón + para cargar .ttf, .otf o .woff), Weight, Size, Line Height (Auto o px), Letter Spacing, Align (Left, Center, Right) y Width (Auto o Fixed con ajuste por palabras). Debajo, Fill y Stroke como en cualquier forma (sólido o degradado). Sin Trim Path.
  - Se anima como una forma: posición, escala, rotación, opacidad y colores de Fill y Stroke. El contenido y el estilo no se animan.
  - Se pinta glifo a glifo con un Path2D cacheado por glifo colocado (un único trazado con miles de contornos vuelve Canvas2D superlineal), se prueba con el ratón (toda su caja) y se exporta a Lottie con los contornos de la fuente leídos con opentype.js, así el Stage y el Lottie coinciden. Al .riv va como Text de Rive con su fuente embebida (ver §5.8).
  - Sin ligaduras ni shaping (un glifo por carácter; el kerning de pares sí se aplica, leído del GPOS de la fuente, también el de clases dentro de Extension que opentype.js no lee), sin texto de derecha a izquierda y sin emojis en color: un carácter que la fuente no tiene sale como su glifo .notdef. Las fuentes incluidas son el subconjunto latino (español completo).
- Trim Path [OK]: modos Sequential y Synced. Propiedades Start (0 %), End (100 %) y Offset, todas animables. Dashed: Dash (px o %, se pueden añadir varios) y Offset.

## 5. State Machine (para la fase 2)
Fuentes [OK]: .../state-machine/state-machine.md, states.md, transitions.md, layers.md, listeners.md, inputs.md.
- Cada artboard empieza con al menos una State Machine. Se añade con el "+" de la lista Animations. El Graph sustituye al Timeline.
- Layers:
  - Cada layer reproduce UN estado a la vez. Para varias cosas simultáneas se usan varias layers.
  - Se añaden con "+" en la pestaña Layers.
  - La prioridad la da el orden: las layers de abajo ganan al animar la misma propiedad.
  - Menú "...": Delete, Duplicate, Disable, Snapping.
- Estados por defecto:
  - Entry: el punto de arranque. Admite varias salidas.
  - Any State: sus conexiones se pueden activar desde cualquier estado.
  - Exit: detiene la layer.
- Estados de animación:
  - Se crean arrastrando una animación desde Animations List al Graph, o con clic derecho sobre el Graph para uno vacío.
  - Single Animation: puede ser one-shot, loop o ping-pong según la animación.
  - 1D Blend: una propiedad Number con un rango (ej. 0 a 100).
  - Additive/Direct Blend: Blend by Value (pose base) y Blend by Property (una Number por timeline).
- Opciones del estado: Name, Caption (solo editor), Type, Timeline, Speed (negativo = al revés), lista de Transitions (ojo para deshabilitar, menos para borrar).
- Actions de estado y transición, en Start o End: set property value, report event, align target, focus, scripted action.
- Transiciones:
  - Se crean arrastrando desde el círculo que aparece junto al estado origen hasta el destino. Son unidireccionales.
  - Varias transiciones entre los mismos dos estados dan lógica "OR". Varias condiciones en una sola dan lógica AND.
  - Condición = fuente + operador + valor. Operadores: ==, !=, >, >=, <, <=. Sin condiciones, la transición se dispara al llegar.
  - Opciones: Duration (0 por defecto), Exit Time (off por defecto; en tiempo o %), Pause Source When Exiting, Allow Exit During Transition, Interpolation (Linear por defecto), Randomize Exit con pesos, y Disable.
- Inputs [OK]: Boolean, Number (la doc dice "integer value") y Trigger. Se crean con "+" en la sección Inputs del panel Animations. La doc los marca como LEGACY y recomienda Data Binding (View Models), con condiciones sobre propiedades del View Model, eventos y propiedades del artboard.
  - Aviso: los tutoriales antiguos de YouTube usan Inputs. Los recientes usan View Models. Para seguirlos hace falta soportar Inputs en la fase 2.
- Listeners [OK]:
  - Se crean seleccionando un elemento, abriendo el icono de listeners junto a la State Machine en el panel Animations y pulsando "+".
  - Tienen Target, Listen to, y opciones como Opaque Target.
  - Tipos de evento: Pointer Enter, Exit, Move, Down, Up, Drag y Click. También Focus y Blur, Keyboard, Gamepad, Text Input, Semantic Action, View Model Change y Rive Event.
  - Acciones: View Model Change, Input Change (deprecated), Align Target (Preserve Offset), Focus, Report Event y Scripted Action.
  - Para el MVP de fase 2 bastan Pointer Enter, Exit, Down, Up y Click, con acción Input Change (Boolean/Number/Trigger).

### 5.1 Lo que implementa animador (fase 2a, F18 a F25)
- Modelo (`src/model/types.ts`): StateMachine > layers (states, transitions), inputs, listeners. Single Animation sin loop propio (usa el de la animación, como `AnimationState` en Rive, que solo guarda `animationId`). Sin 1D/Additive Blend, Actions de estado, Randomize, Pause Source When Exiting ni Disable.
- Motor (`src/engine/stateMachine.ts`) con la semántica leída en rive-runtime (`src/animation/state_machine_instance.cpp`, `state_transition.cpp`) [OK, código fuente]: Any State antes que el estado actual; primera transición permitida de la lista; no se cambia de estado durante una mezcla salvo `EnableEarlyExit` (Allow Exit During Transition); exit time contado desde la vuelta en curso en animaciones en bucle; duración y exit time en % sobre la animación del estado origen; el frame que sale de Entry no suma tiempo al estado nuevo; un trigger usado por una layer no vale otra vez en esa layer el mismo frame, pero un trigger que no se ha usado sí vale en el segundo cambio de estado del mismo frame (A -> B sin condiciones y B -> C con trigger llegan a C); el exit time mide el tiempo reproducido en el sentido de la reproducción (`m_totalTime += abs(delta)` en `linear_animation_instance.cpp`), así que también se cumple con speed negativa; una transición con duración guarda los valores del momento en que empieza (AnimationReset, `animation_reset_factory.cpp`) y mezcla desde ellos sin acumular entre frames; lo que solo animaba el origen conserva su último valor.
- Versiones de rive-runtime [OK, historial de `src/animation/state_machine_instance.cpp`]: hasta principios de 2025 el bucle era `for (int i = 0; updateState(i != 0); i++)` y a partir del segundo cambio de estado de un frame se ignoraban todas las condiciones de trigger (`ignoreTriggers`; presente en 71ab91aa de 2023, 2c45ce80 de 2024-06 y 35ce3833 de 2025-01). En 6009196e (2025-06) ya es `updateState()` y desde entonces solo se bloquea el trigger que esa layer ya gastó (`isUsedInLayer` en `transition_trigger_condition.cpp`), igual en c4d2c6cb (2026-10). animador sigue la versión actual; un runtime anterior a 2025 se quedaría en B en el caso de arriba.
- Listeners: Pointer Enter, Exit, Down, Up y Click con acción Input Change (Boolean true / false / toggle, Number fijo, Trigger fire). Hit-testing como `Shape::hitTestPoint` de Rive (ver §5.6): sin Trim Path, sin trazo y sin mirar la visibilidad; un grupo cuenta con sus formas. Sin Opaque Target, Pointer Move ni Drag.

### 5.2 Formato .riv (spike de la fase 2b, F26)
Fuentes: https://rive.app/docs/runtimes/advanced-topic/format.md y rive-runtime 47d1cd54 (2026-10-17): `include/rive/runtime_header.hpp`, `src/file.cpp`, `src/core/binary_reader.cpp`, `src/core/field_types/*.cpp`, `include/rive/generated/**/*_base.hpp`. Verificado contra `@rive-app/canvas-advanced` 2.45.0 con `node scripts/check-riv.mjs`.
- `dev/defs/*.json` ya no está en el repo público rive-runtime (la doc enlaza un commit antiguo de rive-cpp). La fuente de claves y tipos son las cabeceras `_base.hpp`; `scripts/gen-riv-defs.mjs <checkout de rive-runtime> <commit>` genera `src/export/riv/defs.generated.ts` con las clases que usa el exportador y sus antepasados.
- Claves de la investigación previa [OK, todas coinciden]: StateMachine 53, StateMachineLayer 57, AnimationState 61, AnyState 62, EntryState 63, ExitState 64, StateTransition 65, condiciones Trigger 68 / Number 70 / Bool 71, inputs Number 56 / Trigger 58 / Bool 59.
- Correcciones a la doc del formato: la longitud de un string es varuint, no uint32 (`BinaryReader::readLength`); un bool ocupa 1 byte; la tabla de contenidos guarda 4 claves por uint32 usando solo sus 8 bits bajos (2 bits cada una).
- Listener: en rive-runtime actual `StateMachineListener` es 654 (abstracto) y el listener clásico es `StateMachineListenerSingle` 114, con `targetId` 224 y `listenerTypeValue` 225 (enter 0, exit 1, down 2, up 3, click 6). Se exporta 114.
- Ids = índices. Componentes e interpoladores por su posición en la lista del artboard (el artboard es el 0); `animationId` por el orden de las animaciones; `stateToId` por el orden de los estados en la layer; `inputId` por el orden de los inputs. Los interpoladores (`CubicEaseInterpolator` 28) ocupan índice del artboard y las keys los referencian con `interpolatorId`.
- Una key con `interpolatorId` se interpola con esa curva aunque `interpolationType` no sea 2 (solo 0 = Hold la ignora): comprobado con una mutación del exportador.
- `LayerState` no tiene nombre en el .riv: el runtime informa de cada estado con el nombre de su animación. El nombre de estado de animador se pierde si no coincide con el de la animación.
- `TransitionBoolCondition` no guarda valor: `equal` = "es true", `notEqual` = "es false".
- Orden de pintado (leído en `Artboard::sortDrawOrder`, sin verificar con el runtime): lo primero de la lista se pinta encima, al revés que en animador; el exportador invierte los hermanos.
- Transformación: un `Shape` no tiene origen. El origen de animador se resta en el `Rectangle` (x = -originX, y = -originY, origen paramétrico 0.5); un grupo con origen añade un Node interior. La rotación va en radianes.
- En el runtime web, el valor de un input se lee y escribe en la vista tipada (`input(i).asBool().value`); en el `SMIInput` sin tipar, `value = true` no hace nada.

### 5.3 Data Binding y Graph al estilo de Rive actual (fase 2c, F27 a F33)
Fuentes [OK], descargadas el 2026-10-19: .../state-machine/transitions.md, listeners.md, states.md, .../data-binding/view-models.md, binding-data.md, y las lecciones 6.6, 6.9 y 6.14 de rive101.com.

Flujo de la documentación, comprobado:
- Archivo nuevo: trae "ViewModel1" asignado al artboard principal. Al crear un View Model, Rive crea también una instancia llamada "Instance".
- Panel Data: "+" > View Model (o Global View Model). "Add View Model Property" junto al nombre del View Model.
  - Tipos de propiedad: Number, String, Boolean, Color, Enum, List, Trigger, Image, Artboard y View Model anidado.
  - Las instancias se editan en el Inspector, con "+" y "-".
- Los datos solo actúan con la State Machine en marcha, salvo con el interruptor "Data Binding Preview".
- Transiciones:
  - Se crean acercando el cursor al estado hasta que sale el círculo, y arrastrando.
  - La flecha lleva un círculo con la dirección en el centro.
  - Condición = fuente + operador + valor. La fuente puede ser una propiedad del View Model, un evento o una propiedad del artboard. El valor de comparación también admite data bind.
  - Seleccionar varias transiciones edita sus propiedades a la vez.
- Listeners:
  - Se crean con el icono junto a la State Machine en el panel Animations y "+".
  - Target, Listen to y opciones van en la barra derecha.
  - Las acciones se añaden con "+" en el panel bajo el State Machine Graph: View Model Change, Input Change (deprecated), Align Target, Focus, Report Event y Scripted Action.
  - "Listen to: View Model Change" solo existe con el artboard como target.
- Entry: la doc dice que el State Machine ya trae una animación unida a Entry.

Lo que implementa animador:
- Modelo (`src/model/types.ts`, `src/model/viewModel.ts`):
  - `AnimDocument.viewModels`: View Model con propiedades e instancias.
  - Tipos de propiedad: Boolean, Number, String, Trigger y Enum. El Enum guarda sus opciones dentro de la propiedad.
  - Instancias con un valor por propiedad. Un Trigger no guarda valor.
  - `Artboard.viewModelId` y `viewModelInstanceId`.
  - Condición con `propertyId` (View Model) o `inputId` (Input legacy), nunca las dos.
  - Acciones `setProperty`, `toggleProperty` y `fireProperty` (View Model Change), junto a las de Input Change.
  - Los archivos anteriores abren con `viewModels: []` y el artboard sin View Model.
- Motor:
  - La máquina copia al arrancar los valores de la instancia activa del artboard.
  - Las condiciones leen el valor de la propiedad. Los Trigger del View Model se gastan como los de los Inputs: una vez por layer y frame, y se apagan al final del advance.
  - Una propiedad que no es del View Model del artboard no cumple la condición.
- Interfaz:
  - Pestaña Data (Ctrl+2).
  - View Model e Instance en el Inspector del artboard.
  - Fuente de la condición agrupada en "View Model" e "Inputs (legacy)".
  - Panel Actions bajo el Graph, con + View Model Change e Input Change (deprecated).
  - Icono de listeners junto a cada State Machine en Animations.
  - Pestaña "Inputs (legacy)" junto al Graph.
  - Asa por proximidad de 16 px, flecha provisional que se engancha al borde del destino y destino resaltado.
  - "+ State" en la barra del Graph, en una casilla libre con al menos 80 px de hueco con los demás estados.
  - Al crear la máquina, la primera animación del artboard ya viene unida a Entry, como en Rive.
  - Flechas de ida y vuelta separadas 28 px, con indicador de dirección y área de clic de 18 px.
  - Pista "Arrastra una animación aquí o usa +".
- No implementado:
  - Tipos Color, List, Image, Artboard y View Model anidado.
  - Global View Models.
  - Enlazar propiedades de los elementos (clic derecho > Data Bind) y convertidores.
  - Data Binding Preview.
  - Comparar contra otra propiedad (valor con data bind).
  - "Listen to: View Model Change".
  - Selección múltiple de transiciones.

### 5.4 Claves del Data Binding en el .riv (implementado en la fase R3, F51)
Fuente [OK, código]: cabeceras `_base.hpp` de rive-runtime 47d1cd54 (2026-10-17), en `include/rive/generated/viewmodel/`, `data_bind/` y `animation/`. Las claves son `typeKey` de la clase y, entre paréntesis, la clave de cada propiedad. Cómo se usan en la práctica, en §5.7.

| Pieza | Clases (typeKey) y propiedades |
|---|---|
| View Model | `ViewModelComponent` 429 (`name` 557) > `ViewModel` 435 (`viewModelType` 981) |
| Propiedades | `ViewModelProperty` 430 (`symbolTypeValue` 875, `componentProps` 957). Subclases sin campos propios: `ViewModelPropertyNumber` 431, `ViewModelPropertyString` 443, `ViewModelPropertyBoolean` 448, `ViewModelPropertyColor` 440, `ViewModelPropertyTrigger` 502, `ViewModelPropertyList` 434. `ViewModelPropertyEnum` 509 > `ViewModelPropertyEnumCustom` 439 (`enumId` 574) y `ViewModelPropertyEnumSystem` 511 (`enumType` 708). `ViewModelPropertyViewModel` 436 (`viewModelReferenceId` 565) |
| Enums | `DataEnum` 510 > `DataEnumCustom` 438 (`name` 572), `DataEnumSystem` 512 (`enumType` 709). Valores: `DataEnumValue` 445 (`key` 578, `value` 579) |
| Instancias | `ViewModelInstance` 437 (`viewModelId` 566). Valores: `ViewModelInstanceValue` 428 (`viewModelPropertyId` 554) > `ViewModelInstanceBoolean` 449 (`propertyValue` 593), `ViewModelInstanceNumber` 442 (575), `ViewModelInstanceString` 433 (561), `ViewModelInstanceEnum` 432 (560), `ViewModelInstanceColor` 426 (555), `ViewModelInstanceTrigger` 501 (`propertyValue` 687, `fire` 1016), `ViewModelInstanceViewModel` 444 (577), `ViewModelInstanceList` 441 (`listSource` 966) y `ViewModelInstanceListItem` 427 (`viewModelId` 549, `viewModelInstanceId` 550) |
| Asignación | `Artboard.viewModelId` 583. `StateMachineListenerSingle.viewModelPathIds` 868 |
| Enlaces | `DataBind` 446 (`propertyKey` 586, `flags` 587, `converterId` 660) > `DataBindContext` 447 (`sourcePathIds` 588). `DataBindPath` 643 (`path` 920, `isRelative` 921) |
| Bindable | `BindableProperty` 9 > `BindablePropertyBoolean` 472 (`propertyValue` 634), `BindablePropertyString` 471 (635), `BindablePropertyNumber` 473 (636), `BindablePropertyEnum` 474 (637), `BindablePropertyColor` 475 (638), `BindablePropertyInteger` 567 (686) > `BindablePropertyTrigger` 503, `BindablePropertyList` 590 (835), `BindablePropertyId` 596 (823) |
| Condiciones | `TransitionViewModelCondition` 482 (`opValue` 650). Comparadores: `TransitionComparator` 477 > `TransitionPropertyComparator` 478 > `TransitionPropertyViewModelComparator` 479. Valores: `TransitionValueComparator` 480 > `TransitionValueBooleanComparator` 481 (`value` 647), `TransitionValueNumberComparator` 484 (652), `TransitionValueStringComparator` 486 (654), `TransitionValueColorComparator` 483 (651), `TransitionValueTriggerComparator` 505 (689), `TransitionValueIdComparator` 601 (653) > `TransitionValueEnumComparator` 485 |
| Listener | `ListenerAction` 125 (`flags` 980) > `ListenerViewModelChange` 487 (`inputValue` 453, `inputValueIndex` 454) |

### 5.5 Exportador .riv completo, fase R1: geometría y pintura (F48)
Fuentes [OK, código]: rive-runtime 47d1cd54 (`src/shapes/*.cpp`, `include/rive/generated/shapes/**`) y el runtime publicado 2.45.0. Cada decisión se contrastó en Chrome con `pnpm check:riv` (ver más abajo cómo).
- Estructura del exportador: `src/export/riv/serialize.ts` (orquesta), `shapes.ts` (Shape, trazados, Fill, Stroke, degradados, Trim Path), `animation.ts` (pistas), `stateMachine.ts` y `context.ts` (ids como índices).
- Geometría: `Rectangle` con `cornerRadius` enlazado, `Ellipse`, `Polygon` (ancho = alto = 2 × radio, origen 0.5) y `Star` (`innerRadius` es la **proporción** radio interior / radio exterior, no un radio). Los vértices de Polygon y Star arrancan arriba (-90°) igual que en animador. La pluma exporta un `PointsPath` por trazado (`isClosed`): vértice sin tangentes = `StraightVertex`; con tangentes = `CubicDetachedVertex` con rotación (atan2) y distancia por lado, porque Rive guarda las tangentes en polares y no en cartesianas.
- Origen: ni Shape ni Node tienen origen en Rive. El de animador se resta en la posición (`x`, `y`) de cada trazado (un `Node` interior en los grupos) y también en los puntos de los degradados, que viven en el espacio de la forma.
- Pintura: un `Fill` y un `Stroke` por forma, siempre (`isVisible` marca si están activos; así hay dónde animar el color). Un trazo con grosor 0 se exporta invisible (comprobado con una mutación: con `isVisible` activo y `thickness` 0 el runtime tampoco pinta nada, así que es solo por claridad). Cap y join: butt/round/square = 0/1/2, miter/round/bevel = 0/1/2. Degradado lineal = `LinearGradient` (start/end), radial = `RadialGradient` (centro y un **punto del borde**: end = centro + radio), con `GradientStop` hijos (`position` 0..1, color ARGB). El modelo solo admite un relleno y un trazo por forma: no hay "varios fills/strokes" que exportar.
- Trim Path: `TrimPath` cuelga del Fill y del Stroke activos (Rive recorta también rellenos y los cierra, como hace Canvas con un relleno abierto). Solo se crea si recorta o si una animación mueve start, end u offset. `modeValue`: sequential 1, synchronized 2. El offset es una fracción de vuelta, como en animador. El motor recorta start y end a 0..1 antes de usarlos y Rive no: el exportador los recorta (con aviso si una key se sale).
- Visibilidad: `Drawable.drawableFlags` bit 0 (Hidden) en cada forma oculta o dentro de un grupo oculto (un Node no tiene visibilidad propia).
- Pistas: x, y, scaleX, scaleY, rotation (grados -> radianes), opacity sobre el Shape/Node; fillColor y strokeColor sobre el `SolidColor` de cada pintura; trimStart/End/Offset sobre cada `TrimPath` (una `KeyedObject` por TrimPath). El motor no anima color sobre degradados ni stops ni geometría, así que no hay pistas que exportar de eso; una pista de color sobre un degradado se omite con aviso.
- Cómo se comprueba (`scripts/check-riv.mjs` + `scripts/riv/`): `build-scenes.ts` exporta cada escena y calcula con el motor, a varios tiempos, la pose y la matriz de mundo de cada nodo; `run-scenes.mjs` carga el .riv en el runtime oficial, avanza la animación, compara `artboard.node(nombre).worldTransform()` con la matriz del motor y pinta el artboard del runtime y la pose del motor con nuestro `drawArtboard` (los dos canvas por software, en el mismo Chrome) contando los píxeles que difieren más de 40/255. Con `RIV_EVIDENCE=1` deja en `evidence/riv-<escena>.png` la hoja motor | runtime | diferencia. Trampa: un canvas de GPU antialiasea distinto del de software y Chrome cambia de uno a otro tras las primeras lecturas, así que el del runtime se crea con `willReadFrequently` antes de `makeRenderer`.
- Diferencias observadas con el runtime: ninguna visible más allá del antialiasing (máx. canal 37/255, 0,000 % de píxeles sobre el umbral; Rive redondea esquinas con su curva "ideal" y animador con la constante 0,5519).

### 5.6 Exportador .riv completo, fase R2: State Machine (F49)
Fuentes [OK, código]: rive-runtime 47d1cd54 (`src/animation/state_machine_instance.cpp`, `linear_animation_instance.cpp`, `state_transition.cpp`, `src/shapes/shape.cpp`, `src/math/hit_test.cpp`) y el runtime publicado 2.45.0. Las escenas `bucles`, `sm-capas`, `sm-condiciones`, `sm-transiciones`, `sm-listeners`, `sm-estados` y `sm-aciertos` de `scripts/riv/` comparan motor y runtime paso a paso (pose, matrices de mundo, inputs y último estado informado).
- Lo que ya se exportaba (F26) se confirma con el runtime: varias layers (la de abajo gana), Any State, Exit, estado de animación vacío, inputs Boolean/Number/Trigger con su valor por defecto, los seis operadores de Number, Boolean ==/!= (`== false` es notEqual), Trigger, condiciones AND, prioridad por orden de lista, duración y exit time en ms y en %, Allow Exit During Transition, curvas cúbicas, velocidad del estado (también negativa), los cinco eventos de listener con las cuatro acciones de Input Change y varias acciones en un listener, y One-Shot / Loop / Ping-Pong con Work Area y velocidad negativa.
- Tres diferencias entre el motor y el runtime que la comparación sacó a la luz (corregido el motor, que es el que se equivocaba):
  - **Velocidad negativa**: `LinearAnimationInstance` arranca en el último fotograma del tramo si la velocidad efectiva (la de la animación por la del estado) es negativa, y en bucle hacia atrás vale (inicio, final] en vez de [inicio, final). `frameAtTime(animation, seconds, speedMultiplier)` lo imita, también para Ping-Pong y Work Area.
  - **Orden de apply**: `StateMachineLayerInstance::advance` aplica el estado actual *antes* de buscar transiciones y otra vez tras cada cambio. Un One Shot que llega al final y sale a Exit en el mismo advance deja su último fotograma (el motor se quedaba en el anterior). El motor aplica por layer, en ese orden.
  - **Hit-testing**: Rive no mira el trazo ni la visibilidad. Una forma acierta si el punto cae en la caja de los puntos de control del trazado y algún centro de píxel de una ventana de 4 × 4 (`round(p ± 2)`, `HitDrawable::hitRadius`) está en el relleno (nonzero). Así una forma oculta o con opacidad 0 también se pulsa, la mitad exterior de un trazo grueso no cuenta y una línea abierta (sin área) no se puede pulsar. `hitTestNode` hace ahora lo mismo.
- Lo que el runtime no puede hacer igual:
  - **Hold en una transición**: `StateTransition.interpolationType` se ignora en el runtime (solo cuenta `interpolatorId`; comprobado con una escena temporal: el runtime mezcla en lineal a media mezcla donde el motor retenía). **Decisión de Iván**: el Inspector de transiciones solo ofrece lo que Rive entiende (Linear y curvas cúbicas; `TRANSITION_EASING_PRESETS`). Los archivos antiguos con Hold en una transición pasan a Linear al abrirlos, con un aviso (`parseProjectWithNotes`). Las keys de animación sí conservan Hold.
  - `duration` y `exitTime` son uint: los valores fraccionarios se redondean con aviso.
- **Decisiones de Iván tras revisar R1 y R2**:
  - La paridad con Rive del hit-test de los listeners se acepta tal cual: una forma oculta o con opacidad 0 responde y el trazo no cuenta. No se avisa de ello.
  - Un Loop con velocidad negativa empieza en el último fotograma también en el Timeline del editor (usa el mismo `frameAtTime`).
- Cuidado al escribir escenas: Rive cuenta el tiempo en float32 y el motor en double, así que un instante exactamente en el límite (una mezcla de 3 pasos de 1/3, un exit time de 150 ms con tres pasos de 50 ms, un bucle que da la vuelta justo en un paso) se resuelve distinto con un solo paso de diferencia. Las escenas evitan esos límites.
- No hay en el modelo (y por tanto no se exporta): Pause Source When Exiting, Randomize Exit, Disable, 1D y Direct Blend, acciones de estado y de transición, listeners Drag, Focus, teclado, ni Opaque Target.

### 5.7 Exportador .riv, fase R3: Data Binding (F51)
Fuentes [OK, código]: `src/file.cpp` (orden de importación y ids), `src/animation/transition_viewmodel_condition.cpp`, `listener_viewmodel_change.cpp`, `src/data_bind/*`, `src/viewmodel/*` y los importadores de rive-runtime 47d1cd54, contrastado con 2.45.0 en las escenas `vm-condiciones`, `vm-acciones`, `vm-triggers`, `vm-instancias`, `vm-ajenas` y `boton-tutorial` de `scripts/riv/` (pose, matrices, píxeles, estado y valores del View Model contra nuestro motor) y en la medida en píxeles del botón del tutorial exportado (`scripts/riv/run-tutorial.mjs`).
- Orden de los objetos (el importador resuelve por la pila de importadores, no por ids):
  - Archivo, entre el Backboard y los artboards: `DataConverterBooleanNegate` (solo si hay alguna acción de alternar), `DataEnumCustom` con sus `DataEnumValue` (uno por propiedad Enum; el modelo guarda las opciones dentro de la propiedad), cada `ViewModel` con sus propiedades y luego las `ViewModelInstance` con un valor por propiedad. `ViewModelInstance.viewModelId` es el índice del View Model y `viewModelPropertyId`, el de la propiedad.
  - La primera instancia de un View Model es la "por defecto" del runtime (`ViewModel::defaultInstance`), así que la que el artboard tiene activa va primera (comprobado: con el orden del documento, `vm-instancias` falla). `Artboard.viewModelId` es el índice del View Model.
  - Una condición: `TransitionViewModelCondition` (op), `BindablePropertyX`, `DataBindContext` hacia el objetivo (flags 0, `propertyKey` = la de `propertyValue` del bindable, `sourcePathIds` = varuints [índice del View Model, índice de la propiedad]), `TransitionPropertyViewModelComparator` y el comparador de la derecha: `TransitionValueBoolean/Number/String/EnumComparator` (el Enum, por índice de opción) o `TransitionSelfComparator` para un Trigger. El DataBind apunta al último objeto que no es DataBind (`lastBindableObject`), por eso va pegado a su bindable.
  - Un View Model Change: `BindablePropertyX` con el valor, `DataBindContext` hacia el origen (flags 1) y `ListenerViewModelChange`, después de su `StateMachineListenerSingle`. Disparar un Trigger es la misma forma con `BindablePropertyTrigger`.
  - Alternar un Boolean (el motor lo tiene, Rive no tiene un campo para ello): el bindable lleva dos enlaces, uno hacia el objetivo que copia el valor de la propiedad y otro hacia el origen con `DataConverterBooleanNegate` (`converterId` 0). Comprobado en el runtime con una propiedad que alterna a cada clic.
- Estos objetos no son componentes: no ocupan ids del artboard, así que no se desplazan los de las formas ni los de los interpoladores.
- Triggers: en el runtime son un contador uint (`ViewModelInstanceTrigger.propertyValue`, que arranca en 0); cada layer anota qué cuenta ha gastado. Comprobado igual que el motor: varias layers ven el mismo disparo a la vez, dos disparos en un frame son uno y uno que nadie escucha se pierde al acabar el advance. La API web solo deja disparar (`trigger()`), no leer el contador.
- El runtime exige enlazar una instancia (`artboard.bindViewModelInstance(instance)` y `machine.bindViewModelInstance(instance)`, lo que hace `autoBind` en rive-react): sin enlazarla el botón del tutorial no hace hover (medido: 240 px y negro). El motor lo hace solo con la instancia activa del artboard.
- Qué se omite con aviso: una condición o una acción sobre una propiedad que no es del View Model del artboard (omite la transición entera, porque sin la condición saltaría siempre, o solo la acción); alternar una propiedad que no es Boolean.
- Sin implementar porque el modelo no lo tiene: DataBind de propiedades de elementos (clic derecho > Data Bind), conversores, propiedades Color, List, Image, Artboard y View Model anidado, Listen to View Model Change.
- Una diferencia de tiempo del motor que salió de comparar los Triggers (corregida): al cambiar de estado, Rive avanza el estado nuevo con el tiempo que le sobró al viejo en ese advance (`m_spilledTime`: One Shot que pasa del final, Loop o Ping-Pong que dan la vuelta; en Ping-Pong sin dividir por la velocidad de la animación) y el nuevo lo multiplica por su velocidad. El motor ya no regala ni pierde ese tiempo. Salir de Entry no suma nada porque Entry no derrama.

### 5.8 Exportador .riv, fase R4: texto (F53) y cierre R5
Fuentes [OK, código]: `src/text/*.cpp`, `line_breaker.cpp` (`GlyphLine::ComputeLineSpacing`), `include/rive/generated/text/*`, `src/importers/backboard_importer.cpp` y los assets de rive-runtime 47d1cd54, contrastado con 2.45.0 en las escenas `texto`, `texto-casos`, `texto-run`, `texto-fuente`, `sm-texto-listener` y `boton-tutorial`.
- Estructura: un `Text` por texto (sizing: Auto = `autoWidth` 0, Fixed = `autoHeight` 1 con `width`; align left 0, right 1, center 2), con un `TextStylePaint` hijo (fontSize, lineHeight (-1 = Auto), letterSpacing, fontAssetId) que lleva el `Fill` y el `Stroke` del texto (sólidos o degradados, y son los que animan fillColor y strokeColor), y un `TextValueRun` (texto y `styleId`). Un Text no tiene origen: con origen, un `Node` lleva la transformación y el texto va desplazado dentro. Un texto oculto lleva el flag Hidden.
- Fuente: `FontAsset` + `FileAssetContents` a nivel de archivo, uno por fuente distinta usada (incluida o embebida en el documento); `fontAssetId` es la posición del asset entre los assets del archivo. El runtime lee las fuentes con HarfBuzz, que no entiende WOFF: las fuentes que trae animador son .woff y se convierten a .ttf al exportar (`font.ts`: se descomprimen las tablas y se recompone el contenedor). Las fuentes embebidas del documento (.ttf, .otf, .woff) siguen el mismo camino. Licencia: Inter y Space Grotesk son OFL y el archivo exportado las lleva tal cual.
- Run con nombre: el `TextValueRun` se llama como el nodo de texto (`Text` por defecto). `artboard.textRun(nombre).text = valor` en el runtime web y `setTextRunValue(nombre, valor)` en rive-react-native cambian el contenido; el texto se vuelve a ajustar y centrar (escena `texto-run`: más largo y con párrafos, vacío, con acentos). Los nombres de run se buscan por nombre: conviene que no se repitan.
- Diferencias que salieron al comparar con HarfBuzz (corregidas en el motor, que era el que se apartaba de Rive):
  - **Primera línea base**: `GlyphLine::ComputeLineSpacing` pone la primera línea base en el ascenso de la fuente aunque el interlineado sea propio; el interlineado solo separa unas líneas de otras. Antes el motor repartía el interlineado a partes iguales arriba y abajo y sumaba el `lineGap` de la fuente en Auto (Rive no lo suma; en Inter y Space Grotesk vale 0).
  - **Espacios finales**: en un párrafo (antes de un salto de línea o al final del texto) cuentan en el ancho de la línea para centrar y alinear a la derecha; los que quedan al partir una línea por ajuste, no.
- Lo que sigue difiriendo (por eso `texto-casos` admite 0,05 % de píxeles distintos en vez del 0,01 % general, con 0,018 % medido): animador no hace shaping (un glifo por carácter) y HarfBuzz aplica el kerning y las alternativas contextuales de la fuente en algún par suelto (por ejemplo en `AVATAR` o `$9,99`). No se ven a simple vista.
- Hit-test de un texto como target de un listener: coincide con la caja del texto (`sm-texto-listener`: acierta en los huecos entre letras y falla por encima y por debajo de la caja).
- No se exporta porque el modelo no lo tiene: un estilo por runs (varios runs con estilos distintos en un texto), modificadores de texto, desbordamiento, texto en bucle desde View Model, texto de derecha a izquierda ni emojis en color.

#### Cierre (R5)
- `File > Export .riv` ya no es beta. Los avisos que quedan son los de lo que de verdad se omite o se aproxima: keys entre fotogramas (se redondean), start y end del Trim Path fuera de 0..1 (se recortan), color de un degradado animado, Trim Path animado sin relleno ni trazo, duración o exit time fraccionarios, listener sin target exportado, condición o acción sobre una propiedad de otro View Model y alternar una propiedad que no es Boolean. La nota de enlazar el View Model (autoBind) se da aparte, como información.
- README: sección "Usar el .riv en una app" (rive-react-native: autoBind, propiedades del View Model, inputs y texto).

### 5.9 Esquinas redondeadas en polígonos, estrellas y trazados (F56)
Fuentes [OK, código]: `Path::buildPath`, `Path::computeIdealControlPointDistance`, `src/shapes/polygon.cpp`, `star.cpp` y `include/rive/generated/shapes/` de rive-runtime 47d1cd54; verificado contra 2.45.0 con la escena `esquinas` de `scripts/riv/` (0,000 % de píxeles distintos, a tres tiempos).
- Modelo: `polygon.cornerRadius` y `star.cornerRadius` (opcionales, 0 = esquinas vivas; `Polygon.cornerRadius` 126 en Rive, que Star hereda) y `BezierPath.radii` (un radio por vértice; `StraightVertex.radius` 26). Es estático, como el radio del rectángulo: ninguno de los dos es animable.
- Algoritmo de Rive (`roundCorners` en `src/geometry/shapes.ts`): solo se redondea un vértice **recto** (sin tangentes) y, en un trazado abierto, no los extremos. Esto último es regla de animador: el runtime de Rive (`Path::buildPath`) redondea los extremos como si el trazado estuviera cerrado, sin mirar `isClosed`; el exportador escribe radio 0 en los extremos para que el .riv se vea igual que el motor y el Lottie. El radio se recorta a la mitad de cada lado, medido hasta el vecino o, si el vecino es curvo, hasta su punto de control (siempre sobre la posición original del vecino, aunque este también se redondee). La esquina pasa a dos puntos a ese radio del vértice, unidos por una curva cuyos controles están a `radio - ideal` del vértice sobre cada lado, con `ideal = min(radio, 4/3 · tan(ángulo/4) · radio · (ángulo < 90º ? 1 + cos : 2 - sen))` (a 90º, 0,5523 · radio, la constante del círculo). No se admiten radios negativos (Rive los usa para esquinas cóncavas). El rectángulo conserva su código (curva de 0,5519), que coincide con el de Rive salvo en el antialiasing.
- Dónde se aplica: `geometryToPaths` (Stage, hit-test, trim, Lottie) y el .riv, que escribe el radio con la propiedad nativa (`Polygon.cornerRadius`, `Star.cornerRadius`, `StraightVertex.radius`) y deja que Rive redondee.
- Lottie: se **hornea** la geometría redondeada como trazado (`sh`). Medido con `lottie.verify.test.ts`: el modificador Round Corners (`rd`) de lottie-web se aparta de la esquina de Rive 0,15 px (triángulo, r 14), 0,42 (triángulo, r 40 que no cabe), 0,62 (estrella, r 6), 1,20 (hexágono, r 10) y 1,79 px (estrella, r 20 que no cabe); solo coincide a 90º. Los trazados horneados coinciden con el motor a menos de 0,01 px.
- Inspector: campo **Corner** en polígonos y estrellas; en un trazado, el selector **Vertex** y el radio de ese vértice (desactivado si es curvo o un extremo abierto) y el botón **All**. El selector **Vertex** va con el vértice seleccionado en Edit Vertices (§5.13), en los dos sentidos.

### 5.10 Imágenes: Image, ImageAsset y su hit-test (F60)
Fuentes [OK, código]: `include/rive/generated/shapes/image_base.hpp`, `assets/image_asset_base.hpp`, `assets/drawable_asset_base.hpp`, `assets/file_asset_base.hpp`, `src/shapes/image.cpp`, `src/importers/file_asset_importer.cpp`, `src/importers/backboard_importer.cpp` y `src/assets/file_asset_referencer.cpp` de rive-runtime 47d1cd54; verificado contra 2.45.0 con las escenas `imagen-basica`, `imagen-alfa-parcial` e `imagen-en-grupo` de `scripts/riv/` y con `scripts/check-imagenes.mjs`.
- Modelo: un nodo `image` (`ImageNode`: `assetId`, `width` y `height` del bitmap, y el mismo `transform` que una forma) y los bytes en `AnimDocument.images` (`ImageAsset`: id, nombre, formato png/jpeg/webp, tamaño y el archivo **tal cual en base64**). El campo `images` es opcional: los documentos antiguos abren igual y los que no tienen imágenes no lo escriben. Varias capas comparten un asset (importar el mismo archivo otra vez, Insertar en Assets o duplicar no repiten los bytes). El tamaño del nodo es el del bitmap y el tamaño en pantalla sale de Scale, como en Rive (`Image` no tiene ancho ni alto propios).
- Formato del asset (decisión): el archivo original sin recodificar, en base64 dentro del `.anim.json`. Pesa un 33 % más que el archivo (por el base64) pero no pierde nada, el `.riv` y el Lottie lo llevan idéntico y no hace falta ningún códec propio. Medido con los PNG de prueba: 4 KB y 2 KB en el `.anim.json`. Se avisa de un archivo de más de 1 MB (pesa en cada copia del autoguardado). El store no copia los bytes en cada paso de un arrastre: el array de assets se comparte entre los estados del historial.
- Origen: Rive dibuja el bitmap con su esquina superior izquierda en `(-ancho × originX, -alto × originY)` respecto al nodo (`Image::draw`) con `originX/originY` por defecto 0,5 (centro). El origen de animador (en píxeles del bitmap) es el mismo punto, así que el exportador solo divide por el tamaño. Una imagen importada nace con el origen en el centro y colocada con el centro en el punto del drop (o en el del artboard).
- Hit-test (decisión): **Rive no mira el alfa**. `Image::hitTest` solo comprueba el rectángulo del bitmap (`HitTester::addRect(AABB(0, 0, ancho, alto))`, y deja un `TODO` para el mesh). Por eso hay dos reglas: para el runtime y para los listeners de la State Machine, donde animador copia a Rive, la imagen responde en toda su caja (`hitTestNode`); en el Stage del editor, para elegir lo que se ve (F60 lo pide así, y el clic sobre el hueco entre las piezas de un personaje tiene que seleccionar lo de detrás), se mira el alfa del píxel (>= 10 de 255, con una ventana de ±1 px de pantalla para poder pulsar un trazo fino; `hitImagePixels`). Mientras el bitmap no está decodificado, vale la caja. El marquee usa la caja, como con cualquier forma.
- `.riv`: un `ImageAsset` (`name`, `assetId`, `width`, `height`) seguido de su `FileAssetContents` con el archivo, a nivel de archivo y detrás de las fuentes. `Image.assetId` es **la posición del asset entre todos los assets del archivo**, no entre los de imagen (`BackboardImporter` resuelve por el orden de lectura: `m_FileAssets[index]`), así que las imágenes se numeran a partir del número de fuentes. Solo se embeben los assets que alguna capa usa, y una imagen usada dos veces lleva un solo asset. `Image` lleva `x`, `y`, `rotation`, `scaleX`, `scaleY`, `opacity` y `drawableFlags` (Hidden) como un `Node`, así que las pistas existentes (x, y, escala, giro y opacidad) se aplican tal cual.
- Medido en el runtime oficial (`check-riv`, tolerancia 0,01 % de píxeles): las tres escenas dan 0,000 % de píxeles distintos (máx. canal 10 en `imagen-en-grupo`, 1 en `imagen-alfa-parcial`, 0 en `imagen-basica`) con el borde antialiasado del círculo, un anillo semitransparente, un degradado de alfa, giro, escala no uniforme y opacidad del nodo por la del bitmap. Las matrices de mundo coinciden (error 1e-7).
- Lottie: capa de imagen (`ty` 2) con `refId` al asset `{ id, w, h, u: '', p: 'data:image/png;base64,...', e: 1 }`; un asset por imagen distinta. En Lottie una imagen no puede estar dentro de una capa de formas, así que el árbol se parte por orden de pintado: los tramos de formas siguen yendo en una capa de formas con grupos anidados (como antes; un artboard sin imágenes da el mismo JSON de siempre) y cada imagen es su capa. Una imagen en la raíz lleva sus keys y curvas directamente (posición, ancla = origen, escala, giro y opacidad de la capa); si lleva un grupo por encima, o su x/y o escala X/Y no se pueden emparejar, se **hornea** la matriz de mundo fotograma a fotograma, con más muestras por fotograma (1/2, 1/4 o 1/8) si la interpolación lineal se aparta más de 0,02 px (un giro rápido). Un grupo con formas e imágenes mezcladas se reparte entre varias capas y cada tramo de formas lleva su copia de la transformación del grupo. Aviso: una imagen dentro de un grupo con escala no uniforme y giro (matriz con inclinación) pierde la inclinación en Lottie.
- Medido en lottie-web (canvas) con `check-imagenes.mjs`: 0,000 % de píxeles distintos de 330 mil (máx. canal 11 en el frame 0, 2 después). Los tests `lottie.images.test.ts` comparan matriz y opacidad de la capa con el motor (SVG de lottie-web en jsdom) y la ventana Test Lottie compara las imágenes animadas como cualquier otra capa.
- Coste de una imagen grande y errores (revisión de F60), medido en Chrome 155 headless con `node scripts\measure-imagenes.mjs` (PNG de 4096 × 4096 con alfa, 13,4 MB, JSON de 17,9 MB):

  | Medida | Antes | Después |
  |---|---|---|
  | Importar (base64 + alta en el documento), hilo principal | 392 ms | 24 ms |
  | Decodificación completa hasta poder pintar y seleccionar | 803 ms | 420 ms (en franjas) |
  | Bloqueo máximo del hilo principal durante la importación | 418 ms (tareas largas de 409 y 115 ms) | 47 ms (sin tareas largas) |
  | Memoria de la máscara del hit-test | 16 MB (1 byte de alfa por píxel) | 2 MB (1 bit por píxel) |
  | Canvas temporal para leer el alfa | 4096 × 4096 (64 MB de RGBA de golpe) | 4096 × 256 (4 MB por franja) |
  | Heap de JS tras importar | 32 a 159 MB | 32 a 116 MB |
  | Serializar el proyecto | 21 ms | 15 ms |
  | Autoguardado de 17,9 MB | localStorage rechaza (~5 MB): un aviso genérico y nada guardado | IndexedDB (su entrada del historial): 115 ms, recargar lo recupera (60 ms) |
  | PNG de 1024 × 1024 (1,2 MB) | importar 38 ms, bloqueo 60 ms, máscara 1 MB | importar 4 ms, bloqueo 25 ms, máscara 0,13 MB |

- Por qué una máscara de bits y no una a menor resolución: el hit-test mira una ventana de ±1 px de pantalla del bitmap a resolución completa. Una máscara reducida (máximo por bloques) devolvería falsos positivos de hasta `factor - 1` px del bitmap, que con zoom alto son muchos px de pantalla. El hit-test solo necesita saber si `alfa >= 10`, así que un bit por píxel da exactamente el mismo resultado con 1/8 de memoria; el script compara la máscara con `getImageData` completo píxel a píxel (0 diferencias) y `hitTest.test.ts` compara el hit-test con el alfa completo en cada punto a varios zoom.
- Decodificar no bloquea el hilo: `createImageBitmap` ya decodifica fuera del hilo principal; lo que bloqueaba era leer el alfa (un `getImageData` entero y un bucle de 16,7 millones de píxeles). Ahora se lee por franjas de ~1 Mpx cediendo el hilo entre una y otra, y no hace falta un worker (que además complicaría el bundle de los checks). Los `ImageBitmap` se cierran al cambiar de documento y al quitar un asset (deshacer un import deja el bitmap hasta el próximo cambio de documento).
- Autoguardado (decisión): historial de copias en IndexedDB, una entrada por sesión y documento, en vez de una copia vigente en localStorage. La primera versión tenía una sola copia y cada regla para borrar o sustituir "la otra" dejaba algún orden de eventos (lectura colgada, abrir, deshacer, dos pestañas, cambio de almacén) que perdía datos; ahora el autoguardado solo escribe en su propia entrada y las copias solo desaparecen por poda de lo ya visto o por borrado explícito en File > Recuperar. localStorage guarda unos 5 MB por origen: solo es el respaldo cuando IndexedDB falla o no existe (una clave por entrada, migrada y verificada en el siguiente arranque sano). Al arrancar se restaura la copia no trivial más reciente de una sesión que veía el historial, y se avisa de las no vistas (marca por id). Detalles de la poda (10 copias, 7 días, 200 MB) en el README. El arranque es asíncrono (top-level await en `useEditor.ts`).
- Imagen dañada: `inspectImageAsset` (importers/imageFile.ts) comprueba base64 completo, cabecera de PNG/JPEG/WebP legible y que formato y tamaño del asset coincidan con los bytes; el veredicto se guarda por asset. Al abrir, un asset dañado no rechaza el archivo: se avisa en las notas y se marca. Si el navegador no puede decodificar un asset con cabecera buena (cuerpo truncado), se marca dañado y se avisa una vez. Exportar con una dañada en uso se **bloquea** (no se omite): el archivo exportado no coincidiría con lo que se ve y el aviso es fácil de pasar por alto, mientras que quitar la capa dañada es un paso.
- Lo que no hay todavía: recorte (F66), mesh (F62; `ImageNode` queda con sitio para él: el mesh será un campo del nodo y `RenderItem` ya distingue imágenes de formas), propiedades de imagen en View Model (F54) ni los modos `fit`/`alignment`/`samplerFilter`, que solo importan dentro de un layout (animador no tiene layouts); se escriben sus valores por defecto.

### 5.11 Pointer Move, Align Target y Distance Constraint: ojos que siguen al ratón (F73)
Fuentes [OK, código]: `src/animation/listener_align_target.cpp`, `src/listener_group.cpp`, `src/animation/listener_action.cpp`, `src/constraints/distance_constraint.cpp`, `constraint.cpp`, `targeted_constraint.cpp` y `src/transform_component.cpp` de rive-runtime 47d1cd54; `defs.generated.ts` se regeneró con `scripts/gen-riv-defs.mjs` (añadidas `ListenerAlignTarget` 126, `DistanceConstraint` 82 y sus antepasados `Constraint` 79 y `TargetedConstraint` 80). Todo lo de abajo se verificó contra el runtime web 2.45.0 con `pnpm check:ojos`.
- **Pointer Move** (`ListenerType` 4): se dispara en cada movimiento del puntero **dentro** de la zona de impacto del target (no fuera), sin necesitar un listener de Enter. El hit-test es el de siempre (§5.6). Una forma encima del target no lo tapa (solo lo haría un Opaque Target, que animador no tiene). En el editor y en Play SM llega por el mismo `StateMachineInstance.pointer('move', punto)` que ya usaba el Stage.
- **El artboard como target** (sin confirmar en el informe previo, confirmado): el runtime 2.45.0 lo admite (`StateMachineListener.targetId` = 0, el objeto del artboard), con todo el rectángulo del artboard como zona y nada fuera de él. En el modelo, `listener.targetId === artboard.id`; el exportador escribe 0. No hace falta un rectángulo transparente que cubra el artboard, aunque también funciona (un rectángulo con relleno de alfa 0 acierta, y las formas que tenga encima no lo tapan); el gato usa el artboard.
- **Align Target** (`ListenerAlignTarget`: `targetId` y `preserveOffset`): lleva el target (cualquier Node: grupo, forma, imagen) al puntero en el **espacio de su padre**: `x, y = inversa(mundo del padre) × puntero`. El mundo del padre es el que ve el runtime en ese momento (con sus restricciones), y el hit-test del evento se hace con la pose de antes de moverlo. Con `preserveOffset`, `x += local(actual) - local(anterior)`; la posición anterior es **por listener** (`ListenerGroup`), se actualiza en cada evento que ve y se reinicia a la actual cuando el puntero entra en la zona (para que no haya saltos). Comprobado en el runtime con un padre girado, escalado y con origen, y con `preserveOffset` en una secuencia de 6 movimientos (diferencia 0).
- **Flags de `ListenerAction`** (sin confirmar, confirmado): no se escriben. `flags` 0 significa que la acción cuelga del listener (bit 0 = ocurrencia en acciones de layer; bits 1 y 2 = padre: 0 listener, 1 transición, 2 estado). El importador asigna la acción al último `StateMachineListenerSingle`, así que va justo detrás de su listener. El runtime 2.45.0 la acepta sin la propiedad.
- **Distance Constraint** (`DistanceConstraint`: `distance`, `modeValue` 0 Closer, 1 Further, 2 Exact; `strength` heredada de `Constraint`): trabaja en **mundo**, después de componer `mundo del padre × local` (`updateWorldTransform` y luego `updateConstraints`, en el orden en que se añadieron); los hijos se componen con el mundo ya restringido y el target se actualiza antes (`buildDependencies`). Con `d` = distancia entre la translación de mundo del nodo y la del target: Closer solo actúa si `d >= distance`, Further si `d <= distance`, Exact siempre; no hace nada con `d < 0,001`; la posición pasa a `target + (nodo - target) × distance / d`, mezclada con la actual por `strength`. La "translación de mundo" de Rive es la imagen del **origen** del nodo: el origen de animador no existe en Rive (el exportador desplaza la geometría), así que la distancia es entre posiciones (x, y), no entre cajas. El motor lo calcula en `src/geometry/constraints.ts` y lo usan el dibujo, el hit-test y todas las matrices de mundo (`render/scene.ts`); comprobado a 3e-5 px del runtime con orígenes, giro y escala en ojos, pupilas y centros. Los ciclos (A restringido a B y B a A, o un padre a un descendiente suyo) los rechaza Rive: imprime `Dependency cycle!` y deja los nodos del ciclo en la identidad. El motor ignora la restricción que cierra el ciclo (`closesCycle`), el exportador omite esa misma con un aviso (`cyclicConstraintIds`), Lottie avisa también, el Inspector no ofrece como target nada que lo cierre (`wouldCloseCycle`) y un documento importado con un ciclo abre y se ve como el motor. Comprobado con `check:ojos` (B5): matrices iguales y consola limpia. Las matrices con restricciones se cachean por artboard (`WeakMap`, un artboard no cambia entre commits): con 2040 nodos y una restricción, 12,16 ms por frame sin caché y 1,08 con ella.
- **Orden en el .riv** (sin confirmar, confirmado en una de sus formas): la restricción es un componente del artboard con `parentId` = el nodo que restringe y `targetId` = el nodo objetivo (ambos índices de componente). Animador las escribe **detrás de todos los nodos** y antes de los interpoladores, animaciones y máquinas, en el orden del modelo; así los dos índices existen siempre. No se probó escribirlas delante de su nodo.
- **Modelo**: `NodeBase.constraints?: Constraint[]` (hoy solo `DistanceConstraint`: id, target, distance, mode, strength; la lista deja sitio a los demás de F65), `AlignTargetAction` en las acciones del listener y `'pointerMove'` entre los eventos. Borrar un nodo deja sin target a las restricciones y acciones que lo apuntaban; duplicar un grupo lleva las restricciones al target de la copia si está dentro de lo copiado. Inspector: sección **Constraints** (+ Distance, Target, Distance, Closer/Further/Exact, Strength) y, en el panel Actions del listener, **+ Align Target** con Target y Preserve offset. La fuerza todavía no es animable (F65).
- **El gato** (`src/examples/gatoOjosExample.ts`, `examples/gato-ojos.anim.json`): técnica elegida, la más simple que funciona en el runtime real. Un listener Pointer Move con el artboard de target, dos acciones Align Target (una por pupila) y, en cada pupila (hija de su ojo), un Distance Constraint Closer de 14 px hacia un nodo vacío en el centro del ojo. Dentro del radio la pupila queda bajo el puntero; fuera, en el borde y hacia él. Por qué no la otra técnica (un nodo "ratón" que sigue el puntero y un Translation Constraint por pupila hacia él): exige un Translation Constraint, que animador no tiene aún (F65), y un nodo más; y con un Distance solo (sin Translation) la pupila no se atrae hacia el nodo, solo se mantiene a distancia. Alineando directamente la pupila, el Distance se limita a recortar el recorrido. Limitación: la pupila sigue al puntero a 1:1 dentro del radio (no hay escala de la distancia del puntero al movimiento de la pupila).
- **Lottie**: no tiene interactividad ni restricciones. `exportWarnings` avisa de los listeners (con Align Target si lo llevan) y de las capas con restricción, y el JSON se exporta sin restringir (se quitan antes de convertir, para que las capas de imagen no horneen una posición restringida).
- Sin implementar: Translation, Rotation, Scale, Transform e IK (F65); Opaque Target; táctil (sin hover, el move solo llega con el dedo pulsado: inferido, no probado).

### 5.11 Bones y Bind sobre trazados (F61)
Fuentes [OK]: rive-runtime público (`src/bones/{bone,root_bone,skin,tendon,weight}.cpp`, `src/shapes/{vertex,cubic_vertex,points_path}.cpp`, commit 47d1cd54 de las defs) y el comportamiento observable del runtime 2.45.0; nada del editor. La interfaz copia el flujo de la doc de Rive (bones.md): herramienta Bone (B), cadena donde cada hueso nuevo es hijo del anterior, solo la raíz tiene X/Y, parenting rígido, Bind y pesos.
- **Formato** (confirmado con `check:riv`): `RootBone` (typeKey 41: `x` 90, `y` 91) para el hueso que no cuelga de otro; `Bone` (40: `length` 89) para los hijos, **sin x ni y** (`Bone::x()` devuelve la longitud del padre e `y()` 0); `rotation`, `scaleX`, `scaleY` y `opacity` heredadas de `TransformComponent`. `Skin` (43) cuelga del `PointsPath` y guarda la **matriz de mundo del trazado al hacer el Bind** (`xx, yx, xy, yy, tx, ty`, que animador escribe siempre aunque coincidan con los defaults 1,0,0,1,0,0); un `Tendon` (44) por hueso, hijo del Skin, con `boneId` (índice del componente) y la **matriz de mundo del hueso al hacer el Bind** (el runtime la invierte); `Weight` (45: `values`, `indices`) por vértice recto y `CubicWeight` (46: además `inValues`, `inIndices`, `outValues`, `outIndices`) por vértice cúbico. Animador escribe los mismos pesos para el vértice y sus dos puntos de control. Los Tendon van detrás de todos los nodos (como las restricciones) para que cada hueso ya tenga índice.
- **Pesos**: son bytes. `values` empaqueta 4 pesos de 0 a 255 que suman 255 (byte i en `(values >> 8i) & 0xFF`) e `indices` el índice de tendón de cada uno **más 1**: la posición 0 de las matrices del Skin es la identidad. Se escriben como uint de hasta 2^32: el varuint del exportador lo admite sin pasar por operadores de bits con signo. El modelo guarda pesos reales (suma 1); `byteWeights` los reparte en bytes con el método del mayor resto, y **el motor del Stage usa esos mismos bytes**, así que dibuja lo que dibuja el runtime (con 30/70 salen 77 y 178, no 76,5 y 178,5).
- **Skinning** (`src/geometry/skinning.ts`): `punto' = (Σ pesoᵢ/255 · mundo(huesoᵢ) · inversa(bindᵢ)) · (bindDelTrazado · punto)`, con la suma de matrices componente a componente. El resultado está en el **espacio del artboard**: `PointsPath::pathTransform()` es la identidad con Skin y la forma recupera lo local con la inversa de su mundo, así que moverla después del Bind no mueve el trazado (solo sus degradados). Los puntos de control se deforman como puntos absolutos (vértice + tangente); una tangente 0 sigue en 0 (un `StraightVertex` no tiene puntos de control). Los radios de esquina se aplican después de deformar, en el espacio del artboard. Un vértice sin pesos queda en la pose del bind; un hueso que falta cuenta como la identidad.
- **Bind por defecto**: cada vértice recibe el 100 % del hueso **cuyo segmento (de su origen a su punta) queda más cerca** (medido en mundo, en un empate gana el primero). No es el algoritmo de Rive: Auto Weight (F64) hará el reparto suave. Los pesos del Inspector pasan por `editVertexWeight`: el hueso editado se queda con el peso pedido y los demás se reparten el resto en proporción (4 huesos como máximo).
- **Modelo**: `BoneNode` (`type: 'bone'`, `length`, `children`) es un contenedor como el grupo (`isContainer` en `model/tree.ts`), con `ShapeNode.skin` (`ShapeSkin`: matriz del bind, tendones con la matriz de mundo de su hueso y pesos por trazado y vértice). **Invariante**: un hueso hijo de otro hueso tiene `x` = longitud del padre, `y` = 0 y origen 0; lo mantiene `normalizeBones` tras cada edición del store, al abrir un archivo y, para una longitud animada, `resolveArtboard` (`withChildren`). `normalizeBones` también quita el Bind a una forma cuyos vértices ya no encajan con sus pesos. Borrar un hueso renormaliza los pesos de las formas que lo usaban (`pruneSkins`), duplicar una forma con sus huesos hace que la copia siga a los huesos copiados, y colgar un nodo de un hueso (o soltarlo de él) conserva su matriz de mundo (`moveNodeKeepingWorld`). Se valida al abrir (hueso con `children` y longitud, tendones con hueso que existe, pesos de 1 a 4 por vértice que suman 1).
- **Stage**: los huesos se pintan en la capa de interfaz (`drawOverlay`), nunca en el artboard; se eligen con `hitBone` (rombo con un margen de 6 px de pantalla) y se seleccionan antes que las formas. El gizmo de un hueso es su rombo con el anillo de giro; las flechas solo salen en el hueso raíz. La herramienta B (`useBoneTool`) no crea el primer hueso hasta el segundo clic.
- **Lottie**: colgar algo de un hueso es una transformación (los huesos se exportan como grupos) y no avisa. El trazado enlazado se exporta sin deformar y la longitud animada de un hueso no viaja: los dos se avisan (`boneWarnings`).
- **Comprobación contra el runtime** (`scripts/riv/scenes-bones.ts`, `check:riv`): `run-scenes.mjs` registra los comandos `moveTo`, `lineTo`, `cubicTo` y `close` que el runtime entrega a su renderer (parcheando `CanvasRenderPath` y `CanvasRenderer._drawPath`; `addPath` compone el trazado local con su matriz) y los compara, ya en espacio de artboard, con `skinnedWorldPaths` de nuestro motor: error máximo 4,6e-5 px en 7 instantes de una animación que gira los 3 huesos (uno con curva), mueve la raíz y alarga el segundo. Las matrices de mundo de los huesos (`artboard.transformComponent(nombre)`, porque `node()` no encuentra los huesos) coinciden a 1e-7 y los píxeles al 0,000 %. Trampa: dos nodos con el mismo nombre (aquí, el artboard y la forma) hacen que `node(nombre)` devuelva el primero.
- **Reparaciones al abrir y al editar**: una matriz de Bind singular (por ejemplo toda a ceros) quita el Bind de esa forma y un hueso hijo fuera de la punta de su padre se recoloca; las dos cosas salen en los avisos de File > Open. Colgar un hueso raíz de otro quita sus pistas x e y (el motor las ignora y Lottie las exportaría como transformación del grupo), en el mismo paso de deshacer, y avisa en la interfaz.
- **No entra aquí**: pincel de pesos y Auto Weight (F64), IK y demás constraints (F65), mesh de imágenes (F62). Los degradados de una forma enlazada no necesitan tratamiento aparte: la escena `bones-cinta-degradado` (relleno lineal de tres paradas y trazo radial sobre la Cinta de `boneRigExample`) da 0,000 % de píxeles distintos en 7 instantes (máx. canal 3, límite 0,01 %) entre el runtime `@rive-app/canvas-advanced` 2.45.0 y el Stage, igual que con color sólido.

### 5.12 Clipping: ClippingShape y recorte por fuera (F79)
Fuentes [OK, código]: `src/shapes/clipping_shape.cpp` y `include/rive/shapes/clipping_shape.hpp` de rive-runtime (main, 2025-2026) y `clipping_shape_base.hpp` (`ClippingShape` typeKey 42, hijo de `Component`; `sourceId` 92 (Id), `fillRule` 93 (uint, 0 nonZero y 1 evenOdd) e `isVisible` 94 (bool, true por defecto)). Fuente [OK, doc pública]: https://rive.app/docs/editor/manipulating-shapes/clipping (la versión `.md`). `defs.generated.ts` lleva la clase añadida a `scripts/gen-riv-defs.mjs`; la línea se insertó a mano con el mismo formato porque no había un clon de rive-runtime a mano. Todo lo de abajo, salvo lo marcado, se verificó contra el runtime web 2.45.0 con `pnpm check:riv` (escenas `clip-*`).
- **Estructura**: el ClippingShape cuelga del nodo que se recorta (`parentId`; en `onAddedClean`, `parent()->forAll` avisa a todos los `Drawable` que cuelgan de él, directa o indirectamente) y apunta con `sourceId` a un `Node`. De ese nodo se recogen, también por `forAll`, todas las `Shape` (`m_Shapes`) y el recorte es la unión de sus trazados de mundo con la regla `fillRule`. Recortar un grupo recorta a todos sus hijos; varios ClippingShape en un nodo se intersecan (cada uno es un `clipPath` más sobre el renderer). El editor de Rive solo deja elegir una forma como fuente; el runtime admite cualquier Node.
- **`isVisible` es el interruptor del recorte, no la visibilidad de la forma**: con `isVisible = false`, `ClippingShapeStart::draw` no recorta (el nodo se pinta entero). Es lo que animador llama **Activo** y exporta como `isVisible: false` (ausente = true).
- **Una forma oculta sigue recortando** [OK, runtime]: la escena `clip-basico` recorta con una forma con `visible = false` (`DrawableFlag::Hidden` en el .riv) y los píxeles coinciden con el Stage. La documentación de Rive lo da por hecho (`Be sure to hide the visibility of your clipping shape so it doesn't cover your graphic`). La opacidad de la forma y de sus padres no cuenta.
- **El Stroke de la forma que recorta no cuenta** [OK, runtime]: `ClippingShape::addFillPaths` salta todo lo que no es Fill, así que se recorta con el relleno y no con el borde exterior del trazo. Para recortar hasta ese borde (el pantalón dentro del cuerpo con stroke grueso del tutorial de personaje) se hace como en Rive: una forma aparte de matte (en el vídeo, el grupo «crotch matte») dibujada hasta el borde exterior, oculta, y elegida como forma en "+ Recorte" del nodo recortado.
- **El Trim Path de la forma que recorta sí cuenta** [OK, runtime]: `ClippingShape::addFillPaths` usa el trazado ya recortado (`lastEffectPath`) de cada Fill con efectos, y el exportador cuelga el `TrimPath` del Fill. Medido en 2.45.0 con una elipse de 160 px oculta, con Fill y Stroke y Trim end 0,5: recorta media elipse. Solo vale el Trim del Fill: el exportador no escribe `TrimPath` si el Fill está apagado, y entonces el recorte usa el trazado entero (escena `clip-trim-sin-relleno`); el Trim del Stroke no cuenta (`addFillPaths` salta los trazos). El Stage (`clipSourcePaths`), el clic, el matte de Lottie (`tm` con el relleno activo) y el .riv hacen lo mismo. Escenas `clip-trim` (start, end y offset, con end y offset animados), `clip-trim-invertido` y `clip-trim-sin-relleno`.
- **No existe Invert en el runtime**: la documentación de Rive lo resuelve con una Shape con dos trazados (uno del tamaño del artboard y el de la forma) y `Operation: Even-Odd` en las opciones del recorte (`fillRule` = 1). Animador tiene una casilla Invert y la exporta así: `withInvertHelpers` (`src/export/riv/clipping.ts`) añade junto a cada fuente que recorta por fuera un Node sin transformación con dos Shape ocultas y sin trazo: una copia de la fuente (mismo trazado, transformación, restricciones, Bind, Fill y Trim Path, con copias de sus pistas de posición, escala, giro y trim) y otra con un rectángulo de ±100000 px (`INVERT_HALF_SIZE`). El rectángulo va aparte porque el Trim Path de la copia lo recortaría; el ClippingShape apunta al Node (`forAll` recoge las dos Shape en un solo trazado) con `fillRule` = 1. Una copia oculta con Trim Path recorta igual que una visible (medido en `clip-trim-invertido`). El Stage pinta el mismo trazado (rectángulo enorme más los de la forma) con `clip('evenodd')`, así que los dos dan los mismos píxeles. Medido con una estrella girando, estirándose y moviéndose, y con una cinta enlazada a huesos.
- **Dependencias**: el ClippingShape depende del `PathComposer` de cada Shape fuente, y la forma recortada depende del recorte; un nodo y su fuente pueden recortarse entre sí sin ciclo (no se usa en el editor).
- **Hit-test** [OK, runtime]: el runtime 2.45.0 **no** tiene en cuenta el recorte al acertar el puntero de la State Machine. La escena `clip-listener` pone un listener Pointer Enter / Exit en una losa recortada por un disco y mueve el puntero a un punto de la losa fuera del disco: el runtime lo cuenta como acierto (entra, y no sale mientras siga dentro de la losa). El motor de animador (`hitTestNode`) hace lo mismo a propósito. El Stage del editor, en cambio, sí respeta el recorte al seleccionar (`pointInClips` en `hitTestShape`): se selecciona lo que se ve.
- **Lottie**: una máscara (`masksProperties`) es de capa y habría que hornear su trazado; un track matte usa una capa normal con las mismas pistas y la misma cadena de grupos, así que se exporta como matte (`td` en la capa de la forma que recorta, en blanco opaco y sin opacidad; `tt` = 1 alfa o 2 alfa invertido en la recortada). Varios recortes, o un nodo cuyo contenido ocupa varias capas, van en una composición (`ty` 0) que recibe el matte. Verificado con lottie-web (SVG) en Chrome en `pnpm check:clip`. No se probó el renderer canvas de lottie-web. Lo que Lottie no puede (trazado enlazado a huesos, restricciones) se avisa en `exportWarnings`.
- **Modelo**: `node.clips` (`Clip`: `id`, `sourceId`, `invert`, `enabled`); recorta cualquier nodo menos un hueso, y recorta una forma que no sea texto (en Rive el texto no es una Shape) ni el propio nodo. Borrar la fuente quita el recorte (`pruneClips`, en `removeNode`); duplicar da ids nuevos y sigue a la copia de la fuente si se copió con ella; desagrupar pasa los recortes del grupo a los hijos. Validación al abrir en `src/persistence/clipsValidation.ts`.

### 5.13 Edición de vértices (F76)
Fuentes [OK]: rive.app/docs/editor/fundamentals/edit-vertices.md y pen-tool-overview.md; runtime 2.45.0 medido con `check:riv` (escenas `vertices-*`). Lo que la doc no dice no se ha inventado.
- **Entrar y salir**: la doc dice «seleccionar la forma y pulsar Enter dos veces, o un path y pulsar Enter una vez». Animador funde forma y path en un nodo, así que basta una vez: Enter con un trazado seleccionado o doble clic sobre él; Esc, Enter o el botón **Done Editing** salen. Se nota en el Stage (insignia, contorno con halo y vértices, se tenga stroke, fill o ninguno), en la fila de Hierarchy (marca «vértices») y en la sección **Edit Vertices** del Inspector. Solo los trazados de la pluma tienen vértices editables: un rectángulo, una elipse, un polígono o una estrella se pasan a trazado con **Convertir en trazado** del Inspector (F82), y Enter sobre una de ellas lo explica.
- **Tipos de vértice** (doc): Straight (sin asas, único que admite Corner Radius), Mirrored (asas con la misma rotación y longitud; es el que crea la pluma al arrastrar), Detached (cada asa por su cuenta) y Asymmetric (la misma rotación, longitudes independientes). `BezierPath.types` guarda el tipo solo para editar; la geometría la dan las tangentes y, si el tipo guardado ya no concuerda con ellas, sale de ellas (`vertexType` en `geometry/vertexEdit.ts`). En el .riv todo vértice con asas se escribe como `CubicDetachedVertex`: dibuja lo mismo y Rive no necesita saber cómo se editó.
- **Atajos de la doc**: Ctrl+clic sobre un vértice alterna Mirrored y Straight (implementado); con la pluma, clic sobre un tramo añade un vértice y Alt+clic sobre un vértice lo borra (implementado). **Doble clic para alternar recto y curvo: la doc no lo menciona, así que no existe** (el doble clic solo entra en el modo). Sin implementar: Alt+clic y Ctrl+clic sobre un asa (detach / quitar asa), Alt+arrastrar para duplicar vértices, Reverse Direction, Convert Radial Corners y Simplify.
- **Trazado seleccionado, sin el modo (F82)**: como en Rive, enseña su línea central fina en el color de acento y sus vértices como cuadraditos huecos, con un borde oscuro translúcido para que se vean sobre un stroke blanco, negro o del propio color del acento; el gizmo (caja, anillo y ejes) se atenúa y dentro del modo no se pinta ni roba clics. El doble clic sobre el trazado o sobre uno de sus vértices entra; dentro de un grupo, el primer doble clic baja al trazado (F68) y el segundo entra. Con la pluma, dentro del modo, el cursor es un «+» sobre un tramo. El comando **Convertir en trazado** de Rive [no verificado]: la doc pública no se pudo consultar en esta sesión; se implementó por el comportamiento descrito (misma geometría, mismo nodo, un paso de deshacer).
- **Mover**: clic, Shift+clic (alterna) y rectángulo seleccionan; arrastrar (Shift ata al eje) o las flechas (Shift = 10) mueven; arrastrar un asa respeta el tipo. Un gesto es un solo paso de deshacer. Open Path / Close Path en el Inspector.
- **Estructura solo en Design**: añadir, borrar, cambiar de tipo y abrir o cerrar no se hacen en Animate (la doc dice que en ambos modos se editan «posición y asas», no la estructura): una key por índice de vértice se desincronizaría. Al añadir o borrar en Design, las pistas de los vértices se renumeran en todas las animaciones (`remapVertexTracks`); partir un tramo curvo quita las pistas de asa de los dos vecinos (su valor pisaría el corte) y pasar un vértice a Straight quita las de sus asas.
- **Animación**: la propiedad es `vertex:<trazado>:<vértice>:<canal>` con canales `x`, `y`, `inRotation`, `inDistance`, `outRotation` y `outDistance` (los de `CubicDetachedVertex`; los rectos solo `x` e `y`). Las asas se interpolan en **polar** (rotación en radianes y distancia), que es lo que hace el runtime: medido con la escena `vertices-asas`, una asa que gira 2,6 rad coincide con Rive a 1e-5 px y en cartesianas no lo haría. La rotación de una key nueva elige el ángulo equivalente más cercano a la anterior (`unwrapAngle`) para no dar la vuelta larga. Los canales de un vértice se aplican juntos (`applyVertexValues`): una asa de longitud 0 no tiene rotación. Un vértice recto con las asas animadas se escribe cúbico.
- **Huesos (F61)**: mover vértices conserva el Bind y los pesos (son por índice de vértice). Añadir o quitar vértices quita el Bind con un aviso (`normalizeBones`). **Las keys de vértices de un trazado enlazado se conservan y se exportan**: el runtime deforma la posición animada del vértice con los pesos de ese vértice. Medido con la escena `vertices-enlazado` (la cinta del rig con un cúbico que baja, las asas de otro que crecen y un recto que se mueve, mientras los huesos giran): vértices del runtime a 8,5e-5 px y 0,000 % de píxeles distintos en 6 instantes. Con los huesos fuera de la pose del Bind, un vértice se arrastra en la pose del Bind (el mismo desplazamiento, luego deformado).
- **Radios de esquina (F56)**: siguen siendo `BezierPath.radii`, solo de vértices Straight; un vértice que deja de ser recto pierde su radio. La escena `vertices-mixto` mueve un vértice con radio y el runtime recalcula la esquina como el motor.
- **Lottie**: el trazado animado es un `sh` con keys (`ks.a = 1`), una key por frame donde cambia alguna pista del trazado. El easing es exacto si todas las pistas que se mueven en el tramo comparten linear, hold o cubic; si no, o con Elastic, esquinas redondeadas (el radio no es lineal en la posición), la rotación de un asa (se mezcla en polar y Lottie mezcla formas) o la vuelta de un Hold en Ping-Pong, el tramo se hornea con una key por fotograma y se avisa. Verificado contra lottie-web (`lottie.vertices.test.ts`), a 0,05 px (0,6 con Elastic).
- **Archivo**: `types` y las pistas `vertex:...` son opcionales y los documentos anteriores abren igual. Al abrir, unos `types` inválidos se descartan y las pistas de vértices que no existen se quitan, con aviso.

## 6. Bones, meshes y constraints
Fuentes [OK]: .../manipulating-shapes/bones.md, .../constraints/constraints-overview.md.
- Bones: forman una cadena (cada nuevo bone es hijo del anterior). Solo el bone raíz tiene X/Y; el resto tiene longitud y rotación relativas. Pueden mover un elemento rígidamente (parenting), deformar paths vectoriales o deformar imágenes mediante un mesh.
- Weights: peso de influencia por vértice (suma 100 %). Hecho en F61 para trazados: ver 5.11. Herramientas: Edit Weights, Lock weight, Smooth, Auto-Weights (Blend e Influence) y Show Weights.
- Meshes: para rasters. Los procedural shapes deben convertirse a path antes de enlazar. La base (importar imágenes como `Image` con su `ImageAsset`) ya está en 5.10 (F60).
- Constraints: IK, Distance, Transform, Translation, Scale y Rotation. La doc no explica cómo se añaden (cada una tiene su página). Joysticks (J) y Solos (S) son otros objetos de rig.

## 7. Tutoriales para principiantes (camino de aprendizaje)
CONFIRMADOS (URL abierta, título leído):
1. Rive Tutorial For Beginners (FULL PROJECT), canal oficial, ~37 min: https://www.youtube.com/watch?v=RWwfriljGeg. Exige: artboard, shapes, Pen, Fill/Stroke, Hierarchy, keys, easing, Timeline, State Machine.
2. Rive Quick Start Tutorial, Interactive Menu: https://www.youtube.com/watch?v=u2kThOXc3Ek. Exige: lo anterior más State Machine con listeners y estados.
3. Rive for ABSOLUTE BEGINNERS: https://www.youtube.com/watch?v=7m4dwz8SCKo. La docs lo lista también como "State Machines" con la misma URL (probable error de copia en https://rive.app/docs/tutorials/learn-rive.md).
4. Rive for Beginners, Make an Interactive Animated Button (tercero, solo visto en buscador): https://www.youtube.com/watch?v=HJDhLQbFzCs. Exige: hover, Inputs Boolean y transiciones.

NO VERIFICADOS COMO VÍDEO [?]:
- Playlist oficial "Rive 101 Series": https://www.youtube.com/playlist?list=PLujDTZWVDSsFGonP9kzAnvryowW098-p3.
- Cursos de pago: Rive Academy Vol. 1 (School of Motion) https://www.schoolofmotion.com/courses/rive-academy-volume-1 y Rive: Interactive Motion https://motiondesign.school/courses/rive-interactive-motion/. También Jake In Motion (de pago).
- Un "Rive Tutorial for Beginners, Interactive Animation in 25 Minutes" aparece en un agregador de baja calidad, sin URL de YouTube comprobada.
- Con las vistas no hay manera de ordenar por popularidad: no se pudieron leer.

Camino sugerido: 3 (conceptos) → 1 (proyecto completo) → 2 (menú interactivo) → 4 (botón con hover) → la playlist Rive 101 (pendiente de confirmar en un navegador).

## 8. Prioridad MVP
| Prioridad | Función | Por qué |
|---|---|---|
| MVP | Layout: Sidebar (Hierarchy, Animations), Stage, Inspector, Timeline, Toolbar y Mode Toggle (Tab) | Todos los tutoriales empiezan aquí |
| MVP | Artboard (A), Rectangle, Ellipse, Pen, Select, Translate, Rotate, Scale, Group | Dibujar y mover |
| MVP | Fill y Stroke (Solid, y gradientes lineal/radial), Opacity | Estilo básico |
| MVP | Keys, botón de key, playhead, Space, loop One-Shot/Loop/Ping-Pong, Duration | Animar |
| MVP | Interpolación Linear/Hold/Cubic, Interpolation panel | Easing de los tutoriales |
| MVP | Animations list, varias animaciones por artboard, Work Area, Show Only Selected | Organizar |
| MVP | Atajos: V Q W E R O P A G (T llegó con Text en la fase 2d), Tab, Space, ,/. , Ctrl+Z, Ctrl+D, Ctrl+G, F6/F7/F8 | Seguir los vídeos sin ratón |
| Fase 2a (hecho) | State Machine: layers, Entry/Any/Exit, Single Animation, transitions con condiciones, Inputs Boolean/Number/Trigger, Listeners Pointer, editable y reproducible en el editor | Los tutoriales 2 y 4 la piden |
| Fase 2b | Exportar la State Machine (.riv o dotLottie con state machines) | Llevarla a las apps |
| Fase 2 | Graph Editor (Shift+F3), Cubic Value, Elastic | Easing avanzado |
| Fase 2d (hecho) | Text: herramienta T, edición en el lienzo, fuentes incluidas y locales, export a Lottie como trazados | El botón de Rive 101 lleva texto |
| Fase 2 | Trim Path y Dashed, Draw Order, Pen/Edit Vertices avanzado | Efectos típicos |
| Fase rigging (hecho F61) | Bones, Bind y pesos por vértice sobre trazados, parenting rígido | Rigging |
| Después | Auto Weight y pincel, Meshes, IK y demás constraints, Joysticks | Rigging |
| Fase 2c (hecho) | Data Binding: View Models (Boolean, Number, String, Trigger, Enum) e instancias, condiciones y View Model Change; Graph con asa por proximidad | Los tutoriales actuales (Rive 101) usan View Models en vez de Inputs |
| Después | 1D/Additive Blend, Data Binding de propiedades de los elementos, Layouts, Components, Events, Scripting | Avanzado |
| Después | Revision History, Share, Publish, Agent, Marketplace | Fuera del flujo de aprendizaje |

Fuentes: https://rive.app/docs/llms.txt (índice), https://rive.app/docs/editor/keyboard-shortcuts.md, y las demás URLs citadas por sección.

## Decisiones de interfaz de Animador (tras probar el tutorial «Build a simple button»)
- Panel inferior [Rive]: a todo el ancho de la ventana, bajo Sidebar, Stage e Inspector, solo en Animate. A la izquierda la lista de Animations (animaciones y State Machines, con sus listeners) y a su derecha el Timeline o el Graph. La Sidebar tiene Hierarchy, Data y Assets; Ctrl+4 pasa a Animate. El alto no es redimensionable (LAYOUT.timelineHeight).
- Escala [Rive]: el Inspector muestra y edita el factor en % (100 % = 1). El modelo y los exports siguen con el factor; la conversión vive en `src/ui/units.ts` y solo la usa el Inspector.
- Selección por rectángulo: con Select, arrastrar desde un hueco. Selecciona por **intersección** con la caja alineada con los ejes (como Rive y Figma), al nivel de la selección actual o de primer nivel, sin ocultas ni bloqueadas. Shift alterna. En el Graph, igual con los estados, que se mueven juntos y se borran juntos (menos Entry, Any State y Exit).
- Nivel del marquee del Stage (decisión de Iván, no cambiar): el rectángulo selecciona **al nivel de la selección actual** (los hermanos del último seleccionado) o, sin selección, al primer nivel. No baja a los hijos de los grupos como hace Figma; para eso, Ctrl+clic (Deep Select).
- Marquee del Graph con transiciones: el rectángulo también coge las transiciones cuyo **círculo** (el indicador del centro de la flecha, que es su asa de clic) lo toca o lo roza; una flecha con varias transiciones entre los mismos estados tiene un solo círculo y las coge todas. Shift alterna estados y transiciones (también Shift+clic en un círculo). La selección puede mezclarse. Inspector: varias transiciones muestran duración, interpolación y Allow Exit (Mixto si difieren; condiciones y exit time se editan de una en una); mezcla de estados y transiciones: «N estados, M transiciones» y borrar. Supr borra todo en un solo deshacer, saltándose Entry, Any State y Exit. Al mover un grupo, las flechas siguen a sus estados porque se dibujan desde ellos.
- Inspector con varios: solo lo común. Para cualquier mezcla, Align, Position, Rotation, Scale y Opacity; si todo son formas con pintura sólida, también color de relleno, color de trazo y grosor. Un valor distinto se ve vacío con «Mixto» (placeholder); escribir lo aplica a todos en un solo paso de deshacer y, en Animate, crea una key en cada uno. Origin no se edita con varios. En el Graph: «N estados seleccionados» y la velocidad común.
- Artboard: 8 asas (4 lados y 4 esquinas) con el artboard seleccionado; con otra cosa seleccionada, el borde las muestra. El origen del artboard es siempre su esquina superior izquierda, así que mover el borde izquierdo o el superior desplaza los hijos de primer nivel y sus keys de posición en sentido contrario y recoloca la vista: nada de lo dibujado se mueve. Shift mantiene la proporción; enteros y mínimo 1 px.
- Gizmo de traslación y rotación: flechas X (roja) e Y (verde), cuadrado libre y un **anillo naranja** (radio fijo de 92 px de pantalla) alrededor del **punto de origen** del objeto. Ejes del **mundo**, como el resto de movimientos del editor. Arrastrar el anillo gira el objeto alrededor de su origen (el mismo giro que la herramienta W: Shift en pasos de 15°, un solo deshacer, keys de rotation en Animate); el cursor es una flecha curva y el anillo se resalta al pasar. El antiguo manejador de giro sobre la caja ya no existe. El anillo solo sale con **un objeto** (el giro de varios nunca existió): con varios, las flechas salen del centro de la caja de la selección y no hay anillo.
- Prioridades de clic en el gizmo (de mayor a menor): manejadores de escala y origen del contorno (8 px) > cuadrado libre > flechas X e Y > anillo (franja de ±6 px) > formas, rectángulo de selección y bordes del artboard. Donde la punta de una flecha toca el anillo gana la flecha.
- Modo origen (tecla Y): ahora **violeta** y discontinuo (flechas, cuadrado, anillo pequeño sobre el pivote y aviso del Stage), y sin anillo de rotación, para no confundirlo con el anillo naranja de giro. Solo en Design y con un objeto.
- Modo origen (tecla Y, el Freeze de Rive): las flechas mueven el pivote y el dibujo no se mueve, ni las keys de x e y (se compensan con la rotación y la escala de cada key), ni los hijos de un grupo (su matriz en el mundo no cambia). Solo en Design y con un objeto. Si la rotación o la escala están animadas, entre keys el pivote nuevo ya no coincide con el viejo, porque el origen no se anima.
- Frames con el teclado: en Animate con un Timeline, ← / → mueven el playhead 1 frame y Shift 10 (como , y . en Rive; no salta de key en key, porque Ctrl+, / . no está implementado); Inicio / Fin van al primer y al último frame. Donde no hay Timeline (Design, o el Graph abierto) las flechas siguen empujando la selección, y en Animate Alt+← / → empuja en horizontal. Con el foco en un campo, las flechas son del campo (F78: Shift x10 y Ctrl x0,1); fuera de un campo, Ctrl+↑ / ↓ siguen siendo el orden de capas.

### Campos numéricos con arrastre (F78)

- Rive no documenta en rive.app/docs (Inspector, Fill and Stroke ni la lista de atajos) cómo se cambian los campos numéricos sin teclear, así que no se copia ningún atajo de Rive. Es comportamiento propio de animador: arrastrar el prefijo o la etiqueta (Shift x10, Ctrl x0,1), steppers al pasar el ratón, rueda con el campo enfocado y flechas arriba y abajo. Cada gesto es un solo paso de deshacer.

### Colores del artboard (F83)

- No verificado contra la documentación pública de Rive: en esta sesión no hubo acceso a rive.app/docs, así que no se anota ningún equivalente de Rive y no se inventa ninguno. La sección Colors del Inspector del artboard (todos los colores sólidos del artboard agrupados por RGBA exacto, cambio masivo con un solo paso de deshacer y "seleccionar lo que usa este color") es comportamiento propio de animador; la idea viene del "select matching" de Figma.
- En Animate reemplaza los valores de diseño y los de las keys que ya existen y no crea keys nuevas; el aviso está en el tooltip de la sección.
