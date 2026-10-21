// Lista propia de proyectos recientes, en userData. app.addRecentDocument alimenta el menú del sistema (Windows y
// macOS), pero no existe en Linux ni se puede leer de vuelta, y File > Open Recent necesita la lista.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const MAX_RECENT = 10;

export class RecentFiles {
  private files: string[] = [];

  constructor(
    private readonly storage: string,
    private readonly limit = MAX_RECENT,
  ) {
    try {
      const data: unknown = JSON.parse(readFileSync(storage, 'utf8'));
      if (Array.isArray(data)) this.files = data.filter((f): f is string => typeof f === 'string').slice(0, limit);
    } catch {
      // Sin lista todavía, o ilegible: se empieza vacía.
    }
  }

  /** Los recientes que siguen existiendo, el más nuevo primero. */
  list(): string[] {
    return this.files.filter((file) => existsSync(file));
  }

  add(file: string): void {
    this.files = [file, ...this.files.filter((f) => f !== file)].slice(0, this.limit);
    this.persist();
  }

  remove(file: string): void {
    this.files = this.files.filter((f) => f !== file);
    this.persist();
  }

  clear(): void {
    this.files = [];
    this.persist();
  }

  private persist(): void {
    mkdirSync(path.dirname(this.storage), { recursive: true });
    writeFileSync(this.storage, JSON.stringify(this.files));
  }
}
