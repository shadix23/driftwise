// Модель сноса облака: упрощённая лагранжева модель частиц с гауссовым рассеянием.
// Каждая капля: диаметр из логнормального спектра вокруг VMD, скорость оседания по таблице (закон Стокса с поправкой
// для крупных капель), профиль ветра логарифмический (z0 = 0,1 м), турбулентность как процесс Ланжевена (тау 1 с),
// у дрона нисходящий поток от винтов (1 м/с у сопла, не зависит от высоты полёта), затухающий за ~0,6 с. Это не AGDISP: модель показывает тенденции
// (мелкая капля и сильный ветер уносят облако), а не сертифицированные дозы.
import type { Atomizer, DriftParams, Droplet, Kernel } from './types';

export const VMD: Record<Droplet, number> = { fine: 140, medium: 260, coarse: 420 };
export const DROPLET_LABEL: Record<Droplet, string> = { fine: 'Мелкие', medium: 'Средние', coarse: 'Крупные' };

// диаметр, мкм -> скорость оседания, м/с
const VS: [number, number][] = [
  [30, 0.03],
  [50, 0.07],
  [100, 0.25],
  [150, 0.5],
  [200, 0.7],
  [250, 0.92],
  [300, 1.15],
  [400, 1.6],
  [500, 2.0],
  [800, 3.0],
];

export function settling(d: number): number {
  if (d <= VS[0][0]) return VS[0][1];
  for (let i = 1; i < VS.length; i++) {
    if (d <= VS[i][0]) {
      const [d0, v0] = VS[i - 1];
      const [d1, v1] = VS[i];
      return v0 + ((d - d0) / (d1 - d0)) * (v1 - v0);
    }
  }
  return VS[VS.length - 1][1];
}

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

/** вектор «куда дует» в координатах снимка (x вправо, y вниз) */
export function windTo(dirFrom: number): { tx: number; ty: number } {
  const a = (dirFrom * Math.PI) / 180;
  return { tx: -Math.sin(a), ty: Math.cos(a) };
}

export type Particle = { x: number; y: number; z: number; u: number; v: number; w: number; vs: number; t: number };

export type Turb = { uh: number; sU: number; sV: number; sW: number; wd: number; z0: number; H: number };

/** нисходящий поток винтов у сопла, м/с; затухает за ~0,6 с */
export const DOWNWASH = 1.0;

export function turbulence(p: DriftParams): Turb {
  const z0 = 0.1;
  const H = Math.max(0.4, p.releaseH);
  const u10 = Math.max(0.15, p.wind);
  const uh = (u10 * Math.log(Math.max(H, 0.3) / z0)) / Math.log(10 / z0);
  const s = p.stable;
  const g = Math.max(0, (p.gust ?? 0) - u10) * 0.35;
  return {
    uh,
    sU: 0.22 * uh + 0.05 + g,
    sV: (0.42 * (1 - s) + 0.22 * s) * uh + 0.08 + g,
    sW: (0.26 * (1 - s) + 0.07 * s) * uh + 0.04 + g * 0.5,
    // поток винтов у сопла одинаков на любой высоте полёта: раньше был скачок 0,4 -> 1,3 м/с на 1,6 м,
    // из-за которого выпуск с 1,7 м сносило меньше, чем с 1,5 м (немонотонность)
    wd: DOWNWASH,
    z0,
    H,
  };
}

/**
 * Ширина логнормального спектра капель по объёму (сигма ln d) для типа распылителя.
 * rotary - центробежный распылитель дрона (узкий спектр, прежнее значение 0,35, числа сцены не меняются).
 * hydraulic - щелевой гидравлический распылитель штанги: 0,6 даёт ~6 % объёма мельче 100 мкм для средних капель.
 * С 0,35 снос штанги 0,5 м выходил в 50-100 раз ниже эталона JKI/Rautmann 2001, с 0,6 форма кривой совпадает.
 * Сверка: scripts/drift-validate.ts, hackathon/drift-validation.md.
 */
export const SPREAD: Record<Atomizer, number> = { rotary: 0.35, hydraulic: 0.6 };

export function spawn(rnd: () => number, T: Turb, droplet: Droplet, spotR: number, evap = 1, spread = SPREAD.rotary): Particle {
  const g = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const d = VMD[droplet] * evap * Math.exp(spread * g);
  const ang = rnd() * Math.PI * 2;
  const rad = spotR * Math.sqrt(rnd());
  return { x: Math.cos(ang) * rad, y: Math.sin(ang) * rad, z: T.H * (0.85 + 0.3 * rnd()), u: 0, v: 0, w: 0, vs: settling(d), t: 0 };
}

const TAU = 1;

/** один шаг частицы в осях ветра (x по ветру, y поперёк), метры */
export function step(pt: Particle, T: Turb, dt: number, rnd: () => number) {
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const k = Math.sqrt((2 * dt) / TAU);
  pt.u += -pt.u * (dt / TAU) + T.sU * k * gauss();
  pt.v += -pt.v * (dt / TAU) + T.sV * k * gauss();
  pt.w += -pt.w * (dt / TAU) + T.sW * k * gauss();
  const zEff = Math.max(pt.z, T.z0 * 1.5);
  const uz = (T.uh * Math.log(zEff / T.z0)) / Math.log(Math.max(T.H, T.z0 * 2) / T.z0);
  pt.x += (uz + pt.u) * dt;
  pt.y += pt.v * dt;
  pt.z += (pt.w - pt.vs - T.wd * Math.exp(-pt.t / 0.6)) * dt;
  pt.t += dt;
}

/**
 * Ядро оседания для точки выпуска: доля массы по клеткам сетки относительно клетки выпуска,
 * сразу повёрнутое по направлению ветра.
 */
export function simulateKernel(p: DriftParams, cellM: number, spotR: number, n = 2400, seed = 7): Kernel {
  const T = turbulence(p);
  const rnd = mulberry32(seed);
  const { tx, ty } = windTo(p.windDir);
  const bins = new Map<number, number>();
  const dists: number[] = [];
  let escaped = 0;
  const maxRange = 420;
  for (let i = 0; i < n; i++) {
    const pt = spawn(rnd, T, p.droplet, spotR, p.evap ?? 1, SPREAD[p.atomizer ?? 'rotary']);
    let landed = false;
    const dt = pt.vs < 0.3 ? 0.12 : 0.05;
    for (let s = 0; s < 1400; s++) {
      step(pt, T, dt, rnd);
      if (pt.z <= 0) {
        landed = true;
        break;
      }
      if (pt.x > maxRange) break;
    }
    if (!landed) {
      escaped++;
      dists.push(maxRange);
      continue;
    }
    dists.push(Math.max(0, pt.x));
    const gx = pt.x * tx - pt.y * ty;
    const gy = pt.x * ty + pt.y * tx;
    const dc = Math.round(gx / cellM);
    const dr = Math.round(gy / cellM);
    if (Math.abs(dc) > 200 || Math.abs(dr) > 200) {
      escaped++;
      continue;
    }
    const key = (dc + 512) * 1024 + (dr + 512);
    bins.set(key, (bins.get(key) ?? 0) + 1);
  }
  const size = bins.size;
  const dc = new Int16Array(size);
  const dr = new Int16Array(size);
  const m = new Float32Array(size);
  let j = 0;
  for (const [key, c] of bins) {
    dc[j] = Math.floor(key / 1024) - 512;
    dr[j] = (key % 1024) - 512;
    m[j] = c / n;
    j++;
  }
  dists.sort((a, b) => a - b);
  return { dc, dr, m, escaped: escaped / n, medianM: dists[Math.floor(n * 0.5)] ?? 0, p90M: dists[Math.floor(n * 0.9)] ?? 0 };
}
