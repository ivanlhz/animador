// Escena de los presets de animación: cada preset se aplica con applyPreset a su propia forma y el runtime
// oficial reproduce la animación exportada, comparada con nuestro motor en varios instantes.
import { firstFill } from '../../src/model/paints';
import { createShape } from '../../src/model/factory';
import { applyPreset, PRESETS } from '../../src/presets/animationPresets';
import { board, documentOf, solid, type Scene } from './scene';

function presets(): Scene {
  const artboard = board('Presets', 600, 520);
  const document = documentOf(artboard);
  const probes: Scene['probes'] = [];
  const columns = 6;
  PRESETS.forEach((preset, index) => {
    const shape = createShape(
      { kind: 'ellipse', width: 44, height: 44 },
      { x: 60 + (index % columns) * 95, y: 90 + Math.floor(index / columns) * 110 },
      preset.id,
    );
    firstFill(shape)!.paint = solid(0.15 + (index % 5) * 0.15, 0.4, 0.9 - (index % 4) * 0.2);
    artboard.children.push(shape);
    const { animationId } = applyPreset(document, { artboardId: artboard.id, nodeId: shape.id, presetId: preset.id, target: 'new', playheadFrame: 0 });
    const animation = artboard.animations.find((a) => a.id === animationId)!;
    probes.push({ kind: 'animation', animation: animation.name, seconds: [0, 0.2, 0.45, 0.7, 1, 1.6] });
  });
  return {
    name: 'presets',
    description: 'Los presets de animación (entradas, salidas, atención, Elastic en bounceIn y Trim Path en drawStroke), uno por forma, exportados a .riv y reproducidos por el runtime',
    document,
    probes,
  };
}

export const scenesPresets = (): Scene[] => [presets()];
