// Formato de proyecto .anim.json y autoguardado en localStorage.
import { operatorsFor } from '../model/stateMachine';
import { findNode } from '../model/tree';
import { LISTENER_EVENTS, type AnimDocument, type Animation, type Artboard, type ConditionOperator, type InputType, type LayerState, type ListenerAction, type SceneNode, type StateMachine } from '../model/types';

export const PROJECT_FORMAT = 'animador';
export const PROJECT_EXTENSION = '.anim.json';
export const AUTOSAVE_KEY = 'animador:autosave';

interface ProjectFile {
  format: typeof PROJECT_FORMAT;
  version: 1;
  savedAt: string;
  document: AnimDocument;
}

export function serializeProject(document: AnimDocument): string {
  const file: ProjectFile = { format: PROJECT_FORMAT, version: 1, savedAt: new Date().toISOString(), document };
  return JSON.stringify(file, null, 2);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function assertNode(node: unknown, path: string): asserts node is SceneNode {
  if (!isObject(node) || typeof node.id !== 'string' || (node.type !== 'shape' && node.type !== 'group')) {
    throw new Error(`Capa no válida en ${path}`);
  }
  const transform = node.transform;
  if (!isObject(transform) || !['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity', 'originX', 'originY'].every((k) => isNumber(transform[k]))) {
    throw new Error(`Transform no válido en ${path}`);
  }
  if (node.locked !== undefined && typeof node.locked !== 'boolean') throw new Error(`Bloqueo no válido en ${path}`);
  for (const key of ['lockAspect', 'lockScale'] as const) {
    if (node[key] !== undefined && typeof node[key] !== 'boolean') throw new Error(`Proporción no válida en ${path}`);
  }
  if (node.type === 'group') {
    if (!Array.isArray(node.children)) throw new Error(`Grupo sin children en ${path}`);
    node.children.forEach((child, i) => assertNode(child, `${path}.children[${i}]`));
  } else if (!isObject(node.geometry) || !isObject(node.fill) || !isObject(node.stroke) || !isObject(node.trim)) {
    throw new Error(`Forma incompleta en ${path}`);
  }
}

function assertAnimation(animation: unknown, path: string): asserts animation is Animation {
  if (!isObject(animation) || typeof animation.id !== 'string' || !isNumber(animation.fps) || !isNumber(animation.durationFrames) || !Array.isArray(animation.tracks)) {
    throw new Error(`Animación no válida en ${path}`);
  }
}

const isTimeAmount = (value: unknown) => isObject(value) && isNumber(value.value) && value.value >= 0 && (value.unit === 'ms' || value.unit === 'percent');

function assertCondition(condition: unknown, inputs: Map<string, InputType>, path: string): void {
  const fail = () => {
    throw new Error(`Condición no válida en ${path}`);
  };
  if (!isObject(condition) || typeof condition.id !== 'string' || typeof condition.inputId !== 'string') return fail();
  const type = inputs.get(condition.inputId);
  if (!type) return fail();
  if (type === 'trigger') {
    if (condition.op !== undefined || condition.value !== undefined) fail();
    return;
  }
  if (!operatorsFor(type).includes(condition.op as ConditionOperator)) fail();
  if (type === 'boolean' ? typeof condition.value !== 'boolean' : !isNumber(condition.value)) fail();
}

function assertLayer(layer: unknown, inputs: Map<string, InputType>, animationIds: Set<string>, path: string): void {
  if (!isObject(layer) || typeof layer.id !== 'string' || typeof layer.name !== 'string' || !Array.isArray(layer.states) || !Array.isArray(layer.transitions)) {
    throw new Error(`Layer no válida en ${path}`);
  }
  const kinds = layer.states.map((state) => (isObject(state) ? state.kind : undefined));
  if (!['entry', 'anyState', 'exit'].every((kind) => kinds.filter((k) => k === kind).length === 1)) {
    throw new Error(`Layer no válida en ${path}: necesita un Entry, un Any State y un Exit`);
  }
  layer.states.forEach((state, i) => {
    const valid =
      isObject(state) &&
      typeof state.id === 'string' &&
      Array.isArray(state.position) &&
      state.position.length === 2 &&
      state.position.every(isNumber) &&
      (state.kind !== 'animation' ||
        (typeof state.name === 'string' && isNumber(state.speed) && (state.animationId === null || (typeof state.animationId === 'string' && animationIds.has(state.animationId)))));
    if (!valid) throw new Error(`Estado no válido en ${path}.states[${i}]`);
  });
  const states = new Map(layer.states.map((state) => [(state as LayerState).id, state as LayerState]));
  layer.transitions.forEach((transition, i) => {
    const at = `${path}.transitions[${i}]`;
    const valid =
      isObject(transition) &&
      typeof transition.id === 'string' &&
      states.has(transition.fromId as string) &&
      states.has(transition.toId as string) &&
      states.get(transition.fromId as string)!.kind !== 'exit' &&
      !['entry', 'anyState'].includes(states.get(transition.toId as string)!.kind) &&
      isTimeAmount(transition.duration) &&
      (transition.exitTime === undefined || isTimeAmount(transition.exitTime)) &&
      isObject(transition.interpolation) &&
      Array.isArray(transition.conditions);
    if (!valid) throw new Error(`Transición no válida en ${at}`);
    (transition.conditions as unknown[]).forEach((condition, j) => assertCondition(condition, inputs, `${at}.conditions[${j}]`));
  });
}

const ACTION_INPUT: Record<ListenerAction['type'], InputType> = { setBoolean: 'boolean', toggleBoolean: 'boolean', setNumber: 'number', fireTrigger: 'trigger' };

function assertListener(listener: unknown, inputs: Map<string, InputType>, artboard: Artboard, path: string): void {
  const valid =
    isObject(listener) &&
    typeof listener.id === 'string' &&
    typeof listener.name === 'string' &&
    (listener.targetId === null || (typeof listener.targetId === 'string' && findNode(artboard, listener.targetId) !== null)) &&
    (LISTENER_EVENTS as readonly unknown[]).includes(listener.event) &&
    Array.isArray(listener.actions) &&
    listener.actions.every((action) => {
      if (!isObject(action) || typeof action.id !== 'string' || typeof action.inputId !== 'string') return false;
      const expected = ACTION_INPUT[action.type as ListenerAction['type']];
      if (!expected || inputs.get(action.inputId) !== expected) return false;
      if (action.type === 'setBoolean') return typeof action.value === 'boolean';
      if (action.type === 'setNumber') return isNumber(action.value);
      return true;
    });
  if (!valid) throw new Error(`Listener no válido en ${path}`);
}

function assertStateMachine(machine: unknown, artboard: Artboard, path: string): asserts machine is StateMachine {
  if (!isObject(machine) || typeof machine.id !== 'string' || typeof machine.name !== 'string' || !Array.isArray(machine.layers) || !Array.isArray(machine.inputs) || !Array.isArray(machine.listeners)) {
    throw new Error(`State Machine no válida en ${path}`);
  }
  const inputs = new Map<string, InputType>();
  machine.inputs.forEach((input, i) => {
    const valid =
      isObject(input) &&
      typeof input.id === 'string' &&
      typeof input.name === 'string' &&
      ((input.type === 'boolean' && typeof input.defaultValue === 'boolean') || (input.type === 'number' && isNumber(input.defaultValue)) || input.type === 'trigger');
    if (!valid) throw new Error(`Input no válido en ${path}.inputs[${i}]`);
    inputs.set(input.id as string, input.type as InputType);
  });
  const animationIds = new Set(artboard.animations.map((a) => a.id));
  machine.layers.forEach((layer, i) => assertLayer(layer, inputs, animationIds, `${path}.layers[${i}]`));
  machine.listeners.forEach((listener, i) => assertListener(listener, inputs, artboard, `${path}.listeners[${i}]`));
}

function assertArtboard(artboard: unknown, path: string): asserts artboard is Artboard {
  if (!isObject(artboard) || typeof artboard.id !== 'string' || !isNumber(artboard.width) || !isNumber(artboard.height)) {
    throw new Error(`Artboard no válido en ${path}`);
  }
  if (artboard.lockAspect !== undefined && typeof artboard.lockAspect !== 'boolean') throw new Error(`Proporción no válida en ${path}`);
  if (!Array.isArray(artboard.children) || !Array.isArray(artboard.animations)) throw new Error(`Artboard incompleto en ${path}`);
  artboard.children.forEach((node, i) => assertNode(node, `${path}.children[${i}]`));
  artboard.animations.forEach((animation, i) => assertAnimation(animation, `${path}.animations[${i}]`));
  // Archivos anteriores a la fase 2 no tienen State Machines.
  artboard.stateMachines ??= [];
  if (!Array.isArray(artboard.stateMachines)) throw new Error(`Artboard incompleto en ${path}`);
  const complete = artboard as unknown as Artboard;
  artboard.stateMachines.forEach((machine, i) => assertStateMachine(machine, complete, `${path}.stateMachines[${i}]`));
}

/** Lee un .anim.json y valida su estructura. Lanza un Error con mensaje legible. */
export function parseProject(text: string): AnimDocument {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es JSON válido');
  }
  if (!isObject(data) || data.format !== PROJECT_FORMAT) throw new Error('No es un proyecto de animador (.anim.json)');
  if (data.version !== 1) throw new Error(`Versión de proyecto no soportada: ${String(data.version)}`);
  const document = data.document;
  if (!isObject(document) || !Array.isArray(document.artboards) || document.artboards.length === 0) {
    throw new Error('El proyecto no tiene artboards');
  }
  document.artboards.forEach((artboard, i) => assertArtboard(artboard, `artboards[${i}]`));
  const parsed = document as unknown as AnimDocument;
  return { ...parsed, version: 1, defaultInterpolation: parsed.defaultInterpolation ?? { type: 'linear' } };
}

/** Guarda en localStorage. Devuelve false si el navegador lo impide (cuota, modo privado). */
export function writeAutosave(document: AnimDocument, storage: Storage | undefined = globalThis.localStorage): boolean {
  try {
    storage?.setItem(AUTOSAVE_KEY, serializeProject(document));
    return true;
  } catch {
    return false;
  }
}

/** Recupera el autoguardado; si falta o está corrupto, null. */
export function readAutosave(storage: Storage | undefined = globalThis.localStorage): AnimDocument | null {
  try {
    const text = storage?.getItem(AUTOSAVE_KEY);
    return text ? parseProject(text) : null;
  } catch {
    return null;
  }
}
