import { useCallback, useEffect, useRef, useState } from 'react';
import { pathsBounds } from '../../geometry/pathOps';
import type { BezierPath, Vec2 } from '../../model/types';
import { createShape } from '../../model/factory';
import { createStrokePaint } from '../../model/paints';
import { editorStore } from '../../store/useEditor';

export interface PenDraft {
  vertices: Vec2[];
  inTangents: Vec2[];
  outTangents: Vec2[];
  /** Arrastrando el manejador del último vértice. */
  dragging: boolean;
  cursor: Vec2 | null;
}

const EMPTY: PenDraft = { vertices: [], inTangents: [], outTangents: [], dragging: false, cursor: null };
const CLOSE_DISTANCE_PX = 9;

/**
 * Pluma: clic = vértice recto; clic y arrastrar = vértice curvo con manejadores
 * simétricos; clic sobre el primero cierra; Enter termina abierto; Esc cancela.
 */
export function usePenTool(active: boolean, zoom: number) {
  const [draft, setDraftState] = useState<PenDraft>(EMPTY);
  // Copia en ref para que commit lea el borrador sin efectos dentro de un updater de estado.
  const draftRef = useRef<PenDraft>(EMPTY);
  const setDraft = useCallback((next: PenDraft | ((current: PenDraft) => PenDraft)) => {
    draftRef.current = typeof next === 'function' ? next(draftRef.current) : next;
    setDraftState(draftRef.current);
  }, []);

  const commit = useCallback(
    (closed: boolean) => {
      const current = draftRef.current;
      if (current.vertices.length >= 2) {
        const path: BezierPath = { vertices: current.vertices, inTangents: current.inTangents, outTangents: current.outTangents, closed };
        const bounds = pathsBounds([path]);
        const center: Vec2 = [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
        const local: BezierPath = { ...path, vertices: path.vertices.map(([x, y]) => [x - center[0], y - center[1]]) };
        const shape = createShape({ kind: 'path', paths: [local] }, { x: center[0], y: center[1] });
        shape.paints = closed ? [...shape.paints, createStrokePaint()] : [createStrokePaint()];
        editorStore.insertNode(shape);
        editorStore.setTool('select');
      }
      setDraft(EMPTY);
    },
    [setDraft],
  );

  useEffect(() => {
    if (!active) {
      setDraft(EMPTY);
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (draftRef.current.vertices.length === 0) return;
      if (event.code === 'Enter' || event.code === 'NumpadEnter') {
        event.preventDefault();
        commit(false);
      } else if (event.code === 'Escape') {
        event.preventDefault();
        setDraft(EMPTY);
      }
    };
    // Captura: se adelanta a los atajos globales (que respetan defaultPrevented).
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [active, commit, setDraft]);

  const pointerDown = (point: Vec2) => {
    const first = draft.vertices[0];
    if (first && draft.vertices.length >= 2 && Math.hypot(first[0] - point[0], first[1] - point[1]) * zoom <= CLOSE_DISTANCE_PX) {
      commit(true);
      return;
    }
    setDraft((current) => ({
      vertices: [...current.vertices, point],
      inTangents: [...current.inTangents, [0, 0]],
      outTangents: [...current.outTangents, [0, 0]],
      dragging: true,
      cursor: point,
    }));
  };

  const pointerMove = (point: Vec2) => {
    setDraft((current) => {
      if (!current.dragging) return { ...current, cursor: point };
      const last = current.vertices.length - 1;
      const vertex = current.vertices[last];
      const handle: Vec2 = [point[0] - vertex[0], point[1] - vertex[1]];
      const outTangents = [...current.outTangents];
      const inTangents = [...current.inTangents];
      outTangents[last] = handle;
      inTangents[last] = [-handle[0], -handle[1]];
      return { ...current, outTangents, inTangents, cursor: point };
    });
  };

  const pointerUp = () => setDraft((current) => ({ ...current, dragging: false }));

  return { draft, pointerDown, pointerMove, pointerUp };
}
