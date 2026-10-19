import { MISSING_SHORTCUTS, SHORTCUTS } from '../../ui/shortcuts';

export function ShortcutsDialog() {
  return (
    <div style={{ display: 'flex', gap: 48, maxWidth: 980 }}>
      <div className="shortcut-list">
        {SHORTCUTS.map((s) => (
          <div key={s.combo} style={{ display: 'contents' }}>
            <kbd>{s.combo}</kbd>
            <span>{s.description}</span>
          </div>
        ))}
        <kbd>Ctrl + S  /  Ctrl + O</kbd>
        <span>Guardar / abrir proyecto</span>
        <kbd>Ctrl + rueda</kbd>
        <span>Zoom en el Stage (rueda sola desplaza; botón derecho arrastra)</span>
      </div>
      <div style={{ maxWidth: 340 }}>
        <p className="eyebrow">Todavía no disponibles</p>
        <ul style={{ paddingLeft: 18, lineHeight: 1.7, color: 'var(--ink-soft)' }}>
          {MISSING_SHORTCUTS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
