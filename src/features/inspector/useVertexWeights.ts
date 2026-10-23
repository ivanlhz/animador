import { editVertexWeight } from '../../geometry/skinning';
import { findNode } from '../../model/tree';
import type { ShapeNode } from '../../model/types';
import { editorStore, useActiveArtboard } from '../../store/useEditor';

export interface WeightRow {
  tendon: number;
  boneName: string;
  /** 0..100. */
  percent: number;
}

/**
 * Pesos de un vértice de un trazado enlazado, una fila por hueso del Bind (los que no pesan salen a 0). Editar una fila
 * pasa por editVertexWeight: el resto se reparte solo y los pesos del vértice suman siempre 100 %.
 */
export function useVertexWeights(shape: ShapeNode, pathIndex: number, vertexIndex: number) {
  const artboard = useActiveArtboard();
  const skin = shape.skin;
  if (!skin) return null;
  const weights = skin.weights[pathIndex]?.[vertexIndex] ?? [];
  const rows: WeightRow[] = skin.tendons.map((tendon, index) => ({
    tendon: index,
    boneName: findNode(artboard, tendon.boneId)?.name ?? 'Hueso',
    percent: (weights.find((w) => w.tendon === index)?.weight ?? 0) * 100,
  }));
  return {
    rows,
    total: rows.reduce((sum, row) => sum + row.percent, 0),
    setPercent: (tendon: number, percent: number, transient: boolean) =>
      editorStore.setVertexWeights(shape.id, pathIndex, vertexIndex, editVertexWeight(weights, tendon, percent / 100, skin.tendons.length), { transient }),
  };
}
