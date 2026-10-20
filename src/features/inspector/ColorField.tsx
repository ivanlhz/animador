import { useState } from 'react';
import type { Rgba } from '../../model/types';
import { formatHex } from '../../ui/color';
import { ColorPicker } from './ColorPicker';
import { NumberField } from './fields';

/** Muestra del color (con su alfa sobre un damero), HEX y alfa en %. Un clic en la muestra abre el selector de color. */
export function ColorField({ value, onChange, keyed, mixed }: { value: Rgba; onChange: (value: Rgba, transient: boolean) => void; keyed?: boolean; mixed?: boolean }) {
  const [open, setOpen] = useState(false);
  const [swatch, setSwatch] = useState<HTMLButtonElement | null>(null);
  return (
    <div className="color-field">
      <button ref={setSwatch} className="swatch" aria-label="Color picker" aria-haspopup="dialog" aria-expanded={open} title="Abrir el selector de color" onClick={() => setOpen((v) => !v)}>
        <span style={{ backgroundColor: `rgba(${value.slice(0, 3).map((c) => Math.round(c * 255))}, ${value[3]})` }} />
      </button>
      <span className="color-field__hex">{mixed ? 'Mixto' : formatHex(value)}</span>
      <div style={{ width: 74, flex: 'none' }}>
        <NumberField value={value[3] * 100} mixed={mixed} decimals={0} min={0} max={100} prefix="A" keyed={keyed} onChange={(alpha, transient) => onChange([value[0], value[1], value[2], alpha / 100], transient)} />
      </div>
      {open && swatch && <ColorPicker value={value} onChange={onChange} anchor={swatch} onClose={() => setOpen(false)} />}
    </div>
  );
}
