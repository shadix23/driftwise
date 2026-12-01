// Оптимизатор плана обработки теплицы. Для каждого режима вентиляции (выкл, HAF, форточки) и каждого очага
// перебирает проход (над или под рядом очага) и сдвиг участка вдоль ряда, считает перенос тумана частицами
// и берёт вариант с максимумом на очаге и минимумом в буфере ульев. Режим с лучшей суммой идёт в план.
import { CELL_M, aisleY, computeFlow, gridOf, houseW, rowCount, sprayDeposit } from './flow.ts';
import type { Airflow, GhMetrics, GhPlan, GhStop, Hotspot, House, VentMode } from './types.ts';

export const HIVE_BUFFER_M = 3;
/** заметная доза на листве вне очага: доля от нормы на кв. м */
const NOTICE = 0.02;
const HIVE_W = 6; // штраф за массу у ульев относительно массы на очаге
const ROW_SPILL_W = 0.15; // мягкий штраф за здоровую листву

/** половина длины очага вдоль ряда, м: поражение тянется вдоль двойного ряда */
export const hotspotHalf = (h: House, s: Hotspot) => Math.max(0.8, s.areaM2 / (h.rowW * 2));

export function masks(h: House, flow: Airflow) {
  const { cols, rows, cellM } = flow;
  const target = new Uint8Array(cols * rows); // 1 + индекс очага
  const hive = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) * cellM;
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * cellM;
      const i = r * cols + c;
      if (flow.canopy[i]) {
        h.hotspots.forEach((s, k) => {
          const a = hotspotHalf(h, s);
          if (Math.abs(x - s.x) <= a + 0.3 && Math.abs(y - s.y) <= h.rowW / 2 + 0.05) target[i] = k + 1;
        });
      }
      for (const b of h.hives) if (Math.hypot(x - b.x, y - b.y) <= HIVE_BUFFER_M) hive[i] = 1;
    }
  }
  return { target, hive };
}

function metricsOf(h: House, flow: Airflow, dep: Float32Array, liters: number, mk: ReturnType<typeof masks>): GhMetrics {
  const cellA = flow.cellM * flow.cellM;
  let on = 0, hv = 0, flowerCells = 0;
  const notice = h.rateLM2 * NOTICE * cellA; // литров на клетку
  for (let i = 0; i < dep.length; i++) {
    if (mk.target[i]) on += dep[i];
    if (mk.hive[i]) hv += dep[i];
    if (flow.canopy[i] && !mk.target[i] && dep[i] > notice) flowerCells++;
  }
  const rel = liters || 1;
  return { liters, onTarget: on / rel, hiveLoad: hv / rel, flowerAreaM2: flowerCells * cellA };
}

/** Сплошная обработка всей теплицы с той же нормой: равномерно по листве. */
export function blanketMetrics(h: House, flow: Airflow, mk: ReturnType<typeof masks>): GhMetrics {
  const floor = h.lengthM * houseW(h);
  const liters = floor * h.rateLM2;
  let can = 0, tgt = 0, hv = 0;
  for (let i = 0; i < flow.canopy.length; i++) {
    if (!flow.canopy[i]) continue;
    can++;
    if (mk.target[i]) tgt++;
    if (mk.hive[i]) hv++;
  }
  const cellA = flow.cellM * flow.cellM;
  return { liters, onTarget: tgt / can, hiveLoad: hv / can, flowerAreaM2: (can - tgt) * cellA };
}

type Cand = { stop: Omit<GhStop, 'id'>; dep: Float32Array; score: number; on: number; hv: number };

function bestStop(h: House, flow: Airflow, mode: VentMode, s: Hotspot, k: number, mk: ReturnType<typeof masks>, n: number): Cand {
  const a = hotspotHalf(h, s);
  const xMin = h.headM, xMax = h.lengthM - h.tailM;
  const liters = 2 * a * h.rowPitch * h.rateLM2;
  let best: Cand | null = null;
  for (const side of [1, -1] as const) {
    const ay = aisleY(h, side > 0 ? s.row : s.row + 1);
    for (const shift of [-1.2, 0, 1.2]) {
      const x0 = Math.max(xMin, s.x - a + shift), x1 = Math.min(xMax, s.x + a + shift);
      const stop = { hotspot: s.id, aisleY: ay, x0, x1, side, liters, row: s.row };
      const d = sprayDeposit(h, flow, stop, mode, n, 17 + k);
      let on = 0, hv = 0, spill = 0;
      for (let i = 0; i < d.m.length; i++) {
        if (mk.target[i] === k + 1) on += d.m[i];
        else if (flow.canopy[i]) spill += d.m[i];
        if (mk.hive[i]) hv += d.m[i];
      }
      const score = on - HIVE_W * hv - ROW_SPILL_W * spill;
      if (!best || score > best.score) best = { stop, dep: d.m, score, on, hv };
    }
  }
  return best!;
}

/** Порядок обхода: проходы сверху вниз, вход и выход через головной проход у x = 0. */
export function routeOf(stops: GhStop[]): { route: number[]; routeM: number } {
  const idx = stops.map((_, i) => i).sort((a, b) => stops[a].aisleY - stops[b].aisleY || stops[a].x0 - stops[b].x0);
  const byAisle = new Map<number, number>();
  for (const i of idx) byAisle.set(stops[i].aisleY, Math.max(byAisle.get(stops[i].aisleY) ?? 0, stops[i].x1));
  let y = 0, m = 0;
  for (const [ay, far] of byAisle) {
    m += Math.abs(ay - y) + 2 * far;
    y = ay;
  }
  return { route: idx, routeM: m + y };
}

export function planGreenhouse(h: House, opts: { modes?: VentMode[]; n?: number } = {}): GhPlan {
  const t0 = performance.now();
  const modes = opts.modes ?? (['off', 'haf', 'vent'] as VentMode[]);
  const n = opts.n ?? 260;
  let best: { mode: VentMode; flow: Airflow; cands: Cand[]; score: number } | null = null;
  const evals: GhPlan['modes'] = [];
  for (const mode of modes) {
    const flow = computeFlow(h, mode, CELL_M);
    const mk = masks(h, flow);
    const cands = h.hotspots.map((s, k) => bestStop(h, flow, mode, s, k, mk, n));
    const L = cands.reduce((a, c) => a + c.stop.liters, 0);
    const on = cands.reduce((a, c) => a + c.on * c.stop.liters, 0) / L;
    const hv = cands.reduce((a, c) => a + c.hv * c.stop.liters, 0) / L;
    const score = cands.reduce((a, c) => a + c.score * c.stop.liters, 0) / L;
    evals.push({ mode, score, hiveLoad: hv, onTarget: on });
    if (!best || score > best.score) best = { mode, flow, cands, score };
  }
  const { mode, flow, cands } = best!;
  const mk = masks(h, flow);
  // финальный пересчёт выбранных точек с большим числом частиц
  const stops: GhStop[] = cands.map((c, i) => ({ id: i + 1, ...c.stop }));
  const dep = new Float32Array(flow.cols * flow.rows);
  for (const [k, st] of stops.entries()) {
    const d = sprayDeposit(h, flow, st, mode, n * 3, 101 + k);
    for (let i = 0; i < dep.length; i++) dep[i] += d.m[i] * st.liters;
  }
  const liters = stops.reduce((a, s) => a + s.liters, 0);
  const smart = metricsOf(h, flow, dep, liters, mk);
  const { route, routeM } = routeOf(stops);
  return { mode, stops, route, routeM, smart, blanket: blanketMetrics(h, flow, mk), dep, modes: evals, ms: performance.now() - t0 };
}

/** План с заданным режимом (для живого переключателя на экране), без выбора режима. */
export const planForMode = (h: House, mode: VentMode, n?: number) => planGreenhouse(h, { modes: [mode], n });

export { gridOf, rowCount };
