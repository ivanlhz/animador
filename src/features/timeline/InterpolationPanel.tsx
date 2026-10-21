import { DEFAULT_ELASTIC, EASING_PRESETS, easeProgress } from '../../engine/easing';
import type { Animation, ElasticMode, Interpolation } from '../../model/types';
import { editorStore, useEditor } from '../../store/useEditor';
import { LABELS } from '../../ui/labels';
import { NumberField } from '../inspector/fields';
import { curveToScreen, CURVE_Y_MAX, CURVE_Y_MIN, useCurveDrag } from './useCurveDrag';

const SIZE = 180;
const PADDING = 14;
const DEFAULT_CUBIC: Extract<Interpolation, { type: 'cubic' }> = { type: 'cubic', x1: 0.42, y1: 0, x2: 0.58, y2: 1 };

type Cubic = Extract<Interpolation, { type: 'cubic' }>;
type Elastic = Extract<Interpolation, { type: 'elastic' }>;

const ELASTIC_MODES: { id: ElasticMode; label: string }[] = [
  { id: 'easeIn', label: 'Ease In' },
  { id: 'easeOut', label: 'Ease Out' },
  { id: 'easeInOut', label: 'Ease In Out' },
];

/** Curva del Elastic (sin manejadores: se edita con Amplitude, Period y el modo). El rango vertical se ajusta a la curva. */
function ElasticCurve({ curve }: { curve: Elastic }) {
  const samples = Array.from({ length: 121 }, (_, i) => [i / 120, easeProgress(curve, i / 120)] as const);
  const low = Math.min(-0.25, ...samples.map(([, y]) => y)) - 0.05;
  const high = Math.max(1.25, ...samples.map(([, y]) => y)) + 0.05;
  const inner = SIZE - PADDING * 2;
  const screen = (x: number, y: number) => `${(PADDING + x * inner).toFixed(1)},${(PADDING + ((high - y) / (high - low)) * inner).toFixed(1)}`;
  const baseline = (y: number) => PADDING + ((high - y) / (high - low)) * inner;
  return (
    <svg className="curve-editor" width={SIZE} height={SIZE} role="img" aria-label="Curva Elastic">
      <rect x={PADDING} y={baseline(1)} width={inner} height={baseline(0) - baseline(1)} style={{ fill: 'var(--paper)', stroke: 'var(--line-strong)' }} />
      <text x={PADDING} y={12} fontSize="10" style={{ fill: 'var(--ink-faint)' }}>
        {high.toFixed(1)}
      </text>
      <text x={PADDING} y={SIZE - 4} fontSize="10" style={{ fill: 'var(--ink-faint)' }}>
        {low.toFixed(1)}
      </text>
      <polyline points={samples.map(([x, y]) => screen(x, y)).join(' ')} fill="none" style={{ stroke: 'var(--ink)' }} strokeWidth="2.5" />
    </svg>
  );
}

function CurveEditor({ curve }: { curve: Cubic }) {
  const { svgRef, onHandlePointerDown } = useCurveDrag(SIZE, PADDING, (handle, [x, y], transient) => {
    const next: Cubic = handle === 1 ? { ...curve, x1: x, y1: y } : { ...curve, x2: x, y2: y };
    editorStore.setInterpolation(next, { transient });
  });
  const p = (x: number, y: number) => curveToScreen([x, y], SIZE, PADDING);
  const [sx, sy] = p(0, 0);
  const [ex, ey] = p(1, 1);
  const [c1x, c1y] = p(curve.x1, curve.y1);
  const [c2x, c2y] = p(curve.x2, curve.y2);
  const [, top] = p(0, 1);
  return (
    <svg ref={svgRef} className="curve-editor" width={SIZE} height={SIZE} role="img" aria-label="Curva de interpolación">
      <rect x={sx} y={top} width={ex - sx} height={sy - top} style={{ fill: 'var(--paper)', stroke: 'var(--line-strong)' }} />
      <text x={PADDING} y={12} fontSize="10" style={{ fill: 'var(--ink-faint)' }}>
        {CURVE_Y_MAX}
      </text>
      <text x={PADDING} y={SIZE - 4} fontSize="10" style={{ fill: 'var(--ink-faint)' }}>
        {CURVE_Y_MIN}
      </text>
      <line x1={sx} y1={sy} x2={c1x} y2={c1y} style={{ stroke: 'var(--keyed-border)' }} strokeWidth="1.5" />
      <line x1={ex} y1={ey} x2={c2x} y2={c2y} style={{ stroke: 'var(--keyed-border)' }} strokeWidth="1.5" />
      <path d={`M${sx},${sy} C${c1x},${c1y} ${c2x},${c2y} ${ex},${ey}`} fill="none" style={{ stroke: 'var(--ink)' }} strokeWidth="2.5" />
      <circle cx={c1x} cy={c1y} r="7" style={{ fill: 'var(--accent)', cursor: 'grab' }} onPointerDown={onHandlePointerDown(1)} />
      <circle cx={c2x} cy={c2y} r="7" style={{ fill: 'var(--accent)', cursor: 'grab' }} onPointerDown={onHandlePointerDown(2)} />
    </svg>
  );
}

/** Panel a la derecha del timeline con la interpolación de las keys seleccionadas. */
export function InterpolationPanel({ animation }: { animation: Animation }) {
  const selectedKeyIds = useEditor((s) => s.selectedKeyIds);
  const keys = animation.tracks.flatMap((t) => t.keyframes).filter((k) => selectedKeyIds.includes(k.id));
  const first = keys[0]?.interpolation;
  const mixed = keys.some((k) => JSON.stringify(k.interpolation) !== JSON.stringify(first));
  const type = mixed || !first ? null : first.type;
  const curve = type === 'cubic' ? (first as Cubic) : null;
  const elastic = type === 'elastic' ? (first as Elastic) : null;
  const set = (interpolation: Interpolation) => editorStore.setInterpolation(interpolation);

  return (
    <aside className="interpolation" aria-label={LABELS.interpolation.text}>
      <h3 className="section-title" title={LABELS.interpolation.hint}>
        {LABELS.interpolation.text}
      </h3>
      <p className="eyebrow" style={{ margin: '0 0 12px' }}>
        {keys.length} key{keys.length === 1 ? '' : 's'} {mixed ? '· valores mezclados' : ''}
      </p>
      <div className="segmented" style={{ marginBottom: 6 }}>
        <button aria-pressed={type === 'linear'} title={LABELS.linear.hint} onClick={() => set({ type: 'linear' })}>
          {LABELS.linear.text}
        </button>
        <button aria-pressed={type === 'cubic'} title={LABELS.cubic.hint} onClick={() => set(curve ?? DEFAULT_CUBIC)}>
          {LABELS.cubic.text}
        </button>
        <button aria-pressed={type === 'elastic'} title={LABELS.elastic.hint} onClick={() => set(elastic ?? DEFAULT_ELASTIC)}>
          {LABELS.elastic.text}
        </button>
        <button aria-pressed={type === 'hold'} title={LABELS.hold.hint} onClick={() => set({ type: 'hold' })}>
          {LABELS.hold.text}
        </button>
      </div>
      {curve && (
        <>
          <CurveEditor curve={curve} />
          <div className="curve-values">
            {(['x1', 'y1', 'x2', 'y2'] as const).map((field) => (
              <NumberField
                key={field}
                value={curve[field]}
                decimals={3}
                step={0.01}
                min={field.startsWith('x') ? 0 : undefined}
                max={field.startsWith('x') ? 1 : undefined}
                title={field}
                onChange={(value, transient) => editorStore.setInterpolation({ ...curve, [field]: value }, { transient })}
              />
            ))}
          </div>
          <div className="chip-list" style={{ marginBottom: 12 }}>
            {EASING_PRESETS.filter((p) => p.interpolation.type === 'cubic').map((preset) => (
              <button key={preset.id} className="chip" title={preset.hint} onClick={() => set(preset.interpolation)}>
                {preset.label}
              </button>
            ))}
          </div>
        </>
      )}
      {elastic && (
        <>
          <ElasticCurve curve={elastic} />
          <div className="curve-values">
            <NumberField
              prefix="A"
              value={elastic.amplitude}
              decimals={2}
              step={0.1}
              min={0}
              title="Amplitude: veces que se pasa del valor final (menos de 1 amortigua el arranque)"
              onChange={(amplitude, transient) => editorStore.setInterpolation({ ...elastic, amplitude }, { transient })}
            />
            <NumberField
              prefix="P"
              value={elastic.period}
              decimals={2}
              step={0.05}
              min={0.05}
              title="Period: duración de cada oscilación, como fracción del tramo"
              onChange={(period, transient) => editorStore.setInterpolation({ ...elastic, period }, { transient })}
            />
          </div>
          <div className="segmented" style={{ marginBottom: 12 }}>
            {ELASTIC_MODES.map((mode) => (
              <button key={mode.id} aria-pressed={elastic.easing === mode.id} onClick={() => set({ ...elastic, easing: mode.id })}>
                {mode.label}
              </button>
            ))}
          </div>
        </>
      )}
      {first && !mixed && (
        <button className="btn" title={LABELS.setAsDefault.hint} onClick={() => editorStore.setDefaultInterpolation(first)}>
          {LABELS.setAsDefault.text}
        </button>
      )}
    </aside>
  );
}
