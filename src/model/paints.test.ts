import { describe, expect, it } from 'vitest';
import { resolveArtboard } from '../engine/evaluate';
import { createAnimation, createArtboard, createGroup, createShape, createText } from './factory';
import {
  addEffect,
  addPaint,
  clonePaints,
  createDashEffect,
  createFillPaint,
  createStrokePaint,
  createTrimEffect,
  defaultPaintName,
  dropOrphanPaintTracks,
  effectKindsFor,
  ensureTrimEffects,
  fillsOf,
  firstFill,
  firstStroke,
  hasEnabledFill,
  maxStrokeWidth,
  moveEffect,
  movePaint,
  paintAcceptsEffect,
  paintProperty,
  paintPropertyLabel,
  paintPropertyOrder,
  parsePaintProperty,
  remapPaintProperty,
  removeEffect,
  removePaint,
  shapeTrimSource,
  strokesOf,
  supportsPaintProperty,
  trimProperties,
} from './paints';
import { readProperty, supportsProperty, writeProperty } from './properties';
import type { Animation, ShapeNode, Track } from './types';

const rect = () => createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 });

function twoStrokes(): { shape: ShapeNode; wide: string; thin: string } {
  const shape = rect();
  const wide = createStrokePaint([1, 0.5, 0, 1], 48);
  const thin = createStrokePaint([0.5, 0, 1, 1], 36);
  addPaint(shape, wide);
  addPaint(shape, thin);
  return { shape, wide: wide.id, thin: thin.id };
}

const track = (nodeId: string, property: Track['property']): Track => ({ nodeId, property, keyframes: [{ id: `k-${property}`, frame: 0, value: 0, interpolation: { type: 'linear' } }] });

describe('forma nueva', () => {
  it('sale solo con un Fill sólido, como en Rive', () => {
    const shape = rect();
    expect(shape.paints).toHaveLength(1);
    expect(shape.paints[0]).toMatchObject({ kind: 'fill', name: 'Fill', enabled: true, paint: { kind: 'solid' }, effects: [] });
    expect(firstStroke(shape)).toBeUndefined();
  });

  it('un texto lleva un Fill de tinta y ningún Stroke', () => {
    const text = createText('Hola');
    expect(text.paints.map((paint) => paint.kind)).toEqual(['fill']);
  });

  it('createFillPaint y createStrokePaint copian el color y dan ids distintos', () => {
    const color: [number, number, number, number] = [1, 0, 0, 1];
    const a = createFillPaint(color);
    const b = createFillPaint(color);
    color[0] = 0;
    expect(a.paint).toEqual({ kind: 'solid', color: [1, 0, 0, 1] });
    expect(a.id).not.toBe(b.id);
    expect(createStrokePaint()).toMatchObject({ kind: 'stroke', width: 4, cap: 'round', join: 'round', transformAffectsStroke: true, enabled: true });
  });
});

describe('consultas', () => {
  it('fillsOf, strokesOf, firstFill y firstStroke respetan el orden del modelo', () => {
    const { shape, wide, thin } = twoStrokes();
    expect(fillsOf(shape)).toHaveLength(1);
    expect(strokesOf(shape).map((paint) => paint.id)).toEqual([wide, thin]);
    expect(firstStroke(shape)!.id).toBe(wide);
    expect(firstFill(shape)).toBe(shape.paints[0]);
  });

  it('maxStrokeWidth mira solo los Strokes activos', () => {
    const { shape, wide } = twoStrokes();
    expect(maxStrokeWidth(shape)).toBe(48);
    strokesOf(shape).find((paint) => paint.id === wide)!.enabled = false;
    expect(maxStrokeWidth(shape)).toBe(36);
    expect(maxStrokeWidth(rect())).toBe(0);
  });

  it('hasEnabledFill sigue el ojo del Fill', () => {
    const shape = rect();
    expect(hasEnabledFill(shape)).toBe(true);
    shape.paints[0].enabled = false;
    expect(hasEnabledFill(shape)).toBe(false);
  });

  it('defaultPaintName da Fill, Fill 2, Fill 3... el primer nombre libre', () => {
    const shape = rect();
    expect(defaultPaintName(shape, 'fill')).toBe('Fill 2');
    expect(defaultPaintName(shape, 'stroke')).toBe('Stroke');
    addPaint(shape, { ...createFillPaint(), name: 'Fill 2' });
    expect(defaultPaintName(shape, 'fill')).toBe('Fill 3');
  });
});

describe('editar la lista', () => {
  it('addPaint inserta en el índice y movePaint la cambia de sitio', () => {
    const { shape, wide, thin } = twoStrokes();
    const front = createFillPaint();
    addPaint(shape, front, 0);
    expect(shape.paints[0]).toBe(front);
    movePaint(shape, thin, 0);
    expect(shape.paints.map((paint) => paint.id).slice(0, 2)).toEqual([thin, front.id]);
    expect(shape.paints).toHaveLength(4);
    expect(shape.paints.map((paint) => paint.id)).toContain(wide);
  });

  it('removePaint quita la pintura y sus pistas, también las de sus efectos, en todas las animaciones', () => {
    const { shape, wide, thin } = twoStrokes();
    const trim = createTrimEffect();
    addEffect(firstStroke(shape)!, trim);
    const first = createAnimation('A');
    const second = createAnimation('B');
    for (const animation of [first, second]) {
      animation.tracks.push(
        track(shape.id, paintProperty(wide, 'color')),
        track(shape.id, paintProperty(wide, 'trimEnd', trim.id)),
        track(shape.id, paintProperty(thin, 'width')),
        track('otra-forma', paintProperty(wide, 'color')),
        track(shape.id, 'opacity'),
      );
    }
    removePaint(shape, wide, [first, second]);
    expect(shape.paints.map((paint) => paint.id)).not.toContain(wide);
    for (const animation of [first, second]) {
      expect(animation.tracks.map((t) => `${t.nodeId}:${t.property}`)).toEqual([`${shape.id}:${paintProperty(thin, 'width')}`, `otra-forma:${paintProperty(wide, 'color')}`, `${shape.id}:opacity`]);
    }
  });

  it('los efectos se añaden, se reordenan y se quitan con sus pistas', () => {
    const shape = rect();
    const stroke = createStrokePaint();
    addPaint(shape, stroke);
    const trim = createTrimEffect({ end: 0.5 });
    const dash = createDashEffect();
    addEffect(stroke, trim);
    addEffect(stroke, dash, 0);
    expect(stroke.effects.map((effect) => effect.kind)).toEqual(['dash', 'trim']);
    moveEffect(stroke, dash.id, 1);
    expect(stroke.effects.map((effect) => effect.kind)).toEqual(['trim', 'dash']);
    const animation = createAnimation('A');
    animation.tracks.push(track(shape.id, paintProperty(stroke.id, 'trimEnd', trim.id)), track(shape.id, paintProperty(stroke.id, 'dashOffset', dash.id)));
    removeEffect(shape, stroke.id, trim.id, [animation]);
    expect(stroke.effects.map((effect) => effect.kind)).toEqual(['dash']);
    expect(animation.tracks.map((t) => t.property)).toEqual([paintProperty(stroke.id, 'dashOffset', dash.id)]);
  });

  it('clonePaints no comparte nada mutable con el original', () => {
    const shape = rect();
    addPaint(shape, createStrokePaint());
    addEffect(shape.paints[1], createDashEffect());
    const clone = clonePaints(shape.paints);
    clone[0].paint = { kind: 'solid', color: [0, 0, 0, 1] };
    (clone[1].effects[0] as { dashes: { length: number }[] }).dashes[0].length = 99;
    expect(shape.paints[0].paint).not.toEqual(clone[0].paint);
    expect((shape.paints[1].effects[0] as { dashes: { length: number }[] }).dashes[0].length).toBe(10);
  });
});

describe('nombres de propiedad', () => {
  it('paintProperty y parsePaintProperty son inversas', () => {
    expect(paintProperty('p1', 'color')).toBe('paint:p1:color');
    expect(paintProperty('p1', 'trimEnd', 'e1')).toBe('paint:p1:e1:trimEnd');
    expect(parsePaintProperty('paint:p1:width')).toEqual({ paintId: 'p1', effectId: null, channel: 'width' });
    expect(parsePaintProperty('paint:p1:e1:dashOffset')).toEqual({ paintId: 'p1', effectId: 'e1', channel: 'dashOffset' });
  });

  it.each(['fillColor', 'opacity', 'paint:p1', 'paint:p1:nada', 'paint::color', 'paint:p1:e1:color', 'vertex:0:0:x', 'paint:a:b:c:trimEnd'])('%s no es una propiedad de pintura', (name) => {
    expect(parsePaintProperty(name)).toBeNull();
  });
});

describe('pistas en properties.ts', () => {
  it('color, grosor y canales de efecto se leen y se escriben por id de pintura y de efecto', () => {
    const { shape, wide } = twoStrokes();
    const trim = createTrimEffect();
    addEffect(firstStroke(shape)!, trim);
    const color = paintProperty(wide, 'color');
    const width = paintProperty(wide, 'width');
    const end = paintProperty(wide, 'trimEnd', trim.id);
    for (const property of [color, width, end]) expect(supportsProperty(shape, property), property).toBe(true);
    expect(readProperty(shape, width)).toBe(48);
    expect(readProperty(shape, end)).toBe(1);
    writeProperty(shape, color, [0, 1, 0, 1]);
    writeProperty(shape, width, 12);
    writeProperty(shape, end, 0.25);
    expect(readProperty(shape, color)).toEqual([0, 1, 0, 1]);
    expect(firstStroke(shape)!.width).toBe(12);
    expect(trim.end).toBe(0.25);
  });

  it('el grosor no se escribe negativo y el color de un degradado se lee por su primera parada', () => {
    const { shape, wide } = twoStrokes();
    writeProperty(shape, paintProperty(wide, 'width'), -5);
    expect(firstStroke(shape)!.width).toBe(0);
    firstStroke(shape)!.paint = { kind: 'linear', start: [0, 0], end: [1, 0], stops: [{ offset: 0, color: [0.1, 0.2, 0.3, 1] }, { offset: 1, color: [1, 1, 1, 1] }] };
    expect(readProperty(shape, paintProperty(wide, 'color'))).toEqual([0.1, 0.2, 0.3, 1]);
    writeProperty(shape, paintProperty(wide, 'color'), [1, 0, 0, 1]);
    expect(firstStroke(shape)!.paint.kind).toBe('linear');
  });

  it('lo que no existe no se admite: otra forma, un grupo, el grosor de un Fill, un efecto de otro tipo', () => {
    const { shape, wide } = twoStrokes();
    const fill = firstFill(shape)!;
    const dash = createDashEffect();
    addEffect(firstStroke(shape)!, dash);
    expect(supportsPaintProperty(shape, paintProperty('desconocida', 'color'))).toBe(false);
    expect(supportsPaintProperty(shape, paintProperty(fill.id, 'width'))).toBe(false);
    expect(supportsPaintProperty(shape, paintProperty(wide, 'trimEnd', dash.id))).toBe(false);
    expect(supportsPaintProperty(shape, paintProperty(wide, 'dashOffset', dash.id))).toBe(true);
    expect(supportsProperty(createGroup([shape]), paintProperty(wide, 'color'))).toBe(false);
  });

  it('un texto anima el color de sus pinturas pero no tiene efectos', () => {
    const text = createText('Hola');
    addPaint(text, createStrokePaint());
    const effect = createTrimEffect();
    firstFill(text)!.effects.push(effect);
    expect(supportsProperty(text, paintProperty(firstFill(text)!.id, 'color'))).toBe(true);
    expect(supportsProperty(text, paintProperty(firstFill(text)!.id, 'trimEnd', effect.id))).toBe(false);
  });

  it('resolveArtboard aplica las pistas de pintura sin tocar el original', () => {
    const artboard = createArtboard();
    const { shape, wide, thin } = twoStrokes();
    artboard.children.push(shape);
    const animation: Animation = createAnimation('A');
    animation.tracks.push(
      { nodeId: shape.id, property: paintProperty(wide, 'width'), keyframes: [{ id: 'a', frame: 0, value: 10, interpolation: { type: 'linear' } }, { id: 'b', frame: 10, value: 20, interpolation: { type: 'linear' } }] },
      { nodeId: shape.id, property: paintProperty(thin, 'color'), keyframes: [{ id: 'c', frame: 0, value: [1, 1, 0, 1], interpolation: { type: 'linear' } }] },
    );
    const resolved = resolveArtboard(artboard, animation, 5).children[0] as ShapeNode;
    expect(strokesOf(resolved).map((paint) => paint.width)).toEqual([15, 36]);
    expect(strokesOf(resolved)[1].paint).toEqual({ kind: 'solid', color: [1, 1, 0, 1] });
    expect(strokesOf(shape).map((paint) => paint.width)).toEqual([48, 36]);
    expect(strokesOf(shape)[1].paint).toEqual({ kind: 'solid', color: [0.5, 0, 1, 1] });
  });
});

describe('Trim de la forma', () => {
  it('ensureTrimEffects da un Trim identidad a cada pintura y no repite', () => {
    const { shape } = twoStrokes();
    const first = ensureTrimEffects(shape);
    expect(first).toHaveLength(3);
    expect(first.every(({ trim }) => trim.start === 0 && trim.end === 1 && trim.offset === 0)).toBe(true);
    ensureTrimEffects(shape);
    expect(shape.paints.every((paint) => paint.effects.length === 1)).toBe(true);
  });

  it('shapeTrimSource es el primer Trim que aparece en las pinturas y trimProperties da una pista por pintura', () => {
    const { shape } = twoStrokes();
    expect(shapeTrimSource(shape)).toBeNull();
    const [, second] = ensureTrimEffects(shape);
    second.trim.end = 0.4;
    shape.paints[0].effects = [];
    expect(shapeTrimSource(shape)?.trim.end).toBe(0.4);
    expect(trimProperties(shape, 'trimEnd')).toHaveLength(2);
  });
});

describe('pegar keys en otra forma', () => {
  it('remapPaintProperty busca la pintura y el efecto por tipo y ordinal', () => {
    const a = twoStrokes();
    const b = twoStrokes();
    const effectA = createTrimEffect();
    const effectB = createTrimEffect();
    addEffect(strokesOf(a.shape)[1], effectA);
    addEffect(strokesOf(b.shape)[1], effectB);
    expect(remapPaintProperty(a.shape, b.shape, paintProperty(a.thin, 'width'))).toBe(paintProperty(b.thin, 'width'));
    expect(remapPaintProperty(a.shape, b.shape, paintProperty(a.thin, 'trimEnd', effectA.id))).toBe(paintProperty(b.thin, 'trimEnd', effectB.id));
    expect(remapPaintProperty(a.shape, rect(), paintProperty(a.thin, 'width'))).toBeNull();
    expect(remapPaintProperty(a.shape, createGroup(), paintProperty(a.thin, 'width'))).toBeNull();
  });
});

describe('etiquetas, orden y huérfanas', () => {
  it('la etiqueta lleva el nombre de la pintura y el canal', () => {
    const { shape, thin } = twoStrokes();
    strokesOf(shape)[1].name = 'Stroke 2';
    const trim = createTrimEffect();
    addEffect(strokesOf(shape)[1], trim);
    expect(paintPropertyLabel(shape, paintProperty(thin, 'trimEnd', trim.id))).toBe('Stroke 2 · Trim End');
    expect(paintPropertyLabel(shape, paintProperty(thin, 'color'))).toBe('Stroke 2 · Color');
    expect(paintPropertyLabel(shape, 'opacity')).toBeNull();
  });

  it('con varios efectos del mismo tipo en la pintura, el número de orden distingue las pistas', () => {
    const { shape, thin } = twoStrokes();
    const stroke = strokesOf(shape)[1];
    const first = createTrimEffect();
    const dash = createDashEffect();
    const second = createTrimEffect();
    addEffect(stroke, first);
    addEffect(stroke, dash);
    expect(paintPropertyLabel(shape, paintProperty(thin, 'trimEnd', first.id))).toBe('Stroke · Trim End');
    addEffect(stroke, second);
    expect(paintPropertyLabel(shape, paintProperty(thin, 'trimEnd', first.id))).toBe('Stroke · Trim 1 End');
    expect(paintPropertyLabel(shape, paintProperty(thin, 'trimOffset', second.id))).toBe('Stroke · Trim 2 Offset');
    expect(paintPropertyLabel(shape, paintProperty(thin, 'dashOffset', dash.id))).toBe('Stroke · Dash Offset');
  });

  it('qué efectos admite cada pintura: el Dash solo en un Stroke y el texto ninguno', () => {
    const shape = rect();
    const stroke = createStrokePaint();
    expect(effectKindsFor(shape, shape.paints[0])).toEqual(['trim']);
    expect(effectKindsFor(shape, stroke)).toEqual(['trim', 'dash']);
    const text = createText('a');
    expect(effectKindsFor(text, text.paints[0])).toEqual([]);
    expect(paintAcceptsEffect(shape, shape.paints[0], 'dash')).toBe(false);
  });

  it('el orden va por pintura, luego por efecto y canal, y queda entre las propiedades de la capa y las de vértices', () => {
    const { shape, wide, thin } = twoStrokes();
    const order = (property: string) => paintPropertyOrder(shape, property, 7)!;
    expect(order(paintProperty(wide, 'color'))).toBeGreaterThan(6);
    expect(order(paintProperty(wide, 'color'))).toBeLessThan(order(paintProperty(wide, 'width')));
    expect(order(paintProperty(wide, 'width'))).toBeLessThan(order(paintProperty(thin, 'color')));
    expect(order(paintProperty(thin, 'width'))).toBeLessThan(7);
    expect(paintPropertyOrder(shape, 'opacity', 7)).toBeNull();
  });

  it('dropOrphanPaintTracks quita las pistas sin pintura y cuenta cuántas', () => {
    const { shape, wide } = twoStrokes();
    const animation = createAnimation('A');
    animation.tracks.push(track(shape.id, paintProperty(wide, 'color')), track(shape.id, paintProperty('borrada', 'color')), track('no-existe', paintProperty(wide, 'color')), track(shape.id, 'x'));
    expect(dropOrphanPaintTracks([animation], new Map([[shape.id, shape]]))).toBe(2);
    expect(animation.tracks.map((t) => t.property)).toEqual([paintProperty(wide, 'color'), 'x']);
  });
});
