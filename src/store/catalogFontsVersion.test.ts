import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDocument, createText } from '../model/factory';
import type { AnimDocument, TextGeometry } from '../model/types';
import { withEmptyCatalog } from '../text/testing/emptyCatalog';

/** Un documento con un texto en una familia del catálogo (como plimbi.anim.json, en Baloo 2). */
function documentWithCatalogText(): AnimDocument {
  const document = createDocument();
  const text = createText('Plimbi');
  (text.geometry as TextGeometry).fontFamily = 'Baloo 2';
  document.artboards[0].children.push(text);
  return document;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('fontsVersion al descargar el catálogo', () => {
  it('sube cuando termina la descarga y no retrocede al cargar otro documento', async () => {
    const { modules, fonts, release } = await withEmptyCatalog(() => import('./editorStore'));
    expect(fonts.isFamilyLoaded('Baloo 2')).toBe(false);
    const store = new modules.EditorStore(documentWithCatalogText());
    expect(store.getState().fontsVersion).toBe(0);

    release();
    await vi.waitFor(() => expect(store.getState().fontsVersion).toBe(1));
    expect(fonts.isFamilyLoaded('Baloo 2')).toBe(true);

    // Abrir otro documento rehace el estado, pero el contador sigue adelante: un suscriptor que vio 1 no puede volver a ver 0.
    store.loadDocument(createDocument());
    expect(store.getState().fontsVersion).toBe(1);
    store.loadDocument(documentWithCatalogText());
    expect(store.getState().fontsVersion).toBe(1);
  });
});
