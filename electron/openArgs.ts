// Qué proyecto pide abrir la línea de comandos: el doble clic en Windows y Linux llega como argumento.
import path from 'node:path';

const PROJECT_FILE = /\.(animador|anim\.json)$/i;

/** El primer argumento que es un archivo de proyecto (.animador o .anim.json), como ruta absoluta. */
export function projectPathFromArgv(argv: readonly string[], cwd: string): string | null {
  const found = argv.slice(1).find((arg) => !arg.startsWith('-') && PROJECT_FILE.test(arg));
  return found ? path.resolve(cwd, found) : null;
}

export const isProjectPath = (file: string): boolean => PROJECT_FILE.test(file);
