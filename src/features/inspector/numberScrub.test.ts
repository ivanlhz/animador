import { describe, expect, it } from 'vitest';
import { applyTicks, clampValue, decimalsOf, modifierFactor, PIXELS_PER_STEP, repeatSchedule, roundTo, stepSize, takeTicks, wheelTicks } from './numberScrub';

describe('decimalsOf', () => {
  it('cuenta los decimales de un paso', () => {
    expect(decimalsOf(1)).toBe(0);
    expect(decimalsOf(0.5)).toBe(1);
    expect(decimalsOf(0.05)).toBe(2);
    expect(decimalsOf(0.1 * 0.1)).toBe(2);
  });
});

describe('roundTo', () => {
  it('quita el ruido de coma flotante', () => {
    expect(roundTo(0.1 + 0.2, 2)).toBe(0.3);
    expect(roundTo(1.005, 0)).toBe(1);
  });
  it('no devuelve -0', () => {
    expect(Object.is(roundTo(-0.0001, 1), 0)).toBe(true);
  });
});

describe('clampValue', () => {
  it('respeta min y max, y deja pasar si faltan', () => {
    expect(clampValue(-3, 0, 10)).toBe(0);
    expect(clampValue(15, 0, 10)).toBe(10);
    expect(clampValue(5, 0, 10)).toBe(5);
    expect(clampValue(-999)).toBe(-999);
    expect(clampValue(999, undefined, undefined)).toBe(999);
  });
});

describe('modifierFactor', () => {
  it('Shift x10, Ctrl x0,1 y los dos juntos se anulan', () => {
    expect(modifierFactor({ shiftKey: false, ctrlKey: false })).toBe(1);
    expect(modifierFactor({ shiftKey: true, ctrlKey: false })).toBe(10);
    expect(modifierFactor({ shiftKey: false, ctrlKey: true })).toBe(0.1);
    expect(modifierFactor({ shiftKey: true, ctrlKey: true })).toBe(1);
  });
});

describe('stepSize', () => {
  it('decimales: step por el factor, sin ruido', () => {
    expect(stepSize(1, 1, 1)).toBe(1);
    expect(stepSize(1, 10, 1)).toBe(10);
    expect(stepSize(1, 0.1, 1)).toBe(0.1);
    expect(stepSize(0.1, 0.1, 2)).toBe(0.01);
    expect(stepSize(0.5, 0.1, 1)).toBe(0.05);
  });
  it('enteros: nunca baja de 1 y siempre es entero', () => {
    expect(stepSize(1, 0.1, 0)).toBe(1);
    expect(stepSize(1, 10, 0)).toBe(10);
    expect(stepSize(1, 1, 0)).toBe(1);
  });
});

describe('takeTicks', () => {
  it('un paso cada PIXELS_PER_STEP píxeles y el resto se arrastra', () => {
    expect(PIXELS_PER_STEP).toBe(2);
    expect(takeTicks(1)).toEqual({ ticks: 0, rest: 1 });
    expect(takeTicks(2)).toEqual({ ticks: 1, rest: 0 });
    expect(takeTicks(5)).toEqual({ ticks: 2, rest: 1 });
    expect(takeTicks(-5)).toEqual({ ticks: -2, rest: -1 });
  });
  it('los movimientos sueltos de 1 px se acumulan', () => {
    let rest = 0;
    let total = 0;
    for (let i = 0; i < 7; i++) {
      const taken = takeTicks(rest + 1);
      rest = taken.rest;
      total += taken.ticks;
    }
    expect(total).toBe(3);
  });
});

describe('applyTicks', () => {
  const base = { step: 1, factor: 1, decimals: 1 };
  it('suma pasos con signo', () => {
    expect(applyTicks(10, 3, base)).toBe(13);
    expect(applyTicks(10, -4, base)).toBe(6);
  });
  it('Shift y Ctrl cambian el tamaño del paso', () => {
    expect(applyTicks(10, 2, { ...base, factor: 10 })).toBe(30);
    expect(applyTicks(10, 3, { ...base, factor: 0.1 })).toBe(10.3);
  });
  it('respeta min y max', () => {
    expect(applyTicks(2, -10, { ...base, min: 0 })).toBe(0);
    expect(applyTicks(98, 10, { ...base, max: 100 })).toBe(100);
  });
  it('en campos enteros redondea el valor de partida y el resultado', () => {
    expect(applyTicks(7.4, 1, { step: 1, factor: 0.1, decimals: 0 })).toBe(8);
    expect(applyTicks(7, 2, { step: 1, factor: 10, decimals: 0 })).toBe(27);
  });
  it('0,1 + 0,2 no deja ruido', () => {
    expect(applyTicks(0.1, 2, { step: 0.1, factor: 1, decimals: 2 })).toBe(0.3);
  });
  it('sin pasos devuelve el mismo valor', () => {
    expect(applyTicks(4.25, 0, base)).toBe(4.25);
  });
});

describe('repeatSchedule', () => {
  it('el intervalo baja y el salto crece con las repeticiones, hasta un tope', () => {
    const first = repeatSchedule(0);
    const later = repeatSchedule(30);
    const last = repeatSchedule(10_000);
    expect(first.multiplier).toBe(1);
    expect(later.interval).toBeLessThan(first.interval);
    expect(last.interval).toBeGreaterThanOrEqual(30);
    expect(last.multiplier).toBeGreaterThan(first.multiplier);
    expect(last.multiplier).toBeLessThanOrEqual(10);
  });
  it('es monótono', () => {
    let previous = repeatSchedule(0);
    for (let i = 1; i < 200; i++) {
      const next = repeatSchedule(i);
      expect(next.interval).toBeLessThanOrEqual(previous.interval);
      expect(next.multiplier).toBeGreaterThanOrEqual(previous.multiplier);
      previous = next;
    }
  });
});

describe('wheelTicks', () => {
  it('una muesca de rueda (100) es un paso y hacia arriba suma', () => {
    expect(wheelTicks(0, -100)).toEqual({ ticks: 1, rest: 0 });
    expect(wheelTicks(0, 100)).toEqual({ ticks: -1, rest: 0 });
  });
  it('los gestos finos del trackpad se acumulan', () => {
    let rest = 0;
    let total = 0;
    for (let i = 0; i < 10; i++) {
      const taken = wheelTicks(rest, -25);
      rest = taken.rest;
      total += taken.ticks;
    }
    expect(total).toBe(2);
  });
});
