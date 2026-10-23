// .riv de F79: ClippingShape con su sourceId, Even-Odd y Shape auxiliar para el Invert. El runtime oficial lo
// verifica en check:riv (escenas clip-*).
import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createGroup, createShape } from '../../model/factory';
import { upsertKeyframe } from '../../model/keyframes';
import type { AnimDocument, Clip, ShapeNode } from '../../model/types';
import { classDef, findProperty, type RivClassName } from './defs';
import { RIV_CLASSES } from './defs.generated';
import { decodeRiv } from './file';
import { exportRiv } from './serialize';
import { setTrim } from '../../model/testing/paintsTestkit';

const typeName = new Map<number, string>();
for (const name of Object.keys(RIV_CLASSES) as RivClassName[]) typeName.set(classDef(name).typeKey, name);

const circle = (name: string) => createShape({ kind: 'ellipse', width: 40, height: 40 }, { x: 50, y: 50 }, name);

function build(configure: (nodes: { clipped: ShapeNode; source: ShapeNode; artboard: ReturnType<typeof createArtboard> }) => void) {
  const artboard = createArtboard('A', 200, 200);
  const clipped = createShape({ kind: 'rectangle', width: 100, height: 100, cornerRadius: 0 }, {}, 'Recortada');
  const source = circle('Fuente');
  artboard.children.push(clipped, source);
  configure({ clipped, source, artboard });
  const document: AnimDocument = { version: 2, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
  const { bytes, warnings } = exportRiv(document);
  const objects = decodeRiv(bytes).objects.map((o) => ({ type: typeName.get(o.typeKey)!, get: (cls: RivClassName, property: string) => o.properties.get(findProperty(cls, property).key) }));
  const base = objects.findIndex((o) => o.type === 'Artboard');
  const indexes = (type: string) => objects.flatMap((o, i) => (o.type === type ? [i - base] : []));
  return { objects, warnings, indexes };
}

const clip = (source: ShapeNode, patch: Partial<Clip> = {}): Clip => ({ id: `c${source.name}`, sourceId: source.id, invert: false, ...patch });

describe('ClippingShape', () => {
  it('cuelga del nodo recortado y apunta a la forma; sin Invert no escribe fillRule ni isVisible', () => {
    const { objects, indexes } = build(({ clipped, source }) => (clipped.clips = [clip(source)]));
    const shapes = indexes('Shape');
    // Los hijos se escriben al revés: la Fuente (última del documento) es la primera Shape y la Recortada, la segunda.
    const [clipObject] = objects.filter((o) => o.type === 'ClippingShape');
    expect(clipObject.get('ClippingShape', 'parentId')).toBe(shapes[1]);
    expect(clipObject.get('ClippingShape', 'sourceId')).toBe(shapes[0]);
    expect(clipObject.get('ClippingShape', 'fillRule')).toBeUndefined();
    expect(clipObject.get('ClippingShape', 'isVisible')).toBeUndefined();
  });

  it('un recorte apagado escribe isVisible = false', () => {
    const { objects } = build(({ clipped, source }) => (clipped.clips = [clip(source, { enabled: false })]));
    expect(objects.find((o) => o.type === 'ClippingShape')!.get('ClippingShape', 'isVisible')).toBe(0);
  });

  it('un grupo recortado cuelga del Node del grupo; varios recortes son varios ClippingShape en el orden del modelo', () => {
    const { objects, indexes } = build(({ artboard, source }) => {
      const other = circle('Otra');
      const inner = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 }, {}, 'Interior');
      const group = createGroup([inner]);
      group.clips = [clip(source), clip(other)];
      artboard.children.push(group, other);
    });
    const clips = objects.filter((o) => o.type === 'ClippingShape');
    expect(clips).toHaveLength(2);
    const groupNode = indexes('Node')[0];
    expect(clips.map((c) => c.get('ClippingShape', 'parentId'))).toEqual([groupNode, groupNode]);
    expect(clips[0].get('ClippingShape', 'sourceId')).not.toBe(clips[1].get('ClippingShape', 'sourceId'));
  });

  it('un recorte sin forma o con una forma que no se exporta se omite con aviso', () => {
    const { objects, warnings } = build(({ clipped }) => (clipped.clips = [{ id: 'k', sourceId: null, invert: false }]));
    expect(objects.some((o) => o.type === 'ClippingShape')).toBe(false);
    expect(warnings.join('|')).toContain('no tiene forma elegida');
  });
});

describe('Invert', () => {
  it('añade un Node auxiliar con una copia de la forma y un rectángulo enorme, y el recorte usa Even-Odd', () => {
    const { objects, indexes } = build(({ clipped, source }) => (clipped.clips = [clip(source, { invert: true })]));
    expect(indexes('Shape')).toHaveLength(4);
    const [clipObject] = objects.filter((o) => o.type === 'ClippingShape');
    expect(clipObject.get('ClippingShape', 'fillRule')).toBe(1);
    // Apunta al Node auxiliar, que es el único Node del artboard.
    expect(clipObject.get('ClippingShape', 'sourceId')).toBe(indexes('Node')[0]);
    // La copia es una elipse y el rectángulo enorme, un trazado de puntos: no hay un trazado con los dos.
    expect(indexes('Ellipse')).toHaveLength(2);
    expect(objects.filter((o) => o.type === 'PointsPath')).toHaveLength(1);
  });

  it('con Trim Path en la fuente, la copia lo lleva en su Fill y el rectángulo enorme no', () => {
    const { objects } = build(({ clipped, source }) => {
      setTrim(source, { start: 0, end: 0.5, offset: 0, mode: 'synced' });
      clipped.clips = [clip(source, { invert: true })];
    });
    // La fuente y su copia llevan TrimPath (en el Fill y en el Stroke de cada una solo el Fill está activo); el rectángulo, ninguno.
    expect(objects.filter((o) => o.type === 'TrimPath')).toHaveLength(2);
  });

  it('las pistas de movimiento de la forma se repiten en la auxiliar para que la siga', () => {
    const { objects } = build(({ clipped, source, artboard }) => {
      clipped.clips = [clip(source, { invert: true })];
      const animation = createAnimation('Mover');
      upsertKeyframe(animation, source.id, 'x', { id: 'a', frame: 0, value: 50, interpolation: { type: 'linear' } });
      upsertKeyframe(animation, source.id, 'x', { id: 'b', frame: 30, value: 90, interpolation: { type: 'linear' } });
      upsertKeyframe(animation, source.id, 'opacity', { id: 'c', frame: 0, value: 1, interpolation: { type: 'linear' } });
      artboard.animations.push(animation);
    });
    const keyed = objects.filter((o) => o.type === 'KeyedObject');
    // La forma anima x y opacity; la auxiliar solo x.
    expect(keyed).toHaveLength(2);
    expect(objects.filter((o) => o.type === 'KeyedProperty')).toHaveLength(3);
  });

  it('dos recortes invertidos con la misma forma comparten la auxiliar', () => {
    const { indexes } = build(({ clipped, source, artboard }) => {
      const second = createShape({ kind: 'rectangle', width: 20, height: 20, cornerRadius: 0 }, {}, 'Segunda');
      artboard.children.push(second);
      clipped.clips = [clip(source, { invert: true })];
      second.clips = [clip(source, { invert: true })];
    });
    expect(indexes('Shape')).toHaveLength(5);
  });

  it('con el recorte apagado no hace falta auxiliar', () => {
    const { indexes } = build(({ clipped, source }) => (clipped.clips = [clip(source, { invert: true, enabled: false })]));
    expect(indexes('Shape')).toHaveLength(2);
  });
});
