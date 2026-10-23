import { useMemo } from 'react';
import { fromPolar, toPolar, vertexType } from '../../geometry/vertexEdit';
import type { BezierPath, ShapeNode, Vec2, VertexChannel, VertexType } from '../../model/types';
import { findNode } from '../../model/tree';
import { vertexProperty, type VertexRef } from '../../model/vertexTracks';
import { editorStore, useActiveAnimation, useEditor } from '../../store/useEditor';
import type { KeyState } from './KeyButton';
import { handleDragPatch } from '../stage/vertexStage';

const DEGREES = 180 / Math.PI;

export interface VertexSectionData {
  /** El trazado está en Edit Vertices. */
  editing: boolean;
  /** Las keys se crean al editar (Animate con timeline): la estructura no se toca. */
  structureLocked: boolean;
  selected: VertexRef[];
  primary: VertexRef | null;
  path: BezierPath | null;
  type: VertexType | null;
  position: Vec2 | null;
  /** Rotación (grados) y distancia de cada asa; null si el vértice es recto. */
  handles: { in: { rotation: number; distance: number }; out: { rotation: number; distance: number } } | null;
  keyState: (channel: VertexChannel) => KeyState;
  propertyOf: (channel: VertexChannel) => ReturnType<typeof vertexProperty> | null;
  enter: () => void;
  exit: () => void;
  toggleClosed: () => void;
  setType: (type: VertexType) => void;
  setPosition: (axis: 0 | 1, value: number, transient: boolean) => void;
  setHandle: (side: 'in' | 'out', part: 'rotation' | 'distance', value: number, transient: boolean) => void;
}

/**
 * Datos y acciones de la sección Edit Vertices del Inspector para una forma de trazados. Los valores son los que se ven
 * (en Animate, los del playhead); editarlos hace lo mismo que arrastrar en el Stage: mueve en Design y crea keys en Animate.
 */
export function useVertexSection(shape: ShapeNode): VertexSectionData {
  const edit = useEditor((s) => s.vertexEdit);
  const mode = useEditor((s) => s.mode);
  const animation = useActiveAnimation();
  const frame = useEditor((s) => Math.round(s.playheadFrame));
  const graphOpen = useEditor((s) => s.activeStateMachineId !== null);
  const editing = edit?.nodeId === shape.id;
  const selected = useMemo(() => (editing ? edit.selected : []), [editing, edit]);
  const primary = selected[selected.length - 1] ?? null;
  const path = shape.geometry.kind === 'path' && primary ? (shape.geometry.paths[primary.path] ?? null) : null;
  /** El trazado de diseño: su tipo de vértice no cambia con la animación. */
  const design = useEditor((s) => {
    const node = findNode(s.history.present.artboards.find((a) => a.id === s.activeArtboardId) ?? s.history.present.artboards[0], shape.id);
    return node?.type === 'shape' && node.geometry.kind === 'path' ? node.geometry : null;
  });

  const keyStates = useMemo(() => {
    const states = new Map<string, KeyState>();
    if (!animation || graphOpen) return states;
    for (const track of animation.tracks) {
      if (track.nodeId !== shape.id || track.keyframes.length === 0 || !track.property.startsWith('vertex:')) continue;
      states.set(track.property, track.keyframes.some((k) => k.frame === frame) ? 'onKey' : 'animated');
    }
    return states;
  }, [animation, shape.id, frame, graphOpen]);

  const polar = (tangent: Vec2) => {
    const { rotation, distance } = toPolar(tangent);
    return { rotation: rotation * DEGREES, distance };
  };
  const index = primary?.index ?? 0;
  const designPath = primary ? design?.paths[primary.path] : undefined;
  const type = primary && (designPath ?? path) ? vertexType((designPath ?? path)!, primary.index) : null;

  return {
    editing,
    structureLocked: mode === 'animate',
    selected,
    primary,
    path,
    type,
    position: path && primary ? path.vertices[index] : null,
    handles: path && primary && type !== 'straight' ? { in: polar(path.inTangents[index]), out: polar(path.outTangents[index]) } : null,
    keyState: (channel) => (primary ? (keyStates.get(vertexProperty(primary.path, primary.index, channel)) ?? 'none') : 'none'),
    propertyOf: (channel) => (primary ? vertexProperty(primary.path, primary.index, channel) : null),
    enter: () => void editorStore.enterVertexEdit(shape.id),
    exit: () => editorStore.exitVertexEdit(),
    toggleClosed: () => editorStore.toggleVertexPathClosed(primary?.path ?? 0),
    setType: (next) => editorStore.setSelectedVertexType(next),
    setPosition: (axis, value, transient) => {
      if (!path || !primary) return;
      const position: Vec2 = [...path.vertices[index]];
      position[axis] = value;
      editorStore.setVertices([{ ...primary, position }], { transient });
    },
    setHandle: (side, part, value, transient) => {
      if (!path || !primary || !designPath) return;
      const current = polar(side === 'in' ? path.inTangents[index] : path.outTangents[index]);
      const rotation = (part === 'rotation' ? value : current.rotation) / DEGREES;
      const distance = part === 'distance' ? Math.max(0, value) : current.distance;
      const patch = handleDragPatch(path, designPath, primary, side, fromPolar(rotation, distance));
      editorStore.setVertices([patch], { transient });
    },
  };
}
