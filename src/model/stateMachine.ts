// Creación y edición de State Machines sobre borradores (muta). Sin React.
import { createId } from './factory';
import { findNode, walkNodes } from './tree';
import type {
  Animation,
  AnimationLayerState,
  Artboard,
  ConditionOperator,
  InputType,
  LayerState,
  LayerStateKind,
  StateMachine,
  StateMachineInput,
  StateMachineLayer,
  StateTransition,
  TransitionCondition,
  Vec2,
  ViewModelPropertyType,
} from './types';

export const ALL_OPERATORS: ConditionOperator[] = ['==', '!=', '>', '>=', '<', '<='];

/** Number admite los seis; Boolean, String y Enum solo == y !=; Trigger ninguno. */
export function operatorsFor(type: InputType | ViewModelPropertyType): ConditionOperator[] {
  if (type === 'trigger') return [];
  return type === 'number' ? ALL_OPERATORS : ['==', '!='];
}

export function createLayer(name: string): StateMachineLayer {
  return {
    id: createId('layer'),
    name,
    states: [
      { id: createId('state'), kind: 'entry', position: [40, 60] },
      { id: createId('state'), kind: 'anyState', position: [40, 200] },
      { id: createId('state'), kind: 'exit', position: [640, 60] },
    ],
    transitions: [],
  };
}

/** Posición del estado que Rive une a Entry al crear la máquina: a la derecha de Entry. */
const START_STATE_POSITION: Vec2 = [260, 60];

/** Con `startAnimation`, como en Rive, la máquina nace con esa animación unida a Entry. */
export function createStateMachine(name: string, startAnimation?: Animation): StateMachine {
  const layer = createLayer('Layer 1');
  if (startAnimation) {
    const state = createAnimationState(startAnimation.id, startAnimation.name, START_STATE_POSITION);
    layer.states.push(state);
    addTransition(layer, fixedState(layer, 'entry').id, state.id);
  }
  return { id: createId('sm'), name, layers: [layer], inputs: [], listeners: [] };
}

export function createAnimationState(animationId: string | null, name: string, position: Vec2): AnimationLayerState {
  return { id: createId('state'), kind: 'animation', name, animationId, speed: 1, position };
}

export function createInput(type: InputType, name: string): StateMachineInput {
  const id = createId('input');
  if (type === 'boolean') return { id, name, type, defaultValue: false };
  if (type === 'number') return { id, name, type, defaultValue: 0 };
  return { id, name, type };
}

export function defaultCondition(input: StateMachineInput): TransitionCondition {
  const id = createId('cond');
  if (input.type === 'trigger') return { id, inputId: input.id };
  return { id, inputId: input.id, op: '==', value: input.type === 'boolean' ? true : 0 };
}

/** Entry, Any State o Exit de la layer (siempre existen). */
export function fixedState(layer: StateMachineLayer, kind: Exclude<LayerStateKind, 'animation'>): LayerState {
  return layer.states.find((s) => s.kind === kind)!;
}

export function isFixedState(state: LayerState): boolean {
  return state.kind !== 'animation';
}

/** Reglas de Rive: no se llega a Entry ni a Any State, no se sale de Exit, y no hay bucles sobre uno mismo. */
export function canConnect(layer: StateMachineLayer, fromId: string, toId: string): boolean {
  const from = layer.states.find((s) => s.id === fromId);
  const to = layer.states.find((s) => s.id === toId);
  if (!from || !to || from.id === to.id) return false;
  return from.kind !== 'exit' && to.kind !== 'entry' && to.kind !== 'anyState';
}

/** Transición sin condiciones, inmediata y Linear (los valores por defecto de Rive). */
export function createTransition(fromId: string, toId: string): StateTransition {
  return { id: createId('transition'), fromId, toId, conditions: [], duration: { value: 0, unit: 'ms' }, interpolation: { type: 'linear' } };
}

export function addTransition(layer: StateMachineLayer, fromId: string, toId: string): StateTransition | null {
  if (!canConnect(layer, fromId, toId)) return null;
  const transition = createTransition(fromId, toId);
  layer.transitions.push(transition);
  return transition;
}

export function removeState(layer: StateMachineLayer, stateId: string): boolean {
  const state = layer.states.find((s) => s.id === stateId);
  if (!state || isFixedState(state)) return false;
  layer.states = layer.states.filter((s) => s.id !== stateId);
  layer.transitions = layer.transitions.filter((t) => t.fromId !== stateId && t.toId !== stateId);
  return true;
}

export interface GraphEdge {
  fromId: string;
  toId: string;
  /** En orden de prioridad. */
  transitionIds: string[];
  /** Hay también flecha en sentido contrario: el Graph separa las dos. */
  bidirectional: boolean;
}

export function graphEdges(layer: StateMachineLayer): GraphEdge[] {
  const edges = new Map<string, GraphEdge>();
  for (const transition of layer.transitions) {
    const key = `${transition.fromId}>${transition.toId}`;
    const edge = edges.get(key) ?? { fromId: transition.fromId, toId: transition.toId, transitionIds: [], bidirectional: false };
    edge.transitionIds.push(transition.id);
    edges.set(key, edge);
  }
  for (const edge of edges.values()) edge.bidirectional = edges.has(`${edge.toId}>${edge.fromId}`);
  return [...edges.values()];
}

export function removeInput(machine: StateMachine, inputId: string): void {
  machine.inputs = machine.inputs.filter((i) => i.id !== inputId);
  for (const layer of machine.layers) {
    for (const transition of layer.transitions) transition.conditions = transition.conditions.filter((c) => c.inputId !== inputId);
  }
  for (const listener of machine.listeners) listener.actions = listener.actions.filter((a) => !('inputId' in a) || a.inputId !== inputId);
}

export function removeAnimationReferences(artboard: Artboard, animationId: string): void {
  for (const machine of artboard.stateMachines) {
    for (const layer of machine.layers) {
      for (const state of layer.states) if (state.kind === 'animation' && state.animationId === animationId) state.animationId = null;
    }
  }
}

/** Listeners, acciones Align Target y restricciones cuyo target ya no está en el artboard se quedan sin target. */
export function removeNodeReferences(artboard: Artboard): void {
  for (const machine of artboard.stateMachines) {
    for (const listener of machine.listeners) {
      if (listener.targetId && listener.targetId !== artboard.id && !findNode(artboard, listener.targetId)) listener.targetId = null;
      for (const action of listener.actions) if (action.type === 'alignTarget' && action.targetId && !findNode(artboard, action.targetId)) action.targetId = null;
    }
  }
  walkNodes(artboard.children, (node) => {
    for (const constraint of node.constraints ?? []) if (constraint.targetId && !findNode(artboard, constraint.targetId)) constraint.targetId = null;
  });
}

/** Mueve un elemento `delta` puestos. false si ya está en el extremo. */
export function moveInList<T>(list: T[], match: (item: T) => boolean, delta: number): boolean {
  const index = list.findIndex(match);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= list.length) return false;
  const [item] = list.splice(index, 1);
  list.splice(target, 0, item);
  return true;
}
