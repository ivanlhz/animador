// Vértices animados en Lottie (F76): el JSON exportado se reproduce con lottie-web y su trazado se compara, fotograma a
// fotograma, con el que calcula el motor.
import { afterEach, describe, expect, it } from 'vitest';
import { resolveArtboard } from '../engine/evaluate';
import { pathSegments } from '../geometry/pathOps';
import { geometryToPaths } from '../geometry/shapes';
import { createAnimation, createArtboard, createId, createShape } from '../model/factory';
import { upsertKeyframe } from '../model/keyframes';
import type { Animation, Artboard, Interpolation, ShapeNode, Vec2 } from '../model/types';
import { exportLottie, exportWarnings } from './lottie';
import { planShapeSegments } from './lottieShape';
import { parseLottiePathData, probeLottie, type LottieProbe } from './testing/lottieWebHarness';

import { fillOf } from '../model/testing/paintsTestkit';
const zero: Vec2 = [0, 0];
const EASE: Interpolation = { type: 'cubic', x1: 0.42, y1: 0, x2: 0.58, y2: 1 };

function scene(loop: Animation['loop'] = 'loop', radii?: number[]) {
  const shape: ShapeNode = createShape({
    kind: 'path',
    paths: [{ vertices: [[-60, 0], [0, -50], [60, 0], [0, 50]], inTangents: [zero, [-25, 0], zero, [25, 0]], outTangents: [zero, [25, 0], zero, [-25, 0]], closed: true, radii }],
  }, { x: 100, y: 100 });
  fillOf(shape).enabled = true;
  const artboard = createArtboard('A', 300, 200);
  artboard.children.push(shape);
  const animation = createAnimation('Anim', { durationFrames: 60, loop });
  artboard.animations.push(animation);
  const key = (property: string, frame: number, value: number, interpolation: Interpolation = { type: 'linear' }) =>
    upsertKeyframe(animation, shape.id, property as never, { id: createId('key'), frame, value, interpolation });
  return { artboard, shape, animation, key };
}

let probe: LottieProbe | null = null;
afterEach(() => {
  probe?.destroy();
  probe = null;
});

/** Mayor distancia entre un punto del trazado de lottie-web y el del motor, en los fotogramas dados. */
async function worstError(artboard: Artboard, animation: Animation, shape: ShapeNode, frames: number[]): Promise<number> {
  probe = await probeLottie(exportLottie(artboard, animation));
  let worst = 0;
  for (const frame of frames) {
    probe.goTo(frame);
    const engineFrame = animation.loop === 'pingPong' && frame > animation.durationFrames ? 2 * animation.durationFrames - frame : frame;
    const posed = resolveArtboard(artboard, animation, engineFrame).children[0] as ShapeNode;
    const ours = geometryToPaths(posed.geometry).flatMap((path) => pathSegments(path));
    const theirs = parseLottiePathData(probe.pathDataOf(shape.id, 'fill')).flat();
    expect(theirs.length, `frame ${frame}`).toBe(ours.length);
    ours.forEach((segment, i) => segment.forEach((point, j) => (worst = Math.max(worst, Math.hypot(point[0] - theirs[i][j][0], point[1] - theirs[i][j][1])))));
  }
  return worst;
}

const FRAMES = [0, 5, 14.5, 30, 41, 59.5];

describe('shape animado en Lottie', () => {
  it('un trazado sin pistas de vértices sigue siendo un shape estático', () => {
    const { artboard, animation } = scene();
    const json = exportLottie(artboard, animation);
    expect(JSON.stringify(json)).not.toContain('"a":1,"k":[{"t":0,"s":[{"i"');
  });

  it('linear: x e y de varios vértices con frames distintos', async () => {
    const { artboard, shape, animation, key } = scene();
    key('vertex:0:1:x', 0, 0);
    key('vertex:0:1:x', 40, 30);
    key('vertex:0:2:y', 10, 0);
    key('vertex:0:2:y', 60, 40);
    expect(await worstError(artboard, animation, shape, FRAMES)).toBeLessThan(0.05);
  });

  it('cubic: easing exacto sin hornear', async () => {
    const { artboard, shape, animation, key } = scene();
    key('vertex:0:1:y', 0, -50, EASE);
    key('vertex:0:1:y', 60, -10);
    key('vertex:0:3:y', 0, 50, EASE);
    key('vertex:0:3:y', 60, 90);
    expect(planShapeSegments(animation.tracks, { duration: 60, pingPong: false }).map((s) => s.kind)).toEqual(['ease']);
    expect(await worstError(artboard, animation, shape, FRAMES)).toBeLessThan(0.05);
  });

  it('un cubic que solo cubre parte del tramo se hornea (v1 cubic 0 a 60 con v2 linear 30 a 60)', async () => {
    const { artboard, shape, animation, key } = scene();
    key('vertex:0:1:y', 0, -50, EASE);
    key('vertex:0:1:y', 60, -10);
    key('vertex:0:2:y', 30, 0);
    key('vertex:0:2:y', 60, 40);
    const kinds = planShapeSegments(animation.tracks, { duration: 60, pingPong: false }).map((s) => s.kind);
    expect(kinds).toEqual(['bake', 'bake']);
    expect(exportWarnings(animation, artboard).join(' ')).toMatch(/Vértices animados/);
    expect(await worstError(artboard, animation, shape, [0, 10, 20, 29, 30, 45, 59])).toBeLessThan(0.05);
  });

  it('dos cubic desfasados se hornean y siguen al motor', async () => {
    const { artboard, shape, animation, key } = scene();
    key('vertex:0:1:y', 0, -50, EASE);
    key('vertex:0:1:y', 40, -10);
    key('vertex:0:3:y', 20, 50, EASE);
    key('vertex:0:3:y', 60, 90);
    expect(planShapeSegments(animation.tracks, { duration: 60, pingPong: false }).some((s) => s.kind === 'bake')).toBe(true);
    expect(exportWarnings(animation, artboard).join(' ')).toMatch(/Vértices animados/);
    expect(await worstError(artboard, animation, shape, [0, 10, 20, 30, 40, 50, 59])).toBeLessThan(0.05);
  });

  it('hold: salta en la key siguiente', async () => {
    const { artboard, shape, animation, key } = scene();
    key('vertex:0:0:x', 0, -60, { type: 'hold' });
    key('vertex:0:0:x', 30, -20);
    expect(await worstError(artboard, animation, shape, [0, 10, 29.5, 31, 45])).toBeLessThan(0.05);
  });

  it('asas en polar: rotación y distancia', async () => {
    const { artboard, shape, animation, key } = scene();
    key('vertex:0:1:outRotation', 0, 0);
    key('vertex:0:1:outRotation', 60, 2.4);
    key('vertex:0:1:outDistance', 0, 25);
    key('vertex:0:1:outDistance', 60, 60);
    // La forma entre keys no es una recta en cartesianas y Lottie solo mezcla formas: se hornea y a mitad de tramo coincide.
    expect(planShapeSegments(animation.tracks, { duration: 60, pingPong: false })[0].kind).toBe('bake');
    expect(await worstError(artboard, animation, shape, FRAMES)).toBeLessThan(0.05);
  });

  it('interpolaciones distintas en el mismo tramo se hornean fotograma a fotograma y siguen al motor', async () => {
    const { artboard, shape, animation, key } = scene();
    key('vertex:0:1:x', 0, 0, EASE);
    key('vertex:0:1:x', 60, 40);
    key('vertex:0:2:y', 0, 0);
    key('vertex:0:2:y', 60, 40);
    expect(planShapeSegments(animation.tracks, { duration: 60, pingPong: false }).map((s) => s.kind)).toEqual(['bake']);
    expect(exportWarnings(animation, artboard).join(' ')).toMatch(/Vértices animados/);
    expect(await worstError(artboard, animation, shape, FRAMES)).toBeLessThan(0.05);
  });

  it('Elastic se hornea', async () => {
    const { artboard, shape, animation, key } = scene();
    key('vertex:0:1:x', 0, 0, { type: 'elastic', amplitude: 1, period: 0.5, easing: 'easeOut' });
    key('vertex:0:1:x', 60, 40);
    expect(planShapeSegments(animation.tracks, { duration: 60, pingPong: false })[0].kind).toBe('bake');
    expect(await worstError(artboard, animation, shape, [0, 12, 30, 59])).toBeLessThan(0.6);
  });

  it('Ping-Pong: la vuelta sigue al motor', async () => {
    const { artboard, shape, animation, key } = scene('pingPong');
    key('vertex:0:1:x', 0, 0, EASE);
    key('vertex:0:1:x', 60, 40);
    expect(await worstError(artboard, animation, shape, [0, 20, 59.5, 60, 75, 100, 119.5])).toBeLessThan(0.1);
  });

  it('el radio de esquina de un vértice recto que se mueve se hornea en cada key', async () => {
    const { artboard, shape, animation, key } = scene('loop', [10, 0, 0, 0]);
    key('vertex:0:0:x', 0, -60);
    key('vertex:0:0:x', 60, -30);
    expect(planShapeSegments(animation.tracks, { duration: 60, pingPong: false }, true).map((s) => s.kind)).toEqual(['bake']);
    expect(exportWarnings(animation, artboard).join(' ')).toMatch(/esquinas redondeadas/);
    expect(await worstError(artboard, animation, shape, FRAMES)).toBeLessThan(0.05);
  });
});
