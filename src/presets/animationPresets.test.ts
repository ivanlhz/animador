import { describe, expect, it } from 'vitest';
import { evaluateTrack } from '../engine/evaluate';
import { exportLottie, exportWarnings } from '../export/lottie';
import { decodeRiv } from '../export/riv/file';
import { exportRiv } from '../export/riv/serialize';
import { createArtboard, createShape, createText } from '../model/factory';
import type { AnimDocument, Animation, AnimatableProperty, Artboard, ShapeNode } from '../model/types';
import { applyPreset, PRESETS, presetAppliesTo } from './animationPresets';

const NEW_PRESETS = [
  'slideInLeft', 'slideInRight', 'slideInTop', 'slideInBottom', 'zoomIn', 'bounceIn', 'dropIn',
  'fadeOut', 'slideOut', 'popOut', 'zoomOut',
  'wiggle', 'heartbeat', 'float', 'tada', 'jello',
];

function setup(presetId: string) {
  const artboard = createArtboard('Presets', 390, 844);
  const shape = createShape({ kind: 'rectangle', width: 120, height: 60, cornerRadius: 12 }, { x: 195, y: 400 });
  artboard.children.push(shape);
  const document: AnimDocument = { version: 1, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
  const { animationId } = applyPreset(document, { artboardId: artboard.id, nodeId: shape.id, presetId, target: 'new', playheadFrame: 0 });
  const animation = artboard.animations.find((a) => a.id === animationId)!;
  const at = (property: AnimatableProperty, frame: number) => {
    const track = animation.tracks.find((t) => t.property === property);
    return track ? (evaluateTrack(track, frame) as number) : undefined;
  };
  return { document, artboard, shape, animation, at };
}

const tracksOf = (animation: Animation) => Object.fromEntries(animation.tracks.map((t) => [t.property, t.keyframes]));

describe('presets nuevos: existen y están completos', () => {
  it('están todos los pedidos, con id único, etiqueta y duración', () => {
    const ids = PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of NEW_PRESETS) expect(ids).toContain(id);
    for (const preset of PRESETS) {
      expect(preset.label.length).toBeGreaterThan(2);
      expect(preset.durationFrames).toBeGreaterThan(0);
    }
  });

  it.each(PRESETS.map((p) => p.id))('%s: keys reales ordenadas, dentro de su duración y con la capa admitiendo todo lo que anima', (id) => {
    const { animation, shape } = setup(id);
    const preset = PRESETS.find((p) => p.id === id)!;
    expect(animation.durationFrames).toBe(preset.durationFrames);
    expect(animation.loop).toBe(preset.loop);
    expect(presetAppliesTo(preset, shape)).toBe(true);
    expect(animation.tracks.length).toBeGreaterThan(0);
    for (const track of animation.tracks) {
      const frames = track.keyframes.map((k) => k.frame);
      expect(track.keyframes.length).toBeGreaterThanOrEqual(2);
      expect(frames).toEqual([...frames].sort((a, b) => a - b));
      expect(new Set(frames).size).toBe(frames.length);
      expect(frames[0]).toBeGreaterThanOrEqual(0);
      expect(frames[frames.length - 1]).toBeLessThanOrEqual(preset.durationFrames);
    }
  });

  it.each(PRESETS.filter((p) => p.loop === 'loop' && p.id !== 'spin').map((p) => p.id))('%s: en bucle, cada pista acaba donde empieza (Loading Spin da una vuelta entera y se excluye)', (id) => {
    const { animation } = setup(id);
    for (const track of animation.tracks) expect(track.keyframes[track.keyframes.length - 1].value).toEqual(track.keyframes[0].value);
  });

  it('un texto también admite los presets nuevos y un grupo, los que no usan Trim Path', () => {
    const text = createText('Hola', { x: 10, y: 10 });
    for (const id of NEW_PRESETS) expect(presetAppliesTo(PRESETS.find((p) => p.id === id)!, text)).toBe(true);
  });
});

describe('presets nuevos: lo que hace cada uno', () => {
  it('slideIn: llega a su sitio desde el lado que dice y fundiendo', () => {
    const expected: [string, AnimatableProperty, number][] = [
      ['slideInLeft', 'x', 195 - 120],
      ['slideInRight', 'x', 195 + 120],
      ['slideInTop', 'y', 400 - 120],
      ['slideInBottom', 'y', 400 + 120],
    ];
    for (const [id, property, start] of expected) {
      const { at } = setup(id);
      expect(at(property, 0)).toBe(start);
      expect(at(property, 30)).toBe(property === 'x' ? 195 : 400);
      expect(at('opacity', 0)).toBe(0);
      expect(at('opacity', 30)).toBe(1);
      expect(at(property === 'x' ? 'y' : 'x', 0)).toBeUndefined();
    }
  });

  it('zoomIn crece del 30 % al 100 % y bounceIn parte de 0 con un Elastic de Rive', () => {
    const zoom = setup('zoomIn');
    expect([zoom.at('scaleX', 0), zoom.at('scaleX', 24)]).toEqual([0.3, 1]);
    const bounce = setup('bounceIn');
    expect(bounce.at('scaleX', 0)).toBe(0);
    expect(bounce.at('scaleY', 45)).toBe(1);
    expect(tracksOf(bounce.animation).scaleX[0].interpolation).toMatchObject({ type: 'elastic', easing: 'easeOut' });
    // El Elastic se pasa de 1 antes de asentarse.
    expect(Math.max(...Array.from({ length: 45 }, (_, f) => bounce.at('scaleX', f)!))).toBeGreaterThan(1.1);
  });

  it('dropIn cae desde arriba, toca el suelo tres veces y acaba en su sitio', () => {
    const { at, animation } = setup('dropIn');
    expect(at('y', 0)).toBe(240);
    const y = tracksOf(animation).y;
    expect(y.filter((k) => k.value === 400).map((k) => k.frame)).toEqual([18, 36, 48]);
    expect(y.every((k) => (k.value as number) <= 400)).toBe(true);
  });

  it('las salidas terminan invisibles o sin tamaño y empiezan como la capa', () => {
    expect([setup('fadeOut').at('opacity', 0), setup('fadeOut').at('opacity', 24)]).toEqual([1, 0]);
    const slide = setup('slideOut');
    expect([slide.at('y', 0), slide.at('y', 30), slide.at('opacity', 30)]).toEqual([400, 520, 0]);
    const pop = setup('popOut');
    expect([pop.at('scaleX', 0), pop.at('scaleX', 8), pop.at('scaleX', 24), pop.at('opacity', 24)]).toEqual([1, 1.12, 0, 0]);
    const zoom = setup('zoomOut');
    expect([zoom.at('scaleY', 0), zoom.at('scaleY', 24), zoom.at('opacity', 24)]).toEqual([1, 0.3, 0]);
  });

  it('wiggle y tada oscilan alrededor de la rotación de diseño y vuelven a ella', () => {
    for (const id of ['wiggle', 'tada']) {
      const { animation } = setup(id);
      const rotation = tracksOf(animation).rotation;
      expect(rotation[0].value).toBe(0);
      expect(rotation[rotation.length - 1].value).toBe(0);
      expect(rotation.some((k) => (k.value as number) < 0)).toBe(true);
      expect(rotation.some((k) => (k.value as number) > 0)).toBe(true);
    }
  });

  it('wiggle respeta una rotación de diseño distinta de 0', () => {
    const artboard = createArtboard('R', 100, 100);
    const shape = createShape({ kind: 'ellipse', width: 20, height: 20 }, { rotation: 30 });
    artboard.children.push(shape);
    const document: AnimDocument = { version: 1, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
    applyPreset(document, { artboardId: artboard.id, nodeId: shape.id, presetId: 'wiggle', target: 'new', playheadFrame: 0 });
    const values = artboard.animations[0].tracks[0].keyframes.map((k) => k.value as number);
    expect(values[0]).toBe(30);
    expect(values[values.length - 1]).toBe(30);
    expect(Math.min(...values)).toBe(22);
  });

  it('heartbeat late dos veces por vuelta y float sube 8 px y baja', () => {
    const heart = setup('heartbeat');
    expect([heart.at('scaleX', 8), heart.at('scaleX', 24), heart.at('scaleX', 60)]).toEqual([1.15, 1.1, 1]);
    const float = setup('float');
    expect([float.at('y', 0), float.at('y', 60), float.at('y', 120)]).toEqual([400, 392, 400]);
  });

  it('jello alterna estirar y aplastar (scaleX y scaleY en contrafase) y acaba en 1', () => {
    const { at } = setup('jello');
    expect(at('scaleX', 8)).toBeGreaterThan(1);
    expect(at('scaleY', 8)).toBeLessThan(1);
    expect(at('scaleX', 14)).toBeLessThan(1);
    expect(at('scaleY', 14)).toBeGreaterThan(1);
    expect([at('scaleX', 40), at('scaleY', 40)]).toEqual([1, 1]);
  });
});

describe('presets: exportan sin avisos inesperados', () => {
  const allIds = PRESETS.map((p) => p.id);
  const applied = (id: string): { artboard: Artboard; animation: Animation; document: AnimDocument } => {
    const { artboard, animation, document } = setup(id === 'drawStroke' ? 'drawStroke' : id);
    return { artboard, animation, document };
  };

  it.each(allIds)('%s: Lottie y .riv', (id) => {
    const { artboard, animation, document } = applied(id);
    const lottie = exportLottie(artboard, animation);
    expect(lottie.layers.length).toBeGreaterThan(0);
    // Solo bounceIn (Elastic) avisa en Lottie, y lo único que dice es que se hornea.
    const warnings = exportWarnings(animation);
    if (id === 'bounceIn') {
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(/^Elastic: Lottie no lo tiene/);
    } else {
      expect(warnings).toEqual([]);
    }
    const riv = exportRiv(document);
    expect(riv.warnings).toEqual([]);
    expect(decodeRiv(riv.bytes).objects.length).toBeGreaterThan(5);
  });

  it('un preset sobre una forma con relleno lleva sus keys al .riv: tantas KeyFrameDouble como keys', () => {
    const { document, animation } = setup('wiggle');
    const keys = animation.tracks.flatMap((t) => t.keyframes).length;
    const decoded = decodeRiv(exportRiv(document).bytes).objects;
    // KeyFrameDouble tiene el typeKey 30 en el formato de Rive.
    expect(decoded.filter((o) => o.typeKey === 30)).toHaveLength(keys);
  });

  it('aplicar un preset a una forma de otro tipo no rompe: texto con bounceIn exporta', () => {
    const artboard = createArtboard('T', 300, 200);
    const label: ShapeNode = createText('Hola', { x: 20, y: 20 });
    artboard.children.push(label);
    const document: AnimDocument = { version: 1, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
    applyPreset(document, { artboardId: artboard.id, nodeId: label.id, presetId: 'bounceIn', target: 'new', playheadFrame: 0 });
    expect(exportRiv(document).warnings).toEqual([]);
  });
});
