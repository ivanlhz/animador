// Estado del editor: documento con historial + estado de interfaz.
// Las acciones viven aquí para que los componentes solo pinten y los hooks
// solo traduzcan eventos a acciones.
import { evaluateProperty, resolveArtboard } from '../engine/evaluate';
import { alignDeltas, type AlignAction } from '../model/align';
import { createAnimation, createArtboard, createDocument, createId, createShape } from '../model/factory';
import { duplicateNodes, groupNodes, setOriginKeepingPosition, ungroupNode } from '../model/editing';
import { findTrack, moveKeyframes, removeKeyframes, upsertKeyframe } from '../model/keyframes';
import { readProperty, supportsProperty, writeProperty } from '../model/properties';
import { findNode, locateNode, lockedNodeIds, moveNodeTo, rangeBetween, removeNode, reorderNodes, type ReorderMode } from '../model/tree';
import type {
  AnimatableProperty,
  AnimDocument,
  Animation,
  Artboard,
  Geometry,
  Interpolation,
  KeyframeValue,
  SceneNode,
  Transform,
  Vec2,
} from '../model/types';
import { applyPreset } from '../presets/animationPresets';
import { createHistory, pushState, redo, replaceState, undo, type History } from './history';

export type EditorMode = 'design' | 'animate';
export type ToolId = 'select' | 'translate' | 'rotate' | 'scale' | 'rectangle' | 'ellipse' | 'polygon' | 'star' | 'pen' | 'artboard' | 'group';
export type SidebarTab = 'hierarchy' | 'animations' | 'assets';
export type DialogId = 'preview' | 'lottie' | 'shortcuts' | null;

export interface Notice {
  id: number;
  text: string;
  tone: 'info' | 'error';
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

export interface EditorState {
  history: History<AnimDocument>;
  activeArtboardId: string;
  selection: string[];
  /** Última fila de Hierarchy pulsada: origen del rango con Shift+clic. */
  selectionAnchor: string | null;
  mode: EditorMode;
  tool: ToolId;
  activeAnimationId: string | null;
  playheadFrame: number;
  playing: boolean;
  selectedKeyIds: string[];
  showOnlySelected: boolean;
  sidebarTab: SidebarTab;
  dialog: DialogId;
  notice: Notice | null;
  assets: ImportedAsset[];
  viewport: Viewport;
  /** Petición de encuadre (F); el Stage la resuelve porque conoce su tamaño. */
  frameRequest: number;
}

type Listener = () => void;

export class EditorStore {
  private state: EditorState;
  private readonly listeners = new Set<Listener>();
  /** Documento al empezar un arrastre: al terminar se guarda como un solo paso. */
  private transactionBase: AnimDocument | null = null;
  private noticeCounter = 0;
  /** Valores de la cadena al empezar una edición larga (scrub): la proporción sale de ahí, no del valor anterior. */
  private aspectBaseline: { key: string; values: [number, number] } | null = null;

  constructor(document: AnimDocument = createDocument()) {
    this.state = EditorStore.initialState(document);
  }

  private static initialState(document: AnimDocument): EditorState {
    const artboard = document.artboards[0];
    return {
      history: createHistory(document),
      activeArtboardId: artboard.id,
      selection: [],
      selectionAnchor: null,
      mode: 'design',
      tool: 'select',
      activeAnimationId: artboard.animations[0]?.id ?? null,
      playheadFrame: 0,
      playing: false,
      selectedKeyIds: [],
      showOnlySelected: false,
      sidebarTab: 'hierarchy',
      dialog: null,
      notice: null,
      assets: [],
      viewport: { zoom: 1, panX: 0, panY: 0 },
      frameRequest: 0,
    };
  }

  // ---- suscripción (useSyncExternalStore) ----
  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.state;

  private set(patch: Partial<EditorState>): void {
    this.state = { ...this.state, ...patch };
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

  /** En Animate con una animación seleccionada, tocar una propiedad crea key (como en Rive). */
  get keying(): boolean {
    return this.state.mode === 'animate' && this.animation !== null;
  }

  // ---- documento e historial ----
  /** Aplica una receta sobre una copia del documento. Si devuelve false no hay cambio y no se crea paso de deshacer. */
  updateDocument(recipe: (draft: AnimDocument) => unknown, options: { transient?: boolean } = {}): void {
    const draft = structuredClone(this.document);
    if (recipe(draft) === false) return;
    const transient = options.transient || this.transactionBase !== null;
    const history = transient ? replaceState(this.state.history, draft) : pushState(this.state.history, draft);
    this.set({ history });
  }

  private updateArtboard(recipe: (artboard: Artboard, draft: AnimDocument) => unknown, options?: { transient?: boolean }): void {
    const artboardId = this.artboard.id;
    this.updateDocument((draft) => {
      const artboard = draft.artboards.find((a) => a.id === artboardId);
      return artboard ? recipe(artboard, draft) : false;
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
    this.set({ history: undo(this.state.history) });
    this.sanitizeSelection();
  };

  redo = () => {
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
    this.set(patch);
  }

  loadDocument(document: AnimDocument): void {
    this.transactionBase = null;
    this.aspectBaseline = null;
    this.state = { ...EditorStore.initialState(document), sidebarTab: this.state.sidebarTab, assets: this.state.assets };
    this.listeners.forEach((listener) => listener());
  }

  // ---- interfaz ----
  notify(text: string, tone: Notice['tone'] = 'info'): void {
    this.set({ notice: { id: ++this.noticeCounter, text, tone } });
  }

  dismissNotice = () => this.set({ notice: null });

  setMode(mode: EditorMode): void {
    const patch: Partial<EditorState> = { mode, playing: false };
    if (mode === 'animate' && !this.animation) {
      patch.activeAnimationId = this.artboard.animations[0]?.id ?? null;
    }
    this.set(patch);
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

  select(ids: string[]): void {
    this.set({ selection: ids, selectionAnchor: ids[ids.length - 1] ?? null });
  }

  toggleSelection(id: string): void {
    const selection = this.state.selection.includes(id) ? this.state.selection.filter((s) => s !== id) : [...this.state.selection, id];
    this.set({ selection, selectionAnchor: id });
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
    this.set({ selection });
  }

  /** Esc: selecciona el padre de la selección actual. */
  selectParent(): void {
    const id = this.state.selection[this.state.selection.length - 1];
    if (!id) return;
    const parent = locateNode(this.artboard, id)?.parent;
    this.set({ selection: parent ? [parent.id] : [] });
  }

  setActiveArtboard(artboardId: string): void {
    const artboard = this.document.artboards.find((a) => a.id === artboardId);
    if (!artboard) return;
    this.set({ activeArtboardId: artboardId, selection: [], activeAnimationId: artboard.animations[0]?.id ?? null, playheadFrame: 0, playing: false, selectedKeyIds: [] });
  }

  // ---- propiedades (Design vs Animate) ----
  /** Valor que muestra el Inspector: en Animate, el evaluado en el playhead. */
  displayedValue(node: SceneNode, property: AnimatableProperty): KeyframeValue {
    if (this.state.mode !== 'animate') return readProperty(node, property);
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
    const keying = this.keying;
    const animationId = this.state.activeAnimationId;
    const frame = Math.round(this.state.playheadFrame);
    this.updateArtboard((artboard, draft) => {
      const node = findNode(artboard, nodeId);
      if (!node) return;
      for (const [property, value] of Object.entries(values) as [AnimatableProperty, KeyframeValue][]) {
        if (!supportsProperty(node, property)) continue;
        if (keying) {
          const animation = artboard.animations.find((a) => a.id === animationId)!;
          upsertKeyframe(animation, nodeId, property, { id: createId('key'), frame, value, interpolation: draft.defaultInterpolation });
        } else {
          writeProperty(node, property, value);
        }
      }
    }, options);
  }

  /** Botón de key del Inspector: añade key con el valor actual o la quita si ya hay una en el playhead. */
  toggleKey(nodeId: string, property: AnimatableProperty): void {
    let animation = this.animation;
    if (!animation) {
      this.addAnimation();
      animation = this.animation;
    }
    if (this.state.mode !== 'animate') this.setMode('animate');
    const frame = Math.round(this.state.playheadFrame);
    const node = findNode(this.artboard, nodeId);
    if (!node || !animation) return;
    const existing = findTrack(animation, nodeId, property)?.keyframes.find((k) => k.frame === frame);
    const value = evaluateProperty(node, animation, property, this.state.playheadFrame);
    const animationId = animation.id;
    this.updateArtboard((artboard, draft) => {
      const target = artboard.animations.find((a) => a.id === animationId)!;
      if (existing) removeKeyframes(target, new Set([existing.id]));
      else upsertKeyframe(target, nodeId, property, { id: createId('key'), frame, value, interpolation: draft.defaultInterpolation });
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

  setOrigin(nodeId: string, origin: Vec2, options?: { transient?: boolean }): void {
    this.updateNode(nodeId, (node) => setOriginKeepingPosition(node.transform, origin), options);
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
    this.updateArtboard((artboard) => ids.forEach((id) => removeNode(artboard, id)));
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
    this.updateArtboard((artboard) => moveNodeTo(artboard, nodeId, parentId, index));
  }

  /** Flechas: empuja la selección (crea keys de x/y en Animate). */
  nudgeSelection(dx: number, dy: number): void {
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

  // ---- artboards ----
  addArtboard(rect: { x?: number; y?: number; width: number; height: number }): void {
    const artboard = createArtboard(`Artboard ${this.document.artboards.length + 1}`, Math.round(rect.width), Math.round(rect.height));
    this.updateDocument((draft) => draft.artboards.push(artboard));
    this.setActiveArtboard(artboard.id);
    this.set({ tool: 'select' });
  }

  updateActiveArtboard(recipe: (artboard: Artboard) => void, options?: { transient?: boolean }): void {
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
    this.set({ activeAnimationId: animation.id, playheadFrame: 0, selectedKeyIds: [] });
  }

  selectAnimation(animationId: string | null): void {
    this.set({ activeAnimationId: animationId, playheadFrame: 0, playing: false, selectedKeyIds: [] });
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
    });
    if (this.state.activeAnimationId === animationId) this.selectAnimation(this.artboard.animations[0]?.id ?? null);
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

  // ---- assets ----
  addAsset(name: string, svg: string): void {
    this.set({ assets: [...this.state.assets, { id: createId('asset'), name, svg }] });
  }
}
