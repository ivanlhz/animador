// State Machines del documento -> StateMachine con sus inputs, layers, estados,
// transiciones, condiciones y listeners.
//
// Las transiciones y sus condiciones van justo detrás del estado de origen; los
// ids son índices (inputs por su orden en la máquina, estados por el suyo en la
// layer, animaciones por el suyo en el artboard).
import type { StateMachine, StateTransition, TimeAmount, TransitionCondition } from '../../model/types';
import type { RivContext } from './context';
import { viewModelChangeObjects, viewModelConditionObjects } from './data';
import { INTERPOLATION_TYPE } from './animation';
import { rivObject, type RivObject } from './file';

/** rive::ListenerType (include/rive/listener_type.hpp). */
const LISTENER_TYPE = { pointerEnter: 0, pointerExit: 1, pointerDown: 2, pointerUp: 3, pointerMove: 4, click: 6 } as const;

/** rive::TransitionConditionOp. */
const CONDITION_OP = { '==': 0, '!=': 1, '<=': 2, '>=': 3, '<': 4, '>': 5 } as const;

/** rive::StateTransitionFlags. */
const TRANSITION_FLAG = { durationIsPercentage: 1 << 1, enableExitTime: 1 << 2, exitTimeIsPercentage: 1 << 3, enableEarlyExit: 1 << 5 };

/** Una transición se exporta si todas sus condiciones sobre el View Model apuntan a una propiedad del artboard. */
export function transitionExported(ctx: RivContext, transition: StateTransition): boolean {
  return transition.conditions.every((condition) => condition.propertyId === undefined || ctx.property(condition.propertyId) !== null);
}

export function exportStateMachine(ctx: RivContext, machine: StateMachine): RivObject[] {
  const objects: RivObject[] = [rivObject('StateMachine', { name: machine.name })];
  const inputIndex = new Map(machine.inputs.map((input, i) => [input.id, i]));
  for (const input of machine.inputs) {
    if (input.type === 'boolean') objects.push(rivObject('StateMachineBool', { name: input.name, value: input.defaultValue }));
    else if (input.type === 'number') objects.push(rivObject('StateMachineNumber', { name: input.name, value: input.defaultValue }));
    else objects.push(rivObject('StateMachineTrigger', { name: input.name }));
  }
  const animationIndex = new Map(ctx.artboard.animations.map((a, i) => [a.id, i]));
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
        const conditions = conditionObjects(ctx, machine, transition, inputIndex);
        // Sin una de sus condiciones la transición saltaría siempre: se omite entera.
        if (!conditions) continue;
        objects.push(transitionObject(ctx, machine, transition, stateIndex.get(transition.toId)!), ...conditions);
      }
    }
  }
  for (const listener of machine.listeners) {
    // El artboard es el objeto 0 del .riv: un listener puede tenerlo de target.
    const target = listener.targetId === ctx.artboard.id ? 0 : listener.targetId ? ctx.slots.get(listener.targetId)?.transform : undefined;
    if (target === undefined) {
      ctx.warn(`${machine.name}: listener ${listener.name} sin target exportado; se omite`);
      continue;
    }
    objects.push(rivObject('StateMachineListenerSingle', { name: listener.name, targetId: target, listenerTypeValue: LISTENER_TYPE[listener.event] }));
    for (const action of listener.actions) {
      if (action.type === 'alignTarget') {
        const aligned = action.targetId ? ctx.slots.get(action.targetId)?.transform : undefined;
        if (aligned === undefined) ctx.warn(`${machine.name}: la acción Align Target de ${listener.name} no tiene un nodo exportado como target; se omite`);
        else objects.push(rivObject('ListenerAlignTarget', { targetId: aligned, preserveOffset: action.preserveOffset }));
        continue;
      }
      if ('propertyId' in action) {
        const ref = ctx.property(action.propertyId);
        if (ref && action.type === 'toggleProperty' && ref.property.type !== 'boolean') {
          ctx.warn(`${machine.name}: alternar solo existe en las propiedades Boolean; la acción de ${listener.name} sobre ${ref.property.name} se omite`);
        } else if (ref) objects.push(...viewModelChangeObjects(ref, action));
        else ctx.warn(`${machine.name}: la acción de ${listener.name} cambia una propiedad que no es del View Model del artboard; se omite`);
        continue;
      }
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

function transitionObject(ctx: RivContext, machine: StateMachine, transition: StateTransition, stateToId: number): RivObject {
  let flags = 0;
  if (transition.duration.unit === 'percent') flags |= TRANSITION_FLAG.durationIsPercentage;
  if (transition.exitTime) {
    flags |= TRANSITION_FLAG.enableExitTime;
    if (transition.exitTime.unit === 'percent') flags |= TRANSITION_FLAG.exitTimeIsPercentage;
  }
  if (transition.allowExitDuringTransition) flags |= TRANSITION_FLAG.enableEarlyExit;
  // duration y exitTime son uint en el .riv: ms o % enteros.
  const whole = (label: string, amount: TimeAmount): number => {
    const value = Math.max(0, Math.round(amount.value));
    if (value !== amount.value) ctx.warn(`${machine.name}: ${label} de ${amount.value} ${amount.unit === 'ms' ? 'ms' : '%'} redondeado a ${value}`);
    return value;
  };
  return rivObject('StateTransition', {
    stateToId,
    flags,
    duration: whole('la duración', transition.duration),
    exitTime: transition.exitTime ? whole('el exit time', transition.exitTime) : 0,
    // El runtime solo lee interpolatorId; sin él la mezcla es lineal.
    interpolationType: transition.interpolation.type === 'cubic' || transition.interpolation.type === 'elastic' ? INTERPOLATION_TYPE.cubic : INTERPOLATION_TYPE.linear,
    interpolatorId: ctx.interpolatorFor(transition.interpolation),
  });
}

/** Objetos de las condiciones de una transición; null si alguna no se puede exportar. */
function conditionObjects(ctx: RivContext, machine: StateMachine, transition: StateTransition, inputIndex: Map<string, number>): RivObject[] | null {
  const objects: RivObject[] = [];
  for (const condition of transition.conditions) {
    if (condition.propertyId !== undefined) {
      const ref = ctx.property(condition.propertyId);
      if (!ref) {
        ctx.warn(`${machine.name}: una condición usa una propiedad que no es del View Model del artboard; se omite la transición`);
        return null;
      }
      objects.push(...viewModelConditionObjects(ref, condition));
    } else {
      objects.push(conditionObject(machine, condition, inputIndex.get(condition.inputId!)!));
    }
  }
  return objects;
}

function conditionObject(machine: StateMachine, condition: TransitionCondition, inputId: number): RivObject {
  const input = machine.inputs.find((i) => i.id === condition.inputId)!;
  if (input.type === 'trigger') return rivObject('TransitionTriggerCondition', { inputId });
  if (input.type === 'boolean') {
    // TransitionBoolCondition no guarda valor: equal = "es true", notEqual = "es false".
    const wantsTrue = (condition.op === '==') === Boolean(condition.value);
    return rivObject('TransitionBoolCondition', { inputId, opValue: wantsTrue ? CONDITION_OP['=='] : CONDITION_OP['!='] });
  }
  return rivObject('TransitionNumberCondition', { inputId, opValue: CONDITION_OP[condition.op ?? '=='], value: Number(condition.value ?? 0) });
}
