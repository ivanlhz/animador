// PNG sintéticos para tests y checks: se generan en el momento (no hay capturas ni imágenes versionadas).
// Sin dependencias: el flujo zlib va con bloques sin comprimir (stored), que cualquier decodificador de PNG admite.

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** zlib sin compresión: cabecera, bloques stored de hasta 65535 bytes y Adler-32. */
function zlibStored(data: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(data.length / 65535));
  const out = new Uint8Array(2 + data.length + blocks * 5 + 4);
  out.set([0x78, 0x01]);
  let offset = 2;
  for (let b = 0; b < blocks; b++) {
    const slice = data.subarray(b * 65535, (b + 1) * 65535);
    const last = b === blocks - 1;
    out.set([last ? 1 : 0, slice.length & 255, slice.length >>> 8, ~slice.length & 255, (~slice.length >>> 8) & 255], offset);
    out.set(slice, offset + 5);
    offset += 5 + slice.length;
  }
  let a = 1;
  let c = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    c = (c + a) % 65521;
  }
  new DataView(out.buffer).setUint32(offset, ((c << 16) | a) >>> 0);
  return out;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export type Pixel = [number, number, number, number];

/** PNG RGBA de 8 bits (color tipo 6, sin entrelazado) con el píxel que devuelve paint(x, y). */
export function makePng(width: number, height: number, paint: (x: number, y: number) => Pixel): Uint8Array {
  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) raw.set(paint(x, y), y * (width * 4 + 1) + 1 + x * 4);
  }
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', zlibStored(raw)), chunk('IEND', new Uint8Array())];
  const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

/**
 * Figura de prueba con transparencia: un círculo opaco rojo, un anillo azul semitransparente alrededor y una
 * banda verde con alfa creciente a la derecha. Todo lo demás es transparente, y los bordes del círculo tienen
 * alfa parcial (antialiasing), que es lo que más cuesta de comparar entre dos renderizadores.
 */
export function makeTestPng(width = 48, height = 40): Uint8Array {
  const cx = width * 0.4;
  const cy = height / 2;
  const radius = height * 0.3;
  return makePng(width, height, (x, y) => {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d < radius - 0.5) return [230, 40, 40, 255];
    if (d < radius + 0.5) return [230, 40, 40, Math.round(255 * (radius + 0.5 - d))];
    if (d < radius + 4) return [30, 90, 230, 140];
    if (x >= width - 10 && y >= 6 && y < height - 6) return [20, 170, 80, Math.round((255 * (x - (width - 10) + 1)) / 10)];
    return [0, 0, 0, 0];
  });
}
