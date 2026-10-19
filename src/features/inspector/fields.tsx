import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Rgba } from '../../model/types';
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
  decimals?: number;
  step?: number;
  min?: number;
  max?: number;
  keyed?: boolean;
  title?: string;
}

/**
 * Campo numérico: se escribe y se confirma con Enter o al salir; arrastrar el
 * prefijo en horizontal cambia el valor (un solo paso de deshacer).
 */
export function NumberField({ value, onChange, prefix, decimals = 1, step = 1, min, max, keyed, title }: NumberFieldProps) {
  const [text, setText] = useState(format(value, decimals));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(format(value, decimals));
  }, [value, decimals]);

  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));

  const commit = () => {
    const parsed = Number(text.replace(',', '.'));
    if (Number.isFinite(parsed)) onChange(clamp(parsed), false);
    else setText(format(value, decimals));
  };

  const startScrub = (event: React.PointerEvent<HTMLSpanElement>) => {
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
        inputMode="decimal"
        value={text}
        onFocus={(event) => {
          focused.current = true;
          event.target.select();
        }}
        onBlur={() => {
          focused.current = false;
          commit();
        }}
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
    </label>
  );
}

const toHex = (c: number) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0');
export const rgbaToHex = (color: Rgba) => `#${toHex(color[0])}${toHex(color[1])}${toHex(color[2])}`;
const hexToRgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

/** Color + alfa en %. El selector nativo emite muchos cambios: se agrupan en un paso. */
export function ColorField({ value, onChange, keyed }: { value: Rgba; onChange: (value: Rgba, transient: boolean) => void; keyed?: boolean }) {
  const editing = useRef(false);
  return (
    <div className="color-field">
      <input
        type="color"
        value={rgbaToHex(value)}
        onFocus={() => {
          editing.current = true;
          editorStore.beginTransaction();
        }}
        onBlur={() => {
          editing.current = false;
          editorStore.endTransaction();
        }}
        onChange={(event) => onChange([...hexToRgb(event.target.value), value[3]], editing.current)}
      />
      <span className="color-field__hex">{rgbaToHex(value).toUpperCase()}</span>
      <div style={{ width: 74, flex: 'none' }}>
        <NumberField value={value[3] * 100} decimals={0} min={0} max={100} prefix="A" keyed={keyed} onChange={(alpha, transient) => onChange([value[0], value[1], value[2], alpha / 100], transient)} />
      </div>
    </div>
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

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string; hint?: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="segmented">
      {options.map((option) => (
        <button key={option.id} aria-pressed={value === option.id} title={option.hint} onClick={() => onChange(option.id)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
