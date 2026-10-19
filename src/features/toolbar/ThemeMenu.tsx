import { editorStore } from '../../store/useEditor';
import { setThemePreference, THEME_OPTIONS, useResolvedTheme, useThemePreference, type ThemePreference } from '../../ui/theme';
import { Icon, type IconName } from '../common/icons';
import { useDropdown } from '../common/useDropdown';

const OPTION_ICONS: Record<ThemePreference, IconName> = { light: 'sun', dark: 'moon', system: 'monitor' };

/** Selector de tema Claro / Oscuro / Sistema. */
export function ThemeMenu() {
  const { open, setOpen, toggle, ref } = useDropdown<HTMLDivElement>();
  const preference = useThemePreference();
  const resolved = useResolvedTheme();

  const choose = (next: ThemePreference) => {
    setOpen(false);
    if (!setThemePreference(next)) editorStore.notify('No se puede guardar el tema en este navegador: vale solo para esta sesión', 'error');
  };

  return (
    <div className="menu" ref={ref}>
      <button className="icon-btn" title={`Tema: ${preference} (ahora ${resolved})`} aria-label="Theme" aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <Icon name={OPTION_ICONS[preference]} />
      </button>
      {open && (
        <div className="menu__list menu__list--right" role="menu" style={{ minWidth: 160 }}>
          {THEME_OPTIONS.map((option) => (
            <button key={option.id} className="menu__item menu__item--row" role="menuitemradio" aria-checked={preference === option.id} onClick={() => choose(option.id)}>
              <Icon name={OPTION_ICONS[option.id]} size={16} />
              {option.label}
              {preference === option.id && <span className="menu__check">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
