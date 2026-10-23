// Huesos en el Stage: cuáles se ven, su contorno en el artboard y cuál hay bajo el puntero. Un hueso no se pinta con el
// artboard (es de edición, como en Rive): lo dibuja drawOverlay y lo eligen estas funciones.
import { applyToPoint, invert, type Matrix } from '../../geometry/matrix';
import { boneOutline } from '../../model/bones';
import { isContainer, lockedNodeIds } from '../../model/tree';
import type { Artboard, SceneNode, Vec2 } from '../../model/types';
import { artboardWorlds } from '../../render/scene';

export interface StageBone {
  id: string;
  /** Matriz local → artboard del hueso. */
  world: Matrix;
  length: number;
  locked: boolean;
}

/** Margen (px de pantalla) alrededor del rombo de un hueso en el que aún se elige. */
const BONE_GRAB_PX = 6;
/** Radio (px de pantalla) en el que se agarra la punta de un hueso para seguir la cadena desde ella. */
const TIP_GRAB_PX = 9;

/** Huesos visibles del artboard, de la raíz a las hojas (los hijos se pintan encima de su padre). */
export function bones(artboard: Artboard): StageBone[] {
  const worlds = artboardWorlds(artboard);
  const locked = lockedNodeIds(artboard);
  const found: StageBone[] = [];
  const visit = (nodes: SceneNode[]) => {
    for (const node of nodes) {
      if (!node.visible) continue;
      if (node.type === 'bone') found.push({ id: node.id, world: worlds.get(node.id)!, length: node.length, locked: locked.has(node.id) });
      if (isContainer(node)) visit(node.children);
    }
  };
  visit(artboard.children);
  return found;
}

/** Punta del hueso en el artboard. */
export const boneTip = (bone: StageBone): Vec2 => applyToPoint(bone.world, [bone.length, 0]);

/** Los cuatro vértices del rombo del hueso en el artboard: origen, hombro, punta y hombro. */
export const boneOutlinePoints = (bone: StageBone): Vec2[] => boneOutline(bone.length).map((point) => applyToPoint(bone.world, point));

function distanceToSegment([px, py]: Vec2, [x0, y0]: Vec2, [x1, y1]: Vec2): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const squared = dx * dx + dy * dy;
  const t = squared === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / squared));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}

/** Distancia de un punto al rombo: 0 si está dentro, y a su borde si está fuera. */
function distanceToOutline(point: Vec2, outline: Vec2[]): number {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  if (inside) return 0;
  return Math.min(...outline.map((vertex, i) => distanceToSegment(point, vertex, outline[(i + 1) % outline.length])));
}

/**
 * Hueso elegible bajo el punto (coordenadas de artboard): el que queda más cerca de su rombo dentro de un margen fijo en
 * pantalla. Los bloqueados no se eligen. En un empate gana el último, que se pinta encima.
 */
export function hitBone(artboard: Artboard, point: Vec2, zoom: number): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const bone of bones(artboard)) {
    if (bone.locked) continue;
    const scale = Math.hypot(bone.world[0], bone.world[1]) || 1;
    const local = applyToPoint(invert(bone.world), point);
    const distance = distanceToOutline(local, boneOutline(bone.length)) * scale;
    if (distance * zoom <= BONE_GRAB_PX && distance <= bestDistance) {
      best = bone.id;
      bestDistance = distance;
    }
  }
  return best;
}

/** Hueso cuya punta está bajo el punto: con la herramienta Bone, un clic ahí sigue la cadena desde ese hueso. */
export function hitBoneTip(artboard: Artboard, point: Vec2, zoom: number): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const bone of bones(artboard)) {
    if (bone.locked) continue;
    const tip = boneTip(bone);
    const distance = Math.hypot(tip[0] - point[0], tip[1] - point[1]);
    if (distance * zoom <= TIP_GRAB_PX && distance <= bestDistance) {
      best = bone.id;
      bestDistance = distance;
    }
  }
  return best;
}
