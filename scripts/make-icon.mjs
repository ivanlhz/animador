// Genera build/icon.png (1024x1024) para electron-builder, que de él saca el .ico y el .icns. Se dibuja aquí con
// distancias firmadas (cuadrado redondeado azul, triángulo de play y una key en rombo) y se codifica a PNG con zlib:
// sin dependencias y sin binarios versionados (build/icon.png está en .gitignore). Determinista.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const SIZE = 1024;
const SAMPLES = 3;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'build', 'icon.png');

const lerp = (a, b, t) => a + (b - a) * t;
const hex = (value) => [(value >> 16) & 255, (value >> 8) & 255, value & 255];
const TOP = hex(0x3b82f6);
const BOTTOM = hex(0x1d4ed8);

function sdRoundedBox(px, py, half, radius) {
  const qx = Math.abs(px) - half + radius;
  const qy = Math.abs(py) - half + radius;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

/** Distancia firmada a un triángulo (Iñigo Quilez). */
function sdTriangle(px, py, [a, b, c]) {
  const edges = [[b[0] - a[0], b[1] - a[1], a], [c[0] - b[0], c[1] - b[1], b], [a[0] - c[0], a[1] - c[1], c]];
  let minDist = Infinity;
  for (const [ex, ey, p0] of edges) {
    const wx = px - p0[0];
    const wy = py - p0[1];
    const t = Math.min(Math.max((wx * ex + wy * ey) / (ex * ex + ey * ey), 0), 1);
    minDist = Math.min(minDist, Math.hypot(wx - ex * t, wy - ey * t));
  }
  const cross = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
  const s1 = cross(a, b, [px, py]) >= 0;
  const s2 = cross(b, c, [px, py]) >= 0;
  const s3 = cross(c, a, [px, py]) >= 0;
  const inside = (s1 && s2 && s3) || (!s1 && !s2 && !s3);
  return inside ? -minDist : minDist;
}

const PLAY = [[-150, -230], [-150, 230], [250, 0]];

/** Color RGBA de un punto (coordenadas con el origen en el centro del icono) o null fuera del cuadrado. */
function shade(x, y) {
  if (sdRoundedBox(x, y, 464, 225) > 0) return null;
  const t = (y + 512) / SIZE;
  let color = [lerp(TOP[0], BOTTOM[0], t), lerp(TOP[1], BOTTOM[1], t), lerp(TOP[2], BOTTOM[2], t)];
  const play = sdTriangle(x, y, PLAY) - 44;
  const diamond = (Math.abs(x + 235) + Math.abs(y - 270)) / Math.SQRT2 - 52;
  if (play < 0 || diamond < 0) color = [255, 255, 255];
  return color;
}

const pixels = Buffer.alloc(SIZE * SIZE * 4);
for (let j = 0; j < SIZE; j++) {
  for (let i = 0; i < SIZE; i++) {
    let r = 0, g = 0, b = 0, covered = 0;
    for (let sj = 0; sj < SAMPLES; sj++) {
      for (let si = 0; si < SAMPLES; si++) {
        const c = shade(i + (si + 0.5) / SAMPLES - SIZE / 2, j + (sj + 0.5) / SAMPLES - SIZE / 2);
        if (c) { r += c[0]; g += c[1]; b += c[2]; covered++; }
      }
    }
    const o = (j * SIZE + i) * 4;
    if (covered) {
      pixels[o] = Math.round(r / covered);
      pixels[o + 1] = Math.round(g / covered);
      pixels[o + 2] = Math.round(b / covered);
      pixels[o + 3] = Math.round((covered / (SAMPLES * SAMPLES)) * 255);
    }
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buffer) => {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};

const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header.set([8, 6, 0, 0, 0], 8);
const rows = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let j = 0; j < SIZE; j++) pixels.copy(rows, j * (SIZE * 4 + 1) + 1, j * SIZE * 4, (j + 1) * SIZE * 4);
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, png);
console.log(`build/icon.png escrito (${png.length} bytes)`);
