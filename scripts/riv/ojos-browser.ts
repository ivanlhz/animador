// Se empaqueta con Vite en check-ojos.mjs y se carga en la página junto al runtime de Rive: construye el gato,
// lo exporta a .riv con el exportador de la app y mueve el puntero sobre NUESTRO motor para compararlo con el runtime.
import { firstFill } from '../../src/model/paints';
import { StateMachineInstance } from '../../src/engine/stateMachine';
import { exportRiv } from '../../src/export/riv/serialize';
import { IDENTITY, multiply, translation } from '../../src/geometry/matrix';
import { createShape } from '../../src/model/factory';
import { walkNodes } from '../../src/model/tree';
import type { AnimDocument, Artboard, SceneNode, Vec2 } from '../../src/model/types';
import { drawArtboard } from '../../src/render/canvasRenderer';
import { worldMatrixOf } from '../../src/render/scene';
import { GATO_OJOS, gatoOjosExample } from '../../src/examples/gatoOjosExample';

const findByName = (artboard: Artboard, name: string) => {
  let found: SceneNode | undefined;
  walkNodes(artboard.children, (node) => {
    if (node.name === name) found = node;
  });
  return found;
};

(window as unknown as { ojos: unknown }).ojos = {
  spec: GATO_OJOS,
  /** El documento del ejemplo y su .riv, con los avisos del exportador. */
  build(variant = 'gato') {
    const document = gatoOjosExample();
    const artboard = document.artboards[0];
    const listener = artboard.stateMachines[0].listeners[0];
    // Otra forma de lo mismo: un rectángulo transparente en el fondo como target, grande (cubre el artboard) o pequeño (100 x 100 en el centro).
    if (variant === 'zona-grande' || variant === 'zona-pequena') {
      const size = variant === 'zona-grande' ? 400 : 100;
      const area = createShape({ kind: 'rectangle', width: size, height: size, cornerRadius: 0 }, { x: 200, y: 200 }, 'Zona del ratón');
      firstFill(area)!.paint = { kind: 'solid', color: [0, 0, 0, 0] };
      artboard.children.unshift(area);
      listener.targetId = area.id;
    }
    if (variant === 'origen') {
      // Orígenes, giro y escala en ojos, pupilas y centros: la distancia es entre posiciones (x, y), no entre cajas.
      for (const side of ['izquierdo', 'derecho']) {
        const eye = findByName(artboard, `Ojo ${side}`);
        const pupil = findByName(artboard, `Pupila ${side === 'izquierdo' ? 'izquierda' : 'derecha'}`);
        const centre = findByName(artboard, `Centro ojo ${side}`);
        if (eye) eye.transform = { ...eye.transform, originX: 10, originY: -7, rotation: side === 'izquierdo' ? 20 : -35, scaleX: 1.2, scaleY: 0.9 };
        if (pupil) pupil.transform = { ...pupil.transform, originX: 6, originY: -4 };
        if (centre) centre.transform = { ...centre.transform, originX: 3, originY: 2 };
      }
    }
    if (variant === 'ciclo') {
      // Dos ciclos que Rive rechaza: el centro del ojo izquierdo restringido a su pupila (que ya lo está al centro) y el
      // grupo Ojo derecho restringido a su propio hijo, el centro.
      const id = (name: string) => findByName(artboard, name)!.id;
      findByName(artboard, 'Centro ojo izquierdo')!.constraints = [{ id: 'ciclo-1', kind: 'distance', targetId: id('Pupila izquierda'), distance: 5, mode: 'exact', strength: 1 }];
      findByName(artboard, 'Ojo derecho')!.constraints = [{ id: 'ciclo-2', kind: 'distance', targetId: id('Centro ojo derecho'), distance: 5, mode: 'exact', strength: 1 }];
    }
    if (variant === 'preserve-offset') {
      for (const action of listener.actions) if (action.type === 'alignTarget') action.preserveOffset = true;
      for (const pupil of ['Pupila izquierda', 'Pupila derecha']) {
        const node = findByName(artboard, pupil);
        if (node) node.constraints = undefined;
      }
    }
    const exported = exportRiv(document);
    return { document, bytes: Array.from(exported.bytes), warnings: exported.warnings, notes: exported.notes };
  },
  /** Nuestro motor: puntero en cada punto, y la matriz de mundo de lo pedido (más la pose para pintarla). */
  trace(document: AnimDocument, points: Vec2[], names: string[]) {
    const artboard = document.artboards[0];
    const instance = new StateMachineInstance(artboard, artboard.stateMachines[0]);
    instance.advance(0);
    return points.map((point) => {
      const fired = instance.pointer('move', point);
      instance.advance(1 / 60);
      const pose = instance.pose();
      // La matriz de Rive no lleva origen (el origen desplaza la geometría): se le quita el de animador.
      const matrices = Object.fromEntries(
        names.map((name) => {
          const node = findByName(artboard, name)!;
          return [name, multiply(worldMatrixOf(pose, node.id)!, translation(node.transform.originX, node.transform.originY))];
        }),
      );
      return { fired: fired.length, matrices, pose };
    });
  },
  draw(canvas: HTMLCanvasElement, artboard: Artboard) {
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawArtboard(context, artboard, IDENTITY);
  },
};
