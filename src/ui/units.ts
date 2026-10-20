// La escala se guarda como factor (1 = tamaño original) y se muestra como porcentaje (100 %).
const PRECISION = 1e6;

export const scaleToPercent = (factor: number): number => Math.round(factor * 100 * PRECISION) / PRECISION;

export const percentToScale = (percent: number): number => Math.round((percent / 100) * PRECISION) / PRECISION;
