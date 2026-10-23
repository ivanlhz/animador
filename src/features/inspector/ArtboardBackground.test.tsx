import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportLottie } from '../../export/lottie';
import { classDef } from '../../export/riv/defs';
import { decodeRiv } from '../../export/riv/file';
import { exportRiv } from '../../export/riv/serialize';
import { backgroundIsTranslucent, visibleBackground } from '../../model/background';
import { createArtboard } from '../../model/factory';
import { parseProject, serializeProject } from '../../persistence/projectFile';
import { editorStore } from '../../store/useEditor';
import { ArtboardInspector } from './ArtboardInspector';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('fondo del artboard: modelo y exportación', () => {
  it('visibleBackground: Fill quitado o alfa 0 = null; el color se conserva', () => {
    const artboard = createArtboard();
    artboard.background = [0.2, 0.4, 0.6, 1];
    expect(visibleBackground(artboard)).toEqual([0.2, 0.4, 0.6, 1]);
    expect(backgroundIsTranslucent(artboard)).toBe(false);
    artboard.background[3] = 0.5;
    expect(backgroundIsTranslucent(artboard)).toBe(true);
    artboard.background[3] = 0;
    expect(visibleBackground(artboard)).toBeNull();
    artboard.background[3] = 1;
    artboard.backgroundEnabled = false;
    expect(visibleBackground(artboard)).toBeNull();
    expect(backgroundIsTranslucent(artboard)).toBe(true);
  });

  it('Lottie: sin capa de fondo si el Fill está quitado, con ella si no', () => {
    const artboard = createArtboard();
    expect(exportLottie(artboard, null).layers.map((l) => l.nm)).toContain('Background');
    artboard.backgroundEnabled = false;
    expect(exportLottie(artboard, null).layers.map((l) => l.nm)).not.toContain('Background');
  });

  it('.riv: el Fill del artboard solo está si hay fondo visible', () => {
    const fills = (artboard: ReturnType<typeof createArtboard>) =>
      decodeRiv(exportRiv({ version: 2 as const, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' } }).bytes).objects.filter((o) => o.typeKey === classDef('Fill').typeKey).length;
    const artboard = createArtboard();
    expect(fills(artboard)).toBe(1);
    artboard.backgroundEnabled = false;
    expect(fills(artboard)).toBe(0);
    artboard.backgroundEnabled = undefined;
    artboard.background = [1, 1, 1, 0];
    expect(fills(artboard)).toBe(0);
  });

  it('se guarda en el .anim.json y un documento antiguo (sin el campo) sigue teniendo fondo', () => {
    const artboard = createArtboard();
    artboard.backgroundEnabled = false;
    const document = { version: 2 as const, viewModels: [], artboards: [artboard], defaultInterpolation: { type: 'linear' as const } };
    expect(parseProject(serializeProject(document)).artboards[0].backgroundEnabled).toBe(false);
    const old = JSON.parse(serializeProject({ ...document, artboards: [createArtboard()] }));
    expect('backgroundEnabled' in old.document.artboards[0]).toBe(false);
    expect(visibleBackground(parseProject(JSON.stringify(old)).artboards[0])).not.toBeNull();
  });
});

describe('ArtboardInspector: ojo del fondo', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  });

  it('quitar y poner el fondo conserva el último color', () => {
    editorStore.updateActiveArtboard((a) => (a.background = [0.1, 0.2, 0.3, 0.8]));
    act(() => root.render(<ArtboardInspector />));
    const eye = () => host.querySelector<HTMLButtonElement>('button[aria-label="Quitar el fondo"], button[aria-label="Poner el fondo"]')!;
    expect(eye().getAttribute('aria-label')).toBe('Quitar el fondo');
    act(() => eye().click());
    expect(editorStore.artboard.backgroundEnabled).toBe(false);
    expect(eye().getAttribute('aria-label')).toBe('Poner el fondo');
    expect(host.textContent).toContain('Sin fondo');
    act(() => eye().click());
    expect(editorStore.artboard.backgroundEnabled).toBeUndefined();
    expect(editorStore.artboard.background).toEqual([0.1, 0.2, 0.3, 0.8]);
  });

  it('si el alfa era 0, ponerlo vuelve con alfa 1 para que se vea', () => {
    editorStore.updateActiveArtboard((a) => {
      a.background = [0.1, 0.2, 0.3, 0];
      a.backgroundEnabled = false;
    });
    act(() => root.render(<ArtboardInspector />));
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Poner el fondo"]')!.click());
    expect(editorStore.artboard.background).toEqual([0.1, 0.2, 0.3, 1]);
  });
});
