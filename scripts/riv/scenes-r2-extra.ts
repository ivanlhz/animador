// Escenas de la fase R2 sobre casos límite: estados vacíos, Entry con condiciones,
// exit time con velocidades y qué cuenta como acierto del puntero.
import { createAnimationState, createStateMachine } from '../../src/model/stateMachine';
import {
  addInput,
  advance,
  animation,
  board,
  documentOf,
  dot,
  key,
  layerOf,
  link,
  listen,
  move,
  ms,
  percent,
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

function estados(): Scene {
  const artboard = board('Estados');
  const a = dot('A', 40, 60);
  const b = dot('B', 40, 140, solid(0.9, 0.3, 0.2));
  const c = dot('C', 40, 220, solid(0.2, 0.7, 0.4));
  artboard.children.push(a, b, c);
  const rapida = sweep('Rapida', a.id, 'x', 40, 360, { loop: 'loop', durationFrames: 90 });
  const destino = sweep('Destino', b.id, 'x', 40, 360, { loop: 'pingPong', durationFrames: 45 });
  const reposo = pose('Reposo', c.id, 'x', 100);
  const final = sweep('Final', c.id, 'x', 100, 300, { loop: 'oneShot', durationFrames: 30 });
  artboard.animations.push(rapida, destino, reposo, final);

  const machine = createStateMachine('Estados');
  const n = addInput(machine, 'number', 'n');
  const arm = addInput(machine, 'boolean', 'arm', true);
  const layer = layerOf(machine);
  const vacio = createAnimationState(null, 'Vacio', [260, 60]);
  layer.states.push(vacio);
  const sRapida = stateOf(layer, rapida, 2);
  const sDestino = stateOf(layer, destino, 0.5);
  // Entry con condiciones: espera a que n valga 2,5 (un Number admite decimales).
  link(layer, 'entry', vacio, { conditions: [when(n, '>=', 2.5), when(arm)] });
  link(layer, vacio, sRapida, { duration: ms(100) });
  // Exit time al 40 % de un bucle (a velocidad 2) y luego a los 170 ms de otro con speed 0,5.
  link(layer, sRapida, sDestino, { exitTime: percent(40), duration: percent(25) });
  link(layer, sDestino, sRapida, { exitTime: ms(170), duration: ms(100) });
  const second = layerOf(machine, 'Layer 2');
  const sReposo = stateOf(second, reposo);
  const sFinal = stateOf(second, final);
  link(second, 'entry', sReposo);
  link(second, sReposo, sFinal, { conditions: [when(n, '<', 1.5)] });
  link(second, sFinal, 'exit', { exitTime: ms(250) });
  artboard.stateMachines.push(machine);

  const steps: Step[] = [advance(0), ...run(0.2, 0.1), set('n', 2.5), ...run(0.1, 0.05), ...run(1.6, 0.1), set('n', 1), ...run(0.6, 0.1), set('arm', false), advance(0.1)];
  return {
    name: 'sm-estados',
    description: 'Estado de animación vacío, Entry con condiciones (también un Number con decimales), exit time en % de un bucle a velocidad 2 y en ms con speed 0,5, y una segunda layer que acaba en Exit',
    document: documentOf(artboard),
    probes: [{ kind: 'machine', machine: 'Estados', label: 'estados', steps }],
  };
}

function aciertos(): Scene {
  const artboard = board('Aciertos');
  const scaled = shape('Escala', { kind: 'rectangle', width: 80, height: 50, cornerRadius: 0 }, { x: 100, y: 60 }, { fill: solid(0.2, 0.4, 0.9), stroke: null });
  const thick = shape('Grueso', { kind: 'rectangle', width: 60, height: 40, cornerRadius: 0 }, { x: 280, y: 60 }, { fill: solid(0.9, 0.5, 0.2), stroke: { paint: solid(0, 0, 0), width: 20, cap: 'butt', join: 'miter' } });
  const turned = shape('Girado', { kind: 'rectangle', width: 90, height: 30, cornerRadius: 0 }, { x: 100, y: 160, rotation: 45, originX: 20, originY: 0 }, { fill: solid(0.3, 0.7, 0.4), stroke: null });
  const hidden = shape('Oculto', { kind: 'rectangle', width: 60, height: 40, cornerRadius: 0 }, { x: 250, y: 160 }, { fill: solid(0.7, 0.2, 0.2), stroke: null });
  hidden.visible = false;
  const clear = shape('Transparente', { kind: 'ellipse', width: 60, height: 60 }, { x: 340, y: 160 }, { fill: solid(0.5, 0.5, 0.9), stroke: null });
  clear.transform.opacity = 0;
  const open = shape('Vacio', { kind: 'rectangle', width: 60, height: 40, cornerRadius: 0 }, { x: 80, y: 250 }, { fill: null, stroke: { paint: solid(0, 0, 0), width: 6, cap: 'butt', join: 'miter' } });
  const marker = dot('Marker', 200, 250);
  artboard.children.push(scaled, thick, turned, hidden, clear, open, marker);

  const idle = pose('Idle', scaled.id, 'scaleX', 1);
  const grown = animation('Grown', { durationFrames: 10 });
  key(grown, scaled.id, 'scaleX', 0, 1.5);
  key(grown, scaled.id, 'scaleY', 0, 1.5);
  artboard.animations.push(idle, grown);

  const machine = createStateMachine('Aciertos');
  const targets = [scaled, thick, turned, hidden, clear, open];
  const over = targets.map((node) => addInput(machine, 'boolean', node.name));
  const layer = layerOf(machine);
  const sIdle = stateOf(layer, idle);
  const sGrown = stateOf(layer, grown);
  link(layer, 'entry', sIdle);
  link(layer, sIdle, sGrown, { conditions: [when(over[0])] });
  link(layer, sGrown, sIdle, { conditions: [when(over[0], '==', false)] });
  targets.forEach((node, i) => {
    listen(machine, `${node.name} enter`, node, 'pointerEnter', { inputId: over[i].id, type: 'setBoolean', value: true });
    listen(machine, `${node.name} exit`, node, 'pointerExit', { inputId: over[i].id, type: 'setBoolean', value: false });
  });
  artboard.stateMachines.push(machine);

  const steps: Step[] = [
    advance(0),
    // Fuera del rectángulo de diseño (40 de semiancho) pero dentro del agrandado (60).
    move(150, 60),
    advance(0.05),
    move(130, 60),
    advance(0.05),
    move(150, 60),
    advance(0.05),
    move(170, 60),
    advance(0.05),
    // Trazo grueso: dentro del relleno, en la mitad interior del trazo, en la exterior y fuera.
    move(280, 60),
    advance(0.05),
    move(280, 60 + 20 + 5),
    advance(0.05),
    move(280, 60 + 20 + 14),
    advance(0.05),
    move(280, 60 + 20 + 40),
    advance(0.05),
    // Girado con origen: el punto (100, 160) es el origen, el cuerpo sale en diagonal.
    move(100, 160),
    advance(0.05),
    move(100 + 30, 160 + 30),
    advance(0.05),
    move(100 + 30, 160 - 30),
    advance(0.05),
    // Oculto y con opacidad 0.
    move(250, 160),
    advance(0.05),
    move(340, 160),
    advance(0.05),
    // Solo trazo (sin relleno): el hueco de dentro, el borde y fuera.
    move(80, 250),
    advance(0.05),
    move(80 + 30, 250),
    advance(0.05),
    move(80 + 30 + 20, 250),
    advance(0.05),
  ];
  return {
    name: 'sm-aciertos',
    description: 'Qué cuenta como acierto del puntero: forma agrandada por la animación, trazo grueso, forma girada con origen, forma oculta, opacidad 0 y forma solo con trazo',
    document: documentOf(artboard),
    probes: [{ kind: 'machine', machine: 'Aciertos', label: 'aciertos', steps, states: true }],
  };
}

export const scenesR2Extra = (): Scene[] => [estados(), aciertos()];
