import { useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { applyToPoint, applyToVector, invert, multiply, rotationDeg, translation, type Matrix } from '../../geometry/matrix';
import { findNode, locateNode, lockedNodeIds } from '../../model/tree';
import type { Artboard, Geometry, Vec2 } from '../../model/types';
import { parentMatrixOf, worldMatrixOf } from '../../render/scene';
import type { ToolId, Viewport } from '../../store/editorStore';
import { editorStore, useEditor } from '../../store/useEditor';
import { wordRange } from '../../text/layout';
import { computeGizmo, descendTarget, hitHandle, hitTestShape, marqueeHits, screenToArtboard, selectableNode, textIndexAt, type HandleId } from './stageGeometry';
import { artboardHandleCursor, hitArtboardHandle, hitArtboardLabel, resizeBox, type ArtboardHandle, type Box } from './artboardResize';
import { constrainToAxis, hitTranslateGizmo, translateAnchor, worldOrigin, type GizmoPart, type TranslateAnchor } from './translateGizmo';
import { hitBone } from './boneStage';
import { useBoneTool } from './useBoneTool';
import { usePenTool } from './usePenTool';
import { useVertexEdit } from './useVertexEdit';
import { hitAnyVertex, selectedPathModels } from './vertexStage';

type Drag =
  | { kind: 'move'; start: Vec2; axis: Exclude<GizmoPart, 'rotate'>; items: { id: string; x0: number; y0: number; parentInverse: Matrix }[] }
  | { kind: 'axisOrigin'; id: string; part: Exclude<GizmoPart, 'rotate'>; start: Vec2; originWorld: Vec2; worldInverse: Matrix }
  | { kind: 'scale'; id: string; handle: HandleId; relative: Vec2; frameInverse: Matrix; sx0: number; sy0: number }
  | { kind: 'rotate'; id: string; center: Vec2; angle0: number; rotation0: number }
  | { kind: 'origin'; id: string; worldInverse: Matrix }
  | { kind: 'create'; tool: 'rectangle' | 'ellipse' | 'polygon' | 'star'; start: Vec2; shapeId: string | null }
  | { kind: 'artboard'; start: Vec2; current: Vec2 }
  | { kind: 'text'; start: Vec2; current: Vec2 }
  | { kind: 'artboardResize'; handle: ArtboardHandle; start: Box; applied: Box; viewport: Viewport }
  | { kind: 'marquee'; start: Vec2; current: Vec2; moved: boolean; additive: boolean; base: string[] }
  | { kind: 'textSelect'; nodeId: string; anchor: number }
  | { kind: 'pan'; start: Vec2; viewport: Viewport };

const DRAG_THRESHOLD = 2;

/** Cursor de rotación: flecha curva (SVG en línea), con el punto caliente en el centro. */
const ROTATE_CURSOR = `url("data:image/svg+xml;utf8,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='#111' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><path d='M20 12a8 8 0 1 1-2.6-5.9'/><path d='M20 4v5h-5'/></svg>")}") 12 12, alias`;

/** Cursor de la pluma sobre un tramo dentro de Edit Vertices: un "+" que dice que un clic añade un vértice. */
const ADD_VERTEX_CURSOR = `url("data:image/svg+xml;utf8,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M12 4v16M4 12h16' stroke='#fff' stroke-width='5' stroke-linecap='round'/><path d='M12 4v16M4 12h16' stroke='#111' stroke-width='2.2' stroke-linecap='round'/></svg>")}") 12 12, copy`;

/** Herramientas con las que el trazado seleccionado enseña su línea y sus vértices. */
const PREVIEW_TOOLS: readonly ToolId[] = ['select', 'translate', 'rotate', 'scale'];

const boundsOf = (a: Vec2, b: Vec2) => ({ minX: Math.min(a[0], b[0]), minY: Math.min(a[1], b[1]), maxX: Math.max(a[0], b[0]), maxY: Math.max(a[1], b[1]) });

const pointerInfo = (event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }) => ({ shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey, alt: event.altKey });

const ordered = (a: number, b: number): [number, number] => (a <= b ? [a, b] : [b, a]);

function geometryForDrag(tool: 'rectangle' | 'ellipse' | 'polygon' | 'star', start: Vec2, current: Vec2, shift: boolean, alt: boolean) {
  if (tool === 'polygon' || tool === 'star') {
    const radius = Math.max(1, Math.hypot(current[0] - start[0], current[1] - start[1]));
    const geometry: Geometry =
      tool === 'polygon' ? { kind: 'polygon', points: 6, radius } : { kind: 'star', points: 5, outerRadius: radius, innerRadius: radius * 0.45 };
    return { geometry, center: start };
  }
  let dx = current[0] - start[0];
  let dy = current[1] - start[1];
  if (shift) {
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * size;
    dy = Math.sign(dy || 1) * size;
  }
  const width = Math.max(1, alt ? Math.abs(dx) * 2 : Math.abs(dx));
  const height = Math.max(1, alt ? Math.abs(dy) * 2 : Math.abs(dy));
  const center: Vec2 = alt ? start : [start[0] + dx / 2, start[1] + dy / 2];
  const geometry: Geometry = tool === 'rectangle' ? { kind: 'rectangle', width, height, cornerRadius: 0 } : { kind: 'ellipse', width, height };
  return { geometry, center };
}

/**
 * Traduce el ratón en el Stage a acciones del store según la herramienta.
 * `displayed` es el artboard tal como se ve (evaluado en Animate).
 */
export function useStageInteraction(displayed: Artboard, viewport: Viewport) {
  const tool = useEditor((s) => s.tool);
  const mode = useEditor((s) => s.mode);
  const selection = useEditor((s) => s.selection);
  const artboardSelected = useEditor((s) => s.artboardSelected);
  /** Con la State Machine en reproducción el ratón es del usuario final: dispara listeners, no edita. */
  const smPlaying = useEditor((s) => s.smPlayback !== null);
  const drag = useRef<Drag | null>(null);
  /** Rectángulo provisional de la herramienta Artboard o del texto de ancho fijo. */
  const [draftRect, setDraftRect] = useState<{ start: Vec2; current: Vec2 } | null>(null);
  /** Rectángulo de selección en curso (herramienta Select, desde un hueco vacío). */
  const [marquee, setMarquee] = useState<{ start: Vec2; current: Vec2 } | null>(null);
  const vertex = useVertexEdit(displayed, viewport);
  // Dentro de Edit Vertices la pluma no dibuja un trazado nuevo: parte tramos del que se edita.
  const pen = usePenTool(tool === 'pen' && !vertex.active, viewport.zoom);
  const bone = useBoneTool(tool === 'bone', viewport.zoom, displayed);
  /** Borde o esquina del artboard bajo el puntero (o el que se arrastra): da el cursor y muestra las asas. */
  const [artboardHandle, setArtboardHandle] = useState<ArtboardHandle | null>(null);
  /** Flecha del gizmo de traslación bajo el puntero (se resalta). */
  const [axisHover, setAxisHover] = useState<GizmoPart | null>(null);
  const textEditing = useEditor((s) => s.textEdit !== null);
  const originOn = useEditor((s) => s.originMode);
  const primary = selection[selection.length - 1] ?? null;
  /** Los trazados seleccionados enseñan su línea central y sus vértices encima del dibujo, sin entrar todavía en Edit Vertices (F82). */
  const previewing = !smPlaying && !textEditing && PREVIEW_TOOLS.includes(tool);
  const pathPreviews = useMemo(
    () => (previewing ? selectedPathModels(displayed, selection, vertex.model?.nodeId ?? null, lockedNodeIds(displayed)) : []),
    [previewing, displayed, selection, vertex.model?.nodeId],
  );

  /**
   * Gizmo de traslación: con Select o Translate y algo seleccionable. En modo origen (Y) solo con un
   * objeto y en Design: mueve el pivote en vez del objeto.
   */
  const originMode = originOn && mode === 'design' && selection.length === 1;
  const movable = selection.filter((id) => !lockedNodeIds(displayed).has(id));
  /** La posición de un hueso hijo es la punta de su padre: solo se mueve la de los demás nodos y la del hueso raíz. */
  const hasOwnPosition = (id: string) => {
    const location = locateNode(displayed, id);
    return !(location?.node.type === 'bone' && location.parent?.type === 'bone');
  };
  const arrows = movable.some(hasOwnPosition);
  const gizmoAnchor: TranslateAnchor | null =
    (tool === 'select' || tool === 'translate') && !smPlaying && !textEditing && !vertex.active && movable.length > 0 && (!originMode || movable.length === 1) ? translateAnchor(displayed, movable, viewport) : null;

  /** El anillo de rotación solo sale con un objeto y fuera del modo origen. */
  const withRing = gizmoAnchor?.kind === 'origin' && !originMode;

  const localPoint = (event: ReactPointerEvent): Vec2 => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };

  const allowedHandle = (id: HandleId): boolean => {
    if (id === 'origin') return mode === 'design';
    if (tool === 'translate') return false;
    if (tool === 'rotate') return false;
    return true;
  };

  const startMove = (point: Vec2, ids: string[], axis: Exclude<GizmoPart, 'rotate'> = 'xy') => {
    drag.current = {
      kind: 'move',
      start: point,
      axis,
      items: ids.flatMap((id) => {
        const node = findNode(displayed, id);
        const parent = parentMatrixOf(displayed, id);
        return node && parent ? [{ id, x0: node.transform.x, y0: node.transform.y, parentInverse: invert(parent) }] : [];
      }),
    };
  };

  const startHandleDrag = (handle: HandleId | 'rotate', nodeId: string, point: Vec2, localHandle: Vec2) => {
    const node = findNode(displayed, nodeId);
    const parent = parentMatrixOf(displayed, nodeId);
    const world = worldMatrixOf(displayed, nodeId);
    if (!node || !parent || !world) return;
    const t = node.transform;
    if (handle === 'origin') {
      drag.current = { kind: 'origin', id: nodeId, worldInverse: invert(world) };
    } else if (handle === 'rotate') {
      const center = applyToPoint(world, [t.originX, t.originY]);
      drag.current = { kind: 'rotate', id: nodeId, center, angle0: Math.atan2(point[1] - center[1], point[0] - center[0]), rotation0: t.rotation };
    } else {
      const frame = multiply(multiply(parent, translation(t.x, t.y)), rotationDeg(t.rotation));
      drag.current = {
        kind: 'scale',
        id: nodeId,
        handle,
        relative: [localHandle[0] - t.originX, localHandle[1] - t.originY],
        frameInverse: invert(frame),
        sx0: t.scaleX,
        sy0: t.scaleY,
      };
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const screen = localPoint(event);
    const point = screenToArtboard(viewport, screen);
    event.currentTarget.setPointerCapture(event.pointerId);

    if (event.button === 1 || event.button === 2) {
      drag.current = { kind: 'pan', start: screen, viewport };
      return;
    }
    if (smPlaying) {
      editorStore.stateMachinePointer('down', point);
      return;
    }
    const edit = editorStore.getState().textEdit;
    if (edit) {
      // En edición, el clic dentro del texto mueve el caret (Shift amplía); fuera, termina la edición.
      const index = textIndexAt(displayed, edit.nodeId, point, viewport.zoom);
      if (index !== null) {
        event.preventDefault();
        const anchor = event.shiftKey ? edit.selection[0] : index;
        editorStore.setTextSelection(ordered(anchor, index));
        drag.current = { kind: 'textSelect', nodeId: edit.nodeId, anchor };
        return;
      }
      editorStore.endTextEdit();
    }
    if (vertex.active) {
      vertex.onPointerDown(point, pointerInfo(event));
      return;
    }
    if (tool === 'pen') {
      pen.pointerDown(point);
      return;
    }
    if (tool === 'bone') {
      bone.pointerDown(point);
      return;
    }
    if (tool === 'text') {
      // Con T, un clic en un texto existente lo edita con el caret ahí, como en Rive.
      const hit = hitTestShape(displayed, point, viewport.zoom);
      if (hit && editorStore.startTextEdit(hit)) {
        const index = textIndexAt(displayed, hit, point, viewport.zoom, true)!;
        editorStore.setTextSelection([index, index]);
        editorStore.setTool('select');
        event.preventDefault();
        return;
      }
      drag.current = { kind: 'text', start: point, current: point };
      return;
    }
    if (tool === 'rectangle' || tool === 'ellipse' || tool === 'polygon' || tool === 'star') {
      drag.current = { kind: 'create', tool, start: point, shapeId: null };
      return;
    }
    if (tool === 'artboard') {
      drag.current = { kind: 'artboard', start: point, current: point };
      return;
    }
    if (tool === 'group') {
      editorStore.addEmptyGroup(point);
      editorStore.setTool('select');
      return;
    }

    // Select / Translate / Rotate / Scale
    const locked = lockedNodeIds(displayed);
    if (primary && !locked.has(primary)) {
      const gizmo = computeGizmo(displayed, primary, viewport);
      const handle = gizmo && hitHandle(gizmo, screen, allowedHandle);
      if (gizmo && handle) {
        const local = gizmo.handles.find((h) => h.id === handle)!.local;
        editorStore.beginTransaction();
        startHandleDrag(handle, primary, point, local);
        return;
      }
    }
    // Los manejadores de escala y origen tienen prioridad sobre el gizmo; dentro de él, cuadrado > flechas > anillo de giro (F45).
    const part = gizmoAnchor && hitTranslateGizmo(gizmoAnchor.point, screen, withRing, arrows);
    if (part) {
      if (part === 'rotate') {
        // El anillo gira el objeto alrededor de su origen: mismo giro que la herramienta W (Shift: pasos de 15°).
        editorStore.beginTransaction();
        startHandleDrag('rotate', selection[0], point, [0, 0]);
      } else if (originMode) {
        const world = worldMatrixOf(displayed, selection[0]);
        const originWorld = worldOrigin(displayed, selection[0]);
        if (world && originWorld) {
          editorStore.beginTransaction();
          drag.current = { kind: 'axisOrigin', id: selection[0], part, start: point, originWorld, worldInverse: invert(world) };
        }
      } else {
        editorStore.beginTransaction();
        startMove(point, movable.filter(hasOwnPosition), part);
      }
      return;
    }
    // Un vértice del trazado seleccionado se pulsa aunque otra forma lo tape: el trazado sigue seleccionado (y el doble clic entra en él).
    // Con Ctrl manda Deep Select, como promete la ayuda del Stage.
    const onVertex = tool === 'select' || tool === 'translate' ? hitAnyVertex(pathPreviews, point, viewport.zoom) : null;
    if (onVertex && !event.shiftKey && !(event.ctrlKey || event.metaKey)) {
      const ids = selection.includes(onVertex.nodeId) ? selection : [onVertex.nodeId];
      if (ids !== selection) editorStore.select(ids);
      editorStore.beginTransaction();
      startMove(point, ids.filter((id) => !locked.has(id) && hasOwnPosition(id)));
      return;
    }
    // Los huesos se pintan encima de las formas: si hay uno bajo el puntero, manda él.
    const boneId = hitBone(displayed, point, viewport.zoom);
    const shapeId = boneId ?? hitTestShape(displayed, point, viewport.zoom);
    if (tool === 'select') {
      // El nombre del artboard encima del Stage lo selecciona, como en Rive.
      if (hitArtboardLabel(displayed, viewport, screen)) {
        editorStore.selectArtboard();
        return;
      }
      // Con el artboard seleccionado valen sus 8 asas; si no, solo la franja del borde y si no hay una forma encima.
      const resize = hitArtboardHandle(displayed, viewport, screen, artboardSelected);
      if (resize && (artboardSelected || !shapeId)) {
        editorStore.selectArtboard();
        editorStore.beginTransaction();
        const box: Box = { l: 0, t: 0, r: displayed.width, b: displayed.height };
        drag.current = { kind: 'artboardResize', handle: resize, start: box, applied: box, viewport };
        setArtboardHandle(resize);
        return;
      }
    }
    if (tool === 'rotate' && primary && !locked.has(primary)) {
      // Con W, arrastrar en cualquier punto gira la selección.
      editorStore.beginTransaction();
      startHandleDrag('rotate', primary, point, [0, 0]);
      return;
    }
    if (!shapeId) {
      // Hueco vacío: con Select empieza un rectángulo de selección (un clic sin arrastrar deselecciona al soltar).
      if (tool === 'select') drag.current = { kind: 'marquee', start: point, current: point, moved: false, additive: event.shiftKey, base: selection };
      else if (!event.shiftKey) editorStore.select([]);
      return;
    }
    const target = boneId ?? selectableNode(displayed, shapeId, selection, event.ctrlKey || event.metaKey);
    let ids: string[];
    if (event.shiftKey) {
      editorStore.toggleSelection(target);
      ids = editorStore.getState().selection;
    } else {
      ids = selection.includes(target) ? selection : [target];
      editorStore.select(ids);
    }
    if (tool === 'select' || tool === 'translate') {
      editorStore.beginTransaction();
      startMove(point, ids.filter((id) => !locked.has(id) && hasOwnPosition(id)));
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const screen = localPoint(event);
    const point = screenToArtboard(viewport, screen);
    if (smPlaying && drag.current?.kind !== 'pan') {
      editorStore.stateMachinePointer('move', point);
      return;
    }
    if (vertex.active && drag.current?.kind !== 'pan') {
      vertex.onPointerMove(point, pointerInfo(event));
      return;
    }
    if (tool === 'pen') {
      pen.pointerMove(point);
      return;
    }
    if (tool === 'bone') {
      bone.pointerMove(point);
      return;
    }
    const current = drag.current;
    if (!current) {
      const primaryGizmo = primary && !lockedNodeIds(displayed).has(primary) ? computeGizmo(displayed, primary, viewport) : null;
      const onHandle = primaryGizmo !== null && hitHandle(primaryGizmo, screen, allowedHandle) !== null;
      const over = gizmoAnchor && !onHandle ? hitTranslateGizmo(gizmoAnchor.point, screen, withRing, arrows) : null;
      if (over !== axisHover) setAxisHover(over);
      if (over) {
        if (artboardHandle) setArtboardHandle(null);
        return;
      }
      if (tool !== 'select' || editorStore.getState().textEdit) {
        if (artboardHandle) setArtboardHandle(null);
        return;
      }
      const edge = hitArtboardHandle(displayed, viewport, screen, artboardSelected);
      const free = edge !== null && (artboardSelected || hitTestShape(displayed, point, viewport.zoom) === null);
      const next = free ? edge : null;
      if (next !== artboardHandle) setArtboardHandle(next);
      return;
    }
    switch (current.kind) {
      case 'artboardResize': {
        // Se mide siempre en el mundo del inicio del arrastre: al mover el borde izquierdo o el superior el origen del artboard cambia.
        const world = screenToArtboard(current.viewport, screen);
        const box = resizeBox(current.handle, current.start, world, event.shiftKey);
        const { applied } = current;
        editorStore.resizeArtboardEdges({ l: box.l - applied.l, t: box.t - applied.t, r: box.r - applied.r, b: box.b - applied.b });
        current.applied = box;
        editorStore.setViewport({ ...current.viewport, panX: current.viewport.panX + box.l * current.viewport.zoom, panY: current.viewport.panY + box.t * current.viewport.zoom });
        break;
      }
      case 'pan':
        editorStore.setViewport({ ...current.viewport, panX: current.viewport.panX + screen[0] - current.start[0], panY: current.viewport.panY + screen[1] - current.start[1] });
        break;
      case 'axisOrigin': {
        // El mundo del objeto no cambia al mover su pivote, así que su inversa de al empezar sirve todo el arrastre.
        const delta = constrainToAxis([point[0] - current.start[0], point[1] - current.start[1]], current.part);
        editorStore.setOrigin(current.id, applyToPoint(current.worldInverse, [current.originWorld[0] + delta[0], current.originWorld[1] + delta[1]]));
        break;
      }
      case 'move': {
        const delta = constrainToAxis([point[0] - current.start[0], point[1] - current.start[1]], current.axis);
        for (const item of current.items) {
          const local = applyToVector(item.parentInverse, delta);
          editorStore.setProperties(item.id, { x: item.x0 + local[0], y: item.y0 + local[1] });
        }
        break;
      }
      case 'rotate': {
        const angle = Math.atan2(point[1] - current.center[1], point[0] - current.center[0]);
        let rotation = current.rotation0 + ((angle - current.angle0) * 180) / Math.PI;
        if (event.shiftKey) rotation = Math.round(rotation / 15) * 15;
        editorStore.setProperty(current.id, 'rotation', rotation);
        break;
      }
      case 'scale': {
        const q = applyToPoint(current.frameInverse, point);
        const affectsX = current.handle !== 'n' && current.handle !== 's';
        const affectsY = current.handle !== 'e' && current.handle !== 'w';
        let sx = affectsX && Math.abs(current.relative[0]) > 1e-6 ? q[0] / current.relative[0] : current.sx0;
        let sy = affectsY && Math.abs(current.relative[1]) > 1e-6 ? q[1] / current.relative[1] : current.sy0;
        if (event.shiftKey || findNode(editorStore.artboard, current.id)?.lockScale) {
          const factor = affectsX ? sx / current.sx0 : sy / current.sy0;
          sx = current.sx0 * factor;
          sy = current.sy0 * factor;
        }
        editorStore.setProperties(current.id, { scaleX: sx, scaleY: sy });
        break;
      }
      case 'origin':
        editorStore.setOrigin(current.id, applyToPoint(current.worldInverse, point));
        break;
      case 'create': {
        const moved = Math.hypot(point[0] - current.start[0], point[1] - current.start[1]) * viewport.zoom > DRAG_THRESHOLD;
        if (!moved && !current.shapeId) return;
        const { geometry, center } = geometryForDrag(current.tool, current.start, point, event.shiftKey, event.altKey);
        if (!current.shapeId) {
          editorStore.beginTransaction();
          current.shapeId = editorStore.addShape(geometry, { x: center[0], y: center[1] });
        } else {
          editorStore.updateNode(current.shapeId, (node) => {
            if (node.type !== 'shape') return;
            node.geometry = geometry;
            node.transform.x = center[0];
            node.transform.y = center[1];
          });
        }
        break;
      }
      case 'artboard':
        current.current = point;
        setDraftRect({ start: current.start, current: point });
        break;
      case 'text':
        current.current = point;
        if (Math.abs(point[0] - current.start[0]) * viewport.zoom > DRAG_THRESHOLD) setDraftRect({ start: current.start, current: point });
        break;
      case 'marquee': {
        current.current = point;
        if (!current.moved && Math.hypot(point[0] - current.start[0], point[1] - current.start[1]) * viewport.zoom <= DRAG_THRESHOLD) break;
        current.moved = true;
        setMarquee({ start: current.start, current: point });
        const hits = marqueeHits(displayed, boundsOf(current.start, point), current.base);
        // Shift alterna: lo que ya estaba seleccionado y el rectángulo vuelve a tocar se quita; lo demás se suma.
        editorStore.select(current.additive ? [...current.base.filter((id) => !hits.includes(id)), ...hits.filter((id) => !current.base.includes(id))] : hits);
        break;
      }
      case 'textSelect': {
        const index = textIndexAt(displayed, current.nodeId, point, viewport.zoom, true)!;
        editorStore.setTextSelection(ordered(current.anchor, index));
        break;
      }
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (smPlaying && drag.current?.kind !== 'pan') {
      editorStore.stateMachinePointer('up', screenToArtboard(viewport, localPoint(event)));
      return;
    }
    if (vertex.active && drag.current?.kind !== 'pan') {
      vertex.onPointerUp();
      return;
    }
    if (tool === 'pen') {
      pen.pointerUp();
      return;
    }
    const current = drag.current;
    drag.current = null;
    if (!current || current.kind === 'textSelect') return;
    if (current.kind === 'artboardResize') {
      editorStore.endTransaction();
      setArtboardHandle(null);
      return;
    }
    if (current.kind === 'marquee') {
      setMarquee(null);
      if (!current.moved && !current.additive) editorStore.select([]);
      return;
    }
    if (current.kind === 'text') {
      // Clic: ancho Auto en el punto. Arrastre: ancho fijo, la caja empieza en el borde izquierdo.
      setDraftRect(null);
      const width = Math.abs(current.current[0] - current.start[0]);
      const fixed = width * viewport.zoom > DRAG_THRESHOLD;
      editorStore.addText(fixed ? [Math.min(current.start[0], current.current[0]), Math.min(current.start[1], current.current[1])] : current.start, fixed ? width : null);
      return;
    }
    if (current.kind === 'create') {
      if (current.shapeId) editorStore.setTool('select');
      else {
        // Clic sin arrastrar: forma de 100 px centrada en el clic.
        const { geometry } = geometryForDrag(current.tool, [0, 0], [50, 50], true, true);
        editorStore.addShape(geometry, { x: current.start[0], y: current.start[1] });
        editorStore.setTool('select');
      }
    }
    if (current.kind === 'artboard') {
      setDraftRect(null);
      const width = Math.abs(current.current[0] - current.start[0]);
      const height = Math.abs(current.current[1] - current.start[1]);
      if (width > 4 && height > 4) editorStore.addArtboard({ width, height });
    }
    editorStore.endTransaction();
  };

  /** Doble clic: baja un nivel dentro del grupo seleccionado; en una forma ya seleccionada edita su texto (si ya se edita, selecciona la palabra). */
  const onDoubleClick = (event: ReactMouseEvent<HTMLCanvasElement>) => {
    if (smPlaying || event.button !== 0 || vertex.active) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const point = screenToArtboard(viewport, [event.clientX - rect.left, event.clientY - rect.top]);
    const edit = editorStore.getState().textEdit;
    const index = edit ? textIndexAt(displayed, edit.nodeId, point, viewport.zoom) : null;
    if (edit && index !== null) {
      const node = findNode(displayed, edit.nodeId);
      if (node?.type === 'shape' && node.geometry.kind === 'text') editorStore.setTextSelection(wordRange(node.geometry.text, index));
      return;
    }
    // Un vértice del trazado seleccionado manda sobre lo que tenga encima: el doble clic entra en Edit Vertices.
    const onVertex = hitAnyVertex(pathPreviews, point, viewport.zoom);
    if (onVertex) {
      editorStore.select([onVertex.nodeId]);
      editorStore.enterVertexEdit(onVertex.nodeId);
      return;
    }
    const shapeId = hitTestShape(displayed, point, viewport.zoom);
    if (!shapeId) return;
    // Con Select o Translate, entra en el grupo seleccionado: elige lo que hay bajo el puntero un nivel más abajo.
    if (tool === 'select' || tool === 'translate') {
      const inner = descendTarget(displayed, shapeId, editorStore.getState().selection);
      if (inner) {
        editorStore.select([inner]);
        return;
      }
    }
    if (editorStore.startTextEdit(shapeId)) return;
    // Doble clic sobre un trazado de la pluma: Edit Vertices, como Enter.
    const hit = findNode(displayed, shapeId);
    if (hit?.type === 'shape' && hit.geometry.kind === 'path') {
      editorStore.select([shapeId]);
      editorStore.enterVertexEdit(shapeId);
    }
  };

  /** Rueda: desplaza; con Ctrl, zoom hacia el cursor. Se engancha como listener nativo (no pasivo). */
  const handleWheel = (event: WheelEvent, screen: Vec2) => {
    event.preventDefault();
    const view = editorStore.getState().viewport;
    if (event.ctrlKey || event.metaKey) {
      const factor = Math.exp(-event.deltaY * 0.0015);
      const zoom = Math.max(0.05, Math.min(16, view.zoom * factor));
      const anchor = screenToArtboard(view, screen);
      editorStore.setViewport({ zoom, panX: screen[0] - anchor[0] * zoom, panY: screen[1] - anchor[1] * zoom });
    } else {
      editorStore.setViewport({ ...view, panX: view.panX - event.deltaX, panY: view.panY - event.deltaY });
    }
  };

  return {
    pen: pen.draft,
    vertexEdit: vertex,
    boneDraft: bone.draft,
    draftRect,
    marquee,
    artboardHandle,
    pathPreviews,
    translateGizmo: gizmoAnchor && { anchor: gizmoAnchor.point, hover: axisHover, originMode, ring: withRing, arrows },
    cursor: vertex.active
      ? vertex.hover === 'add'
        ? ADD_VERTEX_CURSOR
        : vertex.hover === 'grab'
          ? 'pointer'
          : null
      : axisHover === 'rotate'
        ? ROTATE_CURSOR
        : axisHover
          ? 'pointer'
          : artboardHandle
            ? artboardHandleCursor(artboardHandle)
            : null,
    handleWheel,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onDoubleClick, onPointerCancel: onPointerUp, onPointerLeave: () => smPlaying && editorStore.stateMachinePointer('leave'), onContextMenu: (e: ReactMouseEvent) => e.preventDefault() },
  };
}
