// Migración v1 -> v2 de las pinturas (F85): los archivos de la v1 abren migrados y se pintan igual.
//
// La referencia es renderBaselineV1.json: hash y número de llamadas del registro de canvas de cada ejemplo y del archivo
// sintético (que incluye formas recortadas por fuentes con Trim y con el Fill apagado), generados con el código de master
// bcd3edb, anterior a F85. Para regenerarla, solo con ese código: scripts/gen-render-baseline.ts documenta el
// procedimiento (worktree detached en bcd3edb, junction de node_modules, vite-node y quitar la junction con
// `cmd /c rmdir` antes de `git worktree remove`). Si se cambia un ejemplo o el fixture, hay que regenerarla así.
//
// Una excepción deliberada de la fase C: la fuente de recorte `ClipSrcNoFill` (Fill apagado con Trim) recortaba con el
// trazado entero porque el .riv no escribía el TrimPath de un Fill apagado; el runtime sí lo usa (docs/rive-flujo.md 5.14
// punto 4), así que ahora recorta con el Trim. Los registros del archivo sintético están en renderBaselinePhaseC.json y el
// último test prueba que esa es la ÚNICA diferencia: con ese Trim en identidad se repite el registro de bcd3edb.
import { describe, expect, it } from 'vitest';
import { createAnimation, createArtboard, createDocument, createGroup, createShape, createText } from '../model/factory';
import { firstFill, firstStroke, paintProperty } from '../model/paints';
import { walkNodes } from '../model/tree';
import type { AnimDocument, Artboard, ShapeNode, TrimEffect } from '../model/types';
import { renderLog, sampleFrames } from '../render/testing/recordingContext';
import baseline from './renderBaselineV1.json';
import phaseC from './renderBaselinePhaseC.json';
import synthetic from './fixtures/sintetico-v1.animador?raw';
import { parseProject, parseProjectWithNotes, serializeProject } from './projectFile';

const SYNTHETIC = 'src/persistence/fixtures/sintetico-v1.animador';
const examples = import.meta.glob('../../examples/*.anim.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const SOURCES: Record<string, string> = { ...Object.fromEntries(Object.entries(examples).map(([path, text]) => [path.replace('../../', ''), text])), [SYNTHETIC]: synthetic };
const FILES = Object.keys(SOURCES).sort();

const read = (file: string) => SOURCES[file];
const hashOf = async (lines: string[]): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(lines.join('\n')));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 16);
};
const shapesOf = (artboard: Artboard): ShapeNode[] => {
  const shapes: ShapeNode[] = [];
  walkNodes(artboard.children, (node) => node.type === 'shape' && shapes.push(node));
  return shapes;
};

describe('archivos v1 reales: abren y se pintan igual que con master', () => {
  it.each(FILES)('%s', async (file) => {
    const expected = ((file === SYNTHETIC ? phaseC : baseline) as Record<string, Record<string, { hash: string; calls: number }>>)[file];
    const { document } = parseProjectWithNotes(read(file));
    expect(document.version).toBe(2);
    const seen: string[] = [];
    for (const artboard of document.artboards) {
      for (const { animationIndex, frame } of sampleFrames(artboard)) {
        const log = renderLog(artboard, animationIndex, frame);
        const key = `${artboard.name}|${animationIndex}|${frame}`;
        seen.push(key);
        expect({ key, hash: await hashOf(log), calls: log.length }).toEqual({ key, ...expected[key] });
      }
    }
    expect(seen.sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(FILES)('%s: idempotente y de ida y vuelta en v2', (file) => {
    const migrated = parseProject(read(file));
    const text = serializeProject(migrated, 'ahora');
    expect(JSON.parse(text).version).toBe(2);
    const again = parseProjectWithNotes(text);
    expect(again.document).toEqual(migrated);
    expect(again.notes).toEqual([]);
    expect(serializeProject(again.document, 'ahora')).toBe(text);
  });

  it.each(FILES)('%s: ninguna forma conserva fill, stroke ni trim y ninguna pista lleva nombres de la v1', (file) => {
    const { document } = parseProjectWithNotes(read(file));
    for (const artboard of document.artboards) {
      for (const shape of shapesOf(artboard)) {
        expect(shape).not.toHaveProperty('fill');
        expect(shape).not.toHaveProperty('stroke');
        expect(shape).not.toHaveProperty('trim');
        expect(shape.paints.map((paint) => paint.kind)).toEqual(['fill', 'stroke']);
      }
      for (const animation of artboard.animations) {
        for (const track of animation.tracks) expect(['fillColor', 'strokeColor', 'trimStart', 'trimEnd', 'trimOffset']).not.toContain(track.property);
      }
    }
  });
});

describe('qué sale de un fill, un stroke y un trim de la v1', () => {
  const synthetic = () => parseProjectWithNotes(read(SYNTHETIC));
  const byName = (artboard: Artboard, name: string) => shapesOf(artboard).find((shape) => shape.name === name)!;

  it('Fill y Stroke con ids deterministas, apagados como estaban, y el stroke con Apply transform', () => {
    const artboard = synthetic().document.artboards[0];
    const card = byName(artboard, 'Card');
    expect(card.paints.map((paint) => [paint.id, paint.name, paint.enabled])).toEqual([[`${card.id}-fill`, 'Fill', true], [`${card.id}-stroke`, 'Stroke', true]]);
    expect(firstStroke(card)).toMatchObject({ width: 6, cap: 'square', join: 'bevel', transformAffectsStroke: true });
    const ring = byName(artboard, 'Ring');
    expect(firstFill(ring)!.enabled).toBe(false);
    const open = byName(artboard, 'Open');
    expect(firstFill(open)!.enabled).toBe(false);
    expect(firstStroke(open)).toMatchObject({ width: 8, cap: 'round' });
  });

  it('el Trim recorta en el Fill y en el Stroke con sus valores', () => {
    const card = byName(synthetic().document.artboards[0], 'Card');
    for (const paint of card.paints) {
      expect(paint.effects).toEqual([{ id: `${paint.id}-trim`, kind: 'trim', start: 0.1, end: 0.8, offset: 0.2, mode: 'sequential' }]);
    }
  });

  it('una forma sin recorte ni animación de recorte no lleva efectos', () => {
    const gradient = byName(synthetic().document.artboards[0], 'Gradient');
    expect(gradient.paints.every((paint) => paint.effects.length === 0)).toBe(true);
  });

  it('las pistas de color y de recorte pasan a pistas de pintura, con el recorte duplicado y ids de key propios', () => {
    const artboard = synthetic().document.artboards[0];
    const card = byName(artboard, 'Card');
    const fillId = `${card.id}-fill`;
    const strokeId = `${card.id}-stroke`;
    const tracks = artboard.animations[0].tracks.filter((track) => track.nodeId === card.id);
    expect(tracks.map((track) => track.property)).toEqual([
      paintProperty(fillId, 'trimEnd', `${fillId}-trim`),
      paintProperty(strokeId, 'trimEnd', `${strokeId}-trim`),
      paintProperty(fillId, 'trimOffset', `${fillId}-trim`),
      paintProperty(strokeId, 'trimOffset', `${strokeId}-trim`),
      paintProperty(fillId, 'color'),
      paintProperty(strokeId, 'color'),
    ]);
    const [fillEnd, strokeEnd] = tracks;
    expect(strokeEnd.keyframes.map((key) => key.value)).toEqual(fillEnd.keyframes.map((key) => key.value));
    expect(strokeEnd.keyframes.map((key) => key.id)).toEqual(fillEnd.keyframes.map((key) => `${key.id}-stroke`));
  });

  it('un Trim identidad que se anima también pasa a efecto', () => {
    const artboard = synthetic().document.artboards[0];
    const ring = byName(artboard, 'Ring');
    expect(ring.paints[0].effects).toHaveLength(1);
    const properties = artboard.animations[0].tracks.filter((track) => track.nodeId === ring.id).map((track) => track.property);
    expect(properties).toContain(paintProperty(`${ring.id}-stroke`, 'trimStart', `${ring.id}-stroke-trim`));
  });

  it('el texto pierde el Trim con una nota y sus pistas de recorte se quitan; las de color se conservan', () => {
    const document = createDocument();
    const artboard = document.artboards[0];
    const text = createText('Hola');
    artboard.children.push(text);
    const animation = createAnimation('Anim');
    animation.tracks.push({ nodeId: text.id, property: 'x', keyframes: [{ id: 'kx', frame: 0, value: 1, interpolation: { type: 'linear' } }] });
    artboard.animations.push(animation);
    const raw = JSON.parse(serializeProject(document));
    const node = raw.document.artboards[0].children[0];
    node.fill = { enabled: true, paint: node.paints[0].paint };
    node.stroke = { enabled: false, paint: node.fill.paint, width: 4, cap: 'round', join: 'round' };
    node.trim = { start: 0.2, end: 0.9, offset: 0, mode: 'synced' };
    delete node.paints;
    raw.version = 1;
    raw.document.artboards[0].animations[0].tracks.push(
      { nodeId: text.id, property: 'trimEnd', keyframes: [{ id: 'kt', frame: 0, value: 0.5, interpolation: { type: 'linear' } }] },
      { nodeId: text.id, property: 'fillColor', keyframes: [{ id: 'kc', frame: 0, value: [1, 0, 0, 1], interpolation: { type: 'linear' } }] },
    );
    const { document: migrated, notes } = parseProjectWithNotes(JSON.stringify(raw));
    const shape = migrated.artboards[0].children[0] as ShapeNode;
    expect(shape.paints.every((paint) => paint.effects.length === 0)).toBe(true);
    expect(migrated.artboards[0].animations[0].tracks.map((track) => track.property)).toEqual(['x', paintProperty(`${text.id}-fill`, 'color')]);
    expect(notes.some((note) => note.includes('un texto no tiene Trim Path'))).toBe(true);
    expect(notes.some((note) => note.includes('se han quitado 1 pistas'))).toBe(true);
  });

  it('las pistas de pintura de un grupo se quitan con una nota', () => {
    const document = createDocument();
    const artboard = document.artboards[0];
    const group = createGroup([createShape({ kind: 'ellipse', width: 5, height: 5 })]);
    artboard.children.push(group);
    const animation = createAnimation('Anim');
    artboard.animations.push(animation);
    const raw = JSON.parse(serializeProject(document));
    const child = raw.document.artboards[0].children[0].children[0];
    child.fill = { enabled: true, paint: child.paints[0].paint };
    child.stroke = { enabled: false, paint: child.fill.paint, width: 4, cap: 'round', join: 'round' };
    child.trim = { start: 0, end: 1, offset: 0, mode: 'synced' };
    delete child.paints;
    raw.version = 1;
    raw.document.artboards[0].animations[0].tracks.push({ nodeId: group.id, property: 'fillColor', keyframes: [{ id: 'k', frame: 0, value: [1, 0, 0, 1], interpolation: { type: 'linear' } }] });
    const { document: migrated, notes } = parseProjectWithNotes(JSON.stringify(raw));
    expect(migrated.artboards[0].animations[0].tracks).toEqual([]);
    expect(notes.some((note) => note.includes('se han quitado 1 pistas'))).toBe(true);
  });
});

describe('formato v2', () => {
  const documentWith = (edit: (shape: ShapeNode) => void): string => {
    const document = createDocument();
    const shape = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 });
    edit(shape);
    document.artboards[0].children.push(shape);
    return serializeProject(document);
  };
  const stroke = (shape: ShapeNode) => {
    shape.paints.push({ id: 's1', kind: 'stroke', name: 'Stroke', enabled: true, paint: { kind: 'solid', color: [0, 0, 0, 1] }, width: 4, cap: 'round', join: 'round', transformAffectsStroke: true, effects: [] });
    return shape.paints[1] as ShapeNode['paints'][number];
  };

  it('guarda y recupera pinturas con efectos, varias del mismo tipo y una forma sin pinturas', () => {
    const document = createDocument();
    const full = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 });
    stroke(full);
    full.paints[1].effects.push({ id: 'e1', kind: 'trim', start: 0, end: 0.5, offset: 0, mode: 'synced' }, { id: 'e2', kind: 'dash', dashes: [{ length: 10, isPercentage: false }, { length: 0.1, isPercentage: true }], offset: 2, offsetIsPercentage: false });
    const empty = createShape({ kind: 'ellipse', width: 10, height: 10 });
    empty.paints = [];
    document.artboards[0].children.push(full, empty);
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  it('rechaza una versión desconocida', () => {
    const raw = JSON.parse(documentWith(() => {}));
    raw.version = 3;
    expect(() => parseProject(JSON.stringify(raw))).toThrow('Versión de proyecto no soportada: 3');
  });

  it.each<[string, (shape: ShapeNode) => void]>([
    ['sin lista de pinturas', (shape) => delete (shape as unknown as Record<string, unknown>).paints],
    ['ids repetidos', (shape) => shape.paints.push({ ...shape.paints[0] })],
    ['id con dos puntos', (shape) => (shape.paints[0].id = 'a:b')],
    ['tipo desconocido', (shape) => ((shape.paints[0] as unknown as { kind: string }).kind = 'sombra')],
    ['pintura mal formada', (shape) => ((shape.paints[0] as unknown as { paint: unknown }).paint = { kind: 'solid', color: [1] })],
    ['Stroke con grosor negativo', (shape) => ((stroke(shape) as { width: number }).width = -1)],
    ['Stroke sin Apply transform', (shape) => delete (stroke(shape) as unknown as Record<string, unknown>).transformAffectsStroke],
    ['efecto de tipo desconocido', (shape) => shape.paints[0].effects.push({ id: 'e', kind: 'blur' } as unknown as TrimEffect)],
    ['efectos con el mismo id', (shape) => shape.paints[0].effects.push({ id: 'e', kind: 'trim', start: 0, end: 1, offset: 0, mode: 'synced' }, { id: 'e', kind: 'trim', start: 0, end: 1, offset: 0, mode: 'synced' })],
    ['Dash con tramo negativo', (shape) => shape.paints[0].effects.push({ id: 'd', kind: 'dash', dashes: [{ length: -1, isPercentage: false }], offset: 0, offsetIsPercentage: false })],
  ])('rechaza %s', (_name, edit) => {
    expect(() => parseProject(documentWith(edit))).toThrow(/Pinturas no válidas|Forma incompleta/);
  });

  it('una pista de una pintura o un efecto que no existen se quita con una nota, igual que una con nombre de la v1', () => {
    const document = createDocument();
    const shape = createShape({ kind: 'rectangle', width: 10, height: 10, cornerRadius: 0 });
    document.artboards[0].children.push(shape);
    const animation = createAnimation('Anim');
    const key = { id: 'k', frame: 0, value: 0, interpolation: { type: 'linear' as const } };
    animation.tracks.push(
      { nodeId: shape.id, property: paintProperty(shape.paints[0].id, 'color'), keyframes: [{ ...key, value: [1, 0, 0, 1] }] },
      { nodeId: shape.id, property: paintProperty('borrada', 'color'), keyframes: [{ ...key, value: [1, 0, 0, 1] }] },
      { nodeId: shape.id, property: paintProperty(shape.paints[0].id, 'trimEnd', 'sin-efecto'), keyframes: [key] },
    );
    document.artboards[0].animations.push(animation);
    const raw = JSON.parse(serializeProject(document));
    raw.document.artboards[0].animations[0].tracks.push({ nodeId: shape.id, property: 'fillColor', keyframes: [key] });
    const parsed = parseProjectWithNotes(JSON.stringify(raw));
    expect(parsed.document.artboards[0].animations[0].tracks.map((track) => track.property)).toEqual([paintProperty(shape.paints[0].id, 'color')]);
    expect(parsed.notes.some((note) => note.includes('se han quitado 3 pistas de pintura'))).toBe(true);
  });

  it('un texto con efectos en el archivo los pierde con una nota', () => {
    const document = createDocument();
    const text = createText('Hola');
    text.paints[0].effects.push({ id: 'e', kind: 'trim', start: 0, end: 0.5, offset: 0, mode: 'synced' });
    document.artboards[0].children.push(text);
    const { document: parsed, notes } = parseProjectWithNotes(serializeProject(document));
    expect((parsed.artboards[0].children[0] as ShapeNode).paints[0].effects).toEqual([]);
    expect(notes.some((note) => note.includes('no admite efectos'))).toBe(true);
  });

  it('un documento nuevo es v2', () => {
    const document: AnimDocument = createDocument();
    expect(document.version).toBe(2);
    expect(createArtboard().children).toEqual([]);
  });

  it('con el Trim de la fuente Fill-apagado en identidad, el sintético se pinta como con bcd3edb', async () => {
    const { document } = parseProjectWithNotes(read(SYNTHETIC));
    const expected = (baseline as Record<string, Record<string, { hash: string; calls: number }>>)[SYNTHETIC];
    let compared = 0;
    for (const artboard of document.artboards) {
      for (const shape of shapesOf(artboard)) {
        if (shape.name !== 'ClipSrcNoFill') continue;
        for (const paint of shape.paints) paint.effects = paint.effects.filter((effect) => effect.kind !== 'trim');
      }
      for (const { animationIndex, frame } of sampleFrames(artboard)) {
        const key = `${artboard.name}|${animationIndex}|${frame}`;
        expect({ key, hash: await hashOf(renderLog(artboard, animationIndex, frame)) }).toEqual({ key, hash: expected[key].hash });
        compared++;
      }
    }
    expect(compared).toBe(Object.keys(expected).length);
  });
});
