// El botón del tutorial Rive 101, exportado a .riv, en el runtime oficial y medido en píxeles
// como hace scripts/check-tutorial-button.mjs con el motor: ancho y color del botón en reposo,
// con hover (110 %, azul), y el rebote de cada pulsación, que se repite pulsación tras pulsación
// (click y click 2 alternan con el Trigger del View Model). El texto del botón va en el .riv: se comprueba que se ve.

/** Se ejecuta en el navegador. */
async function inPage() {
  const MEASURE_ROW = 408; // fuera de las esquinas redondeadas (hasta 406) y por encima de las letras (desde 412)
  const { default: RiveCanvas } = await import('/canvas_advanced.mjs');
  window.__rive ??= await RiveCanvas({ locateFile: () => '/rive.wasm' });
  const rive = window.__rive;
  const file = await rive.load(new Uint8Array(await (await fetch('/boton-rive101.riv')).arrayBuffer()));
  if (!file) return { loaded: false };
  const width = 390;
  const height = 844;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const renderer = rive.makeRenderer(canvas, false);
  let artboard = file.artboardByIndex(0);
  let machine;
  const start = (bind) => {
    artboard = file.artboardByIndex(0);
    machine = new rive.StateMachineInstance(artboard.stateMachineByIndex(0), artboard);
    if (!bind) return;
    const instance = file.defaultArtboardViewModel(artboard).defaultInstance();
    artboard.bindViewModelInstance(instance);
    machine.bindViewModelInstance(instance);
  };
  start(true);

  /** Ancho del tramo continuo no blanco de una fila por encima del texto del botón, y el color a 90 px a la izquierda del centro. */
  const measure = () => {
    renderer.clear();
    renderer.save();
    renderer.align(rive.Fit.none, rive.Alignment.topLeft, { minX: 0, minY: 0, maxX: width, maxY: height }, artboard.bounds);
    artboard.draw(renderer);
    renderer.restore();
    renderer.flush();
    rive.resolveAnimationFrame();
    const row = context.getImageData(0, MEASURE_ROW, width, 1).data;
    const ink = (x) => row[x * 4] < 200 || row[x * 4 + 1] < 200 || row[x * 4 + 2] < 200;
    let left = 195;
    let right = 195;
    while (left > 0 && ink(left - 1)) left--;
    while (right < width - 1 && ink(right + 1)) right++;
    // Píxeles claros (el texto blanco) en el centro del botón en reposo.
    const middle = context.getImageData(135, 410, 120, 24).data;
    let light = 0;
    for (let i = 0; i < middle.length; i += 4) if (middle[i] > 160 && middle[i + 1] > 160 && middle[i + 2] > 160) light++;
    return { width: ink(195) ? right - left + 1 : 0, color: [row[105 * 4], row[105 * 4 + 1], row[105 * 4 + 2]], light };
  };
  const play = (seconds, step) => {
    const measures = [];
    const changed = [];
    for (let t = 0; t < seconds - 1e-9; t += step) {
      machine.advanceAndApply(step);
      for (let i = 0; i < machine.stateChangedCount(); i++) changed.push(machine.stateChangedNameByIndex(i));
      measures.push(measure());
    }
    return { measures, changed, last: measures[measures.length - 1] };
  };

  const result = {};
  // Sin enlazar ninguna instancia del View Model, las condiciones y las acciones no tienen datos.
  start(false);
  machine.advanceAndApply(0);
  machine.pointerMove(195, 422, 0);
  result.unbound = play(0.7, 0.1).last;
  start(true);
  machine.advanceAndApply(0);
  result.idle = measure();
  machine.pointerMove(195, 422, 0);
  result.hover = play(0.7, 0.1).last;
  result.presses = [];
  for (let i = 0; i < 3; i++) {
    machine.pointerDown(195, 422, 0);
    const down = play(0.5, 0.02);
    machine.pointerUp(195, 422, 0);
    const rest = play(0.4, 0.1);
    result.presses.push({ minWidth: Math.min(...down.measures.map((m) => m.width)), changed: down.changed, settled: rest.last });
  }
  machine.pointerExit(400, 800, 0);
  result.left = play(0.7, 0.1).last;
  return { loaded: true, ...result };
}

export async function runTutorial({ page, check }) {
  const r = await page.evaluate(inPage);
  check('boton-rive101: el runtime carga el .riv con su State Machine y su View Model', r.loaded);
  if (!r.loaded) return;
  const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
  const closeColor = (c, want, tolerance) => c.every((v, i) => near(v, want[i], tolerance));
  check('boton-rive101: sin enlazar el View Model el hover no ocurre (240 px, negro): el runtime exige bindViewModelInstance', near(r.unbound.width, 240, 1) && closeColor(r.unbound.color, [0, 0, 0], 4), `${r.unbound.width} px, color ${r.unbound.color}`);
  check('boton-rive101: el texto blanco se ve sobre el botón en reposo', r.idle.light > 100, `${r.idle.light} píxeles claros`);
  check('boton-rive101: reposo, 240 px de ancho y negro', near(r.idle.width, 240, 1) && closeColor(r.idle.color, [0, 0, 0], 4), `${r.idle.width} px, color ${r.idle.color}`);
  check('boton-rive101: hover, 110 % (264 px) y azul #2563EB', near(r.hover.width, 264, 1) && closeColor(r.hover.color, [37, 99, 235], 8), `${r.hover.width} px, color ${r.hover.color}`);
  r.presses.forEach((press, i) => {
    check(`boton-rive101: pulsación ${i + 1} (${i % 2 === 0 ? 'click' : 'click 2'}), el estado cambia y el botón rebota por debajo del 96 % de 264 px`, press.changed.length > 0 && press.minWidth < 264 * 0.96, `cambios [${press.changed}], mínimo ${press.minWidth} px`);
    check(`boton-rive101: pulsación ${i + 1}, tras el rebote vuelve al hover (264 px, azul)`, near(press.settled.width, 264, 1) && closeColor(press.settled.color, [37, 99, 235], 8), `${press.settled.width} px, color ${press.settled.color}`);
  });
  check('boton-rive101: al salir el puntero vuelve a 240 px y negro', near(r.left.width, 240, 1) && closeColor(r.left.color, [0, 0, 0], 8), `${r.left.width} px, color ${r.left.color}`);
}
