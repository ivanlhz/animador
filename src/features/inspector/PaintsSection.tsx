import { useState } from 'react';
import type { ShapeNode } from '../../model/types';
import { LABELS } from '../../ui/labels';
import { Icon } from '../common/icons';
import { useDropdown } from '../common/useDropdown';
import { PaintRow } from './PaintRow';
import { usePaintList } from './usePaintList';

/** Fills and Strokes: arriba la pintura que queda delante; «+» añade un Fill o un Stroke. */
export function PaintsSection({ shape }: { shape: ShapeNode }) {
  const list = usePaintList(shape);
  const menu = useDropdown<HTMLDivElement>('right');
  const [optionsFor, setOptionsFor] = useState<string | null>(null);
  const add = (kind: 'fill' | 'stroke') => {
    menu.setOpen(false);
    const id = list.add(kind);
    if (id) requestAnimationFrame(() => document.querySelector<HTMLElement>(`.paint-row[data-paint-id="${id}"]`)?.focus());
  };
  return (
    <section className="inspector__section" aria-label={LABELS.paints.text}>
      <div className="section-head">
        <h3 className="section-title" title={LABELS.paints.hint}>
          {LABELS.paints.text}
        </h3>
        <div className="menu" ref={menu.ref}>
          <button className="icon-btn" aria-label={LABELS.addPaint.text} aria-haspopup="menu" aria-expanded={menu.open} title={LABELS.addPaint.hint} onClick={menu.toggle}>
            <Icon name="plus" size={16} />
          </button>
          {menu.open && (
            <div ref={menu.menuRef} className="menu__list" role="menu" style={{ ...menu.menuStyle, minWidth: 160 }}>
              <button className="menu__item" role="menuitem" onClick={() => add('fill')}>
                {LABELS.addFill.text}
                <small>{LABELS.addFill.hint}</small>
              </button>
              <button className="menu__item" role="menuitem" onClick={() => add('stroke')}>
                {LABELS.addStroke.text}
                <small>{LABELS.addStroke.hint}</small>
              </button>
            </div>
          )}
        </div>
      </div>
      {list.rows.length === 0 ? (
        <p className="empty">Sin pinturas: la forma no se ve. Usa + para añadir un Fill o un Stroke.</p>
      ) : (
        <div className="paint-list">
          {list.rows.map((row) => (
            <PaintRow key={row.paint.id} shape={shape} row={row} list={list} optionsOpen={optionsFor === row.paint.id} onToggleOptions={setOptionsFor} />
          ))}
        </div>
      )}
    </section>
  );
}
