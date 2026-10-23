// Huesos (Bone de Rive): cadena, contorno y reglas que mantiene el modelo.
import type { Artboard, BoneNode, SceneNode, Vec2 } from './types';
import { isContainer, locateNode } from './tree';

/**
 * Contorno del hueso en sus coordenadas locales: un rombo que nace en el origen (0, 0) y acaba en la punta (length, 0),
 * como el que dibuja Rive. El ancho crece con la longitud pero se queda en un rango legible.
 */
export function boneOutline(length: number): Vec2[] {
  const half = Math.max(3, Math.min(12, length * 0.14));
  const shoulder = Math.min(length * 0.3, half * 2);
  return [[0, 0], [shoulder, -half], [length, 0], [shoulder, half]];
}

/**
 * Deja cada hueso hijo de otro hueso en la punta de su padre: x = longitud del padre, y = 0 y sin origen
 * (Bone::x() y Bone::y() de rive-runtime). Solo el hueso raíz conserva su posición. Muta los nodos que recibe.
 */
export function syncBoneChains(nodes: SceneNode[], parent: BoneNode | null = null): void {
  for (const node of nodes) {
    if (node.type === 'bone') {
      if (parent) {
        node.transform.x = parent.length;
        node.transform.y = 0;
      }
      node.transform.originX = 0;
      node.transform.originY = 0;
    }
    if (isContainer(node)) syncBoneChains(node.children, node.type === 'bone' ? node : null);
  }
}

/** ¿Hay algún hueso en el artboard? */
export function hasBones(artboard: Artboard): boolean {
  const visit = (nodes: SceneNode[]): boolean => nodes.some((node) => node.type === 'bone' || (isContainer(node) && visit(node.children)));
  return visit(artboard.children);
}

/** Un hueso raíz es el que no cuelga de otro hueso: el único con X e Y propias. */
export function isRootBone(artboard: Artboard, boneId: string): boolean {
  const location = locateNode(artboard, boneId);
  return location !== null && location.node.type === 'bone' && location.parent?.type !== 'bone';
}
