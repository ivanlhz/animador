// Fuentes del documento -> FontAsset con su FileAssetContents, a nivel de archivo. El TextStylePaint de
// cada texto referencia su fuente por la posición del asset entre los assets del archivo.
import { isContainer } from '../../model/tree';
import type { AnimDocument, SceneNode, TextGeometry } from '../../model/types';
import { resolveFont } from '../../text/fonts';
import { rivObject, type RivObject } from './file';
import { toSfnt } from './font';

export interface FontExport {
  objects: RivObject[];
  /** Cuántos assets de fuente emite (cada uno son dos objetos): las imágenes se numeran a continuación. */
  assetCount: number;
  indexOf: (geometry: TextGeometry) => number;
}

export function collectFonts(document: AnimDocument): FontExport {
  const objects: RivObject[] = [];
  const indexByKey = new Map<string, number>();
  const faceOf = (geometry: TextGeometry) => resolveFont(geometry.fontFamily, geometry.fontWeight);
  const visit = (nodes: SceneNode[]) => {
    for (const node of nodes) {
      if (isContainer(node)) visit(node.children);
      else if (node.type === 'shape' && node.geometry.kind === 'text') {
        const face = faceOf(node.geometry);
        if (indexByKey.has(face.key)) continue;
        const index = indexByKey.size;
        indexByKey.set(face.key, index);
        objects.push(rivObject('FontAsset', { name: `${face.family} ${face.weight}`, assetId: index }), rivObject('FileAssetContents', { bytes: toSfnt(face.bytes) }));
      }
    }
  };
  for (const artboard of document.artboards) visit(artboard.children);
  return { objects, assetCount: indexByKey.size, indexOf: (geometry) => indexByKey.get(faceOf(geometry).key) ?? 0 };
}
