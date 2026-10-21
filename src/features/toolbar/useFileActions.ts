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
    input.click();
  });
}

async function pickFile(accept: string): Promise<File | null> {
  return (await pickFiles(accept))[0] ?? null;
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
  const newFile = useCallback(() => {
    if (!window.confirm('¿Empezar un archivo nuevo? Lo que no hayas guardado se perderá.')) return;
    editorStore.loadDocument(createDocument());
  }, []);

  const save = useCallback(() => {
    const name = safeName(editorStore.artboard.name);
    download(`${name}${PROJECT_EXTENSION}`, serializeProject(editorStore.document));
    editorStore.notify('Proyecto guardado');
  }, []);

  const open = useCallback(async () => {
    const file = await pickFile(`${PROJECT_EXTENSION},.json`);
    if (!file) return;
    try {
      const { document, notes } = parseProjectWithNotes(await file.text());
      editorStore.loadDocument(document);
      if (notes.length) editorStore.notify(`${file.name} abierto. ${notes.join(' ')}`, 'error');
      else editorStore.notify(`${file.name} abierto`);
    } catch (error) {
      editorStore.notify(error instanceof Error ? error.message : 'No se pudo abrir el archivo', 'error');
    }
  }, []);

  const importSvgFile = useCallback(async () => {
    const file = await pickFile('.svg,image/svg+xml');
    if (file) insertSvg(file.name, await file.text(), true);
  }, []);

  const importImageFile = useCallback(async () => {
    await importImageFiles(await pickFiles(IMAGE_ACCEPT, true));
  }, []);

  const exportLottieFile = useCallback(async () => {
    await editorStore.ensureDocumentFonts();
    const animation = editorStore.animation;
    const artboard = editorStore.artboard;
    const json = exportLottie(artboard, animation, { images: editorStore.document.images });
    const name = safeName(animation ? `${artboard.name}-${animation.name}` : artboard.name);
    download(`${name}.json`, JSON.stringify(json));
    const warnings = [...exportWarnings(animation, artboard), ...licenseWarnings(editorStore.document, [artboard], 'el Lottie')];
    if (warnings.length) editorStore.notify(`Lottie exportado con avisos. ${warnings.join(' ')}`, 'error');
    else editorStore.notify(animation ? `Lottie de "${animation.name}" exportado` : 'Sin animación seleccionada: Lottie estático exportado');
  }, []);

  const exportRivFile = useCallback(async () => {
    await editorStore.ensureDocumentFonts();
    const { bytes, warnings, notes } = exportRiv(editorStore.document);
    download(`${safeName(editorStore.artboard.name)}.riv`, bytes, 'application/octet-stream');
    if (warnings.length) editorStore.notify(`.riv exportado con avisos. ${[...warnings, ...notes].join(' ')}`, 'error');
    else editorStore.notify(['.riv exportado', ...notes].join('. '));
  }, []);

  /** Fuente local embebida en el documento; con applyTo, se aplica a ese texto en el mismo paso. */
  const loadFontFile = useCallback(async (applyTo?: string) => {
    const file = await pickFile('.ttf,.otf,.woff,font/ttf,font/otf,font/woff');
    if (file) editorStore.addFontAsset(file.name, await file.arrayBuffer(), applyTo);
  }, []);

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
        save();
      } else if (event.code === 'KeyO') {
        event.preventDefault();
        void open();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [save, open]);
}
