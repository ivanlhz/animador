// Imágenes del documento -> ImageAsset con su FileAssetContents (el archivo tal cual, PNG, JPEG o WebP) a nivel
// de archivo, detrás de las fuentes. El Image de cada capa referencia su asset por la posición que ocupa entre
// todos los assets del archivo (BackboardImporter: el índice es el orden de lectura), así que una imagen usada
// dos veces lleva un solo asset.
import type { AnimDocument, ImageAsset, SceneNode } from '../../model/types';
import { walkNodes } from '../../model/tree';
import { base64ToBytes } from '../../text/fonts';
import { rivObject, type RivObject } from './file';

export interface ImageExport {
  objects: RivObject[];
  /** Posición del asset entre los assets del archivo; undefined si el documento no lo tiene. */
  indexOf: (assetId: string) => number | undefined;
}

/** Los assets que usa algún Image, en orden de aparición. firstIndex: cuántos assets (las fuentes) los preceden. */
export function collectImages(document: AnimDocument, firstIndex: number): ImageExport {
  const known = new Map<string, ImageAsset>((document.images ?? []).map((asset) => [asset.id, asset]));
  const objects: RivObject[] = [];
  const indexByAsset = new Map<string, number>();
  const visit = (nodes: SceneNode[]) =>
    walkNodes(nodes, (node) => {
      const asset = node.type === 'image' ? known.get(node.assetId) : undefined;
      if (!asset || indexByAsset.has(asset.id)) return;
      const index = firstIndex + indexByAsset.size;
      indexByAsset.set(asset.id, index);
      objects.push(
        rivObject('ImageAsset', { name: asset.name, assetId: index, width: asset.width, height: asset.height }),
        rivObject('FileAssetContents', { bytes: new Uint8Array(base64ToBytes(asset.data)) }),
      );
    });
  for (const artboard of document.artboards) visit(artboard.children);
  return { objects, indexOf: (assetId) => indexByAsset.get(assetId) };
}
