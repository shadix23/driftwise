// Зрение DriftWise: работает в браузере на любом снимке, без сети.
// 1) индекс зелени ExG (2g-r-b) на нормированных каналах;
// 2) порог Оцу по ExG = маска растительности (сегментация); порог зажат в 0,03-0,14, на демо-снимках упирается в 0,14;
// 3) правила в HSV для стресса: хлороз и ржавчина, некроз, цветы, вода (класс «мучнистая роса» объявлен, но не детектируется);
// 4) сорняки: растительность темнее и насыщеннее средней культуры;
// 5) плотностной фильтр (интегральное изображение) + связные компоненты = детекция очагов с рамками.
import type { DetClass, Detection, Grid, VisionProfile, VisionResult } from './types';

export const L = { soil: 0, veg: 1, rust: 2, necrosis: 3, mildew: 4, weed: 5, flower: 6, water: 7 } as const;

export const WORK_W = 384;

function rgb2hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d > 1e-6) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, mx > 0 ? d / mx : 0, mx];
}

function otsu(values: Float32Array, lo: number, hi: number, bins = 128): number {
  const hist = new Float64Array(bins);
  const span = hi - lo;
  for (let i = 0; i < values.length; i++) {
    const k = Math.min(bins - 1, Math.max(0, Math.floor(((values[i] - lo) / span) * bins)));
    hist[k]++;
  }
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < bins; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let thr = 0;
  for (let i = 0; i < bins; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = i;
    }
  }
  return lo + ((thr + 0.5) / bins) * span;
}

/** плотность маски в окне (2r+1)^2 через интегральное изображение */
function density(mask: Uint8Array, w: number, h: number, r: number): Float32Array {
  const S = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += mask[y * w + x];
      S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const s = S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0];
      out[y * w + x] = s / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

type Comp = { n: number; x0: number; y0: number; x1: number; y1: number; sx: number; sy: number; dens: number };

function components(mask: Uint8Array, dens: Float32Array, w: number, h: number): Comp[] {
  const seen = new Uint8Array(w * h);
  const out: Comp[] = [];
  const stack = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    let sp = 0;
    stack[sp++] = i;
    seen[i] = 1;
    const c: Comp = { n: 0, x0: w, y0: h, x1: 0, y1: 0, sx: 0, sy: 0, dens: 0 };
    while (sp) {
      const p = stack[--sp];
      const x = p % w;
      const y = (p - x) / w;
      c.n++;
      c.sx += x;
      c.sy += y;
      c.dens += dens[p];
      if (x < c.x0) c.x0 = x;
      if (y < c.y0) c.y0 = y;
      if (x > c.x1) c.x1 = x;
      if (y > c.y1) c.y1 = y;
      const nb = [p - 1, p + 1, p - w, p + w];
      for (let k = 0; k < 4; k++) {
        const q = nb[k];
        if (q < 0 || q >= w * h || seen[q] || !mask[q]) continue;
        if ((k === 0 && x === 0) || (k === 1 && x === w - 1)) continue;
        seen[q] = 1;
        stack[sp++] = q;
      }
    }
    out.push(c);
  }
  return out;
}

export function analyze(
  img: ImageData,
  profile: VisionProfile,
  sizeM: { w: number; h: number },
  cols = 48,
  marked: { kind: 'flower' | 'water' | 'house'; poly: { x: number; y: number }[] }[] = [],
): VisionResult {
  const t0 = performance.now();
  const { width: w, height: h, data } = img;
  const N = w * h;
  const exg = new Float32Array(N);
  const H = new Float32Array(N);
  const S = new Float32Array(N);
  const V = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const r = data[i * 4] / 255;
    const g = data[i * 4 + 1] / 255;
    const b = data[i * 4 + 2] / 255;
    const s = r + g + b + 1e-6;
    exg[i] = (2 * g - r - b) / s;
    const [hh, ss, vv] = rgb2hsv(r, g, b);
    H[i] = hh;
    S[i] = ss;
    V[i] = vv;
  }
  const thr = Math.min(0.14, Math.max(0.03, otsu(exg, -0.4, 0.8)));

  // сырые маски
  const raw = { veg: new Uint8Array(N), stress: new Uint8Array(N), necro: new Uint8Array(N), flower: new Uint8Array(N), water: new Uint8Array(N), dark: new Uint8Array(N) };
  let vegN = 0;
  let mS = 0;
  let mE = 0;
  for (let i = 0; i < N; i++) {
    const hh = H[i];
    const ss = S[i];
    const vv = V[i];
    const isVeg = exg[i] > thr;
    const yellowFlower = !profile.cropInBloom && hh >= 47 && hh <= 64 && ss > 0.55 && vv > 0.72;
    const pinkFlower = (hh >= 265 || hh <= 8) && ss > 0.14 && ss < 0.6 && vv > 0.55;
    const whiteFlower = profile.whiteIs === 'flower' && ss < 0.13 && vv > 0.8;
    if (yellowFlower || pinkFlower || whiteFlower) raw.flower[i] = 1;
    else if (hh >= 170 && hh <= 235 && ss > 0.12 && vv < 0.75) raw.water[i] = 1;
    else if (hh >= 22 && hh <= 54 && ss > 0.36 && vv > 0.32 && vv < 0.82 && exg[i] < thr + 0.06) {
      // бурое (тёплый тон, тёмное) - отмершая ткань; жёлтое и светлое - хлороз и ржавчина
      if (hh < 44 && vv < 0.56 && ss < 0.6) raw.necro[i] = 1;
      else raw.stress[i] = 1;
    }
    else if (hh >= 8 && hh <= 40 && ss > 0.18 && ss < 0.7 && vv > 0.12 && vv < 0.55 && !isVeg) raw.necro[i] = 1;
    if (isVeg) {
      raw.veg[i] = 1;
      vegN++;
      mS += ss;
      mE += exg[i];
    }
  }
  mS /= Math.max(1, vegN);
  mE /= Math.max(1, vegN);
  // сорняк: зелень заметно сочнее культуры (ExG выше среднего по посеву) и насыщеннее
  for (let i = 0; i < N; i++) {
    if (raw.veg[i] && exg[i] > mE + 0.08 && S[i] > mS + 0.04) raw.dark[i] = 1;
  }

  const r = Math.max(3, Math.round(w / 64));
  const dStress = density(raw.stress, w, h, r);
  const dNecro = density(raw.necro, w, h, r);
  const dWeed = density(raw.dark, w, h, r + 2);
  const dFlower = density(raw.flower, w, h, r);
  const dWater = density(raw.water, w, h, r);

  // зоны, размеченные агрономом (вода, цветущая полоса, жильё), не считаются посевом
  const markedM = new Uint8Array(N);
  for (const z of marked) {
    const xs = z.poly.map((q) => q.x * w);
    const ys = z.poly.map((q) => q.y * h);
    const x0 = Math.max(0, Math.floor(Math.min(...xs)));
    const x1 = Math.min(w - 1, Math.ceil(Math.max(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const y1 = Math.min(h - 1, Math.ceil(Math.max(...ys)));
    const code = z.kind === 'water' ? 2 : z.kind === 'flower' ? 1 : 3;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        let inside = false;
        for (let a = 0, b = xs.length - 1; a < xs.length; b = a++) {
          if (ys[a] > y !== ys[b] > y && x < ((xs[b] - xs[a]) * (y - ys[a])) / (ys[b] - ys[a] + 1e-9) + xs[a]) inside = !inside;
        }
        if (inside) markedM[y * w + x] = code;
      }
  }
  const labels = new Uint8Array(N);
  const focus = new Uint8Array(N);
  const weedM = new Uint8Array(N);
  const fusedDens = new Float32Array(N);
  let flowerN = 0;
  for (let i = 0; i < N; i++) {
    let lab: number = raw.veg[i] ? L.veg : L.soil;
    if (markedM[i]) {
      labels[i] = markedM[i] === 2 ? L.water : markedM[i] === 1 ? L.flower : L.soil;
      if (labels[i] === L.flower) flowerN++;
      continue;
    }
    const ds = dStress[i] + dNecro[i];
    if (dWater[i] > 0.55) lab = L.water;
    else if (dFlower[i] > 0.32) lab = L.flower;
    else if (ds > 0.34) {
      lab = dNecro[i] > dStress[i] ? L.necrosis : L.rust;
      focus[i] = 1;
      fusedDens[i] = ds;
    } else if (dWeed[i] > 0.45) {
      lab = L.weed;
      weedM[i] = 1;
      fusedDens[i] = dWeed[i];
    }
    if (lab === L.flower) flowerN++;
    labels[i] = lab;
  }

  // детекция: связные компоненты очагов и сорняков
  const mpp = sizeM.w / w;
  const minPx = N * 0.0012;
  const dets: Detection[] = [];
  const pushComps = (mask: Uint8Array, kind: 'focus' | 'weed') => {
    for (const c of components(mask, fusedDens, w, h)) {
      if (c.n < minPx) continue;
      const bw = c.x1 - c.x0 + 1;
      const bh = c.y1 - c.y0 + 1;
      if (c.x0 <= 1 || c.y0 <= 1 || c.x1 >= w - 2 || c.y1 >= h - 2) continue;
      if (Math.max(bw / bh, bh / bw) > 4) continue;
      let nec = 0;
      let rus = 0;
      for (let y = c.y0; y <= c.y1; y++)
        for (let x = c.x0; x <= c.x1; x++) {
          const l = labels[y * w + x];
          if (l === L.necrosis) nec++;
          else if (l === L.rust) rus++;
        }
      const cls: DetClass = kind === 'weed' ? 'weed' : nec > rus * 1.2 ? 'necrosis' : 'rust';
      const sev = Math.min(1, c.dens / c.n);
      dets.push({
        id: '',
        cls,
        box: { x: c.x0 / w, y: c.y0 / h, w: (c.x1 - c.x0 + 1) / w, h: (c.y1 - c.y0 + 1) / h },
        centroid: { x: c.sx / c.n / w, y: c.sy / c.n / h },
        areaM2: c.n * mpp * mpp,
        severity: sev,
        conf: Math.min(0.97, 0.55 + sev * 0.45 + Math.min(0.1, c.n / N)),
      });
    }
  };
  pushComps(focus, 'focus');
  pushComps(weedM, 'weed');
  dets.sort((a, b) => b.areaM2 - a.areaM2);
  dets.forEach((d, i) => (d.id = `F${i + 1}`));

  // принятые очаги: пиксели вне их рамок возвращаем в класс «растения»
  const acc = new Uint8Array(N);
  for (const d of dets) {
    const x0 = Math.floor(d.box.x * w);
    const y0 = Math.floor(d.box.y * h);
    const x1 = Math.ceil((d.box.x + d.box.w) * w);
    const y1 = Math.ceil((d.box.y + d.box.h) * h);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) acc[y * w + x] = 1;
  }
  for (let i = 0; i < N; i++) {
    const l = labels[i];
    if ((l === L.rust || l === L.necrosis || l === L.weed) && !acc[i]) {
      labels[i] = raw.veg[i] ? L.veg : L.soil;
      focus[i] = 0;
      weedM[i] = 0;
    }
  }

  // сетка для движка сноса
  const rows = Math.max(8, Math.round((cols * h) / w));
  const grid: Grid = {
    cols,
    rows,
    cellM: sizeM.w / cols,
    infest: new Float32Array(cols * rows),
    veg: new Float32Array(cols * rows),
    flower: new Float32Array(cols * rows),
    water: new Float32Array(cols * rows),
  };
  const cnt = new Float32Array(cols * rows);
  for (let y = 0; y < h; y++) {
    const gr = Math.min(rows - 1, Math.floor((y / h) * rows));
    for (let x = 0; x < w; x++) {
      const gc = Math.min(cols - 1, Math.floor((x / w) * cols));
      const k = gr * cols + gc;
      const l = labels[y * w + x];
      cnt[k]++;
      if (l === L.rust || l === L.necrosis || l === L.weed) grid.infest[k]++;
      if (l !== L.soil && l !== L.water) grid.veg[k]++;
      if (l === L.flower) grid.flower[k]++;
      if (l === L.water) grid.water[k]++;
    }
  }
  for (let k = 0; k < cols * rows; k++) {
    grid.infest[k] /= cnt[k] || 1;
    grid.veg[k] /= cnt[k] || 1;
    grid.flower[k] /= cnt[k] || 1;
    grid.water[k] /= cnt[k] || 1;
  }

  let stressPx = 0;
  for (let i = 0; i < N; i++) if (focus[i] || weedM[i]) stressPx++;
  return {
    w,
    h,
    labels,
    vegCover: vegN / N,
    stressShare: stressPx / N,
    flowerShare: flowerN / N,
    detections: dets.slice(0, 14),
    grid,
    ms: performance.now() - t0,
    otsu: thr,
  };
}

/** уменьшает картинку до рабочего размера и отдаёт пиксели */
/**
 * Уменьшение снимка до рабочей ширины усреднением блоков (area). Одинаково в браузере и в node (scripts/numbers.ts),
 * поэтому числа в приложении и в документах совпадают. Простое drawImage с уменьшением в 4 раза даёт алиасинг и ложные мелкие очаги.
 */
export function downsample(src: Uint8ClampedArray, sw: number, sh: number, width = WORK_W) {
  const w = Math.min(width, sw);
  const h = Math.round((sh / sw) * w);
  const out = new Uint8ClampedArray(w * h * 4);
  const fx = sw / w;
  const fy = sh / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * fy);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * fx);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let r = 0, g = 0, b = 0, a = 0;
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * sw + xx) * 4;
          r += src[i];
          g += src[i + 1];
          b += src[i + 2];
          a += src[i + 3];
        }
      const n = (y1 - y0) * (x1 - x0);
      const o = (y * w + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = a / n;
    }
  }
  return { width: w, height: h, data: out };
}

export function toImageData(img: HTMLImageElement, width = WORK_W): ImageData {
  // большие фото с телефона сначала ужимаем браузером до 4 рабочих ширин (демо-снимки 1536 px идут без этого шага)
  const k = Math.min(1, (width * 4) / img.naturalWidth);
  const sw = Math.round(img.naturalWidth * k);
  const sh = Math.round(img.naturalHeight * k);
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, sw, sh);
  const d = downsample(ctx.getImageData(0, 0, sw, sh).data, sw, sh, width);
  return new ImageData(d.data, d.width, d.height);
}

export const CLASS_INFO: Record<DetClass, { label: string; color: string }> = {
  rust: { label: 'Хлороз, ржавчина', color: '#FF5A4E' },
  necrosis: { label: 'Некроз, усыхание', color: '#D9382C' },
  mildew: { label: 'Мучнистая роса', color: '#DDE6E0' },
  weed: { label: 'Сорняки', color: '#9B7BFF' },
};
