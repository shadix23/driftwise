// Чистые функции без зависимостей (общие для браузера и node-замера).
export const NN_WIDTH = 384; // ширина, на которой модель обучена и замерена

/** RGBA (0..255) -> планарный float32 [1,3,H,W], значения 0..1 */
export function rgbaToChw(rgba: ArrayLike<number>, w: number, h: number): Float32Array {
  const n = w * h, out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    out[i] = rgba[i * 4] / 255;
    out[n + i] = rgba[i * 4 + 1] / 255;
    out[2 * n + i] = rgba[i * 4 + 2] / 255;
  }
  return out;
}

/** логиты -> бинарная маска (1 = сорняк) по порогу вероятности */
export function logitsToMask(logits: ArrayLike<number>, threshold: number): Uint8Array {
  const m = new Uint8Array(logits.length), t = Math.log(threshold / (1 - threshold));
  for (let i = 0; i < m.length; i++) m[i] = logits[i] > t ? 1 : 0;
  return m;
}
