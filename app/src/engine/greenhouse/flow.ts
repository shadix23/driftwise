// Поток воздуха в теплице и перенос тумана из опрыскивателя. Упрощённая модель, не CFD:
// HAF-контур по парам пролётов (туда по одному, обратно по соседнему, поворот у торцов), затухающие струи вентиляторов,
// торможение листвой рядов, форточки в коньке с ветром снаружи. Туман: крупная фракция оседает у факела,
// мелкая переносится полем скоростей с турбулентной диффузией и оседает на листве.
import type { Airflow, Deposit, GhStop, House, VentMode } from './types.ts';

export const CELL_M = 0.6;
/** открытие форточек в режиме «форточки» */
export const VENT_OPEN = 0.3;

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gauss = (rnd: () => number) => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

export const houseW = (h: House) => h.spans * h.spanW;
export const rowCount = (h: House) => Math.round(houseW(h) / h.rowPitch);
export const rowY = (h: House, k: number) => h.rowPitch * (k + 0.5);
/** проходы между рядами, включая проходы у стен: y = rowPitch * k */
export const aisleY = (h: House, k: number) => h.rowPitch * k;

/** точка в листве ряда (а не в проходе) */
export function inCanopy(h: House, x: number, y: number): boolean {
  if (x < h.headM || x > h.lengthM - h.tailM) return false;
  const k = Math.floor(y / h.rowPitch);
  return Math.abs(y - rowY(h, k)) <= h.rowW / 2;
}

export function gridOf(h: House, cellM = CELL_M) {
  const cols = Math.ceil(h.lengthM / cellM);
  const rows = Math.ceil(houseW(h) / cellM);
  return { cols, rows, cellM };
}

/** направление пролёта по его вентиляторам: +1 к дальнему торцу, -1 к головному */
function spanDir(h: House, i: number): 1 | -1 {
  const f = h.fans.find((f) => Math.floor(f.y / h.spanW) === i);
  return f ? f.dir : i % 2 === 0 ? 1 : -1;
}

export function computeFlow(h: House, mode: VentMode, cellM = CELL_M): Airflow {
  const { cols, rows } = gridOf(h, cellM);
  const N = cols * rows;
  const u = new Float32Array(N);
  const v = new Float32Array(N);
  const canopy = new Uint8Array(N);
  const L = h.lengthM;
  const W = houseW(h);
  const UB = 0.45; // средняя скорость HAF-контура, м/с
  const TURN = 5; // длина зоны поворота у торца, м
  // ветер снаружи в осях теплицы: x на восток, y на юг
  const rad = (h.outDir * Math.PI) / 180;
  const wtx = -Math.sin(rad);
  const wty = Math.cos(rad);
  let maxSpeed = 0;
  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) * cellM;
    const span = Math.min(h.spans - 1, Math.floor(y / h.spanW));
    const d = spanDir(h, span);
    const partner = (span ^ 1) < h.spans ? span ^ 1 : span - 1;
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * cellM;
      const i = r * cols + c;
      let uu = 0;
      let vv = 0;
      if (mode === 'haf') {
        // контур: вдоль пролёта, у торцов поворот в соседний пролёт
        const toEnd = d > 0 ? L - x : x; // до торца, куда уходит поток
        const fromEnd = d > 0 ? x : L - x; // от торца, откуда поток приходит
        uu = d * UB;
        if (toEnd < TURN && partner >= 0) {
          const f = 1 - toEnd / TURN;
          uu *= 1 - f;
          vv += Math.sign(partner - span) * UB * f;
        } else if (fromEnd < TURN && partner >= 0) {
          const f = 1 - fromEnd / TURN;
          uu *= 1 - f;
          vv += Math.sign(span - partner) * UB * f;
        }
        // струи вентиляторов
        for (const fan of h.fans) {
          const s = (x - fan.x) * fan.dir;
          if (s <= 0.3) continue;
          const b = 0.6 + 0.12 * s;
          const dy = y - fan.y;
          const uc = fan.u0 * Math.min(1, 2.5 / s);
          uu += fan.dir * uc * Math.exp(-(dy * dy) / (2 * b * b));
        }
      } else if (mode === 'vent') {
        // ветер через открытые форточки и подсос к коньку пролёта
        const k = 0.12 * VENT_OPEN * h.outWind;
        uu = wtx * k;
        vv = wty * k + ((span + 0.5) * h.spanW - y) * 0.03 * VENT_OPEN;
      }
      const inC = inCanopy(h, x, y);
      if (inC) {
        canopy[i] = 1;
        uu *= 0.55;
        vv *= 0.35;
      }
      if ((y < cellM && vv < 0) || (y > W - cellM && vv > 0)) vv = 0;
      u[i] = uu;
      v[i] = vv;
      maxSpeed = Math.max(maxSpeed, Math.hypot(uu, vv));
    }
  }
  return { cols, rows, cellM, u, v, canopy, maxSpeed };
}

export const DIRECT_FRAC = 0.7; // доля крупных капель, оседающих у факела (параметр модели)
const K_DIFF = 0.03; // турбулентная диффузия, м2/с
const DEP_CANOPY = 0.02; // скорость оседания мелкой фракции на листве, 1/с
const DEP_AISLE = 0.008;
const VENT_LOSS = 0.003; // вынос через форточки, 1/с

/** Перенос тумана от одного прохода опрыскивателя. Возвращает долю массы по клеткам. */
export function sprayDeposit(h: House, flow: Airflow, stop: Pick<GhStop, 'aisleY' | 'x0' | 'x1' | 'side'>, mode: VentMode, n = 600, seed = 11): Deposit {
  const { cols, rows, cellM, u, v, canopy } = flow;
  const m = new Float32Array(cols * rows);
  const rnd = mulberry32(seed);
  const L = h.lengthM;
  const W = houseW(h);
  const ty = stop.aisleY + stop.side * h.rowPitch * 0.5; // центр ряда, куда смотрит факел
  const w = 1 / n;
  let airborne = 0;
  const dt = 0.5;
  const sd = Math.sqrt(2 * K_DIFF * dt);
  for (let p = 0; p < n; p++) {
    let x = stop.x0 + (stop.x1 - stop.x0) * rnd();
    let y = ty + gauss(rnd) * 0.2;
    if (rnd() < DIRECT_FRAC) {
      x += gauss(rnd) * 0.35;
      y += gauss(rnd) * 0.15;
      const c = Math.min(cols - 1, Math.max(0, Math.floor(x / cellM)));
      const r = Math.min(rows - 1, Math.max(0, Math.floor(y / cellM)));
      m[r * cols + c] += w;
      continue;
    }
    let done = false;
    for (let s = 0; s < 1200; s++) {
      const c = Math.min(cols - 1, Math.max(0, Math.floor(x / cellM)));
      const r = Math.min(rows - 1, Math.max(0, Math.floor(y / cellM)));
      const i = r * cols + c;
      const lam = canopy[i] ? DEP_CANOPY : DEP_AISLE;
      if (rnd() < lam * dt) {
        m[i] += w;
        done = true;
        break;
      }
      if (mode === 'vent' && rnd() < VENT_LOSS * dt) break;
      x += u[i] * dt + sd * gauss(rnd);
      y += v[i] * dt + sd * gauss(rnd);
      if (x < 0) x = -x;
      if (x > L) x = 2 * L - x;
      if (y < 0) y = -y;
      if (y > W) y = 2 * W - y;
    }
    if (!done) airborne += w;
  }
  return { m, airborne };
}
