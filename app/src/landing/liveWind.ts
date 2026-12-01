// Живой ветер над демо-полем: одна строка с кнопкой «подставить» в секции «Подвиньте ветер».
// Карточка hero показывает только сценарий демо-поля (DEMO_WX), живого ветра в ней нет.
// Живое окно не показываем: в межсезонье пчёлы не летают, и правило даёт окно почти на сутки, это читается как ошибка.
import { useEffect, useState } from 'react';
import { dirName, fetchLive } from '../engine/weather';

export const FIELD_LAT = 54.78;
export const FIELD_LON = 69.05;

/**
 * Условия демо-сцены «Подсолнечник» в 21:00 (seedForecast в engine/weather.ts, тот же расчёт, что в приложении):
 * ветер 2,6 м/с с востока, окно по правилам 21:00-24:00. Совпадает с hackathon/03-pitch-brief.md.
 */
export const DEMO_WX = { hour: '21:00', wind: 2.6, dir: 88, window: '21:00-24:00' };

const FROM = ['с севера', 'с северо-востока', 'с востока', 'с юго-востока', 'с юга', 'с юго-запада', 'с запада', 'с северо-запада'];
/** Откуда дует ветер по метеорологическому азимуту: 0° - с севера. */
export const fromName = (deg: number) => FROM[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

export type LiveWind =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'ok'; wind: number; dir: number; dirName: string };

export function useLiveWind(): LiveWind {
  const [v, setV] = useState<LiveWind>({ state: 'loading' });
  useEffect(() => {
    const ac = new AbortController();
    let alive = true;
    const timer = setTimeout(() => ac.abort(), 8000);
    fetchLive(FIELD_LAT, FIELD_LON, ac.signal)
      .then((hours) => {
        if (!hours.length) throw new Error('empty');
        const now = hours[0];
        if (alive) setV({ state: 'ok', wind: now.wind, dir: now.windDir, dirName: dirName(now.windDir) });
      })
      .catch(() => alive && setV({ state: 'error' }))
      .finally(() => clearTimeout(timer));
    return () => {
      alive = false;
      clearTimeout(timer);
      ac.abort();
    };
  }, []);
  return v;
}
