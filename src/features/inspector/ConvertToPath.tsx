import { isProcedural } from '../../geometry/convertToPath';
import type { ShapeNode } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';

/**
 * Botón de las formas procedurales (rectángulo, elipse, polígono y estrella): las pasa a trazado de la pluma con el mismo
 * dibujo para poder editar sus vértices. Un trazado o un texto no lo llevan.
 */
export function ConvertToPath({ shape }: { shape: ShapeNode }) {
  if (!isProcedural(shape.geometry)) return null;
  return (
    <div className="convert-path">
      <button type="button" className="btn" title={LABELS.convertToPath.hint} onClick={() => editorStore.convertToPath(shape.id)}>
        {LABELS.convertToPath.text}
      </button>
      <p className="vertex-hint">Para editar sus vértices (Enter) primero hay que convertirla.</p>
    </div>
  );
}
