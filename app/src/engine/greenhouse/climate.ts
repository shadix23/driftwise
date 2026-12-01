// Микроклимат для цветения: VPD, точка росы, световой интеграл (DLI), индекс условий по часам и действия.
// Нормы и их статус по research/02-greenhouse-facts.md (01.12.2026). Что без источника - помечено «ориентир»,
// для перца источника нет: нормы не заполняем, индекс не считаем.
import type { ClimateHour, GhCrop } from './types.ts';

export type CropNorm = {
  day: [number, number];
  night: [number, number];
  /** постоянная жара днём и ночью, при которой падают количество и жизнеспособность пыльцы и завязь (зависит от сорта) */
  pollenDay: number;
  pollenNight: number;
  rh: [number, number];
  vpd: [number, number];
  /** целевой световой интеграл, моль/(м2 сутки) */
  dli: number;
};

export type CropInfo = {
  label: string;
  /** нужны ли опылители: большинство тепличных огурцов партенокарпические */
  pollinator: 'bumblebee' | 'none';
  norm: CropNorm | null;
  /** поля нормы без источника: показываются как «ориентир» */
  guide: (keyof CropNorm)[];
  /** откуда цифры, коротко для подсказки */
  sources: string[];
};

export const CROPS: Record<GhCrop, CropInfo> = {
  tomato: {
    label: 'Томат',
    pollinator: 'bumblebee',
    norm: { day: [21, 26], night: [16, 18], pollenDay: 32, pollenNight: 26, rh: [60, 80], vpd: [0.5, 1.2], dli: 20 },
    guide: ['rh', 'vpd', 'dli'],
    sources: [
      'Температура: Univ. of Arizona CEAC, cales.arizona.edu/hydroponictomatoes',
      'Пыльца: 32/26 °C постоянно снижает пыльцу и завязь, зависит от сорта (Sato, Peet, Thomas 2000; Pressman, Peet, Pharr 2002)',
      'Влажность, VPD, свет: ориентир без источника',
    ],
  },
  cucumber: {
    label: 'Огурец',
    pollinator: 'none',
    norm: { day: [24, 26], night: [19, 22], pollenDay: 32, pollenNight: 26, rh: [60, 85], vpd: [0.35, 1.35], dli: 25 },
    guide: ['rh', 'vpd', 'pollenDay', 'pollenNight'],
    sources: [
      'Температура: Alberta Agriculture, Reading the Cucumber Plant',
      'Свет 25-30 моль: Greenhouse Canada',
      'Влажность и VPD: DryGair (продавец осушителей), ориентир',
    ],
  },
  pepper: {
    label: 'Перец',
    pollinator: 'bumblebee',
    norm: null,
    guide: [],
    sources: ['Нормы для перца в источниках не найдены: индекс не считаем'],
  },
};

/** давление насыщения, кПа (Тетенс) */
export const svp = (t: number) => 0.6108 * Math.exp((17.27 * t) / (t + 237.3));
export const vpd = (t: number, rh: number) => svp(t) * (1 - rh / 100);
/** точка росы, °C (Магнус) */
export function dewPoint(t: number, rh: number) {
  const g = Math.log(Math.max(1, rh) / 100) + (17.27 * t) / (t + 237.3);
  return (237.3 * g) / (17.27 - g);
}
/** световой интеграл за сутки, моль/м2 */
export const dliOf = (hours: ClimateHour[]) => hours.reduce((a, h) => a + h.par * 3600, 0) / 1e6;

const band = (x: number, [lo, hi]: [number, number], soft: number) => (x < lo ? Math.max(0, 1 - (lo - x) / soft) : x > hi ? Math.max(0, 1 - (x - hi) / soft) : 1);

export const isDay = (h: ClimateHour) => h.par > 20;

export type HourEval = { hour: number; t: number; score: number; vpd: number; dew: number; day: boolean; hot: boolean; wet: boolean; cold: boolean };

export function evalHour(h: ClimateHour, n: CropNorm | null): HourEval {
  const day = isDay(h);
  const v = vpd(h.t, h.rh);
  if (!n) return { hour: h.hour, t: h.t, score: 0, vpd: v, dew: dewPoint(h.t, h.rh), day, hot: false, wet: false, cold: false };
  const tb = band(h.t, day ? n.day : n.night, 4);
  const hb = 0.5 * band(h.rh, n.rh, 15) + 0.5 * band(v, n.vpd, 0.4);
  const hot = h.t > (day ? n.pollenDay : n.pollenNight);
  let score = tb * hb;
  if (hot) score *= 0.3;
  return { hour: h.hour, t: h.t, score, vpd: v, dew: dewPoint(h.t, h.rh), day, hot, wet: h.rh > n.rh[1] + 5 || v < 0.3, cold: h.t < (day ? n.day[0] : n.night[0]) - 0.5 };
}

export type ActionKind = 'dehumid' | 'cool' | 'heat' | 'light';
export type ClimateAction = { kind: ActionKind; from: number; to: number; text: string; why: string };

/** индекс условий цветения 0..100: 75% - часы в норме, 25% - свет за сутки */
export function bloomIndex(hours: ClimateHour[], n: CropNorm) {
  const evs = hours.map((h) => evalHour(h, n));
  const mean = evs.reduce((a, e) => a + e.score, 0) / evs.length;
  return Math.round(100 * (0.75 * mean + 0.25 * Math.min(1, dliOf(hours) / n.dli)));
}

/** склеивает соседние часы с одним флагом в отрезки */
function runs(evs: HourEval[], pick: (e: HourEval) => boolean) {
  const out: [number, number][] = [];
  for (const e of evs) {
    if (!pick(e)) continue;
    const last = out[out.length - 1];
    if (last && last[1] === e.hour - 1) last[1] = e.hour;
    else out.push([e.hour, e.hour]);
  }
  return out;
}

export const LED_PAR = 150; // мкмоль/(м2 с) у растений от досветки (параметр)

export type ClimateReport = {
  crop: CropInfo;
  norm: CropNorm | null;
  hours: HourEval[];
  dli: number;
  index: number | null;
  actions: ClimateAction[];
  /** ряд после действий (модель) */
  projected: ClimateHour[];
  indexAfter: number | null;
  /** часы, когда можно опрыскивать: шмели в улье, не жарко, лист успеет высохнуть */
  sprayHours: number[];
  /** часы работы шмелей (свет и 15-28 °C) */
  beeHours: number[];
};

export function climateReport(series: ClimateHour[], crop: GhCrop): ClimateReport {
  const info = CROPS[crop];
  const n = info.norm;
  const evs = series.map((h) => evalHour(h, n));
  const actions: ClimateAction[] = [];
  const projected = series.map((h) => ({ ...h }));
  const dli = dliOf(series);
  if (n) {
  for (const [a, b] of runs(evs, (e) => e.wet)) {
    actions.push({ kind: 'dehumid', from: a, to: b, text: 'Продувка с подогревом', why: `RH выше ${n.rh[1]}%: роса на листе, серая гниль, пыльца слипается` });
    for (let i = a; i <= b; i++) {
      projected[i].t += 1;
      projected[i].rh = Math.min(projected[i].rh, n.rh[1] - 2);
    }
  }
  for (const [a, b] of runs(evs, (e) => e.day && e.t > n.day[1] + 1)) {
    actions.push({ kind: 'cool', from: a, to: b, text: 'Форточки и притенение', why: `выше ${n.day[1]} °C${evs.slice(a, b + 1).some((e) => e.hot) ? `, жара ${n.pollenDay} °C бьёт по пыльце и завязи` : ''}` });
    for (let i = a; i <= b; i++) {
      projected[i].t = Math.min(projected[i].t, n.day[1] + 0.5);
      projected[i].rh = Math.max(projected[i].rh, n.rh[0] + 2);
    }
  }
  for (const [a, b] of runs(evs, (e) => e.cold)) {
    actions.push({ kind: 'heat', from: a, to: b, text: 'Поднять отопление', why: `ниже ${evs[a].day ? n.day[0] : n.night[0]} °C` });
    for (let i = a; i <= b; i++) projected[i].t = Math.max(projected[i].t, (evs[i].day ? n.day[0] : n.night[0]) + 0.2);
  }
  if (dli < n.dli * 0.9) {
    // досветка утром до восхода, затем вечером, но не больше 16 ч светового дня
    const need = Math.ceil(((n.dli - dli) * 1e6) / (LED_PAR * 3600));
    const dark = series.filter((h) => h.par < 20).map((h) => h.hour);
    const firstLight = series.find((h) => h.par >= 20)?.hour ?? 8;
    const lastLight = [...series].reverse().find((h) => h.par >= 20)?.hour ?? 17;
    const morning = dark.filter((x) => x < firstLight).reverse();
    const evening = dark.filter((x) => x > lastLight);
    const lightH = series.length - dark.length;
    const budget = Math.max(0, Math.min(need, 16 - lightH));
    // поровну утром и вечером, ближе к светлому дню
    const hours: number[] = [];
    for (let i = 0; hours.length < budget && (i < morning.length || i < evening.length); i++) {
      if (i < morning.length) hours.push(morning[i]);
      if (hours.length < budget && i < evening.length) hours.push(evening[i]);
    }
    hours.sort((a, b) => a - b);
    // под лампами держат дневную температуру
    for (const i of hours) projected[i].t = Math.max(projected[i].t, n.day[0] + 0.2);
    for (const i of hours) projected[i].par += LED_PAR;
    if (hours.length) {
      const segs = runs(hours.map((x) => ({ hour: x } as HourEval)), () => true);
      for (const [a, b] of segs) actions.push({ kind: 'light', from: a, to: b, text: 'Досветка', why: `свет ${dli.toFixed(1)} из ${n.dli} моль за сутки` });
    }
  }
  }
  actions.sort((p, q) => p.from - q.from);
  const sprayHours = series
    .filter((h, i) => h.par <= 5 && i >= 12 && h.t >= 15 && h.t <= 28 && h.rh < 85 && [1, 2].every((d) => (series[i + d]?.rh ?? 100) < 90))
    .map((h) => h.hour);
  const beeHours = series.filter((h) => h.par > 20 && h.t >= 15 && h.t <= 28).map((h) => h.hour);
  return { crop: info, norm: n, hours: evs, dli, index: n ? bloomIndex(series, n) : null, actions, projected, indexAfter: n ? bloomIndex(projected, n) : null, sprayHours, beeHours };
}
