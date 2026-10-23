import { useState } from 'react';
import type { BezierPath, Geometry, ShapeNode } from '../../model/types';
import { editorStore, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { FieldRow, NumberField } from './fields';
import { VertexWeights } from './VertexWeights';

type PathGeometry = Extract<Geometry, { kind: 'path' }>;

/** ¿Puede este vértice redondearse? Solo uno recto (sin tangentes) que no sea un extremo de un trazado abierto. */
export function canRound(path: BezierPath, index: number): boolean {
  const straight = path.inTangents[index].every((v) => v === 0) && path.outTangents[index].every((v) => v === 0);
  return straight && path.vertices.length >= 3 && (path.closed || (index > 0 && index < path.vertices.length - 1));
}

/** Radio de esquina de un vértice (0 si no tiene). */
export const radiusOf = (path: BezierPath, index: number) => path.radii?.[index] ?? 0;

export function withRadius(geometry: PathGeometry, pathIndex: number, vertexIndex: number | 'all', radius: number): PathGeometry {
  return {
    ...geometry,
    paths: geometry.paths.map((path, p) => {
      if (p !== pathIndex && vertexIndex !== 'all') return path;
      const radii = path.vertices.map((_, i) => (vertexIndex === 'all' ? (canRound(path, i) ? radius : radiusOf(path, i)) : i === vertexIndex ? radius : radiusOf(path, i)));
      return { ...path, radii: radii.some((r) => r > 0) ? radii : undefined };
    }),
  };
}

/**
 * Radio de esquina por vértice de un trazado de la pluma (StraightVertex.radius de Rive) y, si el trazado está
 * enlazado a huesos, los pesos del mismo vértice por hueso.
 */
export function PathCorners({ geometry, update, shape }: { geometry: PathGeometry; update: (geometry: Geometry, transient: boolean) => void; shape?: ShapeNode }) {
  const vertices = geometry.paths.flatMap((path, pathIndex) => path.vertices.map((_, vertexIndex) => ({ pathIndex, vertexIndex })));
  const [localSelected, setSelected] = useState(0);
  // En Edit Vertices el selector va con el vértice elegido en el Stage, y elegir aquí lo selecciona allí.
  const stageSelection = useEditor((s) => (shape && s.vertexEdit?.nodeId === shape.id ? s.vertexEdit.selected : null));
  const stagePrimary = stageSelection?.[stageSelection.length - 1];
  const stageIndex = stagePrimary ? vertices.findIndex((v) => v.pathIndex === stagePrimary.path && v.vertexIndex === stagePrimary.index) : -1;
  const selected = stageIndex >= 0 ? stageIndex : localSelected;
  const choose = (index: number) => {
    setSelected(index);
    if (stageSelection && vertices[index]) editorStore.selectVertices([{ path: vertices[index].pathIndex, index: vertices[index].vertexIndex }]);
  };
  const current = vertices[Math.min(selected, vertices.length - 1)];
  if (!current) return null;
  const path = geometry.paths[current.pathIndex];
  const round = canRound(path, current.vertexIndex);
  const label = ({ pathIndex, vertexIndex }: { pathIndex: number; vertexIndex: number }) => (geometry.paths.length > 1 ? `Path ${pathIndex + 1} · Vertex ${vertexIndex + 1}` : `Vertex ${vertexIndex + 1}`);
  return (
    <>
      <p className="empty">Trazado con {vertices.length} vértices.</p>
      <FieldRow label={LABELS.vertex}>
        <select className="select" aria-label="Vertex" value={Math.min(selected, vertices.length - 1)} onChange={(event) => choose(Number(event.target.value))}>
          {vertices.map((vertex, i) => (
            <option key={i} value={i}>
              {label(vertex)}
            </option>
          ))}
        </select>
      </FieldRow>
      <FieldRow label={LABELS.corner}>
        <div className="field-pair">
          <NumberField
            prefix="R"
            label="Vertex corner radius"
            value={radiusOf(path, current.vertexIndex)}
            min={0}
            disabled={!round}
            onChange={(radius, transient) => update(withRadius(geometry, current.pathIndex, current.vertexIndex, radius), transient)}
          />
          <button type="button" className="text-auto" title={LABELS.cornerAll.hint} onClick={() => update(withRadius(geometry, current.pathIndex, 'all', radiusOf(path, current.vertexIndex) || 10), false)}>
            {LABELS.cornerAll.text}
          </button>
        </div>
      </FieldRow>
      {!round && <p className="empty">{LABELS.cornerUnavailable.hint}</p>}
      {shape?.skin && <VertexWeights shape={shape} pathIndex={current.pathIndex} vertexIndex={current.vertexIndex} />}
    </>
  );
}
