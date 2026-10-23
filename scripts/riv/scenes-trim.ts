// Escenas de Trim Path (F80) sobre las formas paramétricas (Rectangle con y sin esquinas, Polygon y Star): el recorte debe
// tomar la misma parte del perímetro que el runtime, así que cuenta el vértice por el que empieza el trazado y su sentido.
// Se comparan los píxeles con el runtime, con relleno y con stroke, estático y animado, y como fuente de un recorte (F79).
import type { Clip, Geometry } from '../../src/model/types';
import { animation, board, documentOf, EASE_IN_OUT, key, shape, solid, type Scene } from './scene';

const RECT: Geometry = { kind: 'rectangle', width: 120, height: 80, cornerRadius: 0 };
const ROUNDED: Geometry = { kind: 'rectangle', width: 120, height: 80, cornerRadius: 16 };
const POLYGON: Geometry = { kind: 'polygon', points: 5, radius: 42, cornerRadius: 0 };
const STAR: Geometry = { kind: 'star', points: 5, outerRadius: 46, innerRadius: 20, cornerRadius: 0 };
const ROUNDED_STAR: Geometry = { kind: 'star', points: 6, outerRadius: 46, innerRadius: 24, cornerRadius: 5 };
const SPOTS: [number, number][] = [
  [100, 80],
  [300, 80],
  [100, 220],
  [300, 220],
];
const FORMS: [string, Geometry][] = [
  ['Rectangulo', RECT],
  ['Rectangulo redondeado', ROUNDED],
  ['Poligono', POLYGON],
  ['Estrella', STAR],
];
const stroke = { paint: solid(0.1, 0.1, 0.3), width: 7, cap: 'butt' as const, join: 'miter' as const };

function estatico(name: string, description: string, withFill: boolean, trim: { start: number; end: number; offset: number }, forms = FORMS): Scene {
  const artboard = board(name, 400, 300);
  forms.forEach(([label, geometry], index) => {
    artboard.children.push(
      shape(label, geometry, { x: SPOTS[index][0], y: SPOTS[index][1] }, { fill: withFill ? solid(0.95, 0.6, 0.2, 0.85) : null, stroke: withFill ? null : stroke, trim }),
    );
  });
  // Sin animación el runtime no avanza ninguna pose: una pista constante de trimStart basta para medir el instante 0.
  const anim = animation('Fija', { durationFrames: 1 });
  for (const node of artboard.children) key(anim, node.id, 'trimStart', 0, trim.start);
  artboard.animations.push(anim);
  return { name, description, document: documentOf(artboard), probes: [{ kind: 'animation', animation: 'Fija', seconds: [0] }] };
}

function animado(): Scene {
  const artboard = board('Trim animado', 400, 300);
  const nodes = FORMS.map(([label, geometry], index) =>
    shape(label, geometry, { x: SPOTS[index][0], y: SPOTS[index][1] }, { fill: solid(0.3, 0.7, 0.4, 0.55), stroke, trim: { start: 0, end: 1, offset: 0 } }),
  );
  artboard.children.push(...nodes);
  const anim = animation('Trim', { durationFrames: 60 });
  for (const node of nodes) {
    key(anim, node.id, 'trimEnd', 0, 0.15, EASE_IN_OUT);
    key(anim, node.id, 'trimEnd', 60, 0.9);
    key(anim, node.id, 'trimStart', 0, 0);
    key(anim, node.id, 'trimStart', 60, 0.3);
    key(anim, node.id, 'trimOffset', 0, 0);
    key(anim, node.id, 'trimOffset', 60, 0.5);
  }
  artboard.animations.push(anim);
  return {
    name: 'trim-formas-animado',
    description: 'Rectángulo con y sin esquinas, polígono y estrella con relleno, stroke y Trim Path animado (start, end y offset)',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Trim', seconds: [0, 0.3, 0.6, 1] }],
  };
}

function conEsquinas(): Scene {
  return estatico(
    'trim-formas-esquinas',
    'Rectángulo con esquinas (dos radios), polígono y estrella con esquinas redondeadas, con Trim Path y relleno: la esquina del primer vértice abre el trazado',
    true,
    { start: 0.05, end: 0.55, offset: 0.2 },
    [
      ['Rectangulo redondeado', ROUNDED],
      ['Rectangulo redondeado 2', { kind: 'rectangle', width: 120, height: 80, cornerRadius: 40 }],
      ['Poligono redondeado', { kind: 'polygon', points: 5, radius: 42, cornerRadius: 9 }],
      ['Estrella redondeada', ROUNDED_STAR],
    ],
  );
}

function recortada(): Scene {
  const artboard = board('Clip con trim', 400, 300);
  const slab = shape('Losa', { kind: 'rectangle', width: 320, height: 220, cornerRadius: 0 }, { x: 200, y: 150 }, { fill: solid(0.2, 0.45, 0.9), stroke: null });
  const source = shape('Recorte', { kind: 'rectangle', width: 200, height: 120, cornerRadius: 0 }, { x: 200, y: 150 }, { fill: solid(0.9, 0.2, 0.2, 0.5), stroke: null, trim: { start: 0.1, end: 0.6, offset: 0 } });
  const clip: Clip = { id: 'clip-trim', sourceId: source.id, invert: false };
  slab.clips = [clip];
  artboard.children.push(slab, source);
  const anim = animation('Fija', { durationFrames: 1 });
  key(anim, source.id, 'trimStart', 0, 0.1);
  artboard.animations.push(anim);
  return {
    name: 'trim-clip-rectangulo',
    description: 'Una losa recortada por un rectángulo con Trim Path (0,1 a 0,6) visible encima: el recorte y la forma usan el mismo trazado recortado',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Fija', seconds: [0] }],
    pixelFraction: 0.0004,
  };
}

export function scenesTrim(): Scene[] {
  return [
    estatico('trim-formas-relleno', 'Rectángulo con y sin esquinas, polígono y estrella con relleno y Trim Path estático (0,1 a 0,6)', true, { start: 0.1, end: 0.6, offset: 0 }),
    estatico('trim-formas-stroke', 'Rectángulo con y sin esquinas, polígono y estrella solo con stroke y Trim Path estático (0,1 a 0,6, offset 0,15)', false, { start: 0.1, end: 0.6, offset: 0.15 }),
    conEsquinas(),
    animado(),
    recortada(),
  ];
}
