# F85: Fills and Strokes como en Rive (plan)

Plan de implementación por fases. Hallazgos del runtime en `docs/rive-flujo.md` §5.14 (fase A, ya en master).

## Decisiones (doc pública de Rive y runtime 2.45.0)

- **Orden de la lista**: arriba la pintura que queda delante ("fills on top rendered in front", doc Fill and Stroke). En el modelo y en el archivo el índice 0 se pinta primero (detrás); la UI muestra la lista invertida.
- **Efectos por pintura**: una lista ordenada (Trim y Dash se pueden apilar; el orden cambia el resultado, §5.14). También en los Fill ("Added support for applying path effects to fills", Rive Editor v0.8.3877). Dash en un Fill se ignora en el runtime: la UI no lo ofrece en los Fill.
- **Grosor animable**: sí ("Each Stroke has its own properties which can be edited and keyed on the timeline").
- **Forma nueva**: solo un Fill sólido ("When a new shape is created, by default the shape will have a solid fill"). El Stroke se añade con "+".
- **Migración de archivos v1**: el Trim único se copia a fill y stroke (es lo que pintan hoy el Stage y el .riv), con sus pistas duplicadas.
- **Effect groups** de Rive (un efecto compartido por varias pinturas): fuera de F85.

## Modelo (`src/model/types.ts`, `src/model/paints.ts` nuevo)

```ts
type PaintEffect =
  | { id: string; kind: 'trim'; start: number; end: number; offset: number; mode: TrimMode }
  | { id: string; kind: 'dash'; dashes: { length: number; isPercentage: boolean }[]; offset: number; offsetIsPercentage: boolean };
interface PaintBase { id: string; name: string; enabled: boolean; paint: Paint; effects: PaintEffect[] }
interface FillPaint extends PaintBase { kind: 'fill' }
interface StrokePaint extends PaintBase { kind: 'stroke'; width: number; cap: StrokeCap; join: StrokeJoin; transformAffectsStroke: boolean }
type ShapePaint = FillPaint | StrokePaint;
// ShapeNode: paints: ShapePaint[] (se quitan fill, stroke y trim)
```

- Ids únicos dentro de la forma. La migración usa ids deterministas (`<nodeId>-fill`, `<nodeId>-stroke`, `<paintId>-trim`). Nuevos con `createId`.
- Helpers puros en `paints.ts`: crear, `fillsOf`, `strokesOf`, `firstFill`, `firstStroke`, añadir, quitar (poda sus pistas en todas las animaciones), mover, añadir/quitar/mover efecto, `defaultPaintName`, `maxStrokeWidth`, `paintProperty`, `parsePaintProperty`.
- Texto: varias pinturas sin efectos.

## Animación

- Propiedad `paint:<paintId>:<canal>`, canal `color | width | trimStart | trimEnd | trimOffset | dashOffset` (los de efecto llevan el id del efecto: `paint:<paintId>:<effectId>:trimEnd`). `fillColor`, `strokeColor` y `trim*` salen de `ANIMATABLE_PROPERTIES` y solo los reconoce la migración. Mismo patrón que `vertex:` (`model/vertexTracks.ts`).
- `model/properties.ts`: `supportsProperty`, `read`, `writeProperty` resuelven pintura y efecto por id. `engine/evaluate.ts` clona `paints`.
- Timeline: etiqueta "Stroke 2 · Trim End" (`ui/labels.ts`). Pegar keys en otro nodo remapea por (tipo, ordinal).

## Migración (`src/persistence/projectFile.ts`)

- `ProjectFile.version` 2; se acepta la 1 y se migra antes de validar (autosave, IndexedDB y File > Open pasan por `parseProjectWithNotes`).
- `fill` → Fill "Fill"; `stroke` → Stroke "Stroke" con `transformAffectsStroke: true`; trim no identidad o con pistas → efecto trim en los dos; pistas `fillColor`/`strokeColor`/`trim*` → `paint:` (trim duplicado con ids de key deterministas). En un texto el trim se descarta con nota.
- `assertPaints` y saneado de pistas huérfanas con nota. Tests con `examples/*.anim.json`: abre y pinta igual (`drawArtboard`), idempotente, ida y vuelta v2.

## Fases (una rama cada una, con reviewer)

- **A** spike de runtime: hecha.
- **B** modelo + migración, sin cambio visible. Inspector, render, colores F83/F84, presets, clipping, Lottie y .riv recorren `paints` con el mismo resultado de hoy; el Inspector conserva Fill/Stroke/Trim sobre la primera pintura de cada tipo. Excepción visible decidida: una forma nueva sale solo con Fill. Todos los checks siguen pasando.
- **C** render (depende de B): efectos por pintura, `dashPaths` propio con la semántica de §5.14, Apply transform apagado, hit-test y caja con el stroke más ancho, clip = unión de los fills recortados (también apagados, como el runtime).
- **D** Inspector (depende de B; en paralelo con C, se fusiona después): sección Fills and Strokes con "+", filas (opciones, muestra, HEX, grosor, ojo), popover Stroke/Fill Options (Name, Apply transform, cap, join, efectos), un deshacer por gesto, keys en Animate, check `check:pinturas` en Chrome.
- **E** .riv (depende de C; en paralelo con D y F): un Fill/Stroke por pintura en orden, TrimPath/DashPath por efecto en orden, `transformAffectsStroke`, keys por pintura; escenas en `scripts/riv/scenes-paints.ts`.
- **F** Lottie (depende de C): varios fl/st en orden, `gr` por pintura cuando los efectos difieren, dash en `d`, avisos de lo aproximado; `lottie.verify`.
- **G** cierre: README, `rive-flujo.md`, `examples/`, estado en `features.json`.

Para no pisarse: en `features.json`, `rive-flujo.md` y README cada fase solo añade su bloque; `export/riv/**` (E) y `export/lottie*` (F) no se cruzan; `editorStore.ts` solo lo tocan B (mínimo) y D.

## Inventario (lo que toca hoy fill, stroke o trim)

`render/scene.ts`, `render/canvasRenderer.ts`, `geometry/pathOps.ts`, `geometry/hitTest.ts`, `features/stage/stageGeometry.ts`, `model/editing.ts`, `features/stage/vertexStage.ts`, `features/stage/usePenTool.ts`, `importers/svgImport.ts`, `model/factory.ts`, `features/inspector/Inspector.tsx` y `MultiInspector.tsx`, `model/artboardColors.ts`, `presets/animationPresets.ts`, `export/riv/*` (shapes, context, animation, serialize, clipping, text), `export/lottie.ts` y `lottieDomProbe.ts`, `scripts/riv/scene.ts` (el helper `shape()` mantiene su firma) y los checks que leen `.fill`/`.stroke`. Unos 20 tests (`grep -rlE "fill: \{|\.fill\.|'fillColor'" src`).
