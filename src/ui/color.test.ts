import { describe, expect, it } from 'vitest';
import { formatHex, hslToHsv, hsvToHsl, hsvToRgb, parseHex, rgbToHsv } from './color';

describe('conversiones de color', () => {
  it('HSV <-> RGB en colores conocidos', () => {
    expect(hsvToRgb({ h: 0, s: 1, v: 1 })).toEqual([1, 0, 0]);
    expect(formatHex(hsvToRgb({ h: 120, s: 1, v: 1 }))).toBe('#00FF00');
    expect(formatHex(hsvToRgb({ h: 240, s: 1, v: 0.5 }))).toBe('#000080');
    expect(rgbToHsv([0, 0, 1])).toEqual({ h: 240, s: 1, v: 1 });
    expect(rgbToHsv([1, 1, 0]).h).toBeCloseTo(60);
  });

  it('ida y vuelta sin deriva en una malla de colores', () => {
    for (let h = 0; h < 360; h += 37) {
      for (const s of [0.2, 0.55, 1]) {
        for (const v of [0.1, 0.6, 1]) {
          const back = rgbToHsv(hsvToRgb({ h, s, v }));
          expect(back.h).toBeCloseTo(h, 5);
          expect(back.s).toBeCloseTo(s, 5);
          expect(back.v).toBeCloseTo(v, 5);
        }
      }
    }
  });

  it('un gris conserva el tono que ya tenía', () => {
    expect(rgbToHsv([0.5, 0.5, 0.5], 200).h).toBe(200);
    expect(rgbToHsv([0, 0, 0], 90)).toEqual({ h: 90, s: 0, v: 0 });
  });

  it('HSV <-> HSL', () => {
    expect(hsvToHsl({ h: 0, s: 1, v: 1 })).toEqual({ h: 0, s: 1, l: 0.5 });
    expect(hsvToHsl({ h: 10, s: 0, v: 1 })).toEqual({ h: 10, s: 0, l: 1 });
    const hsv = { h: 200, s: 0.4, v: 0.7 };
    const back = hslToHsv(hsvToHsl(hsv));
    expect(back.s).toBeCloseTo(hsv.s);
    expect(back.v).toBeCloseTo(hsv.v);
  });

  it('HEX de 3, 6 y 8 dígitos, con y sin #', () => {
    expect(parseHex('#f00')).toEqual([1, 0, 0, 1]);
    expect(parseHex('2563eb', 0.5)).toEqual([0x25 / 255, 0x63 / 255, 0xeb / 255, 0.5]);
    expect(parseHex('#00000080')![3]).toBeCloseTo(128 / 255);
    expect(parseHex('#12')).toBeNull();
    expect(parseHex('#gggggg')).toBeNull();
    expect(formatHex([0.5, 0, 1])).toBe('#8000FF');
  });
});
