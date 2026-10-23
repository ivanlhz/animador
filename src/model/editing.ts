// Operaciones de edición que necesitan geometría (agrupar, desagrupar, duplicar,
// mover el origen). Mutan el borrador del artboard que reciben.
import { applyToPoint, applyToVector, decompose, IDENTITY, multiply, rotationDeg, scaling, transformToMatrix, translation, type Matrix } from '../geometry/matrix';
import { EMPTY_BOUNDS, isEmptyBounds, pathsBounds, unionBounds, type Bounds } from '../geometry/pathOps';
import { geometryToPaths } from '../geometry/shapes';
import { textBox } from '../text/layout';
import { inheritGroupClips, remapClips } from './clips';
import { createGroup, createId } from './factory';
import { boneOutline } from './bones';
import { strokesOf } from './paints';
import { isContainer, locateNode, walkNodes } from './tree';
import type { Artboard, SceneNode, ShapeNode, Transform, Vec2 } from './types';

/**
 * Margen que el trazo añade a la caja local de una forma, en x y en y locales. Un Stroke normal escala con la forma:
 * mide width / 2 en local. Uno sin Apply transform mide width / 2 en el artboard, así que en local son las extensiones
 * de ese círculo bajo la inversa de la matriz de mundo (con escala no uniforme o giro cada eje recibe la suya).
 */
function strokePadding(node: ShapeNode, world: Matrix): Vec2 {
  const det = world[0] * world[3] - world[1] * world[2];
  const invertible = Math.abs(det) > 1e-12;
  const padding: Vec2 = [0, 0];
  for (const stroke of strokesOf(node)) {
    if (!stroke.enabled) continue;
    const radius = stroke.width / 2;
    const fixed = !stroke.transformAffectsStroke && invertible;
    padding[0] = Math.max(padding[0], fixed ? (radius * Math.hypot(world[3], world[2])) / Math.abs(det) : radius);
    padding[1] = Math.max(padding[1], fixed ? (radius * Math.hypot(world[1], world[0])) / Math.abs(det) : radius);
  }
  return padding;
}

/**
 * Límites del contenido de un nodo en sus coordenadas locales. `world` es su matriz local a artboard (con la cadena de
 * padres): hace falta para el margen de un Stroke sin Apply transform; sin ella se toma la del propio nodo.
 */
export function localBounds(node: SceneNode, world: Matrix = transformToMatrix(node.transform)): Bounds {
  if (node.type === 'shape') {
    // Un texto ocupa su caja (con el interlineado), no solo la tinta de los glifos.
    const bounds = node.geometry.kind === 'text' ? textBox(node.geometry) : pathsBounds(geometryToPaths(node.geometry));
    const [padX, padY] = strokePadding(node, world);
    return isEmptyBounds(bounds) ? bounds : { minX: bounds.minX - padX, minY: bounds.minY - padY, maxX: bounds.maxX + padX, maxY: bounds.maxY + padY };
  }
  // Un hueso ocupa su contorno, de su origen a su punta; sus hijos tienen sus propias cajas.
  if (node.type === 'bone') {
    const outline = boneOutline(node.length);
    return pathsBounds([{ vertices: outline, inTangents: outline.map(() => [0, 0]), outTangents: outline.map(() => [0, 0]), closed: true }]);
  }
  // Una imagen ocupa su bitmap, de (0, 0) a su tamaño.
  if (node.type === 'image') return { minX: 0, minY: 0, maxX: node.width, maxY: node.height };
  return node.children.reduce((acc, child) => unionBounds(acc, boundsInParent(child, world)), { ...EMPTY_BOUNDS });
}

/** Límites de un nodo expresados en el espacio de su padre (`parentWorld`: matriz de mundo del padre, identidad por defecto). */
export function boundsInParent(node: SceneNode, parentWorld: Matrix = IDENTITY): Bounds {
  const m = transformToMatrix(node.transform);
  const local = localBounds(node, multiply(parentWorld, m));
  if (isEmptyBounds(local)) return local;
  const corners: Vec2[] = [
    [local.minX, local.minY],
    [local.maxX, local.minY],
    [local.maxX, local.maxY],
    [local.minX, local.maxY],
  ].map((p) => applyToPoint(m, p as Vec2));
  return corners.reduce<Bounds>(
    (b, [x, y]) => ({ minX: Math.min(b.minX, x), minY: Math.min(b.minY, y), maxX: Math.max(b.maxX, x), maxY: Math.max(b.maxY, y) }),
    { ...EMPTY_BOUNDS },
  );
}

/** Transform cuya matriz es m, conservando el origen indicado. */
export function transformFromMatrix(m: Matrix, origin: Vec2, opacity: number): Transform {
  const placed = decompose(multiply(m, translation(origin[0], origin[1])));
  return {
    x: placed.x,
    y: placed.y,
    originX: origin[0],
    originY: origin[1],
    scaleX: placed.scaleX,
    scaleY: placed.scaleY,
    rotation: placed.rotation,
    opacity,
  };
}

/**
 * Agrupa nodos hermanos. El grupo queda con su origen en el centro de la
 * selección, así que rotar o escalar el grupo pivota sobre ese centro.
 */
export function groupNodes(artboard: Artboard, nodeIds: string[]): string | null {
  const locations = nodeIds.map((id) => locateNode(artboard, id)).filter((l) => l !== null);
  if (locations.length === 0) return null;
  const siblings = locations[0].siblings;
  const sameParent = locations.filter((l) => l.siblings === siblings).sort((a, b) => a.index - b.index);
  // Matriz de mundo del padre común: el margen de un Stroke sin Apply transform depende de la escala de la cadena.
  const parentWorld = sameParent[0].ancestors.reduce((world, ancestor) => multiply(world, transformToMatrix(ancestor.transform)), IDENTITY);
  const bounds = sameParent.reduce((acc, l) => unionBounds(acc, boundsInParent(l.node, parentWorld)), { ...EMPTY_BOUNDS });
  const center: Vec2 = isEmptyBounds(bounds) ? [0, 0] : [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
  const insertAt = sameParent[sameParent.length - 1].index - (sameParent.length - 1);
  for (const location of [...sameParent].reverse()) siblings.splice(location.index, 1);
  const group = createGroup(
    sameParent.map((l) => l.node),
    { x: center[0], y: center[1], originX: center[0], originY: center[1] },
  );
  siblings.splice(insertAt, 0, group);
  return group.id;
}

/** Saca los hijos del grupo a su padre conservando su posición visual. */
export function ungroupNode(artboard: Artboard, groupId: string): string[] {
  const location = locateNode(artboard, groupId);
  if (!location || location.node.type !== 'group') return [];
  const group = location.node;
  const groupMatrix = transformToMatrix(group.transform);
  const children = group.children.map((child) => {
    const m = multiply(groupMatrix, transformToMatrix(child.transform));
    child.transform = transformFromMatrix(m, [child.transform.originX, child.transform.originY], child.transform.opacity * group.transform.opacity);
    inheritGroupClips(group, child);
    return child;
  });
  location.siblings.splice(location.index, 1, ...children);
  for (const animation of artboard.animations) {
    animation.tracks = animation.tracks.filter((track) => track.nodeId !== groupId);
  }
  return children.map((c) => c.id);
}

function cloneWithNewIds(node: SceneNode, idMap: Map<string, string>): SceneNode {
  const copy: SceneNode = structuredClone(node);
  const reassign = (n: SceneNode) => {
    const fresh = createId(n.type);
    idMap.set(n.id, fresh);
    n.id = fresh;
    if (isContainer(n)) n.children.forEach(reassign);
  };
  reassign(copy);
  remapSkins([copy], idMap);
  remapClips([copy], idMap);
  // Una restricción con target dentro de lo copiado sigue a la copia de su target; fuera de él, al mismo nodo.
  walkNodes([copy], (n) => {
    for (const constraint of n.constraints ?? []) {
      constraint.id = createId('constraint');
      if (constraint.targetId && idMap.has(constraint.targetId)) constraint.targetId = idMap.get(constraint.targetId)!;
    }
  });
  return copy;
}

/** Una forma enlazada a huesos copiados sigue a los de la copia; a los de fuera, a los mismos. */
function remapSkins(nodes: SceneNode[], idMap: ReadonlyMap<string, string>): void {
  walkNodes(nodes, (n) => {
    if (n.type === 'shape' && n.skin) for (const tendon of n.skin.tendons) tendon.boneId = idMap.get(tendon.boneId) ?? tendon.boneId;
  });
}

/** Duplica nodos (con sus pistas de animación) justo encima de los originales. */
export function duplicateNodes(artboard: Artboard, nodeIds: string[]): string[] {
  const created: string[] = [];
  /** Todos los ids copiados de esta llamada: una forma y los huesos a los que sigue pueden duplicarse juntos. */
  const allCopies = new Map<string, string>();
  const copies: SceneNode[] = [];
  for (const id of nodeIds) {
    const location = locateNode(artboard, id);
    if (!location) continue;
    const idMap = new Map<string, string>();
    const copy = cloneWithNewIds(location.node, idMap);
    copy.name = `${location.node.name} copy`;
    location.siblings.splice(location.index + 1, 0, copy);
    for (const animation of artboard.animations) {
      const copies = animation.tracks
        .filter((track) => idMap.has(track.nodeId))
        .map((track) => ({ ...structuredClone(track), nodeId: idMap.get(track.nodeId)! }));
      for (const track of copies) track.keyframes.forEach((k) => (k.id = createId('key')));
      animation.tracks.push(...copies);
    }
    created.push(copy.id);
    copies.push(copy);
    for (const [from, to] of idMap) allCopies.set(from, to);
  }
  remapSkins(copies, allCopies);
  remapClips(copies, allCopies);
  return created;
}

/** Mueve el origen (pivote) sin que la forma se desplace en pantalla. */
export function setOriginKeepingPosition(transform: Transform, origin: Vec2): void {
  const linear = multiply(rotationDeg(transform.rotation), scaling(transform.scaleX, transform.scaleY));
  const delta = applyToVector(linear, [origin[0] - transform.originX, origin[1] - transform.originY]);
  transform.x += delta[0];
  transform.y += delta[1];
  transform.originX = origin[0];
  transform.originY = origin[1];
}
