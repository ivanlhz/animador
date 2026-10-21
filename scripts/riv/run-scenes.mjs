// Ejecuta las escenas de scripts/riv/ en el runtime oficial dentro de Chrome y las
// compara con lo que calculó nuestro motor (build-scenes.ts):
// - la matriz de mundo de cada nodo (artboard.node(nombre).worldTransform());
// - los píxeles del canvas: el runtime pinta su artboard y nuestro renderer la pose del
//   motor en otro canvas del mismo Chrome; se cuentan los píxeles que difieren;
// - en las trazas de State Machine, el último estado que informa el runtime y los
//   valores de los inputs Boolean y Number.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

/** Máxima diferencia admitida entre las matrices de mundo (a b c d, y luego tx ty). */
const LINEAR_TOLERANCE = 0.002;
const TRANSLATION_TOLERANCE = 0.02;
/** Un píxel cuenta como distinto si algún canal difiere más que esto (de 255). */
const PIXEL_THRESHOLD = 40;
/** Diferencia máxima por canal (de 255) al componer sobre un fondo de color: el alpha del runtime es de 8 bits. */
const BACKDROP_TOLERANCE = 3;
/** Fracción máxima de píxeles distintos: los bordes con antialiasing y las constantes de curva dan algunos. */
const PIXEL_FRACTION = 0.0001;

/** Corre una escena en la página. Se ejecuta en el navegador: no puede usar nada de este módulo. */
async function inPage(scene) {
  const { default: RiveCanvas } = await import('/canvas_advanced.mjs');
  window.__rive ??= await RiveCanvas({ locateFile: () => '/rive.wasm' });
  const rive = window.__rive;
  const file = await rive.load(new Uint8Array(await (await fetch(`/scene/${scene.riv}`)).arrayBuffer()));
  if (!file) return { loaded: false };
  const [width, height] = scene.size;
  await window.animador.prepare(scene.fonts, scene.families, scene.images);

  const runtimeCanvas = document.createElement('canvas');
  const ourCanvas = document.createElement('canvas');
  for (const canvas of [runtimeCanvas, ourCanvas]) {
    canvas.width = width;
    canvas.height = height;
  }
  // Los dos canvas por software: el de GPU antialiasea distinto y Chrome cambia de uno a otro tras las primeras lecturas.
  runtimeCanvas.getContext('2d', { willReadFrequently: true });
  const renderer = rive.makeRenderer(runtimeCanvas, false);
  const pixels = (canvas) => canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;

  const paintRuntime = (artboard) => {
    renderer.clear();
    renderer.save();
    renderer.align(rive.Fit.none, rive.Alignment.topLeft, { minX: 0, minY: 0, maxX: width, maxY: height }, artboard.bounds);
    artboard.draw(renderer);
    renderer.restore();
    renderer.flush();
    rive.resolveAnimationFrame();
  };

  /** Pinta los dos lados y los compara; devuelve la medida y, si se pide, las tres imágenes de la hoja de evidencia. */
  const comparePixels = (artboard, pose) => {
    paintRuntime(artboard);
    window.animador.draw(ourCanvas, pose);
    const a = pixels(ourCanvas);
    const b = pixels(runtimeCanvas);
    let bad = 0;
    let max = 0;
    // Píxeles del runtime que no son el fondo: una escena con imágenes que no pinta nada compararía vacío con vacío.
    let inked = 0;
    const diff = new Uint8ClampedArray(a.length);
    for (let i = 0; i < a.length; i += 4) {
      let d = 0;
      for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a[i + c] - b[i + c]));
      if (d > max) max = d;
      if (d > scene.pixelThreshold) bad++;
      if (Math.abs(b[i] - scene.background[0] * 255) > 8 || Math.abs(b[i + 1] - scene.background[1] * 255) > 8 || Math.abs(b[i + 2] - scene.background[2] * 255) > 8) inked++;
      const shade = 255 - Math.min(255, d * 4);
      diff[i] = 255;
      diff[i + 1] = shade;
      diff[i + 2] = shade;
      diff[i + 3] = 255;
    }
    return { bad: bad / (a.length / 4), max, inked, diff };
  };

  const matrices = (artboard, names) => {
    const result = {};
    for (const name of names) {
      try {
        const m = artboard.node(name).worldTransform();
        result[name] = [m.xx, m.xy, m.yx, m.yy, m.tx, m.ty];
        m.delete?.();
      } catch {
        result[name] = null;
      }
    }
    return result;
  };

  const sheetRows = [];
  const record = (label, artboard, pose, extra) => {
    const compared = comparePixels(artboard, pose);
    sheetRows.push({ label, ours: new ImageData(new Uint8ClampedArray(pixels(ourCanvas)), width, height), runtime: new ImageData(new Uint8ClampedArray(pixels(runtimeCanvas)), width, height), diff: new ImageData(compared.diff, width, height) });
    return { label, bad: compared.bad, max: compared.max, inked: compared.inked, ...extra };
  };

  const results = [];
  for (const probe of scene.probes) {
    if (probe.kind === 'textRun') {
      const artboard = file.artboardByName(scene.artboard);
      // Un run que no existe se informa como FALLO de la escena, sin cortar las siguientes.
      const missingRuns = [];
      for (const change of probe.changes) {
        const run = artboard.textRun(change.node);
        if (run) run.text = change.text;
        else missingRuns.push(change.node);
      }
      artboard.advance(0);
      results.push(record(`${probe.label}`, artboard, probe.pose, { matrices: matrices(artboard, Object.keys(probe.matrices)), expectedMatrices: probe.matrices, missingRuns }));
      artboard.delete();
    } else if (probe.kind === 'animation') {
      for (const sample of probe.samples) {
        const artboard = file.artboardByName(scene.artboard);
        const instance = new rive.LinearAnimationInstance(artboard.animationByName(probe.animation), artboard);
        instance.advance(sample.seconds);
        instance.apply(1);
        artboard.advance(0);
        const names = Object.keys(sample.matrices);
        results.push(record(`${probe.animation} t=${sample.seconds}s`, artboard, sample.pose, { matrices: matrices(artboard, names), expectedMatrices: sample.matrices }));
        instance.delete();
        artboard.delete();
      }
    } else {
      const artboard = file.artboardByName(scene.artboard);
      const machine = new rive.StateMachineInstance(artboard.stateMachineByName(probe.machine), artboard);
      // Con View Model, la instancia por defecto del artboard se enlaza al artboard y a la máquina (como autoBind en rive-react).
      let instance = null;
      if (probe.viewModel) {
        instance = file.defaultArtboardViewModel(artboard).defaultInstance();
        artboard.bindViewModelInstance(instance);
        machine.bindViewModelInstance(instance);
      }
      const readProperty = (name, type) => (instance[type](name) ? instance[type](name).value : undefined);
      const propertyType = (name) => probe.viewModel.properties.find((p) => p.name === name).type;
      const inputs = new Map();
      for (let i = 0; i < machine.inputCount(); i++) {
        const raw = machine.input(i);
        inputs.set(raw.name, raw.type === rive.SMIInput.bool ? raw.asBool() : raw.type === rive.SMIInput.number ? raw.asNumber() : raw.asTrigger());
      }
      let state = null;
      probe.steps.forEach((step, index) => {
        if (step.op === 'set') inputs.get(step.input).value = step.value;
        else if (step.op === 'fire') inputs.get(step.input).fire();
        else if (step.op === 'setProp') instance[propertyType(step.property)](step.property).value = step.value;
        else if (step.op === 'fireProp') instance.trigger(step.property).trigger();
        else if (step.op === 'pointer') {
          const [x, y] = step.point ?? [-1000, -1000];
          if (step.kind === 'move') machine.pointerMove(x, y, 0);
          else if (step.kind === 'down') machine.pointerDown(x, y, 0);
          else if (step.kind === 'up') machine.pointerUp(x, y, 0);
          else machine.pointerExit(x, y, 0);
        } else {
          machine.advanceAndApply(step.seconds);
          const changed = [];
          for (let i = 0; i < machine.stateChangedCount(); i++) {
            state = machine.stateChangedNameByIndex(i);
            changed.push(state);
          }
          const values = {};
          for (const name of Object.keys(step.expected.inputs)) {
            const input = inputs.get(name);
            if (input.type !== rive.SMIInput.trigger) values[name] = input.value;
          }
          const properties = {};
          for (const name of Object.keys(step.expected.properties ?? {})) properties[name] = readProperty(name, propertyType(name));
          const names = Object.keys(step.expected.matrices);
          results.push(
            record(`${probe.label} paso ${index} (advance ${step.seconds}s)`, artboard, step.expected.pose, {
              matrices: matrices(artboard, names),
              expectedMatrices: step.expected.matrices,
              changed,
              expectedLayers: step.expected.layers,
              state: probe.states ? state : undefined,
              expectedState: probe.states ? step.expected.state : undefined,
              inputs: values,
              properties,
              expectedProperties: step.expected.properties,
              expectedInputs: step.expected.inputs,
            }),
          );
        }
      });
      machine.delete();
      artboard.delete();
    }
  }

  // Fondo de color tras el artboard: lo que el runtime pinta, compuesto sobre él, en píxeles concretos.
  const backdropSamples = [];
  if (scene.backdrop) {
    const artboard = file.artboardByName(scene.artboard);
    artboard.advance(0);
    paintRuntime(artboard);
    const composite = document.createElement('canvas');
    composite.width = width;
    composite.height = height;
    const compositeContext = composite.getContext('2d', { willReadFrequently: true });
    compositeContext.fillStyle = `rgb(${scene.backdrop.color.join(',')})`;
    compositeContext.fillRect(0, 0, width, height);
    compositeContext.drawImage(runtimeCanvas, 0, 0);
    for (const sample of scene.backdrop.samples) {
      const [r, g, b] = compositeContext.getImageData(sample.point[0], sample.point[1], 1, 1).data;
      backdropSamples.push({ label: sample.label, got: [r, g, b], expected: sample.rgb });
    }
    artboard.delete();
  }

  // Hoja de evidencia: una fila por muestra (nuestro motor | runtime | diferencia), a media escala.
  const scale = 0.5;
  const sheet = document.createElement('canvas');
  const cellW = Math.round(width * scale);
  const cellH = Math.round(height * scale);
  sheet.width = cellW * 3 + 40;
  sheet.height = (cellH + 14) * Math.max(1, sheetRows.length);
  const context = sheet.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, sheet.width, sheet.height);
  const put = (image, x, y) => {
    const tmp = document.createElement('canvas');
    tmp.width = width;
    tmp.height = height;
    tmp.getContext('2d').putImageData(image, 0, 0);
    context.drawImage(tmp, x, y, cellW, cellH);
  };
  sheetRows.forEach((row, i) => {
    const y = i * (cellH + 14) + 12;
    context.fillStyle = '#000';
    context.font = '10px sans-serif';
    context.fillText(`${row.label}   [motor | runtime | diferencia x4]`, 2, y - 2);
    put(row.ours, 0, y);
    put(row.runtime, cellW + 20, y);
    put(row.diff, cellW * 2 + 40, y);
  });
  return { loaded: true, results, backdropSamples, sheet: sheet.toDataURL('image/png') };
}

export async function runScenes({ page, manifest, check, evidenceDir }) {
  for (const scene of manifest) {
    const observed = await page.evaluate(inPage, { ...scene, pixelThreshold: PIXEL_THRESHOLD });
    check(`${scene.name}: el runtime carga el .riv`, observed.loaded, `${scene.bytes} bytes`);
    check(
      `${scene.name}: avisos del exportador`,
      JSON.stringify(scene.warnings) === JSON.stringify(scene.expectedWarnings),
      scene.warnings.length ? scene.warnings.join(' | ') : 'ninguno',
    );
    if (!observed.loaded) continue;
    for (const result of observed.results) {
      const label = `${scene.name}: ${result.label}`;
      if (process.env.RIV_TRACE && result.expectedLayers) console.log(`TRAZA ${label}: runtime [${result.changed}] motor [${result.expectedLayers}] x(A)=${result.matrices.A?.[4]?.toFixed(1)} motor ${result.expectedMatrices.A?.[4]?.toFixed(1)}`);
      const worst = { linear: 0, translation: 0, node: '', detail: '' };
      let missing = '';
      for (const [name, expected] of Object.entries(result.expectedMatrices)) {
        const got = result.matrices[name];
        if (!got) {
          missing ||= name;
          continue;
        }
        expected.forEach((value, i) => {
          const error = Math.abs(value - got[i]);
          const kind = i < 4 ? 'linear' : 'translation';
          if (error > worst[kind]) {
            worst[kind] = error;
            worst.node = name;
            worst.detail = `runtime [${got.map((v) => v.toFixed(2))}], motor [${expected.map((v) => v.toFixed(2))}]`;
          }
        });
      }
      const matricesOk = !missing && worst.linear <= LINEAR_TOLERANCE && worst.translation <= TRANSLATION_TOLERANCE;
      check(
        `${label}: matrices de mundo`,
        matricesOk,
        missing ? `nodo ${missing} no encontrado en el runtime` : `error máx. ${worst.linear.toExponential(1)} / ${worst.translation.toFixed(4)} px (${worst.node}${matricesOk ? '' : `: ${worst.detail}; cambios del runtime [${result.changed ?? ''}], estados del motor [${result.expectedLayers ?? ''}]`})`,
      );
      if (result.missingRuns) check(`${label}: runs de texto por nombre`, result.missingRuns.length === 0, result.missingRuns.length ? `run ${result.missingRuns.join(', ')} no encontrado en el runtime` : 'todos encontrados');
      const limit = scene.pixelFraction ?? PIXEL_FRACTION;
      if (scene.images.length > 0) check(`${label}: el runtime pinta la imagen`, result.inked > 500, `${result.inked} píxeles distintos del fondo`);
      check(`${label}: píxeles`, result.bad <= limit, `${(result.bad * 100).toFixed(3)} % distintos (máx. canal ${result.max}), límite ${limit * 100} %`);
      if (result.expectedState !== undefined && result.expectedState !== null) check(`${label}: estado`, result.state === result.expectedState, `runtime ${result.state}, motor ${result.expectedState}`);
      if (result.expectedProperties && Object.keys(result.expectedProperties).length) {
        const wrong = Object.entries(result.properties).filter(([name, value]) => value !== result.expectedProperties[name]);
        check(`${label}: propiedades del View Model`, wrong.length === 0, wrong.length ? wrong.map(([name, value]) => `${name}: runtime ${value}, motor ${result.expectedProperties[name]}`).join('; ') : JSON.stringify(result.properties));
      }
      if (result.expectedInputs) {
        const wrong = Object.entries(result.inputs).filter(([name, value]) => value !== result.expectedInputs[name]);
        check(`${label}: inputs`, wrong.length === 0, wrong.length ? wrong.map(([name, value]) => `${name}: runtime ${value}, motor ${result.expectedInputs[name]}`).join('; ') : JSON.stringify(result.inputs));
      }
    }
    for (const sample of observed.backdropSamples) {
      const off = Math.max(...sample.got.map((value, i) => Math.abs(value - sample.expected[i])));
      check(`${scene.name}: sobre fondo de color, ${sample.label}`, off <= BACKDROP_TOLERANCE, `runtime rgb(${sample.got}), esperado rgb(${sample.expected})`);
    }
    if (evidenceDir) {
      mkdirSync(evidenceDir, { recursive: true });
      writeFileSync(path.join(evidenceDir, `riv-${scene.name}.png`), Buffer.from(observed.sheet.split(',')[1], 'base64'));
    }
  }
}
