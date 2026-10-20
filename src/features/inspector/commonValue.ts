/** Valor común de varios elementos: el valor si todos coinciden (con tolerancia en los números) o `mixed`. */
export interface Common<T> {
  value: T;
  mixed: boolean;
}

const EPSILON = 1e-6;

const same = <T>(a: T, b: T): boolean => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= EPSILON : JSON.stringify(a) === JSON.stringify(b));

/** Con la lista vacía no hay valor: no se llama. En `mixed` el `value` es el del primero (sirve de base para flechas y de muestra). */
export function commonValue<T>(values: readonly T[]): Common<T> {
  const [first, ...rest] = values;
  return { value: first, mixed: rest.some((v) => !same(first, v)) };
}
