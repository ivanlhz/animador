// Escenas de la fase R2: State Machine completa.
import { createGroup } from '../../src/model/factory';
import { createStateMachine } from '../../src/model/stateMachine';
import {
  addInput,
  advance,
  board,
  dot,
  documentOf,
  EASE_IN_OUT,
  key,
  layerOf,
  link,
  listen,
  move,
  ms,
  percent,
  press,
  pose,
  run,
  set,
  shape,
  solid,
  stateOf,
  sweep,
  when,
  type Scene,
  type Step,
} from './scene';

function bucles(): Scene {
  const artboard = board('Bucles');
  const markers = ['OneShot', 'Loop', 'PingPong', 'AreaLoop', 'AreaOnce', 'Rapida', 'Inversa', 'InversaOnce', 'InversaPing', 'AreaInversa', 'AreaInversaOnce', 'RapidaPing'].map((name, i) => dot(`M${name}`, 40, 20 + i * 22));
  artboard.children.push(...markers);
  const of = (name: string) => markers.find((m) => m.name === `M${name}`)!.id;
  const animations = [
    sweep('OneShot', of('OneShot'), 'x', 40, 360, { loop: 'oneShot' }),
    sweep('Loop', of('Loop'), 'x', 40, 360, { loop: 'loop', fps: 30, durationFrames: 45 }),
    sweep('PingPong', of('PingPong'), 'x', 40, 360, { loop: 'pingPong' }),
    sweep('AreaLoop', of('AreaLoop'), 'x', 40, 360, { loop: 'loop', workArea: { enabled: true, start: 20, end: 50 } }),
    sweep('AreaOnce', of('AreaOnce'), 'x', 40, 360, { loop: 'oneShot', workArea: { enabled: true, start: 15, end: 45 } }),
    sweep('Rapida', of('Rapida'), 'x', 40, 360, { loop: 'loop', speed: 2 }),
    sweep('Inversa', of('Inversa'), 'x', 40, 360, { loop: 'loop', speed: -1 }),
    sweep('InversaOnce', of('InversaOnce'), 'x', 40, 360, { loop: 'oneShot', speed: -1 }),
    sweep('InversaPing', of('InversaPing'), 'x', 40, 360, { loop: 'pingPong', speed: -1 }),
    sweep('AreaInversa', of('AreaInversa'), 'x', 40, 360, { loop: 'loop', speed: -1, workArea: { enabled: true, start: 10, end: 40 } }),
    sweep('AreaInversaOnce', of('AreaInversaOnce'), 'x', 40, 360, { loop: 'oneShot', speed: -1.5, workArea: { enabled: true, start: 10, end: 40 } }),
    sweep('RapidaPing', of('RapidaPing'), 'x', 40, 360, { loop: 'pingPong', speed: 2.5 }),
  ];
  artboard.animations.push(...animations);
  const times = [0, 0.27, 0.6, 1.07, 1.4, 2.2, 3.13];
  return {
    name: 'bucles',
    description: 'One-Shot, Loop y Ping-Pong, Work Area (en bucle y una vez), velocidad 2 y negativa, reproducidos hasta pasar varias vueltas',
    document: documentOf(artboard),
    probes: animations.map((a) => ({ kind: 'animation' as const, animation: a.name, seconds: times })),
  };
}

function capas(): Scene {
  const artboard = board('Capas');
  const a = dot('A', 40, 40);
  const b = dot('B', 40, 90, solid(0.9, 0.3, 0.2));
  const c = dot('C', 40, 140, solid(0.2, 0.7, 0.4));
  const d = dot('D', 40, 190, solid(0.8, 0.6, 0.1));
  const e = dot('E', 40, 240, solid(0.6, 0.3, 0.8));
  artboard.children.push(a, b, c, d, e);

  const una = sweep('Una', a.id, 'x', 40, 360, { loop: 'loop', fps: 25, durationFrames: 26 });
  key(una, a.id, 'opacity', 0, 1);
  key(una, a.id, 'opacity', 26, 0.3);
  const dos = sweep('Dos', a.id, 'x', 360, 200, { loop: 'pingPong' });
  const tres = sweep('Tres', b.id, 'x', 40, 360, { loop: 'oneShot' });
  const cuatro = sweep('Cuatro', c.id, 'x', 40, 360, { loop: 'loop' });
  const corta = sweep('Corta', d.id, 'x', 40, 360, { loop: 'oneShot', durationFrames: 30 });
  const reposo = pose('Reposo', e.id, 'opacity', 1);
  const pulso = sweep('Pulso', e.id, 'opacity', 0.1, 1, { loop: 'oneShot', durationFrames: 30 });
  artboard.animations.push(una, dos, tres, cuatro, corta, reposo, pulso);

  const machine = createStateMachine('Capas');
  const go = addInput(machine, 'trigger', 'go');
  const l1 = layerOf(machine);
  link(l1, 'entry', stateOf(l1, una));
  const l2 = layerOf(machine, 'Layer 2');
  link(l2, 'entry', stateOf(l2, dos));
  const l3 = layerOf(machine, 'Layer 3');
  link(l3, 'entry', stateOf(l3, tres, 0.5));
  const l4 = layerOf(machine, 'Layer 4');
  link(l4, 'entry', stateOf(l4, cuatro, -1.6));
  const l5 = layerOf(machine, 'Layer 5');
  const corto = stateOf(l5, corta);
  link(l5, 'entry', corto);
  link(l5, corto, 'exit', { exitTime: percent(100) });
  const l6 = layerOf(machine, 'Layer 6');
  const idle = stateOf(l6, reposo);
  const pulse = stateOf(l6, pulso);
  link(l6, 'entry', idle);
  link(l6, 'anyState', pulse, { conditions: [when(go)] });
  link(l6, pulse, idle, { exitTime: percent(100) });
  artboard.stateMachines.push(machine);

  const steps: Step[] = [advance(0), ...run(0.4, 0.1), { op: 'fire', input: 'go' }, ...run(0.2, 0.05), advance(0.3), ...run(0.4, 0.1), { op: 'fire', input: 'go' }, ...run(0.2, 0.1)];
  return {
    name: 'sm-capas',
    description: 'Seis layers a la vez: la de abajo gana al animar la misma propiedad, velocidades de estado (0,5 y -1,6), Exit, y Any State con un Trigger',
    document: documentOf(artboard),
    probes: [{ kind: 'machine', machine: 'Capas', label: 'capas', steps }],
  };
}

function condiciones(): Scene {
  const artboard = board('Condiciones');
  const marker = shape('Marker', { kind: 'rectangle', width: 30, height: 30, cornerRadius: 0 }, { x: 20, y: 100 }, { fill: solid(0.2, 0.4, 0.9), stroke: null });
  artboard.children.push(marker);
  const names = ['Idle', 'Gt', 'Ge', 'Lt', 'Le', 'Eq', 'Ne', 'Trig'];
  const poses = Object.fromEntries(names.map((name, i) => [name, pose(name, marker.id, 'x', 20 + i * 40)]));
  artboard.animations.push(...Object.values(poses));

  const machine = createStateMachine('Condiciones');
  const n = addInput(machine, 'number', 'n');
  const armed = addInput(machine, 'boolean', 'armed');
  const go = addInput(machine, 'trigger', 'go');
  const layer = layerOf(machine);
  const states = Object.fromEntries(names.map((name) => [name, stateOf(layer, poses[name])]));
  link(layer, 'entry', states.Idle);
  link(layer, states.Idle, states.Trig, { conditions: [when(go)] });
  link(layer, states.Idle, states.Gt, { conditions: [when(armed), when(n, '>', 5)] });
  link(layer, states.Idle, states.Ge, { conditions: [when(armed), when(n, '>=', 5)] });
  link(layer, states.Idle, states.Lt, { conditions: [when(armed), when(n, '<', 2)] });
  link(layer, states.Idle, states.Le, { conditions: [when(armed), when(n, '<=', 2)] });
  link(layer, states.Idle, states.Eq, { conditions: [when(armed), when(n, '==', 3)] });
  link(layer, states.Idle, states.Ne, { conditions: [when(armed), when(n, '!=', 0)] });
  for (const name of ['Gt', 'Ge', 'Lt', 'Le', 'Eq']) link(layer, states[name], states.Idle, { conditions: [when(armed, '==', false)] });
  link(layer, states.Ne, states.Idle, { conditions: [when(armed, '!=', true)] });
  link(layer, states.Trig, states.Idle, { exitTime: percent(100) });
  artboard.stateMachines.push(machine);

  const round = (value: number): Step[] => [set('n', value), set('armed', true), advance(0.05), set('armed', false), advance(0.05)];
  const steps: Step[] = [advance(0), advance(0.05), ...[6, 5, 1, 2, 3, 4, 0].flatMap(round), set('n', 9), { op: 'fire', input: 'go' }, advance(0.05), advance(0.05), advance(0.1), advance(0.1)];
  return {
    name: 'sm-condiciones',
    description: 'Los seis operadores sobre un Number, Boolean == true / == false / != true, Trigger y varias condiciones a la vez (AND), con la prioridad por orden de la lista',
    document: documentOf(artboard),
    probes: [{ kind: 'machine', machine: 'Condiciones', label: 'condiciones', steps, states: true }],
  };
}

function transiciones(): Scene {
  const artboard = board('Transiciones');
  const box = shape('Box', { kind: 'rectangle', width: 40, height: 40, cornerRadius: 6 }, { x: 40, y: 100 }, { fill: solid(0.2, 0.4, 0.9), stroke: null });
  const mark = dot('Mark', 40, 200, solid(0.9, 0.3, 0.2));
  artboard.children.push(box, mark);
  const izq = sweep('Izq', box.id, 'x', 40, 100, { loop: 'loop' });
  key(izq, mark.id, 'opacity', 0, 1);
  key(izq, mark.id, 'opacity', 60, 0.2);
  const der = sweep('Der', box.id, 'x', 300, 360, { loop: 'oneShot' });
  const medio = sweep('Medio', box.id, 'x', 200, 240, { loop: 'oneShot', durationFrames: 30 });
  const largo = sweep('Largo', mark.id, 'x', 40, 360, { loop: 'oneShot', durationFrames: 120 });
  artboard.animations.push(izq, der, medio, largo);

  const machine = createStateMachine('Transiciones');
  const go = addInput(machine, 'boolean', 'go');
  const go2 = addInput(machine, 'boolean', 'go2');
  const hit = addInput(machine, 'trigger', 'hit');
  const layer = layerOf(machine);
  const sIzq = stateOf(layer, izq);
  const sDer = stateOf(layer, der);
  const sMedio = stateOf(layer, medio);
  const sLargo = stateOf(layer, largo);
  link(layer, 'entry', sIzq);
  link(layer, sIzq, sDer, { conditions: [when(go)], duration: ms(400), interpolation: EASE_IN_OUT, early: true });
  link(layer, sDer, sMedio, { conditions: [when(go2)], duration: percent(50) });
  link(layer, sMedio, sLargo, { exitTime: percent(100), duration: ms(200) });
  link(layer, sLargo, sIzq, { conditions: [when(go, '==', false)], exitTime: ms(300), duration: ms(250) });
  link(layer, 'anyState', sIzq, { conditions: [when(hit)], duration: ms(300), early: true });
  artboard.stateMachines.push(machine);

  const steps: Step[] = [
    advance(0),
    ...run(0.2, 0.05),
    // Allow Exit During Transition: a media mezcla de Izq -> Der (que lo permite) el Trigger saca de ella desde Any State.
    set('go', true),
    ...run(0.2, 0.1),
    set('go', false),
    { op: 'fire', input: 'hit' },
    ...run(0.45, 0.05),
    // Der -> Medio no lo permite: el Trigger disparado durante su mezcla se pierde.
    set('go', true),
    ...run(0.8, 0.1),
    set('go2', true),
    ...run(0.2, 0.1),
    { op: 'fire', input: 'hit' },
    ...run(0.8, 0.1),
    ...run(0.8, 0.2),
    set('go', false),
    ...run(0.8, 0.1),
    { op: 'fire', input: 'hit' },
    ...run(0.45, 0.05),
    set('go', true),
    set('go2', false),
    ...run(0.6, 0.2),
  ];
  return {
    name: 'sm-transiciones',
    description: 'Duración en ms y en %, curva cúbica, exit time en ms y en %, y Allow Exit During Transition (con y sin él) desde Any State, a pasos cortos para ver cada mezcla',
    document: documentOf(artboard),
    probes: [{ kind: 'machine', machine: 'Transiciones', label: 'transiciones', steps, states: true }],
  };
}

function listeners(): Scene {
  const artboard = board('Listeners');
  const a = shape('BtnA', { kind: 'rectangle', width: 100, height: 60, cornerRadius: 8 }, { x: 80, y: 70 }, { fill: solid(0.2, 0.4, 0.9), stroke: null });
  const b = shape('BtnB', { kind: 'ellipse', width: 70, height: 70 }, { x: 250, y: 70 }, { fill: solid(0.9, 0.5, 0.2), stroke: null });
  const g1 = shape('G1', { kind: 'rectangle', width: 60, height: 50, cornerRadius: 0 }, { x: 0, y: 0 }, { fill: solid(0.3, 0.7, 0.4), stroke: null });
  const g2 = shape('G2', { kind: 'rectangle', width: 60, height: 50, cornerRadius: 0 }, { x: 80, y: 0 }, { fill: solid(0.5, 0.8, 0.5), stroke: null });
  const group = createGroup([g1, g2], { x: 60, y: 190 }, 'Grupo');
  const under = shape('Debajo', { kind: 'rectangle', width: 70, height: 70, cornerRadius: 0 }, { x: 300, y: 200 }, { fill: solid(0.5, 0.3, 0.7), stroke: null });
  const over = shape('Encima', { kind: 'ellipse', width: 50, height: 50 }, { x: 320, y: 200 }, { fill: solid(0.9, 0.9, 0.2), stroke: null });
  const marker = dot('Marker', 30, 270);
  artboard.children.push(a, b, group, under, over, marker);

  const idle = pose('Idle', marker.id, 'x', 30);
  const hover = pose('Hover', marker.id, 'x', 120);
  const pressed = pose('Pressed', marker.id, 'x', 210);
  const ping = pose('Ping', marker.id, 'x', 300, { durationFrames: 12 });
  artboard.animations.push(idle, hover, pressed, ping);

  const machine = createStateMachine('Listeners');
  const hoverA = addInput(machine, 'boolean', 'hoverA');
  const count = addInput(machine, 'number', 'count');
  const flag = addInput(machine, 'boolean', 'flag');
  const trigger = addInput(machine, 'trigger', 'ping');
  addInput(machine, 'boolean', 'hoverG');
  addInput(machine, 'boolean', 'hoverOver');
  addInput(machine, 'boolean', 'hoverUnder');
  const layer = layerOf(machine);
  const sIdle = stateOf(layer, idle);
  const sHover = stateOf(layer, hover);
  const sPressed = stateOf(layer, pressed);
  const sPing = stateOf(layer, ping);
  link(layer, 'entry', sIdle);
  link(layer, sIdle, sPing, { conditions: [when(trigger)] });
  link(layer, sIdle, sPressed, { conditions: [when(count, '>=', 5)] });
  link(layer, sIdle, sHover, { conditions: [when(hoverA)] });
  link(layer, sHover, sIdle, { conditions: [when(hoverA, '==', false), when(count, '<', 5)] });
  link(layer, sPressed, sIdle, { conditions: [when(count, '<', 5)] });
  link(layer, sPing, sIdle, { exitTime: percent(100) });

  listen(machine, 'A enter', a, 'pointerEnter', { inputId: hoverA.id, type: 'setBoolean', value: true });
  listen(machine, 'A exit', a, 'pointerExit', { inputId: hoverA.id, type: 'setBoolean', value: false });
  listen(machine, 'A down', a, 'pointerDown', { inputId: count.id, type: 'setNumber', value: 5 });
  listen(machine, 'A up', a, 'pointerUp', { inputId: count.id, type: 'setNumber', value: 1 });
  listen(machine, 'A click', a, 'click', { inputId: flag.id, type: 'toggleBoolean' });
  listen(machine, 'B enter', b, 'pointerEnter', { inputId: count.id, type: 'setNumber', value: 2 }, { inputId: flag.id, type: 'setBoolean', value: true });
  listen(machine, 'B click', b, 'click', { inputId: trigger.id, type: 'fireTrigger' });
  listen(machine, 'Grupo enter', group, 'pointerEnter', { inputId: machine.inputs[4].id, type: 'setBoolean', value: true });
  listen(machine, 'Grupo exit', group, 'pointerExit', { inputId: machine.inputs[4].id, type: 'setBoolean', value: false });
  listen(machine, 'Encima enter', over, 'pointerEnter', { inputId: machine.inputs[5].id, type: 'setBoolean', value: true });
  listen(machine, 'Debajo enter', under, 'pointerEnter', { inputId: machine.inputs[6].id, type: 'setBoolean', value: true });
  artboard.stateMachines.push(machine);

  const steps: Step[] = [
    advance(0),
    move(80, 70),
    advance(0.05),
    press('down', 80, 70),
    advance(0.05),
    press('up', 80, 70),
    advance(0.05),
    advance(0.05),
    move(200, 200),
    advance(0.05),
    // Pulsar dentro y soltar fuera: hay Down pero no Click.
    move(80, 70),
    press('down', 80, 70),
    advance(0.05),
    move(400, 250),
    press('up', 400, 250),
    advance(0.05),
    advance(0.05),
    // Círculo: el hueco de la esquina de su caja no cuenta.
    move(215, 35),
    advance(0.05),
    move(250, 70),
    advance(0.05),
    press('down', 250, 70),
    press('up', 250, 70),
    advance(0.05),
    advance(0.2),
    move(380, 20),
    advance(0.05),
    // Un grupo como target: cualquiera de sus formas.
    move(70, 200),
    advance(0.05),
    move(150, 200),
    advance(0.05),
    move(110, 200),
    advance(0.05),
    move(30, 250),
    advance(0.05),
    // Dos formas solapadas, la de encima y la de debajo.
    move(312, 200),
    advance(0.05),
    move(285, 200),
    advance(0.05),
    // Segundo clic en A: el toggle devuelve flag a false.
    move(80, 70),
    advance(0.05),
    press('down', 80, 70),
    press('up', 80, 70),
    advance(0.05),
    { op: 'pointer', kind: 'leave' },
    advance(0.05),
  ];
  return {
    name: 'sm-listeners',
    description: 'Listeners Enter, Exit, Down, Up y Click con acciones Boolean (true, toggle), Number y Trigger, varias acciones en un listener, target grupo y formas solapadas',
    document: documentOf(artboard),
    probes: [{ kind: 'machine', machine: 'Listeners', label: 'listeners', steps, states: true }],
  };
}

export const scenesR2 = (): Scene[] => [bucles(), capas(), condiciones(), transiciones(), listeners()];
