// Huesos (Bone de Rive): cadena, contorno y reglas que mantiene el modelo.
import type { Artboard, BoneNode, SceneNode, Vec2 } from './types';
import { isContainer, locateNode, pruneSkins, walkNodes } from './tree';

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
 * (Bone::x() y Bone::y() de rive-runtime). Solo el hueso raíz conserva su posición. Muta los nodos que recibe y
 * devuelve el nombre de los huesos hijos que estaban fuera de su sitio (los que de verdad se movieron).
 */
export function syncBoneChains(nodes: SceneNode[], parent: BoneNode | null = null): string[] {
  const moved: string[] = [];
  for (const node of nodes) {
    if (node.type === 'bone') {
      if (parent) {
        if (Math.abs(node.transform.x - parent.length) > 1e-9 || node.transform.y !== 0) moved.push(node.name);
        node.transform.x = parent.length;
        node.transform.y = 0;
      }
      node.transform.originX = 0;
      node.transform.originY = 0;
    }
    if (isContainer(node)) moved.push(...syncBoneChains(node.children, node.type === 'bone' ? node : null));
  }
  return moved;
}

/** ¿Hay algún hueso en el artboard? */
export function hasBones(artboard: Artboard): boolean {
  const visit = (nodes: SceneNode[]): boolean => nodes.some((node) => node.type === 'bone' || (isContainer(node) && visit(node.children)));
  return visit(artboard.children);
}

/**
 * Lo que el modelo mantiene tras cualquier edición: los huesos hijos en la punta de su padre y sin Bind obsoleto.
 * Un Bind guarda los pesos de cada vértice; si el trazado ya no tiene los mismos vértices (se añadió o quitó alguno) o
 * si falta un hueso, los pesos no valen y la forma vuelve a su diseño (en Rive hay que volver a hacer el Bind).
 */
export function normalizeBones(artboard: Artboard): void {
  syncBoneChains(artboard.children);
  const boneIds = new Set<string>();
  walkNodes(artboard.children, (node) => {
    if (node.type === 'bone') boneIds.add(node.id);
  });
  const missing = new Set<string>();
  walkNodes(artboard.children, (node) => {
    if (node.type !== 'shape' || !node.skin) return;
    const { geometry, skin } = node;
    const aligned = geometry.kind === 'path' && skin.weights.length === geometry.paths.length && geometry.paths.every((path, p) => skin.weights[p].length === path.vertices.length);
    if (!aligned) node.skin = undefined;
    else for (const tendon of skin.tendons) if (!boneIds.has(tendon.boneId)) missing.add(tendon.boneId);
  });
  if (missing.size > 0) pruneSkins(artboard, missing);
}

/** Un hueso raíz es el que no cuelga de otro hueso: el único con X e Y propias. */
export function isRootBone(artboard: Artboard, boneId: string): boolean {
  const location = locateNode(artboard, boneId);
  return location !== null && location.node.type === 'bone' && location.parent?.type !== 'bone';
}

/**
 * Un hueso hijo no tiene posición propia (es la punta de su padre) y el motor ignora sus pistas x e y. Al colgar un
 * hueso raíz de otro se quitan esas pistas de todas las animaciones para que no queden en el archivo ni salgan en un
 * Lottie como transformación del grupo. Devuelve cuántas pistas quitó.
 */
export function removeBonePositionTracks(artboard: Artboard, boneId: string): number {
  let removed = 0;
  for (const animation of artboard.animations) {
    const kept = animation.tracks.filter((track) => !(track.nodeId === boneId && (track.property === 'x' || track.property === 'y')));
    removed += animation.tracks.length - kept.length;
    animation.tracks = kept;
  }
  return removed;
}
