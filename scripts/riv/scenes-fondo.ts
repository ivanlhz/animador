// Escenas del fondo del artboard: Fill quitado, con alfa 0 y semitransparente.
import { animation, board, documentOf, key, shape, solid, type Scene } from './scene';

const BACKDROP = { color: [30, 100, 200] as [number, number, number] };
const RED: [number, number, number] = [220, 40, 40];

function escena(name: string, description: string, configure: (artboard: ReturnType<typeof board>) => void, corner: [number, number, number]): Scene {
  const artboard = board(name, 200, 120);
  configure(artboard);
  const rect = shape('Cuadro', { kind: 'rectangle', width: 60, height: 40, cornerRadius: 0 }, { x: 100, y: 60 }, { fill: solid(220 / 255, 40 / 255, 40 / 255) });
  artboard.children.push(rect);
  const move = animation('Mover', { durationFrames: 30, loop: 'oneShot' });
  key(move, rect.id, 'x', 0, 100);
  key(move, rect.id, 'x', 30, 120);
  artboard.animations.push(move);
  return {
    name,
    description,
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Mover', seconds: [0, 0.25] }],
    backdrop: {
      color: BACKDROP.color,
      samples: [
        { label: 'esquina del artboard', point: [4, 4], rgb: corner },
        { label: 'el cuadro rojo sigue pintado', point: [100, 60], rgb: RED },
      ],
    },
  };
}

export const scenesFondo = (): Scene[] => [
  escena('fondo-quitado', 'Fill del fondo quitado (backgroundEnabled false): el .riv no lleva Fill y deja ver lo de detrás', (a) => (a.backgroundEnabled = false), BACKDROP.color),
  escena('fondo-alfa0', 'Fondo con alfa 0: no se exporta Fill', (a) => (a.background = [0.92, 0.92, 0.92, 0]), BACKDROP.color),
  // 0.5 de blanco-gris (235) sobre (30,100,200): mitad y mitad.
  escena('fondo-semitransparente', 'Fondo gris con alfa 0,5: el runtime lo mezcla con lo de detrás', (a) => (a.background = [0.92, 0.92, 0.92, 0.5]), [133, 168, 218]),
];
