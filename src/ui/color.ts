// Conversiones de color para el selector. Todo en 0..1 salvo el tono (grados).
import type { Rgba } from '../model/types';

export interface Hsv {
  /** Grados, 0..360. */
  h: number;
  s: number;
  v: number;
}

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export function hsvToRgb({ h, s, v }: Hsv): [number, number, number] {
  const sector = (((h % 360) + 360) % 360) / 60;
  const channel = (n: number) => {
    const k = (n + sector) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [channel(5), channel(3), channel(1)];
}

/** `fallbackHue` se usa cuando el color es gris y el tono no está definido. */
export function rgbToHsv([r, g, b]: [number, number, number] | Rgba, fallbackHue = 0): Hsv {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = fallbackHue;
  if (delta > 1e-9) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s: max === 0 ? 0 : delta / max, v: max };
}

export function hsvToHsl({ h, s, v }: Hsv): Hsl {
  const l = v * (1 - s / 2);
  const denominator = Math.min(l, 1 - l);
  return { h, s: denominator < 1e-9 ? 0 : (v - l) / denominator, l };
}

export function hslToHsv({ h, s, l }: Hsl): Hsv {
  const v = l + s * Math.min(l, 1 - l);
  return { h, s: v < 1e-9 ? 0 : 2 * (1 - l / v), v };
}

const byte = (c: number) => Math.round(clamp01(c) * 255);
const toHex = (c: number) => byte(c).toString(16).padStart(2, '0');

export const formatHex = (color: Rgba | [number, number, number]) => `#${toHex(color[0])}${toHex(color[1])}${toHex(color[2])}`.toUpperCase();

/**
 * Acepta #RGB, #RRGGBB y #RRGGBBAA (con o sin #). Sin alfa en el texto se
 * conserva el que se pasa como `alpha`.
 */
export function parseHex(text: string, alpha = 1): Rgba | null {
  const digits = text.trim().replace(/^#/, '');
  if (!/^([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(digits)) return null;
  const full = digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits;
  const read = (i: number) => parseInt(full.slice(i, i + 2), 16) / 255;
  return [read(0), read(2), read(4), full.length === 8 ? read(6) : alpha];
}

export const rgbaEqual = (a: Rgba, b: Rgba) => a.every((c, i) => Math.abs(c - b[i]) < 1e-6);

/** Entero 0..255 de un canal, como lo ve quien edita en modo RGB. */
export const toByte = byte;
