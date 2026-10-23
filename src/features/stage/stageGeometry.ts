// Geometría del Stage: vista (zoom/pan), gizmo de selección y hit testing.
import { hitArea, hitImagePixels, pointInClips } from '../../geometry/hitTest';
import { applyToPoint, invert, multiply, type Matrix } from '../../geometry/matrix';
import { isEmptyBounds, tracePaths, transformPath, type Bounds } from '../../geometry/pathOps';
import { boneOutline } from '../../model/bones';
import { localBounds } from '../../model/editing';
import { firstStroke, maxStrokeWidth } from '../../model/paints';
import { findNode, locateNode, lockedNodeIds } from '../../model/tree';
import type { Artboard, BezierPath, Vec2 } from '../../model/types';
import { indexAtPoint, layoutText } from '../../text/layout';
import { getDecodedImage } from '../../render/imageStore';
import { buildRenderList, renderItemNode, worldMatrixOf, type RenderItem } from '../../render/scene';
import type { Viewport } from '../../store/editorStore';

export function viewMatrix(viewport: Viewport): Matrix {
  return [viewport.zoom, 0, 0, viewport.zoom, viewport.panX, viewport.panY];
}

export function screenToArtboard(viewport: Viewport, point: Vec2): Vec2 {
  return [(point[0] - viewport.panX) / viewport.zoom, (point[1] - viewport.panY) / viewport.zoom];
}

/** Encaja un rectángulo (en coordenadas de artboard) en el Stage con margen. */
export function fitViewport(bounds: Bounds, width: number, height: number, padding = 60): Viewport {
  const w = Math.max(bounds.maxX - bounds.minX, 1);
  const h = Math.max(bounds.maxY - bounds.minY, 1);
  const zoom = Math.max(0.05, Math.min(8, Math.min((width - padding * 2) / w, (height - padding * 2) / h)));
  return {
    zoom,
    panX: width / 2 - ((bounds.minX + bounds.maxX) / 2) * zoom,
    panY: height / 2 - ((bounds.minY + bounds.maxY) / 2) * zoom,
  };
}

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'origin';

export interface Gizmo {
  nodeId: string;
  /** Local del nodo → pantalla. */
  matrix: Matrix;
  bounds: Bounds | null;
  outline: Vec2[];
  handles: { id: HandleId; point: Vec2; local: Vec2 }[];
  origin: Vec2;
}

export function computeGizmo(artboard: Artboard, nodeId: string, viewport: Viewport): Gizmo | null {
  const node = findNode(artboard, nodeId);
  const world = worldMatrixOf(artboard, nodeId);
  if (!node || !world) return null;
  const matrix = multiply(viewMatrix(viewport), world);
  const origin = applyToPoint(matrix, [node.transform.originX, node.transform.originY]);
  // Un hueso se marca con su rombo; no tiene manejadores de escala ni origen que mover.
  if (node.type === 'bone') return { nodeId, matrix, bounds: null, outline: boneOutline(node.length).map((point) => applyToPoint(matrix, point)), handles: [], origin };
  const raw = localBounds(node, world);
  if (isEmptyBounds(raw)) {
    return { nodeId, matrix, bounds: null, outline: [], handles: [{ id: 'origin', point: origin, local: [node.transform.originX, node.transform.originY] }], origin };
  }
  const { minX, minY, maxX, maxY } = raw;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const locals: [HandleId, Vec2][] = [
    ['nw', [minX, minY]],
    ['n', [midX, minY]],
    ['ne', [maxX, minY]],
    ['e', [maxX, midY]],
    ['se', [maxX, maxY]],
    ['s', [midX, maxY]],
    ['sw', [minX, maxY]],
    ['w', [minX, midY]],
  ];
  const handles = locals.map(([id, local]) => ({ id, local, point: applyToPoint(matrix, local) }));
  handles.push({ id: 'origin', point: origin, local: [node.transform.originX, node.transform.originY] });
  const outline = [handles[0].point, handles[2].point, handles[4].point, handles[6].point];
  return { nodeId, matrix, bounds: raw, outline, handles, origin };
}

const HANDLE_RADIUS = 8;

export function hitHandle(gizmo: Gizmo, point: Vec2, allowed: (id: HandleId) => boolean): HandleId | null {
  // El origen tiene prioridad: suele quedar dentro de la forma.
  const ordered = [...gizmo.handles.filter((h) => h.id === 'origin'), ...gizmo.handles.filter((h) => h.id !== 'origin')];
  for (const handle of ordered) {
    if (!allowed(handle.id)) continue;
    if (Math.hypot(handle.point[0] - point[0], handle.point[1] - point[1]) <= HANDLE_RADIUS) return handle.id;
  }
  return null;
}

let hitContext: CanvasRenderingContext2D | null = null;
function getHitContext(): CanvasRenderingContext2D | null {
  if (!hitContext) hitContext = document.createElement('canvas').getContext('2d');
  return hitContext;
}

/** Formas que un clic puede alcanzar, de abajo arriba: sin las ocultas, las bloqueadas ni las de opacidad (casi) 0. */
export function pickableItems(artboard: Artboard): RenderItem[] {
  const locked = lockedNodeIds(artboard);
  return buildRenderList(artboard).filter((item) => !locked.has(renderItemNode(item).id) && item.opacity > 0.01);
}

/** Forma visible más alta bajo el punto (coordenadas de artboard). Las bloqueadas no se pueden pulsar: el clic pasa a lo que haya detrás. */
export function hitTestShape(artboard: Artboard, point: Vec2, zoom: number): string | null {
  const ctx = getHitContext();
  if (!ctx) return null;
  const items = pickableItems(artboard);
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    // Lo recortado no se ve, así que el clic pasa a lo de detrás (F79).
    if (item.clips.length > 0 && !pointInClips(item.clips, point)) continue;
    if (item.kind === 'image') {
      if (hitImagePixels(item.image, getDecodedImage(item.image.assetId), item.matrix, point, zoom)) return item.image.id;
      continue;
    }
    if (hitShapeItem(ctx, item, point, zoom)) return item.shape.id;
  }
  return null;
}

/** Margen de puntería (px de pantalla): un trazo más fino que esto se pulsa como si midiera esto. */
const PICK_SLOP = 8;

/**
 * ¿Cae el punto (coordenadas de artboard) en lo que pinta la forma? Cada pintura activa cuenta con su propio trazado
 * (efectos Trim y Dash incluidos): el interior de un Fill y la banda de un Stroke con su grosor (sin Apply transform,
 * medido en el artboard). Siempre queda el margen de puntería sobre
 * el contorno, como antes. Un texto se pulsa por su caja (hitArea), sin calcular los contornos de sus glifos.
 */
function hitShapeItem(ctx: CanvasRenderingContext2D, item: Extract<RenderItem, { kind: 'shape' }>, point: Vec2, zoom: number): boolean {
  const { shape } = item;
  const local = applyToPoint(invert(item.matrix), point);
  const scale = Math.hypot(item.matrix[0], item.matrix[1]) || 1;
  const slop = PICK_SLOP / (zoom * scale);
  const outline = (paths: BezierPath[]) => {
    const path = new Path2D();
    tracePaths(path, paths);
    return path;
  };
  if (shape.geometry.kind === 'text') {
    const area = hitArea(shape);
    const stroke = firstStroke(shape);
    ctx.lineWidth = Math.max(maxStrokeWidth(shape), slop);
    ctx.lineCap = stroke?.cap ?? 'round';
    ctx.lineJoin = stroke?.join ?? 'round';
    const path = outline(area.paths);
    return (area.solid && ctx.isPointInPath(path, local[0], local[1])) || ctx.isPointInStroke(path, local[0], local[1]);
  }
  const active = shape.paints.filter((paint) => paint.enabled && (paint.kind === 'fill' || paint.width > 0));
  if (active.length === 0) return strokeHit(ctx, outline(item.paths), local, slop, 'round', 'round');
  return active.some((paint) => {
    const paths = item.paintPaths(paint);
    if (paths.length === 0) return false;
    if (paint.kind === 'fill') return ctx.isPointInPath(outline(paths), local[0], local[1]) || strokeHit(ctx, outline(paths), local, slop, 'round', 'round');
    // Mismos remates que al pintar: con butt, el extremo de un trazado abierto no se podría pulsar.
    if (paint.transformAffectsStroke) return strokeHit(ctx, outline(paths), local, Math.max(paint.width, slop), paint.cap, paint.join);
    const inArtboard = outline(paths.map((path) => transformPath(path, item.matrix)));
    return strokeHit(ctx, inArtboard, point, Math.max(paint.width, PICK_SLOP / zoom), paint.cap, paint.join);
  });
}

function strokeHit(ctx: CanvasRenderingContext2D, path: Path2D, point: Vec2, width: number, cap: CanvasLineCap, join: CanvasLineJoin): boolean {
  ctx.lineWidth = width;
  ctx.lineCap = cap;
  ctx.lineJoin = join;
  return ctx.isPointInStroke(path, point[0], point[1]);
}

/** Margen (px de pantalla) alrededor de la caja de un texto en edición que aún cuenta como dentro. */
const TEXT_EDIT_SLOP = 6;

/**
 * Hueco entre caracteres del texto bajo el punto (coordenadas de artboard), o null si
 * cae fuera de su caja. clamp: fuera de la caja da el hueco más cercano (arrastrar una selección).
 */
export function textIndexAt(artboard: Artboard, nodeId: string, point: Vec2, zoom: number, clamp = false): number | null {
  const node = findNode(artboard, nodeId);
  const world = worldMatrixOf(artboard, nodeId);
  if (node?.type !== 'shape' || node.geometry.kind !== 'text' || !world) return null;
  const local = applyToPoint(invert(world), point);
  const layout = layoutText(node.geometry);
  const slop = TEXT_EDIT_SLOP / (zoom * (Math.hypot(world[0], world[1]) || 1));
  const inside = local[0] >= -slop && local[0] <= layout.width + slop && local[1] >= -slop && local[1] <= layout.height + slop;
  return inside || clamp ? indexAtPoint(layout, local) : null;
}

/**
 * Nodo que selecciona un clic sobre una forma. Como en Rive, el clic normal
 * selecciona al nivel de la selección actual (o el de primer nivel) y Ctrl+clic
 * hace Deep Select de la forma.
 */
export function selectableNode(artboard: Artboard, shapeId: string, currentSelection: string[], deep: boolean): string {
  if (deep) return shapeId;
  const location = locateNode(artboard, shapeId);
  if (!location) return shapeId;
  const chain = [...location.ancestors.map((a) => a.id), shapeId];
  const current = currentSelection[currentSelection.length - 1];
  const currentParent = current ? locateNode(artboard, current)?.parent?.id ?? null : null;
  if (current) {
    // Si el clic cae dentro de lo seleccionado o de un hermano suyo, se queda a ese nivel.
    const index = chain.findIndex((id) => {
      const parent = locateNode(artboard, id)?.parent?.id ?? null;
      return parent === currentParent;
    });
    if (index >= 0) return chain[index];
  }
  return chain[0];
}

/**
 * Doble clic sobre `shapeId` (la forma visible bajo el puntero): el hijo del nodo seleccionado que
 * contiene esa forma, es decir, un nivel más hacia dentro, como en Figma y Rive. Cada doble clic baja
 * un nivel en grupos anidados. Devuelve null si no hay nada que bajar: la forma ya es la selección
 * (entonces el doble clic edita, p. ej. un texto). De todos los seleccionados que estén en la cadena
 * de la forma manda el más profundo, sin importar el orden. Si ninguno lo está, entra por el nivel
 * superior, como un clic normal.
 */
export function descendTarget(artboard: Artboard, shapeId: string, currentSelection: string[]): string | null {
  const location = locateNode(artboard, shapeId);
  if (!location) return null;
  const chain = [...location.ancestors.map((a) => a.id), shapeId];
  // Manda el seleccionado más profundo de la cadena, así el orden de selección no importa.
  const index = Math.max(-1, ...currentSelection.map((id) => chain.indexOf(id)));
  if (index < 0) return chain[0];
  return index + 1 < chain.length ? chain[index + 1] : null;
}

/** Caja alineada con los ejes que ocupa el nodo en el artboard (con la rotación y la escala de toda su cadena). */
export function worldBounds(artboard: Artboard, nodeId: string): Bounds | null {
  const node = findNode(artboard, nodeId);
  const world = worldMatrixOf(artboard, nodeId);
  if (!node || !world) return null;
  const local = localBounds(node, world);
  if (isEmptyBounds(local)) return null;
  const corners: Vec2[] = [[local.minX, local.minY], [local.maxX, local.minY], [local.maxX, local.maxY], [local.minX, local.maxY]];
  const points = corners.map((corner) => applyToPoint(world, corner));
  return {
    minX: Math.min(...points.map((p) => p[0])),
    minY: Math.min(...points.map((p) => p[1])),
    maxX: Math.max(...points.map((p) => p[0])),
    maxY: Math.max(...points.map((p) => p[1])),
  };
}

/**
 * Nodos que selecciona un rectángulo de selección (coordenadas de artboard). Decisión: basta con
 * que el rectángulo toque la caja del nodo (intersección, como en Rive y Figma), no hace falta
 * contenerla. Se elige al nivel de la selección actual (sus hermanos) o, sin selección, el de
 * primer nivel, igual que un clic; las capas ocultas y las bloqueadas se saltan.
 */
export function marqueeHits(artboard: Artboard, rect: Bounds, currentSelection: string[]): string[] {
  const primary = currentSelection[currentSelection.length - 1];
  const siblings = primary ? (locateNode(artboard, primary)?.parent?.children ?? artboard.children) : artboard.children;
  const locked = lockedNodeIds(artboard);
  return siblings
    .filter((node) => node.visible && !locked.has(node.id))
    .filter((node) => {
      const box = worldBounds(artboard, node.id);
      return box !== null && box.maxX >= rect.minX && box.minX <= rect.maxX && box.maxY >= rect.minY && box.minY <= rect.maxY;
    })
    .map((node) => node.id);
}
