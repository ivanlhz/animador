// Estado del editor: documento con historial + estado de interfaz.
// Las acciones viven aquí para que los componentes solo pinten y los hooks
// solo traduzcan eventos a acciones.
import { evaluateProperty, resolveArtboard } from '../engine/evaluate';
import { StateMachineInstance, type PointerKind, type StateMachineSnapshot } from '../engine/stateMachine';
import { applyToPoint, applyToVector, invert, multiply, rotationDeg, scaling } from '../geometry/matrix';
import { isProcedural, proceduralToPaths } from '../geometry/convertToPath';
import { setVertexWeights as setSkinWeights } from '../geometry/skinning';
import { vertexType } from '../geometry/vertexEdit';
import {
  allVertexProperties,
  insertVertexIn,
  patchChannels,
  removeVerticesIn,
  setVertexTypesIn,
  toggleClosedIn,
  writeVertexPatches,
  type VertexPatch,
} from '../model/vertexEditing';
import { sameVertex, type VertexRef } from '../model/vertexTracks';
import { vertexSpace } from '../render/vertexSpace';
import { alignDeltas, type AlignAction } from '../model/align';
import {
  canConnect,
  createAnimationState,
  createInput,
  createLayer,
  createStateMachine,
  createTransition,
  defaultCondition,
  moveInList,
  removeAnimationReferences,
  removeInput,
  removeNodeReferences,
  removeState,
} from '../model/stateMachine';
import { createAnimation, createArtboard, createBone, createDocument, createId, createImage, createShape, createText, createViewModel } from '../model/factory';
import { isRootBone, normalizeBones, removeBonePositionTracks } from '../model/bones';
import { duplicateNodes, groupNodes, setOriginKeepingPosition, ungroupNode } from '../model/editing';
import { copyKeyframes, findTrack, lastKeyFrame, moveKeyframes, pasteKeyframes, removeKeyframes, upsertKeyframe, type KeyClip } from '../model/keyframes';
import { addEffect, addPaint, createDashEffect, createFillPaint, createStrokePaint, createTrimEffect, defaultPaintName, dropPaintTracks, findEffect, findPaint, isPaintProperty, moveEffect, movePaint, paintAcceptsEffect, remapPaintProperty, removeEffect, removePaint, toggleDashOffsetUnit as toggleEffectOffsetUnit } from '../model/paints';
import { readProperty, supportsProperty, writeProperty } from '../model/properties';
import { findNode, locateNode, lockedNodeIds, moveNodeTo, rangeBetween, removeNode, reorderNodes, walkNodes, type ReorderMode } from '../model/tree';
import type {
  AnimatableProperty,
  AnimDocument,
  ConditionOperator,
  Animation,
  Artboard,
  BoneNode,
  BoneWeight,
  DistanceConstraint,
  Geometry,
  ImageAsset,
  InputType,
  InputValue,
  Interpolation,
  KeyframeValue,
  ListenerAction,
  ListenerActionDraft,
  PaintEffect,
  PropertyValue,
  SceneNode,
  ShapeNode,
  ShapePaint,
  StateMachine,
  StateMachineLayer,
  StateMachineListener,
  StateTransition,
  TextGeometry,
  Transform,
  Vec2,
  VertexType,
  ViewModel,
  ViewModelProperty,
  ViewModelPropertyType,
} from '../model/types';
import {
  addProperty,
  artboardDataContext,
  createInstance,
  createProperty,
  defaultPropertyAction,
  defaultPropertyCondition,
  findProperty,
  removeInstance,
  removeProperty,
  removeViewModel,
  setEnumOptions,
} from '../model/viewModel';
import { applyPreset } from '../presets/animationPresets';
import { bindShape } from '../render/bind';
import { moveNodeKeepingWorld } from '../render/reparent';
import { computeWorlds } from '../render/scene';
import { forgetDecodedImages, releaseDecodedImage, syncImages } from '../render/imageStore';
import { inspectImageAsset, readImageInfo } from '../importers/imageFile';
import { bytesToBase64, documentFamilies, fontFamilies, isFamilyLoaded, loadCatalogFamily, readFontFile, syncDocumentFonts } from '../text/fonts';
import { fontLicense, nonOflWarning } from '../text/license';
import { createHistory, pushState, redo, replaceState, undo, type History } from './history';

export type EditorMode = 'design' | 'animate';
export type ToolId = 'select' | 'translate' | 'rotate' | 'scale' | 'rectangle' | 'ellipse' | 'polygon' | 'star' | 'pen' | 'text' | 'artboard' | 'group' | 'bone';
export type SidebarTab = 'hierarchy' | 'data' | 'assets';
export type DialogId = 'preview' | 'lottie' | 'shortcuts' | 'recover' | 'about' | null;

export interface Notice {
  id: number;
  text: string;
  tone: 'info' | 'error';
  /** Con acciones el aviso no se cierra solo: espera la respuesta. */
  actions?: { label: string; run(): void }[];
}

export interface ImportedAsset {
  id: string;
  name: string;
  svg: string;
}

export interface Viewport {
  zoom: number;
  panX: number;
  panY: number;
}

/** Lo seleccionado en el State Machine Graph o en el panel de Listeners; el Inspector lo muestra. */
export type GraphSelection = { kind: 'state' | 'transition' | 'listener'; id: string } | null;

/** Texto en edición en el lienzo. created: nació con la herramienta T en esta edición (si se queda vacío, desaparece). */
export interface TextEditState {
  nodeId: string;
  /** Selección [inicio, fin) en unidades UTF-16, como la de un textarea; inicio = fin es el caret. */
  selection: [number, number];
  created: boolean;
}

/** Estilo del texto que cambia el Inspector (el contenido se edita en el lienzo). */
export type TextStylePatch = Partial<Omit<TextGeometry, 'kind' | 'text'>>;

/** Por encima de este tamaño una fuente embebida se nota en cada copia del autoguardado (y en el respaldo de localStorage, ~5 MB, puede no caber). */
/** Un hueso más corto que esto (px) es un clic sin arrastre: no se crea. */
const MIN_BONE_LENGTH = 1;
const LARGE_FONT_BYTES = 1024 * 1024;
/** Lo mismo para una imagen embebida (va en base64 dentro del .anim.json). */
const LARGE_IMAGE_BYTES = 1024 * 1024;

/** Máquina en reproducción: la instancia vive en el store y la interfaz solo ve esta foto. */
export interface StateMachinePlayback {
  machineId: string;
  snapshot: StateMachineSnapshot;
  /** Artboard con la pose actual, lo que pinta el Stage. */
  pose: Artboard;
}

/** Modo Edit Vertices: el trazado que se edita y los vértices seleccionados (no forma parte del historial). */
export interface VertexEditState {
  nodeId: string;
  selected: VertexRef[];
}

export interface EditorState {
  history: History<AnimDocument>;
  /** Sube cuando termina de descargarse una fuente del catálogo: el Stage y el layout se rehacen con ella. */
  fontsVersion: number;
  /** Sube cuando termina de decodificarse una imagen del documento: el Stage la pinta en cuanto está. */
  imagesVersion: number;
  activeArtboardId: string;
  selection: string[];
  /** Última fila de Hierarchy pulsada: origen del rango con Shift+clic. */
  selectionAnchor: string | null;
  /** El artboard está seleccionado (fila de Hierarchy, su nombre en el Stage, arrastrar su borde o Esc desde el primer nivel): enseña sus asas y su fila resaltada. Sin selección no lo está. */
  artboardSelected: boolean;
  mode: EditorMode;
  tool: ToolId;
  activeAnimationId: string | null;
  playheadFrame: number;
  playing: boolean;
  selectedKeyIds: string[];
  showOnlySelected: boolean;
  sidebarTab: SidebarTab;
  /** Modo origen (Y, el Freeze de Rive): las flechas del gizmo mueven el pivote y el dibujo no se mueve. */
  originMode: boolean;
  dialog: DialogId;
  /** Sube cada vez que se carga otro documento entero (New, Open, abrir una copia): el autoguardado empieza una copia nueva. */
  documentEpoch: number;
  notice: Notice | null;
  assets: ImportedAsset[];
  viewport: Viewport;
  /** Petición de encuadre (F); el Stage la resuelve porque conoce su tamaño. */
  frameRequest: number;
  /** State Machine abierta en el Graph (sustituye al Timeline). Excluye a activeAnimationId en la interfaz. */
  activeStateMachineId: string | null;
  activeLayerId: string | null;
  graphSelection: GraphSelection;
  /** Estados seleccionados en el Graph (con rectángulo o Shift); el último es graphSelection. Vacío si no se seleccionó un estado. */
  graphStates: string[];
  /** Transiciones seleccionadas en el Graph (rectángulo o Shift); pueden ir mezcladas con estados. */
  graphTransitions: string[];
  smPlayback: StateMachinePlayback | null;
  textEdit: TextEditState | null;
  /** Edit Vertices (F76): null = fuera del modo. Se cierra solo si el trazado deja de ser la única selección. */
  vertexEdit: VertexEditState | null;
}

type Listener = () => void;

const PROPERTY_TYPE_NAMES: Record<ViewModelPropertyType, string> = { boolean: 'Boolean', number: 'Number', string: 'String', trigger: 'Trigger', enum: 'Enum' };

/** Cambio de la fuente de una condición (propiedad del View Model o Input legacy), del operador o del valor. */
export interface ConditionPatch {
  propertyId?: string;
  inputId?: string;
  op?: ConditionOperator;
  value?: PropertyValue;
}

/** Acción Input Change por defecto según el tipo del input. */
function defaultAction(inputId: string, type: InputType): ListenerAction {
  const id = createId('action');
  if (type === 'boolean') return { id, inputId, type: 'setBoolean', value: true };
  if (type === 'number') return { id, inputId, type: 'setNumber', value: 0 };
  return { id, inputId, type: 'fireTrigger' };
}

export class EditorStore {
  private state: EditorState;
  private readonly listeners = new Set<Listener>();
  /** Documento al empezar un arrastre: al terminar se guarda como un solo paso. */
  private transactionBase: AnimDocument | null = null;
  private noticeCounter = 0;
  /** Valores de la cadena al empezar una edición larga (scrub): la proporción sale de ahí, no del valor anterior. */
  private aspectBaseline: { key: string; values: [number, number] } | null = null;
  /** Instancia viva de la State Machine en reproducción (mutable, fuera del estado). */
  private smInstance: StateMachineInstance | null = null;

  constructor(document: AnimDocument = createDocument()) {
    this.state = EditorStore.initialState(document);
    syncDocumentFonts(document.fonts);
    void syncImages(document.images);
    void this.loadCatalogFonts(documentFamilies(document));
  }

  private static initialState(document: AnimDocument): EditorState {
    const artboard = document.artboards[0];
    return {
      history: createHistory(document),
      activeArtboardId: artboard.id,
      selection: [],
      selectionAnchor: null,
      artboardSelected: false,
      mode: 'design',
      tool: 'select',
      activeAnimationId: artboard.animations[0]?.id ?? null,
      playheadFrame: 0,
      playing: false,
      selectedKeyIds: [],
      showOnlySelected: false,
      sidebarTab: 'hierarchy',
      originMode: false,
      dialog: null,
      documentEpoch: 0,
      notice: null,
      assets: [],
      viewport: { zoom: 1, panX: 0, panY: 0 },
      frameRequest: 0,
      activeStateMachineId: null,
      activeLayerId: null,
      graphSelection: null, graphStates: [], graphTransitions: [],
      smPlayback: null,
      textEdit: null,
      vertexEdit: null,
      fontsVersion: 0,
      imagesVersion: 0,
    };
  }

  /** Edit Vertices solo vale mientras el trazado exista y sea la única selección; y sus vértices seleccionados, mientras existan (deshacer los quita). */
  private static withValidVertexEdit(state: EditorState): EditorState {
    const edit = state.vertexEdit;
    if (!edit) return state;
    const artboard = state.history.present.artboards.find((a) => a.id === state.activeArtboardId);
    const node = artboard ? findNode(artboard, edit.nodeId) : null;
    if (node?.type !== 'shape' || node.geometry.kind !== 'path' || state.selection.length !== 1 || state.selection[0] !== edit.nodeId || state.smPlayback) return { ...state, vertexEdit: null };
    const paths = node.geometry.paths;
    const selected = edit.selected.filter((v) => v.index < (paths[v.path]?.vertices.length ?? 0));
    return selected.length === edit.selected.length ? state : { ...state, vertexEdit: { ...edit, selected } };
  }

  // ---- suscripción (useSyncExternalStore) ----
  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.state;

  private set(patch: Partial<EditorState>): void {
    const { fonts, images } = this.document;
    this.state = EditorStore.withValidVertexEdit({ ...this.state, ...patch });
    // Las fuentes embebidas se registran para el layout en cuanto cambian (también al deshacer).
    if (this.document.fonts !== fonts) syncDocumentFonts(this.document.fonts);
    // Las imágenes empiezan a decodificarse en cuanto aparecen en el documento (importar, deshacer o abrir).
    if (this.document.images !== images) void syncImages(this.document.images);
    this.listeners.forEach((listener) => listener());
  }

  // ---- lectura ----
  get document(): AnimDocument {
    return this.state.history.present;
  }

  get artboard(): Artboard {
    return this.document.artboards.find((a) => a.id === this.state.activeArtboardId) ?? this.document.artboards[0];
  }

  get animation(): Animation | null {
    return this.artboard.animations.find((a) => a.id === this.state.activeAnimationId) ?? null;
  }

  /** En Animate con una animación seleccionada, tocar una propiedad crea key (como en Rive). Con el Graph abierto no. */
  get keying(): boolean {
    return this.state.mode === 'animate' && this.animation !== null && this.state.activeStateMachineId === null;
  }

  get stateMachine(): StateMachine | null {
    return this.artboard.stateMachines.find((m) => m.id === this.state.activeStateMachineId) ?? null;
  }

  get layer(): StateMachineLayer | null {
    const machine = this.stateMachine;
    return machine?.layers.find((l) => l.id === this.state.activeLayerId) ?? machine?.layers[0] ?? null;
  }

  // ---- documento e historial ----
  /** Aplica una receta sobre una copia del documento. Si devuelve false no hay cambio y no se crea paso de deshacer. */
  updateDocument(recipe: (draft: AnimDocument) => unknown, options: { transient?: boolean } = {}): void {
    // Los assets de imagen no cambian nunca (se añaden o se quitan en bloque): se comparten en vez de copiar megas por cada paso de un arrastre.
    const { images, ...rest } = this.document;
    const draft: AnimDocument = structuredClone(rest);
    if (images) draft.images = images;
    if (recipe(draft) === false) return;
    // La instancia en reproducción se construyó con el documento anterior.
    if (this.state.smPlayback) this.stopStateMachine();
    const transient = options.transient || this.transactionBase !== null;
    const history = transient ? replaceState(this.state.history, draft) : pushState(this.state.history, draft);
    this.set({ history });
  }

  private updateArtboard(recipe: (artboard: Artboard, draft: AnimDocument) => unknown, options?: { transient?: boolean }): void {
    const artboardId = this.artboard.id;
    this.updateDocument((draft) => {
      const artboard = draft.artboards.find((a) => a.id === artboardId);
      if (!artboard) return false;
      const result = recipe(artboard, draft);
      if (result !== false) normalizeBones(artboard);
      return result;
    }, options);
  }

  beginTransaction(): void {
    if (this.transactionBase === null) {
      this.transactionBase = this.document;
      this.aspectBaseline = null;
    }
  }

  /**
   * [este eje, otro eje] al empezar la edición. Fuera de una transacción cada
   * llamada es una edición nueva y se lee el valor actual; dentro, se fija en la primera.
   */
  private aspectStart(key: string, read: () => [number, number]): [number, number] {
    if (this.transactionBase === null) return read();
    if (this.aspectBaseline?.key !== key) this.aspectBaseline = { key, values: read() };
    return this.aspectBaseline.values;
  }

  endTransaction(): void {
    const base = this.transactionBase;
    this.transactionBase = null;
    this.aspectBaseline = null;
    if (base && base !== this.document) {
      const history = pushState({ ...this.state.history, present: base }, this.document, base);
      this.set({ history });
    }
  }

  undo = () => {
    this.endTextEdit();
    this.stopStateMachine();
    this.set({ history: undo(this.state.history) });
    this.sanitizeSelection();
  };

  redo = () => {
    this.endTextEdit();
    this.stopStateMachine();
    this.set({ history: redo(this.state.history) });
    this.sanitizeSelection();
  };

  /** Quita de la selección lo que ya no existe tras deshacer o borrar. */
  private sanitizeSelection(): void {
    const document = this.document;
    let artboard = document.artboards.find((a) => a.id === this.state.activeArtboardId);
    const patch: Partial<EditorState> = {};
    if (!artboard) {
      artboard = document.artboards[0];
      patch.activeArtboardId = artboard.id;
    }
    patch.selection = this.state.selection.filter((id) => findNode(artboard!, id));
    if (this.state.activeAnimationId && !artboard.animations.some((a) => a.id === this.state.activeAnimationId)) {
      patch.activeAnimationId = artboard.animations[0]?.id ?? null;
    }
    const machine = artboard.stateMachines.find((m) => m.id === this.state.activeStateMachineId);
    if (!machine) {
      Object.assign(patch, { activeStateMachineId: null, activeLayerId: null, graphSelection: null, graphStates: [], graphTransitions: [] });
    } else {
      if (!machine.layers.some((l) => l.id === this.state.activeLayerId)) patch.activeLayerId = machine.layers[0].id;
      if (!this.graphSelectionExists(machine, patch.activeLayerId ?? this.state.activeLayerId)) Object.assign(patch, { graphSelection: null, graphStates: [], graphTransitions: [] });
    }
    this.set(patch);
  }

  private graphSelectionExists(machine: StateMachine, layerId: string | null): boolean {
    const selection = this.state.graphSelection;
    if (!selection) return true;
    if (selection.kind === 'listener') return machine.listeners.some((l) => l.id === selection.id);
    const layer = machine.layers.find((l) => l.id === layerId);
    const stateIds = layer?.states.map((s) => s.id) ?? [];
    const transitionIds = layer?.transitions.map((t) => t.id) ?? [];
    return this.state.graphStates.every((id) => stateIds.includes(id)) && this.state.graphTransitions.every((id) => transitionIds.includes(id));
  }

  loadDocument(document: AnimDocument): void {
    this.smInstance = null;
    this.transactionBase = null;
    this.aspectBaseline = null;
    // fontsVersion sigue adelante: si volviera a 0, un suscriptor que ya vio 1 se perdería la siguiente subida.
    this.state = { ...EditorStore.initialState(document), sidebarTab: this.state.sidebarTab, assets: this.state.assets, documentEpoch: this.state.documentEpoch + 1, fontsVersion: this.state.fontsVersion };
    syncDocumentFonts(document.fonts);
    // Los bitmaps del documento anterior se cierran antes de decodificar los del nuevo: no se acumulan al abrir y abrir.
    forgetDecodedImages();
    void syncImages(document.images);
    this.listeners.forEach((listener) => listener());
    void this.loadCatalogFonts(documentFamilies(document));
  }

  /** Sustituye el documento entero conservando el historial: un Ctrl+Z devuelve el anterior. */
  replaceDocumentUndoable(document: AnimDocument): void {
    const history = pushState(this.state.history, document);
    this.loadDocument(document);
    this.set({ history });
  }

  /**
   * Descarga las familias del catálogo que aún no están (los textos del documento las usan, o se acaba de elegir una)
   * y repinta. Devuelve cuando están o ha fallado (el fallo se avisa y se sigue pintando con Inter).
   */
  async loadCatalogFonts(families: readonly string[]): Promise<void> {
    const missing = [...new Set(families)].filter((family) => !isFamilyLoaded(family));
    if (missing.length === 0) return;
    const results = await Promise.allSettled(missing.map((family) => loadCatalogFamily(family)));
    results.forEach((result, i) => {
      if (result.status === 'rejected') this.notify(`No se pudo cargar la fuente ${missing[i]}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`, 'error');
    });
    this.set({ fontsVersion: this.state.fontsVersion + 1 });
  }

  /** Antes de exportar: las fuentes del catálogo que usa el documento tienen que estar descargadas. */
  ensureDocumentFonts(): Promise<void> {
    return this.loadCatalogFonts(documentFamilies(this.document));
  }

  // ---- interfaz ----
  notify(text: string, tone: Notice['tone'] = 'info', actions?: Notice['actions']): void {
    this.set({ notice: { id: ++this.noticeCounter, text, tone, actions } });
  }

  dismissNotice = () => this.set({ notice: null });

  setMode(mode: EditorMode): void {
    if (mode === 'design') this.stopStateMachine();
    const patch: Partial<EditorState> = { mode, playing: false };
    if (mode === 'animate') patch.originMode = false;
    if (mode === 'animate' && !this.animation) {
      patch.activeAnimationId = this.artboard.animations[0]?.id ?? null;
    }
    this.set(patch);
  }

  /** Tecla Y. El origen no se anima, así que solo se activa en Design. */
  toggleOriginMode(): void {
    if (this.state.mode !== 'design') {
      this.notify('El origen se edita en Design', 'info');
      return;
    }
    this.set({ originMode: !this.state.originMode });
  }

  toggleMode = () => this.setMode(this.state.mode === 'design' ? 'animate' : 'design');

  setTool(tool: ToolId): void {
    this.set({ tool });
  }

  setSidebarTab(tab: SidebarTab): void {
    this.set({ sidebarTab: tab });
  }

  openDialog(dialog: DialogId): void {
    this.set({ dialog, playing: false });
  }

  setViewport(viewport: Viewport): void {
    this.set({ viewport });
  }

  requestFrameSelection(): void {
    this.set({ frameRequest: this.state.frameRequest + 1 });
  }

  /**
   * Al cambiar la selección de capas solo siguen seleccionadas las keys de las capas
   * que quedan seleccionadas: Ctrl+D y Supr actúan sobre lo que se ve, no sobre keys
   * de una capa que ya no está elegida.
   */
  private keysOf(selection: readonly string[], artboardSelected: boolean): string[] {
    const keys = this.state.selectedKeyIds;
    const animation = this.animation;
    if (keys.length === 0 || !animation) return keys;
    const owners = new Set(selection);
    if (artboardSelected) owners.add(this.artboard.id);
    const kept = new Set(animation.tracks.filter((t) => owners.has(t.nodeId)).flatMap((t) => t.keyframes.map((k) => k.id)));
    return keys.filter((id) => kept.has(id));
  }

  select(ids: string[]): void {
    this.set({ selection: ids, selectionAnchor: ids[ids.length - 1] ?? null, artboardSelected: false, selectedKeyIds: this.keysOf(ids, false) });
  }

  /** Selecciona el artboard activo (y ninguna capa). */
  selectArtboard(): void {
    this.set({ selection: [], selectionAnchor: null, artboardSelected: true, selectedKeyIds: this.keysOf([], true) });
  }

  toggleSelection(id: string): void {
    const selection = this.state.selection.includes(id) ? this.state.selection.filter((s) => s !== id) : [...this.state.selection, id];
    this.set({ selection, selectionAnchor: id, artboardSelected: false, selectedKeyIds: this.keysOf(selection, false) });
  }

  /**
   * Clic en una fila de Hierarchy. `visibleIds` es el orden en pantalla (sin las
   * filas plegadas). replace: clic simple, fija el ancla. toggle: Ctrl+clic.
   * range: Shift+clic, del ancla a la fila (con `add` se suma a la selección
   * en vez de sustituirla). Sin ancla visible, un rango se comporta como clic simple.
   */
  clickLayer(id: string, mode: 'replace' | 'toggle' | 'range', visibleIds: readonly string[], add = false): void {
    if (mode === 'toggle') return this.toggleSelection(id);
    const anchor = this.state.selectionAnchor;
    const range = mode === 'range' && anchor ? rangeBetween(visibleIds, anchor, id) : null;
    if (!range) return this.select([id]);
    const selection = add ? [...this.state.selection, ...range.filter((r) => !this.state.selection.includes(r))] : range;
    this.set({ selection, artboardSelected: false, selectedKeyIds: this.keysOf(selection, false) });
  }

  /** Esc: selecciona el padre de la selección actual. */
  selectParent(): void {
    const id = this.state.selection[this.state.selection.length - 1];
    if (!id) return;
    const parent = locateNode(this.artboard, id)?.parent;
    if (parent) this.select([parent.id]);
    else this.selectArtboard();
  }

  setActiveArtboard(artboardId: string): void {
    const artboard = this.document.artboards.find((a) => a.id === artboardId);
    if (!artboard) return;
    this.stopStateMachine();
    this.set({
      activeArtboardId: artboardId,
      selection: [],
      artboardSelected: false,
      activeAnimationId: artboard.animations[0]?.id ?? null,
      playheadFrame: 0,
      playing: false,
      selectedKeyIds: [],
      activeStateMachineId: null,
      activeLayerId: null,
      graphSelection: null, graphStates: [], graphTransitions: [],
    });
  }

  // ---- propiedades (Design vs Animate) ----
  /** Valor que muestra el Inspector: en Animate, el evaluado en el playhead. */
  displayedValue(node: SceneNode, property: AnimatableProperty): KeyframeValue {
    if (!this.keying) return readProperty(node, property);
    return evaluateProperty(node, this.animation, property, this.state.playheadFrame);
  }

  /**
   * Cambia una propiedad animable. En Animate con timeline seleccionado crea o
   * actualiza la key en el playhead; en Design cambia el valor de diseño.
   */
  setProperty(nodeId: string, property: AnimatableProperty, value: KeyframeValue, options: { transient?: boolean } = {}): void {
    this.setProperties(nodeId, { [property]: value } as Partial<Record<AnimatableProperty, KeyframeValue>>, options);
  }

  setProperties(nodeId: string, values: Partial<Record<AnimatableProperty, KeyframeValue>>, options: { transient?: boolean } = {}): void {
    this.updateArtboard((artboard, draft) => {
      const node = findNode(artboard, nodeId);
      if (node) this.applyValues(artboard, draft, node, values);
    }, options);
  }

  /** Escribe los valores en el borrador: una key en el playhead en Animate con timeline, o el valor de diseño. */
  private applyValues(artboard: Artboard, draft: AnimDocument, node: SceneNode, values: Partial<Record<AnimatableProperty, KeyframeValue>>): void {
    const frame = Math.round(this.state.playheadFrame);
    for (const [property, value] of Object.entries(values) as [AnimatableProperty, KeyframeValue][]) {
      if (!supportsProperty(node, property)) continue;
      // Solo el hueso raíz tiene posición propia: la de un hijo es la punta de su padre.
      if (node.type === 'bone' && (property === 'x' || property === 'y') && !isRootBone(artboard, node.id)) continue;
      if (this.keying) {
        const animation = artboard.animations.find((a) => a.id === this.state.activeAnimationId)!;
        upsertKeyframe(animation, node.id, property, { id: createId('key'), frame, value, interpolation: draft.defaultInterpolation });
      } else {
        writeProperty(node, property, value);
      }
    }
  }

  // ---- pinturas de una forma (F85): una operación por pintura y por efecto, un paso de deshacer cada una ----

  /** Añade un Fill o un Stroke delante de las demás pinturas y devuelve su id. */
  addShapePaint(nodeId: string, kind: ShapePaint['kind']): string | null {
    let created: string | null = null;
    this.updateArtboard((artboard) => {
      const node = findNode(artboard, nodeId);
      if (node?.type !== 'shape') return false;
      const paint = kind === 'fill' ? createFillPaint() : createStrokePaint();
      paint.name = defaultPaintName(node, kind);
      addPaint(node, paint);
      created = paint.id;
    });
    return created;
  }

  /** Quita una pintura y sus pistas en todas las animaciones. */
  removeShapePaint(nodeId: string, paintId: string): void {
    this.updateArtboard((artboard) => {
      const node = findNode(artboard, nodeId);
      if (node?.type !== 'shape' || !findPaint(node, paintId)) return false;
      removePaint(node, paintId, artboard.animations);
    });
    this.dropStaleKeySelection();
  }

  /** Cambia una pintura de sitio en la lista del modelo (el índice 0 queda detrás). */
  moveShapePaint(nodeId: string, paintId: string, index: number): void {
    this.updateNode(nodeId, (node) => node.type === 'shape' && movePaint(node, paintId, index));
  }

  /** Cambio de diseño de una pintura (nombre, ojo, cap, join, degradado...). Los valores animables van por setProperty. */
  updateShapePaint(nodeId: string, paintId: string, recipe: (paint: ShapePaint) => void, options?: { transient?: boolean }): void {
    this.updateNode(
      nodeId,
      (node) => {
        const paint = node.type === 'shape' ? findPaint(node, paintId) : undefined;
        if (paint) recipe(paint);
      },
      options,
    );
  }

  /** Añade un efecto al final de la lista de la pintura (se aplica el último) y devuelve su id. El texto y el Dash de un Fill no lo admiten. */
  addPaintEffect(nodeId: string, paintId: string, kind: PaintEffect['kind']): string | null {
    let created: string | null = null;
    this.updateArtboard((artboard) => {
      const node = findNode(artboard, nodeId);
      const paint = node?.type === 'shape' ? findPaint(node, paintId) : undefined;
      if (node?.type !== 'shape' || !paint || !paintAcceptsEffect(node, paint, kind)) return false;
      const effect = kind === 'trim' ? createTrimEffect() : createDashEffect();
      addEffect(paint, effect);
      created = effect.id;
    });
    return created;
  }

  /** Quita un efecto y sus pistas en todas las animaciones. */
  removePaintEffect(nodeId: string, paintId: string, effectId: string): void {
    this.updateArtboard((artboard) => {
      const node = findNode(artboard, nodeId);
      if (node?.type !== 'shape' || !findPaint(node, paintId)) return false;
      removeEffect(node, paintId, effectId, artboard.animations);
    });
    this.dropStaleKeySelection();
  }

  movePaintEffect(nodeId: string, paintId: string, effectId: string, index: number): void {
    this.updateShapePaint(nodeId, paintId, (paint) => moveEffect(paint, effectId, index));
  }

  /** Cambio de diseño de un efecto (modo del Trim, tramos del Dash, unidades). Start, End y Offset son animables: van por setProperty. */
  updatePaintEffect(nodeId: string, paintId: string, effectId: string, recipe: (effect: PaintEffect) => void, options?: { transient?: boolean }): void {
    this.updateShapePaint(
      nodeId,
      paintId,
      (paint) => {
        const effect = findEffect(paint, effectId);
        if (effect) recipe(effect);
      },
      options,
    );
  }

  /** Offset del Dash en px o en %: sus keys guardan números de la otra unidad, así que se quitan (un solo paso de deshacer). */
  toggleDashOffsetUnit(nodeId: string, paintId: string, effectId: string): void {
    this.updateArtboard((artboard) => {
      const node = findNode(artboard, nodeId);
      const effect = node?.type === 'shape' ? findPaint(node, paintId)?.effects.find((candidate) => candidate.id === effectId) : undefined;
      if (effect?.kind !== 'dash') return false;
      toggleEffectOffsetUnit(effect);
      dropPaintTracks(artboard.animations, nodeId, paintId, effectId);
    });
    this.dropStaleKeySelection();
  }

  /** Tras quitar pistas, las keys seleccionadas que ya no existen salen de la selección. */
  private dropStaleKeySelection(): void {
    const alive = new Set(this.artboard.animations.flatMap((animation) => animation.tracks.flatMap((track) => track.keyframes.map((key) => key.id))));
    const kept = this.state.selectedKeyIds.filter((id) => alive.has(id));
    if (kept.length !== this.state.selectedKeyIds.length) this.set({ selectedKeyIds: kept });
  }

  /**
   * Aplica una edición a todos los elementos seleccionados (Inspector con varios): una sola
   * entrada de deshacer y, en Animate, una key en cada uno (porque cada edición pasa por setProperties).
   */
  editSelection(recipe: (nodeId: string) => void): void {
    const owner = this.transactionBase === null;
    if (owner) this.beginTransaction();
    for (const id of [...this.state.selection]) recipe(id);
    if (owner) this.endTransaction();
  }

  /** Botón de key del Inspector: añade key con el valor actual o la quita si ya hay una en el playhead. */
  toggleKey(nodeId: string, property: AnimatableProperty): void {
    this.toggleKeys(nodeId, [property]);
  }

  /**
   * Como toggleKey para varias propiedades a la vez (el Trim de la forma vive en todas sus pinturas): si la primera
   * ya tiene key en el playhead se quitan todas, y si no, se pone una en cada una. Un solo paso de deshacer.
   */
  toggleKeys(nodeId: string, properties: readonly AnimatableProperty[]): void {
    let animation = this.animation;
    if (!animation) {
      this.addAnimation();
      animation = this.animation;
    }
    if (this.state.mode !== 'animate') this.setMode('animate');
    const frame = Math.round(this.state.playheadFrame);
    const node = findNode(this.artboard, nodeId);
    if (!node || !animation) return;
    const removing = properties.length > 0 && findTrack(animation, nodeId, properties[0])?.keyframes.some((k) => k.frame === frame);
    const values = properties.map((property) => evaluateProperty(node, animation, property, this.state.playheadFrame));
    const animationId = animation.id;
    this.updateArtboard((artboard, draft) => {
      const target = artboard.animations.find((a) => a.id === animationId)!;
      properties.forEach((property, i) => {
        const existing = findTrack(target, nodeId, property)?.keyframes.find((k) => k.frame === frame);
        if (removing) {
          if (existing) removeKeyframes(target, new Set([existing.id]));
        } else {
          upsertKeyframe(target, nodeId, property, { id: createId('key'), frame, value: values[i], interpolation: draft.defaultInterpolation });
        }
      });
    });
  }

  /** Cambios que no son animables (tamaño, geometría, estilo): siempre de diseño. */
  updateNode(nodeId: string, recipe: (node: SceneNode) => void, options?: { transient?: boolean }): void {
    this.updateArtboard((artboard) => {
      const node = findNode(artboard, nodeId);
      if (node) recipe(node);
    }, options);
  }

  /**
   * Scale X/Y del Inspector. Con la cadena activada el otro eje vale
   * `inicialOtro * (nuevo / inicialEste)`, con los iniciales tomados al empezar la
   * edición (como `sx0 * factor` en los manejadores del Stage): un scrub que pasa
   * por 0 y vuelve recupera la proporción. Si el inicial de este eje es 0 no hay
   * proporción y el otro no se toca. Un solo paso de deshacer.
   */
  setScaleAxis(nodeId: string, axis: 'scaleX' | 'scaleY', value: number, options?: { transient?: boolean }): void {
    const node = findNode(this.artboard, nodeId);
    if (!node) return;
    const otherAxis = axis === 'scaleX' ? 'scaleY' : 'scaleX';
    const values: Partial<Record<AnimatableProperty, number>> = { [axis]: value };
    if (node.lockScale) {
      const [start, otherStart] = this.aspectStart(`scale:${nodeId}:${axis}`, () => [this.displayedValue(node, axis) as number, this.displayedValue(node, otherAxis) as number]);
      if (start !== 0) values[otherAxis] = otherStart * (value / start);
    }
    this.setProperties(nodeId, values, options);
  }

  /** W/H de rectangle y ellipse con la misma regla de cadena; el tamaño no se anima. */
  setShapeSize(nodeId: string, axis: 'width' | 'height', value: number, options?: { transient?: boolean }): void {
    const current = findNode(this.artboard, nodeId);
    if (current?.type !== 'shape' || (current.geometry.kind !== 'rectangle' && current.geometry.kind !== 'ellipse')) return;
    const geometry = current.geometry;
    const otherAxis = axis === 'width' ? 'height' : 'width';
    const [start, otherStart] = this.aspectStart(`size:${nodeId}:${axis}`, () => [geometry[axis], geometry[otherAxis]]);
    this.updateNode(
      nodeId,
      (node) => {
        if (node.type !== 'shape' || (node.geometry.kind !== 'rectangle' && node.geometry.kind !== 'ellipse')) return;
        node.geometry[axis] = value;
        if (node.lockAspect && start !== 0) node.geometry[otherAxis] = Math.max(1, otherStart * (value / start));
      },
      options,
    );
  }

  /** W/H del artboard activo (enteros) con la misma regla de cadena. */
  setArtboardSize(axis: 'width' | 'height', value: number, options?: { transient?: boolean }): void {
    const otherAxis = axis === 'width' ? 'height' : 'width';
    const [start, otherStart] = this.aspectStart(`artboard:${axis}`, () => [this.artboard[axis], this.artboard[otherAxis]]);
    this.updateArtboard((artboard) => {
      artboard[axis] = Math.max(1, Math.round(value));
      if (artboard.lockAspect && start !== 0) artboard[otherAxis] = Math.max(1, Math.round(otherStart * (value / start)));
    }, options);
  }

  /**
   * Arrastre de los bordes del artboard: cuánto se mueve cada borde respecto a su posición actual
   * (l y t positivos lo encogen por la izquierda y por arriba; r y b positivos lo agrandan). El artboard
   * siempre tiene su origen arriba a la izquierda, así que al mover esos dos bordes los hijos de primer
   * nivel (y las keys de su posición) se desplazan lo contrario: no se mueven respecto al mundo.
   * Tamaño entero y de al menos 1 px; un solo paso de deshacer dentro de una transacción.
   */
  resizeArtboardEdges(delta: { l: number; t: number; r: number; b: number }, options?: { transient?: boolean }): void {
    this.updateArtboard((artboard) => {
      const width = Math.max(1, artboard.width - delta.l + delta.r);
      const height = Math.max(1, artboard.height - delta.t + delta.b);
      const shiftX = -delta.l;
      const shiftY = -delta.t;
      artboard.width = width;
      artboard.height = height;
      if (shiftX === 0 && shiftY === 0) return;
      const topLevel = new Set(artboard.children.map((n) => n.id));
      for (const node of artboard.children) {
        node.transform.x += shiftX;
        node.transform.y += shiftY;
      }
      for (const animation of artboard.animations) {
        for (const track of animation.tracks) {
          if (!topLevel.has(track.nodeId) || (track.property !== 'x' && track.property !== 'y')) continue;
          for (const key of track.keyframes) key.value = (key.value as number) + (track.property === 'x' ? shiftX : shiftY);
        }
      }
    }, options);
  }

  /**
   * La cadena se guarda en el documento y se deshace como cualquier cambio. Un
   * nodo admite lockAspect (Size) y lockScale (Scale); el artboard (nodeId null) solo lockAspect.
   */
  setLockAspect(nodeId: string, locked: boolean, field?: 'lockAspect' | 'lockScale'): void;
  setLockAspect(nodeId: null, locked: boolean, field?: 'lockAspect'): void;
  setLockAspect(nodeId: string | null, locked: boolean, field: 'lockAspect' | 'lockScale' = 'lockAspect'): void {
    if (nodeId === null) {
      if (field !== 'lockAspect') throw new Error('El artboard solo tiene la cadena de Size (lockAspect)');
      this.updateArtboard((artboard) => {
        artboard.lockAspect = locked || undefined;
      });
    } else {
      this.updateNode(nodeId, (node) => {
        node[field] = locked || undefined;
      });
    }
  }

  /**
   * Mueve el origen (pivote) sin que el dibujo se mueva: el valor de diseño de x e y se compensa y
   * también las keys de x e y de cada animación, con la rotación y la escala que tiene el nodo en
   * cada key. Los hijos de un grupo no se tocan: su matriz en el mundo no cambia (Freeze). Si la
   * rotación o la escala están animadas, entre keys el pivote nuevo ya no coincide con el viejo.
   */
  setOrigin(nodeId: string, origin: Vec2, options?: { transient?: boolean }): void {
    this.updateArtboard((artboard) => {
      const node = findNode(artboard, nodeId);
      if (!node) return;
      const t = node.transform;
      const shift: Vec2 = [origin[0] - t.originX, origin[1] - t.originY];
      for (const animation of artboard.animations) {
        for (const track of animation.tracks) {
          if (track.nodeId !== nodeId || (track.property !== 'x' && track.property !== 'y')) continue;
          for (const key of track.keyframes) {
            const rotation = evaluateProperty(node, animation, 'rotation', key.frame) as number;
            const scaleX = evaluateProperty(node, animation, 'scaleX', key.frame) as number;
            const scaleY = evaluateProperty(node, animation, 'scaleY', key.frame) as number;
            const moved = applyToVector(multiply(rotationDeg(rotation), scaling(scaleX, scaleY)), shift);
            key.value = (key.value as number) + (track.property === 'x' ? moved[0] : moved[1]);
          }
        }
      }
      setOriginKeepingPosition(node.transform, origin);
    }, options);
  }

  // ---- capas ----
  addShape(geometry: Geometry, transform: Partial<Transform>, options: { transient?: boolean } = {}): string {
    const shape = createShape(geometry, transform);
    this.updateArtboard((artboard) => artboard.children.push(shape), options);
    this.set({ selection: [shape.id] });
    return shape.id;
  }

  insertNode(node: SceneNode): void {
    this.updateArtboard((artboard) => artboard.children.push(node));
    this.set({ selection: [node.id] });
  }

  deleteSelection(): void {
    const ids = this.state.selection;
    if (ids.length === 0) return;
    this.updateArtboard((artboard) => {
      ids.forEach((id) => removeNode(artboard, id));
      removeNodeReferences(artboard);
    });
    this.set({ selection: [] });
  }

  duplicateSelection(): void {
    let created: string[] = [];
    const ids = this.state.selection;
    if (ids.length === 0) return;
    this.updateArtboard((artboard) => {
      created = duplicateNodes(artboard, ids);
    });
    this.set({ selection: created });
  }

  groupSelection(): void {
    const ids = this.state.selection;
    if (ids.length === 0) return;
    let groupId: string | null = null;
    this.updateArtboard((artboard) => {
      groupId = groupNodes(artboard, ids);
    });
    if (groupId) this.set({ selection: [groupId] });
  }

  /** G + clic: grupo vacío en ese punto. */
  addEmptyGroup(at: Vec2): void {
    const group = { id: createId('group'), type: 'group' as const, name: 'Group', visible: true, children: [], transform: { x: at[0], y: at[1], originX: 0, originY: 0, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1 } };
    this.insertNode(group);
  }

  ungroupSelection(): void {
    const ids = this.state.selection;
    const released: string[] = [];
    this.updateArtboard((artboard) => {
      for (const id of ids) released.push(...ungroupNode(artboard, id));
      removeNodeReferences(artboard);
    });
    if (released.length) this.set({ selection: released });
  }

  renameNode(nodeId: string, name: string): void {
    this.updateNode(nodeId, (node) => {
      node.name = name.trim() || node.name;
    });
  }

  toggleVisibility(nodeId: string): void {
    this.updateNode(nodeId, (node) => {
      node.visible = !node.visible;
    });
  }

  /** Candado de Hierarchy: no es un cambio de diseño, pero se guarda en el documento y se deshace. */
  toggleLock(nodeId: string): void {
    // Un hijo bloqueado por su grupo no guarda un `locked` propio que nadie vería: se desbloquea desde el grupo.
    const node = findNode(this.artboard, nodeId);
    if (node && !node.locked && lockedNodeIds(this.artboard).has(nodeId)) return;
    this.updateNode(nodeId, (node) => {
      node.locked = node.locked ? undefined : true;
    });
  }

  /**
   * Orden de pintado de la selección (o de los ids dados): forward / backward
   * un puesto, front / back hasta el extremo. No crea paso de deshacer si ya
   * está en el extremo.
   */
  reorderSelection(mode: ReorderMode, ids: string[] = this.state.selection): void {
    if (ids.length === 0) return;
    this.updateArtboard((artboard) => reorderNodes(artboard, ids, mode));
  }

  moveNode(nodeId: string, parentId: string | null, index: number): void {
    let orphaned: string | null = null;
    this.updateArtboard((artboard) => {
      const location = locateNode(artboard, nodeId);
      if (!location) return false;
      const target = parentId === null ? null : findNode(artboard, parentId);
      // Colgar algo de un hueso (o soltarlo de él) no lo mueve en pantalla. Un hueso que pasa a otro hueso nace en su punta.
      const throughBone = location.parent?.type === 'bone' || target?.type === 'bone';
      const boneIntoBone = location.node.type === 'bone' && target?.type === 'bone';
      const wasRootBone = boneIntoBone && location.parent?.type !== 'bone';
      const result = throughBone && !boneIntoBone ? moveNodeKeepingWorld(artboard, nodeId, parentId, index) : moveNodeTo(artboard, nodeId, parentId, index);
      // Las pistas x e y de un hueso que deja de ser raíz ya no significan nada: se quitan en este mismo paso de deshacer.
      if (result !== false && wasRootBone && locateNode(artboard, nodeId)?.parent?.type === 'bone' && removeBonePositionTracks(artboard, nodeId) > 0) orphaned = location.node.name;
      return result;
    });
    if (orphaned !== null) this.notify(`${orphaned} ya cuelga de otro hueso y no tiene posición propia: se quitaron sus pistas x e y (Ctrl+Z lo devuelve todo)`);
  }

  // ---- huesos y Bind (F61) ----
  /**
   * Coloca un hueso. Sin padre es un hueso raíz que nace en `from` y apunta a `to` (coordenadas del artboard). Con
   * un hueso de padre nace en su punta y apunta a `to`; `from` no cuenta. Devuelve su id, o null si mediría 0.
   */
  addBone(parentId: string | null, from: Vec2, to: Vec2): string | null {
    let created: string | null = null;
    this.updateArtboard((artboard) => {
      const parent = parentId === null ? null : findNode(artboard, parentId);
      if (parentId !== null && parent?.type !== 'bone') return false;
      let count = 0;
      walkNodes(artboard.children, (n) => {
        if (n.type === 'bone') count++;
      });
      let bone: BoneNode;
      if (parent?.type === 'bone') {
        const local = applyToPoint(invert(computeWorlds(artboard).get(parent.id)!), to);
        const vector: Vec2 = [local[0] - parent.length, local[1]];
        const length = Math.hypot(vector[0], vector[1]);
        if (length < MIN_BONE_LENGTH) return false;
        bone = createBone(length, { x: parent.length, y: 0, rotation: (Math.atan2(vector[1], vector[0]) * 180) / Math.PI }, `Bone ${count + 1}`);
        parent.children.push(bone);
      } else {
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        if (length < MIN_BONE_LENGTH) return false;
        bone = createBone(length, { x: from[0], y: from[1], rotation: (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI }, `Bone ${count + 1}`);
        artboard.children.push(bone);
      }
      created = bone.id;
    });
    if (created) this.set({ selection: [created], selectionAnchor: created, artboardSelected: false, selectedKeyIds: this.keysOf([created], false) });
    return created;
  }

  /**
   * Bind: enlaza cada trazado de la selección a los huesos de la selección, con la pose actual de diseño como reposo.
   * Un solo paso de deshacer. Solo se enlazan trazados (BezierPath): una forma procedural hay que convertirla antes.
   */
  bindSelection(): void {
    const nodes = this.state.selection.map((id) => findNode(this.artboard, id)).filter((n): n is SceneNode => n !== null);
    const boneIds = nodes.filter((n) => n.type === 'bone').map((n) => n.id);
    const shapes = nodes.filter((n): n is ShapeNode => n.type === 'shape');
    if (boneIds.length === 0 || shapes.length === 0) {
      this.notify('Para enlazar, selecciona un trazado y uno o varios huesos (Shift o Ctrl+clic en Hierarchy)', 'error');
      return;
    }
    const paths = shapes.filter((shape) => shape.geometry.kind === 'path');
    if (paths.length === 0) {
      this.notify('Solo se enlazan trazados (Pen). Las formas procedurales hay que convertirlas antes a trazado', 'error');
      return;
    }
    this.updateArtboard((artboard) => {
      for (const shape of paths) bindShape(artboard, shape.id, boneIds);
    });
  }

  unbindShape(shapeId: string): void {
    this.updateNode(shapeId, (node) => {
      if (node.type === 'shape') node.skin = undefined;
    });
  }

  /** Pesos de un vértice enlazado: se normalizan a 100 % y se queda con los 4 mayores. */
  setVertexWeights(shapeId: string, pathIndex: number, vertexIndex: number, weights: BoneWeight[], options?: { transient?: boolean }): void {
    this.updateNode(
      shapeId,
      (node) => {
        if (node.type === 'shape' && node.skin) setSkinWeights(node.skin, pathIndex, vertexIndex, weights);
      },
      options,
    );
  }

  // ---- edición de vértices (F76) ----
  /** La forma cuyos vértices se editan, tal como está en el documento (no la evaluada en el playhead). */
  get vertexEditShape(): ShapeNode | null {
    const edit = this.state.vertexEdit;
    const node = edit ? findNode(this.artboard, edit.nodeId) : null;
    return node?.type === 'shape' && node.geometry.kind === 'path' ? node : null;
  }

  /** Enter sobre un trazado (o doble clic): entra en Edit Vertices. Devuelve false si no hay un trazado que editar. */
  enterVertexEdit(nodeId?: string): boolean {
    const id = nodeId ?? (this.state.selection.length === 1 ? this.state.selection[0] : null);
    const node = id ? findNode(this.artboard, id) : null;
    if (node?.type === 'shape' && isProcedural(node.geometry)) {
      this.notify('Esta forma no tiene vértices que editar: pulsa «Convertir en trazado» en el Inspector y luego Enter', 'info');
      return false;
    }
    if (node?.type === 'group') {
      this.notify('Hay un grupo seleccionado: haz doble clic sobre el trazado para entrar en el grupo y seleccionarlo, y después Enter o doble clic otra vez para editar sus vértices', 'info');
      return false;
    }
    if (!id || node?.type !== 'shape' || node.geometry.kind !== 'path') {
      this.notify('Enter edita los vértices de un trazado de la pluma: selecciona uno', 'info');
      return false;
    }
    if (lockedNodeIds(this.artboard).has(id)) {
      this.notify('El trazado está bloqueado: desbloquéalo para editar sus vértices', 'info');
      return false;
    }
    this.endTextEdit();
    this.set({ vertexEdit: { nodeId: id, selected: [] }, selection: [id], selectionAnchor: id, artboardSelected: false, originMode: false, tool: this.state.tool === 'pen' ? 'pen' : 'select' });
    return true;
  }

  /**
   * Convertir en trazado: la elipse, el rectángulo, el polígono o la estrella pasan a ser un trazado de la pluma con el
   * mismo dibujo, para poder editar sus vértices. Es el mismo nodo (fill, stroke, transformación, pistas y recortes siguen
   * donde estaban) y un solo paso de deshacer.
   */
  convertToPath(nodeId?: string): boolean {
    const id = nodeId ?? (this.state.selection.length === 1 ? this.state.selection[0] : null);
    const node = id ? findNode(this.artboard, id) : null;
    const paths = node?.type === 'shape' ? proceduralToPaths(node.geometry) : null;
    if (!id || !paths) {
      this.notify('Convertir en trazado vale para rectángulos, elipses, polígonos y estrellas: selecciona una', 'info');
      return false;
    }
    if (lockedNodeIds(this.artboard).has(id)) {
      this.notify('La forma está bloqueada: desbloquéala para convertirla en trazado', 'info');
      return false;
    }
    this.updateArtboard((artboard) => {
      const target = findNode(artboard, id);
      if (target?.type !== 'shape') return false;
      target.geometry = { kind: 'path', paths };
    });
    return true;
  }

  exitVertexEdit(): void {
    if (!this.state.vertexEdit) return;
    this.set({ vertexEdit: null, ...(this.state.tool === 'pen' ? { tool: 'select' as const } : {}) });
  }

  /** Enter: entra en el modo con el trazado seleccionado y, si ya se está en él, sale. */
  toggleVertexEdit(): void {
    if (this.state.vertexEdit) this.exitVertexEdit();
    else if (this.state.selection.length > 0) this.enterVertexEdit();
  }

  selectVertices(vertices: VertexRef[]): void {
    const edit = this.state.vertexEdit;
    if (edit) this.set({ vertexEdit: { ...edit, selected: vertices } });
  }

  toggleVertexSelection(vertex: VertexRef): void {
    const edit = this.state.vertexEdit;
    if (!edit) return;
    const selected = edit.selected.some((v) => sameVertex(v, vertex)) ? edit.selected.filter((v) => !sameVertex(v, vertex)) : [...edit.selected, vertex];
    this.set({ vertexEdit: { ...edit, selected } });
  }

  /**
   * Mueve vértices o asas. En Design cambia la geometría; en Animate crea o actualiza las keys de esos canales en el
   * playhead (la posición, x e y; un asa, su rotación y su distancia). Un arrastre lo envuelve en beginTransaction.
   */
  setVertices(patches: VertexPatch[], options: { transient?: boolean } = {}): void {
    const shape = this.vertexEditShape;
    if (!shape || patches.length === 0) return;
    const keying = this.keying;
    const animationId = this.state.activeAnimationId;
    const frame = Math.round(this.state.playheadFrame);
    const channels = keying ? patchChannels(patches, (property) => this.displayedValue(shape, property) as number).filter(({ property }) => supportsProperty(shape, property)) : [];
    this.updateArtboard((artboard, draft) => {
      const target = findNode(artboard, shape.id);
      if (target?.type !== 'shape') return false;
      if (!keying) {
        writeVertexPatches(target, patches);
        return;
      }
      const animation = artboard.animations.find((a) => a.id === animationId)!;
      for (const { property, value } of channels) upsertKeyframe(animation, shape.id, property, { id: createId('key'), frame, value, interpolation: draft.defaultInterpolation });
    }, options);
  }

  /** Flechas dentro del modo: empujan los vértices seleccionados dx, dy píxeles del artboard. */
  private nudgeVertices(dx: number, dy: number): void {
    const edit = this.state.vertexEdit;
    const shape = this.vertexEditShape;
    if (!edit || !shape || edit.selected.length === 0) return;
    const displayed = this.keying ? resolveArtboard(this.artboard, this.animation, this.state.playheadFrame) : this.artboard;
    const shown = findNode(displayed, shape.id);
    const space = shown?.type === 'shape' ? vertexSpace(displayed, shown) : null;
    if (!space || shown?.type !== 'shape' || shown.geometry.kind !== 'path') return;
    const geometry = shown.geometry;
    this.setVertices(
      edit.selected.flatMap((vertex) => {
        const at = geometry.paths[vertex.path]?.vertices[vertex.index];
        const local = space.toLocalDelta(vertex, [dx, dy]);
        return at ? [{ ...vertex, position: [at[0] + local[0], at[1] + local[1]] as Vec2 }] : [];
      }),
    );
  }

  /** La estructura del trazado (vértices, tipos, abierto o cerrado) solo se edita en Design: una key por índice de vértice no sobreviviría. */
  private structureEditable(): boolean {
    if (this.state.mode === 'animate') {
      this.notify('Añadir, borrar y cambiar el tipo de los vértices se hace en Design (Tab). En Animate se mueven y se keyan', 'info');
      return false;
    }
    return true;
  }

  /** Aplica un cambio de estructura y avisa si deja sin Bind al trazado (los pesos son por vértice). */
  private editStructure(recipe: (shape: ShapeNode, artboard: Artboard) => boolean | void): void {
    const shape = this.vertexEditShape;
    if (!shape || !this.structureEditable()) return;
    const bound = shape.skin !== undefined;
    this.updateArtboard((artboard) => {
      const target = findNode(artboard, shape.id);
      if (target?.type !== 'shape') return false;
      return recipe(target, artboard);
    });
    const after = this.vertexEditShape;
    if (bound && after && after.skin === undefined) this.notify('Cambió el número de vértices y se quitó el enlace a los huesos (Bind): vuelve a enlazar el trazado', 'info');
  }

  /** Pluma dentro del modo: un clic sobre un tramo lo parte en ese punto. El vértice nuevo queda seleccionado. */
  addVertexAt(pathIndex: number, segment: number, t: number): void {
    let created: number | null = null;
    this.editStructure((shape, artboard) => {
      created = insertVertexIn(artboard, shape, pathIndex, segment, t);
      return created === null ? false : undefined;
    });
    const edit = this.state.vertexEdit;
    if (created !== null && edit) this.set({ vertexEdit: { ...edit, selected: [{ path: pathIndex, index: created }] } });
  }

  /** Supr: borra los vértices seleccionados. Un trazado conserva al menos 2. */
  deleteSelectedVertices(): void {
    const edit = this.state.vertexEdit;
    if (!edit || edit.selected.length === 0 || !this.structureEditable()) return;
    let refused = false;
    this.editStructure((shape, artboard) => {
      const byPath = new Map<number, number[]>();
      for (const vertex of edit.selected) byPath.set(vertex.path, [...(byPath.get(vertex.path) ?? []), vertex.index]);
      for (const [pathIndex, indices] of byPath) {
        if (!removeVerticesIn(artboard, shape, pathIndex, indices)) {
          refused = true;
          return false;
        }
      }
    });
    if (refused) this.notify('Un trazado necesita al menos 2 vértices. Para quitarlo entero, sal del modo (Esc) y bórralo', 'info');
    else this.set({ vertexEdit: { ...edit, selected: [] } });
  }

  /** Inspector: tipo de los vértices seleccionados. */
  setSelectedVertexType(type: VertexType): void {
    const edit = this.state.vertexEdit;
    if (!edit || edit.selected.length === 0) return;
    this.editStructure((shape, artboard) => setVertexTypesIn(artboard, shape, edit.selected, type));
  }

  /** Ctrl+clic sobre un vértice: alterna Mirrored y Straight, como en Rive. */
  toggleVertexStraight(vertex: VertexRef): void {
    const shape = this.vertexEditShape;
    const path = shape?.geometry.kind === 'path' ? shape.geometry.paths[vertex.path] : undefined;
    if (!path) return;
    this.editStructure((target, artboard) => setVertexTypesIn(artboard, target, [vertex], vertexType(path, vertex.index) === 'straight' ? 'mirrored' : 'straight'));
  }

  /** Open Path / Close Path del Inspector. */
  toggleVertexPathClosed(pathIndex: number): void {
    this.editStructure((shape) => toggleClosedIn(shape, pathIndex));
  }

  /**
   * Shift+K: pone key a todos los vértices (x e y, y las asas de los curvos) de los trazados seleccionados, con lo que
   * se ve en el playhead. Si no hay animación la crea y pasa a Animate, como el botón de key del Inspector.
   */
  keyAllVertices(): void {
    const ids = this.state.vertexEdit ? [this.state.vertexEdit.nodeId] : this.state.selection;
    const shapes = ids.map((id) => findNode(this.artboard, id)).filter((n): n is ShapeNode => n?.type === 'shape' && n.geometry.kind === 'path');
    if (shapes.length === 0) {
      this.notify('Shift+K pone key a todos los vértices de un trazado: selecciona uno', 'info');
      return;
    }
    if (!this.animation) this.addAnimation();
    if (this.state.mode !== 'animate') this.setMode('animate');
    const animationId = this.state.activeAnimationId;
    const frame = Math.round(this.state.playheadFrame);
    const values = shapes.flatMap((shape) => allVertexProperties(shape).map((property) => ({ nodeId: shape.id, property, value: this.displayedValue(shape, property) })));
    this.updateArtboard((artboard, draft) => {
      const animation = artboard.animations.find((a) => a.id === animationId)!;
      for (const { nodeId, property, value } of values) upsertKeyframe(animation, nodeId, property, { id: createId('key'), frame, value, interpolation: draft.defaultInterpolation });
    });
  }

  /** Flechas: empuja la selección (crea keys de x/y en Animate). */
  nudgeSelection(dx: number, dy: number): void {
    if (this.state.vertexEdit) {
      this.nudgeVertices(dx, dy);
      return;
    }
    const artboard = this.artboard;
    const locked = lockedNodeIds(artboard);
    for (const id of this.state.selection) {
      const node = findNode(artboard, id);
      if (!node || locked.has(id)) continue;
      const x = this.displayedValue(node, 'x') as number;
      const y = this.displayedValue(node, 'y') as number;
      this.setProperties(id, { x: x + dx, y: y + dy });
    }
  }

  /**
   * Align / Distribute de la selección. En Animate mide lo que se ve en el
   * playhead y crea keys de x o y; todo cuenta como un solo paso de deshacer.
   */
  alignSelection(action: AlignAction): void {
    const view = this.keying ? resolveArtboard(this.artboard, this.animation, this.state.playheadFrame) : this.artboard;
    const moves = alignDeltas(view, this.state.selection, action);
    if (moves.length === 0) return;
    const owner = this.transactionBase === null;
    this.beginTransaction();
    for (const { id, dx, dy } of moves) {
      const node = findNode(view, id);
      if (!node) continue;
      this.setProperties(id, {
        ...(dx !== 0 && { x: node.transform.x + dx }),
        ...(dy !== 0 && { y: node.transform.y + dy }),
      });
    }
    if (owner) this.endTransaction();
  }

  /** Teclas 1..0: opacidad en pasos del 10 %. */
  setSelectionOpacity(opacity: number): void {
    for (const id of this.state.selection) this.setProperty(id, 'opacity', opacity);
  }

  // ---- texto ----
  /**
   * Herramienta T: clic (width null, Auto) o arrastre (ancho fijo). El texto
   * entra en edición con todo seleccionado; crear y escribir es un solo paso de deshacer.
   */
  addText(at: Vec2, width: number | null = null, text = 'Text'): string {
    this.endTextEdit();
    this.beginTransaction();
    const node = createText(text, { x: at[0], y: at[1] }, width === null ? null : Math.max(1, width));
    this.updateArtboard((artboard) => artboard.children.push(node));
    this.set({ selection: [node.id], selectionAnchor: node.id, tool: 'select', textEdit: { nodeId: node.id, selection: [0, text.length], created: true } });
    return node.id;
  }

  /** Doble clic: edita el texto en el lienzo. No vale para otras formas ni para capas bloqueadas. */
  startTextEdit(nodeId: string): boolean {
    const node = findNode(this.artboard, nodeId);
    if (node?.type !== 'shape' || node.geometry.kind !== 'text' || lockedNodeIds(this.artboard).has(nodeId)) return false;
    this.endTextEdit();
    this.stopStateMachine();
    this.beginTransaction();
    this.set({ selection: [nodeId], selectionAnchor: nodeId, playing: false, textEdit: { nodeId, selection: [0, node.geometry.text.length], created: false } });
    return true;
  }

  /** Contenido y selección que llegan del campo de edición. */
  editText(text: string, selection: [number, number]): void {
    const edit = this.state.textEdit;
    if (!edit) return;
    this.updateNode(edit.nodeId, (node) => {
      if (node.type === 'shape' && node.geometry.kind === 'text') node.geometry.text = text;
    });
    this.set({ textEdit: { ...edit, selection } });
  }

  setTextSelection(selection: [number, number]): void {
    const edit = this.state.textEdit;
    if (edit && (edit.selection[0] !== selection[0] || edit.selection[1] !== selection[1])) this.set({ textEdit: { ...edit, selection } });
  }

  /** Esc o clic fuera. Un texto que se queda vacío se borra (si acababa de nacer, como si no hubiera existido). */
  endTextEdit(): void {
    const edit = this.state.textEdit;
    if (!edit) return;
    const node = findNode(this.artboard, edit.nodeId);
    const empty = node?.type === 'shape' && node.geometry.kind === 'text' && node.geometry.text === '';
    this.set({ textEdit: null });
    if (empty && edit.created && this.transactionBase) {
      this.set({ history: replaceState(this.state.history, this.transactionBase), selection: [] });
    } else if (empty) {
      this.updateArtboard((artboard) => {
        removeNode(artboard, edit.nodeId);
        removeNodeReferences(artboard);
      });
      this.set({ selection: [] });
    }
    this.endTransaction();
  }

  /** Estilo del texto (no animable). Al cambiar de familia, el peso pasa al más cercano que tenga. */
  setTextStyle(nodeId: string, patch: TextStylePatch, options?: { transient?: boolean }): void {
    const families = fontFamilies(this.document.fonts);
    this.updateNode(
      nodeId,
      (node) => {
        if (node.type !== 'shape' || node.geometry.kind !== 'text') return;
        const geometry = { ...node.geometry, ...patch };
        const weights = families.find((f) => f.family === geometry.fontFamily)?.weights;
        if (patch.fontFamily !== undefined && patch.fontWeight === undefined && weights?.length) {
          geometry.fontWeight = weights.reduce((best, w) => (Math.abs(w - geometry.fontWeight) < Math.abs(best - geometry.fontWeight) ? w : best));
        }
        node.geometry = geometry;
      },
      options,
    );
  }

  /**
   * Fuente local (.ttf, .otf, .woff): se lee, se embebe en base64 y, si se indica, se
   * aplica a ese texto en el mismo paso. Devuelve el id del asset o null si no se puede leer.
   */
  addFontAsset(name: string, bytes: ArrayBuffer, applyTo?: string): string | null {
    let info: ReturnType<typeof readFontFile>;
    try {
      info = readFontFile(bytes);
    } catch (error) {
      this.notify(error instanceof Error ? error.message : String(error), 'error');
      return null;
    }
    const asset = { id: createId('font'), name, ...info, data: bytesToBase64(bytes) };
    const artboardId = this.artboard.id;
    this.updateDocument((draft) => {
      draft.fonts = [...(draft.fonts ?? []), asset];
      const artboard = draft.artboards.find((a) => a.id === artboardId);
      const node = applyTo && artboard ? findNode(artboard, applyTo) : null;
      if (node?.type === 'shape' && node.geometry.kind === 'text') {
        node.geometry.fontFamily = info.family;
        node.geometry.fontWeight = info.weight;
      }
    });
    const size = Math.round(bytes.byteLength / 1024);
    const large = bytes.byteLength > LARGE_FONT_BYTES;
    const warning = large ? '. Pesa más de 1 MB: cada copia del autoguardado la incluye y llenará antes el espacio del navegador, guarda con File > Save' : '';
    // No se bloquea: se avisa de que sin la OFL su licencia puede no permitir distribuirla.
    const unlicensed = fontLicense(bytes).ofl ? '' : `. Aviso: ${nonOflWarning(`${info.family} ${info.weight}`, 'un Lottie o un .riv')}`;
    this.notify(`Fuente ${info.family} ${info.weight} embebida en el documento (${size} KB)${warning}${unlicensed}`, large || unlicensed ? 'error' : 'info');
    return asset.id;
  }

  /** Quita una fuente embebida; los textos que la usaban se ven con la incluida de esa familia o con Inter. */
  removeFontAsset(assetId: string): void {
    this.updateDocument((draft) => {
      if (!draft.fonts?.some((f) => f.id === assetId)) return false;
      draft.fonts = draft.fonts.filter((f) => f.id !== assetId);
    });
  }

  // ---- imágenes ----
  /** Un asset acaba de decodificarse: sube imagesVersion para que el Stage lo pinte. */
  markImagesDecoded(): void {
    this.set({ imagesVersion: this.state.imagesVersion + 1 });
  }


  /**
   * Importa imágenes (PNG, JPG o WebP): cada archivo es un asset del documento (si ya hay uno con los mismos
   * bytes se reutiliza) y una capa Image centrada en `at` (por defecto, el centro del artboard). Todo es un solo
   * paso de deshacer y la selección pasa a las capas nuevas. Devuelve los ids de las capas creadas.
   */
  addImages(files: { name: string; bytes: Uint8Array }[], at?: Vec2): string[] {
    const center: Vec2 = at ?? [this.artboard.width / 2, this.artboard.height / 2];
    const problems: string[] = [];
    const reused: string[] = [];
    const large: string[] = [];
    const prepared: { name: string; asset: ImageAsset }[] = [];
    const known = [...(this.document.images ?? [])];
    for (const file of files) {
      let info: ReturnType<typeof readImageInfo>;
      try {
        info = readImageInfo(file.bytes);
      } catch (error) {
        problems.push(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
      const data = bytesToBase64(file.bytes);
      let asset = known.find((candidate) => candidate.data === data);
      if (asset) reused.push(file.name);
      else {
        asset = { id: createId('img'), name: file.name, format: info.format, width: info.width, height: info.height, data };
        known.push(asset);
        if (file.bytes.byteLength > LARGE_IMAGE_BYTES) large.push(`${file.name} (${(file.bytes.byteLength / 1024 / 1024).toFixed(1)} MB)`);
      }
      prepared.push({ name: file.name, asset });
    }
    const nodes = prepared.map(({ asset, name }) => createImage(asset, { x: center[0], y: center[1] }, name.replace(/\.[^.]+$/, '')));
    if (nodes.length > 0) {
      const added = known.filter((asset) => !(this.document.images ?? []).includes(asset));
      this.updateArtboard((artboard, draft) => {
        if (added.length > 0) draft.images = [...(draft.images ?? []), ...added];
        artboard.children.push(...nodes);
      });
      this.set({ selection: nodes.map((node) => node.id), artboardSelected: false });
    }
    const parts = [
      nodes.length > 0 ? (nodes.length === 1 ? `Imagen ${nodes[0].name} importada` : `${nodes.length} imágenes importadas`) : '',
      reused.length > 0 ? `${reused.join(', ')} ya estaba en el documento: se reutiliza el mismo asset` : '',
      large.length > 0 ? `Pesa más de 1 MB: ${large.join(', ')}. Va en base64 dentro del .anim.json y cada copia del autoguardado lo incluye (el historial llena antes el espacio del navegador), guarda con File > Save` : '',
      ...problems,
    ].filter(Boolean);
    if (parts.length > 0) this.notify(parts.join('. '), problems.length > 0 || large.length > 0 ? 'error' : 'info');
    return nodes.map((node) => node.id);
  }

  /** Otra capa Image con un asset que el documento ya tiene (Insertar en Assets): no duplica los bytes. */
  addImageFromAsset(assetId: string, at?: Vec2): string | null {
    const asset = this.document.images?.find((image) => image.id === assetId);
    if (!asset || inspectImageAsset(asset)) return null;
    const center: Vec2 = at ?? [this.artboard.width / 2, this.artboard.height / 2];
    const node = createImage(asset, { x: center[0], y: center[1] });
    this.insertNode(node);
    return node.id;
  }

  /** Quita un asset de imagen del documento. No lo hace si alguna capa lo usa. */
  removeImageAsset(assetId: string): boolean {
    const used = this.document.artboards.some((artboard) => {
      let found = false;
      walkNodes(artboard.children, (node) => {
        if (node.type === 'image' && node.assetId === assetId) found = true;
      });
      return found;
    });
    if (used || !this.document.images?.some((image) => image.id === assetId)) return false;
    this.updateDocument((draft) => {
      draft.images = draft.images!.filter((image) => image.id !== assetId);
      if (draft.images.length === 0) delete draft.images;
    });
    // Deshacer lo devuelve al documento y syncImages lo vuelve a decodificar.
    releaseDecodedImage(assetId);
    return true;
  }

  // ---- artboards ----
  addArtboard(rect: { x?: number; y?: number; width: number; height: number }): void {
    const artboard = createArtboard(`Artboard ${this.document.artboards.length + 1}`, Math.round(rect.width), Math.round(rect.height));
    this.updateDocument((draft) => draft.artboards.push(artboard));
    this.setActiveArtboard(artboard.id);
    this.set({ tool: 'select' });
  }

  updateActiveArtboard(recipe: (artboard: Artboard) => unknown, options?: { transient?: boolean }): void {
    this.updateArtboard(recipe, options);
  }

  deleteArtboard(artboardId: string): void {
    if (this.document.artboards.length <= 1) {
      this.notify('El archivo necesita al menos un artboard', 'error');
      return;
    }
    this.updateDocument((draft) => {
      draft.artboards = draft.artboards.filter((a) => a.id !== artboardId);
    });
    this.sanitizeSelection();
    this.setActiveArtboard(this.document.artboards[0].id);
  }

  setDefaultInterpolation(interpolation: Interpolation): void {
    this.updateDocument((draft) => {
      draft.defaultInterpolation = interpolation;
    });
  }

  // ---- animaciones ----
  addAnimation(): void {
    const animation = createAnimation(`Timeline ${this.artboard.animations.length + 1}`);
    this.updateArtboard((artboard) => artboard.animations.push(animation));
    this.selectAnimation(animation.id);
  }

  selectAnimation(animationId: string | null): void {
    this.stopStateMachine();
    this.set({ activeAnimationId: animationId, playheadFrame: 0, playing: false, selectedKeyIds: [], activeStateMachineId: null, activeLayerId: null, graphSelection: null, graphStates: [], graphTransitions: [] });
  }

  updateAnimation(animationId: string, patch: Partial<Omit<Animation, 'id' | 'tracks'>>, options?: { transient?: boolean }): void {
    this.updateArtboard((artboard) => {
      const animation = artboard.animations.find((a) => a.id === animationId);
      if (animation) Object.assign(animation, patch);
    }, options);
  }

  duplicateAnimation(animationId: string): void {
    const source = this.artboard.animations.find((a) => a.id === animationId);
    if (!source) return;
    const copy: Animation = { ...structuredClone(source), id: createId('anim'), name: `${source.name} copy` };
    this.updateArtboard((artboard) => artboard.animations.push(copy));
    this.selectAnimation(copy.id);
  }

  deleteAnimation(animationId: string): void {
    this.updateArtboard((artboard) => {
      artboard.animations = artboard.animations.filter((a) => a.id !== animationId);
      removeAnimationReferences(artboard, animationId);
    });
    if (this.state.activeAnimationId !== animationId) return;
    const next = this.artboard.animations[0]?.id ?? null;
    // Con el Graph abierto se sigue en él: solo cambia el timeline de reserva.
    if (this.state.activeStateMachineId) this.set({ activeAnimationId: next, playheadFrame: 0, selectedKeyIds: [] });
    else this.selectAnimation(next);
  }

  // ---- playhead ----
  setPlayhead(frame: number): void {
    const duration = this.animation?.durationFrames ?? 0;
    this.set({ playheadFrame: Math.min(Math.max(0, frame), duration) });
  }

  stepPlayhead(delta: number): void {
    this.set({ playing: false });
    this.setPlayhead(Math.round(this.state.playheadFrame) + delta);
  }

  setPlaying(playing: boolean): void {
    if (playing && !this.animation) return;
    if (playing) this.stopStateMachine();
    this.set({ playing });
  }

  togglePlay = () => this.setPlaying(!this.state.playing);

  toggleShowOnlySelected(): void {
    this.set({ showOnlySelected: !this.state.showOnlySelected });
  }

  // ---- keys ----
  selectKeys(keyIds: string[]): void {
    this.set({ selectedKeyIds: keyIds });
  }

  /**
   * Shift+clic en el Timeline. Una key suelta se añade o se quita. Un rombo de la
   * fila resumen representa varias keys: solo las añade, para que recorrer todos
   * los rombos con Shift no desmarque las que ya estaban.
   */
  extendKeySelection(keyIds: string[], source: 'key' | 'summary'): void {
    const current = this.state.selectedKeyIds;
    const allSelected = keyIds.every((id) => current.includes(id));
    if (source === 'key' && allSelected) this.selectKeys(current.filter((id) => !keyIds.includes(id)));
    else this.selectKeys([...new Set([...current, ...keyIds])]);
  }

  moveSelectedKeys(delta: number, options?: { transient?: boolean }): void {
    const ids = new Set(this.state.selectedKeyIds);
    const animationId = this.state.activeAnimationId;
    this.updateArtboard((artboard) => {
      const animation = artboard.animations.find((a) => a.id === animationId);
      if (animation) moveKeyframes(animation, ids, delta);
    }, options);
  }

  deleteSelectedKeys(): void {
    const ids = new Set(this.state.selectedKeyIds);
    if (ids.size === 0) return;
    const animationId = this.state.activeAnimationId;
    this.updateArtboard((artboard) => {
      const animation = artboard.animations.find((a) => a.id === animationId);
      if (animation) removeKeyframes(animation, ids);
    });
    this.set({ selectedKeyIds: [] });
  }

  /** Portapapeles interno de keys (no el del sistema): sobrevive a cambios de animación y de selección. */
  private keyClip: KeyClip | null = null;

  get hasKeyClip(): boolean {
    return this.keyClip !== null;
  }

  /** Copia las keys seleccionadas. Devuelve cuántas. */
  copySelectedKeys(): number {
    const animation = this.animation;
    if (!animation) return 0;
    const clip = copyKeyframes(animation, new Set(this.state.selectedKeyIds));
    if (!clip) return 0;
    this.keyClip = clip;
    return clip.entries.length;
  }

  /**
   * Pega el clip en el playhead como un único paso de deshacer. Va a las mismas pistas, salvo que las
   * keys vengan de una sola capa y haya exactamente otra capa seleccionada: entonces a las propiedades
   * equivalentes de esa. Las entradas sin capa o sin esa propiedad se omiten y se avisa.
   */
  pasteKeys(): void {
    if (!this.keyClip) return;
    this.placeKeys(this.keyClip, Math.round(this.state.playheadFrame), true);
  }

  /** Duplica las keys seleccionadas justo después de la última, en sus mismas pistas. No toca el portapapeles. */
  duplicateSelectedKeys(): void {
    const animation = this.animation;
    const ids = new Set(this.state.selectedKeyIds);
    if (!animation || ids.size === 0) return;
    const clip = copyKeyframes(animation, ids);
    if (clip) this.placeKeys(clip, lastKeyFrame(animation, ids) + 1, false);
  }

  private placeKeys(clip: KeyClip, atFrame: number, retarget: boolean): void {
    const animationId = this.state.activeAnimationId;
    const sources = new Set(clip.entries.map((e) => e.nodeId));
    const selection = this.state.selection;
    const redirect = retarget && sources.size === 1 && selection.length === 1 && !sources.has(selection[0]) ? selection[0] : null;
    let result = { created: [] as string[], skipped: 0 };
    this.updateArtboard((artboard) => {
      const animation = artboard.animations.find((a) => a.id === animationId);
      if (!animation) return false;
      // Los ids de las pinturas son de cada forma: al pegar en otra capa se busca la pintura equivalente.
      const target = redirect ? findNode(artboard, redirect) : null;
      const entries = clip.entries.map((entry) => {
        const source = target && isPaintProperty(entry.property) ? findNode(artboard, entry.nodeId) : null;
        return target && source ? { ...entry, property: remapPaintProperty(source, target, entry.property) ?? entry.property } : entry;
      });
      result = pasteKeyframes(animation, { entries }, atFrame, (entry) => {
        const node = findNode(artboard, redirect ?? entry.nodeId);
        return node && supportsProperty(node, entry.property) ? node.id : null;
      });
      return result.created.length > 0;
    });
    if (result.created.length > 0) this.set({ selectedKeyIds: result.created });
    if (result.skipped > 0) this.notify(`${result.skipped} ${result.skipped === 1 ? 'key omitida' : 'keys omitidas'}: la capa de destino no tiene esa propiedad`, 'info');
  }

  setInterpolation(interpolation: Interpolation, options?: { transient?: boolean }): void {
    const ids = new Set(this.state.selectedKeyIds);
    if (ids.size === 0) return;
    const animationId = this.state.activeAnimationId;
    this.updateArtboard((artboard) => {
      const animation = artboard.animations.find((a) => a.id === animationId);
      for (const track of animation?.tracks ?? []) {
        for (const key of track.keyframes) if (ids.has(key.id)) key.interpolation = { ...interpolation };
      }
    }, options);
  }

  // ---- presets ----
  applyPreset(presetId: string, target: 'new' | 'current'): void {
    const nodeId = this.state.selection[this.state.selection.length - 1];
    if (!nodeId) {
      this.notify('Selecciona una capa para aplicar el preset', 'error');
      return;
    }
    let animationId = '';
    try {
      const artboardId = this.artboard.id;
      const draft = structuredClone(this.document);
      ({ animationId } = applyPreset(draft, {
        artboardId,
        nodeId,
        presetId,
        target,
        animationId: this.state.activeAnimationId ?? undefined,
        playheadFrame: this.state.playheadFrame,
      }));
      this.set({ history: pushState(this.state.history, draft) });
    } catch (error) {
      this.notify(error instanceof Error ? error.message : String(error), 'error');
      return;
    }
    this.set({ mode: 'animate', activeAnimationId: animationId, playheadFrame: target === 'new' ? 0 : this.state.playheadFrame, playing: true, selectedKeyIds: [] });
  }

  // ---- State Machines ----
  private updateMachine(recipe: (machine: StateMachine, artboard: Artboard) => unknown, options?: { transient?: boolean }): void {
    const machineId = this.state.activeStateMachineId;
    this.updateArtboard((artboard) => {
      const machine = artboard.stateMachines.find((m) => m.id === machineId);
      return machine ? recipe(machine, artboard) : false;
    }, options);
  }

  private updateLayer(recipe: (layer: StateMachineLayer, machine: StateMachine) => unknown, options?: { transient?: boolean }): void {
    const layerId = this.layer?.id;
    this.updateMachine((machine) => {
      const layer = machine.layers.find((l) => l.id === layerId);
      return layer ? recipe(layer, machine) : false;
    }, options);
  }

  private updateTransitionDraft(transitionId: string, recipe: (transition: StateTransition, machine: StateMachine) => unknown): void {
    this.updateLayer((layer, machine) => {
      const transition = layer.transitions.find((t) => t.id === transitionId);
      return transition ? recipe(transition, machine) : false;
    });
  }

  private updateListenerDraft(listenerId: string, recipe: (listener: StateMachineListener, machine: StateMachine) => unknown): void {
    this.updateMachine((machine) => {
      const listener = machine.listeners.find((l) => l.id === listenerId);
      return listener ? recipe(listener, machine) : false;
    });
  }

  /** "+" de la lista Animations. Como en Rive, el Graph sustituye al Timeline. */
  addStateMachine(): string {
    const machine = createStateMachine(`State Machine ${this.artboard.stateMachines.length + 1}`, this.artboard.animations[0]);
    this.updateArtboard((artboard) => artboard.stateMachines.push(machine));
    this.selectStateMachine(machine.id);
    return machine.id;
  }

  selectStateMachine(machineId: string): void {
    const machine = this.artboard.stateMachines.find((m) => m.id === machineId);
    if (!machine) return;
    if (this.state.smPlayback?.machineId !== machineId) this.stopStateMachine();
    this.set({ mode: 'animate', playing: false, selectedKeyIds: [], activeStateMachineId: machineId, activeLayerId: machine.layers[0].id, graphSelection: null, graphStates: [], graphTransitions: [] });
  }

  renameStateMachine(machineId: string, name: string): void {
    this.updateArtboard((artboard) => {
      const machine = artboard.stateMachines.find((m) => m.id === machineId);
      if (!machine || !name.trim()) return false;
      machine.name = name.trim();
    });
  }

  deleteStateMachine(machineId: string): void {
    this.updateArtboard((artboard) => {
      artboard.stateMachines = artboard.stateMachines.filter((m) => m.id !== machineId);
    });
    this.sanitizeSelection();
  }

  // Layers
  selectLayer(layerId: string): void {
    this.set({ activeLayerId: layerId, graphSelection: null, graphStates: [], graphTransitions: [] });
  }

  addLayer(): void {
    const machine = this.stateMachine;
    if (!machine) return;
    const layer = createLayer(`Layer ${machine.layers.length + 1}`);
    this.updateMachine((draft) => draft.layers.push(layer));
    this.selectLayer(layer.id);
  }

  renameLayer(layerId: string, name: string): void {
    this.updateMachine((machine) => {
      const layer = machine.layers.find((l) => l.id === layerId);
      if (!layer || !name.trim()) return false;
      layer.name = name.trim();
    });
  }

  deleteLayer(layerId: string): void {
    if ((this.stateMachine?.layers.length ?? 0) <= 1) {
      this.notify('La State Machine necesita al menos una layer', 'error');
      return;
    }
    this.updateMachine((machine) => {
      machine.layers = machine.layers.filter((l) => l.id !== layerId);
    });
    this.sanitizeSelection();
  }

  /** Reordena la layer: la de abajo gana cuando dos animan la misma propiedad. */
  moveLayer(layerId: string, delta: number): void {
    this.updateMachine((machine) => moveInList(machine.layers, (l) => l.id === layerId, delta));
  }

  // Estados y transiciones
  selectGraph(selection: GraphSelection): void {
    this.set({
      graphSelection: selection,
      graphStates: selection?.kind === 'state' ? [selection.id] : [],
      graphTransitions: selection?.kind === 'transition' ? [selection.id] : [],
    });
  }

  /** Estados y transiciones a la vez (rectángulo de selección). La selección principal es el último estado o, sin estados, la última transición. */
  selectGraphItems(states: string[], transitions: string[]): void {
    const lastState = states[states.length - 1];
    const lastTransition = transitions[transitions.length - 1];
    this.set({
      graphSelection: lastState ? { kind: 'state', id: lastState } : lastTransition ? { kind: 'transition', id: lastTransition } : null,
      graphStates: states,
      graphTransitions: transitions,
    });
  }

  /** Solo estados (conserva las transiciones seleccionadas, que no se tocan). */
  selectGraphStates(ids: string[]): void {
    this.selectGraphItems(ids, this.currentGraphTransitions());
  }

  private currentGraphTransitions(): string[] {
    const kind = this.state.graphSelection?.kind;
    return kind === 'state' || kind === 'transition' ? this.state.graphTransitions : [];
  }

  private currentGraphStates(): string[] {
    const kind = this.state.graphSelection?.kind;
    return kind === 'state' || kind === 'transition' ? this.state.graphStates : [];
  }

  /** Shift+clic en un estado: lo añade a la selección o, si ya estaba, lo quita. */
  toggleGraphState(id: string): void {
    const current = this.currentGraphStates();
    this.selectGraphItems(current.includes(id) ? current.filter((s) => s !== id) : [...current, id], this.currentGraphTransitions());
  }

  /** Shift+clic en una transición. */
  toggleGraphTransition(id: string): void {
    const current = this.currentGraphTransitions();
    this.selectGraphItems(this.currentGraphStates(), current.includes(id) ? current.filter((t) => t !== id) : [...current, id]);
  }

  /** Cambia lo mismo en varias transiciones con un solo paso de deshacer (Inspector con varias). */
  updateTransitions(ids: string[], patch: Parameters<EditorStore['updateTransition']>[1]): void {
    const owner = this.transactionBase === null;
    if (owner) this.beginTransaction();
    for (const id of ids) this.updateTransition(id, patch);
    if (owner) this.endTransaction();
  }

  /** Mueve varios estados a la vez: un solo paso de deshacer si se llama dentro de una transacción. */
  moveStates(positions: { id: string; position: Vec2 }[], options?: { transient?: boolean }): void {
    this.updateLayer((layer) => {
      for (const { id, position } of positions) {
        const state = layer.states.find((s) => s.id === id);
        if (state) state.position = position;
      }
    }, options);
  }

  /** Estado nuevo en la layer activa: con animación (soltada desde la lista) o vacío (clic derecho). */
  addState(animationId: string | null, position: Vec2): string {
    const animation = animationId ? this.artboard.animations.find((a) => a.id === animationId) : undefined;
    const state = createAnimationState(animation?.id ?? null, animation?.name ?? 'State', position);
    this.updateLayer((layer) => layer.states.push(state));
    this.selectGraph({ kind: 'state', id: state.id });
    return state.id;
  }

  moveState(stateId: string, position: Vec2, options?: { transient?: boolean }): void {
    this.updateLayer((layer) => {
      const state = layer.states.find((s) => s.id === stateId);
      if (!state) return false;
      state.position = position;
    }, options);
  }

  updateState(stateId: string, patch: { name?: string; animationId?: string | null; speed?: number }): void {
    this.updateLayer((layer) => {
      const state = layer.states.find((s) => s.id === stateId);
      if (state?.kind !== 'animation') return false;
      if (patch.name !== undefined) state.name = patch.name.trim() || state.name;
      if (patch.animationId !== undefined) state.animationId = patch.animationId;
      if (patch.speed !== undefined) state.speed = patch.speed;
    });
  }

  /** Arrastre desde el asa del estado origen hasta el destino. */
  connectStates(fromId: string, toId: string): string | null {
    const layer = this.layer;
    if (!layer || !canConnect(layer, fromId, toId)) {
      if (fromId !== toId) this.notify('No se puede: a Entry y a Any State no se llega, y de Exit no se sale', 'error');
      return null;
    }
    const transition = createTransition(fromId, toId);
    this.updateLayer((draft) => draft.transitions.push(transition));
    this.selectGraph({ kind: 'transition', id: transition.id });
    return transition.id;
  }

  updateTransition(transitionId: string, patch: Partial<Omit<StateTransition, 'id' | 'fromId' | 'toId' | 'conditions'>>): void {
    this.updateTransitionDraft(transitionId, (transition) => {
      Object.assign(transition, patch);
      if ('exitTime' in patch && patch.exitTime === undefined) delete transition.exitTime;
    });
  }

  /** Prioridad: sube o baja la transición en la lista. */
  moveTransition(transitionId: string, delta: number): void {
    this.updateLayer((layer) => {
      const transition = layer.transitions.find((t) => t.id === transitionId);
      if (!transition) return false;
      // Solo cuenta el orden entre las que salen del mismo estado.
      const siblings = layer.transitions.filter((t) => t.fromId === transition.fromId);
      if (!moveInList(siblings, (t) => t.id === transitionId, delta)) return false;
      let next = 0;
      layer.transitions = layer.transitions.map((t) => (t.fromId === transition.fromId ? siblings[next++] : t));
    });
  }

  deleteGraphSelection(): void {
    const selection = this.state.graphSelection;
    if (!selection) return;
    const { graphStates, graphTransitions } = this.state;
    if (selection.kind !== 'listener' && graphStates.length + graphTransitions.length > 1) {
      // Varias a la vez: transiciones y estados en un solo paso de deshacer. Entry, Any State y Exit se saltan.
      let removedAny = graphTransitions.length > 0;
      this.beginTransaction();
      this.updateLayer((layer) => {
        layer.transitions = layer.transitions.filter((t) => !graphTransitions.includes(t.id));
      });
      for (const id of graphStates) this.updateLayer((layer) => (removedAny = removeState(layer, id) || removedAny));
      this.endTransaction();
      if (!removedAny) {
        this.notify('Entry, Any State y Exit no se borran', 'error');
        return;
      }
    } else if (selection.kind === 'listener') {
      this.updateMachine((machine) => {
        machine.listeners = machine.listeners.filter((l) => l.id !== selection.id);
      });
    } else if (selection.kind === 'transition') {
      this.updateLayer((layer) => {
        layer.transitions = layer.transitions.filter((t) => t.id !== selection.id);
      });
    } else {
      let removed = false;
      this.updateLayer((layer) => (removed = removeState(layer, selection.id)));
      if (!removed) {
        this.notify('Entry, Any State y Exit no se borran', 'error');
        return;
      }
    }
    this.set({ graphSelection: null, graphStates: [], graphTransitions: [] });
  }

  // Condiciones
  /** Propiedades del View Model asignado al artboard activo (las que ven condiciones y acciones). */
  get viewModelProperties(): ViewModelProperty[] {
    return artboardDataContext(this.document, this.artboard)?.viewModel.properties ?? [];
  }

  /** Como en Rive, la fuente por defecto es la primera propiedad del View Model; si no hay, el primer Input (legacy). */
  addCondition(transitionId: string): void {
    const property = this.viewModelProperties[0];
    const input = this.stateMachine?.inputs[0];
    if (!property && !input) {
      this.notify('Crea antes una propiedad en Data (Add View Model Property) o un Input', 'error');
      return;
    }
    this.updateTransitionDraft(transitionId, (transition) => transition.conditions.push(property ? defaultPropertyCondition(property) : defaultCondition(input!)));
  }

  /** Cambiar la fuente (propiedad o Input) reinicia operador y valor a los del tipo nuevo. */
  updateCondition(transitionId: string, conditionId: string, patch: ConditionPatch): void {
    const document = this.document;
    this.updateTransitionDraft(transitionId, (transition, machine) => {
      const index = transition.conditions.findIndex((c) => c.id === conditionId);
      if (index < 0) return false;
      const condition = transition.conditions[index];
      if (patch.propertyId !== undefined && patch.propertyId !== condition.propertyId) {
        const found = findProperty(document, patch.propertyId);
        if (!found) return false;
        transition.conditions[index] = { ...defaultPropertyCondition(found.property), id: conditionId };
        return;
      }
      if (patch.inputId !== undefined && patch.inputId !== condition.inputId) {
        const input = machine.inputs.find((i) => i.id === patch.inputId);
        if (!input) return false;
        transition.conditions[index] = { ...defaultCondition(input), id: conditionId };
        return;
      }
      if (patch.op !== undefined) condition.op = patch.op;
      if (patch.value !== undefined) condition.value = patch.value;
    });
  }

  removeCondition(transitionId: string, conditionId: string): void {
    this.updateTransitionDraft(transitionId, (transition) => {
      transition.conditions = transition.conditions.filter((c) => c.id !== conditionId);
    });
  }

  // Inputs
  addInput(type: InputType): string {
    const label = { boolean: 'Boolean', number: 'Number', trigger: 'Trigger' }[type];
    const count = (this.stateMachine?.inputs.filter((i) => i.type === type).length ?? 0) + 1;
    const input = createInput(type, `${label} ${count}`);
    this.updateMachine((machine) => machine.inputs.push(input));
    return input.id;
  }

  renameInput(inputId: string, name: string): void {
    this.updateMachine((machine) => {
      const input = machine.inputs.find((i) => i.id === inputId);
      if (!input || !name.trim()) return false;
      input.name = name.trim();
    });
  }

  setInputDefault(inputId: string, value: InputValue): void {
    this.updateMachine((machine) => {
      const input = machine.inputs.find((i) => i.id === inputId);
      if (!input || input.type === 'trigger') return false;
      if (input.type === 'boolean') input.defaultValue = Boolean(value);
      else input.defaultValue = Number(value);
    });
  }

  deleteInput(inputId: string): void {
    this.updateMachine((machine) => removeInput(machine, inputId));
  }

  // Listeners
  /** Como en Rive: con un elemento seleccionado, "+" lo usa de target. Con machineId abre antes esa máquina. */
  addListener(machineId?: string): string {
    if (machineId && machineId !== this.state.activeStateMachineId) this.selectStateMachine(machineId);
    const machine = this.stateMachine;
    const targetId = this.state.selection[this.state.selection.length - 1] ?? null;
    const listener: StateMachineListener = { id: createId('listener'), name: `Listener ${(machine?.listeners.length ?? 0) + 1}`, targetId, event: 'pointerDown', actions: [] };
    this.updateMachine((draft) => draft.listeners.push(listener));
    this.selectGraph({ kind: 'listener', id: listener.id });
    return listener.id;
  }

  /** Clic en un listener (en Animations o junto al Graph): abre su máquina y lo lleva al Inspector. */
  selectListener(machineId: string, listenerId: string): void {
    if (machineId !== this.state.activeStateMachineId) this.selectStateMachine(machineId);
    this.selectGraph({ kind: 'listener', id: listenerId });
  }

  deleteListener(machineId: string, listenerId: string): void {
    this.selectListener(machineId, listenerId);
    this.deleteGraphSelection();
  }

  updateListener(listenerId: string, patch: Partial<Pick<StateMachineListener, 'name' | 'targetId' | 'event'>>): void {
    this.updateListenerDraft(listenerId, (listener) => {
      if (patch.name !== undefined) listener.name = patch.name.trim() || listener.name;
      if (patch.targetId !== undefined) listener.targetId = patch.targetId;
      if (patch.event !== undefined) listener.event = patch.event;
    });
  }

  /** Target = lo seleccionado en Hierarchy o en el Stage. */
  setListenerTargetFromSelection(listenerId: string): void {
    const targetId = this.state.selection[this.state.selection.length - 1];
    if (!targetId) {
      this.notify('Selecciona en Hierarchy o en el Stage la capa que hará de target', 'error');
      return;
    }
    this.updateListener(listenerId, { targetId });
  }

  /**
   * "+" del panel de acciones: View Model Change (por defecto si el View Model
   * del artboard tiene propiedades) o Input Change (deprecated en Rive).
   */
  addListenerAction(listenerId: string, kind?: 'viewModel' | 'input' | 'alignTarget'): void {
    if (kind === 'alignTarget') {
      this.updateListenerDraft(listenerId, (listener) => listener.actions.push({ id: createId('action'), type: 'alignTarget', targetId: null, preserveOffset: false }));
      return;
    }
    const property = this.viewModelProperties[0];
    const input = this.stateMachine?.inputs[0];
    const useProperty = kind === 'viewModel' || (kind === undefined && property !== undefined);
    if (useProperty && !property) {
      this.notify('Crea antes una propiedad en Data (Add View Model Property) para que la acción la cambie', 'error');
      return;
    }
    if (!useProperty && !input) {
      this.notify('Crea antes un input para que la acción lo cambie', 'error');
      return;
    }
    this.updateListenerDraft(listenerId, (listener) => listener.actions.push(useProperty ? defaultPropertyAction(property!) : defaultAction(input!.id, input!.type)));
  }

  setListenerAction(listenerId: string, actionId: string, action: ListenerActionDraft): void {
    this.updateListenerDraft(listenerId, (listener) => {
      const index = listener.actions.findIndex((a) => a.id === actionId);
      if (index < 0) return false;
      listener.actions[index] = { ...action, id: actionId } as ListenerAction;
    });
  }

  /** Cambiar la propiedad de un View Model Change reinicia la acción a la de su tipo (Boolean = true, Trigger = fire...). */
  setListenerActionProperty(listenerId: string, actionId: string, propertyId: string): void {
    const property = findProperty(this.document, propertyId)?.property;
    if (!property) return;
    this.updateListenerDraft(listenerId, (listener) => {
      const index = listener.actions.findIndex((a) => a.id === actionId);
      if (index < 0) return false;
      listener.actions[index] = { ...defaultPropertyAction(property), id: actionId };
    });
  }

  removeListenerAction(listenerId: string, actionId: string): void {
    this.updateListenerDraft(listenerId, (listener) => {
      listener.actions = listener.actions.filter((a) => a.id !== actionId);
    });
  }

  // Restricciones (Constraints de Rive)
  /** Distance Constraint nuevo, sin target: closer a 100 px y fuerza completa, como los valores por defecto de Rive. */
  addDistanceConstraint(nodeId: string): string {
    const constraint: DistanceConstraint = { id: createId('constraint'), kind: 'distance', targetId: null, distance: 100, mode: 'closer', strength: 1 };
    this.updateNode(nodeId, (node) => {
      node.constraints = [...(node.constraints ?? []), constraint];
    });
    return constraint.id;
  }

  updateConstraint(nodeId: string, constraintId: string, patch: Partial<Pick<DistanceConstraint, 'targetId' | 'distance' | 'mode' | 'strength'>>, options?: { transient?: boolean }): void {
    this.updateNode(
      nodeId,
      (node) => {
        const constraint = node.constraints?.find((c) => c.id === constraintId);
        if (constraint) Object.assign(constraint, patch);
      },
      options,
    );
  }

  removeConstraint(nodeId: string, constraintId: string): void {
    this.updateNode(nodeId, (node) => {
      node.constraints = node.constraints?.filter((c) => c.id !== constraintId);
      if (node.constraints?.length === 0) node.constraints = undefined;
    });
  }

  // Reproducción
  /** Play SM / Shift+Space: la máquina abierta en el Graph o, si no hay, la primera del artboard. */
  playStateMachine(): void {
    const machine = this.stateMachine ?? this.artboard.stateMachines[0];
    if (!machine) {
      this.notify('Este artboard no tiene State Machines. Crea una con + State Machine en Animations', 'error');
      return;
    }
    if (machine.id !== this.state.activeStateMachineId) this.selectStateMachine(machine.id);
    this.smInstance = new StateMachineInstance(this.artboard, machine, artboardDataContext(this.document, this.artboard));
    this.set({ playing: false, mode: 'animate' });
    this.publishPlayback(machine.id);
  }

  stopStateMachine(): void {
    this.smInstance = null;
    if (this.state.smPlayback) this.set({ smPlayback: null });
  }

  toggleStateMachine = () => (this.state.smPlayback ? this.stopStateMachine() : this.playStateMachine());

  advanceStateMachine(seconds: number): void {
    if (!this.smInstance) return;
    this.smInstance.advance(seconds);
    this.publishPlayback(this.smInstance.machine.id);
  }

  /** Puntero en coordenadas de artboard sobre el Stage mientras se reproduce. */
  stateMachinePointer(kind: PointerKind, point?: Vec2): void {
    if (!this.smInstance) return;
    if (this.smInstance.pointer(kind, point).length > 0) this.publishPlayback(this.smInstance.machine.id);
  }

  setLiveInput(inputId: string, value: InputValue): void {
    if (!this.smInstance) return;
    this.smInstance.setInput(inputId, value);
    this.publishPlayback(this.smInstance.machine.id);
  }

  fireLiveTrigger(inputId: string): void {
    if (!this.smInstance) return;
    this.smInstance.fireTrigger(inputId);
    this.publishPlayback(this.smInstance.machine.id);
  }

  private publishPlayback(machineId: string): void {
    const instance = this.smInstance!;
    this.set({ smPlayback: { machineId, snapshot: instance.snapshot(), pose: instance.pose() } });
  }

  // ---- Data Binding (panel Data) ----
  private updateViewModel(viewModelId: string, recipe: (viewModel: ViewModel, draft: AnimDocument) => unknown, options?: { transient?: boolean }): void {
    this.updateDocument((draft) => {
      const viewModel = draft.viewModels.find((vm) => vm.id === viewModelId);
      return viewModel ? recipe(viewModel, draft) : false;
    }, options);
  }

  private viewModelOfProperty(propertyId: string): string | null {
    return findProperty(this.document, propertyId)?.viewModel.id ?? null;
  }

  /** "+ > View Model" del panel Data. Un artboard sin View Model se queda con este, como el ViewModel1 de Rive. */
  addViewModel(): string {
    const viewModel = createViewModel(`ViewModel${this.document.viewModels.length + 1}`);
    const artboardId = this.artboard.id;
    this.updateDocument((draft) => {
      draft.viewModels.push(viewModel);
      const artboard = draft.artboards.find((a) => a.id === artboardId)!;
      if (artboard.viewModelId !== null) return;
      artboard.viewModelId = viewModel.id;
      artboard.viewModelInstanceId = viewModel.instances[0].id;
    });
    return viewModel.id;
  }

  renameViewModel(viewModelId: string, name: string): void {
    this.updateViewModel(viewModelId, (viewModel) => {
      if (!name.trim()) return false;
      viewModel.name = name.trim();
    });
  }

  deleteViewModel(viewModelId: string): void {
    this.updateDocument((draft) => removeViewModel(draft, viewModelId));
  }

  /** "Add View Model Property": nombre por tipo (Boolean 1, Trigger 2...) y su valor inicial en todas las instancias. */
  addViewModelProperty(viewModelId: string, type: ViewModelPropertyType): string {
    const existing = this.document.viewModels.find((vm) => vm.id === viewModelId)?.properties.filter((p) => p.type === type).length ?? 0;
    const property = createProperty(type, `${PROPERTY_TYPE_NAMES[type]} ${existing + 1}`);
    this.updateViewModel(viewModelId, (viewModel) => addProperty(viewModel, property));
    return property.id;
  }

  renameViewModelProperty(propertyId: string, name: string): void {
    const viewModelId = this.viewModelOfProperty(propertyId);
    if (!viewModelId) return;
    this.updateViewModel(viewModelId, (viewModel) => {
      const property = viewModel.properties.find((p) => p.id === propertyId);
      if (!property || !name.trim()) return false;
      property.name = name.trim();
    });
  }

  /** Borra la propiedad, sus valores y las condiciones y acciones que la usan. */
  deleteViewModelProperty(propertyId: string): void {
    this.updateDocument((draft) => removeProperty(draft, propertyId));
  }

  setEnumOptions(propertyId: string, options: string[]): void {
    let valid = true;
    this.updateDocument((draft) => (valid = setEnumOptions(draft, propertyId, options)));
    if (!valid) this.notify('Un Enum necesita al menos una opción', 'error');
  }

  /**
   * Valor de la propiedad en la instancia activa del artboard. Con la máquina en
   * reproducción cambia el valor en vivo (como los Inputs) y no toca el documento.
   */
  setPropertyValue(propertyId: string, value: PropertyValue, options?: { transient?: boolean }): void {
    if (this.smInstance) {
      this.smInstance.setProperty(propertyId, value);
      this.publishPlayback(this.smInstance.machine.id);
      return;
    }
    const context = artboardDataContext(this.document, this.artboard);
    const property = context?.viewModel.properties.find((p) => p.id === propertyId);
    if (!context || !property || property.type === 'trigger') return;
    const instanceId = context.instance.id;
    this.updateViewModel(context.viewModel.id, (viewModel) => {
      const instance = viewModel.instances.find((i) => i.id === instanceId)!;
      instance.values[propertyId] = value;
    }, options);
  }

  /** Fire del panel Data: solo tiene efecto con la máquina en reproducción. */
  firePropertyTrigger(propertyId: string): void {
    if (!this.smInstance) return;
    this.smInstance.fireProperty(propertyId);
    this.publishPlayback(this.smInstance.machine.id);
  }

  /** Instancia nueva con los valores iniciales; si el View Model es el del artboard, pasa a ser la activa. */
  addViewModelInstance(viewModelId: string): string {
    const viewModel = this.document.viewModels.find((vm) => vm.id === viewModelId);
    if (!viewModel) return '';
    const instance = createInstance(viewModel, `Instance ${viewModel.instances.length + 1}`);
    const artboardId = this.artboard.id;
    this.updateViewModel(viewModelId, (draftViewModel, draft) => {
      draftViewModel.instances.push(instance);
      const artboard = draft.artboards.find((a) => a.id === artboardId)!;
      if (artboard.viewModelId === viewModelId) artboard.viewModelInstanceId = instance.id;
    });
    return instance.id;
  }

  renameViewModelInstance(instanceId: string, name: string): void {
    this.updateDocument((draft) => {
      const instance = draft.viewModels.flatMap((vm) => vm.instances).find((i) => i.id === instanceId);
      if (!instance || !name.trim()) return false;
      instance.name = name.trim();
    });
  }

  deleteViewModelInstance(instanceId: string): void {
    const viewModel = this.document.viewModels.find((vm) => vm.instances.some((i) => i.id === instanceId));
    if (!viewModel) return;
    if (viewModel.instances.length <= 1) {
      this.notify('Un View Model necesita al menos una instancia', 'error');
      return;
    }
    this.updateDocument((draft) => removeInstance(draft, viewModel.id, instanceId));
  }

  /** Model del Inspector del artboard: View Model asignado (con su primera instancia) o ninguno. */
  assignViewModel(viewModelId: string | null): void {
    const viewModel = this.document.viewModels.find((vm) => vm.id === viewModelId);
    this.updateArtboard((artboard) => {
      artboard.viewModelId = viewModel?.id ?? null;
      artboard.viewModelInstanceId = viewModel?.instances[0].id ?? null;
    });
  }

  selectViewModelInstance(instanceId: string): void {
    this.updateArtboard((artboard, draft) => {
      const viewModel = draft.viewModels.find((vm) => vm.id === artboard.viewModelId);
      if (!viewModel?.instances.some((i) => i.id === instanceId) || artboard.viewModelInstanceId === instanceId) return false;
      artboard.viewModelInstanceId = instanceId;
    });
  }

  // ---- assets ----
  addAsset(name: string, svg: string): void {
    this.set({ assets: [...this.state.assets, { id: createId('asset'), name, svg }] });
  }
}
