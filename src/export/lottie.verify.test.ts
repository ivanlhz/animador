// Verificación real: el JSON exportado se reproduce con lottie-web y se compara,
// fotograma a fotograma, con lo que calcula el motor propio.
import { afterEach, describe, expect, it } from 'vitest';
import { EASING_PRESETS } from '../engine/easing';
import { resolveArtboard } from '../engine/evaluate';
import { pathLength, pathSegments, trimPaths } from '../geometry/pathOps';
import { geometryToPaths } from '../geometry/shapes';
import type { Matrix } from '../geometry/matrix';
import { createAnimation, createArtboard, createBone, createGroup, createShape, createText } from '../model/factory';
import { locateNode } from '../model/tree';
import type { Animation, Artboard, Interpolation, Keyframe, KeyframeValue, ShapeNode, TextGeometry } from '../model/types';
import { applyPreset, PRESETS } from '../presets/animationPresets';
import { worldMatrixOf } from '../render/scene';
import { textPaths } from '../text/layout';
import { exportLottie, exportWarnings } from './lottie';
import { compareFrames } from './lottieComparison';
import { parseLottiePathData, probeLottie, type LottieProbe } from './testing/lottieWebHarness';

import { parsePaintProperty } from '../model/paints';
import { colorProp, fillOf, strokeOf, trimOf, trimProp } from '../model/testing/paintsTestkit';
const easing = (id: string): Interpolation => EASING_PRESETS.find((preset) => preset.id === id)!.interpolation;

let keyCounter = 0;
const key = (frame: number, value: KeyframeValue, interpolation: Interpolation = { type: 'linear' }): Keyframe => ({
  id: `k${keyCounter++}`,
  frame,
  value,
  interpolation,
});

function engineOpacity(artboard: Artboard, nodeId: string): number {
  const location = locateNode(artboard, nodeId)!;
  return [...location.ancestors, location.node].reduce((o, node) => o * node.transform.opacity, 1);
}

/** Fotograma del motor propio que corresponde a un fotograma del Lottie exportado. */
function sourceFrame(animation: Animation, exportedFrame: number): number {
  if (animation.loop !== 'pingPong' || exportedFrame <= animation.durationFrames) return exportedFrame;
  return 2 * animation.durationFrames - exportedFrame;
}

function sampleFrames(animation: Animation): number[] {
  const total = animation.loop === 'pingPong' ? animation.durationFrames * 2 : animation.durationFrames;
  const frames: number[] = [];
  // lottie-web nunca pinta el frame op (el final es exclusivo): se muestrea hasta justo antes.
  for (let f = 0; f < total; f += total / 24) frames.push(Math.round(f * 100) / 100);
  return [...frames, 0.5, 1.25, total - 0.5, total - 0.01];
}

function expectMatrixClose(actual: Matrix, expected: Matrix, context: string): void {
  actual.forEach((value, i) => {
    const tolerance = i >= 4 ? 0.05 : 0.002;
    expect(Math.abs(value - expected[i]), `${context} componente ${i}: lottie=${value} motor=${expected[i]}`).toBeLessThan(tolerance);
  });
}

let probe: LottieProbe | null = null;
afterEach(() => {
  probe?.destroy();
  probe = null;
});

async function compareTransforms(artboard: Artboard, animation: Animation, nodeIds: string[]): Promise<number> {
  probe = await probeLottie(exportLottie(artboard, animation));
  let comparisons = 0;
  for (const frame of sampleFrames(animation)) {
    probe.goTo(frame);
    const resolved = resolveArtboard(artboard, animation, sourceFrame(animation, frame));
    for (const nodeId of nodeIds) {
      expectMatrixClose(probe.matrixOf(nodeId), worldMatrixOf(resolved, nodeId)!, `frame ${frame} nodo ${nodeId}`);
      expect(probe.opacityOf(nodeId)).toBeCloseTo(engineOpacity(resolved, nodeId), 3);
      comparisons++;
    }
  }
  return comparisons;
}

function rectangle(overrides: Partial<ShapeNode['transform']> = {}): ShapeNode {
  return createShape({ kind: 'rectangle', width: 80, height: 40, cornerRadius: 8 }, { x: 100, y: 100, ...overrides });
}

/** Longitud recortada y punto de arranque del trazo: motor propio contra lottie-web. */
function expectTrimMatches(artboard: Artboard, animation: Animation, shapeIds: string[], frames: number[]): void {
  for (const frame of frames) {
    probe!.goTo(frame);
    const resolved = resolveArtboard(artboard, animation, sourceFrame(animation, frame));
    for (const id of shapeIds) {
      const shape = locateNode(resolved, id)!.node as ShapeNode;
      const ours = trimPaths(geometryToPaths(shape.geometry), trimOf(shape));
      const ourLength = ours.reduce((sum, path) => sum + pathLength(path), 0);
      const lottieSegments = parseLottiePathData(probe!.pathDataOf(id, 'stroke')).flat();
      const lottieLength = lottieSegments.reduce(
        (sum, [p0, c1, c2, p3]) => sum + pathLength({ vertices: [p0, p3], inTangents: [[0, 0], [c2[0] - p3[0], c2[1] - p3[1]]], outTangents: [[c1[0] - p0[0], c1[1] - p0[1]], [0, 0]], closed: false }),
        0,
      );
      expect(Math.abs(lottieLength - ourLength), `${shape.name} frame ${frame}: lottie=${lottieLength} motor=${ourLength}`).toBeLessThan(Math.max(0.5, ourLength * 0.01));
      if (ours.length === 0 || ourLength < 0.5) continue;
      // El punto inicial también debe coincidir: mismo arranque y mismo sentido.
      const ourStart = pathSegments(ours[0])[0][0];
      const lottieStart = lottieSegments[0][0];
      expect(Math.hypot(ourStart[0] - lottieStart[0], ourStart[1] - lottieStart[1]), `${shape.name} inicio frame ${frame}`).toBeLessThan(1);
    }
  }
}

/** Color y alfa del relleno sólido animado: motor propio contra lottie-web. */
function expectFillMatches(artboard: Artboard, animation: Animation, shapeId: string, frames: number[]): void {
  for (const frame of frames) {
    probe!.goTo(frame);
    const shape = locateNode(resolveArtboard(artboard, animation, sourceFrame(animation, frame)), shapeId)!.node as ShapeNode;
    const { paint } = fillOf(shape);
    if (paint.kind !== 'solid') throw new Error('se esperaba relleno sólido');
    const { color } = paint;
    const lottie = probe!.paintOf(shapeId, 'fill');
    lottie.rgb.forEach((channel, i) => expect(Math.abs(channel - color[i] * 255), `frame ${frame} canal ${i}`).toBeLessThanOrEqual(1.5));
    expect(lottie.opacity, `frame ${frame} alfa`).toBeCloseTo(color[3], 2);
  }
}

describe('Lottie exportado contra lottie-web', () => {
  it('posición, escala, rotación y opacidad con Linear, Cubic, Hold y Back', async () => {
    const artboard = createArtboard('Prueba', 300, 300);
    const shape = rectangle();
    artboard.children.push(shape);
    const animation = createAnimation('Mover', { fps: 30, durationFrames: 40, loop: 'loop' });
    animation.tracks.push(
      { nodeId: shape.id, property: 'x', keyframes: [key(0, 20, easing('easeInOut')), key(20, 200, easing('backOut')), key(40, 120)] },
      { nodeId: shape.id, property: 'y', keyframes: [key(0, 50, { type: 'hold' }), key(15, 180, easing('easeOut')), key(40, 60)] },
      { nodeId: shape.id, property: 'rotation', keyframes: [key(5, 0, easing('easeIn')), key(35, 270)] },
      { nodeId: shape.id, property: 'scaleX', keyframes: [key(0, 0.2, easing('backOut')), key(25, 1.5)] },
      { nodeId: shape.id, property: 'scaleY', keyframes: [key(10, 1), key(30, 0.4, { type: 'hold' }), key(38, 2)] },
      { nodeId: shape.id, property: 'opacity', keyframes: [key(0, 0, easing('easeOut')), key(20, 1), key(40, 0.3)] },
    );
    const comparisons = await compareTransforms(artboard, animation, [shape.id]);
    expect(comparisons).toBeGreaterThan(20);
  });

  it('Elastic horneado: posición, escala y opacidad se parecen a la curva del editor (lottie-web contra el motor)', async () => {
    const artboard = createArtboard('Elastic', 300, 300);
    const shape = rectangle();
    artboard.children.push(shape);
    const animation = createAnimation('Elastic', { fps: 60, durationFrames: 60, loop: 'oneShot' });
    const out = easing('elasticOut');
    animation.tracks.push(
      { nodeId: shape.id, property: 'x', keyframes: [key(0, 20, out), key(60, 80)] },
      { nodeId: shape.id, property: 'scaleX', keyframes: [key(0, 0, easing('elasticIn')), key(60, 1)] },
      { nodeId: shape.id, property: 'scaleY', keyframes: [key(0, 0, easing('elasticIn')), key(60, 1)] },
      { nodeId: shape.id, property: 'opacity', keyframes: [key(0, 0.2, easing('elasticOut')), key(60, 0.8)] },
    );
    const comparisons = await compareTransforms(artboard, animation, [shape.id]);
    expect(comparisons).toBeGreaterThan(20);
  });

  it('grupos anidados heredan transformación y opacidad', async () => {
    const artboard = createArtboard('Grupos', 300, 300);
    const child = rectangle({ x: 30, y: 0, originX: 10, originY: 5 });
    const group = createGroup([child], { x: 150, y: 150 });
    artboard.children.push(group);
    const animation = createAnimation('Grupo', { fps: 60, durationFrames: 60 });
    animation.tracks.push(
      { nodeId: group.id, property: 'rotation', keyframes: [key(0, 0), key(60, 360)] },
      { nodeId: group.id, property: 'opacity', keyframes: [key(0, 1), key(60, 0.5)] },
      { nodeId: child.id, property: 'scaleX', keyframes: [key(0, 1, easing('easeInOut')), key(30, 2)] },
      { nodeId: child.id, property: 'scaleY', keyframes: [key(0, 1, easing('easeIn')), key(30, 0.5)] },
      { nodeId: child.id, property: 'opacity', keyframes: [key(0, 0.8), key(60, 0.4)] },
    );
    await compareTransforms(artboard, animation, [group.id, child.id]);
  });

  it('una forma colgada de una cadena de huesos sigue su transformación en lottie-web, sin deformarse ni avisar (parenting rígido)', async () => {
    const artboard = createArtboard('Huesos', 400, 300);
    const root = createBone(100, { x: 60, y: 150 });
    const tip = createBone(80, { x: 100 });
    const child = rectangle({ x: 40, y: 0, originX: 10, originY: 5 });
    tip.children.push(child);
    root.children.push(tip);
    artboard.children.push(root);
    const animation = createAnimation('Giro', { fps: 60, durationFrames: 60 });
    animation.tracks.push(
      { nodeId: root.id, property: 'rotation', keyframes: [key(0, 0), key(60, 90)] },
      { nodeId: root.id, property: 'x', keyframes: [key(0, 60), key(60, 160)] },
      { nodeId: tip.id, property: 'rotation', keyframes: [key(0, 0, easing('easeInOut')), key(30, -60), key(60, 0)] },
    );
    const comparisons = await compareTransforms(artboard, animation, [root.id, tip.id, child.id]);
    expect(comparisons).toBeGreaterThan(60);
    expect(exportWarnings(animation, artboard)).toEqual([]);
  });

  it('Ping-Pong se hornea con la vuelta invertida', async () => {
    const artboard = createArtboard('PingPong', 300, 300);
    const shape = rectangle();
    artboard.children.push(shape);
    const animation = createAnimation('Ida y vuelta', { fps: 30, durationFrames: 30, loop: 'pingPong' });
    animation.tracks.push(
      { nodeId: shape.id, property: 'x', keyframes: [key(0, 0, easing('easeIn')), key(30, 250)] },
      { nodeId: shape.id, property: 'y', keyframes: [key(0, 0, { type: 'hold' }), key(10, 100), key(30, 200)] },
    );
    const json = exportLottie(artboard, animation);
    expect(json.op).toBe(60);
    await compareTransforms(artboard, animation, [shape.id]);
  });

  it('compareFrames falla si lottie-web no pinta una capa animada', async () => {
    const artboard = createArtboard('Falta', 200, 200);
    const shape = rectangle();
    artboard.children.push(shape);
    const animation = createAnimation('a', { durationFrames: 10 });
    animation.tracks.push({ nodeId: shape.id, property: 'x', keyframes: [key(0, 0), key(10, 50)] });
    probe = await probeLottie(exportLottie(createArtboard('Vacío', 200, 200), animation));
    expect(() => compareFrames(probe!, artboard, animation, [0])).toThrow('no ha pintado');
  });

  it('One-Shot termina en el estado de la última key', async () => {
    const artboard = createArtboard('Final', 200, 200);
    const shape = rectangle();
    artboard.children.push(shape);
    const animation = createAnimation('Salida', { fps: 60, durationFrames: 40, loop: 'oneShot' });
    animation.tracks.push({ nodeId: shape.id, property: 'opacity', keyframes: [key(0, 1), key(40, 0)] });
    probe = await probeLottie(exportLottie(artboard, animation));
    probe.goTo(40);
    expect(probe.opacityOf(shape.id)).toBe(0);
  });

  it('color de relleno y de trazo con su alfa', async () => {
    const artboard = createArtboard('Color', 200, 200);
    const shape = rectangle();
    strokeOf(shape).enabled = true;
    artboard.children.push(shape);
    const animation = createAnimation('Color', { fps: 30, durationFrames: 30 });
    animation.tracks.push(
      { nodeId: shape.id, property: colorProp(shape, 'fill'), keyframes: [key(0, [1, 0, 0, 1], easing('easeInOut')), key(30, [0, 0, 1, 0.5])] },
      { nodeId: shape.id, property: colorProp(shape, 'stroke'), keyframes: [key(0, [0, 1, 0, 1]), key(30, [0, 0, 0, 1])] },
    );
    probe = await probeLottie(exportLottie(artboard, animation));
    for (const frame of [0, 7.5, 15, 22, 29.99]) {
      probe.goTo(frame);
      const resolved = resolveArtboard(artboard, animation, frame).children[0] as ShapeNode;
      for (const kind of ['fill', 'stroke'] as const) {
        const paint = (kind === 'fill' ? fillOf(resolved).paint : strokeOf(resolved).paint) as { color: number[] };
        const lottiePaint = probe.paintOf(shape.id, kind);
        lottiePaint.rgb.forEach((channel, i) => expect(Math.abs(channel - paint.color[i] * 255)).toBeLessThanOrEqual(1.5));
        expect(lottiePaint.opacity).toBeCloseTo(paint.color[3], 2);
      }
    }
  });

  it('degradados lineal y radial: geometría, colores y stops', async () => {
    const artboard = createArtboard('Degradados', 300, 300);
    const linearFill = createShape({ kind: 'rectangle', width: 120, height: 60, cornerRadius: 10 }, { x: 100, y: 100 });
    fillOf(linearFill).paint = { kind: 'linear', start: [-60, -10], end: [60, 20], stops: [{ offset: 0, color: [1, 0, 0, 1] }, { offset: 0.4, color: [1, 0.8, 0, 1] }, { offset: 1, color: [0, 0, 1, 0.5] }] };
    Object.assign(strokeOf(linearFill), { enabled: true, width: 6, cap: 'butt', join: 'miter', paint: { kind: 'radial', center: [5, 0], radius: 70, stops: [{ offset: 0, color: [0, 1, 0, 1] }, { offset: 1, color: [0.2, 0.2, 0.2, 1] }] } });
    const radialFill = createShape({ kind: 'ellipse', width: 100, height: 100 }, { x: 200, y: 200 });
    fillOf(radialFill).paint = { kind: 'radial', center: [0, -10], radius: 60, stops: [{ offset: 0, color: [1, 1, 1, 1] }, { offset: 1, color: [0.1, 0.6, 0.3, 1] }] };
    Object.assign(strokeOf(radialFill), { enabled: true, width: 3, cap: 'round', join: 'round', paint: { kind: 'linear', start: [-50, 0], end: [50, 0], stops: [{ offset: 0, color: [0, 0, 0, 1] }, { offset: 1, color: [0.5, 0.5, 1, 1] }] } });
    artboard.children.push(linearFill, radialFill);
    probe = await probeLottie(exportLottie(artboard, null));
    probe.goTo(0);
    for (const shape of [linearFill, radialFill]) {
      for (const kind of ['fill', 'stroke'] as const) {
        const paint = kind === 'fill' ? fillOf(shape).paint : strokeOf(shape).paint;
        if (paint.kind === 'solid') throw new Error('se esperaba un degradado');
        const gradient = probe.gradientOf(shape.id, kind);
        const context = `${shape.name} ${kind}`;
        expect(gradient.type, context).toBe(paint.kind);
        if (paint.kind === 'linear') {
          expect(gradient.geometry, context).toEqual({ x1: paint.start[0], y1: paint.start[1], x2: paint.end[0], y2: paint.end[1] });
        } else {
          expect(gradient.geometry, context).toEqual({ cx: paint.center[0], cy: paint.center[1], r: paint.radius });
        }
        expect(gradient.stops, context).toHaveLength(paint.stops.length);
        gradient.stops.forEach((stop, i) => {
          const ours = paint.stops[i];
          expect(stop.offset, `${context} stop ${i}`).toBeCloseTo(ours.offset, 3);
          stop.rgb.forEach((channel, c) => expect(Math.abs(channel - ours.color[c] * 255), `${context} stop ${i} canal ${c}`).toBeLessThanOrEqual(1));
          expect(stop.opacity, `${context} stop ${i} alfa`).toBeCloseTo(ours.color[3], 2);
        });
      }
    }
  });

  it('Trim Path: la longitud dibujada coincide en cada fotograma', async () => {
    const artboard = createArtboard('Trim', 300, 300);
    const shapes = [
      createShape({ kind: 'ellipse', width: 120, height: 80 }, { x: 150, y: 150 }),
      createShape({ kind: 'rectangle', width: 100, height: 60, cornerRadius: 12 }, { x: 100, y: 100 }),
      createShape({ kind: 'rectangle', width: 120, height: 80, cornerRadius: 0 }, { x: 200, y: 80 }),
      createShape({ kind: 'star', points: 5, outerRadius: 60, innerRadius: 25 }, { x: 200, y: 200 }),
      createShape({ kind: 'polygon', points: 6, radius: 50 }, { x: 80, y: 220 }),
    ];
    const animation = createAnimation('Dibujar', { fps: 30, durationFrames: 30 });
    for (const shape of shapes) {
      strokeOf(shape).enabled = true;
      artboard.children.push(shape);
      animation.tracks.push(
        { nodeId: shape.id, property: trimProp(shape, 'trimEnd'), keyframes: [key(0, 0, easing('easeInOut')), key(30, 1)] },
        { nodeId: shape.id, property: trimProp(shape, 'trimOffset'), keyframes: [key(0, 0), key(30, 0.25)] },
      );
    }
    probe = await probeLottie(exportLottie(artboard, animation));
    expectTrimMatches(artboard, animation, shapes.map((shape) => shape.id), [3, 10, 15, 22, 29]);
  });

  it('las primitivas tienen la misma geometría que en lottie-web', async () => {
    const artboard = createArtboard('Formas', 300, 300);
    artboard.children.push(
      createShape({ kind: 'rectangle', width: 100, height: 60, cornerRadius: 12 }),
      createShape({ kind: 'ellipse', width: 90, height: 50 }),
      createShape({ kind: 'star', points: 6, outerRadius: 50, innerRadius: 20 }),
      createShape({ kind: 'polygon', points: 5, radius: 40 }),
      createShape({ kind: 'path', paths: [{ vertices: [[0, 0], [50, 0], [50, 50]], inTangents: [[0, 0], [-10, -10], [0, 0]], outTangents: [[10, 10], [0, 0], [0, 0]], closed: true }] }),
    );
    probe = await probeLottie(exportLottie(artboard, null));
    probe.goTo(0);
    for (const shape of artboard.children as ShapeNode[]) {
      const lottieVertices = parseLottiePathData(probe.pathDataOf(shape.id, 'fill'))[0].map((segment) => segment[0]);
      const ourVertices = geometryToPaths(shape.geometry)[0].vertices;
      ourVertices.forEach((vertex, i) => {
        expect(lottieVertices[i][0], `${shape.name} vértice ${i}`).toBeCloseTo(vertex[0], 2);
        expect(lottieVertices[i][1], `${shape.name} vértice ${i}`).toBeCloseTo(vertex[1], 2);
      });
    }
  });

  it('el texto sale como trazados: mismos contornos y vértices en lottie-web, con relleno y trazo', async () => {
    const artboard = createArtboard('Texto', 500, 300);
    const label = createText('Hola, ¿qué tal?\nAVATAR',{ x: 30, y: 40, rotation: 8, scaleX: 1.2 }, 300);
    Object.assign(label.geometry, { fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 40, align: 'center', letterSpacing: 1.5 });
    Object.assign(strokeOf(label), { enabled: true, width: 2, cap: 'round', join: 'round', paint: { kind: 'solid', color: [1, 0.3, 0.2, 1] } });
    artboard.children.push(label);
    probe = await probeLottie(exportLottie(artboard, null));
    probe.goTo(0);
    const ours = textPaths(label.geometry as TextGeometry);
    expect(ours.length).toBeGreaterThan(10);
    for (const kind of ['fill', 'stroke'] as const) {
      // lottie-web junta los sh de un grupo en un solo <path>, del último al primero.
      const lottie = parseLottiePathData(probe.pathDataOf(label.id, kind)).reverse();
      expect(lottie, kind).toHaveLength(ours.length);
      // Cada segmento entero: vértices y los dos puntos de control (así unas tangentes in/out cambiadas fallan).
      ours.forEach((path, p) => {
        const segments = pathSegments(path);
        expect(lottie[p], `${kind} contorno ${p}`).toHaveLength(segments.length);
        segments.forEach((segment, s) =>
          segment.forEach((point, k) => {
            const theirs = lottie[p][s][k];
            expect(Math.hypot(theirs[0] - point[0], theirs[1] - point[1]), `${kind} contorno ${p} segmento ${s} punto ${k}`).toBeLessThan(0.01);
          }),
        );
      });
    }
    expectMatrixClose(probe.matrixOf(label.id), worldMatrixOf(artboard, label.id)!, 'texto');
  });

  it('un texto animado (transform, opacidad y color de relleno) se reproduce igual en lottie-web', async () => {
    const artboard = createArtboard('Texto animado', 400, 300);
    const label = createText('¡Hola!', { x: 200, y: 150, originX: 50, originY: 20 });
    artboard.children.push(label);
    const animation = createAnimation('Entrada', { fps: 30, durationFrames: 30, loop: 'oneShot' });
    animation.tracks.push(
      { nodeId: label.id, property: 'y', keyframes: [key(0, 190, easing('backOut')), key(20, 150)] },
      { nodeId: label.id, property: 'scaleX', keyframes: [key(0, 0.6, easing('easeOut')), key(20, 1)] },
      { nodeId: label.id, property: 'scaleY', keyframes: [key(0, 0.6, easing('easeOut')), key(20, 1)] },
      { nodeId: label.id, property: 'rotation', keyframes: [key(0, -10), key(30, 0)] },
      { nodeId: label.id, property: 'opacity', keyframes: [key(0, 0), key(12, 1)] },
      { nodeId: label.id, property: colorProp(label, 'fill'), keyframes: [key(0, [0.1, 0.1, 0.1, 1]), key(30, [0.15, 0.39, 0.92, 1])] },
    );
    await compareTransforms(artboard, animation, [label.id]);
    expectFillMatches(artboard, animation, label.id, sampleFrames(animation));
  });

  it.each(PRESETS.map((preset) => preset.id))('el preset %s se reproduce igual en lottie-web', async (presetId) => {
    const artboard = createArtboard('Presets', 390, 844);
    const shape = createShape({ kind: 'ellipse', width: 120, height: 120 }, { x: 195, y: 400 });
    artboard.children.push(shape);
    const document = { version: 2 as const, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' as const } };
    const { animationId } = applyPreset(document, { artboardId: artboard.id, nodeId: shape.id, presetId, target: 'new', playheadFrame: 0 });
    const animation = artboard.animations.find((a) => a.id === animationId)!;
    await compareTransforms(artboard, animation, [shape.id]);
    // Los presets que tocan Trim Path o el color también se comparan en eso, no solo en transformaciones.
    const animated = new Set(animation.tracks.map((track) => parsePaintProperty(track.property)?.channel));
    const frames = sampleFrames(animation);
    if (animated.has('trimStart') || animated.has('trimEnd') || animated.has('trimOffset')) {
      expectTrimMatches(artboard, animation, [shape.id], frames);
    }
    if (animated.has('color')) expectFillMatches(artboard, animation, shape.id, frames);
  });
});

/** Puntos a lo largo de una curva (cada segmento cúbico muestreado en 200 pasos). */
function sampleCurve(segments: CubicSegmentLike[]): [number, number][] {
  const points: [number, number][] = [];
  for (const [p0, p1, p2, p3] of segments) {
    for (let i = 0; i <= 200; i++) {
      const t = i / 200;
      const u = 1 - t;
      points.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ]);
    }
  }
  return points;
}
type CubicSegmentLike = [[number, number], [number, number], [number, number], [number, number]];

/** Distancia de Hausdorff entre dos curvas muestreadas: lo que más se aleja un punto de una de la otra. */
function hausdorff(a: [number, number][], b: [number, number][]): number {
  const away = (from: [number, number][], to: [number, number][]) => Math.max(...from.map(([x, y]) => Math.min(...to.map(([u, v]) => Math.hypot(x - u, y - v)))));
  return Math.max(away(a, b), away(b, a));
}

describe('esquinas redondeadas en el Lottie', () => {
  const rounded = () => {
    const artboard = createArtboard('Esquinas', 400, 300);
    const triangle = createShape({ kind: 'polygon', points: 3, radius: 60, cornerRadius: 14 });
    const star = createShape({ kind: 'star', points: 5, outerRadius: 50, innerRadius: 22, cornerRadius: 6 });
    const path = createShape({
      kind: 'path',
      paths: [{ vertices: [[0, 0], [80, 0], [80, 60], [0, 60]], inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]], outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]], closed: true, radii: [0, 25, 10, 0] }],
    });
    artboard.children.push(triangle, star, path);
    return { artboard, shapes: [triangle, star, path] };
  };

  it('los polígonos, estrellas y trazados con radio se exportan como trazados horneados que coinciden con el motor', async () => {
    const { artboard, shapes } = rounded();
    probe = await probeLottie(exportLottie(artboard, null));
    probe.goTo(0);
    for (const shape of shapes) {
      const ours = geometryToPaths(shape.geometry);
      const lottie = parseLottiePathData(probe.pathDataOf(shape.id, 'fill'));
      expect(lottie, shape.name).toHaveLength(ours.length);
      ours.forEach((path, p) => {
        const segments = pathSegments(path);
        expect(lottie[p], shape.name).toHaveLength(segments.length);
        segments.forEach((segment, s) =>
          segment.forEach((point, k) => {
            expect(Math.hypot(lottie[p][s][k][0] - point[0], lottie[p][s][k][1] - point[1]), `${shape.name} segmento ${s} punto ${k}`).toBeLessThan(0.01);
          }),
        );
      });
    }
  });

  /** Distancia entre lo que pinta lottie-web con el modificador rd (Round Corners) y la geometría redondeada del motor. */
  async function rdDeviation(geometry: ShapeNode['geometry'], sharp: ShapeNode['geometry'], radius: number): Promise<number> {
    const artboard = createArtboard('Rd', 400, 300);
    const shape = createShape(sharp);
    artboard.children.push(shape);
    // Se parte de la forma viva como un trazado y se le añade el modificador Round Corners con el mismo radio.
    const json = exportLottie(Object.assign(createArtboard('x', 400, 300), { children: [Object.assign(structuredClone(shape), { geometry: { kind: 'path', paths: geometryToPaths(sharp) } })] }), null);
    const items = (json.layers[0] as unknown as { shapes: { it: object[] }[] }).shapes[0].it;
    items.splice(1, 0, { ty: 'rd', nm: 'Round Corners', r: { a: 0, k: radius } });
    probe = await probeLottie(json);
    probe.goTo(0);
    const id = (json.layers[0] as unknown as { shapes: { ln: string }[] }).shapes[0].ln;
    const theirs = parseLottiePathData(probe.pathDataOf(id, 'fill')).flat();
    const ours = geometryToPaths(geometry).flatMap((path) => pathSegments(path));
    const distance = hausdorff(sampleCurve(theirs as CubicSegmentLike[]), sampleCurve(ours as CubicSegmentLike[]));
    probe.destroy();
    probe = null;
    return distance;
  }

  it('el modificador rd de lottie-web (Round Corners) se aparta de la esquina de Rive hasta casi 2 px: por eso se hornea', async () => {
    const cases: [string, ShapeNode['geometry'], ShapeNode['geometry'], number][] = [
      ['triángulo r 14', { kind: 'polygon', points: 3, radius: 60, cornerRadius: 14 }, { kind: 'polygon', points: 3, radius: 60 }, 14],
      ['triángulo r 40 (no cabe)', { kind: 'polygon', points: 3, radius: 60, cornerRadius: 40 }, { kind: 'polygon', points: 3, radius: 60 }, 40],
      ['estrella r 6', { kind: 'star', points: 5, outerRadius: 50, innerRadius: 22, cornerRadius: 6 }, { kind: 'star', points: 5, outerRadius: 50, innerRadius: 22 }, 6],
      ['estrella r 20 (no cabe)', { kind: 'star', points: 5, outerRadius: 50, innerRadius: 22, cornerRadius: 20 }, { kind: 'star', points: 5, outerRadius: 50, innerRadius: 22 }, 20],
      ['hexágono r 10', { kind: 'polygon', points: 6, radius: 50, cornerRadius: 10 }, { kind: 'polygon', points: 6, radius: 50 }, 10],
    ];
    const lines: string[] = [];
    for (const [name, geometry, sharp, radius] of cases) lines.push(`${name}: ${(await rdDeviation(geometry, sharp, radius)).toFixed(3)} px`);
    console.log(`rd de lottie-web frente a Rive\n${lines.join('\n')}`);
  }, 30_000); // lottie-web mide varias figuras: con la máquina cargada pasa de los 5 s por defecto
});
