import { useState } from 'react';
import type { Rgba } from '../../model/types';
import { formatHex } from '../../ui/color';
import { ColorPicker } from './ColorPicker';
import { NumberField } from './fields';

/** Muestra del color (con su alfa sobre un damero). Un clic abre el selector de color. */
export function ColorSwatch({ value, onChange, label = 'Color picker' }: { value: Rgba; onChange: (value: Rgba, transient: boolean) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [swatch, setSwatch] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <button ref={setSwatch} className="swatch" aria-label={label} aria-haspopup="dialog" aria-expanded={open} title="Abrir el selector de color" onClick={() => setOpen((v) => !v)}>
        <span style={{ backgroundColor: `rgba(${value.slice(0, 3).map((c) => Math.round(c * 255))}, ${value[3]})` }} />
      </button>
      {open && swatch && <ColorPicker value={value} onChange={onChange} anchor={swatch} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Muestra del color, HEX y alfa en %. */
export function ColorField({ value, onChange, keyed, mixed }: { value: Rgba; onChange: (value: Rgba, transient: boolean) => void; keyed?: boolean; mixed?: boolean }) {
  return (
    <div className="color-field">
      <ColorSwatch value={value} onChange={onChange} />
      <span className="color-field__hex">{mixed ? 'Mixto' : formatHex(value)}</span>
      <div className="color-field__alpha">
        <NumberField value={value[3] * 100} mixed={mixed} decimals={0} min={0} max={100} prefix="A" keyed={keyed} onChange={(alpha, transient) => onChange([value[0], value[1], value[2], alpha / 100], transient)} />
      </div>
    </div>
  );
}
