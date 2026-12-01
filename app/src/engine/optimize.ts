// Оптимизатор предписания: жадное покрытие очагов с ограничениями.
// Оптимизатор выбирает только положение точек выпуска. Высота, капли и час - выбор агронома и правило погоды.
// Цель: максимум препарата на очаги. Жёстко: в буфер ульев, на воду и жильё не больше 3% выпуска точки
// и не больше 1% всего выпуска суммарно. Мягко: штраф за здоровые растения и за цветущие зоны.
// Точка выпуска стоит с наветренной стороны от очага: облако само донесёт препарат («откуда распылять»).
// Для честного сравнения считаются три варианта: сплошная, точечно без учёта ветра (выпуск прямо над очагом,
// как будто капли падают отвесно) и DriftWise. Все три оцениваются одной и той же моделью сноса.
import type { BloomRule, Grid, Kernel, Plan, PlanMetrics, Pt, Scene, SprayPoint, UpwindShift, VisionResult, Zone } from './types';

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

/**
 * Буфер улья, м: зона, куда облако не должно ложиться совсем (ульи, летки, поилка рядом).
 * Это не зона лёта: пчела летает за кормом на 2-3 км, и её на поле защищают другие правила -
 * час выпуска (активность пчёл), запрет по цветущей культуре и оповещение пасечника.
 * Ветер учитывается не радиусом, а моделью облака: точка отбрасывается, если её облако задевает буфер.
 * 30 м - параметр прототипа, а не норматив; на маленьких снимках не больше 15% короткой стороны.
 */
export const HIVE_BUFFER_M = 30;
export function hiveBufferM(scene: Scene) {
  return Math.min(HIVE_BUFFER_M, 0.15 * Math.min(scene.widthM, scene.heightM));
}

/** доля всего выпуска, которую суммарно можно уронить в жёсткие зоны (ульи, вода, жильё) */
export const HARD_BUDGET = 0.01;

/**
 * Правило цветения: по цветущей культуре, на которой кормятся пчёлы, не опрыскиваем.
 * Движок план считает, но помечает его как недопустимый к выполнению до конца цветения.
 */
export function bloomRule(scene: Scene): BloomRule {
  if (scene.cropFlowering)
    return {
      level: 'block',
      text: 'Культура цветёт, пчёлы кормятся на ней самой. Обработку переносим на после цветения.',
    };
  if (scene.cropFlowering === undefined)
    return { level: 'warn', text: 'Фаза культуры не указана. Если посев цветёт, не опрыскиваем.' };
  return { level: 'ok', text: 'Культура не цветёт: пчёлы на ней не кормятся.' };
}

/** диск выпуска без сноса: как считал бы точечный опрыскиватель, не знающий про ветер */
export function calmKernel(cellM: number, spotR: number): Kernel {
  const R = Math.max(0.5, spotR / cellM);
  const n = Math.ceil(R);
  const dc: number[] = [];
  const dr: number[] = [];
  for (let r = -n; r <= n; r++) for (let c = -n; c <= n; c++) if (c * c + r * r <= R * R) (dc.push(c), dr.push(r));
  const m = new Float32Array(dc.length).fill(1 / dc.length);
  return { dc: Int16Array.from(dc), dr: Int16Array.from(dr), m, escaped: 0, medianM: 0, p90M: 0 };
}

/** вектор сдвига: куда в среднем уходит облако от точки выпуска, м (x на восток, y на юг) */
export function kernelShift(K: Kernel, cellM: number) {
  let sx = 0;
  let sy = 0;
  let sm = 0;
  for (let i = 0; i < K.m.length; i++) {
    sx += K.dc[i] * K.m[i];
    sy += K.dr[i] * K.m[i];
    sm += K.m[i];
  }
  const dx = sm ? (sx / sm) * cellM : 0;
  const dy = sm ? (sy / sm) * cellM : 0;
  return { dx, dy, m: Math.hypot(dx, dy) };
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

type Cand = { k: number; f: Dep; bad: number };

/** жадное покрытие: на каждом шаге точка с наибольшим приростом препарата на очагах */
function greedy(cands: Cand[], target: Uint8Array, need: Float32Array, needSum: number, prot: Uint8Array, release: number, budget: number) {
  const rem = need.slice();
  const chosen: Cand[] = [];
  const gains: number[] = [];
  let covered = 0;
  let released = 0;
  let hardSum = 0;
  for (let it = 0; it < 140 && covered < 0.94 * needSum; it++) {
    let best = -1;
    let bestGain = 0.05 * release;
    let bestCover = 0;
    for (let ci = 0; ci < cands.length; ci++) {
      const { f, bad } = cands[ci];
      if (budget > 0 && hardSum + bad > budget * (released + release)) continue;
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
    const c = cands[best];
    for (let i = 0; i < c.f.idx.length; i++) if (target[c.f.idx[i]]) rem[c.f.idx[i]] = Math.max(0, rem[c.f.idx[i]] - c.f.m[i]);
    chosen.push(c);
    gains.push(bestCover);
    covered += bestCover;
    released += release;
    hardSum += c.bad;
  }
  return { chosen, gains, rem };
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
  const makeCands = (Kx: Kernel) => {
    const out: Cand[] = [];
    for (let k = 0; k < N; k++) {
      if (!near[k] || hard[k]) continue;
      const c = k % cols;
      const r = (k - c) / cols;
      const f = footprint(c, r, Kx, cols, rows, release);
      let bad = 0;
      for (let i = 0; i < f.idx.length; i++) if (hard[f.idx[i]]) bad += f.m[i];
      if (bad > 0.03 * release) continue;
      out.push({ k, f, bad });
    }
    return out;
  };

  // DriftWise: облако по модели сноса
  const sm = greedy(makeCands(K), target, need, needSum, prot, release, HARD_BUDGET);
  const dep = new Float32Array(N);
  let outSmart = 0;
  const points: SprayPoint[] = [];
  sm.chosen.forEach(({ k, f }, j) => {
    let hx = 0;
    let hy = 0;
    let hm = 0;
    for (let i = 0; i < f.idx.length; i++) {
      const kk = f.idx[i];
      const m = f.m[i];
      dep[kk] += m;
      hx += (kk % cols) * m;
      hy += Math.floor(kk / cols) * m;
      hm += m;
    }
    outSmart += f.out;
    const c = k % cols;
    points.push({
      id: points.length + 1,
      col: c,
      row: (k - c) / cols,
      hitCol: hm ? hx / hm : c,
      hitRow: hm ? hy / hm : (k - c) / cols,
      liters: release * cellHa * scene.rateLHa,
      coverGain: sm.gains[j],
    });
  });

  // точечно без учёта ветра: точки выбраны так, будто капли падают отвесно (выпуск прямо над очагом),
  // а ложится облако по той же модели сноса, что и у DriftWise
  const nv = greedy(makeCands(calmKernel(cellM, spotR)), target, need, needSum, prot, release, 0);
  const depNaive = new Float32Array(N);
  let outNaive = 0;
  const naivePoints: { col: number; row: number }[] = [];
  for (const { k } of nv.chosen) {
    const c = k % cols;
    const r = (k - c) / cols;
    const f = footprint(c, r, K, cols, rows, release);
    for (let i = 0; i < f.idx.length; i++) depNaive[f.idx[i]] += f.m[i];
    outNaive += f.out;
    naivePoints.push({ col: c, row: r });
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
  for (let k = 0; k < N; k++) if (target[k] && sm.rem[k] > 0.6) untreated.push({ col: k % cols, row: Math.floor(k / cols) });

  const ks = kernelShift(K, cellM);
  const shift: UpwindShift = {
    meters: ks.m,
    cells: ks.m / cellM,
    dx: ks.dx,
    dy: ks.dy,
    bearingTo: ((Math.atan2(ks.dx, -ks.dy) * 180) / Math.PI + 360) % 360,
  };

  return {
    points,
    route,
    smart: metrics(dep, sm.chosen.length * release, outSmart, target, prot, cellHa, scene.rateLHa),
    naive: metrics(depNaive, nv.chosen.length * release, outNaive, target, prot, cellHa, scene.rateLHa),
    blanket: metrics(depB, relB, outB, target, prot, cellHa, scene.rateLHa),
    depSmart: dep,
    depNaive,
    depBlanket: depB,
    naivePoints,
    shift,
    bloom: bloomRule(scene),
    hiveBufferM: hiveBufferM(scene),
    protectedMask: prot,
    hardMask: hard,
    targetMask: target,
    untreated,
    ms: performance.now() - t0,
  };
}
