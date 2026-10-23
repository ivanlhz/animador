// Subconjunto del formato Lottie (bodymovin) que genera el exportador.

export interface LottieBezierHandle {
  x: number[];
  y: number[];
}

export interface LottieKeyframe {
  t: number;
  s: number[];
  o?: LottieBezierHandle;
  i?: LottieBezierHandle;
  h?: 1;
}

export type LottieProperty = { a: 0; k: number | number[] } | { a: 1; k: LottieKeyframe[] };

export interface LottieShapePathValue {
  i: number[][];
  o: number[][];
  v: number[][];
  c: boolean;
}

/** Key de un shape animado: la forma entera y el easing del tramo que sale de ella (escalares, como los de las formas en lottie-web). */
export interface LottieShapeKeyframe {
  t: number;
  s: [LottieShapePathValue];
  o?: { x: number; y: number };
  i?: { x: number; y: number };
  h?: 1;
}

export interface LottieTransformItem {
  ty: 'tr';
  p: LottieProperty;
  a: LottieProperty;
  s: LottieProperty;
  r: LottieProperty;
  o: LottieProperty;
  sk: LottieProperty;
  sa: LottieProperty;
  nm: string;
}

export interface LottieGradient {
  p: number;
  k: { a: 0; k: number[] };
}

export type LottieShapeItem =
  | { ty: 'gr'; nm: string; ln?: string; it: LottieShapeItem[]; np: number; cix: number; bm: 0 }
  | LottieTransformItem
  | { ty: 'rc'; nm: string; d: 1; p: LottieProperty; s: LottieProperty; r: LottieProperty }
  | { ty: 'el'; nm: string; d: 1; p: LottieProperty; s: LottieProperty }
  | {
      ty: 'sr';
      nm: string;
      d: 1;
      sy: 1 | 2;
      pt: LottieProperty;
      p: LottieProperty;
      r: LottieProperty;
      or: LottieProperty;
      os: LottieProperty;
      ir?: LottieProperty;
      is?: LottieProperty;
    }
  | { ty: 'sh'; nm: string; d: 1; ks: { a: 0; k: LottieShapePathValue } | { a: 1; k: LottieShapeKeyframe[] } }
  | { ty: 'fl'; nm: string; ln?: string; c: LottieProperty; o: LottieProperty; r: 1; bm: 0 }
  | {
      ty: 'gf';
      nm: string;
      ln?: string;
      o: LottieProperty;
      r: 1;
      bm: 0;
      t: 1 | 2;
      s: LottieProperty;
      e: LottieProperty;
      g: LottieGradient;
      h?: LottieProperty;
      a?: LottieProperty;
    }
  | { ty: 'st'; nm: string; ln?: string; c: LottieProperty; o: LottieProperty; w: LottieProperty; lc: 1 | 2 | 3; lj: 1 | 2 | 3; ml: number; bm: 0 }
  | {
      ty: 'gs';
      nm: string;
      ln?: string;
      o: LottieProperty;
      w: LottieProperty;
      lc: 1 | 2 | 3;
      lj: 1 | 2 | 3;
      ml: number;
      bm: 0;
      t: 1 | 2;
      s: LottieProperty;
      e: LottieProperty;
      g: LottieGradient;
      h?: LottieProperty;
      a?: LottieProperty;
    }
  | { ty: 'tm'; nm: string; s: LottieProperty; e: LottieProperty; o: LottieProperty; m: 1 | 2 };

export interface LottieShapeLayer {
  ddd: 0;
  ind: number;
  ty: 4;
  nm: string;
  sr: 1;
  ks: {
    o: LottieProperty;
    r: LottieProperty;
    p: LottieProperty;
    a: LottieProperty;
    s: LottieProperty;
  };
  ao: 0;
  shapes: LottieShapeItem[];
  ip: number;
  op: number;
  st: 0;
  bm: 0;
  /** Esta capa es el matte (alfa) de la capa de debajo y no se pinta. */
  td?: 1;
  /** Tipo de matte que recibe: 1 = alfa, 2 = alfa invertido (el matte es la capa de encima). */
  tt?: 1 | 2;
}

/** Capa de imagen (ty 2): el bitmap viene del asset refId, con la transformación de la propia capa. */
export interface LottieImageLayer {
  ddd: 0;
  ind: number;
  ty: 2;
  nm: string;
  /** Id del elemento en el DOM de lottie-web (el id del nodo), como los grupos de forma. */
  ln?: string;
  refId: string;
  sr: 1;
  ks: LottieShapeLayer['ks'];
  ao: 0;
  ip: number;
  op: number;
  st: 0;
  bm: 0;
  tt?: 1 | 2;
}

/** Capa de composición (ty 0): pinta las capas del asset refId, del tamaño del artboard. Agrupa lo que recibe un matte. */
export interface LottiePrecompLayer {
  ddd: 0;
  ind: number;
  ty: 0;
  nm: string;
  refId: string;
  sr: 1;
  ks: LottieShapeLayer['ks'];
  ao: 0;
  w: number;
  h: number;
  ip: number;
  op: number;
  st: 0;
  bm: 0;
  tt?: 1 | 2;
}

export type LottieLayer = LottieShapeLayer | LottieImageLayer | LottiePrecompLayer;

/** Composición con sus capas, para agrupar un nodo recortado por varios recortes o con contenido en varias capas. */
export interface LottiePrecompAsset {
  id: string;
  nm: string;
  layers: LottieLayer[];
}

/** Imagen embebida: p es un data URI y e = 1 lo marca como embebido (u queda vacío). */
export interface LottieImageAsset {
  id: string;
  nm: string;
  w: number;
  h: number;
  u: '';
  p: string;
  e: 1;
}

export interface LottieAnimation {
  v: string;
  fr: number;
  ip: number;
  op: number;
  w: number;
  h: number;
  nm: string;
  ddd: 0;
  assets: (LottieImageAsset | LottiePrecompAsset)[];
  layers: LottieLayer[];
  markers: [];
  /** Metadatos propios: el modo de bucle recomendado para el reproductor. */
  /** direction -1 = Playback Speed negativo: el reproductor debe ir hacia atrás. */
  meta: { g: string; loop: 'oneShot' | 'loop' | 'pingPong'; direction: 1 | -1 };
}
