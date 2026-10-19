import { describe, expect, it } from 'vitest';
import { edgeGeometry, graphExtent, NODE_HEIGHT, NODE_WIDTH, placeMenu } from './graphGeometry';

describe('edgeGeometry', () => {
  it('une los bordes de las cajas, no los centros', () => {
    const edge = edgeGeometry([0, 0], [300, 0], false);
    expect(edge.start).toEqual([NODE_WIDTH, NODE_HEIGHT / 2]);
    expect(edge.end).toEqual([300, NODE_HEIGHT / 2]);
    expect(edge.mid).toEqual([(NODE_WIDTH + 300) / 2, NODE_HEIGHT / 2]);
    const down = edgeGeometry([0, 0], [0, 200], false);
    expect(down.start).toEqual([NODE_WIDTH / 2, NODE_HEIGHT]);
    expect(down.end).toEqual([NODE_WIDTH / 2, 200]);
  });

  it('con flechas en los dos sentidos las separa a lados opuestos', () => {
    const go = edgeGeometry([0, 0], [300, 0], true);
    const back = edgeGeometry([300, 0], [0, 0], true);
    expect(go.start[1]).toBeGreaterThan(NODE_HEIGHT / 2);
    expect(back.start[1]).toBeLessThan(NODE_HEIGHT / 2);
  });

  it('dos cajas solapadas no dan NaN', () => {
    const edge = edgeGeometry([0, 0], [0, 0], false);
    expect(edge.start.every(Number.isFinite)).toBe(true);
    expect(edge.end.every(Number.isFinite)).toBe(true);
  });
});

describe('placeMenu', () => {
  const viewport = { width: 1366, height: 768 };
  it('abre hacia abajo y a la derecha del clic si cabe', () => {
    expect(placeMenu([100, 100], { width: 260, height: 200 }, viewport)).toEqual({ left: 100, top: 100, maxHeight: null });
  });

  it('cerca de la esquina inferior derecha abre hacia arriba y hacia la izquierda', () => {
    expect(placeMenu([1300, 700], { width: 260, height: 200 }, viewport)).toEqual({ left: 1040, top: 500, maxHeight: null });
  });

  it('si no cabe ni arriba ni abajo, se pega al borde y no se sale', () => {
    const place = placeMenu([600, 300], { width: 260, height: 600 }, viewport);
    expect(place.top).toBeGreaterThanOrEqual(8);
    expect(place.top + 600).toBeLessThanOrEqual(768 - 8);
  });

  it('más alto que la ventana: ocupa la ventana menos el margen y hace scroll', () => {
    expect(placeMenu([600, 300], { width: 260, height: 2000 }, viewport)).toEqual({ left: 600, top: 8, maxHeight: 768 - 16 });
  });
});

describe('graphExtent', () => {
  it('deja margen detrás del nodo más lejano y nunca baja del mínimo', () => {
    expect(graphExtent([])).toEqual({ width: 1200, height: 600 });
    expect(graphExtent([[2000, 900]])).toEqual({ width: 2000 + NODE_WIDTH + 400, height: 900 + NODE_HEIGHT + 400 });
  });
});
