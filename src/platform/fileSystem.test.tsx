import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFileActions } from '../features/toolbar/useFileActions';
import { createDocument, createGroup } from '../model/factory';
import { editorStore } from '../store/useEditor';
import type { DesktopApi } from './desktopApi';
import { fileSession, windowTitle } from './fileSession';
import { fileSystem } from './fileSystem';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let actions: ReturnType<typeof useFileActions>;
function Harness() {
  actions = useFileActions();
  return null;
}

const desktopApi = (overrides: Partial<DesktopApi> = {}): DesktopApi => ({
  version: '1.2.3',
  platform: 'win32',
  openProject: vi.fn(async () => null),
  saveProject: vi.fn(async (request) => ({ path: request.path ?? 'C:\\proyectos\\nuevo.animador', name: (request.path ?? 'nuevo.animador').split('\\').pop()! })),
  saveExport: vi.fn(async (request) => ({ path: `C:\\out\\${request.suggestedName}`, name: request.suggestedName })),
  pickFiles: vi.fn(async () => []),
  confirmDiscard: vi.fn(async () => true),
  setDocumentState: vi.fn(),
  closeWindow: vi.fn(),
  openNotices: vi.fn(async () => undefined),
  captureWindow: vi.fn(async () => null),
  onCommand: vi.fn(() => () => undefined),
  onOpenFile: vi.fn(() => () => undefined),
  ready: vi.fn(),
  ...overrides,
});

const drawSomething = () => editorStore.insertNode(createGroup());

beforeEach(() => {
  editorStore.loadDocument(createDocument());
  fileSession.reset();
  editorStore.dismissNotice();
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<Harness />));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete window.animadorDesktop;
  document.body.innerHTML = '';
});

describe('puerto de archivos en el navegador', () => {
  const handle = () => {
    const writes: string[] = [];
    return { name: 'mio.animador', writes, createWritable: async () => ({ write: async (data: string) => void writes.push(data), close: async () => undefined }) };
  };

  it('Guardar como con File System Access escribe en el archivo elegido y Guardar lo reutiliza', async () => {
    const chosen = handle();
    vi.stubGlobal('showSaveFilePicker', vi.fn(async () => chosen));
    await act(() => actions.save(true));
    expect(chosen.writes).toHaveLength(1);
    expect(fileSession.get().name).toBe('mio.animador');
    drawSomething();
    expect(fileSession.isDirty()).toBe(true);
    await act(() => actions.save());
    expect(chosen.writes).toHaveLength(2);
    expect(fileSession.isDirty()).toBe(false);
    expect((window as unknown as { showSaveFilePicker: unknown }).showSaveFilePicker).toHaveBeenCalledTimes(1);
  });

  it('cancelar el selector no guarda ni avisa de error', async () => {
    vi.stubGlobal('showSaveFilePicker', vi.fn(async () => Promise.reject(new DOMException('cancelado', 'AbortError'))));
    drawSomething();
    await act(() => actions.save(true));
    expect(editorStore.getState().notice).toBeNull();
    expect(fileSession.isDirty()).toBe(true);
  });

  it('sin File System Access, Guardar y Guardar como descargan el .animador', async () => {
    const createObjectURL = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() });
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    await act(() => actions.save());
    await act(() => actions.save(true));
    expect(names).toEqual(['Artboard.animador', 'Artboard.animador']);
  });

  it('el título lleva el nombre y un * si hay cambios sin guardar', () => {
    expect(windowTitle(null, false)).toBe('Sin título - animador');
    expect(windowTitle('mio.animador', true)).toBe('*mio.animador - animador');
  });
});

describe('puerto de archivos en escritorio', () => {
  it('Guardar pide el diálogo la primera vez y después escribe en la misma ruta', async () => {
    const api = desktopApi();
    window.animadorDesktop = api;
    await act(() => actions.save());
    expect(api.saveProject).toHaveBeenLastCalledWith(expect.objectContaining({ path: null, forceDialog: false, suggestedName: 'Artboard.animador' }));
    expect(fileSession.get().name).toBe('nuevo.animador');
    await act(() => actions.save());
    expect(api.saveProject).toHaveBeenLastCalledWith(expect.objectContaining({ path: 'C:\\proyectos\\nuevo.animador', forceDialog: false }));
    await act(() => actions.save(true));
    expect(api.saveProject).toHaveBeenLastCalledWith(expect.objectContaining({ forceDialog: true }));
  });

  it('un archivo antiguo se ofrece con la extensión nueva al guardar como', async () => {
    const api = desktopApi();
    window.animadorDesktop = api;
    await act(() => actions.openDesktopFile('C:\\viejo.anim.json', 'viejo.anim.json', JSON.stringify({ format: 'animador', version: 1, savedAt: '', document: createDocument() })));
    expect(fileSession.get().name).toBe('viejo.anim.json');
    await act(() => actions.save(true));
    expect(api.saveProject).toHaveBeenLastCalledWith(expect.objectContaining({ path: 'C:\\viejo.anim.json', suggestedName: 'viejo.animador', forceDialog: true }));
  });

  it('cancelar el diálogo de guardar deja el documento con cambios', async () => {
    window.animadorDesktop = desktopApi({ saveProject: vi.fn(async () => null) });
    drawSomething();
    await act(() => actions.save());
    expect(fileSession.isDirty()).toBe(true);
    expect(editorStore.getState().notice).toBeNull();
  });

  it('guardar y cerrar solo cierra si se guardó', async () => {
    const api = desktopApi({ saveProject: vi.fn(async () => null) });
    window.animadorDesktop = api;
    await act(() => actions.saveThenClose());
    expect(api.closeWindow).not.toHaveBeenCalled();
    window.animadorDesktop = desktopApi();
    await act(() => actions.saveThenClose());
    expect(window.animadorDesktop.closeWindow).toHaveBeenCalledTimes(1);
  });

  it('New y Abrir solo preguntan si hay cambios sin guardar', async () => {
    const api = desktopApi();
    window.animadorDesktop = api;
    await act(() => actions.newFile());
    expect(api.confirmDiscard).not.toHaveBeenCalled();
    drawSomething();
    expect(fileSession.isDirty()).toBe(true);
    (api.confirmDiscard as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);
    const before = editorStore.document;
    await act(() => actions.newFile());
    expect(api.confirmDiscard).toHaveBeenCalledTimes(1);
    expect(editorStore.document).toBe(before);
    await act(() => actions.open());
    expect(api.confirmDiscard).toHaveBeenCalledTimes(2);
    expect(api.openProject).toHaveBeenCalledTimes(1);
  });

  it('deshacer hasta lo guardado deja el documento sin cambios pendientes', async () => {
    window.animadorDesktop = desktopApi();
    await act(() => actions.save());
    drawSomething();
    expect(fileSession.isDirty()).toBe(true);
    editorStore.undo();
    expect(fileSession.isDirty()).toBe(false);
  });

  it('los exports abren el diálogo de guardar del sistema y no descargan', async () => {
    const api = desktopApi();
    window.animadorDesktop = api;
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click');
    await act(() => actions.exportRivFile());
    await act(() => actions.exportLottieFile());
    expect(api.saveExport).toHaveBeenCalledTimes(2);
    expect(api.saveExport).toHaveBeenCalledWith(expect.objectContaining({ suggestedName: 'Artboard.riv', filters: [{ name: 'Rive', extensions: ['riv'] }] }));
    expect(anchorClick).not.toHaveBeenCalled();
  });

  it('un export cancelado en el diálogo no avisa de nada', async () => {
    window.animadorDesktop = desktopApi({ saveExport: vi.fn(async () => null) });
    await act(() => actions.exportRivFile());
    expect(editorStore.getState().notice).toBeNull();
  });

  it('elegir archivos en escritorio devuelve Files con los bytes del diálogo', async () => {
    window.animadorDesktop = desktopApi({ pickFiles: vi.fn(async () => [{ name: 'a.svg', bytes: new TextEncoder().encode('<svg/>') }]) });
    const files = await fileSystem().pick({ title: 't', accept: '.svg', filters: [] });
    expect(files).toHaveLength(1);
    expect(files[0].name).toBe('a.svg');
    expect(await files[0].text()).toBe('<svg/>');
  });
});
