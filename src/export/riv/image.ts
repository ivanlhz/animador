// Capa Image del documento -> Image de Rive. Rive pinta el bitmap con su esquina superior izquierda en
// (-ancho × originX, -alto × originY) respecto al nodo, con el origen en proporción (0,5 = centro). El origen
// de animador (en píxeles del bitmap) es el mismo punto, así que solo cambia la unidad.
import type { ImageNode } from '../../model/types';
import type { NodeSlots, RivContext } from './context';
import { rivObject } from './file';
import { DRAWABLE_HIDDEN, type TransformFields } from './shapes';

export function addImage(ctx: RivContext, node: ImageNode, transform: TransformFields, hidden: boolean): void {
  const assetIndex = ctx.imageIndex(node.assetId);
  if (assetIndex === undefined) {
    ctx.warn(`${node.name}: la imagen no tiene su asset en el documento; no se exporta`);
    return;
  }
  const index = ctx.add(
    rivObject('Image', {
      ...transform,
      assetId: assetIndex,
      originX: node.transform.originX / node.width,
      originY: node.transform.originY / node.height,
      drawableFlags: hidden ? DRAWABLE_HIDDEN : undefined,
    }),
  );
  const slots: NodeSlots = { transform: index, trims: [] };
  ctx.slots.set(node.id, slots);
}
