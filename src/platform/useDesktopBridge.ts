// Une la app con la ventana: el título con el nombre del archivo y un * si hay cambios sin guardar, el estado
// que necesita el proceso principal para confirmar el cierre, y las órdenes del menú nativo.
import { useEffect, useRef } from 'react';
import { isTypingTarget } from '../features/shortcuts/useKeyboardShortcuts';
import { useFileActions } from '../features/toolbar/useFileActions';
import { editorStore } from '../store/useEditor';
import { deleteCurrentSelection, duplicateCurrentSelection } from '../ui/shortcuts';
import type { DesktopCommand } from './desktopApi';
import { useFileSession, windowTitle } from './fileSession';

type FileActions = ReturnType<typeof useFileActions>;

/**
 * Ejecuta una orden del menú nativo. Las del editor (deshacer, duplicar, agrupar, borrar) no actúan mientras se
 * escribe en un campo, igual que su atajo de teclado; deshacer y rehacer ahí deshacen el texto del campo.
 */
export function runDesktopCommand(command: DesktopCommand, actions: FileActions): void {
  const typing = isTypingTarget(document.activeElement);
  switch (command) {
    case 'new': return void actions.newFile();
    case 'open': return void actions.open();
    case 'save': return void actions.save();
    case 'saveAs': return void actions.save(true);
    case 'saveThenClose': return void actions.saveThenClose();
    case 'importSvg': return void actions.importSvgFile();
    case 'importImage': return void actions.importImageFile();
    case 'exportLottie': return void actions.exportLottieFile();
    case 'exportRiv': return void actions.exportRivFile();
    case 'testLottie': return editorStore.openDialog('lottie');
    case 'preview': return editorStore.openDialog('preview');
    case 'recover': return editorStore.openDialog('recover');
    case 'shortcuts': return editorStore.openDialog('shortcuts');
    case 'about': return editorStore.openDialog('about');
    case 'toggleMode': return editorStore.toggleMode();
    case 'undo':
      if (typing) document.execCommand('undo');
      else editorStore.undo();
      return;
    case 'redo':
      if (typing) document.execCommand('redo');
      else editorStore.redo();
      return;
    case 'duplicate': return typing ? undefined : duplicateCurrentSelection(editorStore);
    case 'group': return typing ? undefined : editorStore.groupSelection();
    case 'ungroup': return typing ? undefined : editorStore.ungroupSelection();
    case 'delete': return typing ? undefined : deleteCurrentSelection(editorStore);
  }
}

/** Solo hace algo en escritorio; en el navegador deja el título del documento y nada más. */
export function useDesktopBridge(): void {
  const actions = useFileActions();
  const latest = useRef(actions);
  latest.current = actions;
  const { name, ref, dirty } = useFileSession();
  const path = ref?.path ?? null;

  useEffect(() => {
    document.title = windowTitle(name, dirty);
    window.animadorDesktop?.setDocumentState({ dirty, path });
  }, [name, dirty, path]);

  useEffect(() => {
    const api = window.animadorDesktop;
    if (!api) return;
    const offCommand = api.onCommand((command) => runDesktopCommand(command, latest.current));
    const offOpen = api.onOpenFile((file) => void latest.current.openDesktopFile(file.path, file.name, file.text));
    api.ready();
    return () => {
      offCommand();
      offOpen();
    };
  }, []);
}
