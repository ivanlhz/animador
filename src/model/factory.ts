import type {
  AnimDocument,
  Animation,
  Artboard,
  BoneNode,
  Fill,
  Geometry,
  GroupNode,
  ImageAsset,
  ImageNode,
  Rgba,
  ShapeNode,
  Stroke,
  Transform,
  ViewModel,
} from './types';
import { createTextGeometry } from '../text/layout';

export function createId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${random}`;
}

export const ARTBOARD_PRESETS = [
  { id: 'iphone', label: 'iPhone', width: 390, height: 844 },
  { id: 'android', label: 'Android', width: 360, height: 800 },
  { id: 'icon', label: 'Icon', width: 512, height: 512 },
] as const;

export const DEFAULT_FILL_COLOR: Rgba = [0.18, 0.47, 0.98, 1];
export const DEFAULT_STROKE_COLOR: Rgba = [0.07, 0.09, 0.15, 1];

export function createTransform(overrides: Partial<Transform> = {}): Transform {
  return {
    x: 0,
    y: 0,
    originX: 0,
    originY: 0,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    opacity: 1,
    ...overrides,
  };
}

export function createFill(color: Rgba = DEFAULT_FILL_COLOR, enabled = true): Fill {
  return { enabled, paint: { kind: 'solid', color } };
}

export function createStroke(color: Rgba = DEFAULT_STROKE_COLOR, width = 4, enabled = false): Stroke {
  return { enabled, paint: { kind: 'solid', color }, width, cap: 'round', join: 'round' };
}

const GEOMETRY_NAMES: Record<Geometry['kind'], string> = {
  rectangle: 'Rectangle',
  ellipse: 'Ellipse',
  polygon: 'Polygon',
  star: 'Star',
  path: 'Path',
  text: 'Text',
};

export function createShape(geometry: Geometry, transform: Partial<Transform> = {}, name?: string): ShapeNode {
  return {
    id: createId('shape'),
    type: 'shape',
    name: name ?? GEOMETRY_NAMES[geometry.kind],
    visible: true,
    transform: createTransform(transform),
    geometry,
    fill: createFill(),
    stroke: createStroke(),
    trim: { start: 0, end: 1, offset: 0, mode: 'synced' },
  };
}

/** Texto con el estilo por defecto: Inter 400 de 32 px en tinta oscura, sin trazo. width null = Auto. */
export function createText(text: string, transform: Partial<Transform> = {}, width: number | null = null): ShapeNode {
  const node = createShape(createTextGeometry(text, width), transform);
  node.fill = createFill(DEFAULT_STROKE_COLOR);
  return node;
}

export function createGroup(children: GroupNode['children'] = [], transform: Partial<Transform> = {}, name = 'Group'): GroupNode {
  return {
    id: createId('group'),
    type: 'group',
    name,
    visible: true,
    transform: createTransform(transform),
    children,
  };
}

/** Hueso sin hijos. Si cuelga de otro hueso, quien lo inserta pone su x a la longitud del padre (syncBoneChain). */
export function createBone(length: number, transform: Partial<Transform> = {}, name = 'Bone'): BoneNode {
  return { id: createId('bone'), type: 'bone', name, visible: true, transform: createTransform(transform), length, children: [] };
}

export function createAnimation(name = 'Timeline 1', overrides: Partial<Animation> = {}): Animation {
  return {
    id: createId('anim'),
    name,
    fps: 60,
    durationFrames: 60,
    loop: 'loop',
    speed: 1,
    workArea: { enabled: false, start: 0, end: 60 },
    tracks: [],
    ...overrides,
  };
}

export function createArtboard(name = 'Artboard', width = 390, height = 844): Artboard {
  return {
    id: createId('artboard'),
    name,
    width,
    height,
    background: [1, 1, 1, 1],
    children: [],
    animations: [],
    stateMachines: [],
    viewModelId: null,
    viewModelInstanceId: null,
  };
}

/** View Model con la instancia "Instance" que Rive crea con él. */
export function createViewModel(name: string): ViewModel {
  return { id: createId('vm'), name, properties: [], instances: [{ id: createId('vminst'), name: 'Instance', values: {} }] };
}

/** Como en Rive, un archivo nuevo trae ViewModel1 asignado a su artboard. */
export function createDocument(): AnimDocument {
  const artboard = createArtboard();
  const viewModel = createViewModel('ViewModel1');
  artboard.viewModelId = viewModel.id;
  artboard.viewModelInstanceId = viewModel.instances[0].id;
  return { version: 1, viewModels: [viewModel], artboards: [artboard], defaultInterpolation: { type: 'linear' } };
}

/** Imagen que apunta a un asset del documento. Su origen nace en el centro del bitmap, como el de Rive (0,5, 0,5). */
export function createImage(asset: ImageAsset, transform: Partial<Transform> = {}, name?: string): ImageNode {
  return {
    id: createId('image'),
    type: 'image',
    name: name ?? asset.name.replace(/\.[^.]+$/, ''),
    visible: true,
    transform: createTransform({ originX: asset.width / 2, originY: asset.height / 2, ...transform }),
    assetId: asset.id,
    width: asset.width,
    height: asset.height,
  };
}
