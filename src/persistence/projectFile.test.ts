import { describe, expect, it } from 'vitest';
import { createAnimation, createDocument, createShape } from '../model/factory';
import { parseProject, readAutosave, serializeProject, writeAutosave } from './projectFile';

function sampleDocument() {
  const document = createDocument();
  const shape = createShape({ kind: 'star', points: 5, outerRadius: 40, innerRadius: 20 }, { x: 100, y: 100 });
  document.artboards[0].children.push(shape);
  const animation = createAnimation();
  animation.tracks.push({ nodeId: shape.id, property: 'rotation', keyframes: [{ id: 'k', frame: 0, value: 0, interpolation: { type: 'linear' } }] });
  document.artboards[0].animations.push(animation);
  return document;
}

describe('proyecto .anim.json', () => {
  it('ida y vuelta sin pérdida', () => {
    const document = sampleDocument();
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  it('conserva locked y rechaza un valor que no sea booleano', () => {
    const document = sampleDocument();
    document.artboards[0].children[0].locked = true;
    expect(parseProject(serializeProject(document)).artboards[0].children[0].locked).toBe(true);
    const broken = JSON.parse(serializeProject(document));
    broken.document.artboards[0].children[0].locked = 'sí';
    expect(() => parseProject(JSON.stringify(broken))).toThrow('Bloqueo no válido');
  });

  it('rechaza JSON roto, formato ajeno y capas corruptas con mensajes claros', () => {
    expect(() => parseProject('{')).toThrow('JSON válido');
    expect(() => parseProject(JSON.stringify({ v: '5.7.0', layers: [] }))).toThrow('No es un proyecto');
    const broken = JSON.parse(serializeProject(sampleDocument()));
    broken.document.artboards[0].children[0].transform.x = 'mucho';
    expect(() => parseProject(JSON.stringify(broken))).toThrow('Transform no válido');
  });
});

describe('autoguardado', () => {
  it('guarda y recupera', () => {
    localStorage.clear();
    const document = sampleDocument();
    expect(writeAutosave(document)).toBe(true);
    expect(readAutosave()).toEqual(document);
  });

  it('no revienta si el almacenamiento falla o está corrupto', () => {
    const failing = {
      setItem: () => {
        throw new DOMException('QuotaExceededError');
      },
      getItem: () => '{corrupto',
    } as unknown as Storage;
    expect(writeAutosave(sampleDocument(), failing)).toBe(false);
    expect(readAutosave(failing)).toBeNull();
  });
});
