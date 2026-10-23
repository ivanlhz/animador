// Atajos para los tests que construyen formas con un Fill, un Stroke y un Trim como los de la v1.
import { createFillPaint, createStrokePaint, ensureTrimEffects, firstFill, firstStroke, paintProperty, setShapeTrim, trimProperties, type TrimChannel } from '../paints';
import type { AnimatableProperty, FillPaint, ShapeNode, StrokePaint, TrimEffect, TrimPath } from '../types';

/** El Fill de la forma; si no tiene, se le añade uno. */
export function fillOf(shape: ShapeNode): FillPaint {
  let fill = firstFill(shape);
  if (!fill) shape.paints.unshift((fill = createFillPaint()));
  return fill;
}

/** El Stroke de la forma; si no tiene, se le añade uno apagado (como el de una forma de la v1). */
export function strokeOf(shape: ShapeNode): StrokePaint {
  let stroke = firstStroke(shape);
  if (!stroke) shape.paints.push((stroke = createStrokePaint(undefined, 4, false)));
  return stroke;
}

/** El Trim Path de la primera pintura; todas las pinturas reciben uno (identidad) si no lo tenían. */
export function trimOf(shape: ShapeNode): TrimEffect {
  return ensureTrimEffects(shape)[0].trim;
}

/** Cambia el Trim Path en todas las pinturas de la forma. */
export const setTrim = (shape: ShapeNode, values: Partial<TrimPath>): void => setShapeTrim(shape, values);

/** La propiedad de color del Fill o del Stroke (que se crea si falta). */
export function colorProp(shape: ShapeNode, kind: 'fill' | 'stroke'): AnimatableProperty {
  const paint = kind === 'fill' ? fillOf(shape) : strokeOf(shape);
  return paintProperty(paint.id, 'color');
}

/** La propiedad de un canal del Trim de la primera pintura (el Trim se crea si falta). */
export function trimProp(shape: ShapeNode, channel: TrimChannel): AnimatableProperty {
  ensureTrimEffects(shape);
  return trimProperties(shape, channel)[0];
}
