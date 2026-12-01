// Безопасное окно на 48 часов: мини-график ветра на visx (MIT). Линия ветра, подсвеченное окно зелёным,
// порог 4,5 м/с пунктиром, полоска снизу - часы, когда летают пчёлы. Наведение - стеклянный тултип часа, клик подставляет погоду.
import { AreaClosed, LinePath } from '@visx/shape';
import { curveMonotoneX } from '@visx/curve';
import { scaleLinear } from '@visx/scale';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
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
const ru1 = (x: number) => x.toFixed(1).replace('.', ',');
const H = 64;
const PAD_T = 6;
const PAD_B = 8;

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
  const first = wins[0];
  const n = Math.max(1, hours.length);
  const maxWind = Math.max(WIND_MAX + 1.5, ...hours.map((h) => h.wind));
  const x = scaleLinear<number>({ domain: [0, n - 1], range: [0, w] });
  const y = scaleLinear<number>({ domain: [0, maxWind], range: [H - PAD_B, PAD_T] });
  const step = w / Math.max(1, n - 1);
  const midnight = hours.findIndex((h, i) => i > 0 && h.hour === 0);
  const verdicts = hours.map((h) => verdict(h, scene));
  const winSpan = first ? first.end - first.start + 1 : 0;
  const winDay = first ? (midnight > 0 && first.start >= midnight ? 'завтра' : 'сегодня') : '';
  const sceneKey = `${scene.id}-${hours[0]?.t ?? ''}`;

  const pick = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.round(((clientX - r.left) / r.width) * (n - 1))));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    onSelect(Math.max(0, Math.min(hours.length - 1, selected + d)));
  };
  const tipI = hover ?? null;
  const tip = tipI !== null ? hours[tipI] : null;
  const tipV = tipI !== null ? verdicts[tipI] : null;
  const inWin = (i: number) => wins.some((wn) => i >= wn.start && i <= wn.end);

  return (
    <section aria-label="Безопасное окно">
      <div className="flex items-center gap-2">
        <h2 className="cap">Безопасное окно</h2>
        <Hint side="right">Линия - ветер по часам. Можно: вечер и ночь, ветер 1,3-4,5 м/с (пунктир - верхний порог), без дождя (рекомендации extension-служб США). Светлая полоска снизу - пчёлы летают. Нажмите на час, чтобы подставить его погоду.</Hint>
        {scene.windSource === 'forecast' ? (
          <button type="button" onClick={() => onLive(!live)} aria-pressed={live} className="lg-chip press focus-ring ml-auto flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] text-ink-2 hover:text-ink max-lg:min-h-9">
            <span className={`size-1.5 rounded-full ${liveState === 'on' ? 'bg-leaf' : liveState === 'loading' ? 'animate-pulse bg-pollen' : liveState === 'error' ? 'bg-rust' : 'bg-ink-3'}`} />
            {live ? (liveState === 'error' ? 'нет сети' : 'Open-Meteo') : '48 ч'}
          </button>
        ) : (
          <span className="ml-auto text-[13px] text-ink-3">вентиляция</span>
        )}
      </div>

      <div className="mt-2 flex items-baseline gap-2 num">
        {first ? (
          <>
            <span className="text-[22px] font-medium leading-none tracking-[-0.02em] text-leaf">
              {hh(hours[first.start].hour)}:00 - {hh((hours[first.end].hour + 1) % 24)}:00
            </span>
            <span className="text-[13px] text-ink-3">
              {winDay}, {winSpan} ч
            </span>
          </>
        ) : (
          <span className="text-[17px] font-medium leading-none text-rust">окна нет 48 ч</span>
        )}
      </div>

      <div
        ref={ref}
        className="focus-ring relative mt-3 cursor-crosshair touch-none rounded"
        style={{ height: H }}
        role="slider"
        tabIndex={0}
        aria-label="Час прогноза"
        aria-valuemin={0}
        aria-valuemax={hours.length - 1}
        aria-valuenow={selected}
        aria-valuetext={hours[selected] ? `${hh(hours[selected].hour)}:00, ветер ${ru1(hours[selected].wind)} м/с${inWin(selected) ? ', в окне' : ''}` : ''}
        onKeyDown={onKey}
        onPointerMove={(e) => setHover(pick(e.clientX))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => onSelect(pick(e.clientX))}
      >
        <svg width={w} height={H} className="block overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="ws-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-ink-2)" stopOpacity={0.2} />
              <stop offset="100%" stopColor="var(--color-ink-2)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="ws-leaf" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-leaf)" stopOpacity={0.32} />
              <stop offset="100%" stopColor="var(--color-leaf)" stopOpacity={0.02} />
            </linearGradient>
            <clipPath id="ws-win">
              {wins.map((wn) => (
                <rect key={wn.start} x={x(wn.start) - step / 2} y={0} width={(wn.end - wn.start + 1) * step} height={H} />
              ))}
            </clipPath>
          </defs>

          {/* полночь */}
          {midnight > 0 && <line x1={x(midnight) - step / 2} x2={x(midnight) - step / 2} y1={0} y2={H} stroke="var(--color-line-2)" strokeDasharray="2 3" />}
          {/* порог ветра */}
          <line x1={0} x2={w} y1={y(WIND_MAX)} y2={y(WIND_MAX)} stroke="var(--color-line-3)" strokeOpacity={0.55} strokeDasharray="3 4" />

          {/* окна: подложка */}
          {wins.map((wn) => (
            <motion.rect key={`${sceneKey}-${wn.start}`} x={x(wn.start) - step / 2} y={0} width={(wn.end - wn.start + 1) * step} height={H - PAD_B + 2} rx={6} fill="var(--color-leaf-soft)" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0 : 0.5, duration: 0.4 }} />
          ))}

          <g key={sceneKey}>
            <AreaClosed data={hours} x={(_, i) => x(i)} y={(d) => y(d.wind)} yScale={y} curve={curveMonotoneX} fill="url(#ws-fill)" />
            <LinePath data={hours} x={(_, i) => x(i)} y={(d) => y(d.wind)} curve={curveMonotoneX}>
              {({ path }) => (
                <motion.path d={path(hours) ?? ''} fill="none" stroke="var(--color-ink-2)" strokeWidth={1.5} strokeLinecap="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }} />
              )}
            </LinePath>
            {/* в окне линия и заливка зелёные */}
            <g clipPath="url(#ws-win)">
              <AreaClosed data={hours} x={(_, i) => x(i)} y={(d) => y(d.wind)} yScale={y} curve={curveMonotoneX} fill="url(#ws-leaf)" />
              <LinePath data={hours} x={(_, i) => x(i)} y={(d) => y(d.wind)} curve={curveMonotoneX} stroke="var(--color-leaf)" strokeWidth={2.25} strokeLinecap="round" />
            </g>
          </g>

          {/* пчёлы летают: тонкая полоска по низу */}
          {hours.map((h, i) => (verdicts[i].bee >= 0.1 ? <rect key={h.t} x={x(i) - step / 2} y={H - 2} width={step + 0.5} height={2} fill="var(--color-pollen)" opacity={0.55} /> : null))}

          {/* выбранный час */}
          {hours[selected] && (
            <motion.g animate={{ x: x(selected) }} initial={false} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 36 }}>
              <line x1={0} x2={0} y1={0} y2={H - PAD_B} stroke="var(--color-ink)" strokeOpacity={0.5} />
              <circle cx={0} cy={y(hours[selected].wind)} r={4} fill="var(--color-ink)" stroke="var(--color-surface)" strokeWidth={2} />
            </motion.g>
          )}
          {/* наведение */}
          {tipI !== null && tipI !== selected && tip && (
            <g transform={`translate(${x(tipI)},0)`}>
              <line x1={0} x2={0} y1={0} y2={H - PAD_B} stroke="var(--color-ink-3)" strokeOpacity={0.6} />
              <circle cx={0} cy={y(tip.wind)} r={3} fill={inWin(tipI) ? 'var(--color-leaf)' : 'var(--color-ink-2)'} />
            </g>
          )}
        </svg>

        <AnimatePresence>
          {tip && tipV && tipI !== null && (
            <motion.div
              key="tip"
              className="glass pointer-events-none absolute bottom-[calc(100%+6px)] z-20 whitespace-nowrap rounded-[10px] px-2.5 py-1.5 text-[13px] leading-tight num"
              style={{ left: Math.max(0, Math.min(w - 150, x(tipI) - 75)) }}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              transition={{ duration: 0.15 }}
            >
              <span className="font-medium text-ink">{hh(tip.hour)}:00</span>
              <span className="ml-2 text-ink-2">{ru1(tip.wind)} м/с, {Math.round(tip.temp)}°</span>
              <span className={`mt-0.5 block ${inWin(tipI) ? 'text-leaf' : 'text-ink-3'}`}>{inWin(tipI) ? 'можно' : tipV.reasons[0] ?? 'нельзя'}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="relative mt-1.5 h-4 text-[13px] leading-4 text-ink-3 num" aria-hidden>
        <span className="absolute left-0">сегодня</span>
        {hours.map((h, i) => (h.hour % 6 === 0 && h.hour !== 0 && x(i) > 64 && x(i) < w - 10 && !(midnight > 0 && x(i) > x(midnight) - 16 && x(i) < x(midnight) + 54) ? <span key={h.t} className="absolute -translate-x-1/2" style={{ left: x(i) }}>{hh(h.hour)}</span> : null))}
        {midnight > 0 && (
          <span className="absolute pl-1" style={{ left: x(midnight) - step / 2 }}>
            завтра
          </span>
        )}
      </div>
    </section>
  );
}
