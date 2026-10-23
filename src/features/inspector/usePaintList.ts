// Lógica de la lista Fills and Strokes del Inspector (F85). Cada acción es un paso de deshacer; un arrastre (transient)
// se agrupa en uno. Lo animable (color, grosor) pasa por setProperty: en Animate crea la key en el playhead.
import { paintProperty } from '../../model/paints';
import type { Paint, PaintProperty, Rgba, ShapeNode, ShapePaint } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import type { KeyState } from './KeyButton';
import { paintMoveTarget, paintsOnScreen } from './paintList';
import { useKeyStates } from './useInspector';

export interface PaintRowModel {
  paint: ShapePaint;
  colorProperty: PaintProperty;
  widthProperty: PaintProperty | null;
  colorKey: KeyState;
  widthKey: KeyState;
  canMoveUp: boolean;
  canMoveDown: boolean;
}

export function usePaintList(shape: ShapeNode) {
  const keyState = useKeyStates(shape.id);
  const rows: PaintRowModel[] = paintsOnScreen(shape).map((paint) => {
    const colorProperty = paintProperty(paint.id, 'color');
    const widthProperty = paint.kind === 'stroke' ? paintProperty(paint.id, 'width') : null;
    return {
      paint,
      colorProperty,
      widthProperty,
      colorKey: keyState(colorProperty),
      widthKey: widthProperty ? keyState(widthProperty) : 'none',
      canMoveUp: paintMoveTarget(shape, paint.id, 'up') !== null,
      canMoveDown: paintMoveTarget(shape, paint.id, 'down') !== null,
    };
  });
  return {
    rows,
    add: (kind: ShapePaint['kind']) => editorStore.addShapePaint(shape.id, kind),
    remove: (paintId: string) => editorStore.removeShapePaint(shape.id, paintId),
    move: (paintId: string, direction: 'up' | 'down') => {
      const target = paintMoveTarget(shape, paintId, direction);
      if (target !== null) editorStore.moveShapePaint(shape.id, paintId, target);
    },
    setEnabled: (paintId: string, enabled: boolean) => editorStore.updateShapePaint(shape.id, paintId, (paint) => (paint.enabled = enabled)),
    setColor: (property: PaintProperty, color: Rgba, transient = false) => editorStore.setProperty(shape.id, property, color, { transient }),
    setWidth: (property: PaintProperty, width: number, transient = false) => editorStore.setProperty(shape.id, property, width, { transient }),
    setPaint: (paintId: string, next: Paint, transient = false) => editorStore.updateShapePaint(shape.id, paintId, (paint) => (paint.paint = next), { transient }),
    toggleKey: (property: PaintProperty) => editorStore.toggleKey(shape.id, property),
  };
}
