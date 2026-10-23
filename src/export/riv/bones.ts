// Huesos y Skin del documento -> Bone, RootBone, Skin, Tendon y Weight del .riv (src/bones/*.cpp de rive-runtime).
import type { BoneNode } from '../../model/types';
import type { RivContext } from './context';
import { rivObject } from './file';
import type { TransformFields } from './shapes';

/**
 * Un hueso raíz (RootBone) conserva su posición; uno hijo de otro hueso (Bone) no tiene x ni y propias: Rive las
 * calcula (x = longitud del padre, y = 0). Mide `length` a lo largo de su eje X y no tiene origen.
 */
export function addBone(ctx: RivContext, node: BoneNode, transform: TransformFields, root: boolean): number {
  const { x, y, ...rest } = transform;
  const index = ctx.add(root ? rivObject('RootBone', { ...rest, x, y, length: node.length }) : rivObject('Bone', { ...rest, length: node.length }));
  ctx.slots.set(node.id, { transform: index, trims: [], bone: root ? 'root' : 'child' });
  return index;
}

/**
 * Un Tendon por hueso de cada Skin: el hueso y la matriz de mundo que tenía al hacer el Bind (Tendon::onAddedDirty la
 * invierte). Se escriben detrás de todos los nodos para que cada hueso ya tenga índice. Todo hueso del documento se
 * exporta, y los enlaces a huesos borrados se limpian al borrarlos, así que cada uno tiene su componente.
 */
export function addSkins(ctx: RivContext): void {
  for (const { skin, tendons } of ctx.skins) {
    for (const { boneId, bind } of tendons) {
      const [xx, xy, yx, yy, tx, ty] = bind;
      ctx.add(rivObject('Tendon', { parentId: skin, boneId: ctx.slots.get(boneId)!.transform, xx, xy, yx, yy, tx, ty }));
    }
  }
}
