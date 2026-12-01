// Живой ветер и ближайшее пчелобезопасное окно над демо-полем для карточки hero.
// Только чтение движка погоды (src/engine/weather.ts), прогноз Open-Meteo из браузера.
import { useEffect, useState } from 'react';
import { dirName, fetchLive, windows } from '../engine/weather';
import type { Scene } from '../engine/types';

export const FIELD_LAT = 54.78;
export const FIELD_LON = 69.05;

export type LiveWind =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'ok'; wind: number; dir: number; dirName: string; window: string | null };

const pad = (n: number) => String(n % 24).padStart(2, '0');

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
        const scene = { kind: 'field', windSource: 'forecast' } as unknown as Scene;
        const w = windows(hours, scene)[0];
        let label: string | null = null;
        if (w) {
          const a = hours[w.start];
          const b = hours[w.end];
          const day = a.t.slice(0, 10) === now.t.slice(0, 10) ? 'сегодня' : 'завтра';
          label = w.start === 0 ? `открыто до ${pad(b.hour + 1)}:00` : `${day} ${pad(a.hour)}:00-${pad(b.hour + 1)}:00`;
        }
        if (alive) setV({ state: 'ok', wind: now.wind, dir: now.windDir, dirName: dirName(now.windDir), window: label });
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
