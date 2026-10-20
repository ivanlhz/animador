import { describe, expect, it } from 'vitest';
import { placeMenu } from './useDropdown';

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
const viewport = { width: 1600, height: 900 };

describe('placeMenu', () => {
  it('alineado a la derecha cerca del borde izquierdo no se sale de la ventana', () => {
    // El + del View Model en la Sidebar: a 350 px del borde, menú de 360 px.
    const place = placeMenu(rect(330, 140, 30, 30), { width: 360, height: 460 }, viewport, 'right');
    expect(place.left).toBe(8);
    expect(place.top).toBe(176);
  });

  it('alineado a la izquierda cerca del borde derecho se desplaza hacia dentro', () => {
    expect(placeMenu(rect(1500, 100, 30, 30), { width: 260, height: 200 }, viewport, 'left').left).toBe(1600 - 260 - 8);
  });

  it('si no cabe debajo y arriba hay más sitio, se abre hacia arriba', () => {
    const place = placeMenu(rect(100, 800, 30, 30), { width: 260, height: 300 }, viewport, 'left');
    expect(place.top).toBe(800 - 6 - 300);
    expect(place.maxHeight).toBeUndefined();
  });

  it('si no cabe en ningún lado, se limita la altura y se desplaza', () => {
    const place = placeMenu(rect(100, 400, 30, 30), { width: 260, height: 1200 }, viewport, 'left');
    expect(place.maxHeight).toBeGreaterThan(0);
    expect(place.top + place.maxHeight!).toBeLessThanOrEqual(900);
  });
});
