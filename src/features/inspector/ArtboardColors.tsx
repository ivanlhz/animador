import { useState } from 'react';
import type { ColorGroup, ColorUse } from '../../model/artboardColors';
import { formatHex } from '../../ui/color';
import { Icon } from '../common/icons';
import './artboardColors.css';
import { ColorPicker } from './ColorPicker';
import { useArtboardColors } from './useArtboardColors';

const TITLE_HINT = 'Todos los colores sólidos del artboard. Cambiar uno lo reemplaza en todas sus apariciones, también en las keys de las animaciones, en un solo paso de deshacer. En Animate cambia los valores que ya existen (diseño y keys) y no crea keys nuevas';

const USE_NAMES: Record<ColorUse['kind'], [string, string]> = {
  fill: ['Fill', 'Fills'],
  stroke: ['Stroke', 'Strokes'],
  stop: ['parada de degradado', 'paradas de degradado'],
  background: ['fondo', 'fondo'],
  key: ['key', 'keys'],
};

/** "2 Fills, 1 Stroke y 1 key": de qué se compone el recuento de un color. */
export function describeUses(uses: ColorUse[]): string {
  const counts = new Map<ColorUse['kind'], number>();
  for (const use of uses) counts.set(use.kind, (counts.get(use.kind) ?? 0) + 1);
  const parts = [...counts].map(([kind, n]) => `${n} ${USE_NAMES[kind][n === 1 ? 0 : 1]}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : parts[0];
}

const alphaText = (alpha: number) => `${Math.round(alpha * 100)} %`;

interface RowProps {
  group: ColorGroup;
  open: boolean;
  pickerColor: ColorGroup['color'];
  onToggle: () => void;
  onChange: (color: ColorGroup['color'], transient: boolean) => void;
  onClose: () => void;
  onSelect: () => void;
}

function ColorRow({ group, open, pickerColor, onToggle, onChange, onClose, onSelect }: RowProps) {
  const [swatch, setSwatch] = useState<HTMLButtonElement | null>(null);
  const [r, g, b, a] = group.color;
  const hex = formatHex(group.color);
  const uses = group.uses.length;
  return (
    <li className="artboard-colors__row" data-color={group.key}>
      <button
        ref={setSwatch}
        className="swatch artboard-colors__swatch"
        aria-label={`Cambiar el color ${hex}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Cambiar este color en todo el artboard"
        onClick={onToggle}
      >
        <span style={{ backgroundColor: `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})` }} />
      </button>
      <span className="artboard-colors__hex">{hex}</span>
      <span className="artboard-colors__alpha">{a < 1 ? alphaText(a) : ''}</span>
      <span className="artboard-colors__count" title={describeUses(group.uses)}>
        {uses === 1 ? '1 uso' : `${uses} usos`}
      </span>
      <button className="icon-btn icon-btn--small" aria-label={`Seleccionar lo que usa ${hex}`} title="Seleccionar en el Stage y en Hierarchy lo que usa este color" onClick={onSelect}>
        <Icon name="select" size={14} />
      </button>
      {open && swatch && <ColorPicker value={pickerColor} onChange={onChange} anchor={swatch} onClose={onClose} />}
    </li>
  );
}

/** Colores del artboard con su recuento, para cambiarlos todos a la vez desde un sitio. */
export function ArtboardColors() {
  const colors = useArtboardColors();
  const { groups, editing } = colors;
  return (
    <section className="inspector__section" aria-label="Colors">
      <h3 className="section-title" title={TITLE_HINT}>
        Colors
      </h3>
      {groups.length === 0 ? (
        <p className="empty">Este artboard todavía no usa ningún color.</p>
      ) : (
        <ul className="artboard-colors">
          {groups.map((group) => {
            const open = colors.isEditing(group);
            return (
              <ColorRow
                key={colors.rowKey(group)}
                group={group}
                open={open}
                pickerColor={editing?.current ?? group.color}
                onToggle={() => (open ? colors.endEdit() : colors.beginEdit(group))}
                onChange={colors.change}
                onClose={colors.endEdit}
                onSelect={() => colors.selectUsers(group)}
              />
            );
          })}
        </ul>
      )}
    </section>
  );
}
