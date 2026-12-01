import { motion } from 'motion/react';
import type { HourWx, Scene } from '../engine/types';
import { verdict, windows, WIND_MAX } from '../engine/weather';

type Props = {
  hours: HourWx[];
  scene: Scene;
  selected: number;
  onSelect: (i: number) => void;
  live: boolean;
  liveState: 'off' | 'loading' | 'on' | 'error';
  onLive: (v: boolean) => void;
};

const fmt = (h: number) => `${String(h).padStart(2, '0')}:00`;

export default function WeatherStrip({ hours, scene, selected, onSelect, live, liveState, onLive }: Props) {
  const wins = windows(hours, scene);
  const first = wins[0];
  const maxWind = Math.max(WIND_MAX + 1.5, ...hours.map((h) => h.wind));
  const sel = hours[selected];
  const v = sel ? verdict(sel, scene) : null;
  const dayLabel = (i: number) => (hours[i]?.t ?? '').slice(5, 10).split('-').reverse().join('.');

  return (
    <div className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[12px] font-medium uppercase tracking-[0.08em] text-ink-3">Пчелобезопасное окно</div>
          <div className="mt-1 font-display text-[19px] font-semibold leading-tight text-ink sm:text-[22px]">
            {first ? (
              <>
                {first.start >= 24 ? 'Завтра' : 'Сегодня'} {fmt(hours[first.start].hour)} - {fmt((hours[first.end].hour + 1) % 24)}
              </>
            ) : (
              'Окна нет в ближайшие 48 часов'
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {scene.windSource === 'forecast' ? (
            <button
              type="button"
              onClick={() => onLive(!live)}
              className="press focus-ring flex items-center gap-2 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-[12.5px] text-ink-2 hover:bg-surface"
              aria-pressed={live}
            >
              <span className={`size-2 rounded-full ${liveState === 'on' ? 'bg-mist' : liveState === 'loading' ? 'animate-pulse bg-pollen' : liveState === 'error' ? 'bg-rust' : 'bg-line-2'}`} />
              {live ? (liveState === 'error' ? 'Нет сети, сезонный прогноз' : 'Живой прогноз Open-Meteo') : `Прогноз на ${dayLabel(0)}`}
            </button>
          ) : (
            <span className="rounded-full border border-line bg-surface-2 px-3 py-1.5 text-[12.5px] text-ink-2">Климат теплицы, поток вентиляции</span>
          )}
        </div>
      </div>

      <div className="mt-4 overflow-x-auto scrollbar-none">
        <div className="flex min-w-[640px] items-end gap-[3px]" role="listbox" aria-label="Часы прогноза">
          {hours.map((h, i) => {
            const vv = verdict(h, scene);
            const inWin = wins.some((w) => i >= w.start && i <= w.end);
            const hgt = 14 + (h.wind / maxWind) * 44;
            const col = inWin ? 'bg-mist' : vv.bee >= 0.1 ? 'bg-pollen' : 'bg-line-2';
            return (
              <button
                key={h.t}
                type="button"
                role="option"
                aria-selected={i === selected}
                title={`${fmt(h.hour)}: ветер ${h.wind} м/с, ${Math.round(h.temp)}°, ${vv.ok ? 'можно' : vv.reasons.join(', ')}`}
                onClick={() => onSelect(i)}
                className="group relative flex flex-1 flex-col items-center gap-1 focus-ring rounded"
              >
                <motion.span
                  className={`w-full rounded-[3px] ${col} ${i === selected ? 'ring-2 ring-ink ring-offset-1 ring-offset-surface' : 'opacity-80 group-hover:opacity-100'}`}
                  initial={{ height: 6 }}
                  animate={{ height: hgt }}
                  transition={{ delay: i * 0.008, type: 'spring', stiffness: 300, damping: 30 }}
                />
                <span className={`font-mono text-[9.5px] num ${h.hour % 3 === 0 ? 'text-ink-3' : 'text-transparent'}`}>{String(h.hour).padStart(2, '0')}</span>
                {h.hour === 0 && i > 0 && <span className="absolute -top-1 left-0 h-[72px] w-px -translate-x-[2px] bg-line-2" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-ink-3">
        <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-[2px] bg-mist" />можно распылять</span>
        <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-[2px] bg-pollen" />пчёлы летают</span>
        <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-[2px] bg-line-2" />ветер, штиль или дождь</span>
        <span className="ml-auto text-ink-3">высота столбика = ветер</span>
      </div>

      {sel && v && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-[13px]">
          <span className="font-mono num text-ink">{dayLabel(selected)} {fmt(sel.hour)}</span>
          <span className="text-ink-3">ветер {sel.wind.toFixed(1).replace('.', ',')} м/с, {Math.round(sel.temp)}°, дождь {sel.rainProb}%</span>
          <span className={`ml-auto rounded-full px-2 py-0.5 text-[12px] font-medium ${v.ok ? 'bg-mist-soft text-mist' : 'bg-rust-soft text-rust'}`}>
            {v.ok ? 'подходит' : v.reasons[0]}
          </span>
        </div>
      )}
      <p className="mt-2 text-[11.5px] leading-snug text-ink-3">
        Правила: вечер и ночь, ветер 1,3-4,5 м/с, без дождя (рекомендации extension-служб США). Активность пчёл по температуре и солнцу - оценка прототипа.
      </p>
    </div>
  );
}
