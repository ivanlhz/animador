// Los tres ejemplos, exportados y reproducidos con lottie-web, coinciden con el motor propio.
import { describe, expect, it } from 'vitest';
import { exportLottie } from '../export/lottie';
import { animatedVisibleNodeIds, compareFrames, sampleFrames } from '../export/lottieComparison';
import { probeLottie } from '../export/testing/lottieWebHarness';
import { parseProject, serializeProject } from '../persistence/projectFile';
import { EXAMPLES } from './exampleDocuments';

describe.each(EXAMPLES.map((e) => [e.file, e.build] as const))('ejemplo %s', (_file, build) => {
  const document = build();

  it('se guarda y se abre como .anim.json sin pérdidas', () => {
    expect(parseProject(serializeProject(document))).toEqual(document);
  });

  for (const artboard of document.artboards) {
    for (const animation of artboard.animations) {
      it(`"${animation.name}" coincide con lottie-web en 40 fotogramas`, async () => {
        const json = exportLottie(artboard, animation);
        const probe = await probeLottie(json);
        try {
          const frames = sampleFrames(json.op, 40);
          const rows = compareFrames(probe, artboard, animation, frames);
          // Cada nodo animado se compara en cada uno de los 40 frames.
          const expected = animatedVisibleNodeIds(artboard, animation);
          expect(expected.length).toBeGreaterThan(0);
          for (const frame of frames) {
            expect(rows.filter((row) => row.frame === frame).map((row) => row.nodeId).sort()).toEqual([...expected].sort());
          }
          const failures = rows.filter((row) => !row.ok);
          expect(failures, JSON.stringify(failures.slice(0, 3))).toEqual([]);
        } finally {
          probe.destroy();
        }
      });
    }
  }
});
