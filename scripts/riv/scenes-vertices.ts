// Escenas de vértices animados (F76): la posición de un vértice recto, las asas de uno cúbico (rotación y distancia, que
// el runtime interpola en polar), un trazado mixto con esquina redonda, un trazado con dos subtrazados y un trazado
// enlazado a huesos. Se comparan con el runtime los vértices que entrega a su renderer (no solo los píxeles) y los píxeles.
import { boneRigExample, BONE_RIG } from '../../src/examples/boneRigExample';
import type { AnimatableProperty, BezierPath, Interpolation, Vec2, VertexChannel } from '../../src/model/types';
import { vertexProperty } from '../../src/model/vertexTracks';
import { animation, board, documentOf, EASE_IN_OUT, HOLD, key, LINEAR, shape, solid, type Scene } from './scene';

const zero: Vec2 = [0, 0];
const vertexKey = (anim: Parameters<typeof key>[0], nodeId: string, path: number, vertex: number, channel: VertexChannel, frames: [number, number, Interpolation?][]) => {
  for (const [frame, value, interpolation] of frames) key(anim, nodeId, vertexProperty(path, vertex, channel) as AnimatableProperty, frame, value, interpolation ?? LINEAR);
};
const stroke = (width: number, cap: 'butt' | 'round' | 'square' = 'round', join: 'miter' | 'round' | 'bevel' = 'round') => ({ paint: solid(0.1, 0.1, 0.15), width, cap, join });
const SECONDS = [0, 0.15, 0.4, 0.6, 0.85, 1];

function posicion(): Scene {
  const artboard = board('Vertices posicion', 400, 300);
  const path: BezierPath = { vertices: [[-70, -40], [0, -70], [70, -30], [50, 50], [-60, 40]], inTangents: Array(5).fill(zero), outTangents: Array(5).fill(zero), closed: true, radii: [0, 0, 18, 0, 0] };
  const star = shape('Estrella', { kind: 'path', paths: [path] }, { x: 200, y: 150, rotation: 12, scaleX: 1.2, scaleY: 0.9, originX: 10, originY: -5 }, { fill: solid(0.95, 0.6, 0.2), stroke: stroke(5, 'round', 'round') });
  artboard.children.push(star);
  const anim = animation('Mover', { durationFrames: 60 });
  vertexKey(anim, star.id, 0, 0, 'x', [[0, -70], [30, -100], [60, -70]]);
  vertexKey(anim, star.id, 0, 0, 'y', [[0, -40, EASE_IN_OUT], [30, 10], [60, -40]]);
  vertexKey(anim, star.id, 0, 1, 'y', [[0, -70, HOLD], [20, -20, HOLD], [40, -100], [60, -70]]);
  vertexKey(anim, star.id, 0, 2, 'x', [[0, 70], [60, 110]]);
  vertexKey(anim, star.id, 0, 2, 'y', [[0, -30], [60, 10]]);
  vertexKey(anim, star.id, 0, 4, 'x', [[0, -60, { type: 'cubic', x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 }], [45, -20], [60, -60]]);
  artboard.animations.push(anim);
  return {
    name: 'vertices-posicion',
    description: 'Trazado cerrado de 5 vértices rectos (uno con radio de esquina) con giro, escala y origen propios; x e y de cuatro vértices con linear, ease in out, hold y un cubic con rebote. Se miden los vértices que dibuja el runtime y los píxeles',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Mover', seconds: SECONDS }],
  };
}

function asas(): Scene {
  const artboard = board('Vertices asas', 400, 300);
  const blob: BezierPath = {
    vertices: [[-80, 0], [0, -70], [80, 0], [0, 70]],
    inTangents: [[0, 38], [-40, 0], [0, -38], [40, 0]],
    outTangents: [[0, -38], [40, 0], [0, 38], [-40, 0]],
    closed: true,
  };
  const piece = shape('Gota', { kind: 'path', paths: [blob] }, { x: 200, y: 150 }, { fill: solid(0.3, 0.7, 0.9, 0.8), stroke: stroke(4) });
  artboard.children.push(piece);
  const anim = animation('Asas', { durationFrames: 60 });
  // Una asa que gira más de media vuelta: en polar pasa por el cuarto, no por el centro como pasaría en cartesianas.
  vertexKey(anim, piece.id, 0, 1, 'outRotation', [[0, 0], [60, 2.6]]);
  vertexKey(anim, piece.id, 0, 1, 'inRotation', [[0, Math.PI], [30, Math.PI + 1.2, EASE_IN_OUT], [60, Math.PI]]);
  vertexKey(anim, piece.id, 0, 1, 'outDistance', [[0, 40], [30, 90], [60, 40]]);
  // Solo la longitud: la rotación sigue siendo la de diseño.
  vertexKey(anim, piece.id, 0, 3, 'inDistance', [[0, 40], [60, 5]]);
  vertexKey(anim, piece.id, 0, 3, 'outDistance', [[0, 40], [60, 5]]);
  vertexKey(anim, piece.id, 0, 0, 'inRotation', [[0, Math.PI / 2], [60, -Math.PI / 2 + Math.PI * 2]]);
  vertexKey(anim, piece.id, 0, 0, 'x', [[0, -80], [30, -110], [60, -80]]);
  artboard.animations.push(anim);
  return {
    name: 'vertices-asas',
    description: 'Gota de 4 vértices cúbicos cuyas asas se animan en polar: una gira 2,6 rad (más de un cuarto de vuelta), otra con ease in out, longitudes que bajan casi a cero y una rotación que da casi una vuelta entera. Si el runtime interpolara en cartesianas los vértices no coincidirían',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Asas', seconds: SECONDS }],
  };
}

function mixto(): Scene {
  const artboard = board('Vertices mixto', 400, 300);
  const mixed: BezierPath = {
    vertices: [[-90, 30], [-40, -40], [20, -40], [80, 30]],
    inTangents: [zero, zero, [-25, 0], zero],
    outTangents: [zero, zero, [25, 0], zero],
    closed: false,
    radii: [0, 22, 0, 0],
  };
  const open = shape('Abierto', { kind: 'path', paths: [mixed] }, { x: 110, y: 90, scaleX: 0.9 }, { fill: null, stroke: stroke(8, 'round', 'round') });
  const holed = shape(
    'Dos trazados',
    {
      kind: 'path',
      paths: [
        { vertices: [[-60, -50], [60, -50], [60, 50], [-60, 50]], inTangents: Array(4).fill(zero), outTangents: Array(4).fill(zero), closed: true },
        { vertices: [[-25, -20], [25, -20], [25, 20], [-25, 20]], inTangents: Array(4).fill(zero), outTangents: Array(4).fill(zero), closed: true },
      ],
    },
    { x: 280, y: 200 },
    { fill: solid(0.3, 0.6, 0.35), stroke: stroke(3, 'butt', 'miter') },
  );
  artboard.children.push(open, holed);
  const anim = animation('Mixto', { durationFrames: 60 });
  // El vértice recto con radio se mueve: el runtime recalcula la esquina con la posición animada.
  vertexKey(anim, open.id, 0, 1, 'y', [[0, -40], [30, 10], [60, -40]]);
  vertexKey(anim, open.id, 0, 1, 'x', [[0, -40], [60, 0]]);
  vertexKey(anim, open.id, 0, 2, 'outDistance', [[0, 25], [60, 60]]);
  vertexKey(anim, open.id, 0, 3, 'y', [[0, 30], [60, -30]]);
  // El segundo subtrazado (el hueco) se estira.
  vertexKey(anim, holed.id, 1, 0, 'x', [[0, -25], [60, -45]]);
  vertexKey(anim, holed.id, 1, 2, 'y', [[0, 20], [60, 40]]);
  artboard.animations.push(anim);
  return {
    name: 'vertices-mixto',
    description: 'Trazado abierto con un vértice recto con radio de esquina que se mueve, un tramo cúbico cuya asa crece y un extremo que sube; y una forma con dos subtrazados donde se anima el segundo (el hueco)',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Mixto', seconds: SECONDS }],
  };
}

function enlazado(): Scene {
  const document = boneRigExample();
  const artboard = document.artboards[0];
  const ribbon = artboard.children.find((node) => node.name === BONE_RIG.shape);
  const wave = artboard.animations.find((a) => a.name === BONE_RIG.animation);
  if (ribbon?.type !== 'shape' || !wave) throw new Error('La cinta del ejemplo no existe');
  // Los vértices de arriba son 0..6 (el 2 es cúbico) y los de abajo 7..13 (rectos).
  vertexKey(wave, ribbon.id, 0, 2, 'y', [[0, -24], [30, -50], [60, -24]]);
  vertexKey(wave, ribbon.id, 0, 3, 'outDistance', [[0, 12], [30, 30], [60, 12]]);
  vertexKey(wave, ribbon.id, 0, 3, 'inDistance', [[0, 12], [30, 30], [60, 12]]);
  vertexKey(wave, ribbon.id, 0, 9, 'x', [[0, 200], [30, 170], [60, 200]]);
  vertexKey(wave, ribbon.id, 0, 9, 'y', [[0, 24], [30, 50], [60, 24]]);
  return {
    name: 'vertices-enlazado',
    description: 'La cinta del rig de huesos con keys en sus vértices (un cúbico baja, las asas de otro crecen y un recto de abajo se mueve) mientras los huesos la deforman: el runtime aplica los pesos de cada vértice a su posición animada',
    document,
    probes: [{ kind: 'animation', animation: BONE_RIG.animation, seconds: [0, 0.15, 0.3, 0.5, 0.7, 0.9] }],
  };
}

export function scenesVertices(): Scene[] {
  return [posicion(), asas(), mixto(), enlazado()];
}
