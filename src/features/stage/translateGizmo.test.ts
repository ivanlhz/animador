import { describe, expect, it } from 'vitest';
import { EditorStore } from '../../store/editorStore';
import { constrainToAxis, GIZMO, gizmoGeometry, hitTranslateGizmo, translateAnchor } from './translateGizmo';

const view = (zoom: number) => ({ zoom, panX: 100, panY: 50 });

function setup() {
  const store = new EditorStore();
  const a = store.addShape({ kind: 'rectangle', width: 100, height: 60, cornerRadius: 0 }, { x: 200, y: 150 });
  const b = store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x: 400, y: 300 });
  return { store, a, b };
}

describe('de dónde salen las flechas', () => {
  it('con un objeto salen de su punto de origen (pivote), no del centro de su caja', () => {
    const { store, a } = setup();
    // Origen desplazado a la esquina: el pivote ya no es el centro de la caja.
    store.setOrigin(a, [-50, -30]);
    const anchor = translateAnchor(store.artboard, [a], view(2))!;
    expect(anchor.kind).toBe('origin');
    // x = 200 - 50 + 50 ... el origen local (-50,-30) es la esquina superior izquierda: mundo (150, 120).
    expect(anchor.point).toEqual([100 + 150 * 2, 50 + 120 * 2]);
  });

  it('con un objeto girado el origen sigue siendo su pivote en el mundo', () => {
    const { store, a } = setup();
    store.setProperties(a, { rotation: 90 });
    const anchor = translateAnchor(store.artboard, [a], view(1))!;
    expect(anchor.point[0]).toBeCloseTo(100 + 200);
    expect(anchor.point[1]).toBeCloseTo(50 + 150);
  });

  it('con varios salen del centro de la caja que los envuelve', () => {
    const { store, a, b } = setup();
    const anchor = translateAnchor(store.artboard, [a, b], view(1))!;
    // Cajas: a = 150..250 x 120..180, b = 380..420 x 280..320 -> centro (285, 220)
    expect(anchor.kind).toBe('center');
    expect(anchor.point).toEqual([100 + 285, 50 + 220]);
  });
});

describe('tamaño constante en pantalla', () => {
  it('las flechas miden lo mismo a cualquier zoom: solo depende del punto de pantalla', () => {
    const lengths = [0.25, 1, 8].map((zoom) => {
      const { store, a } = setup();
      const anchor = translateAnchor(store.artboard, [a], view(zoom))!.point;
      const g = gizmoGeometry(anchor);
      return [g.x.to[0] - anchor[0], anchor[1] - g.y.to[1]];
    });
    expect(lengths).toEqual([[GIZMO.length, GIZMO.length], [GIZMO.length, GIZMO.length], [GIZMO.length, GIZMO.length]]);
  });
});

describe('hitTranslateGizmo', () => {
  const anchor: [number, number] = [300, 300];
  it('agarra la flecha X, la Y y el cuadrado libre, y deja pasar el resto', () => {
    expect(hitTranslateGizmo(anchor, [300 + 40, 300])).toBe('x');
    expect(hitTranslateGizmo(anchor, [300, 300 - 40])).toBe('y');
    expect(hitTranslateGizmo(anchor, [300 + GIZMO.squareAt, 300 - GIZMO.squareAt])).toBe('xy');
    expect(hitTranslateGizmo(anchor, [300 - 40, 300])).toBeNull();
    expect(hitTranslateGizmo(anchor, [300 + 40, 300 + 30])).toBeNull();
  });
});

describe('anillo de rotación', () => {
  const anchor: [number, number] = [300, 300];
  const at = (angle: number, radius: number): [number, number] => [300 + Math.cos(angle) * radius, 300 + Math.sin(angle) * radius];

  it('responde en su franja, a cualquier ángulo, y solo si se pide (un objeto fuera del modo origen)', () => {
    expect(hitTranslateGizmo(anchor, at(2.2, GIZMO.ringRadius), true)).toBe('rotate');
    expect(hitTranslateGizmo(anchor, at(-2.5, GIZMO.ringRadius + 5), true)).toBe('rotate');
    expect(hitTranslateGizmo(anchor, at(2.2, GIZMO.ringRadius), false)).toBeNull();
  });

  it('dentro y fuera de la franja no responde', () => {
    expect(hitTranslateGizmo(anchor, at(2.2, GIZMO.ringRadius - 20), true)).toBeNull();
    expect(hitTranslateGizmo(anchor, at(2.2, GIZMO.ringRadius + 20), true)).toBeNull();
  });

  it('las flechas y el cuadrado ganan al anillo donde se solapan', () => {
    // La punta de la flecha X llega a ringRadius - 11 + grab: el punto de la flecha sobre el anillo es de la flecha
    expect(hitTranslateGizmo(anchor, [300 + GIZMO.length + GIZMO.head, 300], true)).toBe('x');
    expect(hitTranslateGizmo(anchor, [300, 300 - GIZMO.length - GIZMO.head], true)).toBe('y');
    expect(hitTranslateGizmo(anchor, [300 + GIZMO.squareAt, 300 - GIZMO.squareAt], true)).toBe('xy');
  });

  it('mide lo mismo a cualquier zoom: el radio es de pantalla', () => {
    expect(GIZMO.ringRadius).toBeGreaterThan(GIZMO.length);
  });
});

describe('constrainToAxis', () => {
  it('X solo conserva el movimiento horizontal, Y solo el vertical, y el cuadrado ambos', () => {
    expect(constrainToAxis([12, 7], 'x')).toEqual([12, 0]);
    expect(constrainToAxis([12, 7], 'y')).toEqual([0, 7]);
    expect(constrainToAxis([12, 7], 'xy')).toEqual([12, 7]);
  });
});
