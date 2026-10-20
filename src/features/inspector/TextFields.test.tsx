// El desplegable de fuentes con la Local Font Access API simulada: queryLocalFonts pide permiso real al
// usuario y no se puede probar en un navegador sin interfaz, así que el mock devuelve FontData construidos aquí.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { toSfnt } from '../../export/riv/font';
import { findNode } from '../../model/tree';
import type { ShapeNode, TextGeometry } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { bundledFontBytes, syncDocumentFonts } from '../../text/fonts';
import { systemFonts, type LocalFontData } from '../../text/systemFonts';
import { relicensed } from '../../text/testing/syntheticFont';
import { TextFields } from './TextFields';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const face = (family: string, style: string, bytes: Uint8Array): LocalFontData => ({
  family,
  fullName: `${family} ${style}`,
  postscriptName: `${family}-${style}`.replace(/\s/g, ''),
  style,
  blob: async () => new Blob([bytes as BlobPart]),
});

const regular = toSfnt(bundledFontBytes('inter-latin-400-normal.woff'));
const bold = toSfnt(bundledFontBytes('inter-latin-700-normal.woff'));
const ofl = 'https://openfontlicense.org';

let host: HTMLDivElement;
let root: Root;
let nodeId: string;

const geometry = () => (findNode(editorStore.artboard, nodeId) as ShapeNode).geometry as TextGeometry;
const render = () => act(() => root.render(<TextFields nodeId={nodeId} geometry={geometry()} />));
const select = (label: string) => host.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
const choose = async (label: string, value: string) => {
  const element = select(label);
  await act(async () => {
    element.value = value;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // La lectura y el embebido de la fuente son asíncronos.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  render();
};
const scanOption = () => [...select('Font').options].find((o) => o.text.startsWith('Buscar fuentes OFL'))!;

beforeEach(() => {
  systemFonts.reset();
  nodeId = editorStore.addText([10, 10]);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  render();
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  delete (globalThis as { queryLocalFonts?: unknown }).queryLocalFonts;
  syncDocumentFonts(undefined);
});

describe('fuentes del sistema en el desplegable', () => {
  it('"Buscar fuentes OFL del sistema…" pide la lista, agrupa por familia y solo ofrece las OFL', async () => {
    (globalThis as { queryLocalFonts?: unknown }).queryLocalFonts = async () => [
      face('Mi Sistema', 'Regular', relicensed(regular, 'Mi Sistema', undefined, ofl)),
      face('Mi Sistema', 'Bold', relicensed(bold, 'Mi Sistema', undefined, ofl)),
      face('Pagada', 'Regular', relicensed(regular, 'Pagada', 'Commercial license')),
    ];
    expect(scanOption()).toBeDefined();
    await choose('Font', scanOption().value);
    const group = select('Font').querySelector('optgroup');
    expect(group?.label).toBe('Sistema (OFL)');
    expect([...group!.querySelectorAll('option')].map((o) => o.value)).toEqual(['Mi Sistema']);
    expect([...select('Font').options].some((o) => o.value === 'Pagada')).toBe(false);
  });

  it('elegir una familia del sistema la embebe en el documento y la aplica al texto; el peso que falta se embebe al elegirlo', async () => {
    (globalThis as { queryLocalFonts?: unknown }).queryLocalFonts = async () => [
      face('Mi Sistema', 'Regular', relicensed(regular, 'Mi Sistema', undefined, ofl)),
      face('Mi Sistema', 'Bold', relicensed(bold, 'Mi Sistema', undefined, ofl)),
    ];
    await choose('Font', scanOption().value);
    await choose('Font', 'Mi Sistema');
    expect(editorStore.document.fonts?.map((f) => [f.family, f.weight])).toEqual([['Mi Sistema', 400]]);
    expect(geometry().fontFamily).toBe('Mi Sistema');
    expect([...select('Weight').options].map((o) => o.value)).toEqual(['400', '700']);
    await choose('Weight', '700');
    expect(editorStore.document.fonts?.map((f) => f.weight)).toEqual([400, 700]);
    expect(geometry().fontWeight).toBe(700);
    // Ya embebida, la familia deja de estar en el grupo del sistema y se elige como cualquier otra.
    expect(select('Font').querySelector('optgroup')).toBeNull();
  });

  it('sin la API un mensaje claro remite a Assets > Load font…', async () => {
    await choose('Font', scanOption().value);
    expect(editorStore.getState().notice?.tone).toBe('error');
    expect(editorStore.getState().notice?.text).toContain('Assets > Load font…');
    expect(geometry().fontFamily).toBe('Inter');
  });

  it('con el permiso denegado también', async () => {
    (globalThis as { queryLocalFonts?: unknown }).queryLocalFonts = async () => {
      throw Object.assign(new Error('denegado'), { name: 'NotAllowedError' });
    };
    await choose('Font', scanOption().value);
    expect(editorStore.getState().notice?.text).toContain('Sin permiso');
    expect(editorStore.getState().notice?.text).toContain('Assets > Load font…');
  });
});
