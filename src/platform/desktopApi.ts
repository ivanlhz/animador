// Contrato entre la app (renderer) y el proceso principal de Electron. El preload expone `window.animadorDesktop`
// con esta forma; en el navegador no existe y la app usa las descargas y el selector de archivos del navegador.

export interface FileFilter {
  name: string;
  /** Sin el punto: ['animador', 'json']. */
  extensions: string[];
}

export interface DesktopFile {
  path: string;
  name: string;
  text: string;
}

export interface DesktopSaved {
  path: string;
  name: string;
}

export interface PickedBytes {
  name: string;
  bytes: Uint8Array;
}

/** Imagen PNG de la ventana, en píxeles físicos: su tamaño dividido por el CSS de la ventana da el factor de escala. */
export interface WindowCapture {
  png: Uint8Array;
  width: number;
  height: number;
}

/** Acciones que el menú nativo (o el cierre de la ventana) pide a la app. */
export type DesktopCommand =
  | 'new'
  | 'open'
  | 'save'
  | 'saveAs'
  | 'saveThenClose'
  | 'importSvg'
  | 'importImage'
  | 'exportLottie'
  | 'exportRiv'
  | 'testLottie'
  | 'preview'
  | 'recover'
  | 'shortcuts'
  | 'about'
  | 'undo'
  | 'redo'
  | 'duplicate'
  | 'group'
  | 'ungroup'
  | 'delete'
  | 'toggleMode';

export interface DesktopApi {
  readonly version: string;
  readonly platform: string;
  /** Diálogo de abrir proyecto; null si se cancela. */
  openProject(): Promise<DesktopFile | null>;
  /** Guarda en `path` (si el proceso principal lo conoce) o abre Guardar como; null si se cancela. */
  saveProject(request: { path: string | null; suggestedName: string; text: string; forceDialog: boolean }): Promise<DesktopSaved | null>;
  /** Diálogo de guardar del sistema para un export (Lottie, .riv); null si se cancela. */
  saveExport(request: { suggestedName: string; data: Uint8Array | string; filters: FileFilter[] }): Promise<DesktopSaved | null>;
  pickFiles(request: { title: string; filters: FileFilter[]; multiple: boolean }): Promise<PickedBytes[]>;
  /** Pregunta si se descartan los cambios sin guardar (diálogo nativo); true si el usuario dice que sí. */
  confirmDiscard(): Promise<boolean>;
  /** Avisa de los cambios sin guardar y del documento abierto (confirmación al cerrar, título del documento en macOS). */
  setDocumentState(state: { dirty: boolean; path: string | null }): void;
  /** Cierra la ventana sin volver a preguntar (tras guardar desde la confirmación de cierre). */
  closeWindow(): void;
  openNotices(): Promise<void>;
  /** Captura de la propia ventana (solo su contenido, nunca otras ventanas ni la pantalla) para la lupa del cuentagotas. */
  captureWindow(): Promise<WindowCapture | null>;
  onCommand(listener: (command: DesktopCommand) => void): () => void;
  /** Un proyecto que llega de fuera: doble clic, argumento de línea de comandos, Abrir reciente. */
  onOpenFile(listener: (file: DesktopFile) => void): () => void;
  /** La app ya escucha: el proceso principal entrega lo que tuviera pendiente (el archivo con el que se arrancó). */
  ready(): void;
}

declare global {
  interface Window {
    animadorDesktop?: DesktopApi;
  }
}
