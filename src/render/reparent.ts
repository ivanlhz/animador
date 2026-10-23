// Mover un nodo de padre sin que se mueva en pantalla: lo que pide colgar algo de un hueso (o soltarlo de él).
import { IDENTITY, invert, multiply } from '../geometry/matrix';
import { transformFromMatrix } from '../model/editing';
import { findNode, moveNodeTo } from '../model/tree';
import type { Artboard } from '../model/types';
import { computeWorlds } from './scene';

/**
 * Como moveNodeTo, pero recalcula la transformación del nodo para que su matriz de mundo no cambie. Su origen y su
 * opacidad propia se conservan. Muta el artboard; devuelve false si no se pudo mover.
 */
export function moveNodeKeepingWorld(artboard: Artboard, nodeId: string, parentId: string | null, index: number): boolean {
  const before = computeWorlds(artboard).get(nodeId);
  if (!moveNodeTo(artboard, nodeId, parentId, index)) return false;
  const node = findNode(artboard, nodeId);
  const parentWorld = parentId === null ? IDENTITY : computeWorlds(artboard).get(parentId);
  if (node && before && parentWorld) node.transform = transformFromMatrix(multiply(invert(parentWorld), before), [node.transform.originX, node.transform.originY], node.transform.opacity);
  return true;
}
