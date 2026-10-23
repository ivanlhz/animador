import { useCallback, useEffect, useRef, useState } from 'react';
import type { Artboard, Vec2 } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { bones, boneTip, hitBoneTip } from './boneStage';

/** Lo que el overlay dibuja de la cadena en curso: desde dónde sale el próximo hueso y dónde está el puntero. */
export interface BoneDraft {
  from: Vec2 | null;
  cursor: Vec2 | null;
}

interface Chain {
  /** Origen del primer hueso, ya clicado pero sin hueso todavía. */
  start: Vec2 | null;
  /** Último hueso colocado: el próximo cuelga de él. */
  parentId: string | null;
}

const EMPTY_CHAIN: Chain = { start: null, parentId: null };
export const NO_BONE_DRAFT: BoneDraft = { from: null, cursor: null };

/**
 * Herramienta Bone (B): el primer clic fija el origen del primer hueso y el segundo su punta; cada clic más crea un
 * hueso hijo del anterior, que nace en su punta. Un clic en la punta de un hueso ya existente sigue la cadena desde él.
 * Enter o Esc terminan la cadena y el siguiente clic empieza otra.
 */
export function useBoneTool(active: boolean, zoom: number, displayed: Artboard) {
  const [chain, setChainState] = useState<Chain>(EMPTY_CHAIN);
  const chainRef = useRef<Chain>(EMPTY_CHAIN);
  const [cursor, setCursor] = useState<Vec2 | null>(null);
  const setChain = useCallback((next: Chain) => {
    chainRef.current = next;
    setChainState(next);
  }, []);

  useEffect(() => {
    if (!active) {
      setChain(EMPTY_CHAIN);
      setCursor(null);
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const current = chainRef.current;
      if (current.start === null && current.parentId === null) return;
      if (event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Escape') {
        event.preventDefault();
        setChain(EMPTY_CHAIN);
      }
    };
    // Captura: se adelanta a los atajos globales (Esc selecciona el padre).
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [active, setChain]);

  const pointerDown = (point: Vec2) => {
    const current = chainRef.current;
    if (current.parentId !== null) {
      setChain({ start: null, parentId: editorStore.addBone(current.parentId, point, point) ?? current.parentId });
      return;
    }
    if (current.start !== null) {
      const id = editorStore.addBone(null, current.start, point);
      setChain(id ? { start: null, parentId: id } : current);
      return;
    }
    const tipOf = hitBoneTip(displayed, point, zoom);
    setChain(tipOf ? { start: null, parentId: tipOf } : { start: point, parentId: null });
  };

  const pointerMove = (point: Vec2) => setCursor(point);

  const parent = chain.parentId ? bones(displayed).find((bone) => bone.id === chain.parentId) : undefined;
  const from = chain.start ?? (parent ? boneTip(parent) : null);
  const draft: BoneDraft = active && from ? { from, cursor } : NO_BONE_DRAFT;
  return { draft, pointerDown, pointerMove };
}
