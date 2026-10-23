// Cinta sobre una cadena de 3 huesos (F61): el caso que miden los tests del motor, la escena del runtime de Rive
// (scripts/riv/scenes-bones.ts) y el check de la interfaz. Los vértices de arriba son cúbicos (CubicWeight en el
// .riv) y los de abajo rectos (Weight); dos juntas llevan pesos repartidos entre dos huesos y otra un reparto
// que no cae en bytes exactos.
import { setVertexWeights } from '../geometry/skinning';
import { bindShape } from '../render/bind';
import { createAnimation, createArtboard, createBone, createDocument, createShape } from '../model/factory';
import { upsertKeyframe } from '../model/keyframes';
import { createStrokePaint, firstFill } from '../model/paints';
import type { AnimDocument, BezierPath, Interpolation, Rgba, Vec2 } from '../model/types';

export const BONE_RIG = {
  artboard: 'Rig de cinta',
  bones: ['Hueso 1', 'Hueso 2', 'Hueso 3'],
  shape: 'Cinta',
  animation: 'ola',
  /** Posición del origen del hueso raíz y longitud de cada hueso. */
  root: [60, 150] as Vec2,
  length: 100,
  /** Mitad del alto de la cinta. */
  half: 24,
  /** Posición X local de los 7 vértices de arriba (los de abajo, los mismos al revés). */
  columns: [0, 50, 100, 150, 200, 250, 300],
} as const;

const ORANGE: Rgba = [0.96, 0.55, 0.2, 1];
const BROWN: Rgba = [0.35, 0.18, 0.08, 1];
const LINEAR: Interpolation = { type: 'linear' };

function ribbon(): BezierPath {
  const { columns, half } = BONE_RIG;
  const top = columns.map((x): Vec2 => [x, -half]);
  const bottom = [...columns].reverse().map((x): Vec2 => [x, half]);
  const vertices = [...top, ...bottom];
  // Los vértices de arriba que no son extremos llevan manejadores horizontales: son los cúbicos.
  const curved = (i: number) => i > 0 && i < top.length - 1;
  return {
    vertices,
    outTangents: vertices.map((_, i): Vec2 => (curved(i) ? [12, 0] : [0, 0])),
    inTangents: vertices.map((_, i): Vec2 => (curved(i) ? [-12, 0] : [0, 0])),
    closed: true,
  };
}

export function boneRigExample(): AnimDocument {
  const document = createDocument();
  const artboard = createArtboard(BONE_RIG.artboard, 460, 300);
  artboard.background = [0.97, 0.95, 0.9, 1];
  document.artboards = [artboard];
  document.viewModels = [];

  const [first, second, third] = BONE_RIG.bones.map((name, i) => createBone(BONE_RIG.length, i === 0 ? { x: BONE_RIG.root[0], y: BONE_RIG.root[1] } : { x: BONE_RIG.length }, name));
  second.children.push(third);
  first.children.push(second);
  const shape = createShape({ kind: 'path', paths: [ribbon()] }, { x: BONE_RIG.root[0], y: BONE_RIG.root[1] }, BONE_RIG.shape);
  firstFill(shape)!.paint = { kind: 'solid', color: ORANGE };
  shape.paints.push(createStrokePaint(BROWN, 3));
  artboard.children.push(shape, first);

  if (bindShape(artboard, shape.id, [first.id, second.id, third.id]) !== null) throw new Error('El Bind del ejemplo no debería fallar');
  const skin = shape.skin!;
  const columns: readonly number[] = BONE_RIG.columns;
  const across = (x: number) => [columns.indexOf(x), 2 * columns.length - 1 - columns.indexOf(x)];
  for (const vertex of across(100)) setVertexWeights(skin, 0, vertex, [{ tendon: 0, weight: 0.5 }, { tendon: 1, weight: 0.5 }]);
  for (const vertex of across(200)) setVertexWeights(skin, 0, vertex, [{ tendon: 1, weight: 0.5 }, { tendon: 2, weight: 0.5 }]);
  for (const vertex of across(150)) setVertexWeights(skin, 0, vertex, [{ tendon: 0, weight: 0.3 }, { tendon: 1, weight: 0.7 }]);

  const animation = createAnimation(BONE_RIG.animation, { durationFrames: 60, fps: 60 });
  const key = (nodeId: string, property: 'rotation' | 'x' | 'length', frame: number, value: number, interpolation: Interpolation = LINEAR) =>
    upsertKeyframe(animation, nodeId, property, { id: `${nodeId}-${property}-${frame}`, frame, value, interpolation });
  for (const [frame, value] of [[0, 0], [20, 25], [40, -15], [60, 0]]) key(first.id, 'rotation', frame, value);
  for (const [frame, value] of [[0, 0], [30, -50], [60, 0]]) key(second.id, 'rotation', frame, value, { type: 'cubic', x1: 0.42, y1: 0, x2: 0.58, y2: 1 });
  for (const [frame, value] of [[0, 0], [15, 40], [45, -40], [60, 0]]) key(third.id, 'rotation', frame, value);
  for (const [frame, value] of [[0, BONE_RIG.root[0]], [30, BONE_RIG.root[0] + 40], [60, BONE_RIG.root[0]]]) key(first.id, 'x', frame, value);
  for (const [frame, value] of [[0, BONE_RIG.length], [30, BONE_RIG.length + 30], [60, BONE_RIG.length]]) key(second.id, 'length', frame, value);
  artboard.animations.push(animation);
  return document;
}
