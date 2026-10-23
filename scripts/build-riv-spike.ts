// Genera examples/spike.riv y examples/spike.expected.json: lo que nuestro motor
// dice que debe pasar (valores de la animación en varios tiempos y una secuencia
// de la State Machine). scripts/check-riv.mjs lo compara con el runtime de Rive.
// Uso: pnpm exec vite-node scripts/build-riv-spike.ts
import { firstFill } from '../src/model/paints';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { evaluateProperty, frameAtTime } from '../src/engine/evaluate';
import { StateMachineInstance } from '../src/engine/stateMachine';
import { RIV_SPIKE, rivSpikeExample } from '../src/examples/rivSpikeExample';
import { exportRiv } from '../src/export/riv/serialize';
import { findNode } from '../src/model/tree';
import type { Artboard, Vec2 } from '../src/model/types';

const document = rivSpikeExample();
const artboard = document.artboards[0];
const rect = artboard.children.find((n) => n.name === RIV_SPIKE.shape)!;
const { bytes, warnings } = exportRiv(document);
if (warnings.length) throw new Error(`Avisos inesperados: ${warnings.join('; ')}`);

const sampleTimes = [0, 0.1, 0.25, 0.5, 0.6, 0.75, 0.9, 1];
const animationSamples = artboard.animations.flatMap((animation) =>
  sampleTimes.map((seconds) => {
    const frame = frameAtTime(animation, seconds);
    return {
      animation: animation.name,
      seconds,
      x: evaluateProperty(rect, animation, 'x', frame) as number,
      opacity: evaluateProperty(rect, animation, 'opacity', frame) as number,
    };
  }),
);

type Step = { op: 'advance'; seconds: number } | { op: 'set'; value: boolean } | { op: 'pointerMove'; point: Vec2 };

/** Ejecuta los pasos en nuestro motor y anota, tras cada advance, estado, input y valores del rectángulo. */
function trace(steps: Step[]) {
  const machine = artboard.stateMachines[0];
  const instance = new StateMachineInstance(artboard, machine);
  const input = machine.inputs[0];
  const layer = machine.layers[0];
  const stateName = (id: string | null) => {
    const state = layer.states.find((s) => s.id === id);
    return state?.kind === 'animation' ? state.name : state?.kind ?? null;
  };
  return steps.map((step) => {
    if (step.op === 'set') instance.setInput(input.id, step.value);
    if (step.op === 'pointerMove') instance.pointer('move', step.point);
    if (step.op !== 'advance') return { ...step };
    instance.advance(step.seconds);
    const pose: Artboard = instance.pose();
    const node = findNode(pose, rect.id)!;
    return { ...step, state: stateName(instance.snapshot().layers[0].stateId), hover: instance.getInput(input.id), x: node.transform.x, opacity: node.transform.opacity };
  });
}

const inputSteps: Step[] = [
  { op: 'advance', seconds: 0 },
  { op: 'set', value: true },
  { op: 'advance', seconds: 0 },
  { op: 'advance', seconds: 0.25 },
  { op: 'advance', seconds: 0.25 },
  { op: 'advance', seconds: 0.25 },
  { op: 'set', value: false },
  { op: 'advance', seconds: 0.1 },
];
const pointerSteps: Step[] = [
  { op: 'advance', seconds: 0 },
  { op: 'pointerMove', point: [100, 150] },
  { op: 'advance', seconds: 0 },
  { op: 'advance', seconds: 0.5 },
  { op: 'pointerMove', point: [380, 20] },
  { op: 'advance', seconds: 0.1 },
];

const expected = {
  artboard: artboard.name,
  size: [artboard.width, artboard.height],
  background: artboard.background,
  shape: { name: rect.name, color: rect.type === 'shape' && firstFill(rect)?.paint.kind === 'solid' ? (firstFill(rect)!.paint as { color: number[] }).color : null, y: rect.transform.y, width: 120, height: 80 },
  animations: artboard.animations.map((a) => a.name),
  stateMachine: artboard.stateMachines[0].name,
  inputs: artboard.stateMachines[0].inputs.map((i) => ({ name: i.name, type: i.type })),
  animationSamples,
  inputTrace: trace(inputSteps),
  pointerTrace: trace(pointerSteps),
};

const outDir = path.resolve('examples');
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, 'spike.riv'), bytes);
writeFileSync(path.join(outDir, 'spike.expected.json'), JSON.stringify(expected, null, 2));
console.log(`examples/spike.riv (${bytes.length} bytes) y examples/spike.expected.json`);
