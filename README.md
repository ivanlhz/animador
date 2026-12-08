# animador

Vector animation editor, in the browser and as a desktop app (Windows, macOS and Linux), with a workflow inspired by Rive's (Design / Animate, Hierarchy, Inspector, Timeline, keys and Interpolation). It exports Lottie (verified against lottie-web) for mobile apps and the `.riv` format (verified against the Rive runtime).

Documentación en español: [README.es.md](README.es.md)

![animador editor, dark theme](docs/media/hero-dark.png)

> **Trademark notice.** animador is an independent project, not affiliated with or endorsed by Rive, Inc. Rive is a trademark of its respective owners. animador exports to the .riv format using Rive's open-source runtime. It does not use Rive's code, logos or internal file formats; interface names (Artboard, State Machine, View Model...) and the mentions of Rive in these pages are descriptive.

Licensed under [MIT](LICENSE). The bundled fonts are under the SIL Open Font License and the dependencies under their own: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md); to report a vulnerability, see [SECURITY.md](SECURITY.md).

## Features

- Artboards with mobile presets (iPhone, Android, Icon) and transparent background.
- Rectangles, ellipses, polygons, stars and a pen tool with rounded corners.
- Fill, stroke and gradients with a custom color picker, with an eyedropper with a magnifier: a circle follows the pointer with the pixels enlarged 10x, a reticle on the center pixel and the HEX below; click takes the color, Esc cancels. Over the Stage it samples a clean render, without gizmos, selection or checkerboard (the document color over white, the same HEX in Chrome and Electron); in the desktop app the rest of the window comes from a capture. A second button offers Chrome's native picker for anywhere on the screen.
- On-canvas text with a catalog of free fonts (SIL OFL).
- PNG, JPG and WebP image import.
- Bones: skinning of vector paths with weights per vertex and rigid parenting, exported to the `.riv`.
- Layer tree with groups, lock, ordering and multi-select.
- Move, rotate and scale gizmo with aspect lock; align and distribute.
- Timeline with per-key easing, including Rive's Elastic.
- One-click animation presets.
- Visual State Machine with inputs, transitions and listeners.
- Data Binding with View Models.
- Phone-frame preview.
- Undo and redo.
- Lottie export verified with lottie-web.
- `.riv` export verified with the Rive runtime.
- `.animador` project files.
- Autosave with version history and recovery.
- Light, dark and system theme.
- Desktop app with native menu and auto-updates.

## See it in action

### Draw and inspect

![Drawing shapes](docs/media/draw-and-inspect.gif)

Drawing a rectangle, an ellipse and a star, changing a fill with the color picker and rotating with the gizmo.

### Timeline and keys

![Timeline and keys](docs/media/timeline-keyframes.gif)

In Animate mode, the diamonds in the Inspector set the first keys at frame 0; moving the shape at frame 30 creates the next ones, and then the animation plays back.

### Presets

![Presets](docs/media/presets.gif)

The Presets menu applies a one-click animation made of regular keys (editable afterwards).

### State Machine

![State Machine](docs/media/state-machine.gif)

The State Machine graph of the example button: with Play SM, hover and click drive the states.

### Text tool

![Text tool](docs/media/text-tool.gif)

The text tool: typing on the canvas and changing the font and size in the Inspector.

### Bones

![Rigging a tail with bones](docs/media/tail-bones.gif)

The Bone tool lays a chain of four bones along the cat's tail, Bind attaches the tail to them, and in Animate each bone's rotation keys start a few frames after its parent's, so the tail waves like a whip.

### Preview and export

![Preview and export](docs/media/preview-and-export.gif)

Phone-frame Preview, Test Lottie comparing with lottie-web, and the File menu with Export for Runtime (Lottie) and Export .riv.

The editor also comes in a light theme (Light, Dark or System, see Theme in "How to use"):

![animador editor, light theme](docs/media/hero-light.png)

## Install the desktop app

Download the installer for your system from the [Releases](https://github.com/usuario-github/animador/releases) page (the GitHub user is a placeholder until the repository is published).

| System | File | How to install |
|---|---|---|
| Windows | `animador-Setup-<version>-x64.exe` | Per-user installer, no administrator needed: pick a folder and you are done. `animador-Portable-<version>-x64.exe` installs nothing: it runs as is |
| macOS (Intel and Apple Silicon) | `animador-<version>-mac-x64.dmg` or `-arm64.dmg` | Open the dmg and drag animador to Applications |
| Linux | `animador-<version>-linux-x86_64.AppImage`, `.deb` or `.rpm` | AppImage: `chmod +x` and run. deb: `sudo apt install ./animador-….deb`. rpm: `sudo dnf install ./animador-….rpm` |

The builds are **not signed yet** (paid code signing is not set up), so the systems warn you:

- **Windows (SmartScreen):** opening the installer shows "Windows protected your PC". Click **More info** and then **Run anyway**. This goes away once there is a signature (see Signing, below).
- **macOS (Gatekeeper):** the app only carries an ad hoc signature and is not notarized. The first time, open it from **System Settings > Privacy & Security**, scroll down to the animador warning and click **Open Anyway**. Removing the quarantine from the terminal also works: `xattr -dr com.apple.quarantine /Applications/animador.app`.
- **Linux:** no warning. On some distributions the AppImage needs FUSE (`libfuse2`); if it does not start, run `./animador-….AppImage --appimage-extract-and-run`.

**Updates.** On Windows (installer) and Linux (AppImage) the app looks for new versions at startup, downloads them and installs them when you close it. On macOS (not possible without a signature), with the Windows portable build and with deb/rpm it only tells you a new version exists, with a link to its page. In development it does nothing.

**`.animador` files.** It is the same JSON as the old `.anim.json`: File > Open opens both and the default when saving is `.animador`. The installer associates `.animador` (double-click to open; with the app already open, the file opens in the same window). `.anim.json` is not associated because it would register every `.json`. The File > Open Recent menu lists the latest projects.

## Development

### Run (development)

Requirements: Node 22 and pnpm.

```powershell
pnpm install
pnpm dev
```

Open http://localhost:5280. The project is autosaved in the browser (IndexedDB, with localStorage as a fallback; see Large images and errors). To save it to disk use File > Save (Ctrl+S): with the File System Access API (Chrome and Edge), File > Save As… picks the file and the following Saves write to it; without it, it downloads an `.animador`.

### Desktop app in development

```powershell
pnpm electron:dev     # Vite with HMR on port 5291 and Electron pointing at it
pnpm electron:start   # full build and Electron loading app://animador/ (like the packaged app)
pnpm check:electron   # smoke test with Playwright (run pnpm desktop:build first)
```

### Build the installers locally

```powershell
pnpm dist:win     # release\animador-Setup-<version>-x64.exe and animador-Portable-<version>-x64.exe
pnpm dist:mac     # macOS only: dmg x64 and arm64
pnpm dist:linux   # Linux only: AppImage, deb and rpm (rpm needs the rpm package)
```

Each one runs `pnpm build`, compiles the main process (`dist-electron\`), generates `build\icon.png` and calls electron-builder (output in `release\`). With Windows antivirus active, unpacking Electron can fail with `EPERM ... rename`: use the local copy with `pnpm dist:win -c.electronDist=node_modules/electron/dist`. macOS and Linux are built in CI (they cannot be packaged from Windows). Before publishing, `pnpm notices` regenerates THIRD_PARTY_NOTICES.md if the dependencies or the fonts changed.

### Publish a release

1. Bump the version in `package.json` and commit.
2. Create and push the tag: `git tag v0.1.0` and `git push origin v0.1.0`.
3. The [release.yml](.github/workflows/release.yml) workflow builds on Windows, macOS and Linux and uploads the installers to a GitHub **draft release**. Review it and click Publish. It can also be started by hand from Actions > Release > Run workflow.

The `appId` (`io.github.<user>.animador`) and the release target come from the repository owner in CI; to build locally with your user, change `usuario-github` in `electron-builder.yml`, in `homepage` of `package.json` and in `APP_REPOSITORY_URL` of `src\appInfo.ts`. The [ci.yml](.github/workflows/ci.yml) workflow runs the tests and the build on every pull request.

### Signing

There is no paid signing today. The plan:

- **Windows:** apply for the free signature from [SignPath Foundation](https://signpath.org/) for open-source projects once the repository is public (it requires a public repository, an OSI license and releases built in CI) and, if worthwhile, also publish to the Microsoft Store, which signs by itself.
- **macOS:** keep the ad hoc signature until there is an Apple Developer account (99 USD a year) to sign and notarize.
- **Linux:** not needed.

Other commands:

| Command | What it does |
|---|---|
| `pnpm test` | Tests (engine, easings, geometry, SVG, Lottie exporter verified against lottie-web, store, examples) |
| `pnpm build` | Type-check and production build in `dist\` |
| `pnpm notices` | Regenerates `THIRD_PARTY_NOTICES.md` (production dependencies and the 23 OFL fonts with their copyright and Reserved Font Name); with `--check` it only verifies it is up to date (used by CI) |
| `pnpm check:electron` | Smoke test of the desktop app with Playwright `_electron.launch` (unpackaged Electron after `pnpm desktop:build`, or `node scripts\check-electron.mjs --exe <animador.exe>` against a packaged app): isolation and the `app://animador` origin, the Stage paints, creating a shape, Save / Save As / Open (`.animador` and `.anim.json`), title with `*`, native menu, Open Recent, About, Lottie and `.riv` exports (validated with the Rive runtime), confirmation on closing with changes, autosave after "update" (other path and version) and opening with an argument or a second instance. Native dialogs are mocked in the main process; exit code 1 if anything fails |
| `pnpm examples` | Regenerates the examples in `examples\` (`.anim.json` and their Lottie) |
| `node scripts\screenshots.mjs` | Chrome walkthrough with screenshots in `evidence\` (ignored) (with `pnpm dev` running); exits with code 1 if a check fails |
| `node scripts\capture-hierarchy.mjs` | Screenshots of Hierarchy (rest, hover, multi-selection and drag) in both themes in `evidence\` (ignored); exits with code 1 if anything fails |
| `node scripts\check-state-machine.mjs` | State Machine in Chrome: creates it through the interface (states, transition with condition, input, listener), plays it, moves the real mouse over the example button and checks the state changes; screenshots in `evidence\` (ignored) and code 1 if anything fails. With another port: `$env:ANIMADOR_URL='http://127.0.0.1:5281/'` before the command |
| `pnpm check:boton` | The "Continuar" button (`scripts\build-boton-continuar.ts`) in the official Rive runtime. With `PRESS_DELAY_MODEL=<file>` it also checks the `PRESS_DELAY_MS` that an app declares |
| `node scripts\check-tutorial-button.mjs` | Reproduces through the interface the button of "Rive 101 - Build a simple button" (groups, timelines, View Model, two layers and listeners). It tests it with the real mouse, measuring color and size in the Stage pixels, and checks what File > Save downloads. With `$env:UPDATE_EXAMPLES='1'` it also copies it to `examples\boton-rive101.anim.json`. It leaves screenshots in `evidence\` (ignored) and exits with code 1 if anything fails. Step by step in `docs\tutorial-boton.md` |
| `pnpm tutorial:gato` | Builds the kawaii black cat through the interface: eyes that follow the mouse (Pointer Move, Align Target and Distance Constraint), breathing, a Ping-Pong tail and blinking in three layers. It measures the 9 gaze directions in the Stage pixels and the exported `.riv` in the Rive runtime. It leaves screenshots, the process video and the clip in `evidence\tutorial-gato\` (ignored) and the light clip in `docs\media\`. `$env:TUTORIAL_RAPIDO='1'` runs it without pauses or video; `$env:UPDATE_EXAMPLES='1'` copies the document to `examples\gato.anim.json`. Step by step in `docs\tutorial-gato.md` |
| `node scripts\check-fase-rapida.mjs` | Transparent background (eye and checkerboard), Elastic curve in Interpolation and the new presets, through the interface in Chrome; screenshots in `evidence\` (ignored) and code 1 if anything fails (with `pnpm dev` running) |
| `node scripts\check-doble-clic-grupo.mjs` | Real mouse double-click in Chrome on a group of three overlapping rectangles (the right child at each position) and on nested groups (one level per double-click), click between siblings, Esc, empty space, marquee at the selection level and the same double-click in Animate mode; screenshot in `evidence\` (ignored) and code 1 if anything fails (`pnpm check:grupo`) |
| `node scripts\check-cuentagotas.mjs` | Eyedropper with magnifier of the color picker (F75, F77) in Chrome through the real interface, nothing simulated: the real mouse moves over a shape of a known color, the magnifier appears with the right HEX, click applies it and Esc cancels. Fill, Stroke, gradient stops, artboard background, multi-selection, one Ctrl+Z, alpha kept, a key in Animate, the real color under the gizmos, pixel accuracy at the edge with DPR 2 and a zoomed Stage. Run it against vite on a free port (`ANIMADOR_URL`). `check-electron.mjs` checks that `capturePage` returns the window pixels and the magnifier in the real window |
| `node scripts\fetch-catalog-fonts.mjs` | Downloads (or checks) the free font catalog into `src\text\fonts\catalog` with its URL and SHA-256; fails if a hash changes (`--update` accepts it) |
| `node scripts\measure-startup.mjs <dist>` | Measures the startup of a build: bytes, font requests and time until the Stage paints, with an empty cache |
| `pnpm check:ojos` | The cat with eyes that follow the mouse (F73) in the official Rive runtime: exports `examples\gato-ojos` to .riv, moves the pointer through 24 points and compares the world matrices of pupils, centers and eyes and the pixels with the engine, measures that the pupil never leaves the radius and looks at the pointer, and also tests a transparent rectangle as target, a small target (Pointer Move only fires inside it), Preserve offset and origins, rotation and scale. With `$env:ANIMADOR_URL='http://127.0.0.1:5291/'` (a `pnpm dev` server) it also plays the cat in the editor with the real mouse, measuring the pupils in the Stage pixels, and checks the Inspector (Constraints, Pointer Move, Align Target) and undo; screenshots in `evidence\` (ignored); code 1 if anything fails |
| `pnpm check:huesos` | Bones and Bind (F61) through the real interface in Chrome (needs a `pnpm dev` server; `$env:ANIMADOR_URL='http://127.0.0.1:5281/'` if it is not on port 5280): draws a ribbon with the Pen, builds a 3-bone chain with the B tool, binds it from the selection, edits the weights of a vertex (they stay at 100 %), rotates a bone with the gizmo ring and moves the root with its arrows in Animate, plays and measures the deformation in the Stage pixels (against the angle of the key and against the engine at 8 instants of the Play), checks that a child bone cannot be moved, hangs a shape from a bone in Hierarchy and verifies its position with the engine and in pixels, and exports (Test Lottie warning and the `.riv` object counts) and reloads. Screenshots in `evidence\` (ignored); code 1 if anything fails |
| `pnpm check:clip` | Clipping (F79) in the real interface in Chrome (needs `pnpm dev`; `$env:ANIMADOR_URL` for another port): draws a circle and a rectangle, clips the rectangle with the circle from the Inspector, measures pixels inside and outside, Invert, the hidden circle (it still clips) and turning the clip off, that a click on the clipped part falls through, animates the circle in Animate and measures with the playhead and in Play, undo and deleting the circle; then saves and exports, and compares the Lottie with the Stage in lottie-web (SVG) together with the `clip-*` scenes. Waits are by state, so it is stable run after run; code 1 if anything fails |
| `pnpm check:vertices` | Edit Vertices (F76) through the real interface in Chrome (needs a dev server: `pnpm dev --port 5311 --strictPort`, then `$env:ANIMADOR_URL='http://127.0.0.1:5311/'`): draws a path with the Pen and gives it a stroke, enters with Enter (Stage badge, Hierarchy row and Inspector section), selects with click, Shift+click and marquee, moves by dragging and with the arrows (one Ctrl+Z per gesture), changes the vertex type and drags handles, adds a vertex with the Pen and deletes with Del, opens and closes the path, leaves and re-enters, and in Animate keys every vertex with Shift+K, moves one at another frame and measures the engine's vertices and the Stage pixels at frames 0, 15 and 30. Waits on state, never on time; code 1 if anything fails |
| `node scripts\check-imagenes.mjs` | Images in Chrome, end to end (`pnpm check:imagenes`): generates PNGs with alpha using the browser canvas, drops them on the Stage (one and several at once, with real drop events and `File`s), imports them with File > Import Image (real file picker) and by pasting, checks Hierarchy, Inspector, Assets (a single asset per distinct image), undo and redo, selection by opaque pixels (a click on the transparent area passes through to what is behind), the marquee, the lock, double-click on a group, moving with the mouse and animating position, scale, rotation and opacity in Animate. Then it saves and exports (.anim.json, Lottie and .riv) and plays the export in another page: the Lottie with lottie-web (canvas) and the .riv with the official Rive runtime, comparing their pixels with the editor's on four frames. Downloads go to a temporary folder and screenshots to `evidence\` (ignored); code 1 if anything fails |
| `node scripts\measure-imagenes.mjs` | Measures the cost of a large image in Chrome (`SIDE=4096` by default): import, decode, how much it blocks the main thread, hit-test mask memory, autosave in localStorage or IndexedDB and that the mask matches the full alpha. It prints a JSON; it serves to repeat the table in `docs\rive-flujo.md` (5.10) |
| `pnpm check:campos` | Number fields (F78) in Chrome with the real mouse: drags the Thickness label of a stroke measuring the change in the saved document and in Stage pixels, Shift, Ctrl and limits, the steppers (click and hold), the wheel with and without focus, arrow keys, one Ctrl+Z per gesture and the key in Animate; code 1 if anything fails |
| `pnpm check:colores` | Artboard colors (F83) in Chrome through the real interface: draws three shapes with the mouse (two with the same color and different alpha in Fill and Stroke, and a gradient), checks the list and the counts with the artboard selected, changes a color measuring the Stage pixels in all its occurrences, the live drag, the alpha (kept or applied to all), one Ctrl+Z, the select button and, in Animate, that the key is replaced and none is created; code 1 if anything fails. Run it against vite on a free port (`ANIMADOR_URL`) |
| `pnpm check:colores-seleccion` | Selected Colors (F84) in Chrome through the real interface: a group with two shapes and shapes outside with the same colors; the group list, the change inside the group without touching the outside one (measured in pixels), the live drag, a single Ctrl+Z, the select button, the same with a marquee multi-selection, and that it does not show with a single shape. |
| `node scripts\check-interactions.mjs` | Chrome checks of handles, Hierarchy (lock, order, context menu, drag), keys, shortcuts, Interpolation, color picker, Align, theme with measured contrast and text (T, editing on the canvas, font and weight, undo and local font); screenshots in `evidence\` (ignored); exits with code 1 if any fails |
| `node scripts\record-readme-media.mjs` | Records the README GIFs and screenshots in Chrome into `docs\media` (with `pnpm dev` running; `ANIMADOR_URL` for another port; needs ffmpeg in PATH or a pure-JS encoder, see the script header) |

## How to use

1. **Design** (Tab switches mode): draw with R (Rectangle), O (Ellipse), P (Pen), polygon and star (with **Corner** to round their corners, e.g. the triangle of the play icon; on a pen path, **Vertex** and its radius in the Inspector), write with T (Text), or import an SVG or an image from File (see Images, below). Move, rotate and scale with the handles; the point with a cross is the origin (pivot) and is dragged without moving the shape. In the Inspector, with nothing selected, you change the artboard size (iPhone, Android and Icon presets). Every number field (F78) can be changed without typing: drag its prefix (or the row label, or the input itself when it is not focused, for fields with no prefix such as Thickness or the Timeline ones) horizontally, 1 step per 2 px with Shift x10 and Ctrl x0.1, click or hold the small arrows that appear on hover (only in fields wide enough; the narrow W/H and X/Y pairs use the label, the wheel or the arrow keys), use the mouse wheel while the field is focused, or the Up and Down keys (Shift x10, Ctrl x0.1). Each gesture is a single undo step and in Animate it creates the key. Integer fields round.
2. **Animate**: pick or create an animation in the Animations tab (+ Timeline). With an animation selected, any change in the Stage or in the Inspector creates a key at the playhead. The diamond next to each property adds or removes the key (gray: not animated, blue outline: animated, blue fill: key at the playhead). The animation's duration always reaches its last key: dragging keys past the end, applying a preset near the end or keying beyond it extends the duration automatically (one undo step restores keys and duration). It never shrinks by itself; lower it by hand in the Duration field.
3. **Interpolation**: select keys in the timeline. The panel on the right shows Linear, Cubic (editable curve and 4 numbers), Elastic and Hold, plus presets (Ease In, Ease Out, Back, Bounce). **Elastic** is Rive's ElasticInterpolator: it overshoots the value and oscillates until it settles; the panel shows its curve and has Amplitude (A), Period (P) and the Ease In, Ease Out or Ease In Out mode. In the `.riv` it is exact (measured in the runtime with `pnpm check:riv`); Lottie has no Elastic, so it is baked into intermediate linear keys (about 70 per segment with the default values, maximum error 0.05 % of the segment's jump) and the exporter warns about it. Shortcuts: F6 Hold, F7 Linear, F8 Ease In Out, Shift+F8 Ease In, Ctrl+Shift+F8 Ease Out, F10 Elastic (F9 is Cubic Value in Rive and does not exist here).
4. **Presets**: the Presets button applies to the selected layer an animation made of regular keys (editable afterwards). Ins: Fade + Slide In, Pop, Slide In Left / Right / Top / Bottom, Zoom In, Bounce In (with Elastic) and Drop In. Outs: Fade Out, Slide Out, Pop Out and Zoom Out. Attention: Pulse, Shake, Wiggle, Heartbeat, Float (looping float), Tada, Jello and Like Heartbeat. Also Loading Spin (looping spin) and Draw Stroke (Trim Path). The menu scrolls.
5. **Preview** shows it in a phone frame and **Test Lottie** plays the exported Lottie with lottie-web next to the editor and compares frames.
6. **File > Export for Runtime (Lottie)** downloads the selected animation as JSON (images go as image layers with their bitmap embedded).

7. **Color**: a click on the color swatch of Fill, Stroke, the gradient stops or the artboard background opens the custom picker: saturation and brightness square, hue, alpha, HEX (#RGB, #RRGGBB or #RRGGBBAA), RGB and HSL modes and the previous color next to the new one (click the previous one to go back to it). A drag is a single undo step; in Animate it creates the color key.
   **Transparent background** (like the artboard Fill in Rive): next to Background, in the artboard Inspector, the eye removes and restores the background. Restoring it brings back the last color. The Stage shows a checkerboard under the artboard when the background is removed or has alpha below 1. In Lottie the Background layer is not exported and in the `.riv` the artboard Fill is not written (measured in the runtime with `pnpm check:riv`). It is saved in the `.anim.json`.
   **Artboard colors** (F83): with the artboard selected (or with nothing selected), the Inspector has a **Colors** section with every solid color the artboard uses: Fill and Stroke of shapes and texts (only the enabled ones), gradient stops, the background and the colors of the animation keys. They are grouped by exact RGBA (the same color with another alpha is a separate row) and each row shows its swatch, the HEX, the alpha if it is not 100 % and how many times it is used, from most to least. A click on the swatch opens the usual picker (eyedropper and magnifier included) and changing the color replaces every occurrence at once, keys included, in a single undo step; while you drag the picker the Stage updates live. The picker's color is written as is: the alpha only changes if you touch it in the picker. The arrow button of each row selects, in the Stage and in Hierarchy, what uses that color (like "select matching" in Figma; a color used only by the background selects the artboard). It works the same in Design and Animate: it replaces the design values and the keys that already exist and never creates keys. A disabled Fill or Stroke is not listed, so if you turn it back on after changing a color it comes back with its old color. It is only editing: the model does not change and the export is the same.
   **Selected Colors** (F84): with a group, a bone or several elements selected, the Inspector has a **Selected Colors** section that works like Colors but only with the colors of the selection and its descendants (keys included, no background). Changing a color leaves that same color outside the selection untouched. It does not show with a single shape: Fill and Stroke are already there.
8. **Layers**: in Hierarchy, the eye hides and the lock locks. A locked layer cannot be selected or moved from the Stage (the click passes through to whatever is behind) but can be edited from Hierarchy and the Inspector; locking a group locks its children and the state is saved in the `.anim.json`. In Hierarchy, Ctrl+click adds or removes rows and Shift+click selects the visible range from the last clicked row (skipping collapsed groups). Hierarchy is a layer tree with guides, fold triangles, and eye and lock on hover; the lock of a child locked by its group is disabled (it is unlocked from the group) and a hidden layer shows a crossed-out eye and a dimmed name. Order: Ctrl+] / Ctrl+[ move up and down one place, Ctrl+Alt+] / Ctrl+Alt+[ go to the top and to the bottom (on a Spanish keyboard, where [ and ] need AltGr, use Ctrl+↑ / Ctrl+↓ and Ctrl+Shift+↑ / Ctrl+Shift+↓), right-click on a row opens Bring to Front, Bring Forward, Send Backward and Send to Back, and dragging accepts dropping above, below and in the free area under the list (last position).
   **Double-click on a group** (Select or Translate): it enters the group and selects the element under the pointer, as in Figma and Rive. With nested groups each double-click goes down one level (outer group, inner group, shape). Once inside, a click chooses among the siblings of that level and the marquee works at that level. Esc goes up one level (to the parent) and, at the first level, selects the artboard; a click on empty space deselects and the next click returns to the first level. Ctrl+click remains the direct Deep Select. The double-click goes down the same in Design as in Animate. With several layers selected, the current level is set by the deepest of those that contain the shape under the pointer, regardless of the selection order; if none contains it, it enters through the first level. Locked, hidden or zero-opacity layers do not count: the double-click goes down to whatever is below. A text inside a group is reached in two steps: the first double-click goes down to the text (selects it) and the second, once selected, edits it. On a pen path that is already selected, the double-click enters Edit Vertices (below).

   **Edit Vertices** (F76): with a pen path selected, **Enter** or a double-click edits its vertices, as in Rive; **Esc**, **Enter** or **Done Editing** in the Inspector leave. The Stage draws the contour (with or without stroke or fill), the vertices and the handles of the selected ones; Hierarchy marks the row and the Inspector opens an **Edit Vertices** section. Click, Shift+click and a marquee select; drag or the arrows (Shift = 10) move; dragging a handle respects the vertex type (**Straight**, **Mirrored**, **Detached** or **Asymmetric**, set in the Inspector); Ctrl+click toggles Mirrored and Straight. With the Pen (P) inside the mode, a click on a segment adds a vertex; Del removes the selected ones; **Open Path** / **Close Path** in the Inspector. Adding, removing and changing type are Design-only. In Animate, moving a vertex or a handle creates a key and **Shift+K** keys every vertex; the position (x, y) and the handle rotation and distance are timeline tracks, interpolated in polar like the Rive runtime. Moving vertices of a bound path keeps the Bind; adding or removing them removes it with a notice. Rive does not document a double-click to toggle straight and curved, so it is not there. `pnpm check:riv` measures animated vertices against the official runtime (scenes `vertices-*`) and Lottie exports them as a shape with keys, verified against lottie-web.
9. **Aspect chain**: to the right of Scale (X/Y), of Size (W/H) of rectangles and ellipses and of the artboard Size there is a chain button. When active, changing one value (typing, dragging the prefix, with the arrows or with the Stage handles) scales the other in the same proportion, in a single undo step; in Animate, Scale creates the X and Y keys at once. Scale and Size have independent chains, they are saved in the `.anim.json` (`lockScale`, `lockAspect`) and start disabled.
10. **Align**: the Align section of the Inspector aligns left, center, right, top, middle and bottom. One element aligns to the artboard; several, to the box that wraps them. Distribute (horizontal and vertical) spreads equal spaces and needs 3 elements to move anything. Rive shortcuts: Shift+A / D (left, right), Shift+W / S (top, bottom), Shift+H (horizontal center) and Shift+V (vertical middle). In Animate it creates position keys.
11. **Theme**: the toolbar button (sun, moon or monitor) picks Light, Dark or System. Dark is the default and the preference is saved in the browser.
12. **State Machine** (as in Rive; it is edited and tested inside the editor and File > Export .riv carries it into the Rive file):
    - In Animations, **+ State Machine** creates one and the **Graph** replaces the Timeline. As in Rive, the first animation of the artboard already comes linked to Entry. Double-click renames and the trash can deletes. The listeners icon next to the machine unfolds its listeners with their +.
    - **States**: drag an animation from the list into the Graph, or right-click in the Graph (Add Empty State or Add State: name). Entry, Any State and Exit are always there (they cannot be deleted). Nodes are draggable.
    - **States without switching tabs**: **+ State** in the Graph bar (Empty State or an animation). With an empty Graph, a hint reminds you.
    - **Transitions**: bring the cursor to the edge of the state until the circle appears and drag it to the destination. While dragging you see the provisional arrow and the valid destination is highlighted. The selected state shows its handle, and those with no outgoing transitions show it at half opacity. Back and forth are drawn apart, with a direction circle in the middle that also serves to select them. They are one-way; if there are several between the same states, the arrow carries a counter and they act as OR. In the Inspector: **Conditions** (AND; the source is a View Model property or a legacy Input; Boolean, String and Enum with == / !=, Number with ==, !=, >, >=, <, <=, Trigger without operator), the blend **Duration** in ms or in %, optional **Exit Time** in ms or in %, **Interpolation** and **Allow Exit During Transition**. Del deletes the selected state or transition.
    - **Layers**: tabs above the Graph with +, double-click to rename, arrows to reorder and a trash can. Each layer plays one state at a time; if two animate the same property, the one on the right wins (the one at the bottom in Rive).
    - **Inputs (legacy)** (tab next to the Graph): + Input creates Boolean, Number or Trigger. Double-click renames and the control sets the default value. Rive marks them as legacy; current tutorials use Data.
    - **Listeners**: select the layer in Hierarchy or on the Stage and click + Listener (next to the Graph or under the machine in Animations). In the Inspector you choose Name, Target (or Use selection) and Listen to (Pointer Enter, Exit, Down, Up, Move or Click; the target can also be the artboard). The actions go in the **Actions** panel under the Graph: + View Model Change (set, toggle, set a number or fire a Trigger), + Align Target (moves a node to the pointer, in the space of its parent; Preserve offset only adds what the pointer moves) or + Input Change (deprecated). **Pointer Move** fires while the pointer moves over the target. `examples\gato-ojos.anim.json` is a cat whose pupils follow the mouse: a Pointer Move with the artboard as target, one Align Target per pupil and a Distance Constraint (Closer) from each pupil to the center of its eye.
    - **Play SM** (or Shift+Space; Space with the Graph open) runs the machine on the Stage: the mouse fires the listeners, Data and Inputs change values and fire triggers live, and the Graph marks the active state (green border and progress bar), the one being left (dashed) and the transition in progress.
    - Rive runtime semantics: Any State is evaluated first, the first allowed transition in the list wins, triggers are switched off at the end of each frame and, while a blend lasts, the state is not left except with Allow Exit During Transition. The example `examples\boton.anim.json` (Idle, Hover, Press with hover and press) uses it in the hover blends so that a quick click is not lost.

13. **Text** (T, as in Rive):
    - With **T**, a click creates an Auto-width text and dragging creates a fixed-width one with line wrapping. It is born in edit mode with `Text` selected: what you type replaces it. Enter inserts a line break and **Esc** or a click outside finish. Creating and typing is a single undo step.
    - **Double-click** on a text edits it on the canvas, with caret and selection (Shift+arrows, double-click for a word), without touching its position, rotation or scale.
    - In the Inspector, the **Text** section: Font, Weight, Size, Line Height (Auto or px), Letter Spacing, Align and Width (Auto or Fixed). Below, Fill and Stroke as in any shape. It is animated like a shape: position, scale, rotation, opacity and colors.
    - **Fonts**: Inter and Space Grotesk come in the repository and are served as separate files (the app loads them before painting) (`src\text\fonts`, OFL license next to them) and work offline. The **+** next to Font, or **Load font…** in Assets, loads your own font (.ttf, .otf or .woff) and stores it inside the `.anim.json`. You are warned about its size: above 1 MB it weighs on every autosave copy. Assets lists it and the trash can removes it. If the custom font does not declare the SIL OFL (`name` table, nameID 13 and 14), it is embedded anyway but warns, and exporting to Lottie or .riv with an embedded non-OFL font warns that its license may not allow distributing it (nothing is blocked).
    - **Catalog of free fonts** (SIL OFL 1.1 only, so you can distribute them in your apps): the Font picker groups by style (Sans, Serif, Display, Rounded, Mono and Pixel) and shows each name in its own font. The files are in `src\text\fonts\catalog` and **do not weigh on startup**: they are downloaded when the picker opens (only the Regular of each family, for the preview), when a family is chosen (all its weights) or when a document that uses it is opened. They export well: Lottie carries the outlines and the .riv the embedded font as a FontAsset (converted to .ttf). Each family has Regular and, if it has one, Bold; the single-weight ones (Bebas Neue, Lobster, Pacifico, Press Start 2P) only Regular. They are the static Latin `.woff` files from Fontsource 5.3.0 (the variable font from google/fonts, instanced at fixed weights: the text model and the .riv use one file per weight, with no axes). `node scripts\fetch-catalog-fonts.mjs` downloads them again and fails if any hash changes; `src\text\fonts\catalog\SOURCES.json` stores the URL, size and SHA-256 of each file and of its `OFL-*.txt` (the one from google/fonts at a pinned commit).
    - Text is painted and exported to **Lottie** with the font outlines: the JSON does not depend on the phone's fonts. In the **.riv** it goes as a Rive Text with its embedded font and its named run (see "Using the .riv in an app").
    - Limitations: one style per text, no ligatures or shaping (one glyph per character; pair kerning is applied, read from the font's GPOS, including class kerning inside Extension that opentype.js does not read), no right-to-left text and no color emoji.

14. **Data** (Data Binding, as in Rive; Ctrl+2):
    - A new file comes with **ViewModel1** with its instance **Instance**, assigned to the artboard. The artboard Inspector (with nothing selected) shows **View Model** and **Instance**.
    - **+ > View Model** creates another one.
    - The **+** next to its name (Add View Model Property) adds Boolean, Number, String, Trigger or Enum; Enum options are typed separated by commas.
    - Double-click renames, the trash can deletes, and deleting a property also removes the conditions and actions that use it.
    - The controls edit the values of the active instance. There are +, rename and delete for instances.
    - During Play SM, the controls show and change the values live (Fire fires a Trigger) without touching the saved instance.
    - Tutorial with all of this: `docs\tutorial-boton.md`.

15. **Images** (PNG with transparency, JPG and WebP; the first step of rigging a character in parts):
    - **Import**: drag one or several files to the Stage (they land centered under the pointer), **File > Import Image…** (or the button in Assets) or paste an image from the clipboard (Ctrl+V; it enters centered in the artboard). Each file is an **Image** layer in Hierarchy, with its icon, and stays selected; several at once are a single undo step (Ctrl+Z removes them all). They are born at their original size with the origin at the center of the bitmap, as in Rive.
    - **They are treated like a shape**: they are selected, moved, rotated and scaled with the handles and the Inspector (position, rotation, scale, opacity and origin), animated in Animate (position, scale, rotation and opacity, also with the motion presets), aligned, grouped, locked and hidden, and the double-click on a group goes down to them. To draw above or below, they are ordered like any layer.
    - **Selection**: on the Stage you pick what you see: a click on a transparent pixel of the PNG passes through to what is behind (alpha of 10 out of 255 or more counts as solid, with a ±1 screen pixel window so a thin stroke can be clicked). The marquee uses the bitmap box. State Machine listeners use the whole box, like Rive's `Image::hitTest` (which does not look at alpha).
    - **Inspector**: **Image** section with the original size (the bitmap's, which does not change), the size it takes in the artboard (the original times Scale) and the asset it comes from.
    - **Assets**: the **Images** list shows each asset with its size, its weight and how many layers use it; **Insertar** adds another layer with the same asset without duplicating the bytes, and the trash can removes it if no layer uses it.
    - **It is saved** inside the `.anim.json` (`images` at document level, the original file in base64, not re-encoded; layers reference it by id). Importing the same file twice, duplicating an image or Insertar share a single asset. Earlier documents open the same. You are warned about a file over 1 MB: it weighs 33 % more in base64 and every autosave copy includes it, save with File > Save.
    - **Export**: the `.riv` carries an `ImageAsset` with its `FileAssetContents` (the PNG as is) and an `Image` per layer, and is measured against the official runtime with `pnpm check:riv` (0.000 % of different pixels, also with animated transform and partial alpha). Lottie carries an image layer (`ty` 2) with the asset in a data URI; inside a group, or with x/y or scale that cannot be matched, the transform is baked frame by frame, and an image inside a group with non-uniform scale and rotation loses the skew (a warning is shown). Details and measurements in `docs\rive-flujo.md` (5.10).
    - **Large images and errors**:
        - Decoding a 4096 × 4096 PNG no longer blocks the main thread: decoding goes through `createImageBitmap` and the hit-test mask is read in strips of ~1 Mpx, yielding the thread between one and the next. The mask is 1 bit per pixel (2 MB instead of 16 MB) and gives exactly the same as the full alpha (the script checks it pixel by pixel). When switching document (New, Open) and when removing an asset the `ImageBitmap`s are closed. Repeatable measurements with `node scripts\measure-imagenes.mjs` (before and after in `docs\rive-flujo.md`, 5.10).
        - Autosave is a **history of recoverable copies** in IndexedDB. Each editor session (each tab, each page load) writes only to its own entry (id, date, name, size and text), and **loading another whole document (File > New, File > Open, opening a copy from Recuperar) starts a new entry**: the previous one stays in the history. It never writes to another session's entry. It does not save the document you started with, and a **trivial** entry (equal to the empty `createDocument` document, compared without ids) is not restored, not announced and does not count for anything. **Startup**: the most recent non-trivial copy from a session that could see the history is restored; those from sessions that started blind (IndexedDB hung or broken) are offered but not restored while there is another one, and if all of them are, the most recent is restored. A single notice ("There are N recoverable copies: View") is shown for every non-trivial copy, different from the open one, that the user has not yet seen; "seen" is marked **by entry id**, not by date, and only when the user has looked: the restored copy and those listed by File > Recuperar (on opening it or on clicking View). Announcing is not enough: a covered or ignored notice does not make the copy prunable, and it repeats on every startup until the dialog is looked at. **File > Recuperar…** lists date, name, size and whether it is from this session or a backup. **Abrir** loads the copy with an undo step and deletes nothing; **Borrar** asks for confirmation inside the dialog. **Pruning** (only after a successful save): trivial ones are always dropped; of the others the 10 most recent and all those from the last 7 days are kept, with a cap of 200 MB in total. Only what the user has already seen is pruned: a non-trivial unseen copy is never removed, and if by size it would have to be removed, nothing is pruned and a notice is shown ("The history takes X MB, check File > Recuperar"). An entry of the current session or the most recent of the others is never removed. When pruning removes something a notice is shown ("N old copies were removed"). Limit with several tabs: the "current session" protection is that of the tab that saves, so the 200 MB cap can remove the live entry of another tab if the user had already seen it in File > Recuperar (it takes exceeding 200 MB with everything unseen protected); there is no protection by age. **Quota**: if IndexedDB fills up when saving, it tries to make room with that same pruning (once) and, if that is not enough, saves to the localStorage backup saying it is because of space and not because of no response. **Backup**: if IndexedDB does not exist, does not respond (1.5 s cap) or fails, the editor starts anyway, warns, and the session saves to its own localStorage key per entry (`animador:autosave:<id>`, ~5 MB, only the latest of that document); the next healthy startup moves it to IndexedDB (it is written, read back and only if it matches is it removed from localStorage; if a copy cannot be migrated, for space for example, a notice gives the reason, it stays where it was and things go on). Copies in the earlier format (`animador:autosave` and `animador:autosave-session` in localStorage; `document` and `session` in IndexedDB) are imported the same and, while they are not migrated, also appear in the list. Covered by `src/persistence/autosave*.test.ts` (including 200 random sequences with simulated time, full quota, read and write failures separately and corrupt migrations: every non-trivial copy remains listable and openable except by explicit deletion or pruning of one already seen) and by `pnpm check:arranque` (IndexedDB hung and then healthy, opening from Recuperar, undo, another document and two real tabs).
        - A damaged image (base64 of invalid length, bytes that are not PNG/JPG/WebP, truncated header, format or size that do not match the bytes, or a file the browser cannot decode) does not bring the project down: it opens, warns which one it is, Assets marks it as **Dañada** and the Stage draws in its place a dashed red box with a cross. If a layer uses it, it is **not exported** (neither .riv nor Lottie): the message says which images they are and what to do; a damaged one that nobody uses is no obstacle. A browser failure when decoding is reported only once, not on every frame.
        - All file actions (New, Save, Open, import SVG, image or font, export Lottie and .riv, drag and paste images) catch their errors and show them in a notification with what was being attempted and why it failed; cancelling the file picker no longer leaves the action hanging.
    - Not yet: mesh (F62), Auto Trace (F63), Feather (F66) or image properties in the View Model.
16. **Bones** (B, as in Rive; the second step of rigging, after images): bones move and deform vector paths.
    - **Create**: press **B** (Bone tool). The first click sets the origin of the first bone and the second its tip; every further click creates a child bone born at the tip of the previous one. A click on the tip of an existing bone continues the chain from it. **Enter** or **Esc** end the chain. Bones are nodes with their own branch in Hierarchy (Bone 1 > Bone 2 > Bone 3), they are drawn over the shapes in the Stage (only in the editor, never in the Preview or the exports) and are picked with a click in the Stage or in Hierarchy.
    - **Properties**: a bone has Rotation and **Length**, both animatable. Only the **root** bone (the one that hangs from no other bone) has its own Position (X, Y), also animatable; a child bone is born at the tip of its parent (its X is the parent's length), so lengthening a bone moves its children and a child cannot be dragged. In Animate, rotate it with the rotation ring of the gizmo and move the root with its arrows: each gesture creates a key at the playhead.
    - **Rigid parenting**: drag a shape, group, text or image onto a bone in Hierarchy and it hangs from it without moving on screen; it follows the bone without deforming. The `.riv` writes it as a child of the `Bone` and Lottie as a plain transform (no warning, there is no deformation).
    - **Bind**: select a **path** (BezierPath) and one or several bones (Ctrl+click in Hierarchy) and press **Bind** in the Inspector. The current design pose becomes the rest pose and every vertex gets, by default, **100 % of the bone whose segment is nearest**. In the Inspector of the bound path, **Vertex** picks a vertex and **Weights** shows its weight per bone: editable by hand, always normalized to 100 % (what you do not type is redistributed in proportion; at most 4 bones per vertex). **Unbind** undoes it. Only paths are bound: a rectangle, ellipse, polygon or star must be converted to a path first, as in Rive, and the Inspector says so. Adding or removing vertices from a bound path removes the Bind.
    - **Skinning**: linear, like Rive's runtime (`skin.cpp`, `weight.cpp`): each vertex and each control point is moved by the weighted mix of `bone world × inverse bind`, with the weights in bytes that add to 255 as Rive stores them. The path is computed in the artboard space and drawn that way, so moving the shape after the Bind does not move the path.
    - **Export**: only the `.riv` deforms (`RootBone`, `Bone`, `Skin`, `Tendon` and `Weight` or `CubicWeight` per vertex). `pnpm check:riv` runs two scenes in the official runtime (`bones-cinta`, a 14-vertex ribbon on a 3-bone chain with animated rotation, root position and length, and `bones-rigido`, rigid parenting): the vertices the runtime hands to its renderer match ours to 5e-5 px, so do the bone matrices, and the pixels match 0.000 %. Lottie cannot move vertices with bones: the bound path is exported undeformed and the exporter warns about it, and the animated length of a bone is not carried either (also a warning).
    - **Check in the real interface**: `pnpm check:huesos` (with `pnpm dev` running) builds the chain with the B tool, binds a ribbon, edits weights, animates with the ring and the arrows, plays and measures the deformation in the Stage pixels, hangs a shape from a bone, exports and reloads.
    - Not yet: weight brush and Auto Weight (F64), IK and other constraints on bones (F65) and mesh deformation of images (F62).
17. **Clipping** (as in Rive, F79): a shape cuts out other nodes.
    - **Use it**: select a shape, group, image or text, press **+** in the **Clipping** section of the Inspector and pick, in the selector, the shape that clips (any shape that is not text and not the node itself). A clip clips the node and everything hanging from it: clipping a group clips all its children. The Stage paints it clipped, following the hierarchy and the animated transforms of both shapes, also when the clipping shape is deformed by bones (F61).
    - **Options per clip**: **Invert** (only what is outside the shape stays visible) and **Activo** (turns the clip off without removing it: `ClippingShape.isVisible` in Rive). Several clips on one node intersect. The trash can removes one.
    - **A hidden clipping shape still clips**: measured in the runtime 2.45.0, the shape clips with its path even when it is hidden with its eye in Hierarchy (as Rive's docs advise: hide it so it does not cover the graphic); hiding it only stops it from being painted. Its opacity does not count. Its **Trim Path does** (measured in the runtime 2.45.0: the `TrimPath` hangs from the Fill and the clip uses the already trimmed path), as long as its Fill is on; with the Fill off the shape is exported without Trim and clips whole.
    - **Click**: the Stage hit-test ignores the clipped area (the click goes to what is behind). The State Machine listeners do not: the official runtime does not look at clipping when matching the pointer (measured in the `clip-listener` scene), so animador does the same and the editor's Play SM behaves like the exported file.
    - **Deleting the clipping shape** removes the clip, and undo brings both back. Duplicating keeps the clips (if the shape and its source are duplicated together, the copy follows the copy of the source) and ungrouping hands the group's clips to each child.
    - **It is saved** in the `.anim.json` (`clips` on the node), validated when opened; earlier documents open as before.
    - **Export**: the `.riv` writes a `ClippingShape` (child of the clipped node, `sourceId` the clipping shape). Rive has no Invert flag: for each shape that clips from the outside, animador does what Rive's docs describe, automatically: a helper Node next to the source with two hidden shapes, a copy of the source (same path, transform, constraints, Bind, Fill and Trim Path, with its position, scale, rotation and trim tracks repeated) and a huge rectangle apart (so the Trim Path does not cut it), and the ClippingShape points at the Node and uses Even-Odd. Lottie uses track mattes (a matte layer with the clipping shape in opaque white, the clipped layer with an alpha or inverted-alpha matte; several clips go in a precomposition and intersect): it follows animation and hierarchy with no baking. A clipping shape bound to bones or constrained is exported undeformed and unconstrained, and `exportWarnings` says which.
    - **Checks**: `pnpm check:riv` runs twelve `clip-*` scenes in the official runtime (hidden and visible source, source inside rotated and non-uniformly scaled groups, animated, Invert, two clips at once, a clip turned off, a ribbon bound to bones, with and without Invert, a clipping shape with a static and an animated Trim Path with and without Invert and with its Fill off, and a listener) comparing pixels at several instants; `pnpm check:clip` (with `pnpm dev` running) does it in the real interface and against lottie-web.

The full list of shortcuts is in File > Shortcuts (Shift+/).

## Bundled fonts: attribution and licenses

All under the SIL Open Font License 1.1 (full text in `src\text\fonts\OFL-*.txt` and `src\text\fonts\catalog\OFL-*.txt`, taken from each family's `OFL.txt` in [google/fonts](https://github.com/google/fonts) and verified with its `METADATA.pb`). The `.woff` copies come from [Fontsource](https://fontsource.org) 5.3.0. The license allows using them, including them and distributing them (also inside a Lottie or a .riv); they cannot be sold on their own. The reserved names of each font remain their authors'.

| Family | Style | Copyright (first line of its OFL.txt) |
|---|---|---|
| Inter | Sans | Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter) |
| Space Grotesk | Sans | Copyright 2020 The Space Grotesk Project Authors (https://github.com/floriankarsten/space-grotesk) |
| Nunito | Rounded | Copyright 2014 The Nunito Project Authors (https://github.com/googlefonts/nunito) |
| Fredoka | Rounded | Copyright 2016 The Fredoka Project Authors (https://github.com/hafontia/Fredoka-One) |
| Poppins | Sans | Copyright 2020 The Poppins Project Authors (https://github.com/itfoundry/Poppins) |
| Montserrat | Sans | Copyright 2024 The Montserrat.Git Project Authors (https://github.com/JulietaUla/Montserrat.git) |
| Open Sans | Sans | Copyright 2020 The Open Sans Project Authors (https://github.com/googlefonts/opensans) |
| Lato | Sans | Copyright (c) 2010-2014 by tyPoland Lukasz Dziedzic (team@latofonts.com) with Reserved Font Name "Lato" |
| Roboto | Sans | Copyright 2011 The Roboto Project Authors (https://github.com/googlefonts/roboto-classic) |
| Raleway | Sans | Copyright 2010 The Raleway Project Authors (impallari@gmail.com), with Reserved Font Name "Raleway". |
| Quicksand | Rounded | Copyright 2011 The Quicksand Project Authors (https://github.com/andrew-paglinawan/QuicksandFamily), with Reserved Font Name “Quicksand”. |
| Baloo 2 | Rounded | Copyright 2019 The Baloo 2 Project Authors (https://github.com/EkType/Baloo2) |
| DM Sans | Sans | Copyright 2014 The DM Sans Project Authors (https://github.com/googlefonts/dm-fonts) |
| Outfit | Sans | Copyright 2021 The Outfit Project Authors (https://github.com/Outfitio/Outfit-Fonts) |
| Oswald | Display | Copyright 2016 The Oswald Project Authors (https://github.com/googlefonts/OswaldFont) |
| Bebas Neue | Display | Copyright © 2010 by Dharma Type. |
| Comfortaa | Rounded | Copyright 2011 The Comfortaa Project Authors (https://github.com/alexeiva/comfortaa), with Reserved Font Name "Comfortaa". |
| Playfair Display | Serif | Copyright 2017 The Playfair Display Project Authors (https://github.com/clauseggers/Playfair-Display), with Reserved Font Name "Playfair Display" |
| Merriweather | Serif | Copyright 2020 The Merriweather Project Authors (https://github.com/EbenSorkin/Merriweather4) with Reserved Font Name "Merriweather". |
| Lobster | Display | Copyright 2010 The Lobster Project Authors (https://github.com/impallari/The-Lobster-Font), with Reserved Font Name "Lobster". |
| Pacifico | Display | Copyright 2018 The Pacifico Project Authors (https://github.com/googlefonts/Pacifico) |
| Press Start 2P | Pixel | Copyright 2012 The Press Start 2P Project Authors (cody@zone38.net), with Reserved Font Name "Press Start 2P". |
| JetBrains Mono | Mono | Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono) |

## Using the .riv in an app

File > Export .riv downloads the document as a Rive `.riv`: shapes, pen paths, fill, stroke and gradients, Trim Path, text with its embedded font, images with their embedded bitmap, bones with their Bind (`Bone`, `RootBone`, `Skin`, `Tendon`, `Weight`), animations, State Machines (inputs and View Models) and listeners. It is tested in the official Rive runtime with `pnpm check:riv`. The exporter warnings say what is omitted or approximated; the note about binding the View Model is not a warning.

### React Native (rive-react-native)

Tested on 20/10/2026 with rive-react-native 9.8.6 on an Android emulator (API 35, RN 0.86, new architecture) inside an Expo SDK 57 app: loading, `AutoBind`, `setTextRunValue` and `onStateChanged` work. A menu button (`scripts/build-boton-continuar.ts`) was also tested with a real finger on a physical Android (vivo V2348, 21/10/2026). iOS, untested.

```bash
npx expo install rive-react-native   # in Expo a development build is needed (Expo Go will not do)
```

Expo does not treat `.riv` as an asset: add `metro.config.js` so you can `require('./x.riv')`:

```js
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('riv');
module.exports = config;
```

**There is no hover on touch.** In the first test (tutorial button, 20/10/2026), putting the finger down led to the hover state (it looks "pressed") and lifting it to `no hover`, but the click state, fired by a **Click** listener, never arrived. It was suspected that on release Pointer Up and Pointer Exit arrive together and the exit wins, but **it has not been confirmed**: on 21/10/2026, with a test `.riv` with separate Enter, Down, Up, Click and Exit listeners (`scripts/build-riv-listeners-test.ts`), rive-react-native 9.8.6 and rive-android 11.14.3, the Click DID arrive, on the Android emulator (API 35) and with a real finger on a vivo V2348: Click comes 1-7 ms after Up and Exit between 0 and 55 ms after Click, never before; if released outside the shape there is no Up or Click. The order of the gestures in the finger test is uncertain: Iván did the four requested and some extra, and only the event pattern of each gesture is taken as measured. So the cause of the original failure is still unknown (untested hypotheses: rive-android 11.10.0, which rive-react-native shipped back then, or the design of the tutorial's State Machine). For a mobile button, firing the action with **Pointer Down** still works, which is what the button in `scripts/build-boton-continuar.ts` uses (`pnpm check:boton`; with `PRESS_DELAY_MODEL=<file>` it also checks the `PRESS_DELAY_MS` of an app that declares it).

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
        // Without binding the View Model instance, the State Machine does not react (hover, clicks).
        dataBinding={AutoBind(true)}
        style={{ width: 240, height: 120 }}
      />
      {/* Text: the run carries the name of the document's text layer. */}
      <Button title="Cancelar" onPress={() => rive.current?.setTextRunValue('Text', 'Cancelar')} />
    </>
  );
}
```

- **autoBind**: the `.riv` carries the View Model with its default instance (the one the artboard has active in the editor). `dataBinding={AutoBind(true)}` (rive-react-native) or `autoBind: true` (rive-react) binds it. In the web runtime you need `artboard.bindViewModelInstance(instance)` and `machine.bindViewModelInstance(instance)`; `pnpm check:riv` measures that without that step the tutorial button does not hover.
- **View Model properties** (Boolean, Number, String, Enum and Trigger): `rive.current?.setBoolean('hover', true)`, `setNumber`, `setString`, `setEnum('modo', 'Opcion')` and `trigger('trig')`. The name is the property's name in the Data tab. A View Model Trigger is, in the runtime, a counter that each fire increments. On Android (rive-android 11.14.3, measured on 21/10/2026 on an emulator and a vivo), `trigger('trig')` from code with the State Machine idle does not change state until another event (a pointer or `fireState`) wakes it, and then several earlier fires count as one; with the machine already active, each `trigger` changes state in about 30-70 ms. `fireState` of the legacy input always works. The cause is not confirmed.
- **Inputs (legacy)**: `setInputState('State Machine 1', 'hover', true)` and `fireState('State Machine 1', 'click')`.
- **Text**: `setTextRunValue(name, value)`. The run of the exported text is named like the document's text layer (in the tutorial button, `Text`); rename it in Hierarchy before exporting if you want another name and do not repeat names between texts. It is checked in the web runtime with `artboard.textRun(name).text = value`.
- What animador's model does not have and therefore does not export: element property DataBind (right-click > Data Bind), converters, Color, List, Image, Artboard and nested View Model properties, Opaque Target, Drag, Focus and keyboard listeners, blend states and several fills or strokes per shape. Of the constraints only Distance exists (F73); the rest are F65.

## Using the Lottie in an app

Each animation is exported to a JSON. The loop mode travels in `meta.loop` and is applied by the player: `oneShot` is `loop = false`; `loop` and `pingPong` are `loop = true` (Ping-Pong is already baked into the JSON, forward and back). If the animation has a negative Playback Speed, `meta.direction` is `-1`: Lottie does not store the direction and it has to be requested from the player (`speed={-1}` in lottie-react-native, `setDirection(-1)` on web, negative speed on Android and iOS). The editor warns on export.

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

To control it from code: `const ref = useRef<LottieView>(null)` and `ref.current?.play()` / `reset()`.

### Android (lottie-android)

In the module's `build.gradle`: `implementation("com.airbnb.android:lottie:6.6.0")` (or the current version). Copy the JSON to `res/raw/` with a valid resource name (lowercase and underscores, e.g. `me_gusta_like.json`).

XML views:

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

Add the package with Swift Package Manager: `https://github.com/airbnb/lottie-spm`. Drag the JSON into the project (for example `cargando-spin.json`, without the intermediate `.lottie` so that `named:` finds it).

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

## MCP: animate from an agent

animador ships an [MCP](https://modelcontextprotocol.io) server that works directly on the model, engine and exporters, without opening the editor. An agent can create or open a document, import an SVG with its pivots, set keys, query the state at any instant, render a frame to PNG and export Lottie and `.riv`.

Register it in Claude Code (replace `<repo>` with the path to this repository):

```
claude mcp add animador -- node <repo>/mcp/launch.mjs
```

or, from the repository, `pnpm mcp` (stdio). Environment variables:

- `ANIMADOR_MCP_ROOTS`: folders it may read from and write to, separated by `;` on Windows and `:` elsewhere. Defaults to the folder it is launched from. Any path outside them is rejected.
- `CHROME_PATH`: Chrome used to render PNGs (default `C:/Program Files/Google/Chrome/Application/chrome.exe`). Without Chrome only `render_frame` fails.

Tools: `doc_new`, `doc_open`, `doc_save`, `svg_import`, `tree_get`, `animation_create`, `keyframe_set`, `state_at`, `render_frame`, `export_lottie` and `export_riv`. A node is given by id or name; an instant, by frame or seconds.

SVG pivots are read from a `<!-- pivot: x y -->` comment inside each `<g id>` or from a `<name>.pivots.json` next to the SVG (`{ "id": [x, y] }`) or from the `pivots` parameter of `svg_import`. File > Import SVG reads the comments only: the browser file picker cannot see a sibling file. `pnpm check:mcp` (with `pnpm dev` running) exercises the real server end to end. Plan and phases: [docs/mcp-plan.md](docs/mcp-plan.md) (in Spanish).

## Project structure

```
src/model        Own document (Artboard, Shape, Text, Group, Fill, Stroke, Trim Path, Animation, Track, Keyframe, State Machine, View Models, embedded fonts), layer tree and order, Align
src/text         Fonts (bundled and embedded, read with opentype.js) and text layout: measuring, line wrapping, glyph outlines, caret and selection
src/engine       Key evaluation over time, easings, loop modes and the State Machine engine (no React)
src/geometry     Matrices, primitives as béziers (same start as lottie-web), Trim Path and canvas-free hit-testing (listeners)
src/render       Canvas2D painting
src/export       Lottie exporter and the probe that reads what lottie-web paints
src/importers    SVG importer
src/presets      One-click presets
src/store        Editor state with undo/redo
src/features     Interface by area (toolbar, sidebar, data, stage, inspector, timeline, stateMachine, dialogs), with the logic in hooks
electron         Main process (main.ts), preload, native menu, app://animador protocol, recents and updates of the desktop app
src/platform     File port (browser or Electron), current file and "unsaved", native menu as data and bridge to the window
src/ui           Texts (labels.ts), shortcuts (shortcuts.ts), measures (layout.ts), color (color.ts) and theme (theme.ts, CSS variables in styles.css) in a single place
docs/rive-flujo.md  Map of the Rive flow the interface is based on
docs/tutorial-boton.md  The "Rive 101 - Build a simple button" button step by step in animador
docs/tutorial-gato.md   The kawaii black cat whose eyes follow the mouse, step by step (in Spanish)
```

## Roadmap

Pending, in `features.json`:

- **Rigging**: meshes (F62), Auto Trace (F63), weight brush and Auto Weight (F64), constraints (F65), feather (F66).
- **Rive features the model does not have** (F54): element property Data Bind (right-click > Data Bind), converters, nested View Models, Color, List, Image and Artboard properties, Opaque Target, Drag, Focus and keyboard listeners, blend states and several fills or strokes per shape.
