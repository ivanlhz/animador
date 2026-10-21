import { useState } from 'react';
import { PRESETS, presetAppliesTo } from '../../presets/animationPresets';
import { findNode } from '../../model/tree';
import { editorStore, useActiveArtboard, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { useDropdown } from '../common/useDropdown';

/** Menú propio de presets: no interfiere con el flujo Design/Animate de Rive. */
export function PresetsMenu() {
  const { open, setOpen, toggle, ref } = useDropdown<HTMLDivElement>();
  const [inCurrent, setInCurrent] = useState(false);
  const artboard = useActiveArtboard();
  const selection = useEditor((s) => s.selection);
  const hasAnimation = useEditor((s) => s.activeAnimationId !== null);
  const node = selection.length ? findNode(artboard, selection[selection.length - 1]) : null;

  return (
    <div className="menu" ref={ref}>
      <button className="btn btn--primary" title={LABELS.presets.hint} aria-expanded={open} onClick={toggle}>
        {LABELS.presets.text}
      </button>
      {open && (
        <div className="menu__list menu__list--right" role="menu" style={{ width: 340, maxHeight: 'calc(100vh - 90px)', overflowY: 'auto' }}>
          <div className="menu__option">{node ? `Capa: ${node.name}` : 'Selecciona una capa en el Stage o en Hierarchy'}</div>
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              className="menu__item"
              disabled={!node || !presetAppliesTo(preset, node)}
              onClick={() => {
                setOpen(false);
                editorStore.applyPreset(preset.id, inCurrent && hasAnimation ? 'current' : 'new');
              }}
            >
              {preset.label}
              <small>{preset.hint}</small>
            </button>
          ))}
          <div className="menu__separator" />
          <label className="menu__option" title="Si no, crea una animación nueva con la duración y el bucle del preset">
            <input type="checkbox" checked={inCurrent} disabled={!hasAnimation} onChange={(e) => setInCurrent(e.target.checked)} />
            Añadir a la animación actual desde el playhead
          </label>
        </div>
      )}
    </div>
  );
}
