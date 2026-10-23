// Medidas sobre los píxeles de 1x de las escenas de F85 (scripts/riv/raw-fills-strokes.ts). Las usan el spike del runtime
// (scripts/spike-fills-strokes.mjs) y la comprobación del Stage (scripts/check-pinturas-render.mjs): las dos miden igual.
// Medidas sobre los píxeles de 1x.
const near = (a, b, tolerance = 40) => a.every((value, i) => Math.abs(value - b[i]) <= tolerance);
const NAMES = { white: [255, 255, 255], black: [0, 0, 0], red: [224, 32, 32], blue: [32, 64, 224], green: [32, 160, 64], yellow: [224, 208, 32], orange: [224, 128, 32], purple: [128, 32, 192], teal: [32, 176, 176] };
const nameOf = (rgb) => Object.entries(NAMES).find(([, value]) => near(rgb, value, 45))?.[0] ?? `rgb(${rgb})`;

export function reader({ rgba, size: [width, height] }) {
  const data = Buffer.from(rgba, 'base64');
  const at = (x, y) => {
    const i = (Math.round(y) * width + Math.round(x)) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const isInk = (x, y) => {
    const [r, g, b] = at(x, y);
    return r < 110 && g < 110 && b < 110;
  };
  /** Tramos [inicio, fin) de píxeles que cumplen la condición a lo largo de una fila (axis 'x') o una columna ('y'). */
  const runs = (axis, fixed, from, to, test = isInk) => {
    const found = [];
    let start = null;
    for (let t = from; t <= to; t++) {
      const on = axis === 'x' ? test(t, fixed) : test(fixed, t);
      if (on && start === null) start = t;
      if (!on && start !== null) (found.push([start, t]), (start = null));
    }
    if (start !== null) found.push([start, to + 1]);
    return found;
  };
  const count = (test, x0 = 0, y0 = 0, x1 = width, y1 = height) => {
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (test(...at(x, y))) n++;
    return n;
  };
  return { at, isInk, runs, count, width, height };
}

export function measure(name, px) {
  switch (name) {
    case 'orden-pintura':
      return measurePaintOrder(px);
    case 'dash':
      return measureDash(px);
    case 'dash-fill':
      return measureDashFill(px);
    case 'transform-affects-stroke':
      return measureTransform(px);
    case 'clip-fills':
      return measureClip(px);
    case 'trim-por-stroke':
      return measureTrim(px);
    default:
      return {};
  }
}

function measurePaintOrder(px) {
  const centers = [[80, 100], [240, 100], [400, 100], [560, 100], [80, 300], [240, 300], [400, 300], [560, 300]];
  // Rectángulo de 40x30: borde izquierdo en cx-20. Se muestrea el centro, 8 px dentro del borde, 8 px y 20 px fuera.
  return centers.map(([cx, cy], index) => ({
    case: index,
    centro: nameOf(px.at(cx, cy)),
    dentro8: nameOf(px.at(cx - 12, cy)),
    fuera8: nameOf(px.at(cx - 28, cy)),
    fuera20: nameOf(px.at(cx - 40, cy)),
    fuera28: nameOf(px.at(cx - 48, cy)),
  }));
}

function measureDash(px) {
  const cases = [
    ...Array.from({ length: 10 }, () => ({ y: [0] })),
    { y: [-10, 10] }, { y: [-10, 10] }, { y: [0] }, { y: [0] }, { y: [-10, 10] },
  ];
  return cases.map((spec, index) => {
    const centerY = 20 + 50 * index + 25;
    const lines = spec.y.map((dy) => px.runs('x', centerY + dy, 0, 400).map(([a, b]) => [a - 40, b - 40]));
    return { case: index, tramosRelativosAX0: lines };
  });
}

function measureDashFill(px) {
  const dark = (r, g, b) => r < 110 && g < 110 && b < 110;
  const inks = [80, 240, 400].map((cx) => px.count(dark, cx - 60, 30, cx + 60, 170));
  return { pixelesOscurosFillControl: inks[0], pixelesOscurosFillConDash: inks[1], pixelesOscurosFillMasStrokeDash: inks[2], centro: [80, 240, 400].map((cx) => nameOf(px.at(cx, 100))) };
}

function measureTransform(px) {
  const centers = [[110, 100], [310, 100], [510, 100], [710, 100], [110, 270], [310, 270], [510, 270], [710, 270]];
  const scales = [[3, 3], [3, 3], [3, 1], [3, 1], [3, 3], [3, 3], [3, 1], [3, 1]];
  const colored = (x, y) => {
    const [r, g, b] = px.at(x, y);
    return r < 235 || g < 235 || b < 235;
  };
  return centers.map(([cx, cy], index) => {
    const [sx, sy] = scales[index];
    const leftEdge = cx - 20 * sx;
    const topEdge = cy - 15 * sy;
    const left = px.runs('x', cy, leftEdge - 40, leftEdge + 40, colored).map(([a, b]) => ({ de: a - leftEdge, a: b - leftEdge, grosor: b - a }));
    const top = px.runs('y', cx, topEdge - 40, topEdge + 40, colored).map(([a, b]) => ({ de: a - topEdge, a: b - topEdge, grosor: b - a }));
    // Colores a lo largo del borde superior (de izquierda a derecha, 5 muestras) para ver dónde está el degradado.
    const gradientRgb = [-0.9, -0.45, 0, 0.45, 0.9].map((t) => px.at(cx + t * 20 * sx, topEdge).join(','));
    return { case: index, bordeIzquierdo: left, bordeSuperior: top, degradadoRgbBordeSuperior: index >= 4 ? gradientRgb : undefined };
  });
}

function measureClip(px) {
  const centers = [[80, 100], [240, 100], [400, 100], [560, 100], [80, 260], [240, 260], [400, 260], [560, 260], [80, 420], [240, 420], [400, 420], [560, 420]];
  const teal = (r, g, b) => near([r, g, b], NAMES.teal, 45);
  return centers.map(([cx, cy], index) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let n = 0;
    // Píxeles por cuadrante respecto al centro de la fuente: arriba-izquierda, arriba-derecha, abajo-izquierda, abajo-derecha.
    const quadrants = [0, 0, 0, 0];
    for (let y = cy - 60; y < cy + 60; y++)
      for (let x = cx - 70; x < cx + 70; x++)
        if (teal(...px.at(x, y))) {
          n++;
          quadrants[(y >= cy ? 2 : 0) + (x >= cx ? 1 : 0)]++;
          minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
    return { case: index, pixelesTeal: n, cuadrantesTLTRBLBR: quadrants, caja: n ? [minX - cx, minY - cy, maxX - cx, maxY - cy] : null, esperadoSiRectanguloCompleto: 7000 };
  });
}

function measureTrim(px) {
  const centers = [[90, 90], [260, 90], [430, 90], [600, 90]];
  const red = (r, g, b) => near([r, g, b], NAMES.red, 45);
  const blue = (r, g, b) => near([r, g, b], NAMES.blue, 45);
  return centers.map(([cx, cy], index) => ({
    case: index,
    pixelesRojos: px.count(red, cx - 70, cy - 60, cx + 70, cy + 60),
    pixelesAzules: px.count(blue, cx - 70, cy - 60, cx + 70, cy + 60),
  }));
}
