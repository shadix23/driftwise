// Полоса «Ветер» под картой: ползунки ветра и порывов, справа компас (тянуть или стрелки), ручной замер анемометра.
import { AnimatePresence, motion } from 'motion/react';
import { Gauge, RotateCcw, Wind } from 'lucide-react';
import { useRef } from 'react';
import { dirName } from '../engine/weather';

export type Anemo = { wind: number; gust: number; dir: number; temp: number; rh: number };

type Props = {
  value: Anemo;
  fromForecast: boolean;
  vent: boolean;
  onChange: (v: Partial<Anemo>) => void;
  onReset: () => void;
  showMeasure: boolean;
  onMeasure: (v: boolean) => void;
};

const ru1 = (x: number) => x.toFixed(1).replace('.', ',');

export default function WindBar({ value, fromForecast, vent, onChange, onReset, showMeasure, onMeasure }: Props) {
  return (
    <section className="card px-4 py-3.5 sm:px-5" aria-label="Ветер">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-6">
        <div className="flex items-center gap-2.5 md:w-[104px] md:shrink-0 md:flex-col md:items-start md:gap-2">
          <span className="flex items-center gap-2 font-display text-[17px] font-semibold tracking-[-0.015em] text-ink">
            <Wind size={20} className="text-wind" /> Ветер
          </span>
          <div className="ml-auto flex items-center gap-1 md:ml-0">
            <button type="button" onClick={() => onMeasure(!showMeasure)} aria-pressed={showMeasure} aria-label="Ручной замер анемометра" title="Замер" className={`press focus-ring grid size-8 place-items-center rounded-full border max-lg:size-9 ${showMeasure ? 'border-ink bg-ink text-bg' : 'border-line-2 text-ink-3 hover:text-ink'}`}>
              <Gauge size={14} />
            </button>
            {!fromForecast && (
              <button type="button" onClick={onReset} aria-label="Вернуть прогноз" title="Вернуть прогноз" className="press focus-ring grid size-8 place-items-center rounded-full border border-line-2 text-ink-3 hover:text-ink max-lg:size-9">
                <RotateCcw size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="grid min-w-0 flex-1 gap-3.5">
          <Range label={vent ? 'Поток' : 'Ветер'} v={value.wind} min={0.2} max={vent ? 2 : 9} step={0.1} on={(x) => onChange({ wind: x, gust: Math.max(value.gust, x) })} />
          <Range label="Порывы" v={value.gust} min={0.2} max={vent ? 3 : 14} step={0.1} on={(x) => onChange({ gust: Math.max(x, value.wind) })} />
        </div>

        <div className="flex items-center gap-4 border-line md:border-l md:pl-6">
          <Compass dir={value.dir} onChange={(d) => onChange({ dir: d })} />
          <div className="leading-tight">
            <div className="font-display text-[26px] font-semibold tracking-[-0.03em] text-ink num">{Math.round(value.dir)}°</div>
            <div className="mt-1 text-[13px] text-ink-3">{vent ? 'вентиляция' : `с ${dirName(value.dir)}`}</div>
          </div>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {showMeasure && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-5">
              <Num label="Ветер, м/с" v={value.wind} step={0.1} on={(x) => onChange({ wind: x })} />
              <Num label="Порывы, м/с" v={value.gust} step={0.1} on={(x) => onChange({ gust: x })} />
              <Num label="Откуда, °" v={value.dir} step={1} on={(x) => onChange({ dir: ((x % 360) + 360) % 360 })} />
              <Num label="Температура, °C" v={value.temp} step={0.5} on={(x) => onChange({ temp: x })} />
              <Num label="Влажность, %" v={value.rh} step={1} on={(x) => onChange({ rh: Math.max(5, Math.min(100, x)) })} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function Range({ label, v, min, max, step, on }: { label: string; v: number; min: number; max: number; step: number; on: (x: number) => void }) {
  const pct = ((v - min) / (max - min)) * 100;
  return (
    <label className="grid grid-cols-[64px_74px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[72px_84px_minmax(0,1fr)]">
      <span className="text-[14px] text-ink-2">{label}</span>
      <span className="font-display text-[15px] font-medium text-ink num">
        {ru1(v)} <span className="text-[13px] text-ink-3">м/с</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(Number(e.target.value))} className="sb-range w-full" style={{ background: `linear-gradient(90deg, var(--color-wind) ${pct}%, var(--color-line-2) ${pct}%)` }} />
    </label>
  );
}

// компас: стрелка показывает, куда дует; тянуть мышью или пальцем, стрелки клавиатуры по 5°
function Compass({ dir, onChange }: { dir: number; onChange: (d: number) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const setFrom = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const a = (Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180) / Math.PI;
    onChange(Math.round((a + 180 + 360) % 360));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 5 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -5 : 0;
    if (!d) return;
    e.preventDefault();
    onChange((Math.round(dir) + d + 360) % 360);
  };
  return (
    <svg
      ref={ref}
      width="72"
      height="72"
      viewBox="-42 -42 84 84"
      role="slider"
      tabIndex={0}
      aria-label="Направление ветра, откуда дует"
      aria-valuemin={0}
      aria-valuemax={359}
      aria-valuenow={Math.round(dir)}
      aria-valuetext={`${Math.round(dir)} градусов, с ${dirName(dir)}`}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        setFrom(e);
      }}
      onPointerMove={(e) => e.buttons && setFrom(e)}
      className="focus-ring shrink-0 cursor-grab touch-none rounded-full active:cursor-grabbing"
    >
      <circle r="40" fill="var(--color-surface-2)" stroke="var(--color-line-2)" />
      {Array.from({ length: 36 }, (_, i) => (
        <line key={i} x1="0" y1={-40} x2="0" y2={i % 9 ? -36.5 : -34} stroke="var(--color-ink-3)" strokeWidth={i % 9 ? 0.6 : 1.3} transform={`rotate(${i * 10})`} />
      ))}
      {['С', 'В', 'Ю', 'З'].map((l, i) => (
        <text key={l} x={[0, 26, 0, -26][i]} y={[-22, 4, 30, 4][i]} fontSize="10" textAnchor="middle" fill="var(--color-ink-2)" fontFamily="Onest" fontWeight={600}>
          {l}
        </text>
      ))}
      <motion.g animate={{ rotate: dir + 180 }} transition={{ type: 'spring', stiffness: 300, damping: 26 }}>
        <circle r="26" fill="none" />
        <path d="M0 -26 L7 -8 L0 -12 L-7 -8 Z" fill="var(--color-wind)" />
        <line x1="0" y1="-10" x2="0" y2="20" stroke="var(--color-wind)" strokeWidth="2" strokeLinecap="round" />
      </motion.g>
      <circle r="3" fill="var(--color-ink)" />
    </svg>
  );
}

function Num({ label, v, step, on }: { label: string; v: number; step: number; on: (x: number) => void }) {
  return (
    <label className="block">
      <span className="text-[13px] text-ink-3">{label}</span>
      <input type="number" inputMode="decimal" step={step} value={Number.isFinite(v) ? Math.round(v * 10) / 10 : ''} onChange={(e) => e.target.value !== '' && on(Number(e.target.value))} className="focus-ring mt-0.5 w-full rounded-[14px] border border-line bg-surface-2 px-2.5 py-1.5 font-mono text-[13px] text-ink num" />
    </label>
  );
}
