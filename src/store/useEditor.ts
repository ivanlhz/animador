import { useMemo, useSyncExternalStore } from 'react';
import { resolveArtboard } from '../engine/evaluate';
import { restoreAutosave } from '../persistence/autosave';
import type { Animation, Artboard, StateMachine, StateMachineLayer, ViewModelProperty } from '../model/types';
import { artboardDataContext } from '../model/viewModel';
import { subscribeImageErrors, subscribeImages } from '../render/imageStore';
import { EditorStore, type EditorState } from './editorStore';

/**
 * Store único de la app. Arranca con la copia más reciente del historial de autoguardado (IndexedDB; localStorage como respaldo).
 * Se espera a que llegue (con tope de 1,5 s para IndexedDB) en vez de pintar y aplicarlo después: el store se crea con su
 * documento inicial y su historial, y sustituirlo más tarde borraría lo que el usuario hubiera hecho entre medias.
 */
const { project: restored, warning: restoreWarning, recoverable, late } = await restoreAutosave();
export const editorStore = new EditorStore(restored?.document);
subscribeImages(() => editorStore.markImagesDecoded());
subscribeImageErrors((message) => editorStore.notify(message, 'error'));
if (restoreWarning) editorStore.notify(restoreWarning, 'error');
if (restored?.notes.length) editorStore.notify(`Autoguardado restaurado. ${restored.notes.join(' ')}`, 'error');

/** Hay copias recuperables nuevas: un solo aviso con acceso directo al diálogo File > Recuperar. */
function announceRecoverable(count: number): void {
  if (count <= 0) return;
  editorStore.notify(`Hay ${count} ${count === 1 ? 'copia recuperable' : 'copias recuperables'}.`, 'error', [{ label: 'Ver', run: () => editorStore.openDialog('recover') }]);
}
announceRecoverable(recoverable);
void late?.then(announceRecoverable);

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

export function useActiveStateMachine(): StateMachine | null {
  const artboard = useActiveArtboard();
  const machineId = useEditor((s) => s.activeStateMachineId);
  return useMemo(() => artboard.stateMachines.find((m) => m.id === machineId) ?? null, [artboard, machineId]);
}

export function useActiveLayer(): StateMachineLayer | null {
  const machine = useActiveStateMachine();
  const layerId = useEditor((s) => s.activeLayerId);
  return useMemo(() => machine?.layers.find((l) => l.id === layerId) ?? machine?.layers[0] ?? null, [machine, layerId]);
}

const NO_PROPERTIES: ViewModelProperty[] = [];

/** Propiedades del View Model asignado al artboard activo: las que pueden usar condiciones y acciones. */
export function useViewModelProperties(): ViewModelProperty[] {
  const document = useEditor((s) => s.history.present);
  const artboard = useActiveArtboard();
  return useMemo(() => artboardDataContext(document, artboard)?.viewModel.properties ?? NO_PROPERTIES, [document, artboard]);
}

/**
 * Artboard tal como se ve: con una State Machine en reproducción, su pose; en
 * Animate con un timeline, evaluado en el playhead; si no, el de diseño.
 */
export function useDisplayedArtboard(): Artboard {
  const artboard = useActiveArtboard();
  const animation = useActiveAnimation();
  const mode = useEditor((s) => s.mode);
  const frame = useEditor((s) => s.playheadFrame);
  const graphOpen = useEditor((s) => s.activeStateMachineId !== null);
  const pose = useEditor((s) => s.smPlayback?.pose ?? null);
  return useMemo(() => {
    if (pose) return pose;
    return mode === 'animate' && !graphOpen ? resolveArtboard(artboard, animation, frame) : artboard;
  }, [artboard, animation, mode, frame, graphOpen, pose]);
}
