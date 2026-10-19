// Formato de proyecto .anim.json y autoguardado en localStorage.
import type { AnimDocument, Animation, Artboard, SceneNode } from '../model/types';

export const PROJECT_FORMAT = 'animador';
export const PROJECT_EXTENSION = '.anim.json';
export const AUTOSAVE_KEY = 'animador:autosave';

interface ProjectFile {
  format: typeof PROJECT_FORMAT;
  version: 1;
  savedAt: string;
  document: AnimDocument;
}

export function serializeProject(document: AnimDocument): string {
  const file: ProjectFile = { format: PROJECT_FORMAT, version: 1, savedAt: new Date().toISOString(), document };
  return JSON.stringify(file, null, 2);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function assertNode(node: unknown, path: string): asserts node is SceneNode {
  if (!isObject(node) || typeof node.id !== 'string' || (node.type !== 'shape' && node.type !== 'group')) {
    throw new Error(`Capa no válida en ${path}`);
  }
  const transform = node.transform;
  if (!isObject(transform) || !['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity', 'originX', 'originY'].every((k) => isNumber(transform[k]))) {
    throw new Error(`Transform no válido en ${path}`);
  }
  if (node.locked !== undefined && typeof node.locked !== 'boolean') throw new Error(`Bloqueo no válido en ${path}`);
  for (const key of ['lockAspect', 'lockScale'] as const) {
    if (node[key] !== undefined && typeof node[key] !== 'boolean') throw new Error(`Proporción no válida en ${path}`);
  }
  if (node.type === 'group') {
    if (!Array.isArray(node.children)) throw new Error(`Grupo sin children en ${path}`);
    node.children.forEach((child, i) => assertNode(child, `${path}.children[${i}]`));
  } else if (!isObject(node.geometry) || !isObject(node.fill) || !isObject(node.stroke) || !isObject(node.trim)) {
    throw new Error(`Forma incompleta en ${path}`);
  }
}

function assertAnimation(animation: unknown, path: string): asserts animation is Animation {
  if (!isObject(animation) || typeof animation.id !== 'string' || !isNumber(animation.fps) || !isNumber(animation.durationFrames) || !Array.isArray(animation.tracks)) {
    throw new Error(`Animación no válida en ${path}`);
  }
}

function assertArtboard(artboard: unknown, path: string): asserts artboard is Artboard {
  if (!isObject(artboard) || typeof artboard.id !== 'string' || !isNumber(artboard.width) || !isNumber(artboard.height)) {
    throw new Error(`Artboard no válido en ${path}`);
  }
  if (artboard.lockAspect !== undefined && typeof artboard.lockAspect !== 'boolean') throw new Error(`Proporción no válida en ${path}`);
  if (!Array.isArray(artboard.children) || !Array.isArray(artboard.animations)) throw new Error(`Artboard incompleto en ${path}`);
  artboard.children.forEach((node, i) => assertNode(node, `${path}.children[${i}]`));
  artboard.animations.forEach((animation, i) => assertAnimation(animation, `${path}.animations[${i}]`));
}

/** Lee un .anim.json y valida su estructura. Lanza un Error con mensaje legible. */
export function parseProject(text: string): AnimDocument {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es JSON válido');
  }
  if (!isObject(data) || data.format !== PROJECT_FORMAT) throw new Error('No es un proyecto de animador (.anim.json)');
  if (data.version !== 1) throw new Error(`Versión de proyecto no soportada: ${String(data.version)}`);
  const document = data.document;
  if (!isObject(document) || !Array.isArray(document.artboards) || document.artboards.length === 0) {
    throw new Error('El proyecto no tiene artboards');
  }
  document.artboards.forEach((artboard, i) => assertArtboard(artboard, `artboards[${i}]`));
  const parsed = document as unknown as AnimDocument;
  return { ...parsed, version: 1, defaultInterpolation: parsed.defaultInterpolation ?? { type: 'linear' } };
}

/** Guarda en localStorage. Devuelve false si el navegador lo impide (cuota, modo privado). */
export function writeAutosave(document: AnimDocument, storage: Storage | undefined = globalThis.localStorage): boolean {
  try {
    storage?.setItem(AUTOSAVE_KEY, serializeProject(document));
    return true;
  } catch {
    return false;
  }
}

/** Recupera el autoguardado; si falta o está corrupto, null. */
export function readAutosave(storage: Storage | undefined = globalThis.localStorage): AnimDocument | null {
  try {
    const text = storage?.getItem(AUTOSAVE_KEY);
    return text ? parseProject(text) : null;
  } catch {
    return null;
  }
}
