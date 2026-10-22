import type { DistanceConstraint, DistanceMode, SceneNode } from '../../model/types';
import { wouldCloseCycle } from '../../geometry/constraints';
import { editorStore, useActiveArtboard } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { FieldRow, NumberField, Segmented } from './fields';
import { NodeSelect } from './NodeSelect';

const MODE_OPTIONS: { id: DistanceMode; label: string }[] = [
  { id: 'closer', label: 'Closer' },
  { id: 'further', label: 'Further' },
  { id: 'exact', label: 'Exact' },
];

function DistanceRow({ node, constraint }: { node: SceneNode; constraint: DistanceConstraint }) {
  const artboard = useActiveArtboard();
  const update = (patch: Partial<DistanceConstraint>, transient = false) => editorStore.updateConstraint(node.id, constraint.id, patch, { transient });
  return (
    <div className="constraint" data-constraint-id={constraint.id}>
      <div className="constraint__header">
        <strong title={LABELS.distanceConstraint.hint}>{LABELS.distanceConstraint.text}</strong>
        <button className="tree__toggle sm-icon-action" title="Quitar la restricción" aria-label="Quitar la restricción" onClick={() => editorStore.removeConstraint(node.id, constraint.id)}>
          <Icon name="trash" size={13} />
        </button>
      </div>
      <FieldRow label={LABELS.constraintTarget}>
        <NodeSelect label="Target de la restricción" value={constraint.targetId} exclude={(targetId) => wouldCloseCycle(artboard, node.id, targetId)} onChange={(targetId) => update({ targetId })} />
      </FieldRow>
      <FieldRow label={LABELS.constraintDistance}>
        <NumberField label="Distancia de la restricción" value={constraint.distance} min={0} onChange={(distance, transient) => update({ distance }, transient)} />
      </FieldRow>
      <FieldRow label={LABELS.constraintMode}>
        <Segmented<DistanceMode> value={constraint.mode} options={MODE_OPTIONS} onChange={(mode) => update({ mode })} />
      </FieldRow>
      <FieldRow label={LABELS.constraintStrength}>
        <NumberField label="Fuerza de la restricción" suffix="%" value={constraint.strength * 100} decimals={0} min={0} max={100} onChange={(value, transient) => update({ strength: value / 100 }, transient)} />
      </FieldRow>
    </div>
  );
}

/** Restricciones del nodo seleccionado (hoy solo Distance; las demás son de F65). */
export function ConstraintsSection({ node }: { node: SceneNode }) {
  return (
    <section className="inspector__section">
      <h3 className="section-title" title={LABELS.constraints.hint}>
        {LABELS.constraints.text}
      </h3>
      {(node.constraints ?? []).map((constraint) => (
        <DistanceRow key={constraint.id} node={node} constraint={constraint} />
      ))}
      <button className="btn" title={LABELS.addConstraint.hint} onClick={() => editorStore.addDistanceConstraint(node.id)}>
        + {LABELS.distanceConstraint.text}
      </button>
    </section>
  );
}
