import { findNode } from '../../model/tree';
import type { BoneNode, SceneNode, ShapeNode } from '../../model/types';
import { useActiveArtboard } from '../../store/useEditor';

/** Nombre de un hueso del Bind; si el hueso ya no existe, un nombre genérico. */
export function useBoneName() {
  const artboard = useActiveArtboard();
  return (boneId: string): string => findNode(artboard, boneId)?.name ?? 'Hueso';
}

/** Nombres de los huesos a los que está enlazada una forma, en el orden de sus tendones (vacío sin Bind). */
export function useBoundBoneNames(shape: ShapeNode): string[] {
  const boneName = useBoneName();
  return shape.skin?.tendons.map((tendon) => boneName(tendon.boneId)) ?? [];
}

/** Qué hay en la selección para el botón Bind: huesos, formas, los trazados entre ellas y si se puede enlazar. */
export function useBindCandidates(nodes: SceneNode[]) {
  const bones = nodes.filter((node): node is BoneNode => node.type === 'bone');
  const shapes = nodes.filter((node): node is ShapeNode => node.type === 'shape');
  const paths = shapes.filter((shape) => shape.geometry.kind === 'path');
  return { bones, shapes, paths, canBind: bones.length > 0 && shapes.length > 0 };
}
