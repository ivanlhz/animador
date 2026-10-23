// Escenas de huesos (F61): una cadena de 3 huesos con un trazado enlazado (se comparan los vértices que dibuja el
// runtime con nuestro skinning, además de las matrices de los huesos y los píxeles) y formas colgadas de huesos
// (parenting rígido: solo cambia la jerarquía, no hay deformación).
import { firstFill, firstStroke } from '../../src/model/paints';
import { boneRigExample, BONE_RIG } from '../../src/examples/boneRigExample';
import { createBone, createGroup } from '../../src/model/factory';
import { animation, board, documentOf, EASE_IN_OUT, key, shape, solid, type Scene } from './scene';

function cinta(): Scene {
  return {
    name: 'bones-cinta',
    description: `Cinta cerrada de ${2 * BONE_RIG.columns.length} vértices (7 cúbicos arriba, 7 rectos abajo) enlazada a una cadena de 3 huesos de ${BONE_RIG.length} px; pesos mezclados entre dos huesos en las juntas y uno de 30/70. La animación gira los 3 huesos (uno con curva), mueve la raíz y alarga el segundo`,
    document: boneRigExample(),
    probes: [{ kind: 'animation', animation: BONE_RIG.animation, seconds: [0, 0.1, 0.25, 0.4, 0.5, 0.7, 0.9] }],
  };
}

function cintaDegradado(): Scene {
  const document = boneRigExample();
  const ribbon = document.artboards[0].children.find((node) => node.name === BONE_RIG.shape);
  if (ribbon?.type !== 'shape') throw new Error('La cinta del ejemplo no existe');
  const last = BONE_RIG.columns[BONE_RIG.columns.length - 1];
  firstFill(ribbon)!.paint = {
    kind: 'linear',
    start: [0, 0],
    end: [last, 0],
    stops: [{ offset: 0, color: [0.95, 0.2, 0.2, 1] }, { offset: 0.5, color: [0.98, 0.85, 0.2, 1] }, { offset: 1, color: [0.2, 0.4, 0.95, 1] }],
  };
  const ribbonStroke = firstStroke(ribbon);
  if (ribbonStroke) ribbonStroke.paint = { kind: 'radial', center: [last / 2, 0], radius: last / 2, stops: [{ offset: 0, color: [0.1, 0.1, 0.1, 1] }, { offset: 1, color: [0.1, 0.6, 0.3, 1] }] };
  return {
    name: 'bones-cinta-degradado',
    description: 'La misma cinta enlazada con un degradado lineal de tres paradas en el relleno y uno radial en el trazo. Se mide que el runtime y el Stage dan los mismos píxeles con degradados en una forma enlazada',
    document,
    probes: [{ kind: 'animation', animation: BONE_RIG.animation, seconds: [0, 0.1, 0.25, 0.4, 0.5, 0.7, 0.9] }],
  };
}

function rigido(): Scene {
  const artboard = board('Rigido', 400, 300);
  const first = createBone(110, { x: 70, y: 180 }, 'Hueso A');
  const second = createBone(90, { x: 110 }, 'Hueso B');
  first.children.push(second);
  const brick = shape('Ladrillo', { kind: 'rectangle', width: 50, height: 24, cornerRadius: 4 }, { x: 60, y: 0, originX: 10, originY: 4 }, { fill: solid(0.9, 0.3, 0.2), stroke: null });
  const dot = shape('Bola', { kind: 'ellipse', width: 30, height: 30 }, { x: 0, y: 0 }, { fill: solid(0.1, 0.5, 0.8), stroke: null });
  const crown = createGroup([dot], { x: 90, y: 0, rotation: 20, scaleX: 1.3 }, 'Corona');
  second.children.push(brick, crown);
  const base = shape('Base', { kind: 'rectangle', width: 24, height: 24, cornerRadius: 0 }, { x: 0, y: 0 }, { fill: solid(0.2, 0.2, 0.25), stroke: null });
  first.children.push(base);
  artboard.children.push(first);
  const wave = animation('Giro', { durationFrames: 60 });
  key(wave, first.id, 'rotation', 0, -30, EASE_IN_OUT);
  key(wave, first.id, 'rotation', 30, 20);
  key(wave, first.id, 'rotation', 60, -30);
  key(wave, second.id, 'rotation', 0, 0);
  key(wave, second.id, 'rotation', 20, 70);
  key(wave, second.id, 'rotation', 60, 0);
  key(wave, first.id, 'x', 0, 70);
  key(wave, first.id, 'x', 60, 150);
  key(wave, first.id, 'length', 0, 110);
  key(wave, first.id, 'length', 60, 70);
  artboard.animations.push(wave);
  return {
    name: 'bones-rigido',
    description: 'Parenting rígido: un rectángulo con origen propio y un grupo girado y escalado cuelgan del segundo hueso, una caja del primero. Sin Bind no hay deformación: siguen al hueso (y a su longitud animada) como cualquier hijo',
    document: documentOf(artboard),
    probes: [{ kind: 'animation', animation: 'Giro', seconds: [0, 0.15, 0.4, 0.7, 1] }],
  };
}

export function scenesBones(): Scene[] {
  return [cinta(), cintaDegradado(), rigido()];
}
