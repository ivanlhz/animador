// El texto como capa: caja, propiedades animables, hit-test, Align, persistencia y exportación.
import { describe, expect, it } from 'vitest';
import { exportLottie } from '../export/lottie';
import type { LottieShapeItem, LottieShapeLayer } from '../export/lottieTypes';
import { exportRiv } from '../export/riv/serialize';
import { hitTestNode } from '../geometry/hitTest';
import { geometryToPaths } from '../geometry/shapes';
import { worldBounds } from '../model/align';
import { localBounds } from '../model/editing';
import { createAnimation, createArtboard, createDocument, createGroup, createShape, createText } from '../model/factory';
import { supportsProperty } from '../model/properties';
import type { ShapeNode, TextGeometry } from '../model/types';
import { parseProject, serializeProject } from '../persistence/projectFile';
import { EditorStore } from '../store/editorStore';
import { bytesToBase64 } from './fonts';
import { layoutText, textPaths } from './layout';

import { colorProp, fillOf, strokeOf, trimProp } from '../model/testing/paintsTestkit';
const geometryOf = (node: ShapeNode) => node.geometry as TextGeometry;

describe('capa de texto', () => {
  it('createText: forma con geometría text, relleno oscuro, sin trazo y nombre Text', () => {
    const node = createText('button', { x: 10, y: 20 });
    expect(node.type).toBe('shape');
    expect(node.name).toBe('Text');
    expect(node.geometry).toMatchObject({ kind: 'text', text: 'button', fontFamily: 'Inter', fontWeight: 400, width: null, lineHeight: null });
    expect(fillOf(node)).toMatchObject({ enabled: true, paint: { kind: 'solid' } });
    expect(strokeOf(node).enabled).toBe(false);
    expect(node.transform).toMatchObject({ x: 10, y: 20, originX: 0, originY: 0 });
  });

  it('la caja local es la del layout; el trazo la agranda como en las demás formas', () => {
    const node = createText('Hola\nmundo');
    const layout = layoutText(geometryOf(node));
    expect(localBounds(node)).toEqual({ minX: 0, minY: 0, maxX: layout.width, maxY: layout.height });
    strokeOf(node).enabled = true;
    strokeOf(node).width = 4;
    expect(localBounds(node).minX).toBe(-2);
    expect(geometryToPaths(node.geometry)).toBe(textPaths(geometryOf(node)));
  });

  it('anima transform, opacidad y colores de fill y stroke, no Trim Path', () => {
    const node = createText('a');
    for (const property of ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity', colorProp(node, 'fill'), colorProp(node, 'stroke')] as const) {
      expect(supportsProperty(node, property), property).toBe(true);
    }
    for (const channel of ['trimStart', 'trimEnd', 'trimOffset'] as const) expect(supportsProperty(node, trimProp(node, channel)), channel).toBe(false);
  });

  it('hit-test de listener: toda la caja cuenta (también entre letras), dentro de un grupo girado', () => {
    const artboard = createArtboard();
    const label = createText('I I', { x: 0, y: 0 });
    const group = createGroup([label], { x: 100, y: 100, rotation: 90 });
    artboard.children.push(group);
    const { width, height } = layoutText(geometryOf(label));
    // Girado 90°: la caja local (x, y) cae en el artboard en (100 - y, 100 + x).
    expect(hitTestNode(artboard, label.id, [100 - height / 2, 100 + width / 2])).toBe(true);
    expect(hitTestNode(artboard, group.id, [100 - height / 2, 100 + width / 2])).toBe(true);
    expect(hitTestNode(artboard, label.id, [100 + 5, 100 + width / 2])).toBe(false);
  });

  it('Align centra la caja del texto en el artboard', () => {
    const store = new EditorStore();
    const id = store.addText([10, 10], null, 'button');
    store.endTextEdit();
    store.select([id]);
    store.alignSelection('centerH');
    store.alignSelection('middleV');
    const bounds = worldBounds(store.artboard, id)!;
    expect((bounds.minX + bounds.maxX) / 2).toBeCloseTo(store.artboard.width / 2, 6);
    expect((bounds.minY + bounds.maxY) / 2).toBeCloseTo(store.artboard.height / 2, 6);
  });
});

describe('persistencia', () => {
  function documentWithText() {
    const document = createDocument();
    const node = createText('Hola\nmundo', { x: 40, y: 50 }, 200);
    Object.assign(node.geometry, { align: 'center', letterSpacing: 2, lineHeight: 48, fontWeight: 700 });
    document.artboards[0].children.push(node);
    return { document, node };
  }

  it('el texto y las fuentes embebidas van y vuelven sin pérdidas', () => {
    const { document } = documentWithText();
    document.fonts = [{ id: 'font_a', name: 'A.woff', family: 'A', weight: 400, format: 'woff', data: bytesToBase64(new Uint8Array([1, 2, 3]).buffer) }];
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  it('un archivo sin fuentes ni texto abre igual que antes (sin campo fonts)', () => {
    const document = createDocument();
    const parsed = parseProject(serializeProject(document));
    expect(parsed).toEqual(document);
    expect('fonts' in parsed).toBe(false);
  });

  it.each([
    ['text', 42, 'Texto no válido'],
    ['fontSize', 0, 'Texto no válido'],
    ['align', 'justify', 'Texto no válido'],
    ['width', -5, 'Texto no válido'],
    ['lineHeight', 'auto', 'Texto no válido'],
    ['fontFamily', '', 'Texto no válido'],
  ])('rechaza un texto con %s = %j', (field, value, message) => {
    const { document } = documentWithText();
    const broken = JSON.parse(serializeProject(document));
    broken.document.artboards[0].children[0].geometry[field] = value;
    expect(() => parseProject(JSON.stringify(broken))).toThrow(message);
  });

  it('rechaza una fuente embebida incompleta', () => {
    const { document } = documentWithText();
    const broken = JSON.parse(serializeProject(document));
    broken.document.fonts = [{ id: 'f', name: 'x.ttf', family: 'X', weight: 400, format: 'woff2', data: 'AAAA' }];
    expect(() => parseProject(JSON.stringify(broken))).toThrow('Fuente no válida');
  });
});

describe('exportación', () => {
  it('Lottie: un grupo con un sh por contorno, su fill, su stroke y su transform', () => {
    const artboard = createArtboard('Texto', 300, 200);
    const node = createText('Ho', { x: 20, y: 30, originX: 10, originY: 5 });
    strokeOf(node).enabled = true;
    artboard.children.push(node);
    const json = exportLottie(artboard, null);
    const group = (json.layers[0] as LottieShapeLayer).shapes[0] as Extract<LottieShapeItem, { ty: 'gr' }>;
    expect(group.ln).toBe(node.id);
    const kinds = group.it.map((item) => item.ty);
    expect(kinds.filter((k) => k === 'sh')).toHaveLength(textPaths(geometryOf(node)).length);
    expect(kinds.slice(-3)).toEqual(['st', 'fl', 'tr']);
    const transform = group.it[group.it.length - 1] as Extract<LottieShapeItem, { ty: 'tr' }>;
    expect(transform.p.k).toEqual([20, 30]);
    expect(transform.a.k).toEqual([10, 5]);
  });

  it('.riv: el texto se exporta con su fuente y su run, sin avisos', () => {
    const document = createDocument();
    const artboard = document.artboards[0];
    const rect = createShape({ kind: 'rectangle', width: 100, height: 40, cornerRadius: 0 }, { x: 100, y: 100 });
    const label = createText('button');
    label.name = 'label';
    artboard.children.push(rect, label);
    artboard.animations.push(createAnimation());
    const { warnings, bytes } = exportRiv(document);
    expect(warnings).toEqual([]);
    expect(bytes.length).toBeGreaterThan(0);
  });
});
