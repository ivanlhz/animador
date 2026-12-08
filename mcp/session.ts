// Documentos abiertos durante la sesión (cada uno con su EditorStore y su historial) y las carpetas donde se puede leer y escribir.
import { realpathSync } from 'node:fs';
import path from 'node:path';
import type { AnimDocument } from '../src/model/types';
import { EditorStore } from '../src/store/editorStore';

export interface OpenDocument {
  id: string;
  store: EditorStore;
  /** Archivo .animador del que se abrió o en el que se guardó por última vez. */
  path: string | null;
}

export class Session {
  private readonly documents = new Map<string, OpenDocument>();
  private counter = 0;

  open(document: AnimDocument, filePath: string | null = null): OpenDocument {
    const entry: OpenDocument = { id: `doc${++this.counter}`, store: new EditorStore(document), path: filePath };
    this.documents.set(entry.id, entry);
    return entry;
  }

  get(id: string): OpenDocument {
    const entry = this.documents.get(id);
    if (!entry) {
      const open = [...this.documents.keys()];
      throw new Error(`No hay ningún documento "${id}". ${open.length ? `Abiertos: ${open.join(', ')}.` : 'No hay ninguno abierto: usa doc_new o doc_open.'}`);
    }
    return entry;
  }
}

/** Resuelve la parte que ya existe del camino (enlaces simbólicos incluidos) y añade el resto tal cual. */
function realPathOfNearest(target: string): string {
  const rest: string[] = [];
  let current = target;
  for (;;) {
    try {
      return path.join(realpathSync.native(current), ...rest.reverse());
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return target;
      rest.push(path.basename(current));
      current = parent;
    }
  }
}

/** Carpetas permitidas (ANIMADOR_MCP_ROOTS): ninguna ruta que llegue al servidor sale de ellas. */
export class PathGuard {
  /** Las carpetas permitidas, ya absolutas. */
  readonly roots: string[];

  /** Las carpetas relativas cuelgan de `base` (la carpeta desde la que se lanzó el servidor), no del directorio de trabajo actual. */
  constructor(roots: readonly string[], base: string = process.cwd()) {
    if (roots.length === 0) throw new Error('Hace falta al menos una carpeta permitida (ANIMADOR_MCP_ROOTS)');
    this.roots = roots.map((root) => realPathOfNearest(path.resolve(base, root)));
  }

  /** Las rutas relativas cuelgan de la primera carpeta permitida. */
  resolve(requested: string): string {
    const absolute = realPathOfNearest(path.resolve(this.roots[0], requested));
    const inside = this.roots.some((root) => {
      const relative = path.relative(root, absolute);
      return relative === '' || (!path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..');
    });
    if (!inside) throw new Error(`${requested}: fuera de las carpetas permitidas (${this.roots.join(', ')}). Se cambian con ANIMADOR_MCP_ROOTS.`);
    return absolute;
  }
}
