import type { AlignAction } from '../../model/align';
import { editorStore, useEditor } from '../../store/useEditor';
import { Icon, type IconName } from '../common/icons';

const ALIGN_BUTTONS: { action: AlignAction; icon: IconName; label: string; shortcut?: string }[] = [
  { action: 'left', icon: 'alignLeft', label: 'Align Left', shortcut: 'Shift+A' },
  { action: 'centerH', icon: 'alignCenterH', label: 'Align Center', shortcut: 'Shift+H' },
  { action: 'right', icon: 'alignRight', label: 'Align Right', shortcut: 'Shift+D' },
  { action: 'top', icon: 'alignTop', label: 'Align Top', shortcut: 'Shift+W' },
  { action: 'middleV', icon: 'alignMiddleV', label: 'Align Middle', shortcut: 'Shift+V' },
  { action: 'bottom', icon: 'alignBottom', label: 'Align Bottom', shortcut: 'Shift+S' },
];

const DISTRIBUTE_BUTTONS: { action: AlignAction; icon: IconName; label: string }[] = [
  { action: 'distributeH', icon: 'distributeH', label: 'Distribute Horizontally' },
  { action: 'distributeV', icon: 'distributeV', label: 'Distribute Vertically' },
];

/** Align del Inspector: un elemento se alinea al artboard, varios a la caja que los envuelve. */
export function AlignSection() {
  const count = useEditor((s) => s.selection.length);
  const animating = useEditor((s) => s.mode === 'animate' && s.activeAnimationId !== null);
  const reference = count > 1 ? 'la caja de la selección' : 'el artboard';
  return (
    <section className="inspector__section" aria-label="Align">
      <h3 className="section-title" title={`Alinea respecto a ${reference}${animating ? '. En Animate crea keys de posición' : ''}`}>
        Align
      </h3>
      <div className="align-grid">
        {ALIGN_BUTTONS.map((b) => (
          <button key={b.action} className="icon-btn" aria-label={b.label} title={`${b.label} (${b.shortcut}) respecto a ${reference}`} onClick={() => editorStore.alignSelection(b.action)}>
            <Icon name={b.icon} />
          </button>
        ))}
        {DISTRIBUTE_BUTTONS.map((b) => (
          <button
            key={b.action}
            className="icon-btn"
            aria-label={b.label}
            title={count < 3 ? `${b.label}: necesita 3 o más elementos (reparte espacios iguales y deja fijos los extremos)` : `${b.label}: reparte espacios iguales y deja fijos los extremos`}
            disabled={count < 3}
            onClick={() => editorStore.alignSelection(b.action)}
          >
            <Icon name={b.icon} />
          </button>
        ))}
      </div>
    </section>
  );
}
