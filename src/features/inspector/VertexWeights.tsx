import type { ShapeNode } from '../../model/types';
import { LABELS } from '../../ui/labels';
import { FieldRow, NumberField } from './fields';
import { useVertexWeights } from './useVertexWeights';

/** Pesos por hueso del vértice elegido de un trazado enlazado: editables a mano y siempre normalizados a 100 %. */
export function VertexWeights({ shape, pathIndex, vertexIndex }: { shape: ShapeNode; pathIndex: number; vertexIndex: number }) {
  const weights = useVertexWeights(shape, pathIndex, vertexIndex);
  if (!weights) return null;
  return (
    <div className="vertex-weights" aria-label="Pesos del vértice por hueso">
      <p className="eyebrow" title={LABELS.vertexWeights.hint}>
        {LABELS.vertexWeights.text}
      </p>
      {weights.rows.map((row) => (
        <FieldRow key={row.tendon} label={{ text: row.boneName, hint: LABELS.vertexWeights.hint }}>
          <NumberField prefix="%" label={`Peso de ${row.boneName}`} value={Math.round(row.percent * 10) / 10} decimals={1} min={0} max={100} onChange={(percent, transient) => weights.setPercent(row.tendon, percent, transient)} />
        </FieldRow>
      ))}
      <p className="empty" aria-label="Suma de los pesos">
        Total {Math.round(weights.total)} % (máximo 4 huesos por vértice)
      </p>
    </div>
  );
}
