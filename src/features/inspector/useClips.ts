// Lógica de la sección Clipping del Inspector (F79). Cada acción es un paso de deshacer.
import { clipSourceAllowed, newClip } from '../../model/clips';
import { findNode } from '../../model/tree';
import type { Clip, SceneNode } from '../../model/types';
import { editorStore, useActiveArtboard } from '../../store/useEditor';

export function useClips(node: SceneNode) {
  const artboard = useActiveArtboard();
  const patch = (clipId: string, changes: Partial<Clip>) =>
    editorStore.updateNode(node.id, (target) => {
      const clip = target.clips?.find((c) => c.id === clipId);
      if (clip) Object.assign(clip, changes);
    });
  return {
    clips: node.clips ?? [],
    add: () =>
      editorStore.updateNode(node.id, (target) => {
        target.clips = [...(target.clips ?? []), newClip()];
      }),
    remove: (clipId: string) =>
      editorStore.updateNode(node.id, (target) => {
        target.clips = target.clips?.filter((c) => c.id !== clipId);
        if (target.clips?.length === 0) target.clips = undefined;
      }),
    setSource: (clipId: string, sourceId: string | null) => patch(clipId, { sourceId }),
    setInvert: (clipId: string, invert: boolean) => patch(clipId, { invert }),
    /** Activo es lo normal: se guarda como ausente. */
    setEnabled: (clipId: string, enabled: boolean) => patch(clipId, { enabled: enabled ? undefined : false }),
    canUseAsSource: (sourceId: string) => clipSourceAllowed(artboard, node.id, sourceId),
    sourceName: (clip: Clip) => (clip.sourceId ? (findNode(artboard, clip.sourceId)?.name ?? null) : null),
  };
}
