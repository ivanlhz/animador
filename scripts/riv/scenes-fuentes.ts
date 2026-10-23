// Escena del catálogo de fuentes: textos en varias familias del catálogo (Regular y Bold), exportados al .riv con la
// fuente embebida y pintados por el runtime oficial con HarfBuzz; se comparan con nuestros contornos.
import { firstFill } from '../../src/model/paints';
import { createText } from '../../src/model/factory';
import type { ShapeNode, TextGeometry } from '../../src/model/types';
import { animation, board, documentOf, key, solid, type Scene } from './scene';

const FAMILIES: [string, number][] = [
  ['Roboto', 700],
  ['JetBrains Mono', 400],
  ['Press Start 2P', 400],
  ['Fredoka', 700],
  ['Playfair Display', 700],
  ['Bebas Neue', 400],
  ['Montserrat', 400],
];

function catalogo(families: [string, number][] = FAMILIES, name = 'fuentes-catalogo', limit = 0.0005, note = ''): Scene {
  const artboard = board('Catalogo', 420, 60 + families.length * 52);
  const nodes: ShapeNode[] = families.map(([family, weight], i) => {
    const node = createText(`${family} ${weight}`, { x: 16, y: 14 + i * 52 }, null);
    node.name = family.replace(/\s+/g, '');
    Object.assign(node.geometry as TextGeometry, { fontFamily: family, fontWeight: weight, fontSize: 26 });
    firstFill(node)!.paint = solid(0.1 + (i % 3) * 0.2, 0.2, 0.7 - (i % 4) * 0.15);
    return node;
  });
  artboard.children.push(...nodes);
  const play = animation('Mover', { durationFrames: 60, loop: 'oneShot' });
  nodes.forEach((node) => {
    key(play, node.id, 'x', 0, 16);
    key(play, node.id, 'x', 60, 90);
  });
  artboard.animations.push(play);
  return {
    name,
    description: `Fuentes del catálogo (${families.map(([family, weight]) => `${family} ${weight}`).join(', ')}) como Text de Rive con su fuente embebida${note}`,
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Mover', seconds: [0, 0.5, 1] }],
    // Kerning y alternativas contextuales de HarfBuzz frente a nuestro kerning de pares (como la escena texto-casos).
    pixelFraction: limit,
  };
}

export const scenesFuentes = (): Scene[] => [
  catalogo(),
  // Pacifico es una letra cursiva con alternativas contextuales y ligaduras que HarfBuzz aplica y nuestro layout (un glifo por carácter) no:
  // las posiciones de los glifos de «fico 400» se desplazan 1 o 2 px (1,35 % de píxeles distintos medido). Es la limitación de shaping ya documentada; por eso va aparte, con su propio límite.
  catalogo([['Pacifico', 400]], 'fuentes-pacifico', 0.02, ' (con las alternativas contextuales de HarfBuzz que animador no aplica)'),
];
