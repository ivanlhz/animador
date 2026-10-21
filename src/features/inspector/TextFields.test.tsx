// El selector de fuentes del Inspector de texto: el catálogo agrupado por estilo, cada nombre en su propia fuente,
// y las fuentes locales embebidas aparte.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findNode } from '../../model/tree';
import type { ShapeNode, TextGeometry } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { CATALOG, FONT_CATEGORIES } from '../../text/catalog';
import { bundledFontBytes, syncDocumentFonts } from '../../text/fonts';
import { TextFields } from './TextFields';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let nodeId: string;

const geometry = () => (findNode(editorStore.artboard, nodeId) as ShapeNode).geometry as TextGeometry;
const render = () => act(() => root.render(<TextFields nodeId={nodeId} geometry={geometry()} />));
const picker = () => host.querySelector<HTMLButtonElement>('button[aria-label="Font"]')!;
const openPicker = () => act(() => picker().click());
const options = () => [...host.querySelectorAll<HTMLElement>('[role="option"]')];
const groups = () => [...host.querySelectorAll<HTMLElement>('[role="listbox"] [role="group"]')];

beforeEach(() => {
  nodeId = editorStore.addText([10, 10]);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  render();
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  syncDocumentFonts(undefined);
});

describe('selector de fuentes con el catálogo', () => {
  it('cerrado enseña la familia actual en su propia fuente', () => {
    expect(picker().textContent).toBe('Inter');
    expect(picker().style.fontFamily).toContain('Inter');
  });

  it('abierto agrupa por estilo (Sans, Serif, Display, Redondeadas, Mono, Pixel) y ofrece todas las del catálogo', () => {
    openPicker();
    expect(groups().map((g) => g.getAttribute('aria-label'))).toEqual(FONT_CATEGORIES.map((c) => c.label));
    const names = options().map((o) => o.textContent);
    for (const entry of CATALOG) expect(names).toContain(entry.family);
    expect(names).toEqual(expect.arrayContaining(['Inter', 'Space Grotesk']));
    const sans = groups()[0];
    expect([...sans.querySelectorAll('[role="option"]')].map((o) => o.textContent)).toEqual(expect.arrayContaining(['Inter', 'Space Grotesk', 'Roboto', 'Poppins']));
    expect(groups()[3].textContent).toContain('Fredoka');
    expect(groups()[5].textContent).toContain('Press Start 2P');
  });

  it('cada opción pinta su nombre en su propia fuente', () => {
    openPicker();
    for (const option of options()) expect(option.style.fontFamily).toContain(option.textContent!);
  });

  it('elegir una del catálogo la aplica al texto y el Weight ofrece sus pesos', async () => {
    openPicker();
    await act(async () => {
      options().find((o) => o.textContent === 'Fredoka')!.click();
    });
    render();
    expect(geometry().fontFamily).toBe('Fredoka');
    expect(picker().textContent).toBe('Fredoka');
    expect([...host.querySelectorAll<HTMLOptionElement>('select[aria-label="Weight"] option')].map((o) => o.value)).toEqual(['400', '700']);
  });

  it('una de un solo peso pasa el texto en Bold a su Regular', async () => {
    await act(async () => editorStore.setTextStyle(nodeId, { fontWeight: 700 }));
    render();
    openPicker();
    await act(async () => {
      options().find((o) => o.textContent === 'Press Start 2P')!.click();
    });
    render();
    expect(geometry()).toMatchObject({ fontFamily: 'Press Start 2P', fontWeight: 400 });
    expect([...host.querySelectorAll<HTMLOptionElement>('select[aria-label="Weight"] option')].map((o) => o.value)).toEqual(['400']);
  });

  it('una fuente local embebida va en su grupo aparte', async () => {
    const bytes = bundledFontBytes('inter-latin-400-normal.woff');
    act(() => {
      editorStore.addFontAsset('MiFuente.woff', bytes, nodeId);
    });
    render();
    openPicker();
    const local = groups().find((g) => g.getAttribute('aria-label') === 'Locales');
    expect(local).toBeDefined();
    expect(local!.querySelectorAll('[role="option"]').length).toBe(1);
  });
});
