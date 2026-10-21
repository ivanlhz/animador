// Puerto de archivos: la app pide "abrir", "guardar" o "elegir" sin saber si está en el navegador o en Electron.
// En el navegador: descargas, <input type=file> y, si existe la File System Access API, guardar en el mismo
// archivo. En escritorio: los diálogos y el disco del proceso principal, por el preload.
import type { DesktopApi, FileFilter } from './desktopApi';

interface WritableHandle {
  readonly name: string;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}

/** Dónde vive un proyecto abierto o guardado. En el navegador sin File System Access no hay referencia. */
export interface FileRef {
  path?: string;
  handle?: WritableHandle;
}

export interface SavedFile {
  name: string;
  ref: FileRef | null;
}

export interface PickSpec {
  title: string;
  /** Atributo `accept` del selector del navegador. */
  accept: string;
  /** Filtros del diálogo nativo. */
  filters: FileFilter[];
  multiple?: boolean;
}

export interface FileSystemPort {
  readonly desktop: boolean;
  pick(spec: PickSpec): Promise<File[]>;
  pickProject(spec: PickSpec): Promise<{ file: File; ref: FileRef | null } | null>;
  /** Guarda el proyecto. Con `ref` escribe en el mismo archivo; con `saveAs` (o sin `ref`, en escritorio) abre el diálogo. null si se cancela. */
  writeProject(text: string, suggestedName: string, ref: FileRef | null, saveAs: boolean): Promise<SavedFile | null>;
  /** Un export (Lottie, .riv): descarga en el navegador, diálogo de guardar en escritorio. Devuelve false si se cancela. */
  writeExport(suggestedName: string, data: string | Uint8Array<ArrayBuffer>, mime: string, filters: FileFilter[]): Promise<boolean>;
  /** Pregunta si se tira el trabajo sin guardar. */
  confirmDiscard(message: string, dirty: boolean): Promise<boolean>;
}

interface SavePickerWindow {
  showSaveFilePicker?: (options: { suggestedName?: string; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<WritableHandle>;
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

function download(filename: string, content: string | Uint8Array<ArrayBuffer>, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function pickFromInput(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    // Sin esto, cancelar el selector dejaba la promesa pendiente para siempre.
    input.oncancel = () => resolve([]);
    input.click();
  });
}

async function writeThrough(handle: WritableHandle, text: string): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}

const webFileSystem: FileSystemPort = {
  desktop: false,
  pick: (spec) => pickFromInput(spec.accept, spec.multiple ?? false),
  async pickProject(spec) {
    const file = (await pickFromInput(spec.accept, false))[0];
    return file ? { file, ref: null } : null;
  },
  async writeProject(text, suggestedName, ref, saveAs) {
    if (ref?.handle && !saveAs) {
      await writeThrough(ref.handle, text);
      return { name: ref.handle.name, ref };
    }
    const picker = (window as SavePickerWindow).showSaveFilePicker;
    if (saveAs && picker) {
      try {
        const handle = await picker.call(window, {
          suggestedName,
          types: [{ description: 'Proyecto de animador', accept: { 'application/json': ['.animador', '.anim.json'] } }],
        });
        await writeThrough(handle, text);
        return { name: handle.name, ref: { handle } };
      } catch (error) {
        if (isAbort(error)) return null;
        throw error;
      }
    }
    download(suggestedName, text, 'application/json');
    return { name: suggestedName, ref: null };
  },
  async writeExport(suggestedName, data, mime) {
    download(suggestedName, data, mime);
    return true;
  },
  async confirmDiscard(message) {
    return window.confirm(message);
  },
};

function desktopFileSystem(api: DesktopApi): FileSystemPort {
  return {
    desktop: true,
    async pick(spec) {
      const picked = await api.pickFiles({ title: spec.title, filters: spec.filters, multiple: spec.multiple ?? false });
      return picked.map((p) => new File([p.bytes as Uint8Array<ArrayBuffer>], p.name));
    },
    async pickProject() {
      const opened = await api.openProject();
      return opened ? { file: new File([opened.text], opened.name), ref: { path: opened.path } } : null;
    },
    async writeProject(text, suggestedName, ref, saveAs) {
      const saved = await api.saveProject({ path: ref?.path ?? null, suggestedName, text, forceDialog: saveAs });
      return saved ? { name: saved.name, ref: { path: saved.path } } : null;
    },
    async writeExport(suggestedName, data, _mime, filters) {
      return (await api.saveExport({ suggestedName, data, filters })) !== null;
    },
    async confirmDiscard(_message, dirty) {
      return dirty ? api.confirmDiscard() : true;
    },
  };
}

/** El puerto del entorno actual. Se resuelve en cada llamada: los tests pueden poner o quitar `window.animadorDesktop`. */
export function fileSystem(): FileSystemPort {
  return window.animadorDesktop ? desktopFileSystem(window.animadorDesktop) : webFileSystem;
}
