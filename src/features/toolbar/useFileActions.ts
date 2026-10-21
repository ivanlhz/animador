import { useCallback, useEffect } from 'react';
import { exportLottie, exportWarnings } from '../../export/lottie';
import { exportRiv } from '../../export/riv/serialize';
import { importSvg } from '../../importers/svgImport';
import { createDocument } from '../../model/factory';
import { licenseWarnings } from '../../text/license';
import { parseProjectWithNotes, PROJECT_EXTENSION, serializeProject } from '../../persistence/projectFile';
import { editorStore } from '../../store/useEditor';
import { IMAGE_ACCEPT, importImageFiles } from './imageImport';

function download(filename: string, content: string | Uint8Array<ArrayBuffer>, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function pickFiles(accept: string, multiple = false): Promise<File[]> {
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

async function pickFile(accept: string): Promise<File | null> {
  return (await pickFiles(accept))[0] ?? null;
}

/**
 * Toda acción de archivo pasa por aquí: lo que falle (un archivo ilegible, una exportación imposible, la memoria) se
 * avisa con una notificación que dice qué se intentaba y por qué falló. Nunca rechaza, así que `void accion()` es seguro.
 */
function guarded<A extends unknown[]>(attempt: string, action: (...args: A) => void | Promise<void>): (...args: A) => Promise<void> {
  return async (...args) => {
    try {
      await action(...args);
    } catch (error) {
      editorStore.notify(`${attempt}: ${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  };
}

const safeName = (name: string) => name.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '') || 'animacion';

/** Inserta un SVG en el centro del artboard activo y lo registra en Assets. */
export function insertSvg(name: string, text: string, registerAsset: boolean): void {
  try {
    const { group } = importSvg(text, name.replace(/\.svg$/i, ''));
    const artboard = editorStore.artboard;
    group.transform.x = artboard.width / 2;
    group.transform.y = artboard.height / 2;
    editorStore.insertNode(group);
    if (registerAsset) editorStore.addAsset(name, text);
    editorStore.notify(`${name} importado`);
  } catch (error) {
    editorStore.notify(error instanceof Error ? error.message : 'No se pudo importar el SVG', 'error');
  }
}

export function useFileActions() {
  const newFile = useCallback(
    guarded('No se pudo empezar un archivo nuevo', () => {
      if (!window.confirm('¿Empezar un archivo nuevo? Lo que no hayas guardado se perderá.')) return;
      editorStore.loadDocument(createDocument());
    }),
    [],
  );

  const save = useCallback(
    guarded('No se pudo guardar el proyecto', () => {
      const name = safeName(editorStore.artboard.name);
      download(`${name}${PROJECT_EXTENSION}`, serializeProject(editorStore.document));
      editorStore.notify('Proyecto guardado');
    }),
    [],
  );

  const open = useCallback(
    guarded('No se pudo abrir el archivo', async () => {
      const file = await pickFile(`${PROJECT_EXTENSION},.json`);
      if (!file) return;
      let opened: ReturnType<typeof parseProjectWithNotes>;
      try {
        opened = parseProjectWithNotes(await file.text());
      } catch (error) {
        throw new Error(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
      editorStore.loadDocument(opened.document);
      if (opened.notes.length) editorStore.notify(`${file.name} abierto. ${opened.notes.join(' ')}`, 'error');
      else editorStore.notify(`${file.name} abierto`);
    }),
    [],
  );

  const importSvgFile = useCallback(
    guarded('No se pudo importar el SVG', async () => {
      const file = await pickFile('.svg,image/svg+xml');
      if (file) insertSvg(file.name, await file.text(), true);
    }),
    [],
  );

  const importImageFile = useCallback(
    guarded('No se pudo importar la imagen', async () => {
      await importImageFiles(await pickFiles(IMAGE_ACCEPT, true));
    }),
    [],
  );

  const exportLottieFile = useCallback(
    guarded('No se pudo exportar el Lottie', async () => {
      await editorStore.ensureDocumentFonts();
      const animation = editorStore.animation;
      const artboard = editorStore.artboard;
      const json = exportLottie(artboard, animation, { images: editorStore.document.images });
      const name = safeName(animation ? `${artboard.name}-${animation.name}` : artboard.name);
      download(`${name}.json`, JSON.stringify(json));
      const warnings = [...exportWarnings(animation, artboard), ...licenseWarnings(editorStore.document, [artboard], 'el Lottie')];
      if (warnings.length) editorStore.notify(`Lottie exportado con avisos. ${warnings.join(' ')}`, 'error');
      else editorStore.notify(animation ? `Lottie de "${animation.name}" exportado` : 'Sin animación seleccionada: Lottie estático exportado');
    }),
    [],
  );

  const exportRivFile = useCallback(
    guarded('No se pudo exportar el .riv', async () => {
      await editorStore.ensureDocumentFonts();
      const { bytes, warnings, notes } = exportRiv(editorStore.document);
      download(`${safeName(editorStore.artboard.name)}.riv`, bytes, 'application/octet-stream');
      if (warnings.length) editorStore.notify(`.riv exportado con avisos. ${[...warnings, ...notes].join(' ')}`, 'error');
      else editorStore.notify(['.riv exportado', ...notes].join('. '));
    }),
    [],
  );

  /** Fuente local embebida en el documento; con applyTo, se aplica a ese texto en el mismo paso. */
  const loadFontFile = useCallback(
    guarded('No se pudo cargar la fuente', async (applyTo?: string) => {
      const file = await pickFile('.ttf,.otf,.woff,font/ttf,font/otf,font/woff');
      if (file) editorStore.addFontAsset(file.name, await file.arrayBuffer(), applyTo);
    }),
    [],
  );

  return { newFile, save, open, importSvgFile, importImageFile, loadFontFile, exportLottieFile, exportRivFile };
}

/** Ctrl+S guarda y Ctrl+O abre. Se monta una sola vez (en App). */
export function useFileShortcuts(): void {
  const { save, open } = useFileActions();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey) return;
      if (event.code === 'KeyS') {
        event.preventDefault();
        void save();
      } else if (event.code === 'KeyO') {
        event.preventDefault();
        void open();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [save, open]);
}
