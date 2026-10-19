import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type SyntheticEvent, type UIEvent } from 'react';
import { applyToPoint, multiply } from '../../geometry/matrix';
import { findNode } from '../../model/tree';
import type { Artboard } from '../../model/types';
import { worldMatrixOf } from '../../render/scene';
import type { Viewport } from '../../store/editorStore';
import { editorStore, useEditor } from '../../store/useEditor';
import { caretBox, layoutText, verticalIndex } from '../../text/layout';
import { viewMatrix } from './stageGeometry';

/**
 * Edición de texto en el lienzo. Un textarea invisible recibe el teclado (escritura,
 * IME, portapapeles, flechas, Ctrl+A); el Stage pinta el texto, el caret y la
 * selección con el layout de la fuente. Este hook mantiene los dos sincronizados
 * con el store. Las flechas arriba y abajo usan el layout, no el del textarea.
 */
export function useTextEditor(artboard: Artboard, viewport: Viewport) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const edit = useEditor((s) => s.textEdit);
  const node = edit ? findNode(artboard, edit.nodeId) : null;
  const geometry = node?.type === 'shape' && node.geometry.kind === 'text' ? node.geometry : null;
  const text = geometry?.text ?? '';

  useEffect(() => {
    const input = ref.current;
    if (!edit || !input) return;
    if (input.value !== text) input.value = text;
    if (input.selectionStart !== edit.selection[0] || input.selectionEnd !== edit.selection[1]) input.setSelectionRange(edit.selection[0], edit.selection[1]);
    if (document.activeElement !== input) input.focus({ preventScroll: true });
  }, [edit, text]);

  const range = (input: HTMLTextAreaElement): [number, number] => [input.selectionStart, input.selectionEnd];

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const input = event.currentTarget;
    if (event.key === 'Escape') {
      event.preventDefault();
      editorStore.endTextEdit();
      return;
    }
    if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && geometry && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      const forward = input.selectionDirection !== 'backward';
      const focus = forward ? input.selectionEnd : input.selectionStart;
      const anchor = forward ? input.selectionStart : input.selectionEnd;
      const next = verticalIndex(layoutText(geometry), focus, event.key === 'ArrowUp' ? -1 : 1);
      const from = event.shiftKey ? anchor : next;
      input.setSelectionRange(Math.min(from, next), Math.max(from, next), next < from ? 'backward' : 'forward');
      editorStore.setTextSelection(range(input));
    }
  };

  // El textarea va junto al caret para que la ventana del IME salga en su sitio, pero
  // siempre dentro del Stage: fuera de él el navegador desplaza .stage y el lienzo se va.
  const world = edit ? worldMatrixOf(artboard, edit.nodeId) : null;
  const caret = edit && geometry ? caretBox(layoutText(geometry), edit.selection[1]) : null;
  const caretAt = caret && world ? applyToPoint(multiply(viewMatrix(viewport), world), [caret.x, caret.top]) : null;
  useLayoutEffect(() => {
    const input = ref.current;
    const stage = input?.parentElement;
    if (!input || !stage || !caretAt) return;
    const clamp = (value: number, max: number) => Math.min(Math.max(0, value), Math.max(0, max));
    input.style.left = `${clamp(caretAt[0], stage.clientWidth - input.offsetWidth)}px`;
    input.style.top = `${clamp(caretAt[1], stage.clientHeight - input.offsetHeight)}px`;
    stage.scrollLeft = 0;
    stage.scrollTop = 0;
  });

  return {
    ref,
    /** El Stage no se desplaza nunca: si el navegador lo hace para enseñar el caret, se deshace. */
    onStageScroll: (event: UIEvent<HTMLElement>) => {
      event.currentTarget.scrollLeft = 0;
      event.currentTarget.scrollTop = 0;
    },
    handlers: {
      defaultValue: text,
      onInput: (event: SyntheticEvent<HTMLTextAreaElement>) => editorStore.editText(event.currentTarget.value, range(event.currentTarget)),
      onSelect: (event: SyntheticEvent<HTMLTextAreaElement>) => editorStore.setTextSelection(range(event.currentTarget)),
      onKeyDown,
      onBlur: () => editorStore.endTextEdit(),
    },
  };
}
