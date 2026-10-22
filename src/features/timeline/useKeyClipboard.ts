import { useEffect } from 'react';
import { editorStore } from '../../store/useEditor';
import { keysAreTheContext, timelineVisible } from '../../ui/shortcuts';
import { isTypingTarget } from '../shortcuts/useKeyboardShortcuts';

const MARKER = 'animador-keys:';

/**
 * Ctrl+C / Ctrl+V de keys con los eventos 'copy' y 'paste' del documento, no con keydown: son los que
 * dispara también el menú nativo de Electron (roles copy y paste) y no dependen de la distribución del teclado.
 *
 * Al copiar se escribe una marca en el portapapeles del sistema para pisar lo que hubiera (por ejemplo una
 * imagen): al pegar, la marca dice que las keys siguen siendo lo último copiado. Si se copió algo después
 * (una imagen, texto de fuera) la marca ya no está y el pegado no es de keys, así no chocan con useImagePaste.
 */
export function useKeyClipboard(): void {
  useEffect(() => {
    let token = '';
    const typing = (event: ClipboardEvent) => isTypingTarget(event.target) || isTypingTarget(document.activeElement);

    const onCopy = (event: ClipboardEvent) => {
      if (typing(event) || !keysAreTheContext(editorStore)) return;
      if (editorStore.copySelectedKeys() === 0) return;
      token = `${MARKER}${Date.now()}`;
      event.clipboardData?.setData('text/plain', token);
      event.preventDefault();
    };

    const onPaste = (event: ClipboardEvent) => {
      if (typing(event) || !editorStore.hasKeyClip || token === '') return;
      if (event.clipboardData?.getData('text/plain') !== token) return;
      if (!timelineVisible(editorStore)) return;
      event.preventDefault();
      editorStore.pasteKeys();
    };

    document.addEventListener('copy', onCopy);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('paste', onPaste);
    };
  }, []);
}
