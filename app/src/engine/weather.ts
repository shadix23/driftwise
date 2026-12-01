// Погода и пчелобезопасное окно.
// Правила из открытых рекомендаций extension-служб США (research/01, раздел 3): вечер и ночь примерно 19:00-06:00,
// ветер 1,3-4,5 м/с (штиль опасен инверсией), без дождя. Модель активности пчёл - эвристика прототипа
// (температура, солнце, ветер), не измерение.
import type { HourWx, Scene } from './types';
import { mulberry32 } from './drift.ts';

export const WIND_MIN = 1.3;
export const WIND_MAX = 4.5;

export function seedForecast(scene: Scene): HourWx[] {
  const s = scene.seedWx;
  const rnd = mulberry32(scene.id.length * 97 + 13);
  const month = Number(scene.date.slice(5, 7));
  const summer = Math.max(0, 1 - Math.abs(month - 6.5) / 3.5);
  const rise = 6.3 - 1.8 * summer;
  const set = 18.6 + 2.6 * summer;
  const out: HourWx[] = [];
  for (let i = 0; i < 48; i++) {
    const h = i % 24;
    const day2 = i >= 24;
    const temp = s.tMean + s.tAmp * Math.sin((2 * Math.PI * (h - 9)) / 24) + (rnd() - 0.5) * 0.8 - (day2 ? 1.2 : 0);
    let wind: number;
    let dir: number;
    if (h >= 10 && h <= 18) {
      wind = s.windDay * (0.85 + 0.3 * rnd());
      dir = s.dirDay;
    } else if (h >= 19 && h <= 23) {
      wind = s.windEve * (0.85 + 0.3 * rnd()) * (h === 23 ? 0.7 : 1);
      dir = s.dirEve;
    } else if (h <= 5) {
      wind = s.windEve * 0.35 * (0.8 + 0.4 * rnd());
      dir = s.dirEve - 20;
    } else {
      wind = s.windEve + ((h - 6) / 4) * (s.windDay - s.windEve);
      dir = s.dirEve + ((h - 6) / 4) * (s.dirDay - s.dirEve);
    }
    const rainProb = day2 && h >= 13 && h <= 17 ? 55 + Math.round(rnd() * 20) : Math.round(4 + rnd() * 12);
    const rad = h > rise && h < set ? Math.max(0, 880 * Math.sin((Math.PI * (h - rise)) / (set - rise))) * (rainProb > 50 ? 0.4 : 1) : 0;
    const d = new Date(`${scene.date}T00:00:00`);
    d.setHours(i);
    out.push({
      t: localIso(d),
      hour: h,
      temp: round1(temp),
      wind: round1(wind),
      windDir: Math.round((dir + 360 + (rnd() - 0.5) * 16) % 360),
      rainProb,
      rh: Math.round(70 - 25 * Math.sin((2 * Math.PI * (h - 9)) / 24)),
      rad: Math.round(rad),
    });
  }
  return out;
}

const round1 = (x: number) => Math.round(x * 10) / 10;
const pad = (n: number) => String(n).padStart(2, '0');
const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;

export async function fetchLive(lat: number, lon: number, signal?: AbortSignal): Promise<HourWx[]> {
  const u = new URL('https://api.open-meteo.com/v1/forecast');
  u.searchParams.set('latitude', String(lat));
  u.searchParams.set('longitude', String(lon));
  u.searchParams.set('hourly', 'temperature_2m,relative_humidity_2m,precipitation_probability,wind_speed_10m,wind_direction_10m,shortwave_radiation');
  u.searchParams.set('wind_speed_unit', 'ms');
  u.searchParams.set('forecast_days', '3');
  u.searchParams.set('timezone', 'auto');
  const r = await fetch(u, { signal });
  if (!r.ok) throw new Error(`Open-Meteo ${r.status}`);
  const j = await r.json();
  const H = j.hourly;
  const now = new Date();
  const startKey = localIso(now).slice(0, 13);
  let i0 = (H.time as string[]).findIndex((t) => t.slice(0, 13) === startKey);
  if (i0 < 0) i0 = 0;
  const out: HourWx[] = [];
  for (let i = i0; i < Math.min(H.time.length, i0 + 48); i++) {
    out.push({
      t: H.time[i],
      hour: Number(H.time[i].slice(11, 13)),
      temp: H.temperature_2m[i],
      wind: H.wind_speed_10m[i],
      windDir: H.wind_direction_10m[i],
      rainProb: H.precipitation_probability[i] ?? 0,
      rh: H.relative_humidity_2m[i],
      rad: H.shortwave_radiation[i],
    });
  }
  return out;
}

/** эвристика активности пчёл 0..1 */
export function beeActivity(h: HourWx, kind: Scene['kind']): number {
  const temp = Math.min(1, Math.max(0, (h.temp - 10) / 8));
  const sun = Math.min(1, h.rad / (kind === 'greenhouse' ? 120 : 250));
  const wind = h.wind < 7 ? 1 : 0.4;
  const rain = h.rainProb > 60 ? 0.5 : 1;
  return temp * sun * wind * rain;
}

export type HourVerdict = { ok: boolean; bee: number; reasons: string[] };

export function verdict(h: HourWx, scene: Scene): HourVerdict {
  const reasons: string[] = [];
  const bee = beeActivity(h, scene.kind);
  if (scene.windSource === 'forecast') {
    if (h.wind < WIND_MIN) reasons.push('штиль: риск инверсии');
    if (h.wind > WIND_MAX) reasons.push('ветер сильнее 4,5 м/с');
  }
  if (h.rainProb >= 40) reasons.push('дождь смоет препарат');
  if (h.temp > 27) reasons.push('жара: капли испаряются');
  if (bee >= 0.1) reasons.push('пчёлы летают');
  return { ok: reasons.length === 0, bee, reasons };
}

export type Window = { start: number; end: number; hours: HourWx[] };

export function windows(hours: HourWx[], scene: Scene): Window[] {
  const out: Window[] = [];
  let cur: Window | null = null;
  hours.forEach((h, i) => {
    if (verdict(h, scene).ok) {
      if (!cur) cur = { start: i, end: i, hours: [] };
      cur.end = i;
      cur.hours.push(h);
    } else if (cur) {
      out.push(cur);
      cur = null;
    }
  });
  if (cur) out.push(cur);
  return out;
}

export function stabilityAt(h: HourWx): number {
  if (h.rad > 300) return 0;
  if (h.rad > 50) return 0.4;
  return 1;
}

export const dirName = (d: number) => ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'][Math.round((((d % 360) + 360) % 360) / 45) % 8];
