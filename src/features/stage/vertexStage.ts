// Geometría del Stage en el modo Edit Vertices: dónde están los vértices y las asas, qué hay bajo el puntero y
// qué vértices cubre un rectángulo. Todo en coordenadas del artboard; los márgenes de puntería se dan en píxeles de pantalla.
import { transformPath, type Bounds } from '../../geometry/pathOps';
import { dragHandle, nearestSegment, vertexType } from '../../geometry/vertexEdit';
import type { VertexPatch } from '../../model/vertexEditing';
import type { Artboard, BezierPath, ShapeNode, Vec2, VertexType } from '../../model/types';
import { maxStrokeWidth } from '../../model/paints';
import { findNode } from '../../model/tree';
import { sameVertex, type VertexRef } from '../../model/vertexTracks';
import { shapePaths, skinnedWorldPaths, worldMatrixOf } from '../../render/scene';
import { vertexSpace, type VertexSpace } from '../../render/vertexSpace';

export interface VertexMarker {
  ref: VertexRef;
  point: Vec2;
  /** Extremos de las asas; null si el vértice es Straight (no tiene). */
  inHandle: Vec2 | null;
  outHandle: Vec2 | null;
  type: VertexType;
}

export interface VertexModel {
  nodeId: string;
  markers: VertexMarker[];
  /** Los trazados tal como se ven (con esquinas redondeadas), para el contorno. */
  outline: BezierPath[];
  /** Los trazados con los mismos vértices que la geometría, para partir un tramo. */
  paths: BezierPath[];
  /** Desplazamiento en el artboard → desplazamiento del vértice en el espacio del trazado. */
  toLocalDelta: VertexSpace['toLocalDelta'];
  /** El trazado se pinta con stroke: el contorno de edición va fino para dejarlo ver. */
  strokeVisible: boolean;
}

/**
 * Modelo del trazado que se edita. `displayed` es el artboard tal como se ve (evaluado en Animate), así que los vértices
 * y las asas están donde el usuario los ve; el tipo sale de la forma de diseño, que no cambia con la animación.
 */
export function buildVertexModel(displayed: Artboard, design: ShapeNode): VertexModel | null {
  const shown = findNode(displayed, design.id);
  if (shown?.type !== 'shape' || shown.geometry.kind !== 'path' || design.geometry.kind !== 'path') return null;
  const space = vertexSpace(displayed, shown);
  if (!space) return null;
  const designPaths = design.geometry.paths;
  const markers = space.paths.flatMap((path, p) =>
    path.vertices.map((point, index): VertexMarker => {
      const type = designPaths[p] ? vertexType(designPaths[p], index) : 'detached';
      const handle = (tangent: Vec2): Vec2 | null => (type === 'straight' ? null : [point[0] + tangent[0], point[1] + tangent[1]]);
      return { ref: { path: p, index }, point, inHandle: handle(path.inTangents[index]), outHandle: handle(path.outTangents[index]), type };
    }),
  );
  const world = worldMatrixOf(displayed, shown.id);
  const outline = skinnedWorldPaths(displayed, shown) ?? (world ? shapePaths(displayed, shown, world).map((path) => transformPath(path, world)) : space.paths);
  return { nodeId: design.id, markers, outline, paths: space.paths, toLocalDelta: space.toLocalDelta, strokeVisible: maxStrokeWidth(design) > 0 };
}

/**
 * Los trazados seleccionados para pintarlos con su línea central y sus vértices sin entrar en Edit Vertices (como Rive):
 * ni el que ya se edita, ni los bloqueados u ocultos. Sale en el orden de la selección.
 */
export function selectedPathModels(displayed: Artboard, selection: readonly string[], editing: string | null, locked: ReadonlySet<string>): VertexModel[] {
  return selection.flatMap((id) => {
    const node = findNode(displayed, id);
    if (id === editing || locked.has(id) || node?.type !== 'shape' || !node.visible || node.geometry.kind !== 'path') return [];
    const model = buildVertexModel(displayed, node);
    return model ? [model] : [];
  });
}

/** Si el punto cae sobre un vértice de alguno de los modelos (para que el doble clic sobre un vértice entre en el modo). */
export function hitAnyVertex(models: readonly VertexModel[], point: Vec2, zoom: number): VertexModel | null {
  return models.find((model) => hitVertexModel(model, [], point, zoom)?.kind === 'vertex') ?? null;
}

const VERTEX_RADIUS_PX = 8;
const HANDLE_RADIUS_PX = 7;
const SEGMENT_RADIUS_PX = 6;

export type VertexHit = { kind: 'handle'; ref: VertexRef; side: 'in' | 'out' } | { kind: 'vertex'; ref: VertexRef };

const distance = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Lo que hay bajo el puntero: primero las asas de los vértices seleccionados (los de Rive), luego el vértice más cercano. */
export function hitVertexModel(model: VertexModel, selected: readonly VertexRef[], point: Vec2, zoom: number): VertexHit | null {
  const handleReach = HANDLE_RADIUS_PX / zoom;
  let best: { hit: VertexHit; d: number } | null = null;
  for (const marker of model.markers) {
    if (!selected.some((ref) => sameVertex(ref, marker.ref))) continue;
    for (const side of ['out', 'in'] as const) {
      const handle = side === 'in' ? marker.inHandle : marker.outHandle;
      if (!handle) continue;
      const d = distance(handle, point);
      if (d <= handleReach && (!best || d < best.d)) best = { hit: { kind: 'handle', ref: marker.ref, side }, d };
    }
  }
  if (best) return best.hit;
  const vertexReach = VERTEX_RADIUS_PX / zoom;
  for (const marker of model.markers) {
    const d = distance(marker.point, point);
    if (d <= vertexReach && (!best || d < best.d)) best = { hit: { kind: 'vertex', ref: marker.ref }, d };
  }
  return best?.hit ?? null;
}

export interface SegmentTarget {
  path: number;
  segment: number;
  t: number;
}

/** El tramo bajo el puntero, para partirlo con la pluma. */
export function hitSegment(model: VertexModel, point: Vec2, zoom: number): SegmentTarget | null {
  let best: (SegmentTarget & { d: number }) | null = null;
  model.paths.forEach((path, pathIndex) => {
    const found = nearestSegment(path, point, SEGMENT_RADIUS_PX / zoom);
    if (found && (!best || found.distance < best.d)) best = { path: pathIndex, segment: found.segment, t: found.t, d: found.distance };
  });
  return best ? { path: (best as SegmentTarget).path, segment: (best as SegmentTarget).segment, t: (best as SegmentTarget).t } : null;
}

/**
 * Qué ofrece el puntero dentro del modo: con la pluma, un tramo libre añade un vértice ('add'); sobre un vértice o un asa
 * ('grab') se agarra. Fuera de eso, nada.
 */
export function vertexHover(model: VertexModel, selected: readonly VertexRef[], tool: string, point: Vec2, zoom: number): 'add' | 'grab' | null {
  if (hitVertexModel(model, selected, point, zoom)) return 'grab';
  return tool === 'pen' && hitSegment(model, point, zoom) ? 'add' : null;
}

/** Vértices cuyo punto cae dentro del rectángulo. */
export function verticesInRect(model: VertexModel, rect: Bounds): VertexRef[] {
  return model.markers.filter(({ point }) => point[0] >= rect.minX && point[0] <= rect.maxX && point[1] >= rect.minY && point[1] <= rect.maxY).map((marker) => marker.ref);
}

/**
 * Cambio que produce arrastrar un asa a `tangent` (relativa al vértice, en el espacio local del trazado). Las tangentes
 * que se ven (`shown`, evaluadas en el playhead) mandan, y el tipo es el de diseño: así un vértice Mirrored sigue
 * siéndolo en Animate aunque dos keys no coincidan del todo a mitad de tramo.
 */
export function handleDragPatch(shown: BezierPath, design: BezierPath, ref: VertexRef, side: 'in' | 'out', tangent: Vec2): VertexPatch {
  const { in: inTangent, out: outTangent } = dragHandle(shown, ref.index, side, tangent, vertexType(design, ref.index));
  return { ...ref, inTangent, outTangent };
}

/** Selección tras un clic: Shift alterna el vértice; sin Shift, si ya estaba seleccionado se conserva el grupo (para arrastrarlo). */
export function selectionAfterClick(selected: readonly VertexRef[], ref: VertexRef, shift: boolean): VertexRef[] {
  const has = selected.some((other) => sameVertex(other, ref));
  if (shift) return has ? selected.filter((other) => !sameVertex(other, ref)) : [...selected, ref];
  return has ? [...selected] : [ref];
}
