// Безопасное окно на 48 часов: столбик = час, высота = ветер, подсвеченный блок = окно без пчёл.
import { motion, useReducedMotion } from 'motion/react';
import { Check } from 'lucide-react';
import { Hint } from './ui';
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

const hh = (h: number) => String(h).padStart(2, '0');

export default function WeatherStrip({ hours, scene, selected, onSelect, live, liveState, onLive }: Props) {
  const reduce = useReducedMotion();
  const wins = windows(hours, scene);
  const first = wins[0];
  const n = hours.length || 1;
  const maxWind = Math.max(WIND_MAX + 1.5, ...hours.map((h) => h.wind));
  const midnight = hours.findIndex((h, i) => i > 0 && h.hour === 0);
  const winL = first ? (first.start / n) * 100 : 0;
  const winW = first ? ((first.end - first.start + 1) / n) * 100 : 0;
  const pillX = Math.min(82, Math.max(18, winL + winW / 2));

  const onKey = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    onSelect(Math.max(0, Math.min(hours.length - 1, selected + d)));
  };

  return (
    <section aria-label="Безопасное окно">
      <div className="flex items-center gap-2">
        <h2 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-ink">Безопасное окно</h2>
        <Hint side="right">Столбик - час, высота - ветер. Можно: вечер и ночь, ветер 1,3-4,5 м/с, без дождя (рекомендации extension-служб США). Медовым - пчёлы летают. Нажмите на час, чтобы подставить его погоду.</Hint>
        {scene.windSource === 'forecast' ? (
          <button
            type="button"
            onClick={() => onLive(!live)}
            aria-pressed={live}
            className="press focus-ring ml-auto flex items-center gap-1.5 rounded-full border border-line-2 px-2.5 py-1 text-[12px] text-ink-2 hover:border-ink-3 max-lg:min-h-9"
          >
            <span className={`size-1.5 rounded-full ${liveState === 'on' ? 'bg-leaf' : liveState === 'loading' ? 'animate-pulse bg-pollen' : liveState === 'error' ? 'bg-rust' : 'bg-ink-3'}`} />
            {live ? (liveState === 'error' ? 'нет сети' : 'Open-Meteo') : '48 ч'}
          </button>
        ) : (
          <span className="ml-auto text-[12px] text-ink-3">вентиляция</span>
        )}
      </div>

      <div className="relative mt-9">
        {first ? (
          <>
            <div className="pointer-events-none absolute -inset-y-1.5 rounded-[10px] border border-leaf/60 bg-leaf-soft" style={{ left: `calc(${winL}% - 3px)`, width: `calc(${winW}% + 4px)` }} />
            <div className="pointer-events-none absolute -top-8 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-leaf/60 bg-surface px-2.5 py-0.5 font-mono text-[12px] text-leaf num" style={{ left: `${pillX}%` }}>
              <Check size={12} strokeWidth={2.5} />
              {hh(hours[first.start].hour)}:00 - {hh((hours[first.end].hour + 1) % 24)}:00
            </div>
          </>
        ) : (
          <div className="absolute -top-8 left-0 text-[12.5px] text-rust">окна нет</div>
        )}
        <div className="relative flex h-[52px] items-end gap-[2px] focus-ring rounded" role="slider" tabIndex={0} aria-label="Час прогноза" aria-valuemin={0} aria-valuemax={hours.length - 1} aria-valuenow={selected} aria-valuetext={hours[selected] ? `${hh(hours[selected].hour)}:00, ветер ${hours[selected].wind} м/с` : ''} onKeyDown={onKey}>
          {hours.map((h, i) => {
            const vv = verdict(h, scene);
            const inWin = wins.some((w) => i >= w.start && i <= w.end);
            const hgt = 12 + (h.wind / maxWind) * 40;
            const col = inWin ? 'bg-leaf' : vv.bee >= 0.1 ? 'bg-pollen/70' : 'bg-ink-3/35';
            return (
              <button
                key={h.t}
                type="button"
                tabIndex={-1}
                title={`${hh(h.hour)}:00, ветер ${h.wind.toFixed(1).replace('.', ',')} м/с, ${Math.round(h.temp)}°${vv.ok ? '' : `, ${vv.reasons[0]}`}`}
                onClick={() => onSelect(i)}
                className="group relative flex h-full flex-1 items-end"
              >
                <motion.span
                  className={`w-full rounded-full ${col} ${i === selected ? 'outline-2 outline-offset-2 outline-ink' : 'group-hover:brightness-125'}`}
                  initial={{ height: reduce ? hgt : 4 }}
                  animate={{ height: hgt }}
                  transition={{ delay: reduce ? 0 : i * 0.006, type: 'spring', stiffness: 300, damping: 30 }}
                />
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative mt-3 h-8 font-mono text-[11px] text-ink-3 num" aria-hidden>
        {hours.map((h, i) =>
          h.hour % 6 === 0 ? (
            <span key={h.t} className="absolute top-0 -translate-x-1/2" style={{ left: `${((i + 0.5) / n) * 100}%` }}>
              {hh(h.hour)}
            </span>
          ) : null,
        )}
        <span className="absolute bottom-0 left-0 font-sans text-[12px]">сегодня</span>
        {midnight > 0 && (
          <span className="absolute bottom-0 border-l border-line-2 pl-1.5 font-sans text-[12px]" style={{ left: `${(midnight / n) * 100}%` }}>
            завтра
          </span>
        )}
      </div>
    </section>
  );
}
