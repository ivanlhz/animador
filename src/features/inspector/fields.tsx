import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../common/icons';
import { editorStore } from '../../store/useEditor';
import type { Label } from '../../ui/labels';

const format = (value: number, decimals: number) => {
  const fixed = value.toFixed(decimals);
  return decimals > 0 ? String(Number(fixed)) : fixed;
};

interface NumberFieldProps {
  value: number;
  onChange: (value: number, transient: boolean) => void;
  prefix?: string;
  /** Unidad tras el valor (p. ej. «%»); no se arrastra. */
  suffix?: string;
  decimals?: number;
  step?: number;
  min?: number;
  max?: number;
  keyed?: boolean;
  /** Varios elementos con valores distintos: el campo queda vacío con el texto «Mixto». */
  mixed?: boolean;
  title?: string;
  /** Nombre accesible del campo cuando no tiene prefijo ni etiqueta propia. */
  label?: string;
  /** El valor no se puede editar (ni escribiendo ni arrastrando el prefijo). */
  disabled?: boolean;
}

/**
 * Campo numérico: se escribe y se confirma con Enter o al salir; arrastrar el
 * prefijo en horizontal cambia el valor (un solo paso de deshacer).
 */
export function NumberField({ value, onChange, prefix, suffix, decimals = 1, step = 1, min, max, keyed, mixed, title, label, disabled }: NumberFieldProps) {
  const shown = () => (mixed ? '' : format(value, decimals));
  const [text, setText] = useState(shown());
  const inputRef = useRef<HTMLInputElement>(null);
  // Mientras se escribe no se pisa el texto; se mira el foco real del DOM.
  useEffect(() => {
    if (document.activeElement !== inputRef.current) setText(shown());
  }, [value, decimals, mixed]);

  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));

  const commit = () => {
    const parsed = Number(text.replace(',', '.'));
    if (mixed && text.trim() === '') return;
    if (Number.isFinite(parsed)) onChange(clamp(parsed), false);
    else setText(shown());
  };

  const startScrub = (event: React.PointerEvent<HTMLSpanElement>) => {
    if (disabled) return;
    const startX = event.clientX;
    const startValue = value;
    editorStore.beginTransaction();
    const onMove = (move: PointerEvent) => onChange(clamp(startValue + Math.round((move.clientX - startX) / 2) * step), true);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      editorStore.endTransaction();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <label className={`number-field ${keyed ? 'number-field--keyed' : ''}`} title={title}>
      {prefix && <span onPointerDown={startScrub}>{prefix}</span>}
      <input
        ref={inputRef}
        aria-label={label}
        disabled={disabled}
        inputMode="decimal"
        placeholder={mixed ? 'Mixto' : undefined}
        value={text}
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const delta = (event.key === 'ArrowUp' ? 1 : -1) * step * (event.shiftKey ? 10 : 1);
            const next = clamp(value + delta);
            setText(format(next, decimals));
            onChange(next, false);
          }
        }}
      />
      {suffix && <em className="number-field__suffix">{suffix}</em>}
    </label>
  );
}

/**
 * Nombre editable: Enter o salir del campo guardan si cambió; Esc cancela y
 * vuelve al nombre anterior (como renombrar en la lista de Animations o en las layers).
 */
export function NameField({ value, label, onCommit }: { value: string; label: string; onCommit: (name: string) => void }) {
  return (
    <input
      key={value}
      className="select"
      aria-label={label}
      defaultValue={value}
      onBlur={(event) => {
        const name = event.target.value.trim();
        if (name && name !== value) onCommit(name);
        else event.target.value = value;
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          event.currentTarget.value = value;
          event.currentTarget.blur();
        }
      }}
    />
  );
}

/** Cadena de proporción a la derecha de un par de campos. */
export function AspectLock({ locked, onToggle }: { locked: boolean; onToggle: () => void }) {
  const label = locked ? 'Proporción bloqueada: un valor arrastra al otro' : 'Proporción libre: cada valor es independiente';
  return (
    <button type="button" className={`aspect-lock ${locked ? 'aspect-lock--on' : ''}`} title={label} aria-label={label} aria-pressed={locked} onClick={onToggle}>
      <Icon name={locked ? 'link' : 'unlink'} size={14} />
    </button>
  );
}

export function FieldRow({ label, children, keyButton }: { label: Label | string; children: ReactNode; keyButton?: ReactNode }) {
  const text = typeof label === 'string' ? label : label.text;
  const hint = typeof label === 'string' ? undefined : label.hint;
  return (
    <div className="field-row">
      <div className="field-row__label" title={hint}>
        {keyButton}
        {text}
      </div>
      <div>{children}</div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, disabled, className }: { value: T; options: { id: T; label: string; hint?: string }[]; onChange: (value: T) => void; disabled?: boolean; className?: string }) {
  return (
    <div className={`segmented ${className ?? ''}`}>
      {options.map((option) => (
        <button key={option.id} aria-pressed={value === option.id} title={option.hint} disabled={disabled} onClick={() => onChange(option.id)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
