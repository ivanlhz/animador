// Tabla de clases y propiedades del .riv. Los datos vienen de defs.generated.ts;
// aquí solo se resuelve la herencia (una propiedad puede venir de un antepasado).
import { RIV_CLASSES } from './defs.generated';

/** Cómo se codifica el valor en el fichero. */
export type RivField = 'uint' | 'int' | 'bool' | 'float' | 'string' | 'color' | 'bytes';

export interface RivClassDef {
  typeKey: number;
  parent: string | null;
  properties: Record<string, { key: number; field: RivField }>;
}

export type RivClassName = keyof typeof RIV_CLASSES;

type OwnProperties<C extends RivClassName> = keyof (typeof RIV_CLASSES)[C]['properties'];
type ParentOf<C extends RivClassName> = (typeof RIV_CLASSES)[C]['parent'];

/** Nombres de propiedad de la clase y de todos sus antepasados. */
export type RivPropertyName<C extends RivClassName> =
  | OwnProperties<C>
  | (ParentOf<C> extends RivClassName ? RivPropertyName<ParentOf<C>> : never);

export interface RivProperty {
  key: number;
  field: RivField;
}

/** Tipo de respaldo de la tabla de contenidos (2 bits): uint/bool 0, string 1, float 2, color 3. */
export function backingType(field: RivField): 0 | 1 | 2 | 3 {
  switch (field) {
    case 'uint':
    case 'int':
    case 'bool':
      return 0;
    case 'string':
    case 'bytes':
      return 1;
    case 'float':
      return 2;
    case 'color':
      return 3;
  }
}

export function classDef(name: RivClassName): RivClassDef {
  return RIV_CLASSES[name] as RivClassDef;
}

export function findProperty(className: RivClassName, property: string): RivProperty {
  for (let name: string | null = className; name; name = classDef(name as RivClassName).parent) {
    const found = classDef(name as RivClassName).properties[property];
    if (found) return found;
  }
  throw new Error(`${className} no tiene la propiedad ${property}`);
}
