import { describe, expect, it } from 'vitest';
import { cubicBezierEase, easeProgress, EASING_PRESETS, reverseInterpolation, TRANSITION_EASING_PRESETS } from './easing';

describe('cubicBezierEase', () => {
  it('es la identidad con (0,0,1,1)', () => {
    const ease = cubicBezierEase(0, 0, 1, 1);
    for (const t of [0, 0.1, 0.37, 0.5, 0.9, 1]) expect(ease(t)).toBeCloseTo(t, 5);
  });

  it('respeta los extremos', () => {
    const ease = cubicBezierEase(0.42, 0, 0.58, 1);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
  });

  it('coincide con valores conocidos de CSS ease-in-out (0.42,0,0.58,1)', () => {
    const ease = cubicBezierEase(0.42, 0, 0.58, 1);
    expect(ease(0.5)).toBeCloseTo(0.5, 5);
    // Valor de referencia calculado resolviendo x(t)=0.25 con bisección de alta precisión.
    expect(ease(0.25)).toBeCloseTo(0.129161, 4);
  });

  it('ease-in empieza lento y ease-out empieza rápido', () => {
    const easeIn = cubicBezierEase(0.42, 0, 1, 1);
    const easeOut = cubicBezierEase(0, 0, 0.58, 1);
    expect(easeIn(0.3)).toBeLessThan(0.3);
    expect(easeOut(0.3)).toBeGreaterThan(0.3);
  });

  it('back sobrepasa 1 antes de terminar', () => {
    const preset = EASING_PRESETS.find((p) => p.id === 'backOut')!;
    const { x1, y1, x2, y2 } = preset.interpolation as { x1: number; y1: number; x2: number; y2: number };
    const ease = cubicBezierEase(x1, y1, x2, y2);
    const max = Math.max(...Array.from({ length: 101 }, (_, i) => ease(i / 100)));
    expect(max).toBeGreaterThan(1.05);
  });

  it('es monótona en x aunque y salga de rango', () => {
    const ease = cubicBezierEase(0.34, 1.56, 0.64, 1);
    expect(Number.isFinite(ease(0.5))).toBe(true);
  });
});

describe('easeProgress', () => {
  it('hold mantiene el valor inicial hasta el final del tramo', () => {
    expect(easeProgress({ type: 'hold' }, 0.99)).toBe(0);
    expect(easeProgress({ type: 'hold' }, 1)).toBe(0);
  });

  it('linear devuelve t', () => {
    expect(easeProgress({ type: 'linear' }, 0.3)).toBeCloseTo(0.3);
  });
});

describe('reverseInterpolation', () => {
  it('refleja la curva para reproducir el tramo al revés', () => {
    const forward = { type: 'cubic' as const, x1: 0.42, y1: 0, x2: 1, y2: 1 };
    const backward = reverseInterpolation(forward);
    for (const t of [0.1, 0.4, 0.8]) {
      expect(easeProgress(backward, t)).toBeCloseTo(1 - easeProgress(forward, 1 - t), 5);
    }
  });
});

describe('TRANSITION_EASING_PRESETS', () => {
  it('ofrece solo lo que entiende una transición de Rive: Linear y curvas cúbicas, sin Hold', () => {
    expect(TRANSITION_EASING_PRESETS.map((p) => p.id)).toEqual(['linear', 'easeIn', 'easeOut', 'easeInOut', 'backIn', 'backOut', 'bounce']);
  });
});
