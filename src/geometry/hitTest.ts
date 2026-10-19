// Hit-testing sin canvas (lo usa el motor de la State Machine, que corre fuera del DOM).
import { collectNodeIds, findNode } from '../model/tree';
import type { Artboard, BezierPath, ShapeNode, Vec2 } from '../model/types';
import { textBoxPath } from '../text/layout';
import { buildRenderList } from '../render/scene';
import { applyToPoint, invert } from './matrix';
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

function distanceToSegment([px, py]: Vec2, [x0, y0]: Vec2, [x1, y1]: Vec2): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / lengthSq));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}

function nearPolylines(polylines: Vec2[][], closed: boolean[], point: Vec2, radius: number): boolean {
  return polylines.some((line, index) => {
    const count = closed[index] ? line.length : line.length - 1;
    for (let i = 0; i < count; i++) if (distanceToSegment(point, line[i], line[(i + 1) % line.length]) <= radius) return true;
    return false;
  });
}

/**
 * Zona de impacto de una forma. Un texto se pulsa en toda su caja, como en Rive
 * (si no, el hueco entre letras no respondería). solid: en el Stage se pulsa el interior
 * (una forma sin relleno solo por el trazo); los listeners cuentan siempre el interior.
 */
export function hitArea(shape: ShapeNode): { paths: BezierPath[]; solid: boolean } {
  if (shape.geometry.kind === 'text') return { paths: [textBoxPath(shape.geometry)], solid: true };
  return { paths: geometryToPaths(shape.geometry), solid: shape.fill.enabled };
}

/**
 * ¿Cae el punto (coordenadas de artboard) sobre la forma del nodo o, si es un
 * grupo, sobre la de alguno de sus hijos? Se mira la geometría completa (sin
 * Trim Path) con la transformación acumulada; un trazo cuenta con su grosor.
 */
export function hitTestNode(artboard: Artboard, nodeId: string, point: Vec2): boolean {
  const node = findNode(artboard, nodeId);
  if (!node) return false;
  const ids = collectNodeIds([node]);
  for (const item of buildRenderList(artboard)) {
    if (!ids.has(item.shape.id)) continue;
    const local = applyToPoint(invert(item.matrix), point);
    const { paths } = hitArea(item.shape);
    const polygons = flattenPaths(paths);
    if (pointInPolygons(polygons, local)) return true;
    const stroke = item.shape.stroke;
    if (stroke.enabled && stroke.width > 0 && nearPolylines(polygons, paths.map((p) => p.closed), local, stroke.width / 2)) return true;
  }
  return false;
}
