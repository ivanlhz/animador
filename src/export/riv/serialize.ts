// Documento de animador -> lista de objetos .riv (subconjunto de la fase 2b).
//
// Los ids del .riv son índices: componentes e interpoladores por su posición en
// la lista del artboard (el artboard es el 0), animaciones por su orden en el
// artboard, estados por su orden en la layer e inputs por su orden en la máquina.
// Lo que todavía no se exporta no rompe el fichero: se omite y queda en warnings.
import type {
  AnimatableProperty,
  AnimDocument,
  Animation,
  Artboard,
  Interpolation,
  ListenerEvent,
  Rgba,
  SceneNode,
  StateMachine,
  StateTransition,
  TransitionCondition,
} from '../../model/types';
import { rgbaToArgb } from './binary';
import { findProperty } from './defs';
import { encodeRiv, rivObject, type RivObject } from './file';

export interface RivExport {
  bytes: Uint8Array<ArrayBuffer>;
  warnings: string[];
}

const DEG_TO_RAD = Math.PI / 180;

/** InterpolatingKeyFrame / StateTransition: interpolationType. */
const INTERPOLATION_TYPE = { hold: 0, linear: 1, cubic: 2 } as const;

const LOOP_VALUE = { oneShot: 0, loop: 1, pingPong: 2 } as const;

/** rive::ListenerType (include/rive/listener_type.hpp). */
const LISTENER_TYPE: Record<ListenerEvent, number> = { pointerEnter: 0, pointerExit: 1, pointerDown: 2, pointerUp: 3, click: 6 };

/** rive::TransitionConditionOp. */
const CONDITION_OP = { '==': 0, '!=': 1, '<=': 2, '>=': 3, '<': 4, '>': 5 } as const;

/** rive::StateTransitionFlags. */
const TRANSITION_FLAG = { durationIsPercentage: 1 << 1, enableExitTime: 1 << 2, exitTimeIsPercentage: 1 << 3, enableEarlyExit: 1 << 5 };

/** Propiedades numéricas que se animan sobre el Shape / Node y su clave en el .riv. */
const NODE_PROPERTY: Partial<Record<AnimatableProperty, { name: string; scale: number }>> = {
  x: { name: 'x', scale: 1 },
  y: { name: 'y', scale: 1 },
  scaleX: { name: 'scaleX', scale: 1 },
  scaleY: { name: 'scaleY', scale: 1 },
  rotation: { name: 'rotation', scale: DEG_TO_RAD },
  opacity: { name: 'opacity', scale: 1 },
};

interface NodeSlots {
  /** Shape o Node que lleva la transformación. */
  transform: number;
  /** SolidColor del relleno, si lo hay. */
  fillColor?: number;
}

/** Condiciones sobre propiedades del View Model o acciones View Model Change. */
function usesDataBinding(machine: StateMachine): boolean {
  return (
    machine.layers.some((layer) => layer.transitions.some((t) => t.conditions.some((c) => c.propertyId !== undefined))) ||
    machine.listeners.some((listener) => listener.actions.some((a) => 'propertyId' in a))
  );
}

class ArtboardBuilder {
  readonly components: RivObject[] = [];
  readonly slots = new Map<string, NodeSlots>();
  private readonly interpolators = new Map<string, number>();
  private readonly interpolatorObjects: RivObject[] = [];

  constructor(
    private readonly artboard: Artboard,
    private readonly warn: (message: string) => void,
  ) {}

  private add(object: RivObject): number {
    this.components.push(object);
    return this.components.length - 1;
  }

  build(): RivObject[] {
    const { artboard } = this;
    this.add(rivObject('Artboard', { name: artboard.name, width: artboard.width, height: artboard.height, clip: true, originX: 0, originY: 0 }));
    const background = this.add(rivObject('Fill', { parentId: 0, isVisible: true }));
    this.add(rivObject('SolidColor', { parentId: background, colorValue: rgbaToArgb(artboard.background) }));
    this.addNodes(artboard.children, 0);
    // Los interpoladores ocupan índices del artboard detrás de los componentes.
    for (const animation of artboard.animations) for (const track of animation.tracks) for (const key of track.keyframes) this.interpolatorFor(key.interpolation);
    // Omitir solo la condición dejaría la transición incondicional y la layer girando sin parar: la máquina entera se queda fuera.
    const machines = artboard.stateMachines.filter((machine) => {
      if (!usesDataBinding(machine)) return true;
      this.warn(`La State Machine ${machine.name} usa Data Binding, que el .riv beta aún no soporta; se exportan solo las animaciones`);
      return false;
    });
    for (const machine of machines) for (const layer of machine.layers) for (const t of layer.transitions) this.interpolatorFor(t.interpolation);
    const objects = [...this.components, ...this.interpolatorObjects];
    artboard.animations.forEach((animation) => objects.push(...this.animation(animation)));
    machines.forEach((machine) => objects.push(...this.stateMachine(machine)));
    return objects;
  }

  /** Índice del CubicEaseInterpolator (compartido entre curvas iguales); undefined si no es Cubic. */
  private interpolatorFor(interpolation: Interpolation): number | undefined {
    if (interpolation.type !== 'cubic') return undefined;
    const { x1, y1, x2, y2 } = interpolation;
    const id = `${x1},${y1},${x2},${y2}`;
    let index = this.interpolators.get(id);
    if (index === undefined) {
      index = this.components.length + this.interpolatorObjects.length;
      this.interpolatorObjects.push(rivObject('CubicEaseInterpolator', { x1, y1, x2, y2 }));
      this.interpolators.set(id, index);
    }
    return index;
  }

  // ---- jerarquía ----

  /** Rive pinta encima lo primero de la lista; animador, lo último. Por eso se recorren al revés. */
  private addNodes(nodes: SceneNode[], parentId: number): void {
    for (const node of [...nodes].reverse()) this.addNode(node, parentId);
  }

  private addNode(node: SceneNode, parentId: number): void {
    if (!node.visible) this.warn(`${node.name}: oculto; se exporta visible`);
    const { x, y, scaleX, scaleY, rotation, opacity, originX, originY } = node.transform;
    const transform = { name: node.name, parentId, x, y, scaleX, scaleY, rotation: rotation * DEG_TO_RAD, opacity };

    if (node.type === 'group') {
      const index = this.add(rivObject('Node', transform));
      this.slots.set(node.id, { transform: index });
      // Rive no tiene origen en el Node: un Node interior desplaza a los hijos.
      const childParent = originX || originY ? this.add(rivObject('Node', { name: `${node.name} origin`, parentId: index, x: -originX, y: -originY })) : index;
      this.addNodes(node.children, childParent);
      return;
    }

    if (node.geometry.kind === 'text') {
      this.warn(`${node.name}: el texto todavía no se exporta al .riv (en Lottie va como trazados)`);
      return;
    }
    if (node.geometry.kind !== 'rectangle') {
      this.warn(`${node.name}: ${node.geometry.kind} todavía no se exporta`);
      return;
    }
    const shape = this.add(rivObject('Shape', transform));
    const slots: NodeSlots = { transform: shape };
    this.slots.set(node.id, slots);
    const { width, height, cornerRadius } = node.geometry;
    // ParametricPath se dibuja alrededor de (x, y) según su origen (0.5 = centrado),
    // igual que la geometría de animador; el origen de la forma se resta aquí.
    this.add(
      rivObject('Rectangle', {
        parentId: shape,
        x: -originX,
        y: -originY,
        width,
        height,
        originX: 0.5,
        originY: 0.5,
        linkCornerRadius: true,
        cornerRadiusTL: cornerRadius,
        cornerRadiusTR: cornerRadius,
        cornerRadiusBL: cornerRadius,
        cornerRadiusBR: cornerRadius,
      }),
    );
    if (node.fill.paint.kind === 'solid') {
      const fill = this.add(rivObject('Fill', { parentId: shape, isVisible: node.fill.enabled }));
      slots.fillColor = this.add(rivObject('SolidColor', { parentId: fill, colorValue: rgbaToArgb(node.fill.paint.color) }));
    } else if (node.fill.enabled) {
      this.warn(`${node.name}: relleno con degradado todavía no se exporta`);
    }
    if (node.stroke.enabled) this.warn(`${node.name}: el trazo todavía no se exporta`);
    const { start, end, offset } = node.trim;
    if (start !== 0 || end !== 1 || offset !== 0) this.warn(`${node.name}: Trim Path todavía no se exporta`);
  }

  // ---- animaciones ----

  private animation(animation: Animation): RivObject[] {
    const objects: RivObject[] = [
      rivObject('LinearAnimation', {
        name: animation.name,
        fps: animation.fps,
        duration: animation.durationFrames,
        speed: animation.speed,
        loopValue: LOOP_VALUE[animation.loop],
        enableWorkArea: animation.workArea.enabled,
        workStart: animation.workArea.start,
        workEnd: animation.workArea.end,
      }),
    ];
    const byNode = new Map<string, typeof animation.tracks>();
    for (const track of animation.tracks) {
      if (track.keyframes.length === 0) continue;
      byNode.set(track.nodeId, [...(byNode.get(track.nodeId) ?? []), track]);
    }
    for (const [nodeId, tracks] of byNode) {
      const slots = this.slots.get(nodeId);
      if (!slots) continue;
      const keyed = new Map<number, RivObject[]>();
      for (const track of tracks) {
        const nodeProperty = NODE_PROPERTY[track.property];
        const target = nodeProperty ? slots.transform : track.property === 'fillColor' ? slots.fillColor : undefined;
        if (target === undefined) {
          this.warn(`${animation.name}: la pista ${track.property} todavía no se exporta`);
          continue;
        }
        const propertyKey = nodeProperty ? findProperty('Node', nodeProperty.name).key : findProperty('SolidColor', 'colorValue').key;
        const list = keyed.get(target) ?? [];
        list.push(rivObject('KeyedProperty', { propertyKey }));
        for (const key of track.keyframes) {
          const frame = Math.round(key.frame);
          if (frame !== key.frame) this.warn(`${animation.name}: key en el frame ${key.frame} redondeada a ${frame}`);
          const interpolation = { interpolationType: INTERPOLATION_TYPE[key.interpolation.type], interpolatorId: this.interpolatorFor(key.interpolation) };
          list.push(
            typeof key.value === 'number'
              ? rivObject('KeyFrameDouble', { frame, value: key.value * nodeProperty!.scale, ...interpolation })
              : rivObject('KeyFrameColor', { frame, value: rgbaToArgb(key.value as Rgba), ...interpolation }),
          );
        }
        keyed.set(target, list);
      }
      for (const [objectId, list] of keyed) objects.push(rivObject('KeyedObject', { objectId }), ...list);
    }
    return objects;
  }

  // ---- state machines ----

  private stateMachine(machine: StateMachine): RivObject[] {
    const objects: RivObject[] = [rivObject('StateMachine', { name: machine.name })];
    const inputIndex = new Map(machine.inputs.map((input, i) => [input.id, i]));
    for (const input of machine.inputs) {
      if (input.type === 'boolean') objects.push(rivObject('StateMachineBool', { name: input.name, value: input.defaultValue }));
      else if (input.type === 'number') objects.push(rivObject('StateMachineNumber', { name: input.name, value: input.defaultValue }));
      else objects.push(rivObject('StateMachineTrigger', { name: input.name }));
    }
    const animationIndex = new Map(this.artboard.animations.map((a, i) => [a.id, i]));
    for (const layer of machine.layers) {
      objects.push(rivObject('StateMachineLayer', { name: layer.name }));
      const stateIndex = new Map(layer.states.map((state, i) => [state.id, i]));
      for (const state of layer.states) {
        switch (state.kind) {
          case 'entry':
            objects.push(rivObject('EntryState'));
            break;
          case 'anyState':
            objects.push(rivObject('AnyState'));
            break;
          case 'exit':
            objects.push(rivObject('ExitState'));
            break;
          case 'animation':
            // LayerState no tiene nombre en el .riv: el runtime muestra el de la animación.
            objects.push(rivObject('AnimationState', { animationId: state.animationId === null ? undefined : animationIndex.get(state.animationId), speed: state.speed }));
            break;
        }
        for (const transition of layer.transitions.filter((t) => t.fromId === state.id)) {
          objects.push(this.transition(transition, stateIndex.get(transition.toId)!));
          for (const condition of transition.conditions) objects.push(this.condition(machine, condition, inputIndex.get(condition.inputId!)!));
        }
      }
    }
    for (const listener of machine.listeners) {
      const target = listener.targetId ? this.slots.get(listener.targetId)?.transform : undefined;
      if (target === undefined) {
        this.warn(`${machine.name}: listener ${listener.name} sin target exportado; se omite`);
        continue;
      }
      objects.push(rivObject('StateMachineListenerSingle', { name: listener.name, targetId: target, listenerTypeValue: LISTENER_TYPE[listener.event] }));
      for (const action of listener.actions) {
        if (!('inputId' in action)) continue;
        const inputId = inputIndex.get(action.inputId)!;
        switch (action.type) {
          case 'setBoolean':
            objects.push(rivObject('ListenerBoolChange', { inputId, value: action.value ? 1 : 0 }));
            break;
          case 'toggleBoolean':
            objects.push(rivObject('ListenerBoolChange', { inputId, value: 2 }));
            break;
          case 'setNumber':
            objects.push(rivObject('ListenerNumberChange', { inputId, value: action.value }));
            break;
          case 'fireTrigger':
            objects.push(rivObject('ListenerTriggerChange', { inputId }));
            break;
        }
      }
    }
    return objects;
  }

  private transition(transition: StateTransition, stateToId: number): RivObject {
    let flags = 0;
    if (transition.duration.unit === 'percent') flags |= TRANSITION_FLAG.durationIsPercentage;
    if (transition.exitTime) {
      flags |= TRANSITION_FLAG.enableExitTime;
      if (transition.exitTime.unit === 'percent') flags |= TRANSITION_FLAG.exitTimeIsPercentage;
    }
    if (transition.allowExitDuringTransition) flags |= TRANSITION_FLAG.enableEarlyExit;
    return rivObject('StateTransition', {
      stateToId,
      flags,
      duration: Math.round(transition.duration.value),
      exitTime: transition.exitTime ? Math.round(transition.exitTime.value) : 0,
      interpolationType: INTERPOLATION_TYPE[transition.interpolation.type],
      interpolatorId: this.interpolatorFor(transition.interpolation),
    });
  }

  private condition(machine: StateMachine, condition: TransitionCondition, inputId: number): RivObject {
    const input = machine.inputs.find((i) => i.id === condition.inputId)!;
    if (input.type === 'trigger') return rivObject('TransitionTriggerCondition', { inputId });
    if (input.type === 'boolean') {
      // TransitionBoolCondition no guarda valor: equal = "es true", notEqual = "es false".
      const wantsTrue = (condition.op === '==') === Boolean(condition.value);
      return rivObject('TransitionBoolCondition', { inputId, opValue: wantsTrue ? CONDITION_OP['=='] : CONDITION_OP['!='] });
    }
    return rivObject('TransitionNumberCondition', { inputId, opValue: CONDITION_OP[condition.op ?? '=='], value: Number(condition.value ?? 0) });
  }
}

export function exportRiv(document: AnimDocument): RivExport {
  const warnings: string[] = [];
  const objects: RivObject[] = [rivObject('Backboard')];
  for (const artboard of document.artboards) {
    objects.push(...new ArtboardBuilder(artboard, (message) => warnings.push(`${artboard.name}: ${message}`)).build());
  }
  return { bytes: encodeRiv(objects), warnings };
}
