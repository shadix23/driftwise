// Оптимизатор предписания: жадное покрытие очагов с ограничениями.
// Цель: максимум препарата на очаги. Жёстко: в буфер ульев, на воду и жильё не больше 3% выпуска точки.
// Мягко: штраф за здоровые растения и за цветущие зоны. Точка выпуска может стоять с наветренной стороны
// от очага: облако само донесёт препарат («откуда распылять»).
import type { Grid, Kernel, Plan, PlanMetrics, Pt, Scene, SprayPoint, VisionResult, Zone } from './types';

export const PROT = { none: 0, flower: 1, hive: 2, water: 3, house: 4 } as const;

function inPoly(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y + 1e-12) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * Пчелиный риск-балл 0-100: доля выпущенного препарата, осевшая в буферах ульев и на цветении
 * (2% и больше = максимум), умноженная на активность пчёл в выбранный час. Эвристика прототипа.
 */
export function beeRisk(m: PlanMetrics, activity: number): number {
  const share = m.areaHa > 0 ? m.beeLoad / Math.max(1e-6, m.released) : 0;
  return Math.round(100 * Math.min(1, share / 0.02) * (0.35 + 0.65 * activity));
}

export const riskLabel = (r: number) => (r < 20 ? { t: 'низкий', c: 'safe' } : r < 50 ? { t: 'средний', c: 'warn' } : { t: 'высокий', c: 'danger' });

export function hiveBufferM(scene: Scene) {
  return Math.min(45, Math.max(3.5, scene.widthM * 0.08));
}

export function buildMasks(grid: Grid, zones: Zone[], scene: Scene) {
  const { cols, rows } = grid;
  const prot = new Uint8Array(cols * rows);
  const hard = new Uint8Array(cols * rows);
  const buf = hiveBufferM(scene);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      const p = { x: (c + 0.5) / cols, y: (r + 0.5) / rows };
      if (grid.flower[k] > 0.28) prot[k] = PROT.flower;
      if (grid.water[k] > 0.45) {
        prot[k] = PROT.water;
        hard[k] = 1;
      }
      for (const z of zones) {
        if (z.kind === 'hive' && z.center) {
          const dx = (p.x - z.center.x) * scene.widthM;
          const dy = (p.y - z.center.y) * scene.heightM;
          if (Math.hypot(dx, dy) < buf) {
            prot[k] = PROT.hive;
            hard[k] = 1;
          }
        } else if (z.poly && inPoly(p, z.poly)) {
          if (z.kind === 'flower' && !hard[k]) prot[k] = PROT.flower;
          if (z.kind === 'water') {
            prot[k] = PROT.water;
            hard[k] = 1;
          }
          if (z.kind === 'house') {
            prot[k] = PROT.house;
            hard[k] = 1;
          }
        }
      }
    }
  return { prot, hard };
}

type Dep = { idx: Int32Array; m: Float32Array; out: number };

function footprint(c: number, r: number, K: Kernel, cols: number, rows: number, release: number): Dep {
  const idx: number[] = [];
  const m: number[] = [];
  let out = K.escaped * release;
  for (let i = 0; i < K.m.length; i++) {
    const cc = c + K.dc[i];
    const rr = r + K.dr[i];
    const mm = K.m[i] * release;
    if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) {
      out += mm;
      continue;
    }
    idx.push(rr * cols + cc);
    m.push(mm);
  }
  return { idx: Int32Array.from(idx), m: Float32Array.from(m), out };
}

function metrics(dep: Float32Array, released: number, out: number, target: Uint8Array, prot: Uint8Array, cellHa: number, rate: number): PlanMetrics {
  let onT = 0;
  let hive = 0;
  let flower = 0;
  let cov = 0;
  let nT = 0;
  for (let k = 0; k < dep.length; k++) {
    if (target[k]) {
      onT += dep[k];
      cov += Math.min(1, dep[k] / 0.8);
      nT++;
    }
    if (prot[k] === PROT.hive) hive += dep[k];
    if (prot[k] === PROT.flower) flower += dep[k];
  }
  return {
    released,
    liters: released * cellHa * rate,
    areaHa: released * cellHa,
    onTarget: released ? onT / released : 0,
    offField: released ? out / released : 0,
    hiveLoad: hive,
    flowerLoad: flower,
    beeLoad: hive + 0.6 * flower,
    coverage: nT ? cov / nT : 0,
  };
}

export function optimize(vis: VisionResult, zones: Zone[], scene: Scene, K: Kernel, spotR: number): Plan {
  const t0 = performance.now();
  const g = vis.grid;
  const { cols, rows, cellM } = g;
  const N = cols * rows;
  const cellHa = (cellM * cellM) / 1e4;
  const { prot, hard } = buildMasks(g, zones, scene);
  const target = new Uint8Array(N);
  const need = new Float32Array(N);
  let needSum = 0;
  for (let k = 0; k < N; k++) {
    if (g.infest[k] >= 0.14 && prot[k] !== PROT.water && prot[k] !== PROT.house) {
      target[k] = 1;
      need[k] = 0.8;
      needSum += 0.8;
    }
  }
  const release = Math.max(1, Math.PI * (spotR / cellM) ** 2);

  // кандидаты: клетки поля в радиусе 7 клеток от очагов, вне жёстких зон
  const near = new Uint8Array(N);
  const R = 7;
  for (let k = 0; k < N; k++) {
    if (!target[k]) continue;
    const c0 = k % cols;
    const r0 = (k - c0) / cols;
    for (let dr = -R; dr <= R; dr++)
      for (let dc = -R; dc <= R; dc++) {
        const c = c0 + dc;
        const r = r0 + dr;
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        near[r * cols + c] = 1;
      }
  }
  const cands: { k: number; f: Dep }[] = [];
  for (let k = 0; k < N; k++) {
    if (!near[k] || hard[k]) continue;
    const c = k % cols;
    const r = (k - c) / cols;
    const f = footprint(c, r, K, cols, rows, release);
    let bad = 0;
    for (let i = 0; i < f.idx.length; i++) if (hard[f.idx[i]]) bad += f.m[i];
    if (bad > 0.03 * release) continue;
    cands.push({ k, f });
  }

  const rem = need.slice();
  const dep = new Float32Array(N);
  let outSmart = 0;
  let released = 0;
  const points: SprayPoint[] = [];
  let covered = 0;
  for (let it = 0; it < 140 && covered < 0.94 * needSum; it++) {
    let best = -1;
    let bestGain = 0.05 * release;
    let bestCover = 0;
    for (let ci = 0; ci < cands.length; ci++) {
      const { f } = cands[ci];
      let cover = 0;
      let pen = 0;
      for (let i = 0; i < f.idx.length; i++) {
        const k = f.idx[i];
        const m = f.m[i];
        if (target[k]) cover += Math.min(rem[k], m);
        else pen += prot[k] === PROT.flower ? 0.9 * m : 0.14 * m;
      }
      const gain = cover - pen - 0.1 * f.out;
      if (gain > bestGain) {
        bestGain = gain;
        best = ci;
        bestCover = cover;
      }
    }
    if (best < 0) break;
    const { k, f } = cands[best];
    let hx = 0;
    let hy = 0;
    let hm = 0;
    for (let i = 0; i < f.idx.length; i++) {
      const kk = f.idx[i];
      const m = f.m[i];
      dep[kk] += m;
      if (target[kk]) rem[kk] = Math.max(0, rem[kk] - m);
      hx += (kk % cols) * m;
      hy += Math.floor(kk / cols) * m;
      hm += m;
    }
    outSmart += f.out;
    released += release;
    covered += bestCover;
    const c = k % cols;
    points.push({
      id: points.length + 1,
      col: c,
      row: (k - c) / cols,
      hitCol: hm ? hx / hm : c,
      hitRow: hm ? hy / hm : (k - c) / cols,
      liters: release * cellHa * scene.rateLHa,
      coverGain: bestCover,
    });
  }

  // маршрут: ближайший сосед от левого верхнего угла (въезд на поле)
  const route: number[] = [];
  const left = new Set(points.map((_, i) => i));
  let cx = 0;
  let cy = 0;
  while (left.size) {
    let bi = -1;
    let bd = Infinity;
    for (const i of left) {
      const d = (points[i].col - cx) ** 2 + (points[i].row - cy) ** 2;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    route.push(bi);
    left.delete(bi);
    cx = points[bi].col;
    cy = points[bi].row;
  }

  // сплошная обработка: каждая клетка с культурой (кроме воды, жилья и ульев), по 1 единице
  const depB = new Float32Array(N);
  let outB = 0;
  let relB = 0;
  for (let k = 0; k < N; k++) {
    if (hard[k] || g.veg[k] < 0.3 || prot[k] === PROT.flower) continue;
    const c = k % cols;
    const r = (k - c) / cols;
    const f = footprint(c, r, K, cols, rows, 1);
    for (let i = 0; i < f.idx.length; i++) depB[f.idx[i]] += f.m[i];
    outB += f.out;
    relB += 1;
  }

  const untreated: { col: number; row: number }[] = [];
  for (let k = 0; k < N; k++) if (target[k] && rem[k] > 0.6) untreated.push({ col: k % cols, row: Math.floor(k / cols) });

  return {
    points,
    route,
    smart: metrics(dep, released, outSmart, target, prot, cellHa, scene.rateLHa),
    blanket: metrics(depB, relB, outB, target, prot, cellHa, scene.rateLHa),
    depSmart: dep,
    depBlanket: depB,
    protectedMask: prot,
    hardMask: hard,
    targetMask: target,
    untreated,
    ms: performance.now() - t0,
  };
}
