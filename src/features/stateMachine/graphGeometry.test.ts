import { describe, expect, it } from 'vitest';
import { edgeGeometry, graphExtent, NODE_HEIGHT, NODE_WIDTH } from './graphGeometry';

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

describe('graphExtent', () => {
  it('deja margen detrás del nodo más lejano y nunca baja del mínimo', () => {
    expect(graphExtent([])).toEqual({ width: 1200, height: 600 });
    expect(graphExtent([[2000, 900]])).toEqual({ width: 2000 + NODE_WIDTH + 400, height: 900 + NODE_HEIGHT + 400 });
  });
});
