import { describe, expect, it } from 'vitest';
import { fileShortcutFor } from '../features/toolbar/useFileActions';
import { SHORTCUTS } from '../ui/shortcuts';
import type { DesktopCommand } from './desktopApi';
import { acceleratedEntries, MENU } from './menuModel';

/** El evento de teclado que produce un atajo de Electron ("CommandOrControl+Shift+Z"). */
function eventFor(accelerator: string): KeyboardEvent {
  const parts = accelerator.split('+');
  const key = parts.pop()!;
  return new KeyboardEvent('keydown', {
    code: /^[A-Z]$/.test(key) ? `Key${key}` : key,
    ctrlKey: parts.includes('CommandOrControl'),
    shiftKey: parts.includes('Shift'),
    altKey: parts.includes('Alt'),
  });
}

/** Lo que el editor hace con ese atajo: la descripción en SHORTCUTS o la acción de archivo. */
const EDITOR_ACTION: Partial<Record<DesktopCommand, string>> = {
  undo: 'Deshacer',
  redo: 'Rehacer',
  duplicate: 'Duplicar la selección',
  group: 'Agrupar',
  ungroup: 'Desagrupar',
  open: 'open',
  save: 'save',
  saveAs: 'saveAs',
};

function editorActionFor(event: KeyboardEvent): string | undefined {
  return fileShortcutFor(event)?.action ?? SHORTCUTS.find((s) => s.match(event))?.description;
}

describe('el menú nativo y los atajos del editor', () => {
  it('cada atajo del menú es el mismo que tiene el editor para esa acción', () => {
    for (const entry of acceleratedEntries()) {
      const expected = EDITOR_ACTION[entry.command];
      expect(expected, `${entry.command} tiene atajo en el menú pero no está en la tabla del test`).toBeDefined();
      expect(editorActionFor(eventFor(entry.accelerator!)), `${entry.label} (${entry.accelerator})`).toBe(expected);
    }
  });

  it('no hay dos entradas con el mismo atajo', () => {
    const accelerators = acceleratedEntries().map((e) => e.accelerator);
    expect(new Set(accelerators).size).toBe(accelerators.length);
  });

  it('no se roban teclas que se escriben: todos los atajos llevan Ctrl o Cmd', () => {
    for (const entry of acceleratedEntries()) expect(entry.accelerator).toMatch(/^CommandOrControl\+/);
  });

  it('cada acción visible del menú aparece una sola vez', () => {
    const commands = MENU.flatMap((s) => s.entries).flatMap((e) => (e.kind === 'command' && !e.hidden ? [e.command] : []));
    expect(new Set(commands).size).toBe(commands.length);
  });

  it('el menú tiene File, Edit, View y Help', () => {
    expect(MENU.map((s) => s.label)).toEqual(['File', 'Edit', 'View', 'Help']);
  });
});
