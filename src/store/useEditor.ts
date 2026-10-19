import { useMemo, useSyncExternalStore } from 'react';
import { resolveArtboard } from '../engine/evaluate';
import { readAutosave } from '../persistence/projectFile';
import type { Animation, Artboard } from '../model/types';
import { EditorStore, type EditorState } from './editorStore';

/** Store único de la app. Arranca con el autoguardado si lo hay. */
export const editorStore = new EditorStore(readAutosave() ?? undefined);

/** Suscribe el componente a una parte del estado. El selector debe devolver referencias estables. */
export function useEditor<T>(selector: (state: EditorState) => T): T {
  return useSyncExternalStore(editorStore.subscribe, () => selector(editorStore.getState()));
}

export function useActiveArtboard(): Artboard {
  const document = useEditor((s) => s.history.present);
  const artboardId = useEditor((s) => s.activeArtboardId);
  return useMemo(() => document.artboards.find((a) => a.id === artboardId) ?? document.artboards[0], [document, artboardId]);
}

export function useActiveAnimation(): Animation | null {
  const artboard = useActiveArtboard();
  const animationId = useEditor((s) => s.activeAnimationId);
  return useMemo(() => artboard.animations.find((a) => a.id === animationId) ?? null, [artboard, animationId]);
}

/** Artboard tal como se ve: en Animate, evaluado en el playhead; en Design, el de diseño. */
export function useDisplayedArtboard(): Artboard {
  const artboard = useActiveArtboard();
  const animation = useActiveAnimation();
  const mode = useEditor((s) => s.mode);
  const frame = useEditor((s) => s.playheadFrame);
  return useMemo(() => (mode === 'animate' ? resolveArtboard(artboard, animation, frame) : artboard), [artboard, animation, mode, frame]);
}
