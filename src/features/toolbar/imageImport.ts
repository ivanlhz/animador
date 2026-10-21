import { useEffect, type DragEvent, type RefObject } from 'react';
import type { Vec2 } from '../../model/types';
import { editorStore } from '../../store/useEditor';
import type { Viewport } from '../../store/editorStore';
import { screenToArtboard } from '../stage/stageGeometry';

export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';

const isImageFile = (file: File) => /^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Importa archivos de imagen como capas (todos a la vez, un solo paso de deshacer). Lo que no es PNG, JPG o WebP,
 * o no se puede leer, se avisa y se salta. `at` es el punto del artboard donde se centran; sin él, el centro del
 * artboard. Nunca rechaza: se llama desde arrastrar, pegar y el menú sin nadie que recoja el error.
 */
export async function importImageFiles(files: File[], at?: Vec2): Promise<string[]> {
  const images = files.filter(isImageFile);
  const problems = files.filter((file) => !isImageFile(file)).map((file) => `${file.name}: no es una imagen que animador pueda importar (PNG, JPG o WebP)`);
  const read = await Promise.allSettled(images.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
  const loaded = read.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
  read.forEach((result, i) => result.status === 'rejected' && problems.push(`${images[i].name}: no se pudo leer el archivo (${reasonOf(result.reason)})`));
  let ids: string[] = [];
  if (loaded.length > 0) {
    try {
      ids = editorStore.addImages(loaded, at);
    } catch (error) {
      problems.push(`No se pudo importar la imagen: ${reasonOf(error)}`);
    }
  }
  if (problems.length > 0) editorStore.notify(problems.join('. '), 'error');
  return ids;
}

/** Ctrl+V con una imagen en el portapapeles (una captura, una copia desde otro programa): entra centrada en el artboard. */
export function useImagePaste(): void {
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      // En un campo de texto, pegar es del campo.
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const files = Array.from(event.clipboardData?.files ?? []).filter(isImageFile);
      if (files.length === 0) return;
      event.preventDefault();
      void importImageFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);
}

/** Arrastrar archivos de imagen al Stage: caen centrados bajo el puntero. Devuelve los manejadores del contenedor. */
export function useImageDrop(canvasRef: RefObject<HTMLCanvasElement | null>, viewport: Viewport) {
  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (event.dataTransfer.types.includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  };
  const onDrop = (event: DragEvent<HTMLElement>) => {
    const files = Array.from(event.dataTransfer.files);
    if (files.length === 0 || !canvasRef.current) return;
    event.preventDefault();
    const rect = canvasRef.current.getBoundingClientRect();
    void importImageFiles(files, screenToArtboard(viewport, [event.clientX - rect.left, event.clientY - rect.top]));
  };
  return { onDragOver, onDrop };
}
