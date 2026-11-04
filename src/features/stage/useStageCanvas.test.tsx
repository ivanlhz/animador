import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDocument, createText } from '../../model/factory';
import type { AnimDocument, TextGeometry } from '../../model/types';
import { withEmptyCatalog } from '../../text/testing/emptyCatalog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** jsdom no mide: el Stage recibe un tamaño fijo para que su efecto de pintado llegue a pintar. */
class FakeResizeObserver {
  constructor(private callback: (entries: { contentRect: { width: number; height: number } }[]) => void) {}
  observe() {
    this.callback([{ contentRect: { width: 800, height: 600 } }]);
  }
  disconnect() {}
}

/** Contexto 2D que cuenta las llamadas: jsdom no tiene canvas. Cada pintado del Stage empieza por un clearRect. */
function recorder() {
  const calls: string[] = [];
  const ctx = new Proxy({}, { get: (_target, name: string) => (...args: unknown[]) => void calls.push(`${name}(${args.length})`), set: () => true });
  return { ctx, paints: () => calls.filter((c) => c.startsWith('clearRect')).length };
}

/** Los glifos se pintan con Path2D, que jsdom tampoco tiene: uno que acepta cualquier método y no hace nada. */
const FakePath2D = new Proxy(class {}, { construct: () => new Proxy({}, { get: () => () => undefined }) });

function documentWithCatalogText(): AnimDocument {
  const document = createDocument();
  const text = createText('Plimbi', { x: 100, y: 100 });
  (text.geometry as TextGeometry).fontFamily = 'Baloo 2';
  document.artboards[0].children.push(text);
  return document;
}

let root: Root | null = null;

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('Path2D', FakePath2D);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('el Stage y las fuentes del catálogo', () => {
  it('al terminar la descarga de la familia se repinta solo y el layout del texto ya usa esa fuente', async () => {
    const { ctx, paints } = recorder();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    const { modules, fonts, release } = await withEmptyCatalog(async () => ({
      stage: await import('./Stage'),
      store: await import('../../store/useEditor'),
      layout: await import('../../text/layout'),
    }));
    const { editorStore } = modules.store;
    const geometry = () => (editorStore.artboard.children[0] as { geometry: TextGeometry }).geometry;

    root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() => root!.render(<modules.stage.Stage />));
    // Como al abrir con Ctrl+O: el documento llega y la descarga de Baloo 2 queda en marcha.
    act(() => editorStore.loadDocument(documentWithCatalogText()));
    expect(fonts.isFamilyLoaded('Baloo 2')).toBe(false);
    expect(modules.layout.layoutText(geometry()).face.family).toBe('Inter');
    const before = paints();
    expect(before).toBeGreaterThan(0);

    // Sin tocar el Stage (ni rueda ni clic): solo termina la descarga.
    await act(async () => {
      release();
      await vi.waitFor(() => expect(editorStore.getState().fontsVersion).toBe(1));
    });

    expect(fonts.isFamilyLoaded('Baloo 2')).toBe(true);
    expect(paints()).toBeGreaterThan(before);
    expect(modules.layout.layoutText(geometry()).face.family).toBe('Baloo 2');
  });
});
