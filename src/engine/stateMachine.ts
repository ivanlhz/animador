// Motor de la State Machine, sin React. Sigue la semántica del runtime de Rive
// (rive-runtime: src/animation/state_machine_instance.cpp y state_transition.cpp):
// - Cada advance: avanza el reloj del estado, la mezcla y, si hace falta, el estado
//   origen; después busca transiciones (Any State primero, luego el estado actual)
//   hasta que ninguna se cumple. La primera permitida de la lista gana.
// - Mientras dura una mezcla no se buscan transiciones salvo que la que mezcla tenga
//   Allow Exit During Transition. Un trigger que ya usó una layer no vuelve a valer
//   en esa layer el mismo frame, y todos se apagan al final del advance.
// - Las condiciones leen un Input (legacy) o una propiedad del View Model del
//   artboard (Data Binding); los Trigger de las dos clases se consumen igual.
// - La pose persiste entre frames (como el artboard mutable de Rive): Exit deja la
//   última pose y lo que solo animaba el estado origen conserva su último valor.
// - Una transición con duración guarda los valores del momento en que empieza
//   (AnimationReset, animation_reset_factory.cpp) y los reescribe antes de cada
//   mezcla: origen al 100 % y destino con el peso de la mezcla, sin acumular.
import { hitTestNode } from '../geometry/hitTest';
import { applyToPoint, invert } from '../geometry/matrix';
import { readProperty, supportsProperty, writeProperty } from '../model/properties';
import { isContainer, walkNodes } from '../model/tree';
import { parentMatrixOf } from '../render/scene';
import { coerceValue, propertyValue } from '../model/viewModel';
import type {
  AlignTargetAction,
  AnimatableProperty,
  Animation,
  Artboard,
  InputType,
  InputValue,
  KeyframeValue,
  LayerState,
  ListenerAction,
  PropertyValue,
  SceneNode,
  StateMachine,
  StateMachineLayer,
  StateTransition,
  TimeAmount,
  TransitionCondition,
  Vec2,
  ViewModel,
  ViewModelInstance,
  ViewModelProperty,
  ViewModelPropertyType,
} from '../model/types';
import { easeProgress } from './easing';
import { cloneNode, evaluateTrack, frameAtTime, interpolateValue, playbackRange, withChildren } from './evaluate';

const MAX_ITERATIONS = 100;

interface StateRun {
  state: LayerState;
  animation: Animation | null;
  /** Segundos del estado ya multiplicados por su speed (la del timeline la aplica frameAtTime). Negativo si va al revés. */
  time: number;
  /**
   * Segundos de timeline reproducidos en el sentido de la reproducción, siempre
   * crecientes (m_totalTime += abs(delta) en LinearAnimationInstance de Rive).
   * Es lo que mide el exit time.
   */
  played: number;
  lastPlayed: number;
  /**
   * Tiempo que se pasó del final (One Shot) o de la vuelta (Loop, Ping-Pong) en el último tick
   * (m_spilledTime de LinearAnimationInstance). Si el estado sale ahora, el destino lo avanza.
   */
  spilled: number;
}

interface LayerRun {
  layer: StateMachineLayer;
  current: StateRun | null;
  from: StateRun | null;
  transition: StateTransition | null;
  mix: number;
  mixFrom: number;
  /** Triggers que esta layer ya gastó en el frame. */
  usedTriggers: Set<string>;
  /**
   * AnimationReset de Rive: valores de lo que animan el origen y el destino al
   * empezar una transición con duración. Se reescriben antes de cada mezcla para
   * que mezclar no acumule de un frame al siguiente.
   */
  baseline: Map<string, { nodeId: string; property: AnimatableProperty; value: KeyframeValue }> | null;
}

export interface LayerSnapshot {
  layerId: string;
  stateId: string | null;
  /** Estado del que se sale mientras dura la mezcla. */
  fromStateId: string | null;
  /** Transición en curso (mezcla sin terminar). */
  transitionId: string | null;
  mix: number;
  /** Segundos de timeline que lleva reproducidos el estado actual (siempre crecientes, también al revés). */
  time: number;
}

export interface StateMachineSnapshot {
  layers: LayerSnapshot[];
  inputs: Record<string, InputValue>;
  /** Valores de las propiedades del View Model (un Trigger vale true solo hasta el final del advance). */
  properties: Record<string, PropertyValue>;
}

/** View Model del artboard y la instancia de la que la máquina toma los valores al arrancar. */
export interface DataContext {
  viewModel: ViewModel;
  instance: ViewModelInstance;
}

/** Lo que lee una condición: el input o la propiedad, con su tipo y su valor actual. */
interface ConditionSourceValue {
  id: string;
  type: InputType | ViewModelPropertyType;
  value: PropertyValue | undefined;
}

export type PointerKind = 'move' | 'down' | 'up' | 'leave';

const durationSeconds = (animation: Animation) => {
  const [start, end] = playbackRange(animation);
  return (end - start) / animation.fps;
};

/** Reloj del timeline en segundos, con su Playback Speed. */

function amountSeconds(amount: TimeAmount, run: StateRun | null): number {
  if (amount.unit === 'ms') return amount.value / 1000;
  return run?.animation ? (amount.value / 100) * durationSeconds(run.animation) : 0;
}

/**
 * m_spilledTime de LinearAnimationInstance::advance, en segundos del estado (antes de la velocidad
 * de la animación, salvo en Ping-Pong, donde Rive no la divide). Un One Shot que ya había
 * terminado no derrama nada.
 */
function spilledTime(animation: Animation | null, before: number, after: number, delta: number): number {
  if (!animation || delta === 0) return 0;
  const [start, end] = playbackRange(animation);
  const length = end - start;
  const perSecond = animation.fps * Math.abs(animation.speed);
  if (length <= 0 || perSecond === 0) return 0;
  const previous = Math.abs(before) * perSecond;
  const current = Math.abs(after) * perSecond;
  switch (animation.loop) {
    case 'oneShot':
      return previous >= length || current <= length ? 0 : (current - length) / perSecond;
    case 'loop':
      return Math.floor(current / length) > Math.floor(previous / length) ? (current % length) / perSecond : 0;
    case 'pingPong':
      return Math.floor(current / length) > Math.floor(previous / length) ? (current % length) / animation.fps : 0;
  }
}

export class StateMachineInstance {
  private readonly designNodes = new Map<string, SceneNode>();
  private readonly animations: Map<string, Animation>;
  private readonly values = new Map<string, InputValue>();
  private readonly properties = new Map<string, ViewModelProperty>();
  private readonly propertyValues = new Map<string, PropertyValue>();
  private readonly layers: LayerRun[];
  /** Valores que la máquina ha escrito: nodeId -> propiedad -> valor. */
  private readonly overrides = new Map<string, Map<AnimatableProperty, KeyframeValue>>();
  private cachedPose: Artboard | null = null;
  private readonly hovered = new Set<string>();
  private readonly pressed = new Set<string>();
  /** Posición del puntero en el evento anterior que vio cada listener (previousPosition del ListenerGroup de Rive). */
  private readonly previousPoints = new Map<string, Vec2>();

  constructor(
    private readonly artboard: Artboard,
    readonly machine: StateMachine,
    data: DataContext | null = null,
  ) {
    walkNodes(artboard.children, (node) => this.designNodes.set(node.id, node));
    this.animations = new Map(artboard.animations.map((a) => [a.id, a]));
    for (const input of machine.inputs) this.values.set(input.id, input.type === 'trigger' ? false : input.defaultValue);
    for (const property of data?.viewModel.properties ?? []) {
      this.properties.set(property.id, property);
      this.propertyValues.set(property.id, property.type === 'trigger' ? false : propertyValue(property, data!.instance)!);
    }
    this.layers = machine.layers.map((layer) => ({
      layer,
      current: this.makeRun(layer.states.find((s) => s.kind === 'entry') ?? null),
      from: null,
      transition: null,
      mix: 1,
      mixFrom: 1,
      usedTriggers: new Set(),
      baseline: null,
    }));
  }

  // ---- inputs ----
  getInput(inputId: string): InputValue | undefined {
    return this.values.get(inputId);
  }

  setInput(inputId: string, value: InputValue): void {
    const input = this.machine.inputs.find((i) => i.id === inputId);
    if (!input || input.type === 'trigger') return;
    this.values.set(inputId, input.type === 'boolean' ? Boolean(value) : Number(value));
  }

  fireTrigger(inputId: string): void {
    if (this.machine.inputs.find((i) => i.id === inputId)?.type === 'trigger') this.values.set(inputId, true);
  }

  // ---- propiedades del View Model ----
  getProperty(propertyId: string): PropertyValue | undefined {
    return this.propertyValues.get(propertyId);
  }

  /** Cambia el valor ajustándolo al tipo de la propiedad. Un Trigger se dispara con fireProperty. */
  setProperty(propertyId: string, value: unknown): void {
    const property = this.properties.get(propertyId);
    if (!property || property.type === 'trigger') return;
    this.propertyValues.set(propertyId, coerceValue(property, value)!);
  }

  fireProperty(propertyId: string): void {
    if (this.properties.get(propertyId)?.type === 'trigger') this.propertyValues.set(propertyId, true);
  }

  private conditionSource(condition: TransitionCondition): ConditionSourceValue | null {
    if (condition.propertyId !== undefined) {
      const property = this.properties.get(condition.propertyId);
      return property ? { id: property.id, type: property.type, value: this.propertyValues.get(property.id) } : null;
    }
    const input = this.machine.inputs.find((i) => i.id === condition.inputId);
    return input ? { id: input.id, type: input.type, value: this.values.get(input.id) } : null;
  }

  conditionHolds(condition: TransitionCondition, used: ReadonlySet<string> = new Set()): boolean {
    const source = this.conditionSource(condition);
    if (!source) return false;
    const value = source.value;
    if (source.type === 'trigger') return value === true && !used.has(source.id);
    const expected = condition.value;
    switch (condition.op) {
      case '==':
        return value === expected;
      case '!=':
        return value !== expected;
      case '>':
        return (value as number) > (expected as number);
      case '>=':
        return (value as number) >= (expected as number);
      case '<':
        return (value as number) < (expected as number);
      case '<=':
        return (value as number) <= (expected as number);
      default:
        return false;
    }
  }

  // ---- reloj ----
  advance(seconds: number): void {
    for (const run of this.layers) {
      run.usedTriggers.clear();
      const current = run.current;
      if (current) this.tick(current, seconds);
      this.updateMix(run, seconds);
      if (run.from && run.mix < 1) this.tick(run.from, seconds);
      // Como StateMachineLayerInstance::advance: se aplica el estado antes de buscar transiciones
      // (un One Shot que acaba y sale a Exit deja su último fotograma) y otra vez tras cada cambio.
      this.applyLayer(run);
      for (let i = 0; i < MAX_ITERATIONS && this.updateState(run); i++) this.applyLayer(run);
    }
    for (const input of this.machine.inputs) if (input.type === 'trigger') this.values.set(input.id, false);
    for (const property of this.properties.values()) if (property.type === 'trigger') this.propertyValues.set(property.id, false);
    this.cachedPose = null;
  }

  private tick(run: StateRun, seconds: number): void {
    const delta = seconds * this.stateSpeed(run);
    const before = run.time;
    run.time += delta;
    run.spilled = spilledTime(run.animation, before, run.time, delta);
    run.lastPlayed = run.played;
    run.played += Math.abs(delta * (run.animation?.speed ?? 1));
  }

  private stateSpeed(run: StateRun): number {
    return run.state.kind === 'animation' ? run.state.speed : 0;
  }

  private makeRun(state: LayerState | null): StateRun | null {
    if (!state) return null;
    const animation = state.kind === 'animation' && state.animationId ? this.animations.get(state.animationId) ?? null : null;
    return { state, animation, time: 0, played: 0, lastPlayed: 0, spilled: 0 };
  }

  private mixSeconds(run: LayerRun): number {
    return run.transition ? amountSeconds(run.transition.duration, run.from) : 0;
  }

  private updateMix(run: LayerRun, seconds: number): void {
    const mixSeconds = this.mixSeconds(run);
    if (!run.transition || !run.from || mixSeconds <= 0) {
      run.mix = 1;
      return;
    }
    run.mix = Math.min(1, Math.max(0, run.mix + seconds / mixSeconds));
    if (run.mix > 1 - 1e-9) run.mix = 1;
  }

  private isTransitioning(run: LayerRun): boolean {
    return run.transition !== null && run.from !== null && this.mixSeconds(run) > 0 && run.mix < 1;
  }

  private updateState(run: LayerRun): boolean {
    if (this.isTransitioning(run) && !run.transition!.allowExitDuringTransition) return false;
    const anyState = this.makeRun(run.layer.states.find((s) => s.kind === 'anyState') ?? null);
    return this.tryChangeState(run, anyState) || this.tryChangeState(run, run.current);
  }

  private tryChangeState(run: LayerRun, source: StateRun | null): boolean {
    if (!source) return false;
    const transition = run.layer.transitions.find((t) => t.fromId === source.state.id && t.toId !== run.current?.state.id && this.allowed(t, source, run));
    if (!transition) return false;
    for (const condition of transition.conditions) {
      const source = this.conditionSource(condition);
      if (source?.type === 'trigger') run.usedTriggers.add(source.id);
    }
    const spill = run.current?.spilled ?? 0;
    run.from = run.current;
    run.mixFrom = run.mix;
    run.current = this.makeRun(run.layer.states.find((s) => s.id === transition.toId) ?? null);
    // El estado nuevo arranca con el tiempo que al viejo le sobró en este advance.
    if (run.current && spill > 0) this.tick(run.current, spill);
    run.transition = transition;
    run.mix = 0;
    this.updateMix(run, 0);
    run.baseline = run.mix < 1 ? this.captureBaseline(run) : null;
    return true;
  }

  private captureBaseline(run: LayerRun): LayerRun['baseline'] {
    const baseline: NonNullable<LayerRun['baseline']> = new Map();
    for (const track of [...(run.from?.animation?.tracks ?? []), ...(run.current?.animation?.tracks ?? [])]) {
      const node = this.designNodes.get(track.nodeId);
      if (!node || !supportsProperty(node, track.property)) continue;
      baseline.set(`${track.nodeId}|${track.property}`, { nodeId: track.nodeId, property: track.property, value: this.valueOf(track.nodeId, track.property) });
    }
    return baseline;
  }

  private allowed(transition: StateTransition, source: StateRun, run: LayerRun): boolean {
    if (!transition.conditions.every((c) => this.conditionHolds(c, run.usedTriggers))) return false;
    if (!transition.exitTime || !source.animation) return true;
    const duration = durationSeconds(source.animation);
    const last = source.lastPlayed;
    let exit = amountSeconds(transition.exitTime, source);
    // Exit time de menos de una vuelta: vale en cualquier vuelta, contada desde la de lastTime.
    if (exit <= duration && source.animation.loop !== 'oneShot' && duration > 0) exit += Math.floor(last / duration) * duration;
    return source.played >= exit;
  }

  // ---- pose ----
  private valueOf(nodeId: string, property: AnimatableProperty): KeyframeValue {
    return this.overrides.get(nodeId)?.get(property) ?? readProperty(this.designNodes.get(nodeId)!, property);
  }

  private write(nodeId: string, property: AnimatableProperty, value: KeyframeValue): void {
    let map = this.overrides.get(nodeId);
    if (!map) this.overrides.set(nodeId, (map = new Map()));
    map.set(property, value);
  }

  private applyRun(run: StateRun, weight: number): void {
    const animation = run.animation;
    if (!animation) return;
    const frame = frameAtTime(animation, run.time, this.stateSpeed(run));
    for (const track of animation.tracks) {
      const node = this.designNodes.get(track.nodeId);
      const value = evaluateTrack(track, frame);
      if (!node || value === undefined || !supportsProperty(node, track.property)) continue;
      this.write(track.nodeId, track.property, weight >= 1 ? value : interpolateValue(this.valueOf(track.nodeId, track.property), value, weight));
    }
  }

  private applyLayer(run: LayerRun): void {
    const mixing = run.from !== null && run.transition !== null && run.mix < 1;
    const ease = (mix: number) => (mix >= 1 || !run.transition ? 1 : easeProgress(run.transition.interpolation, mix));
    // Orden de StateMachineLayerInstance::apply: reset, origen con mixFrom, destino con mix.
    if (mixing) {
      run.baseline?.forEach(({ nodeId, property, value }) => this.write(nodeId, property, value));
      this.applyRun(run.from!, ease(run.mixFrom));
    }
    if (run.current) this.applyRun(run.current, ease(run.mix));
    if (run.mix >= 1) {
      run.from = null;
      run.baseline = null;
    }
  }

  /** Artboard con la pose actual. Los nodos que la máquina no ha tocado se comparten con el diseño. */
  pose(): Artboard {
    if (this.cachedPose) return this.cachedPose;
    const resolve = (nodes: SceneNode[]): SceneNode[] =>
      nodes.map((node) => {
        const values = this.overrides.get(node.id);
        let resolved = node;
        if (values) {
          resolved = cloneNode(node);
          for (const [property, value] of values) writeProperty(resolved, property, value);
        }
        if (isContainer(resolved)) resolved = withChildren(resolved, resolve(resolved.children));
        return resolved;
      });
    this.cachedPose = { ...this.artboard, children: resolve(this.artboard.children) };
    return this.cachedPose;
  }

  snapshot(): StateMachineSnapshot {
    return {
      layers: this.layers.map((run) => ({
        layerId: run.layer.id,
        stateId: run.current?.state.id ?? null,
        fromStateId: run.mix < 1 ? run.from?.state.id ?? null : null,
        transitionId: run.mix < 1 ? run.transition?.id ?? null : null,
        mix: run.mix,
        time: run.current?.played ?? 0,
      })),
      inputs: Object.fromEntries(this.values),
      properties: Object.fromEntries(this.propertyValues),
    };
  }

  // ---- listeners ----
  /**
   * Evento de puntero en coordenadas de artboard. Primero Enter / Exit (cambio de
   * hover), luego Move (el puntero se mueve sobre el target), Down / Up sobre el target
   * y por último Click (Down y Up sobre el mismo target). Devuelve los ids de los
   * listeners que han actuado, en orden.
   */
  pointer(kind: PointerKind, point?: Vec2): string[] {
    const fired: string[] = [];
    const listeners = this.machine.listeners.filter((l) => l.targetId !== null);
    const targets = new Set(listeners.map((l) => l.targetId!));
    // La zona de impacto se mide contra la pose de antes del evento: Align Target mueve nodos, pero el
    // mundo del artboard no se recompone hasta el siguiente advance (como en Rive).
    const pose = this.pose();
    const inside = new Set([...targets].filter((id) => kind !== 'leave' && point !== undefined && hitTestNode(pose, id, point)));
    const entering = (id: string) => inside.has(id) && !this.hovered.has(id);
    const run = (event: string, matches: (targetId: string) => boolean) => {
      for (const listener of listeners) {
        if (listener.event !== event || !matches(listener.targetId!)) continue;
        // Al empezar el hover se reinicia la posición anterior para que no haya saltos.
        const previous = entering(listener.targetId!) ? point : this.previousPoints.get(listener.id);
        listener.actions.forEach((action) => this.perform(action, pose, point, previous ?? point));
        fired.push(listener.id);
      }
    };
    run('pointerEnter', entering);
    run('pointerExit', (id) => !inside.has(id) && this.hovered.has(id));
    if (kind === 'move') run('pointerMove', (id) => inside.has(id));
    if (kind === 'down') {
      run('pointerDown', (id) => inside.has(id));
      inside.forEach((id) => this.pressed.add(id));
    } else if (kind === 'up') {
      run('pointerUp', (id) => inside.has(id));
      run('click', (id) => inside.has(id) && this.pressed.has(id));
      this.pressed.clear();
    } else if (kind === 'leave') {
      this.pressed.clear();
    }
    this.hovered.clear();
    inside.forEach((id) => this.hovered.add(id));
    for (const listener of listeners) {
      if (point) this.previousPoints.set(listener.id, point);
      else this.previousPoints.delete(listener.id);
    }
    return fired;
  }

  private perform(action: ListenerAction, pose: Artboard, point: Vec2 | undefined, previous: Vec2 | undefined): void {
    switch (action.type) {
      case 'setBoolean':
      case 'setNumber':
        this.setInput(action.inputId, action.value);
        break;
      case 'toggleBoolean':
        this.setInput(action.inputId, !this.values.get(action.inputId));
        break;
      case 'fireTrigger':
        this.fireTrigger(action.inputId);
        break;
      case 'setProperty':
        this.setProperty(action.propertyId, action.value);
        break;
      case 'toggleProperty':
        this.setProperty(action.propertyId, !this.propertyValues.get(action.propertyId));
        break;
      case 'fireProperty':
        this.fireProperty(action.propertyId);
        break;
      case 'alignTarget':
        if (point && previous) this.alignTarget(action, pose, point, previous);
        break;
    }
  }

  /**
   * ListenerAlignTarget::perform de Rive: la posición del puntero pasa al espacio del padre del target
   * (inversa de su matriz de mundo) y se escribe en su x e y. Con preserveOffset solo se suma lo que el
   * puntero se ha movido desde el evento anterior.
   */
  private alignTarget(action: AlignTargetAction, pose: Artboard, point: Vec2, previous: Vec2): void {
    const parent = action.targetId === null ? null : parentMatrixOf(pose, action.targetId);
    if (!parent || Math.abs(parent[0] * parent[3] - parent[1] * parent[2]) < 1e-12) return;
    const inverse = invert(parent);
    const [x, y] = applyToPoint(inverse, point);
    if (action.preserveOffset) {
      const [previousX, previousY] = applyToPoint(inverse, previous);
      this.write(action.targetId!, 'x', (this.valueOf(action.targetId!, 'x') as number) + x - previousX);
      this.write(action.targetId!, 'y', (this.valueOf(action.targetId!, 'y') as number) + y - previousY);
    } else {
      this.write(action.targetId!, 'x', x);
      this.write(action.targetId!, 'y', y);
    }
    this.cachedPose = null;
  }
}
