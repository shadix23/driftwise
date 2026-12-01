// Данные 3D-режима приложения: перевод координат снимка в сцену, маршруты дрона, риск ульев, текстуры поля.
// Всё строится из результата текущего анализа (vision, plan, zones), без демо-констант лендинга.
import * as THREE from 'three';
import type { Plan, Scene, VisionResult, Zone } from '../engine/types';
import { L } from '../engine/vision';
import { PROT } from '../engine/optimize';
import { themeRgb } from '../lib/theme';

/** Ширина поля в единицах сцены (как у лендинга, чтобы рельеф и шейдеры пчёл совпадали). */
export const TW = 16;

export type Frame = {
  W: number;
  H: number;
  widthM: number;
  heightM: number;
  /** единиц сцены на метр по горизонтали */
  uPerM: number;
  /** вертикальное преувеличение: высота выпуска 2-4 м иначе не видна на поле в 400 м */
  V: number;
};

export function frameOf(scene: Scene): Frame {
  const W = TW;
  const H = (TW * scene.heightM) / scene.widthM;
  const uPerM = TW / scene.widthM;
  const V = Math.min(14, Math.max(1, 1.25 / (Math.max(1, scene.releaseH) * uPerM)));
  return { W, H, widthM: scene.widthM, heightM: scene.heightM, uPerM, V };
}

/** нормированные координаты снимка (0..1, y вниз) в плоскость сцены */
export const uvToWorld = (f: Frame, u: number, v: number): [number, number] => [(u - 0.5) * f.W, (v - 0.5) * f.H];
export const mToWorld = (f: Frame, xm: number, ym: number): [number, number] => [(xm / f.widthM - 0.5) * f.W, (ym / f.heightM - 0.5) * f.H];
export const worldToUv = (f: Frame, x: number, z: number) => ({ x: x / f.W + 0.5, y: z / f.H + 0.5 });

/** THREE.Color из CSS-переменной (палитра в index.css) */
export function themeColor(name: string, fallback: [number, number, number] = [128, 128, 128]) {
  const [r, g, b] = themeRgb(name, fallback);
  return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
}

/**
 * Змейка сплошной обработки по маске обрабатываемых клеток: проходы через несколько рядов,
 * от крайней левой до крайней правой клетки ряда. Возвращает ломаную в нормированных координатах.
 */
export function blanketPath(mask: Uint8Array | null, cols: number, rows: number): { x: number; y: number }[] {
  if (!mask) return [];
  const swath = Math.max(2, Math.round(rows / 9));
  const out: { x: number; y: number }[] = [];
  let flip = false;
  for (let r0 = 0; r0 < rows; r0 += swath) {
    let mn = cols;
    let mx = -1;
    for (let r = r0; r < Math.min(rows, r0 + swath); r++)
      for (let c = 0; c < cols; c++)
        if (mask[r * cols + c]) {
          mn = Math.min(mn, c);
          mx = Math.max(mx, c);
        }
    if (mx < 0) continue;
    const y = (Math.min(rows, r0 + swath / 2) + 0.0) / rows;
    const a = { x: (mn + 0.5) / cols, y };
    const b = { x: (mx + 0.5) / cols, y };
    if (flip) out.push(b, a);
    else out.push(a, b);
    flip = !flip;
  }
  return out;
}

/** Ломаная с накопленной длиной: позиция по доле пути 0..1 */
export function polyline(pts: { x: number; y: number }[]) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = cum[cum.length - 1] || 1;
  return {
    total,
    at(s: number) {
      if (pts.length === 0) return { x: 0.5, y: 0.5 };
      if (pts.length === 1) return pts[0];
      const d = Math.min(1, Math.max(0, s)) * total;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < d) i++;
      const k = (d - cum[i - 1]) / Math.max(1e-9, cum[i] - cum[i - 1]);
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k };
    },
  };
}

/** Сколько препарата легло в буфер каждого улья при выбранном режиме (как на 2D-карте). */
export function hiveLoads(vision: VisionResult | null, dep: Float32Array | null, zones: Zone[], scene: Scene, bufM: number) {
  const out: Record<string, number> = {};
  if (!vision || !dep) return out;
  const { cols, rows } = vision.grid;
  for (const z of zones) {
    if (z.kind !== 'hive' || !z.center) continue;
    let s = 0;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const dx = ((c + 0.5) / cols - z.center.x) * scene.widthM;
        const dy = ((r + 0.5) / rows - z.center.y) * scene.heightM;
        if (Math.hypot(dx, dy) < bufM) s += dep[r * cols + c];
      }
    out[z.id] = s;
  }
  return out;
}

type RGBA = [number, number, number, number];
function maskColors(): Record<number, RGBA> {
  const t = (n: string, a: number) => [...themeRgb(n), a] as RGBA;
  return {
    [L.soil]: [0, 0, 0, 0],
    // «Две краски»: культура без заливки, очаги белым, остальное серым
    [L.veg]: [0, 0, 0, 0],
    [L.rust]: t('--color-ink', 170),
    [L.necrosis]: t('--color-necrosis', 190),
    [L.mildew]: t('--color-mildew', 150),
    [L.weed]: t('--color-weed', 150),
    [L.flower]: t('--color-pollen', 80),
    [L.water]: t('--color-water', 120),
  };
}

/**
 * Текстура поля: снимок (после анализа приглушён, как на 2D-карте), маска классов, зоны и автонайденное цветение.
 * Рисуется в переданный canvas, чтобы CanvasTexture переиспользовалась.
 */
export function paintField(
  c: HTMLCanvasElement,
  img: HTMLImageElement | null,
  vision: VisionResult | null,
  zones: Zone[],
  plan: Plan | null,
  showMask: boolean,
) {
  const ctx = c.getContext('2d')!;
  const { width: w, height: h } = c;
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  const night = themeRgb('--color-night-2', [10, 10, 10]);
  ctx.fillStyle = `rgb(${night.join(',')})`;
  ctx.fillRect(0, 0, w, h);
  if (img) ctx.drawImage(img, 0, 0, w, h);
  if (vision) {
    // приглушить снимок, чтобы маска и облако читались
    ctx.globalCompositeOperation = 'saturation';
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = 'hsl(0, 0%, 50%)';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = `rgb(${themeRgb('--color-bg', [0, 4, 18]).join(',')})`;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    if (showMask) {
      const m = document.createElement('canvas');
      m.width = vision.w;
      m.height = vision.h;
      const mc = m.getContext('2d')!;
      const im = mc.createImageData(vision.w, vision.h);
      const MASK = maskColors();
      for (let i = 0; i < vision.labels.length; i++) {
        const col = MASK[vision.labels[i]];
        im.data.set(col, i * 4);
      }
      mc.putImageData(im, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(m, 0, 0, w, h);
    }
    const prot = plan?.protectedMask;
    if (prot) {
      const { cols, rows } = vision.grid;
      const p = themeRgb('--color-pollen');
      ctx.fillStyle = `rgba(${p.join(',')}, 0.12)`;
      prot.forEach((v, k) => v === PROT.flower && ctx.fillRect(((k % cols) / cols) * w, (Math.floor(k / cols) / rows) * h, w / cols + 1, h / rows + 1));
    }
  }
  // зоны: вода, цветение, жильё
  for (const z of zones) {
    if (!z.poly || z.kind === 'hive') continue;
    const name = z.kind === 'water' ? '--color-water' : z.kind === 'flower' ? '--color-pollen' : '--color-ink-2';
    const col = themeRgb(name);
    ctx.beginPath();
    z.poly.forEach((q, i) => (i ? ctx.lineTo(q.x * w, q.y * h) : ctx.moveTo(q.x * w, q.y * h)));
    ctx.closePath();
    ctx.fillStyle = `rgba(${col.join(',')}, 0.16)`;
    ctx.fill();
    ctx.setLineDash([w / 120, w / 160]);
    ctx.lineWidth = Math.max(2, w / 500);
    ctx.strokeStyle = `rgba(${col.join(',')}, 0.9)`;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** Карта осевшего препарата: сетка движка, растянутая со сглаживанием. Облако красится исходом:
 *  на очаге (target) зелёная заливка, мимо коралловая штриховка поверх слабой заливки. Без target всё коралловое. */
export function paintDeposit(c: HTMLCanvasElement, dep: Float32Array | null, cols: number, rows: number, strong: boolean, target?: Uint8Array | null) {
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);
  if (!dep) return;
  let mx = 0;
  for (let k = 0; k < dep.length; k++) mx = Math.max(mx, dep[k]);
  const ref = Math.max(mx, 0.6);
  const cap = strong ? 190 : 105;
  const layer = (hit: boolean) => {
    const small = document.createElement('canvas');
    small.width = cols;
    small.height = rows;
    const sc = small.getContext('2d')!;
    const im = sc.createImageData(cols, rows);
    const rgb = themeRgb(hit ? '--color-leaf' : '--color-plume');
    for (let k = 0; k < dep.length; k++) {
      if (!!(target && target[k]) !== hit) continue;
      const a = Math.sqrt(Math.min(1, dep[k] / ref));
      im.data[k * 4] = rgb[0];
      im.data[k * 4 + 1] = rgb[1];
      im.data[k * 4 + 2] = rgb[2];
      im.data[k * 4 + 3] = Math.round(a * cap);
    }
    sc.putImageData(im, 0, 0);
    return small;
  };
  const W = c.width, H = c.height;
  const blur = `blur(${Math.round(W / cols / 2)}px)`;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const miss = layer(false);
  ctx.filter = blur;
  ctx.globalAlpha = 0.45;
  ctx.drawImage(miss, 0, 0, W, H);
  // штриховка «мимо»
  const hc = document.createElement('canvas');
  hc.width = W;
  hc.height = H;
  const hg = hc.getContext('2d')!;
  hg.filter = blur;
  hg.drawImage(miss, 0, 0, W, H);
  hg.filter = 'none';
  hg.globalCompositeOperation = 'source-in';
  hg.strokeStyle = `rgb(${themeRgb('--color-plume').join(',')})`;
  hg.lineWidth = Math.max(1.5, W / 340);
  hg.beginPath();
  for (let x = -H; x < W; x += Math.max(5, W / 90)) {
    hg.moveTo(x, H);
    hg.lineTo(x + H, 0);
  }
  hg.stroke();
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  ctx.drawImage(hc, 0, 0);
  if (target) {
    ctx.filter = blur;
    ctx.drawImage(layer(true), 0, 0, W, H);
  }
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
}

/** Цвета снимка по сетке: из них красятся инстансы посева. */
export function samplePhoto(img: HTMLImageElement | null, cols: number, rows: number): Uint8ClampedArray | null {
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = cols;
  c.height = rows;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, cols, rows);
  try {
    return ctx.getImageData(0, 0, cols, rows).data;
  } catch {
    return null;
  }
}

/** Слабое устройство: телефон, мало ядер или памяти. */
export function lowPower() {
  if (typeof window === 'undefined') return true;
  const nav = navigator as Navigator & { deviceMemory?: number };
  return window.matchMedia('(max-width: 900px), (pointer: coarse)').matches || (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
}
