// Exporta a Lottie los documentos de las escenas de recortes (scripts/riv/scenes-clip.ts) para que check-clip.mjs
// los reproduzca con lottie-web y compare los píxeles con el Stage. Escribe <salida>/clip-lottie.json.
// Uso: pnpm exec vite-node scripts/clip-lottie-build.ts <carpeta de salida>
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import './register-fonts-node';
import { exportLottie, exportWarnings } from '../src/export/lottie';
import { scenesClip } from './riv/scenes-clip';

const [outDir] = process.argv.slice(2);
if (!outDir) throw new Error('Uso: vite-node scripts/clip-lottie-build.ts <carpeta de salida>');
mkdirSync(outDir, { recursive: true });

const entries = scenesClip().flatMap((scene) => {
  const probe = scene.probes.find((p) => p.kind === 'animation');
  if (probe?.kind !== 'animation') return [];
  const artboard = scene.document.artboards[0];
  const animation = artboard.animations.find((a) => a.name === probe.animation)!;
  // Lottie nunca pinta el frame final (op es exclusivo): se muestrea hasta justo antes.
  const frames = probe.seconds.map((seconds) => Math.min(seconds * animation.fps, animation.durationFrames - 0.5));
  return [{ name: scene.name, description: scene.description, document: scene.document, animation: animation.name, frames, lottie: exportLottie(artboard, animation, { images: scene.document.images }), warnings: exportWarnings(animation, artboard) }];
});
writeFileSync(path.join(outDir, 'clip-lottie.json'), JSON.stringify(entries));
console.log(`${entries.length} documentos de recortes en ${outDir}`);
