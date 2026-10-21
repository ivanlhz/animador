import { useMemo, useSyncExternalStore } from 'react';
import { resolveArtboard } from '../engine/evaluate';
import { restoreAutosave, type RecoveryOffer } from '../persistence/autosave';
import type { Animation, Artboard, StateMachine, StateMachineLayer, ViewModelProperty } from '../model/types';
import { artboardDataContext } from '../model/viewModel';
import { subscribeImageErrors, subscribeImages } from '../render/imageStore';
import { EditorStore, type EditorState } from './editorStore';

/**
 * Store único de la app. Arranca con el autoguardado si lo hay (localStorage o, para proyectos grandes, IndexedDB).
 * Se espera a que llegue (con tope de 1,5 s para IndexedDB) en vez de pintar y aplicarlo después: el store se crea con su
 * documento inicial y su historial, y sustituirlo más tarde borraría lo que el usuario hubiera hecho entre medias.
 */
const { project: restored, warning: restoreWarning, offers, late } = await restoreAutosave();
export const editorStore = new EditorStore(restored?.document);
subscribeImages(() => editorStore.markImagesDecoded());
subscribeImageErrors((message) => editorStore.notify(message, 'error'));
if (restoreWarning) editorStore.notify(restoreWarning, 'error');
if (restored?.notes.length) editorStore.notify(`Autoguardado restaurado. ${restored.notes.join(' ')}`, 'error');

/** Otras copias buenas que no son la abierta: se ofrecen de una en una (abrirla con deshacer o descartarla); hasta resolverlas no se pisan. */
function offerRecoveries([found, ...rest]: RecoveryOffer[]): void {
  if (!found) return;
  const when = new Date(found.savedAt).toLocaleString('es-ES');
  const text =
    found.kind === 'late'
      ? `Hay un autoguardado de ${when} que no se pudo cargar al abrir.`
      : `Hay otro autoguardado de ${when} distinto del que se ha abierto.`;
  editorStore.notify(text, 'error', [
    {
      label: 'Abrirlo',
      run: () => {
        editorStore.replaceDocumentUndoable(found.project.document);
        found.keep(editorStore.document);
        editorStore.notify('Autoguardado abierto: Ctrl+Z vuelve a lo que había');
        offerRecoveries(rest);
      },
    },
    {
      label: 'Descartar',
      run: () =>
        found.discard().then(
          () => offerRecoveries(rest),
          (error) => editorStore.notify(`No se pudo descartar el autoguardado (${error instanceof Error ? error.message : String(error)}); se conserva`, 'error'),
        ),
    },
  ]);
}
offerRecoveries(offers);
void late?.then((found) => found && offerRecoveries(found));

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
