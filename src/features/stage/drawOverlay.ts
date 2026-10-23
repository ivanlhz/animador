// Capa de interfaz del Stage (en píxeles de pantalla): selección, manejadores,
// pluma y artboard en construcción.
import { applyToPoint, multiply, type Matrix } from '../../geometry/matrix';
import { pathSegments } from '../../geometry/pathOps';
import { findNode, lockedNodeIds } from '../../model/tree';
import type { Artboard, Vec2 } from '../../model/types';
import { worldMatrixOf } from '../../render/scene';
import type { EditorMode, TextEditState, ToolId, Viewport } from '../../store/editorStore';
import { caretBox, layoutText, selectionBoxes } from '../../text/layout';
import { artboardHandlePoints } from './artboardResize';
import { computeGizmo, viewMatrix } from './stageGeometry';
import { gizmoGeometry, GIZMO, type GizmoPart } from './translateGizmo';
import { canvasPalette } from '../../ui/theme';
import type { PenDraft } from './usePenTool';
import { boneOutlinePoints, bones, type StageBone } from './boneStage';
import type { BoneDraft } from './useBoneTool';
import type { VertexModel } from './vertexStage';
import type { VertexRef } from '../../model/vertexTracks';


export interface OverlayInput {
  artboard: Artboard;
  viewport: Viewport;
  selection: string[];
  mode: EditorMode;
  tool: ToolId;
  pen: PenDraft;
  /** Rectángulo provisional (artboard nuevo o texto de ancho fijo). */
  draftRect: { start: Vec2; current: Vec2 } | null;
  textEdit: TextEditState | null;
  /** Rectángulo de selección en curso. */
  marquee: { start: Vec2; current: Vec2 } | null;
  /** Artboard seleccionado o con el puntero en su borde: se dibujan sus 8 asas. */
  artboardHandles: boolean;
  /** Flechas de traslación: dónde nacen (pantalla), la que tiene el puntero y si se está en modo origen. */
  translateGizmo: { anchor: Vec2; hover: GizmoPart | null; originMode: boolean; ring: boolean; arrows: boolean } | null;
  /** Cadena de huesos en curso con la herramienta Bone. */
  boneDraft: BoneDraft;
  /** Pintar los huesos (se ocultan mientras corre la State Machine, que no edita). */
  showBones: boolean;
  /** Modo Edit Vertices: el trazado, sus vértices y cuáles están seleccionados. */
  vertexEdit: { model: VertexModel; selected: VertexRef[] } | null;
  /** Trazados seleccionados fuera del modo: su línea central y sus vértices, encima del dibujo (F82). */
  pathPreviews: VertexModel[];
}

/** Borde oscuro y translúcido de las líneas y los vértices: los separa de un stroke blanco grueso sin tapar lo de debajo. */
const CASING = 'rgba(17, 24, 39, 0.5)';

/** Opacidad del gizmo y de la caja de un trazado seleccionado: discretos, como en Rive, para que no tapen la línea. */
const QUIET_GIZMO_ALPHA = 0.55;

/** Medio lado (px de pantalla) de la marca de un vértice dentro de Edit Vertices. */
const VERTEX_MARK_HALF = 5;

function handleSquare(ctx: CanvasRenderingContext2D, [x, y]: Vec2, color: string): void {
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.fillRect(x - 4, y - 4, 8, 8);
  ctx.strokeRect(x - 4, y - 4, 8, 8);
}

/** Rombo del hueso con su junta en el origen, como los de Rive: relleno translúcido, borde fino y más fuerte si está seleccionado. */
function drawBone(ctx: CanvasRenderingContext2D, bone: StageBone, view: Matrix, color: string, selected: boolean): void {
  const outline = boneOutlinePoints(bone).map((point) => applyToPoint(view, point));
  ctx.beginPath();
  outline.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.globalAlpha = selected ? 0.55 : 0.28;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = bone.locked ? '#9ca3af' : color;
  ctx.lineWidth = selected ? 2 : 1.25;
  ctx.stroke();
  const [ox, oy] = outline[0];
  ctx.beginPath();
  ctx.arc(ox, oy, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.stroke();
}

/** Hueso que saldría con el próximo clic: del punto de partida al puntero, sin que haya hueso todavía. */
function drawBoneDraft(ctx: CanvasRenderingContext2D, draft: BoneDraft, view: Matrix, color: string): void {
  if (!draft.from) return;
  const from = applyToPoint(view, draft.from);
  ctx.beginPath();
  ctx.arc(from[0], from[1], 4, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  if (!draft.cursor) return;
  const to = applyToPoint(view, draft.cursor);
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(from[0], from[1]);
  ctx.lineTo(to[0], to[1]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawPen(ctx: CanvasRenderingContext2D, pen: PenDraft, view: Matrix, accent: string): void {
  if (pen.vertices.length === 0) return;
  const toScreen = (p: Vec2) => applyToPoint(view, p);
  const path = { vertices: pen.vertices, inTangents: pen.inTangents, outTangents: pen.outTangents, closed: false };
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const first = toScreen(pen.vertices[0]);
  ctx.moveTo(first[0], first[1]);
  for (const [, c1, c2, end] of pathSegments(path)) {
    const a = toScreen(c1);
    const b = toScreen(c2);
    const e = toScreen(end);
    ctx.bezierCurveTo(a[0], a[1], b[0], b[1], e[0], e[1]);
  }
  if (pen.cursor && !pen.dragging) {
    const last = pen.vertices[pen.vertices.length - 1];
    const out = pen.outTangents[pen.outTangents.length - 1];
    const c1 = toScreen([last[0] + out[0], last[1] + out[1]]);
    const end = toScreen(pen.cursor);
    ctx.bezierCurveTo(c1[0], c1[1], end[0], end[1], end[0], end[1]);
  }
  ctx.stroke();
  // Manejadores del último vértice.
  const lastIndex = pen.vertices.length - 1;
  const last = pen.vertices[lastIndex];
  for (const tangent of [pen.inTangents[lastIndex], pen.outTangents[lastIndex]]) {
    if (tangent[0] === 0 && tangent[1] === 0) continue;
    const from = toScreen(last);
    const to = toScreen([last[0] + tangent[0], last[1] + tangent[1]]);
    ctx.beginPath();
    ctx.moveTo(from[0], from[1]);
    ctx.lineTo(to[0], to[1]);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(to[0], to[1], 3.5, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  }
  pen.vertices.forEach((vertex, i) => handleSquare(ctx, toScreen(vertex), i === 0 ? '#111827' : accent));
}

/** Traza en pantalla los contornos de un modelo de vértices (con las esquinas redondeadas tal como se pintan). */
function strokeOutline(ctx: CanvasRenderingContext2D, model: VertexModel, view: Matrix, stroke: string, width: number): void {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  for (const path of model.outline) {
    const first = path.vertices[0] && applyToPoint(view, path.vertices[0]);
    if (!first) continue;
    ctx.beginPath();
    ctx.moveTo(first[0], first[1]);
    for (const [, c1, c2, end] of pathSegments(path)) {
      const [a, b, e] = [applyToPoint(view, c1), applyToPoint(view, c2), applyToPoint(view, end)];
      ctx.bezierCurveTo(a[0], a[1], b[0], b[1], e[0], e[1]);
    }
    ctx.stroke();
  }
}

/** Marca de un vértice (cuadrado si es recto, círculo si es curvo) de `half` px de radio, con borde oscuro por fuera. */
function vertexMark(ctx: CanvasRenderingContext2D, [x, y]: Vec2, straight: boolean, half: number, fill: string | null, stroke: string, width: number): void {
  const trace = () => {
    ctx.beginPath();
    if (straight) ctx.rect(x - half, y - half, half * 2, half * 2);
    else ctx.arc(x, y, half * 1.2, 0, Math.PI * 2);
  };
  trace();
  ctx.strokeStyle = CASING;
  ctx.lineWidth = width + 3;
  ctx.stroke();
  trace();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** Trazado seleccionado, todavía sin Edit Vertices: línea central fina y vértices como cuadraditos huecos, como en Rive. */
function drawPathPreview(ctx: CanvasRenderingContext2D, model: VertexModel, view: Matrix, color: string): void {
  strokeOutline(ctx, model, view, CASING, 3);
  strokeOutline(ctx, model, view, color, 1.25);
  for (const marker of model.markers) vertexMark(ctx, applyToPoint(view, marker.point), marker.type === 'straight', 5, null, color, 1.5);
}

/**
 * Edit Vertices: contorno del trazado (sin stroke, con halo blanco; con stroke, una línea fina con borde oscuro encima del
 * stroke real), los vértices (rellenos si están seleccionados; los curvos, redondos) y las asas de los seleccionados.
 */
function drawVertexEdit(ctx: CanvasRenderingContext2D, edit: NonNullable<OverlayInput['vertexEdit']>, view: Matrix, color: string): void {
  const { model, selected } = edit;
  const toScreen = (p: Vec2) => applyToPoint(view, p);
  const passes = model.strokeVisible ? ([[CASING, 3.5], [color, 1.5]] as const) : ([['#ffffff', 4], [color, 1.5]] as const);
  for (const [stroke, width] of passes) strokeOutline(ctx, model, view, stroke, width);
  const isSelected = (marker: (typeof model.markers)[number]) => selected.some((ref) => ref.path === marker.ref.path && ref.index === marker.ref.index);
  for (const marker of model.markers) {
    if (!isSelected(marker)) continue;
    const [vx, vy] = toScreen(marker.point);
    for (const handle of [marker.inHandle, marker.outHandle]) {
      if (!handle) continue;
      const [hx, hy] = toScreen(handle);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
      ctx.strokeStyle = CASING;
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  for (const marker of model.markers) {
    const filled = isSelected(marker);
    vertexMark(ctx, toScreen(marker.point), marker.type === 'straight', VERTEX_MARK_HALF, filled ? color : '#ffffff', filled ? '#ffffff' : color, 1.75);
  }
}

/** Separación (px de pantalla) entre la caja del texto y el marco de edición. */
const EDIT_FRAME_PAD = 4;

/** Selección y caret del texto en edición, con la transformación del texto (girado o escalado incluido). */
function drawTextEdit(ctx: CanvasRenderingContext2D, artboard: Artboard, edit: TextEditState, view: Matrix, color: string): void {
  const node = findNode(artboard, edit.nodeId);
  const world = worldMatrixOf(artboard, edit.nodeId);
  if (node?.type !== 'shape' || node.geometry.kind !== 'text' || !world) return;
  const layout = layoutText(node.geometry);
  const toScreen = multiply(view, world);
  const quad = (x: number, top: number, width: number, height: number) => {
    const corners: Vec2[] = [[x, top], [x + width, top], [x + width, top + height], [x, top + height]];
    ctx.beginPath();
    corners.map((p) => applyToPoint(toScreen, p)).forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
  };
  // Marco de edición discontinuo y algo separado de la caja, para que el caret del borde se vea.
  const pad = EDIT_FRAME_PAD / (Math.hypot(toScreen[0], toScreen[1]) || 1);
  quad(-pad, -pad, layout.width + pad * 2, layout.height + pad * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);
  const [start, end] = edit.selection;
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.28;
  for (const box of selectionBoxes(layout, start, end)) {
    quad(box.x, box.top, box.width, box.height);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (start !== end) return;
  const caret = caretBox(layout, end);
  const top = applyToPoint(toScreen, [caret.x, caret.top]);
  const bottom = applyToPoint(toScreen, [caret.x, caret.top + caret.height]);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(top[0], top[1]);
  ctx.lineTo(bottom[0], bottom[1]);
  ctx.stroke();
}

/** Rotación: naranja continuo. Modo origen: violeta discontinuo (así no se confunde con el anillo de rotación). */
const AXIS_COLORS = { x: '#ef4444', y: '#22c55e', origin: '#8b5cf6', rotate: '#f59e0b' } as const;

/** Anillo de rotación (naranja) alrededor del origen. */
function drawGizmoRing(ctx: CanvasRenderingContext2D, gizmo: NonNullable<OverlayInput['translateGizmo']>): void {
  if (!gizmo.ring) return;
  const hovered = gizmo.hover === 'rotate';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = hovered ? 6.5 : 4.5;
  ctx.beginPath();
  ctx.arc(gizmo.anchor[0], gizmo.anchor[1], GIZMO.ringRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = AXIS_COLORS.rotate;
  ctx.lineWidth = hovered ? 4 : 2.2;
  ctx.beginPath();
  ctx.arc(gizmo.anchor[0], gizmo.anchor[1], GIZMO.ringRadius, 0, Math.PI * 2);
  ctx.stroke();
}

/** Flechas X (roja, a la derecha) e Y (verde, hacia arriba), cuadrado libre y anillo de rotación (naranja). En modo origen, todo violeta y discontinuo, sin anillo. */
function drawTranslateGizmo(ctx: CanvasRenderingContext2D, gizmo: NonNullable<OverlayInput['translateGizmo']>): void {
  const geometry = gizmoGeometry(gizmo.anchor);
  if (!gizmo.arrows) {
    drawGizmoRing(ctx, gizmo);
    return;
  }
  const arrow = (part: 'x' | 'y') => {
    const { from, to } = geometry[part];
    const hovered = gizmo.hover === part;
    const color = gizmo.originMode ? AXIS_COLORS.origin : AXIS_COLORS[part];
    const dir: Vec2 = part === 'x' ? [1, 0] : [0, -1];
    const side: Vec2 = [-dir[1], dir[0]];
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = hovered ? 6 : 4.5;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(from[0], from[1]);
    ctx.lineTo(to[0], to[1]);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = hovered ? 3.5 : 2;
    ctx.setLineDash(gizmo.originMode ? [5, 3] : []);
    ctx.beginPath();
    ctx.moveTo(from[0], from[1]);
    ctx.lineTo(to[0], to[1]);
    ctx.stroke();
    ctx.setLineDash([]);
    const head = hovered ? GIZMO.head + 2 : GIZMO.head;
    ctx.beginPath();
    ctx.moveTo(to[0] + dir[0] * head, to[1] + dir[1] * head);
    ctx.lineTo(to[0] + side[0] * head * 0.55, to[1] + side[1] * head * 0.55);
    ctx.lineTo(to[0] - side[0] * head * 0.55, to[1] - side[1] * head * 0.55);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  arrow('x');
  arrow('y');
  const [sx, sy] = geometry.square;
  const half = GIZMO.square / 2;
  ctx.fillStyle = gizmo.hover === 'xy' ? '#ffffff' : 'rgba(255,255,255,0.7)';
  ctx.strokeStyle = gizmo.originMode ? AXIS_COLORS.origin : '#111827';
  ctx.lineWidth = gizmo.hover === 'xy' ? 2.5 : 1.5;
  ctx.fillRect(sx - half, sy - half, GIZMO.square, GIZMO.square);
  ctx.strokeRect(sx - half, sy - half, GIZMO.square, GIZMO.square);
  drawGizmoRing(ctx, gizmo);
  if (gizmo.originMode) {
    // Anillo discontinuo violeta alrededor del pivote: se nota de un vistazo que se está moviendo el origen.
    ctx.strokeStyle = AXIS_COLORS.origin;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(gizmo.anchor[0], gizmo.anchor[1], 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

export function drawOverlay(ctx: CanvasRenderingContext2D, input: OverlayInput): void {
  const { artboard, viewport, selection, mode } = input;
  const view = viewMatrix(viewport);
  const palette = canvasPalette();
  const color = mode === 'animate' ? palette.animate : palette.accent;

  // Nombre del artboard encima, como en el Stage de Rive.
  ctx.fillStyle = palette.inkSoft;
  ctx.font = '600 12px Inter, "Segoe UI", sans-serif';
  ctx.fillText(`${artboard.name}  ${artboard.width}×${artboard.height}`, viewport.panX, viewport.panY - 10);

  if (input.artboardHandles) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(viewport.panX, viewport.panY, artboard.width * viewport.zoom, artboard.height * viewport.zoom);
    for (const { point } of artboardHandlePoints(artboard, viewport)) handleSquare(ctx, point, color);
  }

  // Los huesos van debajo de la selección y del gizmo, encima de las formas.
  if (input.showBones) for (const bone of bones(artboard)) drawBone(ctx, bone, view, color, selection.includes(bone.id));
  const locked = lockedNodeIds(artboard);
  selection.forEach((id, index) => {
    const gizmo = computeGizmo(artboard, id, viewport);
    if (!gizmo) return;
    const isBone = findNode(artboard, id)?.type === 'bone';
    const isPrimary = index === selection.length - 1;
    const isLocked = locked.has(id);
    const editing = input.textEdit?.nodeId === id || input.vertexEdit?.model.nodeId === id;
    if (gizmo.outline.length && !editing && !isBone) {
      ctx.strokeStyle = isLocked ? palette.inkFaint : color;
      ctx.setLineDash(isLocked ? [5, 4] : []);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      gizmo.outline.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Bloqueada: solo el contorno. Texto en edición: su marco (drawTextEdit). Ninguno lleva manejadores ni origen.
    if (isLocked || !isPrimary || input.tool === 'pen' || input.tool === 'bone' || editing || isBone) return;
    const showScale = input.tool !== 'translate' && input.tool !== 'rotate';
    ctx.globalAlpha = input.pathPreviews.some((model) => model.nodeId === id) ? QUIET_GIZMO_ALPHA : 1;
    for (const handle of gizmo.handles) {
      if (handle.id === 'origin') continue;
      if (showScale) handleSquare(ctx, handle.point, color);
    }
    // Origen: círculo con cruz, con halo blanco para que se vea sobre cualquier color de forma y de tema.
    const [ox, oy] = gizmo.origin;
    for (const [stroke, width] of [['#ffffff', 4], ['#111827', 1.5]] as const) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(ox, oy, 6, 0, Math.PI * 2);
      ctx.moveTo(ox - 10, oy);
      ctx.lineTo(ox + 10, oy);
      ctx.moveTo(ox, oy - 10);
      ctx.lineTo(ox, oy + 10);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });

  // Con un trazado seleccionado el gizmo se atenúa y la línea y los vértices del trazado van encima, para que el gizmo no lo tape.
  const quiet = input.pathPreviews.some((model) => model.nodeId === selection[selection.length - 1]);
  if (input.translateGizmo) {
    ctx.globalAlpha = quiet ? QUIET_GIZMO_ALPHA : 1;
    drawTranslateGizmo(ctx, input.translateGizmo);
    ctx.globalAlpha = 1;
  }
  for (const model of input.pathPreviews) drawPathPreview(ctx, model, view, color);

  if (input.textEdit) drawTextEdit(ctx, artboard, input.textEdit, view, palette.accent);
  if (input.vertexEdit) drawVertexEdit(ctx, input.vertexEdit, view, color);

  drawPen(ctx, input.pen, view, palette.accent);
  drawBoneDraft(ctx, input.boneDraft, view, color);

  if (input.marquee) {
    const a = applyToPoint(view, input.marquee.start);
    const b = applyToPoint(view, input.marquee.current);
    const box: [number, number, number, number] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.12;
    ctx.fillRect(...box);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(box[0] + 0.5, box[1] + 0.5, box[2], box[3]);
  }

  if (input.draftRect) {
    const a = applyToPoint(view, input.draftRect.start);
    const b = applyToPoint(view, input.draftRect.current);
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = palette.accent;
    ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    ctx.setLineDash([]);
  }
}
