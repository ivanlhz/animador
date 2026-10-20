// Texto del documento -> Text de Rive: un Text con un TextStylePaint (tamaño, interlineado, espaciado,
// fuente y sus Fill/Stroke) y un TextValueRun con el contenido. La fuente va embebida (ver fonts.ts del
// exportador: serialize.ts la reúne a nivel de archivo).
import type { ShapeNode, TextAlign, TextGeometry } from '../../model/types';
import type { NodeSlots, RivContext } from './context';
import { rivObject } from './file';
import { addFillAndStroke, DRAWABLE_HIDDEN, type ShapeOptions, type TransformFields } from './shapes';

/** rive::TextAlign y rive::TextSizing. */
const TEXT_ALIGN: Record<TextAlign, number> = { left: 0, right: 1, center: 2 };
const SIZING_AUTO_WIDTH = 0;
const SIZING_AUTO_HEIGHT = 1;

export function addText(ctx: RivContext, node: ShapeNode & { geometry: TextGeometry }, transform: TransformFields, options: ShapeOptions): void {
  const { geometry } = node;
  const { originX, originY } = node.transform;
  // Un Text no tiene origen: con origen, un Node lleva la transformación y el texto va desplazado dentro.
  const hasOrigin = originX !== 0 || originY !== 0;
  const flags = options.hidden ? DRAWABLE_HIDDEN : undefined;
  let outer: number;
  let textId: number;
  const textFields = {
    alignValue: TEXT_ALIGN[geometry.align],
    sizingValue: geometry.width === null ? SIZING_AUTO_WIDTH : SIZING_AUTO_HEIGHT,
    width: geometry.width ?? 0,
  };
  if (hasOrigin) {
    outer = ctx.add(rivObject('Node', transform));
    textId = ctx.add(rivObject('Text', { name: `${node.name} text`, parentId: outer, x: -originX, y: -originY, drawableFlags: flags, ...textFields }));
  } else {
    textId = outer = ctx.add(rivObject('Text', { ...transform, drawableFlags: flags, ...textFields }));
  }
  const slots: NodeSlots = { transform: outer, trims: [] };
  ctx.slots.set(node.id, slots);
  const style = ctx.add(
    rivObject('TextStylePaint', {
      parentId: textId,
      fontSize: geometry.fontSize,
      lineHeight: geometry.lineHeight ?? -1,
      letterSpacing: geometry.letterSpacing,
      fontAssetId: ctx.fontIndex(geometry),
    }),
  );
  addFillAndStroke(ctx, node, style, slots, (point) => point, false);
  // El run lleva el nombre del nodo: rive-react-native lo cambia con setTextRunValue(nombre, texto).
  ctx.add(rivObject('TextValueRun', { name: node.name, parentId: textId, styleId: style, text: geometry.text }));
}
