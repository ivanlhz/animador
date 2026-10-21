// Menú nativo (File, Edit, View, Help) a partir de src/platform/menuModel.ts. Cada entrada de la app solo manda una
// orden al renderer; los atajos vienen del modelo, que un test mantiene igual que los del editor.
import { Menu, type MenuItemConstructorOptions } from 'electron';
import path from 'node:path';
import type { DesktopCommand } from '../src/platform/desktopApi';
import { MENU, type MenuEntry } from '../src/platform/menuModel';

export interface MenuOptions {
  platform: NodeJS.Platform;
  packaged: boolean;
  recent: string[];
  run: (command: DesktopCommand) => void;
  openRecent: (file: string) => void;
  clearRecent: () => void;
  openNotices: () => void;
}

function toItems(entries: MenuEntry[], options: MenuOptions): MenuItemConstructorOptions[] {
  const items: MenuItemConstructorOptions[] = [];
  for (const entry of entries) {
    switch (entry.kind) {
      case 'separator':
        items.push({ type: 'separator' });
        break;
      case 'command':
        items.push({
          id: `cmd:${entry.command}${entry.hidden ? ':alias' : ''}`,
          label: entry.label,
          accelerator: entry.accelerator,
          visible: !entry.hidden,
          // El alias oculto (Ctrl+Y) existe para que el atajo funcione; no debe aparecer ni ocupar sitio en el menú.
          acceleratorWorksWhenHidden: entry.hidden ? true : undefined,
          click: () => options.run(entry.command),
        });
        break;
      case 'role':
        // En macOS Salir vive en el menú de la app.
        if (entry.role === 'quit' && options.platform === 'darwin') break;
        items.push({ role: entry.role });
        break;
      case 'recent':
        items.push({
          id: 'recent',
          label: 'Open Recent',
          submenu: [
            ...(options.recent.length
              ? options.recent.map((file): MenuItemConstructorOptions => ({ label: path.basename(file), sublabel: file, click: () => options.openRecent(file) }))
              : [{ label: 'Sin proyectos recientes', enabled: false } satisfies MenuItemConstructorOptions]),
            { type: 'separator' },
            { id: 'recent:clear', label: 'Clear Recent', enabled: options.recent.length > 0, click: options.clearRecent },
          ],
        });
        break;
      case 'notices':
        items.push({ id: 'notices', label: 'Third-party notices', click: options.openNotices });
        break;
      case 'devtools':
        // Recargar y las herramientas de desarrollo solo existen sin empaquetar.
        if (!options.packaged) items.push({ role: 'reload' }, { role: 'toggleDevTools' });
        break;
    }
  }
  return items;
}

export function buildMenu(options: MenuOptions): Menu {
  const template: MenuItemConstructorOptions[] = [];
  if (options.platform === 'darwin') {
    template.push({
      label: 'animador',
      submenu: [
        { label: 'About animador', click: () => options.run('about') },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    });
  }
  for (const section of MENU) {
    let entries = section.entries;
    // En macOS "About" va en el menú de la app, no en Help.
    if (options.platform === 'darwin' && section.id === 'help') entries = entries.filter((e) => !(e.kind === 'command' && e.command === 'about'));
    template.push({ id: section.id, label: section.label, submenu: toItems(entries, options) });
  }
  if (options.platform === 'darwin') template.push({ role: 'windowMenu' });
  return Menu.buildFromTemplate(template);
}
