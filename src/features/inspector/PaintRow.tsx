import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { paintColorOf } from '../../model/paints';
import type { Rgba, ShapeNode } from '../../model/types';
import { formatHex, parseHex } from '../../ui/color';
import { LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { ColorSwatch } from './ColorField';
import { FieldRow, NumberField } from './fields';
import { KeyButton } from './KeyButton';
import { PaintOptionsPopover } from './PaintOptionsPopover';
import type { PaintRowModel, usePaintList } from './usePaintList';

type PaintList = ReturnType<typeof usePaintList>;

/** HEX de un color sólido: se escribe y se confirma con Enter o al salir; conserva el alfa. */
function HexInput({ color, onCommit }: { color: Rgba; onCommit: (color: Rgba) => void }) {
  const shown = formatHex(color);
  const [text, setText] = useState(shown);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (document.activeElement !== inputRef.current) setText(shown);
  }, [shown]);
  const commit = () => {
    const parsed = parseHex(text, color[3]);
    if (parsed && formatHex(parsed) !== shown) onCommit(parsed);
    else setText(shown);
  };
  return (
    <input
      ref={inputRef}
      className="paint-row__hex"
      aria-label="HEX"
      spellCheck={false}
      value={text}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
    />
  );
}

interface PaintRowProps {
  shape: ShapeNode;
  row: PaintRowModel;
  list: PaintList;
  optionsOpen: boolean;
  onToggleOptions: (paintId: string | null) => void;
}

/** Una fila: opciones, muestra de color, HEX, grosor (Stroke) y ojo. Con la fila enfocada, Supr la elimina y Alt+flecha la sube o baja. */
export function PaintRow({ shape, row, list, optionsOpen, onToggleOptions }: PaintRowProps) {
  const { paint } = row;
  const [optionsButton, setOptionsButton] = useState<HTMLButtonElement | null>(null);
  const solid = paint.paint.kind === 'solid' ? paint.paint : null;
  const color = paintColorOf(paint);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const take = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if ((event.code === 'Delete' || event.code === 'Backspace') && !event.ctrlKey && !event.altKey && !event.metaKey) {
      take();
      list.remove(paint.id);
    } else if (event.altKey && !event.ctrlKey && (event.code === 'ArrowUp' || event.code === 'ArrowDown')) {
      take();
      list.move(paint.id, event.code === 'ArrowUp' ? 'up' : 'down');
    }
  };

  return (
    <div
      className="paint-row"
      role="group"
      tabIndex={0}
      aria-label={paint.name}
      data-paint-id={paint.id}
      data-paint-kind={paint.kind}
      data-enabled={paint.enabled}
      title="Supr elimina la pintura; Alt con las flechas la sube o la baja"
      onKeyDown={onKeyDown}
    >
      <button ref={setOptionsButton} className="paint-row__options" aria-label={`${paint.kind === 'fill' ? 'Fill' : 'Stroke'} Options`} aria-haspopup="dialog" aria-expanded={optionsOpen} title={LABELS.paintOptions.hint} onClick={() => onToggleOptions(optionsOpen ? null : paint.id)}>
        <Icon name="sliders" size={16} />
      </button>
      <div className="paint-row__color">
        <KeyButton nodeId={shape.id} property={row.colorProperty} state={row.colorKey} label={`${paint.name} color`} />
        {solid ? (
          <ColorSwatch value={color} onChange={(next, transient) => list.setColor(row.colorProperty, next, transient)} />
        ) : (
          <button className="swatch" aria-label="Color picker" title="Los colores del degradado se editan en las opciones" onClick={() => onToggleOptions(paint.id)}>
            <span style={{ background: gradientCss(paint.paint) }} />
          </button>
        )}
      </div>
      {solid ? <HexInput color={color} onCommit={(next) => list.setColor(row.colorProperty, next)} /> : <span className="paint-row__caption">{paint.paint.kind === 'linear' ? 'Linear' : 'Radial'}</span>}
      <button className="paint-row__eye" aria-label={`Visible ${paint.name}`} aria-pressed={paint.enabled} title={LABELS.paintVisible.hint} onClick={() => list.setEnabled(paint.id, !paint.enabled)}>
        <Icon name={paint.enabled ? 'eye' : 'eyeOff'} size={16} />
      </button>
      {row.widthProperty && paint.kind === 'stroke' && (
        <div className="paint-row__width">
          <FieldRow label={LABELS.thickness} keyButton={<KeyButton nodeId={shape.id} property={row.widthProperty} state={row.widthKey} label={`${paint.name} width`} />}>
            <NumberField label={`${paint.name} width`} value={paint.width} min={0} keyed={row.widthKey !== 'none'} onChange={(width, transient) => list.setWidth(row.widthProperty!, width, transient)} />
          </FieldRow>
        </div>
      )}
      {optionsOpen && optionsButton && <PaintOptionsPopover shape={shape} paint={paint} list={list} anchor={optionsButton} onClose={() => onToggleOptions(null)} />}
    </div>
  );
}

function gradientCss(paint: ShapeNode['paints'][number]['paint']): string {
  if (paint.kind === 'solid') return 'transparent';
  const stops = paint.stops.map((stop) => `rgba(${stop.color.slice(0, 3).map((c) => Math.round(c * 255))}, ${stop.color[3]}) ${Math.round(stop.offset * 100)}%`).join(', ');
  return paint.kind === 'linear' ? `linear-gradient(90deg, ${stops})` : `radial-gradient(circle, ${stops})`;
}
