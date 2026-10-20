// Documento de animador -> lista de objetos .riv.
//
// Lo que todavía no se exporta no rompe el fichero: se omite y queda en warnings.
import type { AnimatableProperty, AnimDocument, Artboard, SceneNode, StateMachine } from '../../model/types';
import { rgbaToArgb } from './binary';
import { exportAnimation } from './animation';
import { RivContext } from './context';
import { encodeRiv, rivObject, type RivObject } from './file';
import { addShape, type TransformFields } from './shapes';
import { exportStateMachine, transitionInterpolation } from './stateMachine';

export interface RivExport {
  bytes: Uint8Array<ArrayBuffer>;
  warnings: string[];
}

const DEG_TO_RAD = Math.PI / 180;

const TRIM_PROPERTIES: readonly AnimatableProperty[] = ['trimStart', 'trimEnd', 'trimOffset'];

/** Condiciones sobre propiedades del View Model o acciones View Model Change. */
function usesDataBinding(machine: StateMachine): boolean {
  return (
    machine.layers.some((layer) => layer.transitions.some((t) => t.conditions.some((c) => c.propertyId !== undefined))) ||
    machine.listeners.some((listener) => listener.actions.some((a) => 'propertyId' in a))
  );
}

function buildArtboard(artboard: Artboard, warn: (message: string) => void): RivObject[] {
  const ctx = new RivContext(artboard, warn);
  ctx.add(rivObject('Artboard', { name: artboard.name, width: artboard.width, height: artboard.height, clip: true, originX: 0, originY: 0 }));
  const background = ctx.add(rivObject('Fill', { parentId: 0, isVisible: true }));
  ctx.add(rivObject('SolidColor', { parentId: background, colorValue: rgbaToArgb(artboard.background) }));

  const trimAnimated = new Set<string>();
  for (const animation of artboard.animations) {
    for (const track of animation.tracks) if (track.keyframes.length && TRIM_PROPERTIES.includes(track.property)) trimAnimated.add(track.nodeId);
  }

  /** Rive pinta encima lo primero de la lista; animador, lo último. Por eso se recorren al revés. */
  const addNodes = (nodes: SceneNode[], parentId: number, hidden: boolean): void => {
    for (const node of [...nodes].reverse()) addNode(node, parentId, hidden || !node.visible);
  };

  const addNode = (node: SceneNode, parentId: number, hidden: boolean): void => {
    const { x, y, scaleX, scaleY, rotation, opacity, originX, originY } = node.transform;
    const transform: TransformFields = { name: node.name, parentId, x, y, scaleX, scaleY, rotation: rotation * DEG_TO_RAD, opacity };

    if (node.type === 'group') {
      const index = ctx.add(rivObject('Node', transform));
      ctx.slots.set(node.id, { transform: index, trims: [] });
      // Rive no tiene origen en el Node: un Node interior desplaza a los hijos.
      const childParent = originX || originY ? ctx.add(rivObject('Node', { name: `${node.name} origin`, parentId: index, x: -originX, y: -originY })) : index;
      addNodes(node.children, childParent, hidden);
      return;
    }
    if (node.geometry.kind === 'text') {
      warn(`${node.name}: el texto todavía no se exporta al .riv (en Lottie va como trazados)`);
      return;
    }
    addShape(ctx, node, transform, { hidden, trimAnimated: trimAnimated.has(node.id) });
  };
  addNodes(artboard.children, 0, false);

  // Omitir solo la condición dejaría la transición incondicional y la layer girando sin parar: la máquina entera se queda fuera.
  const machines = artboard.stateMachines.filter((machine) => {
    if (!usesDataBinding(machine)) return true;
    warn(`La State Machine ${machine.name} usa Data Binding, que el .riv beta aún no soporta; se exportan solo las animaciones`);
    return false;
  });
  // Los interpoladores ocupan índices del artboard detrás de los componentes: se reservan antes de escribir animaciones y máquinas.
  for (const animation of artboard.animations) for (const track of animation.tracks) for (const key of track.keyframes) ctx.interpolatorFor(key.interpolation);
  for (const machine of machines) for (const layer of machine.layers) for (const t of layer.transitions) ctx.interpolatorFor(transitionInterpolation(t));

  const objects = ctx.objects();
  for (const animation of artboard.animations) objects.push(...exportAnimation(ctx, animation));
  for (const machine of machines) objects.push(...exportStateMachine(ctx, machine));
  return objects;
}

export function exportRiv(document: AnimDocument): RivExport {
  const warnings: string[] = [];
  const objects: RivObject[] = [rivObject('Backboard')];
  for (const artboard of document.artboards) {
    objects.push(...buildArtboard(artboard, (message) => warnings.push(`${artboard.name}: ${message}`)));
  }
  return { bytes: encodeRiv(objects), warnings };
}
