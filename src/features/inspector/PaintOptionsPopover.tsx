import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ShapeNode, ShapePaint, StrokeCap, StrokeJoin } from '../../model/types';
import { LABELS } from '../../ui/labels';
import { Icon, type IconName } from '../common/icons';
import { FieldRow, NameField } from './fields';
import { PaintEditor } from './PaintEditor';
import { PaintEffects } from './PaintEffects';
import type { usePaintList } from './usePaintList';
import { usePaintOptions } from './usePaintOptions';

const WIDTH = 304;
const GAP = 12;
const MARGIN = 8;

const CAPS: { id: StrokeCap; icon: IconName; label: string }[] = [
  { id: 'butt', icon: 'capButt', label: 'Butt' },
  { id: 'round', icon: 'capRound', label: 'Round' },
  { id: 'square', icon: 'capSquare', label: 'Square' },
];
const JOINS: { id: StrokeJoin; icon: IconName; label: string }[] = [
  { id: 'round', icon: 'joinRound', label: 'Round' },
  { id: 'bevel', icon: 'joinBevel', label: 'Bevel' },
  { id: 'miter', icon: 'joinMiter', label: 'Miter' },
];

function IconChoices<T extends string>({ name, value, choices, onChange }: { name: string; value: T; choices: { id: T; icon: IconName; label: string }[]; onChange: (id: T) => void }) {
  return (
    <div className="icon-choices" role="group" aria-label={name}>
      {choices.map((choice) => (
        <button key={choice.id} type="button" aria-label={`${name} ${choice.label}`} title={choice.label} aria-pressed={value === choice.id} onClick={() => onChange(choice.id)}>
          <Icon name={choice.icon} size={20} />
        </button>
      ))}
    </div>
  );
}

interface PopoverProps {
  shape: ShapeNode;
  paint: ShapePaint;
  list: ReturnType<typeof usePaintList>;
  /** Botón de opciones de la fila: el popover se abre a su izquierda. */
  anchor: HTMLElement;
  onClose: () => void;
}

/** «Stroke Options» / «Fill Options»: nombre, tipo de pintura, remate, unión, Apply transform y efectos. Esc o pulsar fuera lo cierra. */
export function PaintOptionsPopover({ shape, paint, list, anchor, onClose }: PopoverProps) {
  const options = usePaintOptions(shape, paint);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const title = `${paint.kind === 'fill' ? 'Fill' : 'Stroke'} Options`;

  // A la izquierda del Inspector, sin salirse de la ventana; se recoloca si el contenido cambia de alto.
  useLayoutEffect(() => {
    const popover = popoverRef.current;
    if (!popover) return;
    const rect = anchor.getBoundingClientRect();
    const toTheLeft = rect.left - WIDTH - GAP;
    const left = toTheLeft >= MARGIN ? toTheLeft : Math.min(window.innerWidth - WIDTH - MARGIN, rect.right + GAP);
    const top = Math.max(MARGIN, Math.min(rect.top - 24, window.innerHeight - popover.offsetHeight - MARGIN));
    setPosition((current) => (current && current.left === left && current.top === top ? current : { left, top }));
  });

  useEffect(() => {
    // El selector de color de una parada es otro popover: sus clics y su Esc no son de este (el suyo ya queda con preventDefault).
    const nested = (target: Node | null) => target instanceof Element && target.closest('.cp') !== null;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!popoverRef.current?.contains(target) && !anchor.contains(target) && !nested(target)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Escape' || event.defaultPrevented || document.querySelector('.cp')) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onClose);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={popoverRef}
      className="paint-options"
      role="dialog"
      aria-label={title}
      style={{ left: position?.left ?? 0, top: position?.top ?? 0, width: WIDTH, maxHeight: window.innerHeight - 2 * MARGIN, visibility: position ? 'visible' : 'hidden' }}
    >
      <h3 className="paint-options__title">{title}</h3>
      <FieldRow label={LABELS.paintName}>
        <NameField value={paint.name} label="Name" onCommit={options.rename} />
      </FieldRow>
      <PaintEditor shape={shape} paint={paint.paint} onPaint={(next, transient) => list.setPaint(paint.id, next, transient)} />
      {paint.kind === 'stroke' && (
        <>
          <FieldRow label={LABELS.applyTransform}>
            <label className="checkbox">
              <input type="checkbox" role="switch" aria-label="Apply transform" checked={paint.transformAffectsStroke} onChange={(event) => options.setApplyTransform(event.target.checked)} />
              {paint.transformAffectsStroke ? 'Activado' : 'Apagado'}
            </label>
          </FieldRow>
          <FieldRow label={LABELS.cap}>
            <IconChoices name="Cap" value={paint.cap} choices={CAPS} onChange={options.setCap} />
          </FieldRow>
          <FieldRow label={LABELS.join}>
            <IconChoices name="Join" value={paint.join} choices={JOINS} onChange={options.setJoin} />
          </FieldRow>
        </>
      )}
      <PaintEffects shape={shape} paint={paint} options={options} />
      <div className="paint-options__foot">
        <button type="button" className="btn btn--ghost" title={LABELS.paintMoveUp.hint} onClick={() => list.move(paint.id, 'up')}>
          <Icon name="arrowUp" size={14} /> {LABELS.paintMoveUp.text}
        </button>
        <button type="button" className="btn btn--ghost" title={LABELS.paintMoveDown.hint} onClick={() => list.move(paint.id, 'down')}>
          <Icon name="arrowDown" size={14} /> {LABELS.paintMoveDown.text}
        </button>
        <button
          type="button"
          className="btn btn--ghost paint-options__remove"
          title={LABELS.paintRemove.hint}
          onClick={() => {
            list.remove(paint.id);
            onClose();
          }}
        >
          <Icon name="trash" size={14} /> {LABELS.paintRemove.text}
        </button>
      </div>
    </div>,
    document.body,
  );
}
