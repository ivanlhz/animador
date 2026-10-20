import { describe, expect, it } from 'vitest';
import { EditorStore } from '../../store/editorStore';
import { marqueeHits } from './stageGeometry';

const rect = (store: EditorStore, x: number, y: number) => store.addShape({ kind: 'rectangle', width: 40, height: 40, cornerRadius: 0 }, { x, y });

describe('selección por rectángulo (marquee)', () => {
  it('selecciona lo que el rectángulo toca (intersección), no solo lo que contiene', () => {
    const store = new EditorStore();
    const a = rect(store, 50, 50); // 30..70
    const b = rect(store, 200, 50); // 180..220
    const c = rect(store, 400, 400);
    expect(marqueeHits(store.artboard, { minX: 60, minY: 0, maxX: 190, maxY: 100 }, [])).toEqual([a, b]);
    expect(marqueeHits(store.artboard, { minX: 0, minY: 0, maxX: 10, maxY: 10 }, [])).toEqual([]);
    expect(marqueeHits(store.artboard, { minX: 380, minY: 380, maxX: 390, maxY: 390 }, [])).toEqual([c]);
  });

  it('ignora las capas ocultas y las bloqueadas', () => {
    const store = new EditorStore();
    const visible = rect(store, 50, 50);
    const hidden = rect(store, 60, 60);
    const locked = rect(store, 70, 70);
    store.updateNode(hidden, (n) => (n.visible = false));
    store.updateNode(locked, (n) => (n.locked = true));
    expect(marqueeHits(store.artboard, { minX: 0, minY: 0, maxX: 500, maxY: 500 }, [])).toEqual([visible]);
  });

  it('con un grupo selecciona el grupo, no sus hijos, y tiene en cuenta la rotación', () => {
    const store = new EditorStore();
    const a = rect(store, 50, 50);
    const b = rect(store, 100, 50);
    store.select([a, b]);
    store.groupSelection();
    const group = store.artboard.children[0].id;
    expect(marqueeHits(store.artboard, { minX: 0, minY: 0, maxX: 40, maxY: 40 }, [])).toEqual([group]);
    store.select([]);
    const r = rect(store, 300, 300);
    store.updateNode(r, (n) => (n.transform.rotation = 45));
    // La esquina del rectángulo girado sobresale: su caja en pantalla es mayor que la sin girar.
    expect(marqueeHits(store.artboard, { minX: 300 + 24, minY: 300 - 2, maxX: 340, maxY: 300 + 2 }, [])).toEqual([r]);
  });
});
