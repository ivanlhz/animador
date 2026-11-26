// Operaciones por pintura y por efecto del store (F85 fase D): un paso de deshacer cada una, pistas podadas y Animate.
import { describe, expect, it } from 'vitest';
import { findPaint, paintProperty } from '../model/paints';
import { findNode } from '../model/tree';
import type { DashEffect, ShapeNode, TrimEffect } from '../model/types';
import { EditorStore } from './editorStore';

function setup() {
  const store = new EditorStore();
  const id = store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x: 50, y: 50 });
  const shape = () => findNode(store.artboard, id) as ShapeNode;
  return { store, id, shape };
}

describe('añadir, quitar y mover pinturas', () => {
  it('una forma nueva solo tiene un Fill; el Stroke se añade delante con nombre propio', () => {
    const { store, id, shape } = setup();
    expect(shape().paints.map((paint) => paint.kind)).toEqual(['fill']);
    store.addShapePaint(id, 'stroke');
    store.addShapePaint(id, 'stroke');
    expect(shape().paints.map((paint) => [paint.kind, paint.name])).toEqual([['fill', 'Fill'], ['stroke', 'Stroke'], ['stroke', 'Stroke 2']]);
  });

  it('cada alta es un paso de deshacer', () => {
    const { store, id, shape } = setup();
    store.addShapePaint(id, 'stroke');
    store.undo();
    expect(shape().paints).toHaveLength(1);
    store.redo();
    expect(shape().paints).toHaveLength(2);
  });

  it('quitar una pintura poda sus pistas en todas las animaciones, y deshacer las devuelve', () => {
    const { store, id, shape } = setup();
    const strokeId = store.addShapePaint(id, 'stroke')!;
    const stroke = findPaint(shape(), strokeId)!;
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(5);
    store.setProperty(id, paintProperty(stroke.id, 'width'), 30);
    store.setProperty(id, paintProperty(stroke.id, 'color'), [1, 0, 0, 1]);
    expect(store.animation!.tracks).toHaveLength(2);
    store.removeShapePaint(id, stroke.id);
    expect(shape().paints.map((paint) => paint.kind)).toEqual(['fill']);
    expect(store.animation!.tracks).toEqual([]);
    store.undo();
    expect(shape().paints).toHaveLength(2);
    expect(store.animation!.tracks).toHaveLength(2);
  });

  it('mover cambia el orden del modelo en un paso', () => {
    const { store, id, shape } = setup();
    const first = shape().paints[0].id;
    const second = store.addShapePaint(id, 'stroke')!;
    store.moveShapePaint(id, first, 1);
    expect(shape().paints.map((paint) => paint.id)).toEqual([second, first]);
    store.undo();
    expect(shape().paints.map((paint) => paint.id)).toEqual([first, second]);
  });

  it('el ojo, el nombre y el degradado son cambios de diseño de esa pintura', () => {
    const { store, id, shape } = setup();
    const strokeId = store.addShapePaint(id, 'stroke')!;
    store.updateShapePaint(id, strokeId, (paint) => ((paint.enabled = false), (paint.name = 'Borde')));
    expect(shape().paints.map((paint) => [paint.name, paint.enabled])).toEqual([['Fill', true], ['Borde', false]]);
  });

  it('el color del Fill se anima por la pista de su pintura y deshacer quita la key', () => {
    const { store, id, shape } = setup();
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(8);
    const property = paintProperty(shape().paints[0].id, 'color');
    store.setProperty(id, property, [1, 0, 0, 1]);
    expect(store.animation!.tracks.map((track) => track.property)).toEqual([property]);
    expect(store.displayedValue(shape(), property)).toEqual([1, 0, 0, 1]);
    store.undo();
    expect(store.animation!.tracks).toEqual([]);
  });
});

describe('efectos de una pintura', () => {
  it('el Stroke admite Trim y Dash, apilados en el orden en que se añaden', () => {
    const { store, id, shape } = setup();
    const strokeId = store.addShapePaint(id, 'stroke')!;
    store.addPaintEffect(id, strokeId, 'trim');
    store.addPaintEffect(id, strokeId, 'dash');
    store.addPaintEffect(id, strokeId, 'trim');
    expect(findPaint(shape(), strokeId)!.effects.map((effect) => effect.kind)).toEqual(['trim', 'dash', 'trim']);
  });

  it('el Fill admite Trim pero no Dash, y un texto ningún efecto', () => {
    const { store, id, shape } = setup();
    const fillId = shape().paints[0].id;
    expect(store.addPaintEffect(id, fillId, 'dash')).toBeNull();
    expect(store.addPaintEffect(id, fillId, 'trim')).not.toBeNull();
    expect(shape().paints[0].effects.map((effect) => effect.kind)).toEqual(['trim']);
    const text = store.addText([0, 0], null, 'a');
    store.endTextEdit();
    const textShape = findNode(store.artboard, text) as ShapeNode;
    expect(store.addPaintEffect(text, textShape.paints[0].id, 'trim')).toBeNull();
  });

  it('quitar un efecto poda solo sus pistas', () => {
    const { store, id, shape } = setup();
    const strokeId = store.addShapePaint(id, 'stroke')!;
    const a = store.addPaintEffect(id, strokeId, 'trim')!;
    const b = store.addPaintEffect(id, strokeId, 'trim')!;
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(3);
    store.setProperty(id, paintProperty(strokeId, 'trimEnd', a), 0.5);
    store.setProperty(id, paintProperty(strokeId, 'trimEnd', b), 0.7);
    store.removePaintEffect(id, strokeId, a);
    expect(findPaint(shape(), strokeId)!.effects.map((effect) => effect.id)).toEqual([b]);
    expect(store.animation!.tracks.map((track) => track.property)).toEqual([paintProperty(strokeId, 'trimEnd', b)]);
  });

  it('reordenar efectos cambia su orden de aplicación', () => {
    const { store, id, shape } = setup();
    const strokeId = store.addShapePaint(id, 'stroke')!;
    const trim = store.addPaintEffect(id, strokeId, 'trim')!;
    const dash = store.addPaintEffect(id, strokeId, 'dash')!;
    store.movePaintEffect(id, strokeId, dash, 0);
    expect(findPaint(shape(), strokeId)!.effects.map((effect) => effect.id)).toEqual([dash, trim]);
  });

  it('Start, End y Offset son animables por efecto: dos Trim del mismo Stroke llevan pistas distintas', () => {
    const { store, id, shape } = setup();
    const strokeId = store.addShapePaint(id, 'stroke')!;
    const a = store.addPaintEffect(id, strokeId, 'trim')!;
    const b = store.addPaintEffect(id, strokeId, 'trim')!;
    store.setProperty(id, paintProperty(strokeId, 'trimEnd', a), 0.25);
    expect((findPaint(shape(), strokeId)!.effects[0] as TrimEffect).end).toBe(0.25);
    expect((findPaint(shape(), strokeId)!.effects[1] as TrimEffect).end).toBe(1);
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(4);
    store.setProperty(id, paintProperty(strokeId, 'trimEnd', b), 0.6);
    expect(store.animation!.tracks.map((track) => track.property)).toEqual([paintProperty(strokeId, 'trimEnd', b)]);
  });

  it('cambiar la unidad del offset del Dash lo pone a 0 y quita sus keys en un solo paso', () => {
    const { store, id, shape } = setup();
    const strokeId = store.addShapePaint(id, 'stroke')!;
    const dashId = store.addPaintEffect(id, strokeId, 'dash')!;
    store.setProperty(id, paintProperty(strokeId, 'dashOffset', dashId), 12);
    store.addAnimation();
    store.setMode('animate');
    store.setPlayhead(2);
    store.setProperty(id, paintProperty(strokeId, 'dashOffset', dashId), 20);
    expect(store.animation!.tracks).toHaveLength(1);
    store.toggleDashOffsetUnit(id, strokeId, dashId);
    const dash = findPaint(shape(), strokeId)!.effects[0] as DashEffect;
    expect([dash.offsetIsPercentage, dash.offset]).toEqual([true, 0]);
    expect(store.animation!.tracks).toEqual([]);
    store.undo();
    expect(store.animation!.tracks).toHaveLength(1);
    expect((findPaint(shape(), strokeId)!.effects[0] as DashEffect).offset).toBe(12);
  });

  it('un arrastre transient de un grosor es un solo paso de deshacer', () => {
    const { store, id, shape } = setup();
    const strokeId = store.addShapePaint(id, 'stroke')!;
    const property = paintProperty(strokeId, 'width');
    store.beginTransaction();
    store.setProperty(id, property, 10, { transient: true });
    store.setProperty(id, property, 20, { transient: true });
    store.setProperty(id, property, 30);
    store.endTransaction();
    expect((findPaint(shape(), strokeId) as { width: number }).width).toBe(30);
    store.undo();
    expect((findPaint(shape(), strokeId) as { width: number }).width).toBe(4);
  });
});
