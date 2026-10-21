// El archivo que se está editando y si tiene cambios sin guardar. El documento es inmutable (cada edición lo
// sustituye), así que "sin guardar" es "el documento actual no es el que se guardó": deshacer hasta ahí vuelve a limpio.
import { useSyncExternalStore } from 'react';
import type { AnimDocument } from '../model/types';
import { editorStore } from '../store/useEditor';
import type { FileRef } from './fileSystem';

export interface FileSessionState {
  name: string | null;
  ref: FileRef | null;
  saved: AnimDocument;
}

type Listener = () => void;

let state: FileSessionState = { name: null, ref: null, saved: editorStore.document };
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((listener) => listener());

export const fileSession = {
  get: (): FileSessionState => state,
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Tras guardar o abrir un archivo: `document` (el que se guardó) es lo que hay en disco. */
  markSaved(name: string | null, ref: FileRef | null, document: AnimDocument = editorStore.document): void {
    state = { name, ref, saved: document };
    emit();
  },
  /** Un documento nuevo, sin nombre ni ubicación. */
  reset(): void {
    state = { name: null, ref: null, saved: editorStore.document };
    emit();
  },
  isDirty: (): boolean => editorStore.document !== state.saved,
};

export const UNTITLED = 'Sin título';

/** Título de la ventana: `*nombre.animador - animador` si hay cambios sin guardar. */
export function windowTitle(name: string | null, dirty: boolean): string {
  return `${dirty ? '*' : ''}${name ?? UNTITLED} - animador`;
}

export function useFileSession(): FileSessionState & { dirty: boolean } {
  const session = useSyncExternalStore(fileSession.subscribe, fileSession.get);
  const document = useSyncExternalStore(editorStore.subscribe, () => editorStore.document);
  return { ...session, dirty: document !== session.saved };
}
