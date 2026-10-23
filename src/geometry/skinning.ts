// Skinning lineal de trazados con huesos, con el cálculo de rive-runtime (src/bones/skin.cpp, weight.cpp,
// vertex.cpp y cubic_vertex.cpp): cada Tendon aporta bone.world × inversa(bind del hueso), la mezcla de las
// matrices con los pesos de cada vértice se aplica a (skin.bind × vértice) y el resultado queda ya en el espacio
// del artboard. Los pesos de Rive son bytes (0..255) que suman 255; aquí se usan los mismos para que el Stage
// deforme igual que el runtime.
import type { BezierPath, BoneWeight, ShapeSkin, Vec2 } from '../model/types';
import { applyToPoint, IDENTITY, invert, multiply, type Matrix } from './matrix';

/** Máximo de huesos por vértice: los 4 bytes de Weight.values y Weight.indices. */
export const MAX_WEIGHTS_PER_VERTEX = 4;

export interface ByteWeight {
  tendon: number;
  /** 1..255. */
  byte: number;
}

/**
 * Pesos en bytes que suman 255, como los guarda el editor de Rive. Descarta los de 0, se queda con los 4 mayores
 * y reparte lo que sobra del redondeo a los de mayor parte decimal, así que el resultado es determinista.
 */
export function byteWeights(weights: BoneWeight[]): ByteWeight[] {
  const positive = weights.filter((w) => w.weight > 0);
  const kept = [...positive].sort((a, b) => b.weight - a.weight).slice(0, MAX_WEIGHTS_PER_VERTEX);
  const ordered = positive.filter((w) => kept.includes(w));
  const total = ordered.reduce((sum, w) => sum + w.weight, 0);
  if (total <= 0) return [];
  const scaled = ordered.map((w) => (w.weight / total) * 255);
  const bytes = scaled.map(Math.floor);
  let missing = 255 - bytes.reduce((sum, b) => sum + b, 0);
  const byRemainder = scaled.map((value, i) => ({ i, remainder: value - bytes[i] })).sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  for (const { i } of byRemainder) {
    if (missing <= 0) break;
    bytes[i]++;
    missing--;
  }
  return ordered.map((w, i) => ({ tendon: w.tendon, byte: bytes[i] })).filter((w) => w.byte > 0);
}

/**
 * Weight.values y Weight.indices de Rive: un byte por hueso en cada campo. El índice del tendón empieza en 1
 * porque la posición 0 de las matrices del Skin es la identidad. Se devuelven como enteros sin signo.
 */
export function packWeights(weights: BoneWeight[]): { values: number; indices: number } {
  let values = 0;
  let indices = 0;
  byteWeights(weights).forEach(({ tendon, byte }, slot) => {
    values += byte * 2 ** (slot * 8);
    indices += (tendon + 1) * 2 ** (slot * 8);
  });
  return { values, indices };
}

/** Pesos positivos que suman 1. Si no queda ninguno, el primer hueso entero. */
export function normalizeWeights(weights: BoneWeight[]): BoneWeight[] {
  const positive = weights.filter((w) => w.weight > 0 && Number.isFinite(w.weight));
  const total = positive.reduce((sum, w) => sum + w.weight, 0);
  if (total <= 0) return [{ tendon: weights[0]?.tendon ?? 0, weight: 1 }];
  return positive.map((w) => ({ tendon: w.tendon, weight: w.weight / total }));
}

/** Pesos de un vértice, normalizados y con los 4 mayores. Muta el skin. */
export function setVertexWeights(skin: ShapeSkin, pathIndex: number, vertexIndex: number, weights: BoneWeight[]): void {
  const top = [...weights.filter((w) => w.weight > 0)].sort((a, b) => b.weight - a.weight).slice(0, MAX_WEIGHTS_PER_VERTEX);
  const normalized = normalizeWeights(top.length > 0 ? top : weights);
  (skin.weights[pathIndex] ??= [])[vertexIndex] = normalized.sort((a, b) => a.tendon - b.tendon);
}

/** Matrices de los tendones: la posición 0 es la identidad y la i + 1, mundo-del-hueso × inversa del bind del tendón i. */
function tendonMatrices(skin: ShapeSkin, boneWorld: (boneId: string) => Matrix | undefined): Matrix[] {
  return [
    IDENTITY,
    ...skin.tendons.map((tendon) => {
      const world = boneWorld(tendon.boneId);
      // Un hueso que ya no está deja el vértice en su pose del bind (el editor de Rive emite la identidad).
      return world ? multiply(world, invert(tendon.bind)) : IDENTITY;
    }),
  ];
}

/** Mezcla de matrices de Weight::deform: suma de matriz × peso/255, componente a componente. */
function blend(weights: BoneWeight[] | undefined, matrices: Matrix[]): Matrix {
  if (!weights || weights.length === 0) return IDENTITY;
  const sum: Matrix = [0, 0, 0, 0, 0, 0];
  for (const { tendon, byte } of byteWeights(weights)) {
    const matrix = matrices[tendon + 1];
    if (!matrix) continue;
    const factor = byte / 255;
    for (let i = 0; i < 6; i++) sum[i] += matrix[i] * factor;
  }
  return sum;
}

/**
 * Trazados deformados, en coordenadas del artboard. Los vértices se deforman como puntos y las tangentes
 * como los puntos de control que son (vértice + tangente); una tangente cero sigue siendo cero, porque un
 * vértice recto de Rive no tiene puntos de control. Sin pesos, un vértice queda en su pose del bind.
 */
export function deformPaths(paths: BezierPath[], skin: ShapeSkin, boneWorld: (boneId: string) => Matrix | undefined): BezierPath[] {
  const matrices = tendonMatrices(skin, boneWorld);
  return paths.map((path, pathIndex) => {
    const vertices: Vec2[] = [];
    const inTangents: Vec2[] = [];
    const outTangents: Vec2[] = [];
    path.vertices.forEach((vertex, i) => {
      const mix = blend(skin.weights[pathIndex]?.[i], matrices);
      const place = (point: Vec2) => applyToPoint(mix, applyToPoint(skin.bind, point));
      const placed = place(vertex);
      const handle = (tangent: Vec2): Vec2 => {
        if (tangent[0] === 0 && tangent[1] === 0) return [0, 0];
        const moved = place([vertex[0] + tangent[0], vertex[1] + tangent[1]]);
        return [moved[0] - placed[0], moved[1] - placed[1]];
      };
      vertices.push(placed);
      inTangents.push(handle(path.inTangents[i]));
      outTangents.push(handle(path.outTangents[i]));
    });
    return { ...path, vertices, inTangents, outTangents };
  });
}

/**
 * Matriz que lleva un vértice local de su posición de diseño a donde se ve en el artboard: la mezcla de sus pesos por
 * el Bind del trazado. Su inversa convierte un desplazamiento del ratón en el del vértice (para que lo siga).
 */
export function vertexPlacement(skin: ShapeSkin, boneWorld: (boneId: string) => Matrix | undefined): (pathIndex: number, vertexIndex: number) => Matrix {
  const matrices = tendonMatrices(skin, boneWorld);
  return (pathIndex, vertexIndex) => multiply(blend(skin.weights[pathIndex]?.[vertexIndex], matrices), skin.bind);
}

/** Un hueso tal como lo ve el Bind: su matriz de mundo y su longitud. */
export interface BindBone {
  id: string;
  world: Matrix;
  length: number;
}

function distanceToSegment([px, py]: Vec2, [x0, y0]: Vec2, [x1, y1]: Vec2): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const squared = dx * dx + dy * dy;
  const t = squared === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / squared));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}

/** Índice del hueso cuyo segmento (de su origen a su punta) queda más cerca del punto de mundo; en un empate, el primero. */
export function nearestBone(point: Vec2, bones: BindBone[]): number {
  let best = 0;
  let bestDistance = Infinity;
  bones.forEach((bone, index) => {
    const distance = distanceToSegment(point, applyToPoint(bone.world, [0, 0]), applyToPoint(bone.world, [bone.length, 0]));
    if (distance < bestDistance - 1e-9) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}

/**
 * Bind: guarda la pose actual como la de reposo y da a cada vértice el 100 % del hueso más cercano a su
 * segmento (medido en mundo). Los pesos se pueden editar después.
 */
export function bindSkin(paths: BezierPath[], shapeWorld: Matrix, bones: BindBone[]): ShapeSkin {
  return {
    bind: [...shapeWorld],
    tendons: bones.map((bone) => ({ boneId: bone.id, bind: [...bone.world] as Matrix })),
    weights: paths.map((path) => path.vertices.map((vertex) => [{ tendon: nearestBone(applyToPoint(shapeWorld, vertex), bones), weight: 1 }])),
  };
}

/**
 * Edición a mano del peso de un hueso en un vértice: el hueso queda con el peso pedido y los demás se reparten el
 * resto en la proporción que tenían, de modo que la suma es siempre 1. Si no había otros, el resto va al hueso
 * siguiente (con un solo hueso en el Bind no hay a dónde repartir y se queda al 100 %). Como mucho 4 huesos: si se
 * pasa, se pierden los de menos peso.
 */
export function editVertexWeight(weights: BoneWeight[], tendon: number, weight: number, tendonCount: number): BoneWeight[] {
  const wanted = Math.min(1, Math.max(0, weight));
  if (wanted >= 1 || tendonCount <= 1) return [{ tendon, weight: 1 }];
  let others = weights.filter((w) => w.tendon !== tendon && w.weight > 0);
  if (others.length === 0) others = [{ tendon: (tendon + 1) % tendonCount, weight: 1 }];
  const kept = [...others].sort((a, b) => b.weight - a.weight).slice(0, wanted > 0 ? MAX_WEIGHTS_PER_VERTEX - 1 : MAX_WEIGHTS_PER_VERTEX);
  const total = kept.reduce((sum, w) => sum + w.weight, 0);
  const rest = kept.map((w) => ({ tendon: w.tendon, weight: (w.weight / total) * (1 - wanted) }));
  return [...(wanted > 0 ? [{ tendon, weight: wanted }] : []), ...rest].sort((a, b) => a.tendon - b.tendon);
}
