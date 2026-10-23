import { useMemo } from 'react';
import { findNode, locateNode } from '../../model/tree';
import type { AnimatableProperty, KeyframeValue, SceneNode } from '../../model/types';
import { editorStore, useActiveAnimation, useDisplayedArtboard, useEditor } from '../../store/useEditor';
import type { KeyState } from './KeyButton';

/**
 * Datos y acciones del Inspector para la capa seleccionada. Los valores son
 * los que se ven (evaluados en el playhead en Animate).
 */
export function useInspector() {
  const displayed = useDisplayedArtboard();
  const animation = useActiveAnimation();
  const selection = useEditor((s) => s.selection);
  const frame = useEditor((s) => Math.round(s.playheadFrame));
  const mode = useEditor((s) => s.mode);
  const graphOpen = useEditor((s) => s.activeStateMachineId !== null);
  const nodeId = selection[selection.length - 1] ?? null;
  const node: SceneNode | null = nodeId ? findNode(displayed, nodeId) : null;
  /** Un hueso raíz es el único con posición propia; la de un hijo es la punta de su padre. */
  const rootBone = node?.type === 'bone' && nodeId !== null && locateNode(displayed, nodeId)?.parent?.type !== 'bone';

  const keyStates = useMemo(() => {
    const states = new Map<AnimatableProperty, KeyState>();
    if (!animation || !nodeId || graphOpen) return states;
    for (const track of animation.tracks) {
      if (track.nodeId !== nodeId || track.keyframes.length === 0) continue;
      states.set(track.property, track.keyframes.some((k) => k.frame === frame) ? 'onKey' : 'animated');
    }
    return states;
  }, [animation, nodeId, frame, graphOpen]);

  return {
    node,
    rootBone,
    mode,
    /** Tocar una propiedad crea key: Animate con un timeline (no con el Graph abierto). */
    keying: mode === 'animate' && animation !== null && !graphOpen,
    keyState: (property: AnimatableProperty): KeyState => keyStates.get(property) ?? 'none',
    setProperty: (property: AnimatableProperty, value: KeyframeValue, transient = false) => {
      if (nodeId) editorStore.setProperty(nodeId, property, value, { transient });
    },
    updateDesign: (recipe: (node: SceneNode) => void, transient = false) => {
      if (nodeId) editorStore.updateNode(nodeId, recipe, { transient });
    },
  };
}
