// Escena de formas convertidas a trazado (F82, "Convertir en trazado"): un rectángulo con esquinas, una elipse, un polígono
// y una estrella, ya como PointsPath, con relleno, stroke y Trim Path animado (start, end y offset). Se comparan con el runtime
// los píxeles y las matrices, que es lo que cambia en el .riv al pasar de Rectangle/Ellipse/Polygon/Star a un trazado.
import { proceduralToPaths } from '../../src/geometry/convertToPath';
import type { Geometry } from '../../src/model/types';
import { animation, board, documentOf, EASE_IN_OUT, key, shape, solid, type Scene } from './scene';

const converted = (geometry: Geometry): Geometry => ({ kind: 'path', paths: proceduralToPaths(geometry)! });
const stroke = (width: number) => ({ paint: solid(0.1, 0.1, 0.3), width, cap: 'round' as const, join: 'round' as const });

function formas(): Scene {
  const artboard = board('Convertidas', 400, 300);
  const rect = shape('Rectangulo', converted({ kind: 'rectangle', width: 110, height: 60, cornerRadius: 14 }), { x: 90, y: 80, rotation: 10 }, { fill: solid(0.95, 0.6, 0.2, 0.8), stroke: stroke(6), trim: { start: 0, end: 1, offset: 0 } });
  const ellipse = shape('Elipse', converted({ kind: 'ellipse', width: 110, height: 70 }), { x: 270, y: 80 }, { fill: solid(0.3, 0.7, 0.4, 0.8), stroke: stroke(6), trim: { start: 0, end: 1, offset: 0 } });
  const polygon = shape('Poligono', converted({ kind: 'polygon', points: 6, radius: 40, cornerRadius: 8 }), { x: 90, y: 210 }, { fill: solid(0.3, 0.5, 0.95, 0.8), stroke: stroke(5), trim: { start: 0, end: 1, offset: 0 } });
  const star = shape('Estrella', converted({ kind: 'star', points: 5, outerRadius: 48, innerRadius: 22, cornerRadius: 4 }), { x: 270, y: 210, rotation: -8 }, { fill: solid(0.9, 0.3, 0.5, 0.8), stroke: stroke(5), trim: { start: 0, end: 1, offset: 0 } });
  artboard.children.push(rect, ellipse, polygon, star);
  const anim = animation('Trim', { durationFrames: 60 });
  for (const node of [rect, ellipse, polygon, star]) {
    key(anim, node.id, 'trimEnd', 0, 0.1, EASE_IN_OUT);
    key(anim, node.id, 'trimEnd', 60, 1);
    key(anim, node.id, 'trimStart', 0, 0);
    key(anim, node.id, 'trimStart', 60, 0.25);
    key(anim, node.id, 'trimOffset', 0, 0);
    key(anim, node.id, 'trimOffset', 60, 0.5);
  }
  artboard.animations.push(anim);
  return {
    name: 'formas-convertidas',
    description: 'Rectángulo con esquinas, elipse, polígono y estrella convertidos a trazado (Convertir en trazado), con relleno, stroke y Trim Path animado (start, end y offset)',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Trim', seconds: [0, 0.3, 0.6, 1] }],
  };
}

/** Un solo rectángulo convertido con stroke grueso de extremos redondos: los extremos del trim son lo que más antialiasing da. */
function rectanguloConTrim(): Scene {
  const artboard = board('Rect trim', 400, 300);
  const rect = shape('Rectangulo', converted({ kind: 'rectangle', width: 150, height: 90, cornerRadius: 0 }), { x: 200, y: 150 }, { fill: solid(0.95, 0.6, 0.2, 0.8), stroke: stroke(22), trim: { start: 0, end: 1, offset: 0 } });
  artboard.children.push(rect);
  const anim = animation('Trim', { durationFrames: 60 });
  key(anim, rect.id, 'trimEnd', 0, 0.1, EASE_IN_OUT);
  key(anim, rect.id, 'trimEnd', 60, 1);
  key(anim, rect.id, 'trimStart', 0, 0);
  key(anim, rect.id, 'trimStart', 60, 0.25);
  key(anim, rect.id, 'trimOffset', 0, 0);
  key(anim, rect.id, 'trimOffset', 60, 0.5);
  artboard.animations.push(anim);
  return {
    name: 'rectangulo-convertido-trim',
    description: 'Un rectángulo sin esquinas redondeadas convertido a trazado, con relleno, stroke redondo de 22 px y Trim Path animado',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Trim', seconds: [0, 0.3, 0.6, 1] }],
  };
}

/** Rectángulo sin esquinas redondeadas (4 vértices rectos) y stroke de extremos planos y uniones en inglete: los extremos del trim son rectos. */
function rectanguloRectoConTrim(): Scene {
  const artboard = board('Rect recto trim', 400, 300);
  const butt = { paint: solid(0.1, 0.1, 0.3), width: 8, cap: 'butt' as const, join: 'miter' as const };
  const rect = shape('Rectangulo', converted({ kind: 'rectangle', width: 200, height: 120, cornerRadius: 0 }), { x: 200, y: 150 }, { fill: solid(0.2, 0.6, 0.9, 0.8), stroke: butt, trim: { start: 0, end: 1, offset: 0 } });
  artboard.children.push(rect);
  const anim = animation('Trim', { durationFrames: 60 });
  key(anim, rect.id, 'trimEnd', 0, 0.1, EASE_IN_OUT);
  key(anim, rect.id, 'trimEnd', 60, 1);
  key(anim, rect.id, 'trimStart', 0, 0);
  key(anim, rect.id, 'trimStart', 60, 0.25);
  key(anim, rect.id, 'trimOffset', 0, 0);
  key(anim, rect.id, 'trimOffset', 60, 0.5);
  artboard.animations.push(anim);
  return {
    name: 'rectangulo-recto-convertido-trim',
    description: 'Un rectángulo sin esquinas convertido a trazado, con stroke de extremos planos y Trim Path animado',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Trim', seconds: [0, 0.3, 0.6, 1] }],
  };
}

export function scenesConvertidas(): Scene[] {
  return [formas(), rectanguloConTrim(), rectanguloRectoConTrim()];
}
