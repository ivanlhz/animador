import { useState } from 'react';
import { showsSelectedColors, type ColorGroup } from '../../model/artboardColors';
import { useActiveArtboard, useEditor } from '../../store/useEditor';
import { formatHex } from '../../ui/color';
import { Icon } from '../common/icons';
import './artboardColors.css';
import { ColorPicker } from './ColorPicker';
import { alphaText, describeUses, usesText } from './artboardColorsText';
import { useArtboardColors } from './useArtboardColors';

const TITLE_HINT = 'Todos los colores sólidos del artboard. Cambiar uno lo reemplaza en todas sus apariciones, también en las keys de las animaciones, en un solo paso de deshacer. En Animate cambia los valores que ya existen (diseño y keys) y no crea keys nuevas';
const SELECTED_HINT = 'Los colores sólidos de lo seleccionado y de todo lo que contiene. Cambiar uno lo reemplaza solo en la selección (keys incluidas, en un solo paso de deshacer) y deja igual los mismos colores de fuera. En Animate cambia los valores que ya existen y no crea keys nuevas';

interface RowProps {
  group: ColorGroup;
  open: boolean;
  pickerColor: ColorGroup['color'];
  swatchHint: string;
  selectHint: string;
  onToggle: () => void;
  onChange: (color: ColorGroup['color'], transient: boolean) => void;
  onClose: () => void;
  onSelect: () => void;
}

function ColorRow({ group, open, pickerColor, swatchHint, selectHint, onToggle, onChange, onClose, onSelect }: RowProps) {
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
        title={swatchHint}
        onClick={onToggle}
      >
        <span style={{ backgroundColor: `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})` }} />
      </button>
      <span className="artboard-colors__hex">{hex}</span>
      <span className="artboard-colors__alpha">{alphaText(a)}</span>
      <span className="artboard-colors__count" title={describeUses(group.uses)}>
        {usesText(uses)}
      </span>
      <button className="icon-btn icon-btn--small" aria-label={`Seleccionar lo que usa ${hex}`} title={selectHint} onClick={onSelect}>
        <Icon name="select" size={14} />
      </button>
      {open && swatch && <ColorPicker value={pickerColor} onChange={onChange} anchor={swatch} onClose={onClose} />}
    </li>
  );
}

interface ColorsListProps {
  /** Sin selección, los colores de todo el artboard; con ella, los de esos nodos y sus descendientes. */
  selection?: readonly string[];
}

/** Colores del artboard (Colors) o de la selección (Selected Colors), con su recuento, para cambiarlos todos a la vez. */
export function ArtboardColors({ selection }: ColorsListProps) {
  const colors = useArtboardColors(selection);
  const { groups, editing } = colors;
  const scoped = selection !== undefined;
  const title = scoped ? 'Selected Colors' : 'Colors';
  return (
    <section className="inspector__section" aria-label={title}>
      <h3 className="section-title" title={scoped ? SELECTED_HINT : TITLE_HINT}>
        {title}
      </h3>
      {groups.length === 0 ? (
        <p className="empty">{scoped ? 'Lo seleccionado todavía no usa ningún color.' : 'Este artboard todavía no usa ningún color.'}</p>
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
                swatchHint={scoped ? 'Cambiar este color en la selección' : 'Cambiar este color en todo el artboard'}
                selectHint={scoped ? 'Seleccionar, dentro de la selección, lo que usa este color' : 'Seleccionar en el Stage y en Hierarchy lo que usa este color'}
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

/** Selected Colors: sale con un grupo o con varios elementos seleccionados; con una sola forma no, ya tiene su Fill y su Stroke. */
export function SelectedColors() {
  const artboard = useActiveArtboard();
  const selection = useEditor((s) => s.selection);
  return showsSelectedColors(artboard, selection) ? <ArtboardColors selection={selection} /> : null;
}
