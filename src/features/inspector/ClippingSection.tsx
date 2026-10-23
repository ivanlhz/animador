import type { Clip, SceneNode } from '../../model/types';
import { Icon } from '../common/icons';
import { FieldRow } from './fields';
import { NodeSelect } from './NodeSelect';
import { useClips } from './useClips';

const LABEL = {
  title: 'Clipping',
  titleHint: 'Recortes: la forma elegida recorta a este nodo y a todo lo que cuelga de él. Varios recortes se intersecan',
  add: 'Añadir un recorte',
  source: 'Forma',
  sourceHint: 'Forma que recorta. Puede estar oculta (ojo de Hierarchy): sigue recortando con su trazado',
  invert: 'Invert',
  invertHint: 'Recorta por fuera: se ve lo que queda fuera de la forma',
  enabled: 'Activo',
  enabledHint: 'Apaga el recorte sin quitarlo (ClippingShape.isVisible en Rive)',
  remove: 'Quitar el recorte',
};

/** Recortes del nodo seleccionado (forma, grupo, imagen o texto): un + añade uno y se elige la forma que recorta. */
export function ClippingSection({ node }: { node: SceneNode }) {
  const clips = useClips(node);
  return (
    <section className="inspector__section" data-testid="clipping-section">
      <h3 className="section-title" title={LABEL.titleHint} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {LABEL.title}
        <button type="button" className="tree__toggle sm-icon-action" data-testid="clip-add" title={LABEL.add} aria-label={LABEL.add} onClick={clips.add}>
          +
        </button>
      </h3>
      {clips.clips.length === 0 && <p className="empty">Sin recortes. Pulsa + y elige la forma que recorta.</p>}
      {clips.clips.map((clip) => (
        <ClipRow key={clip.id} clip={clip} clips={clips} />
      ))}
    </section>
  );
}

function ClipRow({ clip, clips }: { clip: Clip; clips: ReturnType<typeof useClips> }) {
  const on = clip.enabled !== false;
  return (
    <div className="constraint" data-clip-id={clip.id}>
      <div className="constraint__header">
        <strong title={LABEL.titleHint}>{clips.sourceName(clip) ?? 'Clip'}</strong>
        <button type="button" className="tree__toggle sm-icon-action" data-testid="clip-remove" title={LABEL.remove} aria-label={LABEL.remove} onClick={() => clips.remove(clip.id)}>
          <Icon name="trash" size={13} />
        </button>
      </div>
      <FieldRow label={LABEL.source}>
        <NodeSelect label="Forma que recorta" value={clip.sourceId} exclude={(id) => !clips.canUseAsSource(id)} onChange={(sourceId) => clips.setSource(clip.id, sourceId)} />
      </FieldRow>
      <div style={{ display: 'flex', gap: 16 }}>
        <label className="checkbox" title={LABEL.invertHint}>
          <input type="checkbox" aria-label="Invert del recorte" checked={clip.invert} onChange={(event) => clips.setInvert(clip.id, event.target.checked)} />
          {LABEL.invert}
        </label>
        <label className="checkbox" title={LABEL.enabledHint}>
          <input type="checkbox" aria-label="Recorte activo" checked={on} onChange={(event) => clips.setEnabled(clip.id, event.target.checked)} />
          {LABEL.enabled}
        </label>
      </div>
    </div>
  );
}
