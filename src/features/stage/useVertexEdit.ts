import { useMemo, useRef, useState } from 'react';
import { findNode } from '../../model/tree';
import type { Artboard, BezierPath, ShapeNode, Vec2 } from '../../model/types';
import type { VertexPatch } from '../../model/vertexEditing';
import type { VertexRef } from '../../model/vertexTracks';
import type { Viewport } from '../../store/editorStore';
import { editorStore, useEditor } from '../../store/useEditor';
import { buildVertexModel, handleDragPatch, hitSegment, hitVertexModel, selectionAfterClick, vertexHover, verticesInRect, type VertexModel } from './vertexStage';

type VertexDrag =
  | { kind: 'move'; start: Vec2; items: { ref: VertexRef; position: Vec2 }[] }
  | { kind: 'handle'; start: Vec2; ref: VertexRef; side: 'in' | 'out'; tangent: Vec2; shown: BezierPath; design: BezierPath }
  | { kind: 'marquee'; start: Vec2; moved: boolean; additive: boolean; base: VertexRef[] };

export interface PointerInfo {
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
}

const DRAG_THRESHOLD_PX = 2;

const pathOf = (shape: ShapeNode | null | undefined, index: number): BezierPath | undefined => (shape?.geometry.kind === 'path' ? shape.geometry.paths[index] : undefined);

/**
 * Edit Vertices en el Stage (F76): traduce el ratón a acciones del store. Clic selecciona (Shift alterna), arrastrar mueve
 * los seleccionados o un asa, un rectángulo desde un hueco selecciona, Ctrl+clic alterna Straight/Mirrored, y con la
 * pluma un clic sobre un tramo añade un vértice (Alt+clic sobre un vértice lo borra). Los arrastres son una transacción.
 */
export function useVertexEdit(displayed: Artboard, viewport: Viewport) {
  const edit = useEditor((s) => s.vertexEdit);
  const tool = useEditor((s) => s.tool);
  const design = useEditor((s) => (s.vertexEdit ? findNode(s.history.present.artboards.find((a) => a.id === s.activeArtboardId) ?? s.history.present.artboards[0], s.vertexEdit.nodeId) : null));
  const shape = design?.type === 'shape' ? design : null;
  const model: VertexModel | null = useMemo(() => (shape ? buildVertexModel(displayed, shape) : null), [displayed, shape]);
  const drag = useRef<VertexDrag | null>(null);
  const [marquee, setMarquee] = useState<{ start: Vec2; current: Vec2 } | null>(null);
  /** Lo que ofrece el puntero ahora mismo (añadir un vértice o agarrar uno): da el cursor. */
  const [hover, setHover] = useState<'add' | 'grab' | null>(null);
  const selected = edit?.selected ?? [];

  /** Las posiciones y tangentes que se ven ahora (locales al trazado), de las que parte un arrastre. */
  const shownPath = (index: number) => {
    const shown = findNode(displayed, shape?.id ?? '');
    return pathOf(shown?.type === 'shape' ? shown : null, index);
  };
  const toLocal = (ref: VertexRef, delta: Vec2): Vec2 => (model ? model.toLocalDelta(ref, delta) : delta);

  const onPointerDown = (point: Vec2, info: PointerInfo): void => {
    if (!model || !edit) return;
    const hit = hitVertexModel(model, selected, point, viewport.zoom);
    if (hit?.kind === 'handle') {
      const shown = shownPath(hit.ref.path);
      const designPath = pathOf(shape, hit.ref.path);
      if (!shown || !designPath) return;
      editorStore.beginTransaction();
      const tangent = hit.side === 'in' ? shown.inTangents[hit.ref.index] : shown.outTangents[hit.ref.index];
      drag.current = { kind: 'handle', start: point, ref: hit.ref, side: hit.side, tangent, shown, design: designPath };
      return;
    }
    if (hit?.kind === 'vertex') {
      if (info.ctrl) {
        editorStore.selectVertices([hit.ref]);
        editorStore.toggleVertexStraight(hit.ref);
        return;
      }
      const next = selectionAfterClick(selected, hit.ref, info.shift);
      editorStore.selectVertices(next);
      if (tool === 'pen' && info.alt) {
        editorStore.selectVertices([hit.ref]);
        editorStore.deleteSelectedVertices();
        return;
      }
      if (!next.some((ref) => ref.path === hit.ref.path && ref.index === hit.ref.index)) return;
      editorStore.beginTransaction();
      drag.current = {
        kind: 'move',
        start: point,
        items: next.flatMap((ref) => {
          const position = shownPath(ref.path)?.vertices[ref.index];
          return position ? [{ ref, position: [...position] as Vec2 }] : [];
        }),
      };
      return;
    }
    if (tool === 'pen') {
      const segment = hitSegment(model, point, viewport.zoom);
      if (segment) editorStore.addVertexAt(segment.path, segment.segment, segment.t);
      return;
    }
    drag.current = { kind: 'marquee', start: point, moved: false, additive: info.shift, base: selected };
  };

  const onPointerMove = (point: Vec2, info: PointerInfo): void => {
    const current = drag.current;
    if (!current) {
      const next = model ? vertexHover(model, selected, tool, point, viewport.zoom) : null;
      if (next !== hover) setHover(next);
      return;
    }
    if (!model) return;
    if (current.kind === 'marquee') {
      if (!current.moved && Math.hypot(point[0] - current.start[0], point[1] - current.start[1]) * viewport.zoom <= DRAG_THRESHOLD_PX) return;
      current.moved = true;
      setMarquee({ start: current.start, current: point });
      const rect = { minX: Math.min(current.start[0], point[0]), minY: Math.min(current.start[1], point[1]), maxX: Math.max(current.start[0], point[0]), maxY: Math.max(current.start[1], point[1]) };
      const hits = verticesInRect(model, rect);
      const kept = current.additive ? current.base.filter((ref) => !hits.some((hit) => hit.path === ref.path && hit.index === ref.index)) : [];
      editorStore.selectVertices(current.additive ? [...kept, ...hits.filter((hit) => !current.base.some((ref) => ref.path === hit.path && ref.index === hit.index))] : hits);
      return;
    }
    let delta: Vec2 = [point[0] - current.start[0], point[1] - current.start[1]];
    if (current.kind === 'move') {
      // Shift ata el movimiento al eje en el que más se ha desplazado el ratón.
      if (info.shift) delta = Math.abs(delta[0]) >= Math.abs(delta[1]) ? [delta[0], 0] : [0, delta[1]];
      editorStore.setVertices(
        current.items.map(({ ref, position }): VertexPatch => {
          const local = toLocal(ref, delta);
          return { ...ref, position: [position[0] + local[0], position[1] + local[1]] };
        }),
      );
    } else {
      const local = toLocal(current.ref, delta);
      editorStore.setVertices([handleDragPatch(current.shown, current.design, current.ref, current.side, [current.tangent[0] + local[0], current.tangent[1] + local[1]])]);
    }
  };

  const onPointerUp = (): void => {
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    if (current.kind === 'marquee') {
      setMarquee(null);
      if (!current.moved && !current.additive) editorStore.selectVertices([]);
      return;
    }
    editorStore.endTransaction();
  };

  return { active: edit !== null && model !== null, model, selected, marquee, hover, onPointerDown, onPointerMove, onPointerUp };
}
