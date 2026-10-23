// Exporta cada escena de check-riv a .riv y calcula con nuestro motor lo que el
// runtime oficial debe reproducir. Escribe <salida>/manifest.json y un .riv por escena.
// Uso: pnpm exec vite-node scripts/riv/build-scenes.ts <carpeta de salida>
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import '../register-fonts-node';
import { frameAtTime, resolveArtboard } from '../../src/engine/evaluate';
import { StateMachineInstance } from '../../src/engine/stateMachine';
import { documentFamilies } from '../../src/text/fonts';
import { exportRiv } from '../../src/export/riv/serialize';
import { multiply, translation, type Matrix } from '../../src/geometry/matrix';
import { pathSegments } from '../../src/geometry/pathOps';
import { shapePaths, skinnedWorldPaths, worldMatrixOf } from '../../src/render/scene';
import { transformPath } from '../../src/geometry/pathOps';
import { walkNodes } from '../../src/model/tree';
import { artboardDataContext } from '../../src/model/viewModel';
import type { AnimDocument, Artboard } from '../../src/model/types';
import { scenesR1 } from './scenes-r1';
import { scenesR2 } from './scenes-r2';
import { scenesR2Extra } from './scenes-r2-extra';
import { scenesR3 } from './scenes-r3';
import { scenesR3Extra } from './scenes-r3-extra';
import { scenesElastic } from './scenes-elastic';
import { scenesBones } from './scenes-bones';
import { scenesClip } from './scenes-clip';
import { scenesVertices } from './scenes-vertices';
import { scenesConvertidas } from './scenes-convertidas';
import { scenesTrim } from './scenes-trim';
import { scenesFondo } from './scenes-fondo';
import { scenesFuentes } from './scenes-fuentes';
import { scenesImagenes } from './scenes-imagenes';
import { scenesPaintsRender } from './scenes-paints-render';
import { scenesPresets } from './scenes-presets';
import { scenesR4 } from './scenes-r4';
import type { ProbeDef, Scene, Step } from './scene';

/** Lo que se espera de un instante: la pose (para pintarla) y la matriz de mundo de cada nodo, sin su origen (Rive no lo tiene). */
function expectedAt(artboard: Artboard, pose: Artboard, vertexShapes: ReadonlySet<string> = new Set()) {
  const matrices: Record<string, Matrix> = {};
  /** Segmentos cúbicos [p0, p1, p2, p3] en coordenadas de artboard de cada trazado enlazado a huesos, por forma. */
  const skinned: Record<string, number[][][][]> = {};
  const names = new Set<string>();
  walkNodes(artboard.children, (node) => {
    if (names.has(node.name)) throw new Error(`Nombre de nodo repetido en la escena: ${node.name}`);
    names.add(node.name);
    const world = worldMatrixOf(pose, node.id)!;
    matrices[node.name] = multiply(world, translation(node.transform.originX, node.transform.originY));
  });
  walkNodes(pose.children, (node) => {
    // Los trazados enlazados a huesos y los que tienen vértices animados se comparan vértice a vértice con lo que dibuja el runtime.
    let paths = node.type === 'shape' ? skinnedWorldPaths(pose, node) : null;
    if (!paths && node.type === 'shape' && vertexShapes.has(node.id)) {
      const world = worldMatrixOf(pose, node.id)!;
      paths = shapePaths(pose, node, world).map((path) => transformPath(path, world));
    }
    // El runtime pinta los subtrazados de una forma como un solo trazado: sus segmentos van seguidos, en el orden de los trazados.
    if (paths) skinned[node.name] = vertexShapes.has(node.id) ? [paths.flatMap((path) => pathSegments(path))] : paths.map((path) => pathSegments(path));
  });
  return { pose, matrices, skinned };
}

function animationProbe(artboard: Artboard, probe: Extract<ProbeDef, { kind: 'animation' }>) {
  const anim = artboard.animations.find((a) => a.name === probe.animation)!;
  const vertexShapes = new Set(anim.tracks.filter((track) => track.property.startsWith('vertex:')).map((track) => track.nodeId));
  return {
    ...probe,
    samples: probe.seconds.map((seconds) => ({ seconds, ...expectedAt(artboard, resolveArtboard(artboard, anim, frameAtTime(anim, seconds)), vertexShapes) })),
  };
}

function textRunProbe(artboard: Artboard, probe: Extract<ProbeDef, { kind: 'textRun' }>) {
  const changed: Artboard = structuredClone(artboard);
  walkNodes(changed.children, (node) => {
    const change = probe.changes.find((c) => c.node === node.name);
    if (change && node.type === 'shape' && node.geometry.kind === 'text') node.geometry.text = change.text;
  });
  return { ...probe, ...expectedAt(artboard, changed) };
}

function machineProbe(document: AnimDocument, artboard: Artboard, probe: Extract<ProbeDef, { kind: 'machine' }>) {
  const machine = artboard.stateMachines.find((m) => m.name === probe.machine)!;
  const instance = new StateMachineInstance(artboard, machine, artboardDataContext(document, artboard));
  const inputId = (name: string) => machine.inputs.find((i) => i.name === name)!.id;
  const viewModel = artboardDataContext(document, artboard)?.viewModel;
  const propertyId = (name: string) => viewModel!.properties.find((p) => p.name === name)!.id;
  const layer = machine.layers[0];
  const stateName = (id: string | null) => {
    const state = layer.states.find((s) => s.id === id);
    return state?.kind === 'animation' && state.animationId ? state.name : null;
  };
  const steps = probe.steps.map((step: Step) => {
    switch (step.op) {
      case 'set':
        instance.setInput(inputId(step.input), step.value);
        return step;
      case 'fire':
        instance.fireTrigger(inputId(step.input));
        return step;
      case 'setProp':
        instance.setProperty(propertyId(step.property), step.value);
        return step;
      case 'fireProp':
        instance.fireProperty(propertyId(step.property));
        return step;
      case 'pointer':
        instance.pointer(step.kind, step.point);
        return step;
      case 'advance': {
        instance.advance(step.seconds);
        const snapshot = instance.snapshot();
        const inputs = Object.fromEntries(machine.inputs.map((i) => [i.name, snapshot.inputs[i.id]]));
        // Los Trigger no tienen valor que leer en el runtime.
        const properties = Object.fromEntries((viewModel?.properties ?? []).filter((p) => p.type !== 'trigger').map((p) => [p.name, snapshot.properties[p.id]]));
        const layers = snapshot.layers.map((l, i) => {
          const state = machine.layers[i].states.find((s) => s.id === l.stateId);
          return state?.kind === 'animation' ? state.name : (state?.kind ?? null);
        });
        return { ...step, expected: { ...expectedAt(artboard, instance.pose()), state: stateName(snapshot.layers[0].stateId), layers, inputs, properties } };
      }
    }
  });
  const bound = viewModel ? { name: viewModel.name, properties: viewModel.properties.map((p) => ({ name: p.name, type: p.type })) } : null;
  return { kind: 'machine' as const, machine: probe.machine, label: probe.label, states: probe.states ?? false, viewModel: bound, steps };
}

const [outDir] = process.argv.slice(2);
if (!outDir) throw new Error('Uso: vite-node scripts/riv/build-scenes.ts <carpeta de salida>');
mkdirSync(outDir, { recursive: true });

const only = process.env.RIV_SCENES ? new RegExp(process.env.RIV_SCENES) : null;
const scenes: Scene[] = [...scenesR1(), ...scenesR2(), ...scenesR2Extra(), ...scenesR3(), ...scenesR3Extra(), ...scenesR4(), ...scenesFondo(), ...scenesElastic(), ...scenesPresets(), ...scenesFuentes(), ...scenesImagenes(), ...scenesBones(), ...scenesClip(), ...scenesVertices(), ...scenesConvertidas(), ...scenesTrim(), ...scenesPaintsRender()].filter((scene) => !only || only.test(scene.name));
const manifest = scenes.map((scene) => {
  const artboard = scene.document.artboards[0];
  const { bytes, warnings } = exportRiv(scene.document);
  writeFileSync(path.join(outDir, `${scene.name}.riv`), bytes);
  return {
    name: scene.name,
    description: scene.description,
    riv: `${scene.name}.riv`,
    bytes: bytes.length,
    artboard: artboard.name,
    size: [artboard.width, artboard.height],
    background: artboard.background,
    fonts: scene.document.fonts ?? [],
    images: scene.document.images ?? [],
    families: documentFamilies(scene.document),
    warnings,
    expectedWarnings: scene.warnings ?? [],
    pixelFraction: scene.pixelFraction,
    backdrop: scene.backdrop,
    probes: scene.probes.map((probe) => (probe.kind === 'animation' ? animationProbe(artboard, probe) : probe.kind === 'textRun' ? textRunProbe(artboard, probe) : machineProbe(scene.document, artboard, probe))),
  };
});
writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest));
console.log(`${manifest.length} escenas en ${outDir}`);
