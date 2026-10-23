import type { ReactNode } from 'react';
import { VERTEX_TYPES, type ShapeNode, type VertexChannel, type VertexType } from '../../model/types';
import { LABELS } from '../../ui/labels';
import { FieldRow, NumberField, Segmented } from './fields';
import { KeyButton } from './KeyButton';
import { useVertexSection } from './useVertexSection';

const TYPE_LABELS: Record<VertexType, string> = { straight: 'Straight', mirrored: 'Mirrored', detached: 'Detached', asymmetric: 'Asymmetric' };

/**
 * Sección Edit Vertices del Inspector de un trazado: entrar y salir del modo, abrir o cerrar el trazado y, con un vértice
 * seleccionado en el Stage, su tipo, su posición y sus asas con un botón de key por valor. Fuera del modo es un botón.
 */
export function VertexSection({ shape }: { shape: ShapeNode }) {
  const vertex = useVertexSection(shape);
  const path = vertex.path ?? (shape.geometry.kind === 'path' ? shape.geometry.paths[0] : null);

  if (!vertex.editing) {
    return (
      <section className="inspector__section" data-testid="vertex-section">
        <h3 className="section-title" title={LABELS.editVertices.hint}>
          {LABELS.editVertices.text}
        </h3>
        <button type="button" className="btn" title={LABELS.editVertices.hint} onClick={vertex.enter}>
          {LABELS.editVertices.text}
        </button>
        <p className="vertex-hint vertex-hint--below">Enter o doble clic para editar los vértices.</p>
      </section>
    );
  }

  const key = (channel: VertexChannel): ReactNode => {
    const property = vertex.propertyOf(channel);
    return property ? <KeyButton nodeId={shape.id} property={property} state={vertex.keyState(channel)} /> : null;
  };
  const keyed = (channel: VertexChannel) => vertex.keyState(channel) !== 'none';
  const withKey = (channel: VertexChannel, field: ReactNode) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      {key(channel)}
      {field}
    </div>
  );

  return (
    <section className="inspector__section vertex-section" data-testid="vertex-section" data-editing="true">
      <h3 className="section-title" title={LABELS.editVertices.hint}>
        {LABELS.editVertices.text}
      </h3>
      <p className="vertex-hint" role="status">
        Editando vértices: elige uno en el Stage. Esc o Enter para salir.
      </p>
      <p className="vertex-hint">Para añadir un punto: pluma (P) y clic sobre un tramo.</p>
      <div className="field-pair">
        <button type="button" className="btn" title={LABELS.doneEditing.hint} onClick={vertex.exit}>
          {LABELS.doneEditing.text}
        </button>
        <button
          type="button"
          className="btn"
          disabled={vertex.structureLocked}
          title={vertex.structureLocked ? 'La estructura se edita en Design' : path?.closed ? LABELS.openPath.hint : LABELS.closePath.hint}
          onClick={vertex.toggleClosed}
        >
          {path?.closed ? LABELS.openPath.text : LABELS.closePath.text}
        </button>
      </div>
      {vertex.primary && vertex.type && vertex.position ? (
        <>
          <p className="empty" aria-label="Vértice seleccionado">
            {vertex.selected.length > 1 ? `${vertex.selected.length} vértices (se muestra el último)` : `Vertex ${vertex.primary.index + 1}`}
          </p>
          <div className="vertex-types" title={LABELS.vertexType.hint}>
            <div className="field-row__label">{LABELS.vertexType.text}</div>
            <Segmented<VertexType>
              className="segmented--grid"
              value={vertex.type}
              disabled={vertex.structureLocked}
              options={VERTEX_TYPES.map((type) => ({ id: type, label: TYPE_LABELS[type] }))}
              onChange={vertex.setType}
            />
          </div>
          <FieldRow label={LABELS.vertexPosition}>
            <div className="field-pair">
              {withKey('x', <NumberField prefix="X" label="Vertex X" value={vertex.position[0]} keyed={keyed('x')} onChange={(v, t) => vertex.setPosition(0, v, t)} />)}
              {withKey('y', <NumberField prefix="Y" label="Vertex Y" value={vertex.position[1]} keyed={keyed('y')} onChange={(v, t) => vertex.setPosition(1, v, t)} />)}
            </div>
          </FieldRow>
          {vertex.handles &&
            (['in', 'out'] as const).map((side) => (
              <FieldRow key={side} label={side === 'in' ? LABELS.handleIn : LABELS.handleOut}>
                <div className="field-pair">
                  {withKey(
                    side === 'in' ? 'inRotation' : 'outRotation',
                    <NumberField prefix="°" label={`${side} rotation`} value={vertex.handles![side].rotation} keyed={keyed(side === 'in' ? 'inRotation' : 'outRotation')} onChange={(v, t) => vertex.setHandle(side, 'rotation', v, t)} />,
                  )}
                  {withKey(
                    side === 'in' ? 'inDistance' : 'outDistance',
                    <NumberField prefix="px" label={`${side} distance`} value={vertex.handles![side].distance} min={0} keyed={keyed(side === 'in' ? 'inDistance' : 'outDistance')} onChange={(v, t) => vertex.setHandle(side, 'distance', v, t)} />,
                  )}
                </div>
              </FieldRow>
            ))}
        </>
      ) : (
        <p className="empty">Ningún vértice seleccionado.</p>
      )}
    </section>
  );
}
