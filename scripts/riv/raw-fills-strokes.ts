// Escenas escritas a mano (objetos .riv crudos, sin pasar por el modelo ni por el exportador) para el spike de F85
// "Fills and Strokes como en Rive": qué hace el runtime 2.45.0 con varios Fill y Stroke, con DashPath y Dash, con
// transformAffectsStroke, con un ClippingShape cuya fuente tiene varios Fill o ninguno y con un TrimPath por Stroke.
// Las mide scripts/spike-fills-strokes.mjs; los hallazgos están en docs/rive-flujo.md §5.14.
import { rivObject, type RivObject } from '../../src/export/riv/file';
import type { RivClassName } from '../../src/export/riv/defs';

export interface RawLabel {
  text: string;
  x: number;
  y: number;
}

export interface RawScene {
  name: string;
  description: string;
  width: number;
  height: number;
  objects: RivObject[];
  labels: RawLabel[];
}

/** Colores ARGB opacos usados en las escenas. */
export const COLORS = {
  white: 0xffffffff,
  black: 0xff000000,
  red: 0xffe02020,
  blue: 0xff2040e0,
  green: 0xff20a040,
  yellow: 0xffe0d020,
  orange: 0xffe08020,
  purple: 0xff8020c0,
  teal: 0xff20b0b0,
} as const;

/** Lista de objetos de un artboard: el índice de cada uno es el id con el que lo apuntan los hijos (el artboard es el 0). */
class Board {
  readonly objects: RivObject[] = [];
  readonly labels: RawLabel[] = [];

  constructor(
    private readonly name: string,
    private readonly width: number,
    private readonly height: number,
  ) {
    this.add('Artboard', { name, width, height, clip: true, originX: 0, originY: 0 });
    const background = this.add('Fill', { parentId: 0, isVisible: true });
    this.add('SolidColor', { parentId: background, colorValue: COLORS.white });
  }

  add<C extends RivClassName>(type: C, properties: RivObject<C>['properties']): number {
    this.objects.push(rivObject(type, properties) as RivObject);
    return this.objects.length - 1;
  }

  label(text: string, x: number, y: number): void {
    this.labels.push({ text, x, y });
  }

  scene(description: string): RawScene {
    return { name: this.name, description, width: this.width, height: this.height, objects: this.objects, labels: this.labels };
  }

  /** Shape con un Rectangle centrado en su origen. */
  rectangle(parentId: number, x: number, y: number, width: number, height: number, extra: RivObject<'Shape'>['properties'] = {}): number {
    const shape = this.add('Shape', { parentId, x, y, ...extra });
    this.add('Rectangle', { parentId: shape, x: 0, y: 0, width, height, originX: 0.5, originY: 0.5, linkCornerRadius: true });
    return shape;
  }

  /** Shape con un PointsPath abierto de vértices rectos por cada polilínea. */
  polylines(parentId: number, lines: [number, number][][]): number {
    const shape = this.add('Shape', { parentId });
    for (const points of lines) {
      const path = this.add('PointsPath', { parentId: shape, isClosed: false });
      for (const [x, y] of points) this.add('StraightVertex', { parentId: path, x, y });
    }
    return shape;
  }

  fill(shape: number, color: number, visible = true): number {
    const fill = this.add('Fill', { parentId: shape, isVisible: visible });
    this.add('SolidColor', { parentId: fill, colorValue: color });
    return fill;
  }

  stroke(shape: number, color: number, thickness: number, extra: RivObject<'Stroke'>['properties'] = {}): number {
    const stroke = this.add('Stroke', { parentId: shape, isVisible: true, thickness, cap: 0, join: 0, ...extra });
    this.add('SolidColor', { parentId: stroke, colorValue: color });
    return stroke;
  }

  /** Stroke con un degradado lineal en lugar de color sólido. */
  gradientStroke(shape: number, thickness: number, from: [number, number], to: [number, number], extra: RivObject<'Stroke'>['properties'] = {}): number {
    const stroke = this.add('Stroke', { parentId: shape, isVisible: true, thickness, cap: 0, join: 0, ...extra });
    const gradient = this.add('LinearGradient', { parentId: stroke, startX: from[0], startY: from[1], endX: to[0], endY: to[1] });
    this.add('GradientStop', { parentId: gradient, colorValue: COLORS.red, position: 0 });
    this.add('GradientStop', { parentId: gradient, colorValue: COLORS.blue, position: 1 });
    return stroke;
  }

  trim(paint: number, start: number, end: number, offset = 0): number {
    return this.add('TrimPath', { parentId: paint, start, end, offset, modeValue: 1 });
  }

  dash(paint: number, dashes: { length: number; percent?: boolean }[], offset?: { value: number; percent?: boolean }): number {
    const dashPath = this.add('DashPath', { parentId: paint, offset: offset?.value, offsetIsPercentage: offset?.percent });
    for (const dash of dashes) this.add('Dash', { parentId: dashPath, length: dash.length, lengthIsPercentage: dash.percent });
    return dashPath;
  }
}

/** 1. Orden de pintura: Fill y Stroke de una misma forma, en el orden del archivo. Centro de cada forma en PAINT_ORDER_CENTERS. */
export const PAINT_ORDER_CENTERS: [number, number][] = [
  [80, 100],
  [240, 100],
  [400, 100],
  [560, 100],
  [80, 300],
  [240, 300],
  [400, 300],
  [560, 300],
];
export const PAINT_ORDER_CASES = [
  'Fill rojo, Fill azul',
  'Fill azul, Fill rojo',
  'Stroke 48 naranja, Stroke 36 morado',
  'Stroke 36 morado, Stroke 48 naranja',
  'Stroke 48 negro, Fill amarillo',
  'Fill amarillo, Stroke 48 negro',
  'Stroke 48 naranja, Fill verde, Stroke 36 morado',
  'Stroke 36 morado, Fill verde, Stroke 48 naranja',
];

function paintOrder(): RawScene {
  const board = new Board('orden-pintura', 640, 400);
  const paints: ((shape: number) => void)[] = [
    (s) => (board.fill(s, COLORS.red), board.fill(s, COLORS.blue)),
    (s) => (board.fill(s, COLORS.blue), board.fill(s, COLORS.red)),
    (s) => (board.stroke(s, COLORS.orange, 48), board.stroke(s, COLORS.purple, 36)),
    (s) => (board.stroke(s, COLORS.purple, 36), board.stroke(s, COLORS.orange, 48)),
    (s) => (board.stroke(s, COLORS.black, 48), board.fill(s, COLORS.yellow)),
    (s) => (board.fill(s, COLORS.yellow), board.stroke(s, COLORS.black, 48)),
    (s) => (board.stroke(s, COLORS.orange, 48), board.fill(s, COLORS.green), board.stroke(s, COLORS.purple, 36)),
    (s) => (board.stroke(s, COLORS.purple, 36), board.fill(s, COLORS.green), board.stroke(s, COLORS.orange, 48)),
  ];
  PAINT_ORDER_CENTERS.forEach(([x, y], index) => {
    paints[index](board.rectangle(0, x, y, 40, 30));
    board.label(`${index}: ${PAINT_ORDER_CASES[index]}`, x - 70, y - 70);
  });
  return board.scene('Dos Fill y dos Stroke en una forma de 40x30: ¿se pintan en el orden del archivo?');
}

/** 2. Dash: líneas horizontales de 300 px de x=40 a x=340, una por banda de 50 px; los casos de dos contornos usan dos líneas. */
export const DASH_LINE = { x0: 40, x1: 340, width: 8 };
export const DASH_BAND = 50;
export interface DashCase {
  label: string;
  /** Líneas de la banda: y relativo al centro de la banda, longitud en px (empiezan en x0). */
  lines: { dy: number; length: number }[];
  dashes?: { length: number; percent?: boolean }[];
  offset?: { value: number; percent?: boolean };
  /** TrimPath en el mismo Stroke y si va antes o después del DashPath en el archivo. */
  trim?: { start: number; end: number; first: boolean };
}
export const DASH_CASES: DashCase[] = [
  { label: 'sin DashPath (control)', lines: [{ dy: 0, length: 300 }] },
  { label: 'abs 20 / 10', lines: [{ dy: 0, length: 300 }], dashes: [{ length: 20 }, { length: 10 }] },
  { label: 'abs 40 / 20, offset abs 5', lines: [{ dy: 0, length: 300 }], dashes: [{ length: 40 }, { length: 20 }], offset: { value: 5 } },
  { label: 'abs 40 / 20, offset abs -5', lines: [{ dy: 0, length: 300 }], dashes: [{ length: 40 }, { length: 20 }], offset: { value: -5 } },
  { label: '% 0.1 / 0.05 (escala 0..1?)', lines: [{ dy: 0, length: 300 }], dashes: [{ length: 0.1, percent: true }, { length: 0.05, percent: true }] },
  { label: '% 10 / 5 (escala 0..100?)', lines: [{ dy: 0, length: 300 }], dashes: [{ length: 10, percent: true }, { length: 5, percent: true }] },
  { label: 'abs 40 / 20, offset % 0.1', lines: [{ dy: 0, length: 300 }], dashes: [{ length: 40 }, { length: 20 }], offset: { value: 0.1, percent: true } },
  { label: 'abs 40 / 20, offset % 9', lines: [{ dy: 0, length: 300 }], dashes: [{ length: 40 }, { length: 20 }], offset: { value: 9, percent: true } },
  { label: 'un solo Dash abs 20', lines: [{ dy: 0, length: 300 }], dashes: [{ length: 20 }] },
  { label: 'mixto: abs 20 / % 0.1', lines: [{ dy: 0, length: 300 }], dashes: [{ length: 20 }, { length: 0.1, percent: true }] },
  { label: '2 contornos (200 y 100), abs 20 / 10', lines: [{ dy: -10, length: 200 }, { dy: 10, length: 100 }], dashes: [{ length: 20 }, { length: 10 }] },
  { label: '2 contornos (200 y 100), % 0.1 / 0.1', lines: [{ dy: -10, length: 200 }, { dy: 10, length: 100 }], dashes: [{ length: 0.1, percent: true }, { length: 0.1, percent: true }] },
  { label: 'Trim .05-.5 antes del DashPath, abs 20 / 10', lines: [{ dy: 0, length: 300 }], dashes: [{ length: 20 }, { length: 10 }], trim: { start: 0.05, end: 0.5, first: true } },
  { label: 'Trim .05-.5 despues del DashPath, abs 20 / 10', lines: [{ dy: 0, length: 300 }], dashes: [{ length: 20 }, { length: 10 }], trim: { start: 0.05, end: 0.5, first: false } },
  { label: '2 contornos (200 y 100), % 10 / 10', lines: [{ dy: -10, length: 200 }, { dy: 10, length: 100 }], dashes: [{ length: 10, percent: true }, { length: 10, percent: true }] },
];

function dashes(): RawScene {
  const board = new Board('dash', 720, DASH_BAND * DASH_CASES.length + 20);
  DASH_CASES.forEach((spec, index) => {
    const centerY = 20 + DASH_BAND * index + DASH_BAND / 2;
    const shape = board.polylines(
      0,
      spec.lines.map((line) => [
        [DASH_LINE.x0, centerY + line.dy],
        [DASH_LINE.x0 + line.length, centerY + line.dy],
      ]),
    );
    const stroke = board.stroke(shape, COLORS.black, spec.lines.length > 1 ? 6 : DASH_LINE.width);
    if (spec.trim?.first) board.trim(stroke, spec.trim.start, spec.trim.end);
    if (spec.dashes) board.dash(stroke, spec.dashes, spec.offset);
    if (spec.trim && !spec.trim.first) board.trim(stroke, spec.trim.start, spec.trim.end);
    board.label(`${index}: ${spec.label}`, DASH_LINE.x1 + 10, centerY + 4);
  });
  return board.scene('Stroke con DashPath y Dash: absolutos, porcentaje, offset y dos contornos');
}

/** 2b. DashPath colgando de un Fill (el runtime dice "Dash is not supported on fills"). */
function dashUnderFill(): RawScene {
  const board = new Board('dash-fill', 480, 200);
  const control = board.rectangle(0, 80, 100, 100, 70);
  board.fill(control, COLORS.black);
  const withDash = board.rectangle(0, 240, 100, 100, 70);
  const fill = board.fill(withDash, COLORS.black);
  board.dash(fill, [{ length: 20 }, { length: 10 }]);
  const stroked = board.rectangle(0, 400, 100, 100, 70);
  board.fill(stroked, COLORS.yellow);
  const stroke = board.stroke(stroked, COLORS.black, 8);
  board.dash(stroke, [{ length: 20 }, { length: 10 }]);
  board.label('Fill (control)', 30, 30);
  board.label('Fill con DashPath', 190, 30);
  board.label('Fill + Stroke con DashPath', 330, 30);
  return board.scene('DashPath bajo un Fill y, de comparación, bajo un Stroke con Fill debajo');
}

/** 3. transformAffectsStroke=false con la forma escalada. */
export const TRANSFORM_CASES = [
  { label: 'escala 3x3, true, sólido', scale: [3, 3], affects: true, gradient: false },
  { label: 'escala 3x3, false, sólido', scale: [3, 3], affects: false, gradient: false },
  { label: 'escala 3x1, true, sólido', scale: [3, 1], affects: true, gradient: false },
  { label: 'escala 3x1, false, sólido', scale: [3, 1], affects: false, gradient: false },
  { label: 'escala 3x3, true, degradado', scale: [3, 3], affects: true, gradient: true },
  { label: 'escala 3x3, false, degradado', scale: [3, 3], affects: false, gradient: true },
  { label: 'escala 3x1, true, degradado', scale: [3, 1], affects: true, gradient: true },
  { label: 'escala 3x1, false, degradado', scale: [3, 1], affects: false, gradient: true },
] as const;
export const TRANSFORM_CENTERS: [number, number][] = [
  [110, 100],
  [310, 100],
  [510, 100],
  [710, 100],
  [110, 270],
  [310, 270],
  [510, 270],
  [710, 270],
];
/** Rectángulo local de 40x30 y trazo de 6. */
export const TRANSFORM_SHAPE = { width: 40, height: 30, thickness: 6 };

function transformAffectsStroke(): RawScene {
  const board = new Board('transform-affects-stroke', 820, 360);
  TRANSFORM_CASES.forEach((spec, index) => {
    const [x, y] = TRANSFORM_CENTERS[index];
    const shape = board.rectangle(0, x, y, TRANSFORM_SHAPE.width, TRANSFORM_SHAPE.height, { scaleX: spec.scale[0], scaleY: spec.scale[1] });
    const extra = { transformAffectsStroke: spec.affects };
    if (spec.gradient) board.gradientStroke(shape, TRANSFORM_SHAPE.thickness, [-20, 0], [20, 0], extra);
    else board.stroke(shape, COLORS.black, TRANSFORM_SHAPE.thickness, extra);
    board.label(`${index}: ${spec.label}`, x - 90, y - 75);
  });
  return board.scene('Forma de 40x30 con trazo de 6 escalada x3: ¿el grosor deja de escalar con transformAffectsStroke=false?');
}

/** 4. ClippingShape con fuentes de varios Fill, con TrimPath y sin Fill. Las fuentes son rectángulos de 100x70. */
export const CLIP_CENTERS: [number, number][] = [
  [80, 100],
  [240, 100],
  [400, 100],
  [560, 100],
  [80, 260],
  [240, 260],
  [400, 260],
  [560, 260],
  [80, 420],
  [240, 420],
  [400, 420],
  [560, 420],
];
export const CLIP_SOURCE = { width: 100, height: 70 };
export const CLIP_CASES = [
  'F sin trim (control)',
  'F trim 0-.5',
  'F 0-.5 + F .5-1',
  'F .5-1 + F 0-.5',
  'F 0-.5 + F 0-.4',
  'F 0-.5 + S .5-1',
  'solo S 10, sin trim',
  'solo S 10, trim 0-.5',
  'F sin trim + S 0-.5',
  'F invisible, sin trim',
  'F inv 0-.5 + F .5-1',
  'sin Fill ni Stroke',
];

function clipping(): RawScene {
  const board = new Board('clip-fills', 640, 500);
  const yellow = (s: number, start?: number, end?: number, visible = true) => {
    const fill = board.fill(s, COLORS.yellow, visible);
    if (start !== undefined && end !== undefined) board.trim(fill, start, end);
  };
  const black = (s: number, start?: number, end?: number) => {
    const stroke = board.stroke(s, COLORS.black, 10);
    if (start !== undefined && end !== undefined) board.trim(stroke, start, end);
  };
  const sources: ((shape: number) => void)[] = [
    (s) => yellow(s),
    (s) => yellow(s, 0, 0.5),
    (s) => (yellow(s, 0, 0.5), yellow(s, 0.5, 1)),
    (s) => (yellow(s, 0.5, 1), yellow(s, 0, 0.5)),
    (s) => (yellow(s, 0, 0.5), yellow(s, 0, 0.4)),
    (s) => (yellow(s, 0, 0.5), black(s, 0.5, 1)),
    (s) => black(s),
    (s) => black(s, 0, 0.5),
    (s) => (yellow(s), black(s, 0, 0.5)),
    (s) => yellow(s, undefined, undefined, false),
    (s) => (yellow(s, 0, 0.5, false), yellow(s, 0.5, 1)),
    () => undefined,
  ];
  CLIP_CENTERS.forEach(([x, y], index) => {
    // El contenido recortado: un Node en la celda con un rectángulo teal mayor que la fuente, y el ClippingShape como hijo del Node.
    const node = board.add('Node', { parentId: 0, x, y });
    board.fill(board.rectangle(node, 0, 0, 140, 100), COLORS.teal);
    // La fuente, oculta (drawableFlags = Hidden) para ver solo el recorte.
    const source = board.rectangle(0, x, y, CLIP_SOURCE.width, CLIP_SOURCE.height, { drawableFlags: 1 });
    sources[index](source);
    board.add('ClippingShape', { parentId: node, sourceId: source, fillRule: 0 });
    board.label(`${index}: ${CLIP_CASES[index]}`, x - 72, y - 62);
  });
  return board.scene('Rectángulo teal recortado por una fuente con varios Fill, con TrimPath, o sin Fill (solo Stroke)');
}

/** 5. Un TrimPath por Stroke. Rectángulos de 100x70 centrados en TRIM_CENTERS. */
export const TRIM_CENTERS: [number, number][] = [
  [90, 90],
  [260, 90],
  [430, 90],
  [600, 90],
];
export const TRIM_SHAPE = { width: 100, height: 70, wide: 14, narrow: 5 };
export const TRIM_CASES = [
  'A (14 rojo) end 0.5; B (5 azul) end 0.25',
  'A end 0.5; B sin trim',
  'A sin trim; B start 0.5 end 1',
  'A end 0.5; B end 0.5 offset 0.25',
];

function trimPerStroke(): RawScene {
  const board = new Board('trim-por-stroke', 700, 200);
  type Trim = { start: number; end: number; offset?: number } | null;
  const trims: [Trim, Trim][] = [
    [{ start: 0, end: 0.5 }, { start: 0, end: 0.25 }],
    [{ start: 0, end: 0.5 }, null],
    [null, { start: 0.5, end: 1 }],
    [{ start: 0, end: 0.5 }, { start: 0, end: 0.5, offset: 0.25 }],
  ];
  TRIM_CENTERS.forEach(([x, y], index) => {
    const shape = board.rectangle(0, x, y, TRIM_SHAPE.width, TRIM_SHAPE.height);
    const a = board.stroke(shape, COLORS.red, TRIM_SHAPE.wide);
    const b = board.stroke(shape, COLORS.blue, TRIM_SHAPE.narrow);
    const [specA, specB] = trims[index];
    if (specA) board.trim(a, specA.start, specA.end, specA.offset);
    if (specB) board.trim(b, specB.start, specB.end, specB.offset);
    board.label(`${index}: ${TRIM_CASES[index]}`, x - 80, y - 62);
  });
  return board.scene('Dos Stroke en la misma forma, cada uno con su TrimPath');
}

export function rawFillsStrokesScenes(): RawScene[] {
  return [paintOrder(), dashes(), dashUnderFill(), transformAffectsStroke(), clipping(), trimPerStroke()];
}
