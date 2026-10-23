// Restricciones (Constraints de Rive) sobre las matrices de mundo de un artboard.
//
// Orden de TransformComponent::updateWorldTransform de rive-runtime: primero se compone
// mundo = mundo del padre × transformación local y después se aplican las restricciones del
// nodo, en el orden en que se añadieron, sobre esa matriz de mundo. Los hijos se componen
// con el mundo ya restringido. El target se resuelve antes que el nodo que restringe
// (TargetedConstraint::buildDependencies), así que su propia restricción ya cuenta.
import { isContainer, walkNodes } from '../model/tree';
import type { Artboard, DistanceConstraint, SceneNode, Vec2 } from '../model/types';
import { applyToPoint, IDENTITY, multiply, transformToMatrix, translation, type Matrix } from './matrix';

/** Por debajo de esta distancia Rive no mueve nada (DistanceConstraint::constrain). */
const MIN_DISTANCE = 0.001;

export function hasConstraints(artboard: Artboard): boolean {
  let found = false;
  walkNodes(artboard.children, (node) => {
    if (node.constraints?.length) found = true;
  });
  return found;
}

/**
 * Punto que Rive trata como posición del nodo (la translación de su mundo): el origen del nodo
 * (originX, originY) colocado en (x, y). animador pone el origen en la matriz; Rive no tiene origen
 * y desplaza la geometría, así que su translación de mundo es la imagen del origen.
 */
function positionOf(node: SceneNode, world: Matrix): Vec2 {
  return applyToPoint(world, [node.transform.originX, node.transform.originY]);
}

/** Distance Constraint de Rive (distance_constraint.cpp) sobre la matriz de mundo de Rive, la que no lleva origen: su translación es la posición. */
function constrainDistance(constraint: DistanceConstraint, world: Matrix, target: Vec2): Matrix {
  const [ox, oy] = [world[4], world[5]];
  const dx = ox - target[0];
  const dy = oy - target[1];
  const current = Math.hypot(dx, dy);
  if (constraint.mode === 'closer' && current < constraint.distance) return world;
  if (constraint.mode === 'further' && current > constraint.distance) return world;
  if (current < MIN_DISTANCE) return world;
  const scale = constraint.distance / current;
  const wantedX = target[0] + dx * scale;
  const wantedY = target[1] + dy * scale;
  const k = Math.min(1, Math.max(0, constraint.strength));
  const moved: Matrix = [...world];
  moved[4] += (wantedX - ox) * k;
  moved[5] += (wantedY - oy) * k;
  return moved;
}

/**
 * Matriz local → artboard de todos los nodos con sus restricciones aplicadas. Con un ciclo
 * (A restringido por B y B por A, o un padre por un descendiente suyo: Rive los rechaza con "Dependency
 * cycle!" y deja los nodos en la identidad) la restricción que cierra el ciclo se ignora, y su id se
 * anota en `ignored` si se pasa (el exportador omite esas mismas restricciones).
 */
export function constrainedWorlds(artboard: Artboard, ignored?: Set<string>): Map<string, Matrix> {
  const entries = new Map<string, { node: SceneNode; parentId: string | null }>();
  const index = (nodes: SceneNode[], parentId: string | null) => {
    for (const node of nodes) {
      entries.set(node.id, { node, parentId });
      if (isContainer(node)) index(node.children, node.id);
    }
  };
  index(artboard.children, null);

  const worlds = new Map<string, Matrix>();
  const visiting = new Set<string>();
  /** Resolver el target obligaría a resolver un nodo que ya se está resolviendo (él o uno de sus antepasados). */
  const closesCycle = (targetId: string) => {
    for (let id: string | null = targetId; id !== null; id = entries.get(id)!.parentId) if (visiting.has(id)) return true;
    return false;
  };
  const worldOf = (id: string): Matrix => {
    const known = worlds.get(id);
    if (known) return known;
    const { node, parentId } = entries.get(id)!;
    visiting.add(id);
    const parent = parentId === null ? IDENTITY : worldOf(parentId);
    // La matriz de animador lleva el origen (T(-origen) al final); la de Rive no, y es sobre esa sobre la que restringe.
    const origin = translation(node.transform.originX, node.transform.originY);
    let rive = multiply(multiply(parent, transformToMatrix(node.transform)), origin);
    for (const constraint of node.constraints ?? []) {
      const target = constraint.targetId === null ? undefined : entries.get(constraint.targetId);
      if (!target) continue;
      if (closesCycle(constraint.targetId!)) {
        ignored?.add(constraint.id);
        continue;
      }
      rive = constrainDistance(constraint, rive, positionOf(target.node, worldOf(constraint.targetId!)));
    }
    visiting.delete(id);
    const world = multiply(rive, translation(-node.transform.originX, -node.transform.originY));
    worlds.set(id, world);
    return world;
  };
  for (const id of entries.keys()) worldOf(id);
  return worlds;
}

/** Ids de las restricciones que cierran un ciclo de dependencias y que el motor ignora. */
export function cyclicConstraintIds(artboard: Artboard): Set<string> {
  const ignored = new Set<string>();
  if (hasConstraints(artboard)) constrainedWorlds(artboard, ignored);
  return ignored;
}

/**
 * ¿Crearía un ciclo restringir `nodeId` a `targetId`? Pasa si el target es el propio nodo, un descendiente suyo
 * o algo que ya depende de él: de su padre, o del target de alguna de sus restricciones, y así transitivamente.
 */
export function wouldCloseCycle(artboard: Artboard, nodeId: string, targetId: string): boolean {
  const parents = new Map<string, string | null>();
  const nodes = new Map<string, SceneNode>();
  const index = (children: SceneNode[], parentId: string | null) => {
    for (const node of children) {
      parents.set(node.id, parentId);
      nodes.set(node.id, node);
      if (isContainer(node)) index(node.children, node.id);
    }
  };
  index(artboard.children, null);
  const seen = new Set<string>();
  const stack = [targetId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (id === nodeId) return true;
    if (seen.has(id) || !nodes.has(id)) continue;
    seen.add(id);
    const parent = parents.get(id);
    if (parent) stack.push(parent);
    for (const constraint of nodes.get(id)!.constraints ?? []) if (constraint.targetId) stack.push(constraint.targetId);
  }
  return false;
}
