import { useEffect } from 'react';
import { FONT_CATEGORIES } from '../../text/catalog';
import { loadFontPreview, type FontFamily } from '../../text/fonts';
import { useDropdown } from '../common/useDropdown';

interface FontPickerProps {
  families: FontFamily[];
  value: string;
  /** La familia del texto ya no existe (se pinta con Inter). */
  missing: boolean;
  onChange: (family: string) => void;
}

const cssFamily = (family: string) => `"${family}", Inter, sans-serif`;

/**
 * Selector de fuente: las incluidas y el catálogo agrupados por estilo, cada nombre en su propia fuente.
 * Los archivos del catálogo se descargan al abrirlo (solo el Regular de cada familia, para la vista previa).
 */
export function FontPicker({ families, value, missing, onChange }: FontPickerProps) {
  const { open, setOpen, toggle, ref, menuRef, menuStyle } = useDropdown<HTMLDivElement>();
  const embedded = families.filter((family) => family.embedded);

  useEffect(() => {
    if (!open) return;
    for (const family of families) if (!family.embedded) void loadFontPreview(family.family);
  }, [open, families]);
  useEffect(() => {
    void loadFontPreview(value);
  }, [value]);

  const option = (family: FontFamily) => (
    <button
      key={`${family.family}-${family.embedded}`}
      type="button"
      role="option"
      aria-selected={family.family === value}
      className={`font-picker__option ${family.family === value ? 'font-picker__option--selected' : ''}`}
      style={{ fontFamily: family.embedded ? undefined : cssFamily(family.family) }}
      onClick={() => {
        setOpen(false);
        onChange(family.family);
      }}
    >
      {family.family}
    </button>
  );

  return (
    <div className="font-picker" ref={ref}>
      <button
        type="button"
        className="select font-picker__button"
        aria-label="Font"
        aria-haspopup="listbox"
        aria-expanded={open}
        style={{ fontFamily: missing ? undefined : cssFamily(value) }}
        onClick={toggle}
      >
        {missing ? `${value} (no disponible: Inter)` : value}
      </button>
      {open && (
        <div className="menu__list font-picker__list" role="listbox" aria-label="Fuentes" ref={menuRef} style={menuStyle}>
          {FONT_CATEGORIES.map((category) => {
            const group = families.filter((family) => !family.embedded && family.category === category.id);
            if (group.length === 0) return null;
            return (
              <div key={category.id} role="group" aria-label={category.label}>
                <div className="font-picker__heading">{category.label}</div>
                {group.map(option)}
              </div>
            );
          })}
          {embedded.length > 0 && (
            <div role="group" aria-label="Locales">
              <div className="font-picker__heading">Locales (en el documento)</div>
              {embedded.map(option)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
