// Bind: enlazar el trazado de una forma a huesos (Skin de Rive) y quitar el enlace.
import { bindSkin, type BindBone } from '../geometry/skinning';
import { findNode, walkNodes } from '../model/tree';
import type { Artboard, ShapeNode } from '../model/types';
import { computeWorlds } from './scene';

export type BindFailure = 'noShape' | 'notPath' | 'noBones';

/** ¿Se puede enlazar esta forma? Solo los trazados (BezierPath); las formas procedurales hay que convertirlas antes. */
export function bindableShape(node: { type: string; geometry?: { kind: string } } | null | undefined): boolean {
  return node?.type === 'shape' && node.geometry?.kind === 'path';
}

/**
 * Enlaza la forma a los huesos indicados con la pose actual del diseño como pose de reposo. Los tendones van en
 * el orden del documento. Muta el artboard y devuelve null si ha ido bien, o por qué no se pudo.
 */
export function bindShape(artboard: Artboard, shapeId: string, boneIds: readonly string[]): BindFailure | null {
  const shape = findNode(artboard, shapeId);
  if (shape?.type !== 'shape') return 'noShape';
  if (shape.geometry.kind !== 'path') return 'notPath';
  const wanted = new Set(boneIds);
  const worlds = computeWorlds(artboard);
  const bones: BindBone[] = [];
  walkNodes(artboard.children, (node) => {
    if (node.type === 'bone' && wanted.has(node.id)) bones.push({ id: node.id, world: worlds.get(node.id)!, length: node.length });
  });
  if (bones.length === 0) return 'noBones';
  shape.skin = bindSkin(shape.geometry.paths, worlds.get(shape.id)!, bones);
  return null;
}

/** Quita el Bind: el trazado vuelve a verse como se diseñó. */
export function unbindShape(shape: ShapeNode): void {
  shape.skin = undefined;
}
