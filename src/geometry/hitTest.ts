// Hit-testing sin canvas (lo usa el motor de la State Machine, que corre fuera del DOM).
import { hasEnabledFill } from '../model/paints';
import { findNode, isContainer } from '../model/tree';
import type { Artboard, BezierPath, ImageNode, SceneNode, ShapeNode, Vec2 } from '../model/types';
import { textBoxPath } from '../text/layout';
import type { ClipRegion } from '../render/clipping';
import { parentMatrixOf, skinnedWorldPaths, worldsWithConstraints } from '../render/scene';
import { applyToPoint, IDENTITY, invert, multiply, transformToMatrix, type Matrix } from './matrix';
import { pathSegments, pointOnSegment } from './pathOps';
import { geometryToPaths } from './shapes';

const SAMPLES_PER_SEGMENT = 16;

/** Polilínea de cada trazado (primer punto incluido). */
export function flattenPaths(paths: BezierPath[]): Vec2[][] {
  return paths
    .filter((path) => path.vertices.length > 0)
    .map((path) => {
      const points: Vec2[] = [path.vertices[0]];
      for (const segment of pathSegments(path)) {
        for (let i = 1; i <= SAMPLES_PER_SEGMENT; i++) points.push(pointOnSegment(segment, i / SAMPLES_PER_SEGMENT));
      }
      return points;
    });
}

/** Regla nonzero, como el relleno de Canvas2D y de Rive. Cada polígono se cierra solo. */
export function pointInPolygons(polygons: Vec2[][], [px, py]: Vec2): boolean {
  let winding = 0;
  for (const polygon of polygons) {
    for (let i = 0; i < polygon.length; i++) {
      const [x0, y0] = polygon[i];
      const [x1, y1] = polygon[(i + 1) % polygon.length];
      const side = (x1 - x0) * (py - y0) - (px - x0) * (y1 - y0);
      if (y0 <= py) {
        if (y1 > py && side > 0) winding++;
      } else if (y1 <= py && side < 0) {
        winding--;
      }
    }
  }
  return winding !== 0;
}

/** Regla even-odd: cuenta los cruces de un rayo horizontal con los lados de todos los polígonos. */
function pointInPolygonsEvenOdd(polygons: Vec2[][], [px, py]: Vec2): boolean {
  let inside = false;
  for (const polygon of polygons) {
    for (let i = 0; i < polygon.length; i++) {
      const [x0, y0] = polygon[i];
      const [x1, y1] = polygon[(i + 1) % polygon.length];
      if (y0 > py !== y1 > py && px < x0 + ((py - y0) / (y1 - y0)) * (x1 - x0)) inside = !inside;
    }
  }
  return inside;
}

/**
 * ¿Deja ver el punto (coordenadas de artboard) la intersección de los recortes? Es el hit-test del Stage: se elige
 * lo que se ve. Los listeners de la State Machine NO lo usan: el runtime de Rive (2.45.0) no mira el recorte al
 * acertar el puntero (medido en scripts/riv/scenes-clip.ts, escena clip-listener).
 */
export function pointInClips(clips: readonly ClipRegion[], point: Vec2): boolean {
  return clips.every(({ paths, invert }) => {
    const polygons = flattenPaths(paths);
    return invert ? !pointInPolygonsEvenOdd(polygons, point) : pointInPolygons(polygons, point);
  });
}

/**
 * Zona de impacto de una forma. Un texto se pulsa en toda su caja, como en Rive
 * (si no, el hueco entre letras no respondería). solid: en el Stage se pulsa el interior
 * (una forma sin relleno solo por el trazo); los listeners cuentan siempre el interior.
 */
export function hitArea(shape: ShapeNode): { paths: BezierPath[]; solid: boolean } {
  if (shape.geometry.kind === 'text') return { paths: [textBoxPath(shape.geometry)], solid: true };
  return { paths: geometryToPaths(shape.geometry), solid: hasEnabledFill(shape) };
}

/** Radio de acierto del puntero en Rive (HitDrawable::hitRadius). */
const HIT_RADIUS = 2;

/** Como AABB::round de Rive: el entero más cercano, con .5 hacia arriba. */
const roundHalfUp = (value: number) => Math.floor(value + 0.5);

/** Centros de los píxeles de la ventana de acierto de Rive: la de round(p ± 2), de 4 × 4 píxeles. */
function windowSamples([px, py]: Vec2): Vec2[] {
  const left = roundHalfUp(px - HIT_RADIUS);
  const top = roundHalfUp(py - HIT_RADIUS);
  const samples: Vec2[] = [];
  for (let y = top; y < roundHalfUp(py + HIT_RADIUS); y++) for (let x = left; x < roundHalfUp(px + HIT_RADIUS); x++) samples.push([x + 0.5, y + 0.5]);
  return samples;
}

/** Zona de impacto de una imagen en Rive (Image::hitTest): su rectángulo entero, sin mirar el alfa. */
export function imageBoxPath(image: ImageNode): BezierPath {
  const { width, height } = image;
  const corners: Vec2[] = [[0, 0], [width, 0], [width, height], [0, height]];
  return { vertices: corners, inTangents: corners.map(() => [0, 0]), outTangents: corners.map(() => [0, 0]), closed: true };
}

/** Zonas de impacto del nodo (él o sus descendientes) con su matriz a coordenadas de artboard; cuentan también las ocultas. */
function hitTargets(artboard: Artboard, node: SceneNode): { paths: BezierPath[]; matrix: Matrix }[] {
  const found: { paths: BezierPath[]; matrix: Matrix }[] = [];
  const worlds = worldsWithConstraints(artboard);
  const visit = (current: SceneNode, parent: Matrix) => {
    const matrix = worlds?.get(current.id) ?? multiply(parent, transformToMatrix(current.transform));
    if (isContainer(current)) current.children.forEach((child) => visit(child, matrix));
    else if (current.type === 'image') found.push({ paths: [imageBoxPath(current)], matrix });
    else {
      // Un trazado enlazado a huesos se pulsa donde está deformado, que ya es el espacio del artboard.
      const skinned = skinnedWorldPaths(artboard, current);
      found.push(skinned ? { paths: skinned, matrix: IDENTITY } : { paths: hitArea(current).paths, matrix });
    }
  };
  visit(node, parentMatrixOf(artboard, node.id) ?? IDENTITY);
  return found;
}

/**
 * ¿Acierta el puntero (coordenadas de artboard) la forma del nodo o, si es un grupo, la de
 * alguno de sus hijos? Sigue a Rive (Shape::hitTestPoint): el punto debe caer en la caja de
 * los puntos de control del trazado y, dentro de ella, algún centro de píxel de una ventana
 * de 4 × 4 alrededor del puntero debe estar en el relleno (regla nonzero). No cuenta el trazo,
 * ni Trim Path, ni la visibilidad: una forma oculta o transparente también se pulsa. Una imagen
 * responde en todo su rectángulo, como Image::hitTest de Rive (que no mira el alfa).
 */
export function hitTestNode(artboard: Artboard, nodeId: string, point: Vec2): boolean {
  if (nodeId === artboard.id) return point[0] >= 0 && point[1] >= 0 && point[0] <= artboard.width && point[1] <= artboard.height;
  const node = findNode(artboard, nodeId);
  if (!node) return false;
  return hitTargets(artboard, node).some(({ paths, matrix }) => {
    const hull = paths.flatMap((path) => path.vertices.flatMap((vertex, i) => [vertex, [vertex[0] + path.inTangents[i][0], vertex[1] + path.inTangents[i][1]], [vertex[0] + path.outTangents[i][0], vertex[1] + path.outTangents[i][1]]] as Vec2[])).map((p) => applyToPoint(matrix, p));
    if (hull.length === 0) return false;
    const xs = hull.map((p) => p[0]);
    const ys = hull.map((p) => p[1]);
    if (point[0] < Math.min(...xs) || point[0] > Math.max(...xs) || point[1] < Math.min(...ys) || point[1] > Math.max(...ys)) return false;
    const polygons = flattenPaths(paths);
    const inverse = invert(matrix);
    return windowSamples(point).some((sample) => pointInPolygons(polygons, applyToPoint(inverse, sample)));
  });
}

/** Alfa (de 255) a partir del cual un píxel de una imagen cuenta como sólido al seleccionarla en el Stage. */
export const IMAGE_ALPHA_HIT = 10;

/** Máscara de bits (un bit por píxel, por filas) de los píxeles con alfa >= IMAGE_ALPHA_HIT, a partir del alfa de cada píxel. */
export function solidMaskFromAlpha(alpha: ArrayLike<number>): Uint8Array {
  const solid = new Uint8Array(Math.ceil(alpha.length / 8));
  for (let pixel = 0; pixel < alpha.length; pixel++) if (alpha[pixel] >= IMAGE_ALPHA_HIT) solid[pixel >> 3] |= 1 << (pixel & 7);
  return solid;
}

/**
 * ¿Cae el punto (coordenadas de artboard) sobre un píxel opaco de la imagen? Es el hit-test del Stage
 * (clic, doble clic): se elige lo que se ve, así que los píxeles transparentes del PNG dejan pasar el clic
 * a lo de detrás. Se mira una ventana de ±1 px de pantalla para poder pulsar trazos finos. Sin bitmap
 * decodificado todavía, cuenta el rectángulo entero (que es lo que hace el runtime de Rive).
 */
export function hitImagePixels(image: ImageNode, bitmap: { solid: Uint8Array; width: number; height: number } | undefined, matrix: Matrix, point: Vec2, screenScale: number): boolean {
  const local = applyToPoint(invert(matrix), point);
  if (local[0] < 0 || local[1] < 0 || local[0] >= image.width || local[1] >= image.height) return false;
  if (!bitmap) return true;
  const scale = (Math.hypot(matrix[0], matrix[1]) || 1) * screenScale;
  const radius = Math.min(6, Math.round(1 / scale));
  const x = Math.floor((local[0] / image.width) * bitmap.width);
  const y = Math.floor((local[1] / image.height) * bitmap.height);
  for (let row = Math.max(0, y - radius); row <= Math.min(bitmap.height - 1, y + radius); row++) {
    for (let col = Math.max(0, x - radius); col <= Math.min(bitmap.width - 1, x + radius); col++) {
      const pixel = row * bitmap.width + col;
      if ((bitmap.solid[pixel >> 3] >> (pixel & 7)) & 1) return true;
    }
  }
  return false;
}
