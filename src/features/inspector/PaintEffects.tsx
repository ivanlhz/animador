import type { DashEffect, ShapeNode, ShapePaint, TrimEffect, TrimMode } from '../../model/types';
import { LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { FieldRow, NumberField, Segmented } from './fields';
import { KeyButton } from './KeyButton';
import { dashLengthShown, dashOffsetShown, dashPairs } from './paintList';
import type { usePaintOptions } from './usePaintOptions';

type Options = ReturnType<typeof usePaintOptions>;

interface EffectProps<T> {
  shape: ShapeNode;
  effect: T;
  options: Options;
}

function TrimFields({ shape, effect, options }: EffectProps<TrimEffect>) {
  const channel = (name: 'trimStart' | 'trimEnd' | 'trimOffset', label: (typeof LABELS)['trimStart'], value: number, bounded: boolean) => {
    const state = options.keyState(effect.id, name);
    const property = options.property(effect.id, name);
    return (
      <FieldRow
        label={label}
        keyButton={<KeyButton nodeId={shape.id} property={property} state={state} label={`Trim ${label.text}`} onToggle={() => options.toggleKey(effect.id, name)} />}
      >
        <NumberField
          label={`Trim ${label.text}`}
          suffix="%"
          value={value * 100}
          decimals={1}
          min={bounded ? 0 : undefined}
          max={bounded ? 100 : undefined}
          keyed={state !== 'none'}
          onChange={(shown, transient) => options.setChannel(effect.id, name, shown / 100, transient)}
        />
      </FieldRow>
    );
  };
  return (
    <>
      <FieldRow label={LABELS.trimMode}>
        <Segmented<TrimMode>
          value={effect.mode}
          options={[
            { id: 'sequential', label: 'Sequential' },
            { id: 'synced', label: 'Synced' },
          ]}
          onChange={(mode) => options.setTrimMode(effect.id, mode)}
        />
      </FieldRow>
      {channel('trimStart', LABELS.trimStart, effect.start, true)}
      {channel('trimEnd', LABELS.trimEnd, effect.end, true)}
      {channel('trimOffset', LABELS.trimOffset, effect.offset, false)}
    </>
  );
}

function UnitButton({ percentage, label, onToggle }: { percentage: boolean; label: string; onToggle: () => void }) {
  return (
    <button type="button" className="unit-btn" aria-label={`${label}: ${percentage ? '%' : 'px'}`} title="Cambiar entre px y % del trazado" onClick={onToggle}>
      {percentage ? '%' : 'px'}
    </button>
  );
}

function DashFields({ shape, effect, options }: EffectProps<DashEffect>) {
  const pairs = dashPairs(effect);
  const state = options.keyState(effect.id, 'dashOffset');
  return (
    <>
      {pairs.map((pair, index) => {
        const part = (kind: 'dash' | 'gap', dash: DashEffect['dashes'][number], implied: boolean) => {
          const name = `${kind === 'dash' ? LABELS.dashLength.text : LABELS.dashGap.text} ${index + 1}`;
          return (
            <div className="dash-pair__part" title={kind === 'dash' ? LABELS.dashLength.hint : implied ? 'Sin hueco propio: usa el mismo largo del tramo' : LABELS.dashGap.hint}>
              <NumberField label={name} suffix={dash.isPercentage ? '%' : undefined} value={dashLengthShown(dash)} decimals={1} min={0} onChange={(shown, transient) => options.setDashLength(effect.id, index, kind, shown, dash.isPercentage, transient)} />
              <UnitButton percentage={dash.isPercentage} label={name} onToggle={() => options.toggleDashLengthUnit(effect.id, index, kind)} />
            </div>
          );
        };
        return (
          <div className="dash-pair" key={index} role="group" aria-label={`Pareja ${index + 1}`}>
            <span className="dash-pair__index">{index + 1}</span>
            {part('dash', pair.dash, false)}
            {part('gap', pair.gap ?? pair.dash, pair.gap === null)}
            <button type="button" className="icon-btn" aria-label={`Quitar tramo ${index + 1}`} title={LABELS.removeDashPair.hint} disabled={pairs.length <= 1} onClick={() => options.removeDashPair(effect.id, index)}>
              <Icon name="trash" size={14} />
            </button>
          </div>
        );
      })}
      <button type="button" className="btn btn--ghost dash-add" title={LABELS.addDashPair.hint} onClick={() => options.addDashPair(effect.id)}>
        <Icon name="plus" size={14} /> {LABELS.addDashPair.text}
      </button>
      <FieldRow
        label={LABELS.dashOffset}
        keyButton={<KeyButton nodeId={shape.id} property={options.property(effect.id, 'dashOffset')} state={state} label="Dash offset" onToggle={() => options.toggleKey(effect.id, 'dashOffset')} />}
      >
        <div className="dash-pair__part" title={LABELS.dashOffset.hint}>
          <NumberField label="Dash offset" suffix={effect.offsetIsPercentage ? '%' : undefined} value={dashOffsetShown(effect)} decimals={1} keyed={state !== 'none'} onChange={(shown, transient) => options.setDashOffset(effect, shown, transient)} />
          <UnitButton percentage={effect.offsetIsPercentage} label="Dash offset" onToggle={() => options.toggleDashOffsetUnit(effect.id)} />
        </div>
      </FieldRow>
    </>
  );
}

/** La lista de efectos de una pintura, en el orden en que se aplican, con alta, baja y reorden. */
export function PaintEffects({ shape, paint, options }: { shape: ShapeNode; paint: ShapePaint; options: Options }) {
  if (options.effectKinds.length === 0) return null;
  return (
    <section className="paint-effects" aria-label={LABELS.effects.text}>
      <div className="paint-effects__head">
        <h4 title={LABELS.effects.hint}>{LABELS.effects.text}</h4>
        {options.effectKinds.map((kind) => {
          const label = kind === 'trim' ? LABELS.addTrim : LABELS.addDash;
          return (
            <button key={kind} type="button" className="btn btn--ghost" title={label.hint} onClick={() => options.addEffect(kind)}>
              <Icon name="plus" size={14} /> {label.text}
            </button>
          );
        })}
      </div>
      {paint.effects.map((effect, index) => (
        <div className="effect-card" key={effect.id} role="group" aria-label={`${effect.kind === 'trim' ? 'Trim' : 'Dash'} ${index + 1}`} data-effect-kind={effect.kind}>
          <div className="effect-card__head">
            <strong>{effect.kind === 'trim' ? 'Trim Path' : 'Dash'}</strong>
            <button type="button" className="icon-btn" aria-label={`Subir efecto ${index + 1}`} title={LABELS.effectMoveUp.hint} disabled={index === 0} onClick={() => options.moveEffect(effect.id, 'up')}>
              <Icon name="arrowUp" size={14} />
            </button>
            <button type="button" className="icon-btn" aria-label={`Bajar efecto ${index + 1}`} title={LABELS.effectMoveDown.hint} disabled={index === paint.effects.length - 1} onClick={() => options.moveEffect(effect.id, 'down')}>
              <Icon name="arrowDown" size={14} />
            </button>
            <button type="button" className="icon-btn" aria-label={`Quitar efecto ${index + 1}`} title={LABELS.effectRemove.hint} onClick={() => options.removeEffect(effect.id)}>
              <Icon name="trash" size={14} />
            </button>
          </div>
          {effect.kind === 'trim' ? <TrimFields shape={shape} effect={effect} options={options} /> : <DashFields shape={shape} effect={effect} options={options} />}
        </div>
      ))}
    </section>
  );
}
