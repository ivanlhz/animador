import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestPng } from '../../importers/testing/pngFixture';
import { createDocument, createImage } from '../../model/factory';
import type { ImageAsset } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import { bytesToBase64 } from '../../text/fonts';
import { importImageFiles } from './imageImport';
import { useFileActions } from './useFileActions';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let actions: ReturnType<typeof useFileActions>;
function Harness() {
  actions = useFileActions();
  return null;
}

/** El selector de archivos de jsdom no hace nada: lo sustituimos por uno que "elige" estos archivos (o cancela). */
function pickWith(files: unknown[] | 'cancel') {
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
    if (files === 'cancel') this.oncancel?.(new Event('cancel'));
    else {
      Object.defineProperty(this, 'files', { value: files });
      this.onchange?.(new Event('change'));
    }
  });
}

const notice = () => editorStore.getState().notice;
const broken: ImageAsset = { id: 'img_rota', name: 'rota.png', format: 'png', width: 48, height: 40, data: 'AAAA' };
const stubDownload = () => {
  const createObjectURL = vi.fn(() => 'blob:x');
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  return createObjectURL;
};

beforeEach(() => {
  editorStore.loadDocument(createDocument());
  editorStore.dismissNotice();
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<Harness />));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

function documentWithBrokenImage() {
  const next = createDocument();
  next.images = [broken];
  next.artboards[0].children.push(createImage(broken));
  return next;
}

describe('las acciones de archivo nunca dejan un error sin avisar', () => {
  it('exportar el .riv con una imagen dañada en uso: no descarga y avisa de cuál es', async () => {
    const download = stubDownload();
    editorStore.loadDocument(documentWithBrokenImage());
    await act(() => actions.exportRivFile());
    expect(download).not.toHaveBeenCalled();
    expect(notice()).toMatchObject({ tone: 'error' });
    expect(notice()!.text).toContain('No se pudo exportar el .riv');
    expect(notice()!.text).toContain('"rota.png"');
  });

  it('exportar el Lottie con una imagen dañada en uso: lo mismo', async () => {
    const download = stubDownload();
    editorStore.loadDocument(documentWithBrokenImage());
    await act(() => actions.exportLottieFile());
    expect(download).not.toHaveBeenCalled();
    expect(notice()!.text).toContain('No se pudo exportar el Lottie');
    expect(notice()!.text).toContain('"rota.png"');
  });

  it('exportar un documento sano descarga y avisa de que salió bien', async () => {
    const download = stubDownload();
    await act(() => actions.exportRivFile());
    expect(download).toHaveBeenCalledTimes(1);
    expect(notice()).toMatchObject({ tone: 'info', text: '.riv exportado' });
  });

  it('guardar: si la descarga falla, avisa', async () => {
    vi.stubGlobal('URL', {
      createObjectURL: () => {
        throw new Error('sin memoria');
      },
      revokeObjectURL: vi.fn(),
    });
    await act(() => actions.save());
    expect(notice()).toMatchObject({ tone: 'error', text: 'No se pudo guardar el proyecto: sin memoria' });
  });

  it('abrir un archivo que no es un proyecto: dice cuál y por qué', async () => {
    pickWith([new File(['esto no es json'], 'mio.anim.json')]);
    await act(() => actions.open());
    expect(notice()).toMatchObject({ tone: 'error', text: 'No se pudo abrir el archivo: mio.anim.json: El archivo no es JSON válido' });
  });

  it('abrir un archivo que no se puede leer: avisa en vez de rechazar', async () => {
    pickWith([{ name: 'x.anim.json', text: () => Promise.reject(new Error('el disco falló')) }]);
    await act(() => actions.open());
    expect(notice()!.text).toBe('No se pudo abrir el archivo: x.anim.json: el disco falló');
  });

  it('abrir un proyecto con una imagen dañada lo abre y avisa de la imagen', async () => {
    const text = JSON.stringify({ format: 'animador', version: 1, savedAt: new Date().toISOString(), document: documentWithBrokenImage() });
    pickWith([new File([text], 'con-imagen.anim.json')]);
    await act(() => actions.open());
    expect(editorStore.document.images).toHaveLength(1);
    expect(notice()).toMatchObject({ tone: 'error' });
    expect(notice()!.text).toContain('con-imagen.anim.json abierto');
    expect(notice()!.text).toContain('"rota.png"');
  });

  it('cancelar el selector no deja la acción colgada', async () => {
    pickWith('cancel');
    await act(() => actions.open());
    await act(() => actions.importImageFile());
    await act(() => actions.importSvgFile());
    await act(() => actions.loadFontFile());
    expect(notice()).toBeNull();
  });

  it('importar un SVG ilegible o una fuente ilegible: avisa', async () => {
    pickWith([{ name: 'a.svg', text: () => Promise.reject(new Error('lectura rota')) }]);
    await act(() => actions.importSvgFile());
    expect(notice()!.text).toBe('No se pudo importar el SVG: lectura rota');
    pickWith([{ name: 'a.ttf', arrayBuffer: () => Promise.reject(new Error('lectura rota')) }]);
    await act(() => actions.loadFontFile());
    expect(notice()!.text).toBe('No se pudo cargar la fuente: lectura rota');
  });

  it('importar una fuente que no es una fuente: avisa', async () => {
    pickWith([new File([new Uint8Array(40)], 'basura.ttf')]);
    await act(() => actions.loadFontFile());
    expect(notice()).toMatchObject({ tone: 'error' });
  });
});

describe('importar imágenes', () => {
  it('un archivo ilegible se salta con aviso y los demás entran', async () => {
    const good = new File([makeTestPng(8, 8).slice()], 'bien.png', { type: 'image/png' });
    const unreadable = { name: 'rota.png', type: 'image/png', arrayBuffer: () => Promise.reject(new Error('lectura rota')) } as unknown as File;
    const ids = await importImageFiles([good, unreadable]);
    expect(ids).toHaveLength(1);
    expect(notice()).toMatchObject({ tone: 'error' });
    expect(notice()!.text).toContain('rota.png: no se pudo leer el archivo (lectura rota)');
    expect(editorStore.document.images![0].data).toBe(bytesToBase64(makeTestPng(8, 8)));
  });

  it('bytes que no son una imagen: el aviso dice cuál', async () => {
    const ids = await importImageFiles([new File([new Uint8Array(100)], 'falsa.png', { type: 'image/png' })]);
    expect(ids).toEqual([]);
    expect(notice()!.text).toContain('falsa.png');
  });

  it('si el store revienta al importar, no rechaza: avisa', async () => {
    vi.spyOn(editorStore, 'addImages').mockImplementation(() => {
      throw new Error('Invalid string length');
    });
    const ids = await importImageFiles([new File([makeTestPng(8, 8).slice()], 'enorme.png', { type: 'image/png' })]);
    expect(ids).toEqual([]);
    expect(notice()!.text).toContain('No se pudo importar la imagen: Invalid string length');
  });
});
