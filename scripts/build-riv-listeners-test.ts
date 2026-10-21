// .riv de prueba para medir en un móvil qué eventos de puntero llegan de verdad (Pointer Enter, Down, Up,
// Click y Exit) y si un disparo desde el código (Trigger del View Model e input Trigger legacy) cambia de
// estado. Cada evento tiene su layer: dos estados que se alternan con cada disparo (como click / click 2
// del tutorial), así cada evento deja una entrada en onStateChanged y un cuadro de color distinto.
// Uso: pnpm exec vite-node scripts/build-riv-listeners-test.ts <salida.riv>
import { writeFileSync } from 'node:fs';
import './register-fonts-node';
import { exportRiv } from '../src/export/riv/serialize';
import { createAnimation, createArtboard, createFill, createId, createShape, createViewModel } from '../src/model/factory';
import { upsertKeyframe } from '../src/model/keyframes';
import { addTransition, createAnimationState, createInput, createLayer, createStateMachine, fixedState } from '../src/model/stateMachine';
import { addProperty, createProperty } from '../src/model/viewModel';
import type { Rgba, TransitionCondition } from '../src/model/types';

const out = process.argv[2];
if (!out) throw new Error('Uso: vite-node scripts/build-riv-listeners-test.ts <salida.riv>');

const artboard = createArtboard('Prueba', 400, 300);
artboard.background = [1, 1, 1, 1];
const viewModel = createViewModel('PruebaVM');
artboard.viewModelId = viewModel.id;
artboard.viewModelInstanceId = viewModel.instances[0].id;

const target = createShape({ kind: 'rectangle', width: 360, height: 160, cornerRadius: 16 }, { x: 200, y: 200 }, 'zona');
target.fill = createFill([0.85, 0.85, 0.9, 1]);
artboard.children.push(target);

const machine = createStateMachine('State Machine 1');
machine.layers = [];
artboard.stateMachines = [machine];

// Cada layer: un cuadro indicador con dos colores (A y B) y un disparo que los alterna.
const EVENTS = [
  { name: 'enter', event: 'pointerEnter', color: [0.5, 0.5, 0.5, 1] },
  { name: 'down', event: 'pointerDown', color: [0.85, 0.1, 0.1, 1] },
  { name: 'up', event: 'pointerUp', color: [0.1, 0.3, 0.9, 1] },
  { name: 'click', event: 'click', color: [0.1, 0.65, 0.2, 1] },
  { name: 'exit', event: 'pointerExit', color: [0.95, 0.55, 0.05, 1] },
  { name: 'trig', event: null, color: [0.6, 0.1, 0.7, 1] },
  { name: 'legacy', event: null, color: [0.1, 0.7, 0.7, 1] },
] as const;

const lighter = (c: Rgba): Rgba => [c[0] + (1 - c[0]) * 0.65, c[1] + (1 - c[1]) * 0.65, c[2] + (1 - c[2]) * 0.65, 1];
const legacyInput = createInput('trigger', 'legacy');
machine.inputs.push(legacyInput);

EVENTS.forEach((spec, index) => {
  const square = createShape({ kind: 'rectangle', width: 44, height: 44, cornerRadius: 6 }, { x: 40 + index * 54, y: 40 }, `cuadro ${spec.name}`);
  square.fill = createFill(lighter(spec.color));
  artboard.children.push(square);
  const colorAnimation = (suffix: string, color: Rgba) => {
    const anim = createAnimation(`${spec.name}-${suffix}`, { durationFrames: 10 });
    upsertKeyframe(anim, square.id, 'fillColor', { id: createId('key'), frame: 0, value: color, interpolation: { type: 'linear' } });
    artboard.animations.push(anim);
    return anim;
  };
  const animA = colorAnimation('a', spec.color);
  const animB = colorAnimation('b', lighter(spec.color));

  const layer = createLayer(spec.name);
  machine.layers.push(layer);
  const a = createAnimationState(animA.id, animA.name, [260, 60]);
  const b = createAnimationState(animB.id, animB.name, [260, 200]);
  layer.states.push(a, b);

  let condition: () => TransitionCondition;
  if (spec.name === 'legacy') {
    condition = () => ({ id: createId('cond'), inputId: legacyInput.id });
  } else {
    const property = addProperty(viewModel, createProperty('trigger', spec.name));
    condition = () => ({ id: createId('cond'), propertyId: property.id });
    if (spec.event) {
      machine.listeners.push({ id: createId('listener'), name: spec.name, targetId: target.id, event: spec.event, actions: [{ id: createId('action'), propertyId: property.id, type: 'fireProperty' }] });
    }
  }
  for (const [from, to] of [
    [fixedState(layer, 'entry'), a],
    [a, b],
    [b, a],
  ] as const) {
    addTransition(layer, from.id, to.id)!.conditions.push(condition());
  }
});

const { bytes, warnings } = exportRiv({ version: 1, viewModels: [viewModel], artboards: [artboard], defaultInterpolation: { type: 'linear' } });
writeFileSync(out, bytes);
console.log(JSON.stringify({ bytes: bytes.length, warnings, layers: EVENTS.map((e) => e.name) }));
