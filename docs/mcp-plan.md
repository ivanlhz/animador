# Plan: servidor MCP para animador

8/12/2026. Estado: base y MVP implementados (F93); las fases 2 y 3 siguen siendo plan. Las rutas son relativas a la raíz del repo.

## Qué conseguimos

Un agente podría hacer todo esto sin nadie delante del editor:

- abrir o crear un documento;
- importar un SVG con piezas y pivotes;
- ver el árbol de piezas con sus ids, pivotes y cajas;
- crear animaciones y poner keys;
- consultar cómo queda en un instante dado;
- pintar fotogramas a PNG;
- exportar a Lottie y a `.riv`;
- guardar archivos `.animador` que el editor abre tal cual.

## Arquitectura recomendada: servidor sin interfaz en Node

El servidor trabaja directamente sobre el modelo, el motor y los exportadores, igual que ya lo hacen los tests. Solo arranca Chrome sin ventana cuando tiene que pintar un PNG.

Por qué este camino:

- **El motor y los exportadores ya funcionan en Node.** `scripts/build-examples.ts` construye documentos y exporta a Lottie con vite-node. Lo único que añade es `DOMParser` de JSDOM. Los tests de vitest hacen lo mismo.
- **El store no depende de React.** `EditorStore` (`src/store/editorStore.ts:225`) es una clase normal. Tiene deshacer, insertar nodos, origen, animaciones y la misma lógica de keys que usa la interfaz. Lo único atado a React es `useEditor.ts`, y el MCP no lo usa.
- **Los exportadores son funciones puras:** `exportLottie`, `exportRiv` y `decodeRiv`.
- **Una sola fuente de verdad.** El MCP edita el mismo documento y lo guarda con `serializeProject`.
- **Manejar la interfaz desde fuera se descarta.** Depende de lo que esté seleccionado y del modo, y necesita el servidor de desarrollo levantado. Ya se ha visto que es frágil: `import-svg.mjs` funciona a base de clics y descargas. Como extra opcional queda `open_in_editor`, que abriría el archivo en la app de escritorio para que una persona lo revise.

Qué no funciona en Node y cómo se resuelve:

| Pieza | Problema | Solución |
|---|---|---|
| Importador de SVG | Usa `DOMParser` | JSDOM |
| Fuentes | Usan `import.meta.glob` | Cargar con el module runner de Vite |
| Render (Path2D, canvas) | Solo existe en el navegador | Pintar en Chrome sin ventana |
| Autoguardado, `useEditor` | Usan IndexedDB y localStorage | No importarlos |
| Mensajes de Vite en la salida estándar | Rompen el protocolo stdio | Lanzador propio con el logger en silencio |

**Hueco que hay que cerrar antes:** el importador no lee los pivotes. Solo usa el `id` del `<g>`; el comentario `<!-- pivot -->` y el `pivots.json` se ignoran. La propuesta es una función `readPivots()` en `src/importers/` que usen a la vez el MCP y File > Import SVG, para que los dos se comporten igual.

## Herramientas

Un nodo se puede indicar por id o por nombre. Un instante, por fotograma o por segundos.

**MVP**

| Herramienta | Qué hace |
|---|---|
| `doc_new`, `doc_open`, `doc_save` | Crear, abrir y guardar `.animador` |
| `svg_import` | Importa el SVG con sus pivotes y devuelve las piezas con id, pivote y caja |
| `tree_get` | Devuelve el árbol con pivotes, cajas, transformaciones y opacidad, opcionalmente en un fotograma |
| `animation_create` | Crea una animación con nombre, fps, duración y bucle |
| `keyframe_set` | Pone una key de posición, giro, escala, opacidad, vértice o color, con interpolación lineal, hold, cubic o elastic |
| `state_at` | Devuelve los valores evaluados en un instante |
| `render_frame` | Pinta un fotograma y devuelve el PNG |
| `export_lottie`, `export_riv` | Exportan y devuelven los avisos |

**Fase 2:** propiedades de diseño, pivotes, renombrar y mover piezas, listar y borrar keys, hoja de contactos, presets, deshacer y rehacer.

**Fase 3 (opcional):** state machines y `open_in_editor`.

## Persistencia y render

- Los documentos se guardan en memoria durante la sesión, cada uno con su historial de deshacer.
- En disco solo hay archivos `.animador`, en el formato de siempre.
- Las rutas se limitan a una lista de carpetas permitidas.
- Para pintar se abre una página de Chrome sin ventana al arrancar y se reutiliza en cada render. Node calcula la pose y la página la pinta con el mismo renderizador que el editor, así que lo que sale es lo mismo que se ve en el editor.

## Cómo se comprueba

- **Vitest**, con servidor y cliente unidos en memoria:
  - una importación con pivotes;
  - una key seguida de `state_at` al principio, a la mitad y al final;
  - guardar y abrir, y comprobar que el documento queda igual;
  - decodificar el `.riv` exportado.
- **Lottie:** reproducirlo con lottie-web y compararlo con el motor, como ya hace el repo.
- **.riv:** añadir una escena hecha con el MCP a `check-riv`, que la compara con el runtime oficial de Rive.
- **`scripts/check-mcp.mjs`:** arranca el servidor de verdad y recorre importar, poner una key, pintar y exportar. Comprueba los píxeles del PNG y, al final, abre el `.animador` en el editor real sin errores de consola.

## Fases y tamaño

| Fase | Contenido | Tiempo |
|---|---|---|
| Base | Lanzador, sesión, documentos y tests | ~0,5 días |
| MVP | Pivotes en el importador, las 11 herramientas y `check-mcp` | 2-3 días |
| Fase 2 | Edición, hoja de contactos, presets, deshacer | 1,5-2 días |
| Fase 3 | State machines, abrir en el editor | ~2 días |

Hasta la fase 2 son unas 2.500-3.000 líneas con tests.

Dependencias nuevas, con la versión exacta fijada:

- `@modelcontextprotocol/server` 2.4.0, el SDK v2 estable (comprobado en npm el 8/12).
- `zod` 4.

Lo demás (jsdom, playwright-core, vite) ya está en el repo.

## Riesgos

- Que algo escriba en la salida estándar y rompa el protocolo. Habrá un test que lo vigile.
- Que no haya Chrome en la máquina. En ese caso el render debe fallar con un mensaje claro.
- Un `<g>` con `transform` cambia las coordenadas del pivote. Hay que avisar al importar.
- El store mezcla estado de la interfaz (modo, selección). El MCP tiene que editar el modelo sin depender de la selección.
- La v2 del SDK salió en julio de 2026: no tiene mucho rodaje, así que conviene fijar la versión exacta.
