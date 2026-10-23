import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createShape } from '../model/factory';
import type { Keyframe, Track } from '../model/types';
import { evaluateTrack, frameAtTime, resolveArtboard } from './evaluate';

import { colorProp, fillOf } from '../model/testing/paintsTestkit';
const key = (frame: number, value: Keyframe['value'], interpolation: Keyframe['interpolation'] = { type: 'linear' }): Keyframe => ({
  id: `k${frame}`,
  frame,
  value,
  interpolation,
});

const track = (keyframes: Keyframe[]): Track => ({ nodeId: 'n', property: 'x', keyframes });

describe('evaluateTrack', () => {
  it('interpola linealmente entre keyframes', () => {
    const t = track([key(0, 0), key(10, 100)]);
    expect(evaluateTrack(t, 5)).toBeCloseTo(50);
    expect(evaluateTrack(t, 2.5)).toBeCloseTo(25);
  });

  it('mantiene el primer valor antes y el último después', () => {
    const t = track([key(10, 5), key(20, 15)]);
    expect(evaluateTrack(t, 0)).toBe(5);
    expect(evaluateTrack(t, 30)).toBe(15);
  });

  it('hold mantiene el valor hasta el siguiente keyframe', () => {
    const t = track([key(0, 0, { type: 'hold' }), key(10, 100)]);
    expect(evaluateTrack(t, 9.9)).toBe(0);
    expect(evaluateTrack(t, 10)).toBe(100);
  });

  it('usa la interpolación del keyframe de salida del tramo', () => {
    const t = track([key(0, 0, { type: 'cubic', x1: 0.42, y1: 0, x2: 1, y2: 1 }), key(10, 100)]);
    expect(evaluateTrack(t, 5)!).toBeLessThan(50);
  });

  it('interpola colores componente a componente', () => {
    const t: Track = { nodeId: 'n', property: 'paint:p:color', keyframes: [key(0, [0, 0, 0, 1]), key(10, [1, 0.5, 0, 0])] };
    const value = evaluateTrack(t, 5) as number[];
    expect(value[0]).toBeCloseTo(0.5);
    expect(value[1]).toBeCloseTo(0.25);
    expect(value[3]).toBeCloseTo(0.5);
  });

  it('devuelve undefined sin keyframes', () => {
    expect(evaluateTrack(track([]), 3)).toBeUndefined();
  });
});

describe('frameAtTime', () => {
  const base = createAnimation('a', { fps: 30, durationFrames: 30 });

  it('Loop vuelve a empezar', () => {
    expect(frameAtTime({ ...base, loop: 'loop' }, 1.5)).toBeCloseTo(15);
  });

  it('One Shot se queda en el último fotograma', () => {
    expect(frameAtTime({ ...base, loop: 'oneShot' }, 5)).toBe(30);
  });

  it('Ping-Pong recorre la animación hacia atrás en la segunda mitad', () => {
    const pingPong = { ...base, loop: 'pingPong' as const };
    expect(frameAtTime(pingPong, 0.5)).toBeCloseTo(15);
    expect(frameAtTime(pingPong, 1.5)).toBeCloseTo(15);
    expect(frameAtTime(pingPong, 1.9)).toBeCloseTo(3);
    expect(frameAtTime(pingPong, 2.1)).toBeCloseTo(3);
  });
});

describe('resolveArtboard', () => {
  it('aplica los valores animados sin mutar el original', () => {
    const artboard = createArtboard();
    const shape = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, { x: 5 });
    artboard.children.push(shape);
    const animation = createAnimation();
    animation.tracks.push({ nodeId: shape.id, property: 'x', keyframes: [key(0, 0), key(10, 100)] });
    animation.tracks.push({ nodeId: shape.id, property: colorProp(shape, 'fill'), keyframes: [key(0, [1, 0, 0, 1])] });

    const resolved = resolveArtboard(artboard, animation, 5);
    const resolvedShape = resolved.children[0];
    expect(resolvedShape.transform.x).toBeCloseTo(50);
    expect(resolvedShape.type === 'shape' && fillOf(resolvedShape).paint).toEqual({ kind: 'solid', color: [1, 0, 0, 1] });
    expect(shape.transform.x).toBe(5);
  });
});

describe('frameAtTime con Work Area y Playback Speed', () => {
  const base = createAnimation('a', { fps: 10, durationFrames: 100 });

  it('el Work Area limita el bucle', () => {
    const animation = { ...base, loop: 'loop' as const, workArea: { enabled: true, start: 20, end: 40 } };
    expect(frameAtTime(animation, 0)).toBe(20);
    expect(frameAtTime(animation, 2.5)).toBeCloseTo(25);
  });

  it('la velocidad negativa reproduce al revés', () => {
    const animation = { ...base, loop: 'oneShot' as const, speed: -1 };
    expect(frameAtTime(animation, 0)).toBe(100);
    expect(frameAtTime(animation, 1)).toBeCloseTo(90);
  });

  it('velocidad 2 avanza el doble', () => {
    expect(frameAtTime({ ...base, speed: 2 }, 1)).toBeCloseTo(20);
  });
});

describe('frameAtTime hacia atrás (LinearAnimationInstance de Rive)', () => {
  const base = createAnimation('a', { fps: 10, durationFrames: 100 });

  it('un Loop con velocidad negativa arranca en el final y vale (inicio, final]', () => {
    const animation = { ...base, loop: 'loop' as const, speed: -1 };
    expect(frameAtTime(animation, 0)).toBe(100);
    expect(frameAtTime(animation, 2.5)).toBeCloseTo(75);
    // Al llegar al inicio salta al final (en Rive, frames <= start).
    expect(frameAtTime(animation, 10)).toBeCloseTo(100);
    expect(frameAtTime(animation, 12.5)).toBeCloseTo(75);
  });

  it('un Ping-Pong con velocidad negativa empieza bajando desde el final', () => {
    const animation = { ...base, loop: 'pingPong' as const, speed: -1 };
    expect(frameAtTime(animation, 0)).toBe(100);
    expect(frameAtTime(animation, 3)).toBeCloseTo(70);
    expect(frameAtTime(animation, 12)).toBeCloseTo(20);
  });

  it('con Work Area el recorrido hacia atrás parte del final del tramo', () => {
    const animation = { ...base, loop: 'loop' as const, speed: -1, workArea: { enabled: true, start: 20, end: 50 } };
    expect(frameAtTime(animation, 0)).toBe(50);
    expect(frameAtTime(animation, 1)).toBeCloseTo(40);
    expect(frameAtTime(animation, 3.2)).toBeCloseTo(48);
  });

  it('la velocidad del estado (multiplicador) invierte el sentido y dos negativas van hacia delante', () => {
    // seconds ya viene multiplicado por la velocidad del estado: -1 s de timeline.
    expect(frameAtTime({ ...base, loop: 'loop' as const }, -1, -1)).toBeCloseTo(90);
    expect(frameAtTime({ ...base, loop: 'loop' as const }, 0, -1)).toBe(100);
    expect(frameAtTime({ ...base, loop: 'loop' as const, speed: -1 }, -1, -1)).toBeCloseTo(10);
    expect(frameAtTime({ ...base, loop: 'loop' as const, speed: -1 }, 0, -1)).toBe(0);
  });
});
