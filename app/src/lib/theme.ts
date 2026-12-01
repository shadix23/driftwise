// Цвета для canvas берутся из CSS-переменных index.css: смена палитры = одна правка в index.css.
let probe: CanvasRenderingContext2D | null = null;

/** [r, g, b] цвета из CSS-переменной, например themeRgb('--color-wind') */
export function themeRgb(name: string, fallback: [number, number, number] = [128, 128, 128]): [number, number, number] {
  if (typeof document === 'undefined') return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!raw) return fallback;
  probe ??= document.createElement('canvas').getContext('2d');
  if (!probe) return fallback;
  probe.fillStyle = '#000';
  probe.fillStyle = raw;
  const v = String(probe.fillStyle);
  if (v.startsWith('#') && v.length === 7) return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
  const m = v.match(/[\d.]+/g);
  return m && m.length >= 3 ? [Number(m[0]), Number(m[1]), Number(m[2])] : fallback;
}

export const rgba = (c: [number, number, number], a: number) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
