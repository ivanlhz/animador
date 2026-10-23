// Puente entre la app y el proceso principal. Con contextIsolation y sandbox, el renderer solo ve este objeto:
// ni require, ni ipcRenderer, ni el sistema de archivos. Cada método es un canal fijo.
import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopApi, DesktopCommand, DesktopFile } from '../src/platform/desktopApi';

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const wrapped = (_event: Electron.IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, wrapped);
  return () => ipcRenderer.removeListener(channel, wrapped);
}

const api: DesktopApi = {
  version: ipcRenderer.sendSync('animador:version') as string,
  platform: process.platform,
  openProject: () => ipcRenderer.invoke('animador:open-project'),
  saveProject: (request) => ipcRenderer.invoke('animador:save-project', request),
  saveExport: (request) => ipcRenderer.invoke('animador:save-export', request),
  pickFiles: (request) => ipcRenderer.invoke('animador:pick-files', request),
  confirmDiscard: () => ipcRenderer.invoke('animador:confirm-discard'),
  setDocumentState: (state) => ipcRenderer.send('animador:document-state', state),
  closeWindow: () => ipcRenderer.send('animador:close-window'),
  openNotices: () => ipcRenderer.invoke('animador:open-notices'),
  captureWindow: () => ipcRenderer.invoke('animador:capture-window'),
  onCommand: (listener) => subscribe<DesktopCommand>('animador:command', listener),
  onOpenFile: (listener) => subscribe<DesktopFile>('animador:open-file', listener),
  ready: () => ipcRenderer.send('animador:ready'),
};

contextBridge.exposeInMainWorld('animadorDesktop', api);
