import { describe, expect, it } from 'vitest';
import { commonValue } from './commonValue';

describe('commonValue', () => {
  it('devuelve el valor cuando todos coinciden', () => {
    expect(commonValue([5, 5, 5])).toEqual({ value: 5, mixed: false });
    expect(commonValue(['a'])).toEqual({ value: 'a', mixed: false });
  });

  it('marca Mixto cuando difieren y da el del primero como muestra', () => {
    expect(commonValue([1, 2])).toEqual({ value: 1, mixed: true });
  });

  it('ignora el ruido de coma flotante y compara arrays (colores)', () => {
    expect(commonValue([0.1 + 0.2, 0.3]).mixed).toBe(false);
    expect(commonValue([[1, 0, 0, 1], [1, 0, 0, 1]]).mixed).toBe(false);
    expect(commonValue([[1, 0, 0, 1], [0, 0, 1, 1]]).mixed).toBe(true);
  });
});
