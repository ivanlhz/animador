// Gato cuyas pupilas siguen al ratón (F73). Técnica, la más simple que funciona en el runtime de Rive:
// - Un listener Pointer Move que tiene de target el artboard entero (el runtime lo admite: check:ojos).
// - Cada pupila es hija de su ojo y tiene una acción Align Target: salta al puntero, en el espacio del ojo.
// - Cada pupila lleva un Distance Constraint Closer hacia un nodo vacío en el centro del ojo, con el radio
//   de recorrido: si el puntero está más lejos, la pupila se queda en el borde, en su dirección.
// Sin Translation Constraint (todavía no existe en animador) y sin un nodo "ratón" intermedio.
import { createAnimation, createArtboard, createGroup, createId, createShape } from '../model/factory';
import { upsertKeyframe } from '../model/keyframes';
import { createStrokePaint, firstFill } from '../model/paints';
import { createStateMachine } from '../model/stateMachine';
import type { AnimDocument, GroupNode, Rgba, ShapeNode, Transform } from '../model/types';

export const GATO_OJOS = {
  artboard: 'Gato',
  machine: 'Ojos',
  listener: 'Seguir al ratón',
  /** Distancia máxima de la pupila al centro de su ojo, en px. */
  radius: 14,
  eyes: [
    { eye: 'Ojo izquierdo', pupil: 'Pupila izquierda', center: 'Centro ojo izquierdo', at: [150, 188] },
    { eye: 'Ojo derecho', pupil: 'Pupila derecha', center: 'Centro ojo derecho', at: [250, 188] },
  ],
} as const;

const ORANGE: Rgba = [0.96, 0.62, 0.27, 1];
const DARK_ORANGE: Rgba = [0.86, 0.46, 0.16, 1];
const INK: Rgba = [0.12, 0.1, 0.12, 1];
const PINK: Rgba = [0.98, 0.7, 0.74, 1];

function shape(name: string, geometry: Parameters<typeof createShape>[0], transform: Partial<Transform>, color: Rgba): ShapeNode {
  const node = createShape(geometry, transform, name);
  firstFill(node)!.paint = { kind: 'solid', color };
  return node;
}

function eye(spec: (typeof GATO_OJOS.eyes)[number]): { group: GroupNode; pupil: ShapeNode; center: GroupNode } {
  const white = shape('Esclerótica', { kind: 'ellipse', width: 64, height: 72 }, {}, [1, 1, 1, 1]);
  white.paints.push(createStrokePaint(INK, 3));
  const center = createGroup([], {}, spec.center);
  const pupil = shape(spec.pupil, { kind: 'ellipse', width: 30, height: 36 }, {}, INK);
  const group = createGroup([white, center, pupil], { x: spec.at[0], y: spec.at[1] }, spec.eye);
  return { group, pupil, center };
}

export function gatoOjosExample(): AnimDocument {
  const artboard = createArtboard(GATO_OJOS.artboard, 400, 400);
  artboard.background = [0.99, 0.96, 0.88, 1];

  const tail = shape('Cola', { kind: 'ellipse', width: 90, height: 26 }, { x: 300, y: 330, originX: -38, originY: 0 }, DARK_ORANGE);
  const body = shape('Cuerpo', { kind: 'ellipse', width: 210, height: 170 }, { x: 200, y: 322 }, ORANGE);
  const head = shape('Cabeza', { kind: 'ellipse', width: 250, height: 200 }, { x: 200, y: 195 }, ORANGE);
  const earLeft = shape('Oreja izquierda', { kind: 'polygon', points: 3, radius: 52, cornerRadius: 6 }, { x: 110, y: 98, rotation: -24 }, ORANGE);
  const earRight = shape('Oreja derecha', { kind: 'polygon', points: 3, radius: 52, cornerRadius: 6 }, { x: 290, y: 98, rotation: 24 }, ORANGE);
  const innerLeft = shape('Interior oreja izquierda', { kind: 'polygon', points: 3, radius: 28, cornerRadius: 4 }, { x: 112, y: 102, rotation: -24 }, PINK);
  const innerRight = shape('Interior oreja derecha', { kind: 'polygon', points: 3, radius: 28, cornerRadius: 4 }, { x: 288, y: 102, rotation: 24 }, PINK);
  const nose = shape('Nariz', { kind: 'polygon', points: 3, radius: 11, cornerRadius: 3 }, { x: 200, y: 226, rotation: 180 }, PINK);
  const whiskers = [-1, 1].flatMap((side) =>
    [-8, 0, 8].map((angle, i) => shape(`Bigote ${side < 0 ? 'izq' : 'der'} ${i + 1}`, { kind: 'rectangle', width: 56, height: 2.5, cornerRadius: 1 }, { x: 200 + side * 62, y: 244 + (i - 1) * 9, rotation: side * angle || 0 }, INK)),
  );

  const left = eye(GATO_OJOS.eyes[0]);
  const right = eye(GATO_OJOS.eyes[1]);
  for (const { pupil, center } of [left, right]) {
    pupil.constraints = [{ id: createId('constraint'), kind: 'distance', targetId: center.id, distance: GATO_OJOS.radius, mode: 'closer', strength: 1 }];
  }
  artboard.children.push(tail, body, head, earLeft, earRight, innerLeft, innerRight, left.group, right.group, nose, ...whiskers);

  // Una animación que no toca las pupilas: la cola se mece en bucle mientras las pupilas siguen al ratón.
  const idle = createAnimation('Reposo', { fps: 60, durationFrames: 120, loop: 'pingPong' });
  upsertKeyframe(idle, tail.id, 'rotation', { id: createId('key'), frame: 0, value: -12, interpolation: { type: 'linear' } });
  upsertKeyframe(idle, tail.id, 'rotation', { id: createId('key'), frame: 120, value: 14, interpolation: { type: 'linear' } });
  artboard.animations.push(idle);

  // Con la animación de partida, la máquina nace con Entry unido a ella.
  const machine = createStateMachine(GATO_OJOS.machine, idle);
  machine.listeners.push({
    id: createId('listener'),
    name: GATO_OJOS.listener,
    targetId: artboard.id,
    event: 'pointerMove',
    actions: [left.pupil, right.pupil].map((pupil) => ({ id: createId('action'), type: 'alignTarget' as const, targetId: pupil.id, preserveOffset: false })),
  });
  artboard.stateMachines.push(machine);
  return { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
}
