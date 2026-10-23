// Estado compartido mientras se construye la lista de objetos de un artboard.
//
// Los ids del .riv son índices: los componentes por su posición en la lista del
// artboard (el artboard es el 0) y los interpoladores justo detrás de ellos. Por
// eso los interpoladores se reservan solo cuando ya no se añaden componentes.
import type { Artboard, ElasticMode, Interpolation, SkinTendon, TextGeometry } from '../../model/types';
import type { PropertyRef } from './data';
import { rivObject, type RivObject } from './file';

/** Easing del ElasticInterpolator en el runtime (enum Easing de rive-runtime). */
export const ELASTIC_EASING: Record<ElasticMode, number> = { easeIn: 0, easeOut: 1, easeInOut: 2 };

/** Componentes del .riv que representan un nodo del documento. */
export interface NodeSlots {
  /** Shape o Node que lleva la transformación. */
  transform: number;
  /** Fill o Stroke de cada pintura de la forma (por id de pintura) y su SolidColor si el color es sólido. */
  paints?: Map<string, { object: number; color?: number; visible: boolean; writesTrim: boolean }>;
  /** TrimPath de cada efecto Trim que se exporta, por «pintura:efecto». */
  effects?: Map<string, number>;
  /** Es un hueso: el raíz (RootBone, con x e y propias) o uno hijo de otro hueso (Bone). */
  bone?: 'root' | 'child';
  /** Vértices de los trazados de la forma, por «trazado:vértice»: el objeto y si es cúbico (CubicDetachedVertex) o recto (StraightVertex). */
  vertices?: Map<string, { object: number; cubic: boolean }>;
}

/** Skin ya escrito cuyos Tendon faltan: se añaden cuando todos los huesos tienen índice. */
export interface PendingSkin {
  /** Índice del Skin. */
  skin: number;
  /** Un Tendon por hueso, en el orden en que los pesos los numeran: el hueso del documento y su matriz de mundo al hacer el Bind. */
  tendons: SkinTendon[];
}

export class RivContext {
  readonly components: RivObject[] = [];
  readonly slots = new Map<string, NodeSlots>();
  readonly skins: PendingSkin[] = [];
  private readonly interpolators = new Map<string, number>();
  private readonly interpolatorObjects: RivObject[] = [];

  constructor(
    readonly artboard: Artboard,
    readonly warn: (message: string) => void,
    /** Propiedad del View Model del artboard (null si no es de él). */
    readonly property: (propertyId: string) => PropertyRef | null = () => null,
    /** Posición del FontAsset de la fuente del texto entre los assets del archivo. */
    readonly fontIndex: (geometry: TextGeometry) => number = () => 0,
    /** Posición del ImageAsset de un asset de imagen del documento entre los assets del archivo. */
    readonly imageIndex: (assetId: string) => number | undefined = () => undefined,
  ) {}

  add(object: RivObject): number {
    this.components.push(object);
    return this.components.length - 1;
  }

  /** Índice del CubicEaseInterpolator o ElasticInterpolator (compartido entre curvas iguales); undefined si no es ninguno. */
  interpolatorFor(interpolation: Interpolation): number | undefined {
    if (interpolation.type !== 'cubic' && interpolation.type !== 'elastic') return undefined;
    const id = interpolation.type === 'cubic' ? `${interpolation.x1},${interpolation.y1},${interpolation.x2},${interpolation.y2}` : `e${interpolation.amplitude},${interpolation.period},${interpolation.easing}`;
    let index = this.interpolators.get(id);
    if (index === undefined) {
      index = this.components.length + this.interpolatorObjects.length;
      this.interpolatorObjects.push(
        interpolation.type === 'cubic'
          ? rivObject('CubicEaseInterpolator', { x1: interpolation.x1, y1: interpolation.y1, x2: interpolation.x2, y2: interpolation.y2 })
          : rivObject('ElasticInterpolator', { easingValue: ELASTIC_EASING[interpolation.easing], amplitude: interpolation.amplitude, period: interpolation.period }),
      );
      this.interpolators.set(id, index);
    }
    return index;
  }

  /** Componentes seguidos de los interpoladores reservados hasta ahora. */
  objects(): RivObject[] {
    return [...this.components, ...this.interpolatorObjects];
  }
}
