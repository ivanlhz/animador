// tiny-inflate 1.0.3 no trae tipos: descomprime deflate crudo en el buffer de destino y lo devuelve.
declare module 'tiny-inflate' {
  export default function inflate(source: Uint8Array, dest: Uint8Array): Uint8Array;
}
