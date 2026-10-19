// Parser del atributo d de SVG a trazados bézier cúbicos (tangentes relativas).
import type { BezierPath, Vec2 } from '../model/types';

interface Builder {
  vertices: Vec2[];
  inTangents: Vec2[];
  outTangents: Vec2[];
}

const newBuilder = (start: Vec2): Builder => ({ vertices: [start], inTangents: [[0, 0]], outTangents: [[0, 0]] });

function cubicTo(builder: Builder, c1: Vec2, c2: Vec2, end: Vec2): void {
  const last = builder.vertices.length - 1;
  const from = builder.vertices[last];
  builder.outTangents[last] = [c1[0] - from[0], c1[1] - from[1]];
  builder.vertices.push(end);
  builder.inTangents.push([c2[0] - end[0], c2[1] - end[1]]);
  builder.outTangents.push([0, 0]);
}

function close(builder: Builder): BezierPath {
  const { vertices, inTangents, outTangents } = builder;
  const last = vertices.length - 1;
  const first = vertices[0];
  // Si el último vértice coincide con el primero, se funden: el cierre no añade segmento.
  if (last > 0 && Math.abs(vertices[last][0] - first[0]) < 1e-6 && Math.abs(vertices[last][1] - first[1]) < 1e-6) {
    inTangents[0] = inTangents[last];
    vertices.pop();
    inTangents.pop();
    outTangents.pop();
  }
  return { vertices, inTangents, outTangents, closed: true };
}

/** Arco elíptico SVG a cúbicas (algoritmo de la especificación SVG, apéndice F.6). */
function arcToCubics(from: Vec2, rxIn: number, ryIn: number, angleDeg: number, largeArc: boolean, sweep: boolean, to: Vec2): [Vec2, Vec2, Vec2][] {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) return [[from, to, to]];
  const phi = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (from[0] - to[0]) / 2;
  const dy = (from[1] - to[1]) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const numerator = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const denominator = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let factor = Math.sqrt(Math.max(0, numerator / denominator));
  if (largeArc === sweep) factor = -factor;
  const cxp = (factor * rx * y1p) / ry;
  const cyp = (-factor * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (from[0] + to[0]) / 2;
  const cy = sin * cxp + cos * cyp + (from[1] + to[1]) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const sign = ux * vy - uy * vx < 0 ? -1 : 1;
    const dot = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
    return sign * Math.acos(Math.max(-1, Math.min(1, dot)));
  };
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let delta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;

  const segments = Math.ceil(Math.abs(delta) / (Math.PI / 2));
  const step = delta / segments;
  const k = (4 / 3) * Math.tan(step / 4);
  const point = (t: number): Vec2 => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
  const derivative = (t: number): Vec2 => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
  const result: [Vec2, Vec2, Vec2][] = [];
  for (let i = 0; i < segments; i++) {
    const t1 = theta1 + i * step;
    const t2 = t1 + step;
    const p1 = point(t1);
    const p2 = i === segments - 1 ? to : point(t2);
    const d1 = derivative(t1);
    const d2 = derivative(t2);
    result.push([
      [p1[0] + k * d1[0], p1[1] + k * d1[1]],
      [p2[0] - k * d2[0], p2[1] - k * d2[1]],
      p2,
    ]);
  }
  return result;
}

const ARG_COUNTS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

function tokenize(d: string): (string | number)[] {
  const tokens: (string | number)[] = [];
  const pattern = /([MLHVCSQTAZmlhvcsqtaz])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(d))) tokens.push(match[1] ?? Number(match[2]));
  return tokens;
}

export function parsePathData(d: string): BezierPath[] {
  const tokens = tokenize(d);
  const paths: BezierPath[] = [];
  let builder: Builder | null = null;
  let current: Vec2 = [0, 0];
  let subpathStart: Vec2 = [0, 0];
  let lastControl: Vec2 | null = null;
  let lastQuadControl: Vec2 | null = null;
  let command = '';
  let i = 0;

  const flushOpen = () => {
    if (builder && builder.vertices.length > 1) paths.push({ ...builder, closed: false });
    builder = null;
  };
  const ensureBuilder = () => {
    if (!builder) builder = newBuilder(current);
    return builder;
  };
  const lineTo = (end: Vec2) => {
    cubicTo(ensureBuilder(), current, end, end);
    current = end;
  };

  while (i < tokens.length) {
    if (typeof tokens[i] === 'string') command = tokens[i++] as string;
    else if (!command) break;
    const upper = command.toUpperCase();
    const relative = command !== upper;
    const count = ARG_COUNTS[upper];
    if (count === undefined) break;
    const args = tokens.slice(i, i + count) as number[];
    if (args.length < count || args.some((a) => typeof a !== 'number')) {
      if (upper !== 'Z') break;
    }
    i += count;
    const abs = (x: number, y: number): Vec2 => (relative ? [current[0] + x, current[1] + y] : [x, y]);

    switch (upper) {
      case 'M': {
        flushOpen();
        current = abs(args[0], args[1]);
        subpathStart = current;
        builder = newBuilder(current);
        // Pares extra tras M son L implícitas.
        command = relative ? 'l' : 'L';
        lastControl = lastQuadControl = null;
        continue;
      }
      case 'L':
        lineTo(abs(args[0], args[1]));
        lastControl = lastQuadControl = null;
        break;
      case 'H':
        lineTo([relative ? current[0] + args[0] : args[0], current[1]]);
        lastControl = lastQuadControl = null;
        break;
      case 'V':
        lineTo([current[0], relative ? current[1] + args[0] : args[0]]);
        lastControl = lastQuadControl = null;
        break;
      case 'C': {
        const c1 = abs(args[0], args[1]);
        const c2 = abs(args[2], args[3]);
        const end = abs(args[4], args[5]);
        cubicTo(ensureBuilder(), c1, c2, end);
        current = end;
        lastControl = c2;
        lastQuadControl = null;
        break;
      }
      case 'S': {
        const c1: Vec2 = lastControl ? [2 * current[0] - lastControl[0], 2 * current[1] - lastControl[1]] : current;
        const c2 = abs(args[0], args[1]);
        const end = abs(args[2], args[3]);
        cubicTo(ensureBuilder(), c1, c2, end);
        current = end;
        lastControl = c2;
        lastQuadControl = null;
        break;
      }
      case 'Q':
      case 'T': {
        const control: Vec2 =
          upper === 'Q' ? abs(args[0], args[1]) : lastQuadControl ? [2 * current[0] - lastQuadControl[0], 2 * current[1] - lastQuadControl[1]] : current;
        const end = upper === 'Q' ? abs(args[2], args[3]) : abs(args[0], args[1]);
        const c1: Vec2 = [current[0] + (2 / 3) * (control[0] - current[0]), current[1] + (2 / 3) * (control[1] - current[1])];
        const c2: Vec2 = [end[0] + (2 / 3) * (control[0] - end[0]), end[1] + (2 / 3) * (control[1] - end[1])];
        cubicTo(ensureBuilder(), c1, c2, end);
        current = end;
        lastQuadControl = control;
        lastControl = null;
        break;
      }
      case 'A': {
        const end = abs(args[5], args[6]);
        for (const [c1, c2, point] of arcToCubics(current, args[0], args[1], args[2], args[3] !== 0, args[4] !== 0, end)) {
          cubicTo(ensureBuilder(), c1, c2, point);
        }
        current = end;
        lastControl = lastQuadControl = null;
        break;
      }
      case 'Z': {
        if (builder) {
          const b: Builder = builder;
          if (b.vertices.length > 1) paths.push(close(b));
        }
        builder = null;
        current = subpathStart;
        lastControl = lastQuadControl = null;
        break;
      }
    }
  }
  flushOpen();
  return paths;
}
