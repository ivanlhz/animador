// Documento de animador -> lista de objetos .riv.
//
// Lo que todavía no se exporta no rompe el fichero: se omite y queda en warnings.
import type { AnimDocument, Artboard, SceneNode, StateMachine, TextGeometry } from '../../model/types';
import { visibleBackground } from '../../model/background';
import { parsePaintProperty } from '../../model/paints';
import { rgbaToArgb } from './binary';
import { exportAnimation } from './animation';
import { exportViewModels, resolveProperty } from './data';
import { addBone, addSkins } from './bones';
import { addConstraints } from './constraints';
import { addClips, withInvertHelpers } from './clipping';
import { RivContext } from './context';
import { encodeRiv, rivObject, type RivObject } from './file';
import { syncDocumentFonts } from '../../text/fonts';
import { licenseWarnings } from '../../text/license';
import { collectFonts } from './fonts';
import { addImage } from './image';
import { assertImagesExportable } from '../imageCheck';
import { collectImages } from './images';
import { addShape, type TransformFields } from './shapes';
import { addText } from './text';
import { exportStateMachine, transitionExported } from './stateMachine';

export interface RivExport {
  bytes: Uint8Array<ArrayBuffer>;
  /** Lo que se omite o se aproxima. */
  warnings: string[];
  /** Información que no es un fallo (cómo usar lo exportado). */
  notes: string[];
}

export const VIEW_MODEL_NOTE = 'Para que la State Machine reaccione, enlaza la instancia del View Model en tu app (autoBind en rive-react / rive-react-native)';

/** ¿Alguna máquina del artboard lee o cambia propiedades del View Model? */
function usesViewModel(artboard: Artboard): boolean {
  return artboard.stateMachines.some(
    (machine) =>
      machine.layers.some((layer) => layer.transitions.some((t) => t.conditions.some((c) => c.propertyId !== undefined))) ||
      machine.listeners.some((listener) => listener.actions.some((action) => 'propertyId' in action)),
  );
}

const DEG_TO_RAD = Math.PI / 180;

function buildArtboard(document: AnimDocument, source: Artboard, viewModelIds: Map<string, number>, fontIndex: (geometry: TextGeometry) => number, imageIndex: (assetId: string) => number | undefined, warn: (message: string) => void): RivObject[] {
  const artboard = withInvertHelpers(source);
  const ctx = new RivContext(artboard, warn, (propertyId) => resolveProperty(document, artboard, propertyId), fontIndex, imageIndex);
  ctx.add(rivObject('Artboard', { name: artboard.name, width: artboard.width, height: artboard.height, clip: true, originX: 0, originY: 0, viewModelId: artboard.viewModelId === null ? undefined : viewModelIds.get(artboard.viewModelId) }));
  const backgroundColor = visibleBackground(artboard);
  if (backgroundColor) {
    const background = ctx.add(rivObject('Fill', { parentId: 0, isVisible: true }));
    ctx.add(rivObject('SolidColor', { parentId: background, colorValue: rgbaToArgb(backgroundColor) }));
  }

  /** Efectos Trim que alguna animación mueve, por forma: «pintura:efecto». */
  const trimAnimated = new Map<string, Set<string>>();
  for (const animation of artboard.animations) {
    for (const track of animation.tracks) {
      const parsed = track.keyframes.length ? parsePaintProperty(track.property) : null;
      if (parsed?.effectId && parsed.channel.startsWith('trim')) trimAnimated.set(track.nodeId, (trimAnimated.get(track.nodeId) ?? new Set()).add(`${parsed.paintId}:${parsed.effectId}`));
    }
  }

  /** Rive pinta encima lo primero de la lista; animador, lo último. Por eso se recorren al revés. */
  const addNodes = (nodes: SceneNode[], parentId: number, hidden: boolean, parentBone = false): void => {
    for (const node of [...nodes].reverse()) addNode(node, parentId, hidden || !node.visible, parentBone);
  };

  const addNode = (node: SceneNode, parentId: number, hidden: boolean, parentBone = false): void => {
    const { x, y, scaleX, scaleY, rotation, opacity, originX, originY } = node.transform;
    const transform: TransformFields = { name: node.name, parentId, x, y, scaleX, scaleY, rotation: rotation * DEG_TO_RAD, opacity };

    if (node.type === 'group') {
      const index = ctx.add(rivObject('Node', transform));
      ctx.slots.set(node.id, { transform: index });
      // Rive no tiene origen en el Node: un Node interior desplaza a los hijos.
      const childParent = originX || originY ? ctx.add(rivObject('Node', { name: `${node.name} origin`, parentId: index, x: -originX, y: -originY })) : index;
      addNodes(node.children, childParent, hidden);
      return;
    }
    if (node.type === 'bone') {
      const index = addBone(ctx, node, transform, parentBone !== true);
      addNodes(node.children, index, hidden, true);
      return;
    }
    if (node.type === 'image') {
      addImage(ctx, node, transform, hidden);
      return;
    }
    if (node.geometry.kind === 'text') {
      addText(ctx, { ...node, geometry: node.geometry }, transform, { hidden, trimAnimated: new Set() });
      return;
    }
    addShape(ctx, node, transform, { hidden, trimAnimated: trimAnimated.get(node.id) ?? new Set() });
  };
  addNodes(artboard.children, 0, false);
  addConstraints(ctx);
  addClips(ctx);
  addSkins(ctx);

  const machines: StateMachine[] = artboard.stateMachines;
  // Los interpoladores ocupan índices del artboard detrás de los componentes: se reservan antes de escribir animaciones y máquinas.
  for (const animation of artboard.animations) for (const track of animation.tracks) for (const key of track.keyframes) ctx.interpolatorFor(key.interpolation);
  for (const machine of machines) for (const layer of machine.layers) for (const t of layer.transitions) if (transitionExported(ctx, t)) ctx.interpolatorFor(t.interpolation);

  const objects = ctx.objects();
  for (const animation of artboard.animations) objects.push(...exportAnimation(ctx, animation));
  for (const machine of machines) objects.push(...exportStateMachine(ctx, machine));
  return objects;
}

export function exportRiv(document: AnimDocument): RivExport {
  assertImagesExportable(document.artboards, document.images);
  // Las fuentes del documento tienen que estar registradas para saber cuál usa cada texto.
  syncDocumentFonts(document.fonts);
  const warnings: string[] = licenseWarnings(document, document.artboards, 'el .riv');
  const data = exportViewModels(document);
  const fonts = collectFonts(document);
  // Fuentes e imágenes comparten la numeración de assets del archivo: las imágenes van detrás de las fuentes.
  const images = collectImages(document, fonts.assetCount);
  const objects: RivObject[] = [rivObject('Backboard'), ...data.objects, ...fonts.objects, ...images.objects];
  for (const artboard of document.artboards) {
    objects.push(...buildArtboard(document, artboard, data.viewModelIndex, fonts.indexOf, images.indexOf, (message) => warnings.push(`${artboard.name}: ${message}`)));
  }
  const notes = document.artboards.some((artboard) => artboard.viewModelId !== null && usesViewModel(artboard)) ? [VIEW_MODEL_NOTE] : [];
  return { bytes: encodeRiv(objects), warnings, notes };
}
