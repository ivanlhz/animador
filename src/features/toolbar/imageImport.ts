import { useEffect } from 'react';
import type { Vec2 } from '../../model/types';
import { editorStore } from '../../store/useEditor';

export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';

const isImageFile = (file: File) => /^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);

/**
 * Importa archivos de imagen como capas (todos a la vez, un solo paso de deshacer). Lo que no es PNG, JPG o WebP
 * se avisa y se salta. `at` es el punto del artboard donde se centran; sin él, el centro del artboard.
 */
export async function importImageFiles(files: File[], at?: Vec2): Promise<string[]> {
  const images = files.filter(isImageFile);
  const skipped = files.filter((file) => !isImageFile(file));
  if (images.length === 0) {
    if (skipped.length > 0) editorStore.notify(`${skipped.map((file) => file.name).join(', ')}: no es una imagen que animador pueda importar (PNG, JPG o WebP)`, 'error');
    return [];
  }
  const loaded = await Promise.all(images.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
  const ids = editorStore.addImages(loaded, at);
  if (skipped.length > 0) editorStore.notify(`${skipped.map((file) => file.name).join(', ')}: no es una imagen que animador pueda importar (PNG, JPG o WebP)`, 'error');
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
