// Escenas de scripts/check-riv.mjs: un documento de animador, qué se mira en él y,
// calculado con NUESTRO motor, lo que el runtime oficial debe reproducir.
import { createAnimation, createArtboard, createId, createShape } from '../../src/model/factory';
import { createStrokePaint } from '../../src/model/paints';
import { upsertKeyframe } from '../../src/model/keyframes';
import { isLegacyPaintProperty, legacyPaintProperties, paintsFromLegacy, type LegacyPaintProperty } from '../../src/persistence/paintsMigration';
import { addTransition, createAnimationState, createInput, createLayer, defaultCondition, fixedState } from '../../src/model/stateMachine';
import type {
  AnimatableProperty,
  AnimationLayerState,
  AnimDocument,
  Animation,
  Artboard,
  ConditionOperator,
  Geometry,
  InputType,
  Interpolation,
  KeyframeValue,
  LayerState,
  ListenerAction,
  ListenerActionDraft,
  ListenerEvent,
  Paint,
  Rgba,
  SceneNode,
  ShapeNode,
  StateMachine,
  StateMachineInput,
  StateMachineLayer,
  StateTransition,
  StrokeCap,
  StrokeJoin,
  TimeAmount,
  Transform,
  TrimPath,
  TransitionCondition,
} from '../../src/model/types';

export const LINEAR: Interpolation = { type: 'linear' };
export const HOLD: Interpolation = { type: 'hold' };
export const EASE_IN_OUT: Interpolation = { type: 'cubic', x1: 0.42, y1: 0, x2: 0.58, y2: 1 };
export const BACK_OUT: Interpolation = { type: 'cubic', x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 };

/** Un paso de una traza de State Machine: se ejecuta igual en el motor y en el runtime. */
export type Step =
  | { op: 'advance'; seconds: number }
  | { op: 'set'; input: string; value: boolean | number }
  | { op: 'fire'; input: string }
  /** Propiedad del View Model del artboard, por nombre. */
  | { op: 'setProp'; property: string; value: boolean | number | string }
  | { op: 'fireProp'; property: string }
  | { op: 'pointer'; kind: 'move' | 'down' | 'up' | 'leave'; point?: [number, number] };

export type ProbeDef =
  | { kind: 'animation'; animation: string; seconds: number[] }
  /** Cambia el contenido de textos por el nombre de su run (setTextRunValue en rive-react-native); node = nombre del nodo de texto. */
  | { kind: 'textRun'; label: string; changes: { node: string; text: string }[] }
  | { kind: 'machine'; machine: string; label: string; steps: Step[]; /** Compara también el último estado que informa el runtime (solo máquinas de una layer). */ states?: boolean };

export interface Scene {
  name: string;
  description: string;
  document: AnimDocument;
  probes: ProbeDef[];
  /** Fracción de píxeles distintos que se admite en esta escena (por defecto, la de run-scenes.mjs); con el motivo en la descripción. */
  pixelFraction?: number;
  /** Avisos que el exportador debe dar, exactamente (por defecto, ninguno). */
  warnings?: string[];
  /**
   * Fondo de color sobre el que se compone lo que pinta el runtime: se mide en píxeles concretos
   * (rgb de 0 a 255) lo que se ve a través del artboard. Sirve para el fondo transparente.
   */
  backdrop?: { color: [number, number, number]; samples: { label: string; point: [number, number]; rgb: [number, number, number] }[] };
}

export const BACKGROUND: Rgba = [0.92, 0.92, 0.92, 1];

export function board(name: string, width = 400, height = 300): Artboard {
  const artboard = createArtboard(name, width, height);
  artboard.background = BACKGROUND;
  return artboard;
}

export function documentOf(artboard: Artboard): AnimDocument {
  return { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: LINEAR };
}

export interface ShapeStyle {
  fill?: Paint | null;
  stroke?: { paint: Paint; width: number; cap?: StrokeCap; join?: StrokeJoin } | null;
  trim?: Partial<TrimPath>;
}

/**
 * Las escenas se escribieron cuando una forma llevaba fill, stroke y trim, y siguen pidiendo `fillColor`, `strokeColor` y
 * `trim*`. Esos nombres se traducen a las pistas de pintura de la forma con los ids de la migración (`<forma>-fill`,
 * `<forma>-stroke`, `<pintura>-trim`), que `shape()` y `withLegacyIds` dan a las pinturas.
 */
export type SceneProperty = AnimatableProperty | LegacyPaintProperty;

/** Da a las pinturas de una forma o texto los ids de la migración, para que las escenas las nombren con los de la v1. */
export function withLegacyIds<T extends ShapeNode>(node: T): T {
  for (const paint of node.paints) paint.id = `${node.id}-${paint.kind}`;
  return node;
}

export const solid = (r: number, g: number, b: number, a = 1): Paint => ({ kind: 'solid', color: [r, g, b, a] });

/** Forma con relleno y trazo explícitos (null = desactivado). Lleva un Fill, un Stroke (apagado si no se pide) y un Trim en los dos. */
export function shape(name: string, geometry: Geometry, transform: Partial<Transform>, style: ShapeStyle): ShapeNode {
  const node = createShape(geometry, transform, name);
  const fill = node.paints[0];
  const stroke = style.stroke;
  node.paints = paintsFromLegacy(
    node.id,
    {
      fill: { enabled: style.fill !== null, paint: style.fill ?? fill.paint },
      stroke: { enabled: !!stroke, paint: stroke?.paint ?? createStrokePaint().paint, width: stroke?.width ?? 4, cap: stroke?.cap ?? (stroke ? 'butt' : 'round'), join: stroke?.join ?? (stroke ? 'miter' : 'round') },
      trim: { start: 0, end: 1, offset: 0, mode: 'synced', ...style.trim },
    },
    true,
  );
  return node;
}

export function animation(name: string, overrides: Partial<Animation> = {}): Animation {
  return createAnimation(name, { fps: 60, durationFrames: 60, loop: 'loop', ...overrides });
}

/** Key en un frame con la interpolación que rige el tramo que sale de ella. */
export function key(anim: Animation, nodeId: string, property: SceneProperty, frame: number, value: KeyframeValue, interpolation: Interpolation = LINEAR): void {
  const properties = isLegacyPaintProperty(property) ? legacyPaintProperties(nodeId, property) : [property];
  for (const target of properties) upsertKeyframe(anim, nodeId, target, { id: createId('key'), frame, value, interpolation });
}

// ---- State Machine ----

/** Animación de un solo tramo: la propiedad va de `from` a `to` entre el frame 0 y el último. */
export function sweep(name: string, nodeId: string, property: SceneProperty, from: KeyframeValue, to: KeyframeValue, overrides: Partial<Animation> = {}): Animation {
  const anim = animation(name, overrides);
  key(anim, nodeId, property, 0, from);
  key(anim, nodeId, property, anim.durationFrames, to);
  return anim;
}

/** Animación de un solo valor fijo: sirve para saber en qué estado está la máquina mirando la pose. */
export function pose(name: string, nodeId: string, property: SceneProperty, value: KeyframeValue, overrides: Partial<Animation> = {}): Animation {
  const anim = animation(name, { durationFrames: 10, ...overrides });
  key(anim, nodeId, property, 0, value);
  return anim;
}

let statesPlaced = 0;

/** Estado de animación con el nombre de la animación (el .riv no guarda otro). */
export function stateOf(layer: StateMachineLayer, anim: Animation, speed = 1): AnimationLayerState {
  const state = createAnimationState(anim.id, anim.name, [260 + (statesPlaced % 4) * 180, 60 + Math.floor(statesPlaced++ / 4) * 90]);
  state.speed = speed;
  layer.states.push(state);
  return state;
}

export interface LinkOptions {
  conditions?: TransitionCondition[];
  duration?: TimeAmount;
  exitTime?: TimeAmount;
  interpolation?: Interpolation;
  early?: boolean;
}

export function link(layer: StateMachineLayer, from: LayerState | 'entry' | 'anyState', to: LayerState | 'exit', options: LinkOptions = {}): StateTransition {
  const source = typeof from === 'string' ? fixedState(layer, from) : from;
  const target = typeof to === 'string' ? fixedState(layer, to) : to;
  const transition = addTransition(layer, source.id, target.id)!;
  transition.conditions = options.conditions ?? [];
  if (options.duration) transition.duration = options.duration;
  if (options.exitTime) transition.exitTime = options.exitTime;
  if (options.interpolation) transition.interpolation = options.interpolation;
  if (options.early) transition.allowExitDuringTransition = true;
  return transition;
}

export const ms = (value: number): TimeAmount => ({ value, unit: 'ms' });
export const percent = (value: number): TimeAmount => ({ value, unit: 'percent' });

export function when(input: StateMachineInput, op?: ConditionOperator, value?: boolean | number): TransitionCondition {
  const condition = defaultCondition(input);
  if (input.type !== 'trigger') {
    condition.op = op ?? '==';
    condition.value = value ?? (input.type === 'boolean' ? true : 0);
  }
  return condition;
}

export function addInput(machine: StateMachine, type: InputType, name: string, defaultValue?: boolean | number): StateMachineInput {
  const input = createInput(type, name);
  if (input.type !== 'trigger' && defaultValue !== undefined) (input as { defaultValue: boolean | number }).defaultValue = defaultValue;
  machine.inputs.push(input);
  return input;
}

export function listen(machine: StateMachine, name: string, target: SceneNode, event: ListenerEvent, ...actions: ListenerActionDraft[]): void {
  machine.listeners.push({ id: createId('listener'), name, targetId: target.id, event, actions: actions.map((action) => ({ id: createId('action'), ...action }) as ListenerAction) });
}

export function layerOf(machine: StateMachine, name?: string): StateMachineLayer {
  if (!name) return machine.layers[0];
  const layer = createLayer(name);
  machine.layers.push(layer);
  return layer;
}

// ---- Pasos y piezas pequeñas ----

/** Punto de color de 24 px: cabe en cualquier escena y se ve en qué sitio está. */
export const dot = (name: string, x: number, y: number, color = solid(0.2, 0.4, 0.9)) => shape(name, { kind: 'ellipse', width: 24, height: 24 }, { x, y }, { fill: color, stroke: null });
export const advance = (seconds: number): Step => ({ op: 'advance', seconds });
export const set = (input: string, value: boolean | number): Step => ({ op: 'set', input, value });
export const move = (x: number, y: number): Step => ({ op: 'pointer', kind: 'move', point: [x, y] });
export const press = (kind: 'down' | 'up', x: number, y: number): Step => ({ op: 'pointer', kind, point: [x, y] });

/** Avanza en pasos iguales: así una mezcla se compara en todos sus tramos. */
export const run = (total: number, step: number): Step[] => Array.from({ length: Math.round(total / step) }, () => advance(step));
