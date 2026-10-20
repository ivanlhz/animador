// Fuentes instaladas en el sistema, solo las de licencia SIL OFL, con la Local Font Access API
// (window.queryLocalFonts, Chrome y Edge, pide permiso). queryLocalFonts da la lista sin bytes; para saber
// la licencia de cada fuente se lee de su archivo solo el directorio de tablas y las tablas `name` y `OS/2`
// (unos KB, no el archivo entero), con unas pocas lecturas a la vez y cediendo el hilo entre tandas.
// El resultado se guarda por postScriptName mientras dure la sesión.
import { licenseFromNameTable } from './license';

/** Lo que usamos de FontData (Local Font Access API). */
export interface LocalFontData {
  family: string;
  fullName: string;
  postscriptName: string;
  style: string;
  blob(): Promise<Blob>;
}

export interface SystemFace {
  postscriptName: string;
  style: string;
  /** usWeightClass de la tabla OS/2 (400 si no la tiene). */
  weight: number;
  data: LocalFontData;
}

export interface SystemFamily {
  family: string;
  faces: SystemFace[];
}

export type SystemFontsState =
  | { status: 'idle' }
  | { status: 'scanning'; done: number; total: number }
  | { status: 'ready'; families: SystemFamily[] }
  | { status: 'unsupported' }
  | { status: 'denied' };

export type QueryLocalFonts = () => Promise<LocalFontData[]>;

/** La función del navegador, o undefined si no existe. */
export function browserQuery(): QueryLocalFonts | undefined {
  const query = (globalThis as { queryLocalFonts?: QueryLocalFonts }).queryLocalFonts;
  return typeof query === 'function' ? () => query.call(globalThis) : undefined;
}

export const SYSTEM_FONTS_HINT = 'Carga el archivo de la fuente con Assets > Load font…';

export function systemFontsMessage(state: SystemFontsState): string {
  if (state.status === 'unsupported') return `Este navegador no permite leer las fuentes del sistema (hace falta Chrome o Edge). ${SYSTEM_FONTS_HINT}`;
  if (state.status === 'denied') return `Sin permiso para leer las fuentes del sistema. ${SYSTEM_FONTS_HINT}`;
  if (state.status === 'ready') return state.families.length ? `${state.families.length} familias OFL del sistema` : `No hay fuentes con licencia OFL en el sistema. ${SYSTEM_FONTS_HINT}`;
  return '';
}

const tag = (view: DataView, offset: number) => String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));

interface FaceInfo {
  ofl: boolean;
  weight: number;
}

/** Por postScriptName: null si el archivo no sirve (colección .ttc o WOFF). Un error de lectura no se cachea: se reintenta en el siguiente escaneo. */
const infoCache = new Map<string, FaceInfo | null>();

/** Licencia y peso de una fuente local leyendo solo sus tablas name y OS/2. */
export async function readFaceInfo(data: LocalFontData): Promise<FaceInfo | null> {
  if (infoCache.has(data.postscriptName)) return infoCache.get(data.postscriptName)!;
  let info: FaceInfo | null = null;
  try {
    const blob = await data.blob();
    const head = new DataView(await blob.slice(0, 4096).arrayBuffer());
    const signature = head.byteLength >= 4 ? tag(head, 0) : '';
    // Solo .ttf y .otf sueltos: las colecciones y el WOFF no se pueden embeber tal cual.
    if (signature === '\0\x01\0\0' || signature === 'OTTO' || signature === 'true') {
      const count = head.getUint16(4);
      const tables = new Map<string, { offset: number; length: number }>();
      for (let i = 0; i < count && 12 + i * 16 + 16 <= head.byteLength; i++) {
        const record = 12 + i * 16;
        tables.set(tag(head, record), { offset: head.getUint32(record + 8), length: head.getUint32(record + 12) });
      }
      const slice = async (name: string, max: number) => {
        const table = tables.get(name);
        return table ? new DataView(await blob.slice(table.offset, table.offset + Math.min(table.length, max)).arrayBuffer()) : null;
      };
      const license = licenseFromNameTable(await slice('name', 1 << 20));
      const os2 = await slice('OS/2', 8);
      info = { ofl: license.ofl, weight: os2 && os2.byteLength >= 6 ? os2.getUint16(4) : 400 };
    }
  } catch {
    return null;
  }
  infoCache.set(data.postscriptName, info);
  return info;
}

const CONCURRENCY = 8;
const nextTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Pide la lista de fuentes y se queda con las OFL, agrupadas por familia. */
export async function scanSystemFonts(query: QueryLocalFonts | undefined, onProgress?: (done: number, total: number) => void): Promise<SystemFontsState> {
  if (!query) return { status: 'unsupported' };
  let fonts: LocalFontData[];
  try {
    fonts = await query();
  } catch (error) {
    const name = (error as { name?: string })?.name;
    return name === 'NotAllowedError' || name === 'SecurityError' ? { status: 'denied' } : { status: 'unsupported' };
  }
  const faces: (SystemFace | null)[] = new Array(fonts.length).fill(null);
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < fonts.length) {
      const index = next++;
      const info = await readFaceInfo(fonts[index]);
      if (info?.ofl) faces[index] = { postscriptName: fonts[index].postscriptName, style: fonts[index].style, weight: info.weight, data: fonts[index] };
      done++;
      // Cede el hilo cada pocas fuentes para que la interfaz siga respondiendo.
      if (done % CONCURRENCY === 0) {
        onProgress?.(done, fonts.length);
        await nextTurn();
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, fonts.length) }, worker));
  onProgress?.(fonts.length, fonts.length);

  const byFamily = new Map<string, SystemFamily>();
  fonts.forEach((font, index) => {
    const face = faces[index];
    if (!face) return;
    let family = byFamily.get(font.family);
    if (!family) byFamily.set(font.family, (family = { family: font.family, faces: [] }));
    if (!family.faces.some((f) => f.postscriptName === face.postscriptName)) family.faces.push(face);
  });
  const families = [...byFamily.values()].sort((a, b) => a.family.localeCompare(b.family));
  for (const family of families) family.faces.sort((a, b) => a.weight - b.weight);
  return { status: 'ready', families };
}

/** Bytes del archivo de una fuente local. */
export async function loadSystemFace(face: SystemFace): Promise<ArrayBuffer> {
  return (await face.data.blob()).arrayBuffer();
}

// ---- estado de la sesión, para el Inspector ----

let state: SystemFontsState = { status: 'idle' };
const listeners = new Set<() => void>();
const publish = (next: SystemFontsState) => {
  state = next;
  listeners.forEach((listener) => listener());
};

export const systemFonts = {
  getState: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Pide permiso y lista las fuentes OFL. Varias llamadas seguidas comparten el escaneo. */
  async scan(query: QueryLocalFonts | undefined = browserQuery()): Promise<SystemFontsState> {
    if (state.status === 'scanning') return state;
    publish({ status: 'scanning', done: 0, total: 0 });
    const result = await scanSystemFonts(query, (done, total) => publish({ status: 'scanning', done, total }));
    publish(result);
    return result;
  },
  /** Solo para las pruebas. */
  reset() {
    infoCache.clear();
    publish({ status: 'idle' });
  },
};
