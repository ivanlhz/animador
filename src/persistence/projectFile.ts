// Formato de proyecto (.animador, antes .anim.json) y autoguardado en localStorage.
import { isSingular, type Matrix } from '../geometry/matrix';
import { imageDamageMessage, inspectImageAsset } from '../importers/imageFile';
import { syncBoneChains } from '../model/bones';
import { assertClips } from './clipsValidation';
import { migrateArtboardV1 } from './paintsMigration';
import { assertPaints, sanitizePaintTracks } from './paintsValidation';
import { operatorsFor } from '../model/stateMachine';
import { findNode, walkNodes } from '../model/tree';
import { supportsVertexProperty } from '../model/vertexTracks';
import {
  DISTANCE_MODES,
  FONT_FORMATS,
  IMAGE_FORMATS,
  LISTENER_EVENTS,
  TEXT_ALIGNS,
  VERTEX_TYPES,
  VIEW_MODEL_PROPERTY_TYPES,
  type AnimDocument,
  type Animation,
  type Artboard,
  type ConditionOperator,
  type InputChangeAction,
  type InputType,
  type LayerState,
  type SceneNode,
  type StateMachine,
  type ViewModel,
  type ViewModelProperty,
} from '../model/types';

export const PROJECT_FORMAT = 'animador';
/** Extensión por defecto. Es el mismo JSON que el .anim.json de antes, que se sigue pudiendo abrir. */
export const PROJECT_EXTENSION = '.animador';
export const LEGACY_PROJECT_EXTENSION = '.anim.json';

/** Nombre de un archivo de proyecto sin su extensión (.animador o .anim.json). */
export const projectBaseName = (filename: string): string => filename.replace(/\.(animador|anim\.json|json)$/i, '');
export const AUTOSAVE_KEY = 'animador:autosave';

interface ProjectFile {
  format: typeof PROJECT_FORMAT;
  version: 2;
  savedAt: string;
  document: AnimDocument;
}

export function serializeProject(document: AnimDocument, savedAt = new Date().toISOString()): string {
  const file: ProjectFile = { format: PROJECT_FORMAT, version: 2, savedAt, document };
  return JSON.stringify(file, null, 2);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const isPositive = (value: unknown) => isNumber(value) && value > 0;

function assertTextGeometry(geometry: Record<string, unknown>, path: string): void {
  const valid =
    typeof geometry.text === 'string' &&
    typeof geometry.fontFamily === 'string' &&
    geometry.fontFamily.trim() !== '' &&
    isNumber(geometry.fontWeight) &&
    isPositive(geometry.fontSize) &&
    (geometry.lineHeight === null || isPositive(geometry.lineHeight)) &&
    isNumber(geometry.letterSpacing) &&
    (TEXT_ALIGNS as readonly unknown[]).includes(geometry.align) &&
    (geometry.width === null || isPositive(geometry.width));
  if (!valid) throw new Error(`Texto no válido en ${path}`);
}

function assertFont(font: unknown, path: string): void {
  const valid =
    isObject(font) &&
    typeof font.id === 'string' &&
    typeof font.name === 'string' &&
    typeof font.family === 'string' &&
    font.family.trim() !== '' &&
    isNumber(font.weight) &&
    (FONT_FORMATS as readonly unknown[]).includes(font.format) &&
    typeof font.data === 'string' &&
    /^[A-Za-z0-9+/]*={0,2}$/.test(font.data);
  if (!valid) throw new Error(`Fuente no válida en ${path}`);
}

/**
 * Solo la forma: un asset cuyo contenido no se puede leer (base64 incompleto, bytes que no son una imagen, formato o
 * tamaño que no cuadran) no tumba el proyecto; se abre marcado como dañado (inspectImageAsset) y se avisa en las notas.
 */
function assertImageAsset(asset: unknown, path: string): void {
  const valid =
    isObject(asset) &&
    typeof asset.id === 'string' &&
    typeof asset.name === 'string' &&
    (IMAGE_FORMATS as readonly unknown[]).includes(asset.format) &&
    isPositive(asset.width) &&
    isPositive(asset.height) &&
    typeof asset.data === 'string';
  if (!valid) throw new Error(`Imagen no válida en ${path}`);
}

function assertShapeGeometry(geometry: Record<string, unknown>, path: string): void {
  if (geometry.kind === 'text') {
    assertTextGeometry(geometry, path);
  } else if (geometry.kind === 'polygon' || geometry.kind === 'star') {
    if (geometry.cornerRadius !== undefined && !(isNumber(geometry.cornerRadius) && geometry.cornerRadius >= 0)) throw new Error(`Radio de esquina no válido en ${path}`);
  } else if (geometry.kind === 'path' && Array.isArray(geometry.paths)) {
    for (const bezier of geometry.paths as Record<string, unknown>[]) {
      if (isObject(bezier) && bezier.radii !== undefined && !(Array.isArray(bezier.radii) && bezier.radii.every((r) => isNumber(r) && r >= 0))) throw new Error(`Radios de esquina no válidos en ${path}`);
    }
  }
}

function assertNode(node: unknown, path: string, imageAssets: ReadonlyMap<string, unknown>, notes: string[]): asserts node is SceneNode {
  if (!isObject(node) || typeof node.id !== 'string' || (node.type !== 'shape' && node.type !== 'group' && node.type !== 'image' && node.type !== 'bone')) {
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
  if (node.type === 'group' || node.type === 'bone') {
    if (!Array.isArray(node.children)) throw new Error(`${node.type === 'bone' ? 'Hueso' : 'Grupo'} sin children en ${path}`);
    if (node.type === 'bone' && !(isNumber(node.length) && node.length >= 0)) throw new Error(`Longitud de hueso no válida en ${path}`);
    node.children.forEach((child, i) => assertNode(child, `${path}.children[${i}]`, imageAssets, notes));
  } else if (node.type === 'image') {
    // Una imagen apunta a un asset del documento; sin él no hay bitmap que pintar ni que exportar.
    if (typeof node.assetId !== 'string' || !imageAssets.has(node.assetId) || !isPositive(node.width) || !isPositive(node.height)) throw new Error(`Imagen sin su asset en ${path}`);
  } else if (!isObject(node.geometry) || !Array.isArray(node.paints)) {
    throw new Error(`Forma incompleta en ${path}`);
  } else {
    assertPaints(node, path, notes);
    assertShapeGeometry(node.geometry, path);
  }
}

/**
 * Datos de vértices (F76) de un archivo posiblemente escrito a mano: un `types` que no sea una lista de tipos conocidos
 * del tamaño del trazado se descarta (los tipos salen entonces de las tangentes) y las pistas de un vértice que no
 * existe, de un canal que su tipo no admite o con un nombre que no se entiende se quitan. Los archivos anteriores no
 * tienen ni lo uno ni lo otro y pasan intactos.
 */
function sanitizeVertexData(artboard: Artboard, notes: string[]): void {
  walkNodes(artboard.children, (node) => {
    if (node.type !== 'shape' || node.geometry.kind !== 'path') return;
    for (const path of node.geometry.paths) {
      if (path.types === undefined) continue;
      const valid = Array.isArray(path.types) && path.types.length === path.vertices.length && path.types.every((type) => (VERTEX_TYPES as readonly unknown[]).includes(type));
      if (!valid) {
        path.types = undefined;
        notes.push(`${node.name} (${artboard.name}): los tipos de vértice no eran válidos y se han deducido de las tangentes`);
      }
    }
  });
  for (const animation of artboard.animations) {
    const before = animation.tracks.length;
    animation.tracks = animation.tracks.filter((track) => {
      if (typeof track.property !== 'string' || !track.property.startsWith('vertex:')) return true;
      const node = findNode(artboard, track.nodeId);
      return node !== null && supportsVertexProperty(node, track.property);
    });
    if (animation.tracks.length < before) notes.push(`${animation.name} (${artboard.name}): se han quitado ${before - animation.tracks.length} pistas de vértices que no corresponden a ningún vértice del trazado`);
  }
}

const isMatrix = (value: unknown): boolean => Array.isArray(value) && value.length === 6 && value.every(isNumber);

/**
 * Bind de las formas: hueso que existe, matrices válidas y, por vértice, de 1 a 4 pesos positivos que suman 1.
 * Una matriz singular (por ejemplo, toda a ceros) no tiene inversa y el skinning no puede deshacerla: es un archivo
 * dañado pero abrible, así que se quita el Bind de esa forma (vuelve a su diseño, como cuando un trazado cambia de
 * vértices) y se avisa en `notes` en lugar de rechazar el proyecto entero.
 */
function assertSkins(artboard: Artboard, path: string, notes: string[]): void {
  walkNodes(artboard.children, (node) => {
    if (node.type !== 'shape' || node.skin === undefined) return;
    const skin: unknown = node.skin;
    const fail = (): never => {
      throw new Error(`Bind no válido en ${path} (${node.name})`);
    };
    if (node.geometry.kind !== 'path' || !isObject(skin) || !isMatrix(skin.bind) || !Array.isArray(skin.tendons) || skin.tendons.length === 0 || !Array.isArray(skin.weights)) return fail();
    const tendons = skin.tendons as unknown[];
    for (const tendon of tendons) {
      if (!isObject(tendon) || typeof tendon.boneId !== 'string' || findNode(artboard, tendon.boneId)?.type !== 'bone' || !isMatrix(tendon.bind)) return fail();
    }
    const paths = node.geometry.paths;
    const weights = skin.weights as unknown[];
    if (weights.length !== paths.length) return fail();
    weights.forEach((vertices, p) => {
      if (!Array.isArray(vertices) || vertices.length !== paths[p].vertices.length) return fail();
      for (const vertex of vertices as unknown[]) {
        if (!Array.isArray(vertex) || vertex.length < 1 || vertex.length > 4) return fail();
        let total = 0;
        for (const entry of vertex as unknown[]) {
          if (!isObject(entry) || !Number.isInteger(entry.tendon) || (entry.tendon as number) < 0 || (entry.tendon as number) >= tendons.length || !isNumber(entry.weight) || entry.weight <= 0) return fail();
          total += entry.weight;
        }
        if (Math.abs(total - 1) > 1e-6) return fail();
      }
    });
    const matrices = [skin.bind as Matrix, ...(tendons as { bind: Matrix }[]).map((tendon) => tendon.bind)];
    if (matrices.some(isSingular)) {
      node.skin = undefined;
      notes.push(`${node.name} (${artboard.name}): su Bind tenía una matriz sin inversa y no se puede deformar con ella; la forma vuelve a su diseño sin Bind. Hay que enlazarla otra vez`);
    }
  });
}

/** Restricciones de los nodos: la forma, y un target que exista en el artboard (o ninguno). */
function assertConstraints(artboard: Artboard, path: string): void {
  walkNodes(artboard.children, (node) => {
    if (node.constraints === undefined) return;
    const valid =
      Array.isArray(node.constraints) &&
      (node.constraints as unknown[]).every(
        (constraint) =>
          isObject(constraint) &&
          typeof constraint.id === 'string' &&
          constraint.kind === 'distance' &&
          (constraint.targetId === null || (typeof constraint.targetId === 'string' && constraint.targetId !== node.id && findNode(artboard, constraint.targetId) !== null)) &&
          isNumber(constraint.distance) &&
          constraint.distance >= 0 &&
          (DISTANCE_MODES as readonly unknown[]).includes(constraint.mode) &&
          isNumber(constraint.strength) &&
          constraint.strength >= 0 &&
          constraint.strength <= 1,
      );
    if (!valid) throw new Error(`Restricción no válida en ${path} (${node.name})`);
  });
}

function assertAnimation(animation: unknown, path: string): asserts animation is Animation {
  if (!isObject(animation) || typeof animation.id !== 'string' || !isNumber(animation.fps) || !isNumber(animation.durationFrames) || !Array.isArray(animation.tracks)) {
    throw new Error(`Animación no válida en ${path}`);
  }
  for (const track of animation.tracks as unknown[]) {
    const keyframes = isObject(track) && Array.isArray(track.keyframes) ? track.keyframes : [];
    for (const keyframe of keyframes) if (isObject(keyframe) && isObject(keyframe.interpolation)) assertElastic(keyframe.interpolation, path);
  }
}

const ELASTIC_MODES = ['easeIn', 'easeOut', 'easeInOut'];

/** Un Elastic con amplitud o periodo que no son números (o con un modo desconocido) rompería el motor. */
function assertElastic(interpolation: Record<string, unknown>, path: string): void {
  if (interpolation.type !== 'elastic') return;
  if (!isNumber(interpolation.amplitude) || !isNumber(interpolation.period) || interpolation.period < 0 || !ELASTIC_MODES.includes(interpolation.easing as string)) {
    throw new Error(`Interpolación Elastic no válida en ${path}`);
  }
}

const isTimeAmount = (value: unknown) => isObject(value) && isNumber(value.value) && value.value >= 0 && (value.unit === 'ms' || value.unit === 'percent');

/** Lo que una condición o una acción puede referenciar: inputs de la máquina y propiedades de los View Models. */
interface Sources {
  inputs: Map<string, InputType>;
  properties: Map<string, ViewModelProperty>;
}

/** El valor encaja con el tipo (un Enum, además, con sus opciones). */
function fitsType(type: InputType | ViewModelProperty['type'], value: unknown, property?: ViewModelProperty): boolean {
  switch (type) {
    case 'boolean':
      return typeof value === 'boolean';
    case 'number':
      return isNumber(value);
    case 'string':
      return typeof value === 'string';
    case 'enum':
      return typeof value === 'string' && property?.type === 'enum' && property.options.includes(value);
    case 'trigger':
      return value === undefined;
  }
}

function assertCondition(condition: unknown, sources: Sources, path: string): void {
  const fail = () => {
    throw new Error(`Condición no válida en ${path}`);
  };
  if (!isObject(condition) || typeof condition.id !== 'string') return fail();
  const byInput = typeof condition.inputId === 'string';
  const byProperty = typeof condition.propertyId === 'string';
  // Una sola fuente: o propiedad del View Model o input.
  if (byInput === byProperty || (!byInput && condition.inputId !== undefined) || (!byProperty && condition.propertyId !== undefined)) return fail();
  const property = byProperty ? sources.properties.get(condition.propertyId as string) : undefined;
  const type = byInput ? sources.inputs.get(condition.inputId as string) : property?.type;
  if (!type) return fail();
  if (type === 'trigger') {
    if (condition.op !== undefined || condition.value !== undefined) fail();
    return;
  }
  if (!operatorsFor(type).includes(condition.op as ConditionOperator)) fail();
  if (!fitsType(type, condition.value, property)) fail();
}

function assertLayer(layer: unknown, sources: Sources, animationIds: Set<string>, path: string): void {
  if (!isObject(layer) || typeof layer.id !== 'string' || typeof layer.name !== 'string' || !Array.isArray(layer.states) || !Array.isArray(layer.transitions)) {
    throw new Error(`Layer no válida en ${path}`);
  }
  const kinds = layer.states.map((state) => (isObject(state) ? state.kind : undefined));
  if (!['entry', 'anyState', 'exit'].every((kind) => kinds.filter((k) => k === kind).length === 1)) {
    throw new Error(`Layer no válida en ${path}: necesita un Entry, un Any State y un Exit`);
  }
  layer.states.forEach((state, i) => {
    const valid =
      isObject(state) &&
      typeof state.id === 'string' &&
      Array.isArray(state.position) &&
      state.position.length === 2 &&
      state.position.every(isNumber) &&
      (state.kind !== 'animation' ||
        (typeof state.name === 'string' && isNumber(state.speed) && (state.animationId === null || (typeof state.animationId === 'string' && animationIds.has(state.animationId)))));
    if (!valid) throw new Error(`Estado no válido en ${path}.states[${i}]`);
  });
  const states = new Map(layer.states.map((state) => [(state as LayerState).id, state as LayerState]));
  layer.transitions.forEach((transition, i) => {
    const at = `${path}.transitions[${i}]`;
    const valid =
      isObject(transition) &&
      typeof transition.id === 'string' &&
      states.has(transition.fromId as string) &&
      states.has(transition.toId as string) &&
      states.get(transition.fromId as string)!.kind !== 'exit' &&
      !['entry', 'anyState'].includes(states.get(transition.toId as string)!.kind) &&
      isTimeAmount(transition.duration) &&
      (transition.exitTime === undefined || isTimeAmount(transition.exitTime)) &&
      isObject(transition.interpolation) &&
      Array.isArray(transition.conditions);
    if (!valid) throw new Error(`Transición no válida en ${at}`);
    (transition.conditions as unknown[]).forEach((condition, j) => assertCondition(condition, sources, `${at}.conditions[${j}]`));
  });
}

const ACTION_INPUT: Record<InputChangeAction['type'], InputType> = { setBoolean: 'boolean', toggleBoolean: 'boolean', setNumber: 'number', fireTrigger: 'trigger' };

function validAction(action: unknown, sources: Sources, artboard: Artboard): boolean {
  if (!isObject(action) || typeof action.id !== 'string') return false;
  if (action.type === 'alignTarget') {
    return typeof action.preserveOffset === 'boolean' && (action.targetId === null || (typeof action.targetId === 'string' && findNode(artboard, action.targetId) !== null));
  }
  if (typeof action.propertyId === 'string') {
    const property = sources.properties.get(action.propertyId);
    if (!property || action.inputId !== undefined) return false;
    if (action.type === 'setProperty') return property.type !== 'trigger' && fitsType(property.type, action.value, property);
    if (action.type === 'toggleProperty') return property.type === 'boolean';
    return action.type === 'fireProperty' && property.type === 'trigger';
  }
  if (typeof action.inputId !== 'string') return false;
  const expected = ACTION_INPUT[action.type as InputChangeAction['type']];
  if (!expected || sources.inputs.get(action.inputId) !== expected) return false;
  if (action.type === 'setBoolean') return typeof action.value === 'boolean';
  if (action.type === 'setNumber') return isNumber(action.value);
  return true;
}

function assertListener(listener: unknown, sources: Sources, artboard: Artboard, path: string): void {
  const valid =
    isObject(listener) &&
    typeof listener.id === 'string' &&
    typeof listener.name === 'string' &&
    (listener.targetId === null || (typeof listener.targetId === 'string' && (listener.targetId === artboard.id || findNode(artboard, listener.targetId) !== null))) &&
    (LISTENER_EVENTS as readonly unknown[]).includes(listener.event) &&
    Array.isArray(listener.actions) &&
    listener.actions.every((action) => validAction(action, sources, artboard));
  if (!valid) throw new Error(`Listener no válido en ${path}`);
}

function assertStateMachine(machine: unknown, artboard: Artboard, properties: Map<string, ViewModelProperty>, path: string): asserts machine is StateMachine {
  if (!isObject(machine) || typeof machine.id !== 'string' || typeof machine.name !== 'string' || !Array.isArray(machine.layers) || !Array.isArray(machine.inputs) || !Array.isArray(machine.listeners)) {
    throw new Error(`State Machine no válida en ${path}`);
  }
  const inputs = new Map<string, InputType>();
  machine.inputs.forEach((input, i) => {
    const valid =
      isObject(input) &&
      typeof input.id === 'string' &&
      typeof input.name === 'string' &&
      ((input.type === 'boolean' && typeof input.defaultValue === 'boolean') || (input.type === 'number' && isNumber(input.defaultValue)) || input.type === 'trigger');
    if (!valid) throw new Error(`Input no válido en ${path}.inputs[${i}]`);
    inputs.set(input.id as string, input.type as InputType);
  });
  const animationIds = new Set(artboard.animations.map((a) => a.id));
  const sources = { inputs, properties };
  machine.layers.forEach((layer, i) => assertLayer(layer, sources, animationIds, `${path}.layers[${i}]`));
  machine.listeners.forEach((listener, i) => assertListener(listener, sources, artboard, `${path}.listeners[${i}]`));
}

function assertViewModel(viewModel: unknown, path: string): asserts viewModel is ViewModel {
  const fail = () => {
    throw new Error(`View Model no válido en ${path}`);
  };
  if (!isObject(viewModel) || typeof viewModel.id !== 'string' || typeof viewModel.name !== 'string' || !Array.isArray(viewModel.properties) || !Array.isArray(viewModel.instances)) return fail();
  if (viewModel.instances.length === 0) return fail();
  for (const property of viewModel.properties) {
    if (!isObject(property) || typeof property.id !== 'string' || typeof property.name !== 'string' || !(VIEW_MODEL_PROPERTY_TYPES as readonly unknown[]).includes(property.type)) return fail();
    if (property.type === 'enum' && (!Array.isArray(property.options) || property.options.length === 0 || !property.options.every((o) => typeof o === 'string'))) return fail();
  }
  const properties = new Map((viewModel.properties as ViewModelProperty[]).map((p) => [p.id, p]));
  for (const instance of viewModel.instances) {
    if (!isObject(instance) || typeof instance.id !== 'string' || typeof instance.name !== 'string' || !isObject(instance.values)) return fail();
    for (const [propertyId, value] of Object.entries(instance.values)) {
      const property = properties.get(propertyId);
      if (!property || property.type === 'trigger' || !fitsType(property.type, value, property)) return fail();
    }
  }
}

function assertArtboard(artboard: unknown, viewModels: ViewModel[], imageAssets: ReadonlyMap<string, unknown>, path: string, notes: string[]): asserts artboard is Artboard {
  if (!isObject(artboard) || typeof artboard.id !== 'string' || !isNumber(artboard.width) || !isNumber(artboard.height)) {
    throw new Error(`Artboard no válido en ${path}`);
  }
  if (artboard.backgroundEnabled !== undefined && typeof artboard.backgroundEnabled !== 'boolean') throw new Error(`Fondo no válido en ${path}`);
  if (artboard.lockAspect !== undefined && typeof artboard.lockAspect !== 'boolean') throw new Error(`Proporción no válida en ${path}`);
  if (!Array.isArray(artboard.children) || !Array.isArray(artboard.animations)) throw new Error(`Artboard incompleto en ${path}`);
  artboard.children.forEach((node, i) => assertNode(node, `${path}.children[${i}]`, imageAssets, notes));
  artboard.animations.forEach((animation, i) => assertAnimation(animation, `${path}.animations[${i}]`));
  assertConstraints(artboard as unknown as Artboard, path);
  assertClips(artboard as unknown as Artboard, path);
  assertSkins(artboard as unknown as Artboard, path, notes);
  sanitizeVertexData(artboard as unknown as Artboard, notes);
  sanitizePaintTracks(artboard as unknown as Artboard, notes);
  // Un hueso hijo de otro nace en su punta: se recoloca por si el archivo se editó a mano.
  for (const name of syncBoneChains(artboard.children as SceneNode[])) {
    notes.push(`${name} (${artboard.name}): su posición no coincidía con la punta de su hueso padre y se ha recolocado allí`);
  }
  // Archivos anteriores a la fase 2c no tienen View Model asignado.
  artboard.viewModelId ??= null;
  artboard.viewModelInstanceId ??= null;
  const viewModel = viewModels.find((vm) => vm.id === artboard.viewModelId);
  const instanceValid = artboard.viewModelInstanceId === null || viewModel?.instances.some((i) => i.id === artboard.viewModelInstanceId);
  if ((artboard.viewModelId !== null && !viewModel) || !instanceValid) throw new Error(`View Model del artboard no válido en ${path}`);
  // Archivos anteriores a la fase 2 no tienen State Machines.
  artboard.stateMachines ??= [];
  if (!Array.isArray(artboard.stateMachines)) throw new Error(`Artboard incompleto en ${path}`);
  const complete = artboard as unknown as Artboard;
  const properties = new Map(viewModels.flatMap((vm) => vm.properties.map((p) => [p.id, p] as const)));
  artboard.stateMachines.forEach((machine, i) => assertStateMachine(machine, complete, properties, `${path}.stateMachines[${i}]`));
}

/** Lee un .anim.json y valida su estructura. Lanza un Error con mensaje legible. */
/** Documento abierto y lo que hubo que cambiar para que Rive lo entienda. */
export interface ParsedProject {
  document: AnimDocument;
  notes: string[];
}

export function parseProject(text: string): AnimDocument {
  return parseProjectWithNotes(text).document;
}

/** Hold no existe en una transición de Rive (su runtime mezcla en lineal): los archivos antiguos pasan a Linear. */
function migrateHoldTransitions(document: AnimDocument): string[] {
  const notes: string[] = [];
  for (const artboard of document.artboards) {
    for (const machine of artboard.stateMachines) {
      const count = machine.layers.flatMap((layer) => layer.transitions).filter((t) => t.interpolation.type === 'hold').length;
      for (const layer of machine.layers) for (const t of layer.transitions) if (t.interpolation.type === 'hold') t.interpolation = { type: 'linear' };
      if (count) notes.push(`${artboard.name} / ${machine.name}: ${count} transición(es) tenían interpolación Hold, que Rive no admite; ahora son Linear`);
    }
  }
  return notes;
}

export function parseProjectWithNotes(text: string): ParsedProject {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es JSON válido');
  }
  if (!isObject(data) || data.format !== PROJECT_FORMAT) throw new Error('No es un proyecto de animador (.anim.json)');
  if (data.version !== 1 && data.version !== 2) throw new Error(`Versión de proyecto no soportada: ${String(data.version)}`);
  const document = data.document;
  if (!isObject(document) || !Array.isArray(document.artboards) || document.artboards.length === 0) {
    throw new Error('El proyecto no tiene artboards');
  }
  // Archivos sin fuentes propias no tienen el campo (y así se quedan).
  if (document.fonts !== undefined) {
    if (!Array.isArray(document.fonts)) throw new Error('Fuentes no válidas');
    document.fonts.forEach((font, i) => assertFont(font, `fonts[${i}]`));
  }
  // Archivos sin imágenes no tienen el campo (los anteriores a F60 se abren tal cual).
  if (document.images !== undefined) {
    if (!Array.isArray(document.images)) throw new Error('Imágenes no válidas');
    document.images.forEach((image, i) => assertImageAsset(image, `images[${i}]`));
  }
  const imageAssets = new Map((document.images as { id: string }[] | undefined)?.map((image) => [image.id, image] as const));
  // Archivos anteriores a la fase 2c no tienen View Models.
  document.viewModels ??= [];
  if (!Array.isArray(document.viewModels)) throw new Error('View Models no válidos');
  document.viewModels.forEach((viewModel, i) => assertViewModel(viewModel, `viewModels[${i}]`));
  const viewModels = document.viewModels as ViewModel[];
  const repairs: string[] = [];
  // v1: fill, stroke y trim sueltos; v2: la lista de pinturas con sus efectos.
  if (data.version === 1) for (const artboard of document.artboards) if (isObject(artboard)) migrateArtboardV1(artboard, repairs);
  document.artboards.forEach((artboard, i) => assertArtboard(artboard, viewModels, imageAssets, `artboards[${i}]`, repairs));
  const parsed = document as unknown as AnimDocument;
  const result: AnimDocument = { ...parsed, version: 2, defaultInterpolation: parsed.defaultInterpolation ?? { type: 'linear' } };
  return { document: result, notes: [...migrateHoldTransitions(result), ...damagedImageNotes(result), ...repairs] };
}

function damagedImageNotes(document: AnimDocument): string[] {
  return (document.images ?? []).flatMap((image) => {
    const reason = inspectImageAsset(image);
    return reason ? [`${imageDamageMessage(image, reason)}. Se ve como un marcador en el Stage y figura como dañada en Assets; el resto del proyecto funciona. Quítala o impórtala otra vez.`] : [];
  });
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
  return readAutosaveWithNotes(storage)?.document ?? null;
}

/** Como readAutosave, con lo que hubo que cambiar para que Rive lo entienda (el aviso de File > Open). */
export function readAutosaveWithNotes(storage: Storage | undefined = globalThis.localStorage): ParsedProject | null {
  try {
    const text = storage?.getItem(AUTOSAVE_KEY);
    return text ? parseProjectWithNotes(text) : null;
  } catch {
    return null;
  }
}
