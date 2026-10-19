import { localBounds } from '../../model/editing';
import type { Paint, Rgba, ShapeNode } from '../../model/types';
import { LABELS } from '../../ui/labels';
import { ColorField } from './ColorField';
import { FieldRow, NumberField, Segmented } from './fields';

type PaintKind = Paint['kind'];

const lighten = (c: Rgba): Rgba => [c[0] + (1 - c[0]) * 0.6, c[1] + (1 - c[1]) * 0.6, c[2] + (1 - c[2]) * 0.6, c[3]];

/** Convierte la pintura de tipo usando la caja de la forma para colocar el degradado. */
export function convertPaint(paint: Paint, kind: PaintKind, shape: ShapeNode): Paint {
  if (paint.kind === kind) return paint;
  const base: Rgba = paint.kind === 'solid' ? paint.color : paint.stops[0].color;
  const stops = paint.kind === 'solid' ? [{ offset: 0, color: base }, { offset: 1, color: lighten(base) }] : paint.stops;
  const b = localBounds(shape);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  if (kind === 'solid') return { kind: 'solid', color: base };
  if (kind === 'linear') return { kind: 'linear', start: [b.minX, cy], end: [b.maxX, cy], stops };
  return { kind: 'radial', center: [cx, cy], radius: Math.max(b.maxX - b.minX, b.maxY - b.minY) / 2, stops };
}

interface PaintEditorProps {
  shape: ShapeNode;
  paint: Paint;
  /** Color sólido: puede crear key en Animate. */
  onSolidColor: (color: Rgba, transient: boolean) => void;
  /** Cambios de diseño (tipo de pintura, degradado). */
  onPaint: (paint: Paint, transient: boolean) => void;
  keyButton: React.ReactNode;
  keyed: boolean;
}

export function PaintEditor({ shape, paint, onSolidColor, onPaint, keyButton, keyed }: PaintEditorProps) {
  return (
    <>
      <div style={{ marginBottom: 12 }}>
        <Segmented<PaintKind>
          value={paint.kind}
          options={[
            { id: 'solid', label: 'Solid', hint: LABELS.solid.hint },
            { id: 'linear', label: 'Linear', hint: LABELS.linearGradient.hint },
            { id: 'radial', label: 'Radial', hint: LABELS.radialGradient.hint },
          ]}
          onChange={(kind) => onPaint(convertPaint(paint, kind, shape), false)}
        />
      </div>
      {paint.kind === 'solid' ? (
        <FieldRow label="Color" keyButton={keyButton}>
          <ColorField value={paint.color} keyed={keyed} onChange={onSolidColor} />
        </FieldRow>
      ) : (
        paint.stops.map((stop, index) => (
          <FieldRow key={index} label={`Stop ${index + 1}`}>
            <ColorField
              value={stop.color}
              onChange={(color, transient) => onPaint({ ...paint, stops: paint.stops.map((s, i) => (i === index ? { ...s, color } : s)) }, transient)}
            />
            <div style={{ marginTop: 6, width: 110 }}>
              <NumberField
                value={stop.offset * 100}
                prefix="%"
                decimals={0}
                min={0}
                max={100}
                onChange={(offset, transient) => onPaint({ ...paint, stops: paint.stops.map((s, i) => (i === index ? { ...s, offset: offset / 100 } : s)) }, transient)}
              />
            </div>
          </FieldRow>
        ))
      )}
    </>
  );
}
