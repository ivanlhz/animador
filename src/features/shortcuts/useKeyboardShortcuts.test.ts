import { describe, expect, it } from 'vitest';
import { isTypingTarget } from './useKeyboardShortcuts';

const input = (type: string) => {
  const element = document.createElement('input');
  element.type = type;
  return element;
};

describe('isTypingTarget', () => {
  it('los campos de texto, números, textarea y select silencian los atajos', () => {
    expect(isTypingTarget(input('text'))).toBe(true);
    expect(isTypingTarget(input('number'))).toBe(true);
    expect(isTypingTarget(document.createElement('textarea'))).toBe(true);
    expect(isTypingTarget(document.createElement('select'))).toBe(true);
  });

  it('checkbox, radio y botones no: Space, Tab y , . siguen funcionando (Work Area, Show Only Selected)', () => {
    expect(isTypingTarget(input('checkbox'))).toBe(false);
    expect(isTypingTarget(input('radio'))).toBe(false);
    expect(isTypingTarget(input('button'))).toBe(false);
    expect(isTypingTarget(document.createElement('button'))).toBe(false);
  });

  it('el resto de elementos y la ventana no cuentan como escritura', () => {
    expect(isTypingTarget(document.createElement('canvas'))).toBe(false);
    expect(isTypingTarget(window)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
