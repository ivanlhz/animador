// Caso mínimo del spike .riv (fase 2b): un rectángulo, dos animaciones y una
// State Machine con un Boolean hover que cambian Pointer Enter y Pointer Exit.
import { EASING_PRESETS } from '../engine/easing';
import { createAnimation, createArtboard, createId, createShape } from '../model/factory';
import { upsertKeyframe } from '../model/keyframes';
import { firstFill } from '../model/paints';
import { addTransition, createAnimationState, createInput, createStateMachine, fixedState } from '../model/stateMachine';
import type { AnimDocument } from '../model/types';

export const RIV_SPIKE = {
  artboard: 'Spike',
  shape: 'Rect',
  idle: 'Idle',
  hover: 'Hover',
  machine: 'Button',
  input: 'hover',
} as const;

export function rivSpikeExample(): AnimDocument {
  const artboard = createArtboard(RIV_SPIKE.artboard, 400, 300);
  artboard.background = [0.9, 0.9, 0.9, 1];
  const rect = createShape({ kind: 'rectangle', width: 120, height: 80, cornerRadius: 0 }, { x: 100, y: 150 }, RIV_SPIKE.shape);
  firstFill(rect)!.paint = { kind: 'solid', color: [0, 0.2, 1, 1] };
  artboard.children.push(rect);

  const idle = createAnimation(RIV_SPIKE.idle, { durationFrames: 30, loop: 'oneShot' });
  upsertKeyframe(idle, rect.id, 'x', { id: createId('key'), frame: 0, value: 100, interpolation: { type: 'linear' } });
  upsertKeyframe(idle, rect.id, 'opacity', { id: createId('key'), frame: 0, value: 1, interpolation: { type: 'linear' } });

  const easeInOut = EASING_PRESETS.find((p) => p.id === 'easeInOut')!.interpolation;
  const hover = createAnimation(RIV_SPIKE.hover, { durationFrames: 60, loop: 'oneShot' });
  upsertKeyframe(hover, rect.id, 'x', { id: createId('key'), frame: 0, value: 100, interpolation: easeInOut });
  upsertKeyframe(hover, rect.id, 'x', { id: createId('key'), frame: 60, value: 300, interpolation: { type: 'linear' } });
  upsertKeyframe(hover, rect.id, 'opacity', { id: createId('key'), frame: 0, value: 1, interpolation: { type: 'linear' } });
  upsertKeyframe(hover, rect.id, 'opacity', { id: createId('key'), frame: 60, value: 0.3, interpolation: { type: 'linear' } });
  artboard.animations.push(idle, hover);

  const machine = createStateMachine(RIV_SPIKE.machine);
  const input = createInput('boolean', RIV_SPIKE.input);
  machine.inputs.push(input);
  const layer = machine.layers[0];
  const idleState = createAnimationState(idle.id, RIV_SPIKE.idle, [240, 60]);
  const hoverState = createAnimationState(hover.id, RIV_SPIKE.hover, [440, 60]);
  layer.states.push(idleState, hoverState);
  addTransition(layer, fixedState(layer, 'entry').id, idleState.id);
  addTransition(layer, idleState.id, hoverState.id)!.conditions.push({ id: createId('cond'), inputId: input.id, op: '==', value: true });
  addTransition(layer, hoverState.id, idleState.id)!.conditions.push({ id: createId('cond'), inputId: input.id, op: '==', value: false });
  machine.listeners.push(
    { id: createId('listener'), name: 'Enter', targetId: rect.id, event: 'pointerEnter', actions: [{ id: createId('action'), inputId: input.id, type: 'setBoolean', value: true }] },
    { id: createId('listener'), name: 'Exit', targetId: rect.id, event: 'pointerExit', actions: [{ id: createId('action'), inputId: input.id, type: 'setBoolean', value: false }] },
  );
  artboard.stateMachines.push(machine);
  return { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
}
