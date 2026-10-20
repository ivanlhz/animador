import { describe, expect, it } from 'vitest';
import type { StateMachineLayer, Vec2 } from '../../model/types';
import { draftEnd, EDGE_INDICATOR_RADIUS, edgeGeometry, freeStatePosition, graphExtent, HANDLE_REACH, HANDLE_SIZE, handleNear, NODE_HEIGHT, NODE_WIDTH, placeMenu, stateAtPoint, statesInRect, draggedStates, transitionsInRect } from './graphGeometry';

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

  it('separadas, las flechas siguen naciendo y acabando en el borde real de cada caja', () => {
    const onBorder = ([x, y]: Vec2, [left, top]: Vec2) => {
      const inside = x >= left - 0.01 && x <= left + NODE_WIDTH + 0.01 && y >= top - 0.01 && y <= top + NODE_HEIGHT + 0.01;
      const touches = [x - left, left + NODE_WIDTH - x, y - top, top + NODE_HEIGHT - y].some((d) => Math.abs(d) < 0.01);
      return inside && touches;
    };
    for (const [from, to] of [
      [[0, 0], [200, 70]],
      [[200, 70], [0, 0]],
      [[0, 0], [0, 300]],
    ] as [Vec2, Vec2][]) {
      const edge = edgeGeometry(from, to, true);
      expect(onBorder(edge.start, from)).toBe(true);
      expect(onBorder(edge.end, to)).toBe(true);
    }
  });

  it('la ida y la vuelta quedan separadas de sobra para distinguirlas y pulsarlas', () => {
    const go = edgeGeometry([0, 0], [300, 0], true);
    const back = edgeGeometry([300, 0], [0, 0], true);
    expect(go.mid[1] - back.mid[1]).toBeGreaterThanOrEqual(2 * EDGE_INDICATOR_RADIUS + 6);
  });

  it('da el ángulo de la flecha para el indicador de dirección del centro', () => {
    expect(edgeGeometry([0, 0], [300, 0], false).angle).toBeCloseTo(0);
    expect(edgeGeometry([0, 0], [0, 300], false).angle).toBeCloseTo(90);
    expect(edgeGeometry([300, 0], [0, 0], false).angle).toBeCloseTo(180);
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

describe('asa por proximidad', () => {
  const states = [
    { id: 'a', position: [100, 100] as [number, number] },
    { id: 'b', position: [400, 100] as [number, number] },
  ];

  it('cerca del borde por fuera aparece en el punto del borde más cercano al cursor', () => {
    expect(handleNear(states, [100 + NODE_WIDTH + 12, 120])).toEqual({ stateId: 'a', at: [100 + NODE_WIDTH, 120] });
    expect(handleNear(states, [150, 100 - 10])).toEqual({ stateId: 'a', at: [150, 100] });
  });

  it('justo por dentro del borde también; en el centro del estado no (ahí se arrastra el nodo)', () => {
    expect(handleNear(states, [104, 120])).toEqual({ stateId: 'a', at: [100, 120] });
    expect(handleNear(states, [100 + NODE_WIDTH / 2, 100 + NODE_HEIGHT / 2])).toBeNull();
  });

  it('lejos de todos los estados no hay asa', () => {
    expect(handleNear(states, [300, 400])).toBeNull();
    expect(handleNear(states, [100 - HANDLE_REACH - 2, 120])).toBeNull();
  });

  it('las esquinas se quedan con el punto de la esquina', () => {
    expect(handleNear(states, [95, 95])).toEqual({ stateId: 'a', at: [100, 100] });
  });

  it('se pueden excluir estados (Exit no tiene salidas)', () => {
    expect(handleNear(states, [100 + NODE_WIDTH + 12, 120], new Set(['a']))).toBeNull();
  });

  it('el asa mide al menos 14 px', () => {
    expect(HANDLE_SIZE).toBeGreaterThanOrEqual(14);
  });
});

describe('draftEnd', () => {
  it('sobre un destino, la flecha provisional acaba en su borde y no debajo de la caja', () => {
    expect(draftEnd([0, 20], [300, 0])).toEqual([300, 20]);
    expect(draftEnd([368, -200], [300, 0])).toEqual([368, 0]);
  });
});

describe('stateAtPoint', () => {
  it('devuelve el estado bajo el punto, el de arriba si se solapan', () => {
    const states = [
      { id: 'a', position: [0, 0] as [number, number] },
      { id: 'b', position: [50, 10] as [number, number] },
    ];
    expect(stateAtPoint(states, [60, 20])).toBe('b');
    expect(stateAtPoint(states, [10, 10])).toBe('a');
    expect(stateAtPoint(states, [500, 500])).toBeNull();
  });
});

describe('transitionsInRect', () => {
  const transition = (id: string, fromId: string, toId: string) => ({ id, fromId, toId, conditions: [], duration: { value: 0, unit: 'ms' as const }, interpolation: { type: 'linear' as const } });
  const layer = {
    id: 'l',
    name: 'Layer',
    states: [
      { id: 'a', kind: 'animation', name: 'A', animationId: null, speed: 1, position: [100, 100] as Vec2 },
      { id: 'b', kind: 'animation', name: 'B', animationId: null, speed: 1, position: [500, 100] as Vec2 },
      { id: 'c', kind: 'animation', name: 'C', animationId: null, speed: 1, position: [500, 400] as Vec2 },
    ],
    transitions: [transition('t1', 'a', 'b'), transition('t2', 'a', 'b'), transition('t3', 'b', 'c')],
  } as unknown as StateMachineLayer;
  // t1 y t2 comparten círculo en el centro de a -> b: (100 + 68 + 500 + 68) / 2 = 368, y = 120
  const midAB: Vec2 = [368, 120];

  it('coge las transiciones cuyo círculo cae dentro del rectángulo (todas las de una flecha a la vez)', () => {
    expect(transitionsInRect(layer, [midAB[0] - 30, midAB[1] - 30], [midAB[0] + 30, midAB[1] + 30])).toEqual(['t1', 't2']);
  });

  it('también cuando solo lo roza, en cualquier sentido del arrastre', () => {
    expect(transitionsInRect(layer, [midAB[0] + 6, midAB[1] + 300], [midAB[0] + 90, midAB[1] + 4])).toEqual(['t1', 't2']);
  });

  it('no coge las que quedan fuera ni las que solo tienen sus estados dentro', () => {
    expect(transitionsInRect(layer, [90, 90], [250, 160])).toEqual([]);
    expect(transitionsInRect(layer, [0, 0], [2000, 2000])).toEqual(['t1', 't2', 't3']);
  });
});

describe('draggedStates', () => {
  const states = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('arrastra solo los seleccionados', () => {
    expect(draggedStates(states, ['a', 'c'])).toEqual([{ id: 'a' }, { id: 'c' }]);
  });

  it('un Shift+clic que quita el estado pulsado deja la lista sin él: no se mueve', () => {
    expect(draggedStates(states, ['a', 'c']).map((s) => s.id)).not.toContain('b');
    expect(draggedStates(states, [])).toEqual([]);
  });
});

describe('statesInRect', () => {
  const states = [
    { id: 'a', position: [100, 100] as Vec2 },
    { id: 'b', position: [400, 100] as Vec2 },
    { id: 'c', position: [100, 400] as Vec2 },
  ];

  it('incluye los estados que el rectángulo toca, aunque no los contenga entero', () => {
    expect(statesInRect(states, [0, 0], [110, 110])).toEqual(['a']);
    expect(statesInRect(states, [0, 0], [500, 140])).toEqual(['a', 'b']);
  });

  it('el rectángulo vale en cualquier sentido del arrastre y puede quedar vacío', () => {
    expect(statesInRect(states, [500, 500], [0, 0])).toEqual(['a', 'b', 'c']);
    expect(statesInRect(states, [300, 300], [320, 320])).toEqual([]);
  });
});

describe('freeStatePosition', () => {
  it('coloca el estado nuevo en un hueco libre a la derecha de Entry, sin pisar a nadie', () => {
    const fixed: [number, number][] = [
      [40, 60],
      [40, 200],
      [640, 60],
    ];
    const first = freeStatePosition(fixed);
    const second = freeStatePosition([...fixed, first]);
    const overlaps = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) < NODE_WIDTH && Math.abs(a[1] - b[1]) < NODE_HEIGHT;
    expect(fixed.some((p) => overlaps(p, first))).toBe(false);
    expect([...fixed, first].some((p) => overlaps(p, second))).toBe(false);
    expect(first[0]).toBeGreaterThan(40 + NODE_WIDTH);
  });

  it('deja hueco de sobra entre estados para que la ida y la vuelta se lean (dos + State seguidos)', () => {
    const placed: [number, number][] = [
      [40, 60],
      [40, 200],
      [640, 60],
    ];
    for (let i = 0; i < 6; i++) placed.push(freeStatePosition(placed));
    const gap = (a: [number, number], b: [number, number]) => Math.max(Math.abs(a[0] - b[0]) - NODE_WIDTH, Math.abs(a[1] - b[1]) - NODE_HEIGHT);
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) expect(gap(placed[i], placed[j])).toBeGreaterThanOrEqual(80);
    }
  });
});

describe('graphExtent', () => {
  it('deja margen detrás del nodo más lejano y nunca baja del mínimo', () => {
    expect(graphExtent([])).toEqual({ width: 1200, height: 600 });
    expect(graphExtent([[2000, 900]])).toEqual({ width: 2000 + NODE_WIDTH + 400, height: 900 + NODE_HEIGHT + 400 });
  });
});
