// Окно 48 ч: одна тонкая шкала суток, окна вылета подсвечены сегментами, точка - выбранный час.
// Без осей и площади. Клик или стрелки выбирают час и подставляют его погоду.
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { HourWx, Scene } from '../engine/types';
import { verdict, windows } from '../engine/weather';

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
const ru1 = (x: number) => x.toFixed(1).replace('.', ',');
const H = 28;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(120, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export default function WeatherStrip({ hours, scene, selected, onSelect, live, liveState, onLive }: Props) {
  const reduce = useReducedMotion();
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const wins = windows(hours, scene);
  const n = Math.max(1, hours.length);
  const step = w / n;
  const cx = (i: number) => (i + 0.5) * step;
  const midnight = hours.findIndex((h, i) => i > 0 && h.hour === 0);
  const inWin = (i: number) => wins.some((wn) => i >= wn.start && i <= wn.end);
  const sceneKey = `${scene.id}-${hours[0]?.t ?? ''}`;

  const pick = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.floor(((clientX - r.left) / r.width) * n)));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    onSelect(Math.max(0, Math.min(hours.length - 1, selected + d)));
  };
  const label = (i: number) => {
    const h = hours[i];
    if (!h) return '';
    return `${hh(h.hour)}:00, ${ru1(h.wind)} м/с, ${inWin(i) ? 'можно' : verdict(h, scene).reasons[0] ?? 'нельзя'}`;
  };
  const tipI = hover !== null && hover !== selected ? hover : null;

  return (
    <div>
      <div
        ref={ref}
        className="focus-ring relative cursor-pointer touch-none rounded-[6px]"
        style={{ height: H }}
        role="slider"
        tabIndex={0}
        aria-label="Час прогноза, окна вылета выделены"
        aria-valuemin={0}
        aria-valuemax={hours.length - 1}
        aria-valuenow={selected}
        aria-valuetext={label(selected)}
        onKeyDown={onKey}
        onPointerMove={(e) => setHover(pick(e.clientX))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => onSelect(pick(e.clientX))}
      >
        {/* шкала суток */}
        <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line-2" aria-hidden />
        {/* полночь */}
        {midnight > 0 && <span className="absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-line-3" style={{ left: midnight * step }} aria-hidden />}
        {/* окна вылета */}
        {wins.map((wn) => (
          <motion.span
            key={`${sceneKey}-${wn.start}`}
            className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-leaf"
            style={{ left: wn.start * step + 1, width: Math.max(3, (wn.end - wn.start + 1) * step - 2) }}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
            aria-hidden
          />
        ))}
        {/* наведение */}
        {tipI !== null && <span className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-3" style={{ left: cx(tipI) }} aria-hidden />}
        {/* выбранный час */}
        {hours[selected] && (
          <motion.span
            className="absolute left-0 top-1/2 -ml-[5px] -mt-[5px] size-[10px] rounded-full border-2 border-surface bg-ink"
            animate={{ x: cx(selected) }}
            initial={false}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 36 }}
            aria-hidden
          />
        )}
        {tipI !== null && (
          <span className="pointer-events-none absolute bottom-[calc(100%+2px)] z-20 whitespace-nowrap rounded-[6px] border border-line bg-surface-2 px-2 py-1 text-[13px] text-ink" style={{ left: Math.max(0, Math.min(w - 190, cx(tipI) - 60)) }} aria-hidden>
            {label(tipI)}
          </span>
        )}
      </div>

      <div className="relative mt-1 flex h-5 items-center text-[13px] text-ink-3">
        {!(midnight > 0 && midnight * step < 72) && <span aria-hidden>сегодня</span>}
        {midnight > 0 && (
          <span className="absolute" style={{ left: midnight * step + 4 }} aria-hidden>
            завтра
          </span>
        )}
        {scene.windSource === 'forecast' ? (
          <button type="button" onClick={() => onLive(!live)} aria-pressed={live} className="focus-ring ml-auto flex items-center gap-1.5 rounded-[6px] text-ink-3 transition-colors hover:text-ink max-lg:min-h-9">
            <span className={`size-1.5 rounded-full ${liveState === 'on' ? 'bg-leaf' : liveState === 'loading' ? 'animate-pulse bg-ink-2' : liveState === 'error' ? 'bg-plume' : 'bg-ink-4'}`} />
            {live ? (liveState === 'error' ? 'нет сети' : 'Open-Meteo') : 'прогноз 48 ч'}
          </button>
        ) : (
          <span className="ml-auto">вентиляция</span>
        )}
      </div>
    </div>
  );
}
