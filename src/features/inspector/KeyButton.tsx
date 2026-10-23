import type { AnimatableProperty } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';

export type KeyState = 'none' | 'animated' | 'onKey';

const BLUE = 'var(--accent)';
const GREY = 'var(--ink-faint)';

/**
 * Rombo de key: gris = sin animar, contorno azul = animada, relleno azul = key en el playhead. `label` es el nombre
 * corto de la propiedad para la accesibilidad (las de pintura son `paint:<id>:...`); `onToggle` cambia lo que hace el clic.
 */
export function KeyButton({ nodeId, property, state, label, onToggle }: { nodeId: string; property: AnimatableProperty; state: KeyState; label?: string; onToggle?: () => void }) {
  const stroke = state === 'none' ? GREY : BLUE;
  return (
    <button
      className="key-btn"
      title={LABELS.key.hint}
      aria-label={`Key ${label ?? property}`}
      data-key-state={state}
      onClick={onToggle ?? (() => editorStore.toggleKey(nodeId, property))}
    >
      <svg width="12" height="12" viewBox="0 0 12 12">
        <path d="M6 1 11 6 6 11 1 6Z" style={{ fill: state === 'onKey' ? BLUE : 'none', stroke }} strokeWidth="1.6" />
      </svg>
    </button>
  );
}
