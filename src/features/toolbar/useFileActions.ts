import { useCallback, useEffect } from 'react';
import { exportLottie, exportWarnings } from '../../export/lottie';
import { exportRiv } from '../../export/riv/serialize';
import { importSvg } from '../../importers/svgImport';
import { createDocument } from '../../model/factory';
import { licenseWarnings } from '../../text/license';
import { LEGACY_PROJECT_EXTENSION, parseProjectWithNotes, PROJECT_EXTENSION, projectBaseName, serializeProject } from '../../persistence/projectFile';
import { fileSession } from '../../platform/fileSession';
import { fileSystem, type FileRef, type PickSpec } from '../../platform/fileSystem';
import { editorStore } from '../../store/useEditor';
import { IMAGE_ACCEPT, importImageFiles } from './imageImport';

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
    const { group, warnings } = importSvg(text, name.replace(/\.svg$/i, ''));
    const artboard = editorStore.artboard;
    group.transform.x = artboard.width / 2;
    group.transform.y = artboard.height / 2;
    editorStore.insertNode(group);
    if (registerAsset) editorStore.addAsset(name, text);
    editorStore.notify(warnings.length ? `${name} importado. ${warnings.join(' ')}` : `${name} importado`);
  } catch (error) {
    editorStore.notify(error instanceof Error ? error.message : 'No se pudo importar el SVG', 'error');
  }
}

const PROJECT_PICK: PickSpec = {
  title: 'Abrir proyecto',
  accept: `${PROJECT_EXTENSION},${LEGACY_PROJECT_EXTENSION},.json`,
  filters: [
    { name: 'Proyecto de animador', extensions: ['animador', 'json'] },
    { name: 'Todos los archivos', extensions: ['*'] },
  ],
};
const SVG_PICK: PickSpec = { title: 'Importar SVG', accept: '.svg,image/svg+xml', filters: [{ name: 'SVG', extensions: ['svg'] }] };
const IMAGE_PICK: PickSpec = {
  title: 'Importar imágenes',
  accept: IMAGE_ACCEPT,
  filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  multiple: true,
};
const FONT_PICK: PickSpec = { title: 'Cargar fuente', accept: '.ttf,.otf,.woff,font/ttf,font/otf,font/woff', filters: [{ name: 'Fuentes', extensions: ['ttf', 'otf', 'woff'] }] };
const LOTTIE_FILTERS = [{ name: 'Lottie JSON', extensions: ['json'] }];
const RIV_FILTERS = [{ name: 'Rive', extensions: ['riv'] }];

const DISCARD_MESSAGE = '¿Empezar un archivo nuevo? Lo que no hayas guardado se perderá.';

/** Nombre con el que se ofrece guardar: el del archivo abierto (con la extensión nueva) o el del artboard. */
function suggestedProjectName(): string {
  const { name } = fileSession.get();
  return `${name ? projectBaseName(name) : safeName(editorStore.artboard.name)}${PROJECT_EXTENSION}`;
}

/** Guarda el documento actual. false si el usuario cancela el diálogo. */
async function saveProject(saveAs: boolean): Promise<boolean> {
  const { ref } = fileSession.get();
  const saving = editorStore.document;
  const saved = await fileSystem().writeProject(serializeProject(saving), suggestedProjectName(), ref, saveAs);
  if (!saved) return false;
  fileSession.markSaved(saved.name, saved.ref, saving);
  editorStore.notify('Proyecto guardado');
  return true;
}

/** Abre un proyecto ya leído: lo valida, lo carga y lo deja como el archivo en curso. */
export async function loadProjectFile(file: File, ref: FileRef | null): Promise<void> {
  let opened: ReturnType<typeof parseProjectWithNotes>;
  try {
    opened = parseProjectWithNotes(await file.text());
  } catch (error) {
    throw new Error(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
  }
  editorStore.loadDocument(opened.document);
  fileSession.markSaved(file.name, ref);
  if (opened.notes.length) editorStore.notify(`${file.name} abierto. ${opened.notes.join(' ')}`, 'error');
  else editorStore.notify(`${file.name} abierto`);
}

/** En escritorio, abrir sobre un documento con cambios pregunta antes; en el navegador no (como siempre). */
const mayReplaceDocument = async () => !fileSystem().desktop || (await fileSystem().confirmDiscard(DISCARD_MESSAGE, fileSession.isDirty()));

export function useFileActions() {
  const newFile = useCallback(
    guarded('No se pudo empezar un archivo nuevo', async () => {
      if (!(await fileSystem().confirmDiscard(DISCARD_MESSAGE, fileSession.isDirty()))) return;
      editorStore.loadDocument(createDocument());
      fileSession.reset();
    }),
    [],
  );

  const save = useCallback(
    guarded('No se pudo guardar el proyecto', async (saveAs: boolean = false) => {
      await saveProject(saveAs);
    }),
    [],
  );

  /** Guarda y, si no se cancela, cierra la ventana: la respuesta "Guardar" de la confirmación de cierre. */
  const saveThenClose = useCallback(
    guarded('No se pudo guardar el proyecto', async () => {
      if (await saveProject(false)) window.animadorDesktop?.closeWindow();
    }),
    [],
  );

  const open = useCallback(
    guarded('No se pudo abrir el archivo', async () => {
      if (!(await mayReplaceDocument())) return;
      const picked = await fileSystem().pickProject(PROJECT_PICK);
      if (picked) await loadProjectFile(picked.file, picked.ref);
    }),
    [],
  );

  /** Un proyecto que llega de fuera (doble clic, línea de comandos, Abrir reciente). */
  const openDesktopFile = useCallback(
    guarded('No se pudo abrir el archivo', async (path: string, name: string, text: string) => {
      if (!(await mayReplaceDocument())) return;
      await loadProjectFile(new File([text], name), { path });
    }),
    [],
  );

  const importSvgFile = useCallback(
    guarded('No se pudo importar el SVG', async () => {
      const file = (await fileSystem().pick(SVG_PICK))[0];
      if (file) insertSvg(file.name, await file.text(), true);
    }),
    [],
  );

  const importImageFile = useCallback(
    guarded('No se pudo importar la imagen', async () => {
      await importImageFiles(await fileSystem().pick(IMAGE_PICK));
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
      if (!(await fileSystem().writeExport(`${name}.json`, JSON.stringify(json), 'application/json', LOTTIE_FILTERS))) return;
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
      if (!(await fileSystem().writeExport(`${safeName(editorStore.artboard.name)}.riv`, bytes, 'application/octet-stream', RIV_FILTERS))) return;
      if (warnings.length) editorStore.notify(`.riv exportado con avisos. ${[...warnings, ...notes].join(' ')}`, 'error');
      else editorStore.notify(['.riv exportado', ...notes].join('. '));
    }),
    [],
  );

  /** Fuente local embebida en el documento; con applyTo, se aplica a ese texto en el mismo paso. */
  const loadFontFile = useCallback(
    guarded('No se pudo cargar la fuente', async (applyTo?: string) => {
      const file = (await fileSystem().pick(FONT_PICK))[0];
      if (file) editorStore.addFontAsset(file.name, await file.arrayBuffer(), applyTo);
    }),
    [],
  );

  return { newFile, save, saveThenClose, open, openDesktopFile, importSvgFile, importImageFile, loadFontFile, exportLottieFile, exportRivFile };
}

/** Atajos de archivo del editor. El menú nativo de escritorio usa los mismos (un test comprueba que coinciden). */
export const FILE_SHORTCUTS = [
  { combo: 'Ctrl + S', code: 'KeyS', shift: false, action: 'save' },
  { combo: 'Ctrl + Shift + S', code: 'KeyS', shift: true, action: 'saveAs' },
  { combo: 'Ctrl + O', code: 'KeyO', shift: false, action: 'open' },
] as const;

export function fileShortcutFor(event: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'code'>) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return undefined;
  return FILE_SHORTCUTS.find((s) => s.code === event.code && s.shift === event.shiftKey);
}

/** Ctrl+S guarda, Ctrl+Shift+S guarda como y Ctrl+O abre. Se monta una sola vez (en App). */
export function useFileShortcuts(): void {
  const { save, open } = useFileActions();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const shortcut = fileShortcutFor(event);
      if (!shortcut) return;
      event.preventDefault();
      if (shortcut.action === 'open') void open();
      else void save(shortcut.action === 'saveAs');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [save, open]);
}
