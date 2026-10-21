// Menú nativo de la app de escritorio, como datos. Lo construye electron/menu.ts y lo comprueba un test contra los
// atajos del editor: una entrada con atajo solo existe si el editor tiene ese mismo atajo para esa acción, así el
// menú nativo y el teclado de la página nunca se duelen ni lanzan dos veces lo mismo.
import { LABELS } from '../ui/labels';
import type { DesktopCommand } from './desktopApi';

export type MenuEntry =
  | { kind: 'command'; command: DesktopCommand; label: string; accelerator?: string; /** Alias oculto: solo registra otro atajo de la misma acción. */ hidden?: boolean }
  | { kind: 'role'; role: 'cut' | 'copy' | 'paste' | 'selectAll' | 'togglefullscreen' | 'quit' | 'close' }
  | { kind: 'recent' }
  | { kind: 'notices' }
  | { kind: 'devtools' }
  | { kind: 'separator' };

export interface MenuSection {
  id: 'file' | 'edit' | 'view' | 'help';
  label: string;
  entries: MenuEntry[];
}

const command = (cmd: DesktopCommand, label: string, accelerator?: string): MenuEntry => ({ kind: 'command', command: cmd, label, accelerator });
const separator: MenuEntry = { kind: 'separator' };

export const MENU: readonly MenuSection[] = [
  {
    id: 'file',
    label: LABELS.file.text,
    entries: [
      command('new', LABELS.newFile.text),
      command('open', LABELS.open.text, 'CommandOrControl+O'),
      { kind: 'recent' },
      separator,
      command('save', LABELS.save.text, 'CommandOrControl+S'),
      command('saveAs', LABELS.saveAs.text, 'CommandOrControl+Shift+S'),
      separator,
      command('importSvg', LABELS.importSvg.text),
      command('importImage', LABELS.importImage.text),
      command('exportLottie', LABELS.exportLottie.text),
      command('exportRiv', LABELS.exportRiv.text),
      separator,
      command('recover', LABELS.recover.text),
      separator,
      { kind: 'role', role: 'quit' },
    ],
  },
  {
    id: 'edit',
    label: 'Edit',
    entries: [
      command('undo', LABELS.undo.text, 'CommandOrControl+Z'),
      command('redo', LABELS.redo.text, 'CommandOrControl+Shift+Z'),
      { kind: 'command', command: 'redo', label: 'Redo (Ctrl+Y)', accelerator: 'CommandOrControl+Y', hidden: true },
      separator,
      { kind: 'role', role: 'cut' },
      { kind: 'role', role: 'copy' },
      { kind: 'role', role: 'paste' },
      { kind: 'role', role: 'selectAll' },
      separator,
      command('duplicate', 'Duplicate', 'CommandOrControl+D'),
      command('group', 'Group', 'CommandOrControl+G'),
      command('ungroup', 'Ungroup', 'CommandOrControl+Shift+G'),
      command('delete', 'Delete (Supr)'),
    ],
  },
  {
    id: 'view',
    label: 'View',
    entries: [
      command('toggleMode', 'Design / Animate (Tab)'),
      command('preview', LABELS.preview.text),
      command('testLottie', LABELS.testLottie.text),
      separator,
      { kind: 'role', role: 'togglefullscreen' },
      { kind: 'devtools' },
    ],
  },
  {
    id: 'help',
    label: 'Help',
    entries: [command('shortcuts', LABELS.shortcuts.text), separator, { kind: 'notices' }, command('about', 'About animador')],
  },
];

/** Todas las entradas con atajo (incluidos los alias ocultos). */
export function acceleratedEntries(): Extract<MenuEntry, { kind: 'command' }>[] {
  return MENU.flatMap((section) => section.entries).filter((e): e is Extract<MenuEntry, { kind: 'command' }> => e.kind === 'command' && e.accelerator !== undefined);
}
