// Полоса «Ветер» под картой: ползунки ветра и порывов, справа компас (тянуть или стрелки), ручной замер анемометра.
import { AnimatePresence, motion } from 'motion/react';
import { Gauge, RotateCcw, Wind } from 'lucide-react';
import { useRef } from 'react';
import NumberFlow from '@number-flow/react';
import { Chip, Slider } from './gs';
// откуда дует ветер, полным словом: «с востока», а не «с В»
const FROM = ['с севера', 'с северо-востока', 'с востока', 'с юго-востока', 'с юга', 'с юго-запада', 'с запада', 'с северо-запада'];
const fromName = (deg: number) => FROM[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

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
    <section className="gs-surface rounded-[18px] px-4 py-3 lg:py-2" aria-label="Ветер">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-5">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-2 text-[15px] text-ink">
            <Wind size={15} className="text-ink-2" aria-hidden /> {vent ? 'Поток' : 'Ветер'}
          </span>
          <div className="ml-auto flex items-center gap-1 lg:hidden">
            <Tools {...{ fromForecast, onReset, showMeasure, onMeasure }} />
          </div>
        </div>
        <Range label={vent ? 'Поток' : 'Скорость'} v={value.wind} min={0.2} max={vent ? 2 : 9} step={0.1} on={(x) => onChange({ wind: x, gust: Math.max(value.gust, x) })} />
        <Range label="Порывы" v={value.gust} min={0.2} max={vent ? 3 : 14} step={0.1} on={(x) => onChange({ gust: Math.max(x, value.wind) })} />
        <div className="flex items-center gap-3 lg:border-l lg:border-line-2 lg:pl-5">
          <Compass dir={value.dir} onChange={(d) => onChange({ dir: d })} />
          <p className="min-w-[96px] leading-tight">
            <span className="block text-[15px] text-ink num">
              <NumberFlow value={Math.round(value.dir)} suffix="°" />
            </span>
            <span className="block whitespace-nowrap text-[13px] text-ink-2">{vent ? 'вентиляция' : fromName(value.dir)}</span>
          </p>
          <div className="ml-auto hidden items-center gap-1 lg:flex">
            <Tools {...{ fromForecast, onReset, showMeasure, onMeasure }} />
          </div>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {showMeasure && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
            <div className="mb-1 mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 sm:grid-cols-5">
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

function Tools({ fromForecast, onReset, showMeasure, onMeasure }: Pick<Props, 'fromForecast' | 'onReset' | 'showMeasure' | 'onMeasure'>) {
  return (
    <>
      <Chip onClick={() => onMeasure(!showMeasure)} aria-pressed={showMeasure} aria-label="Ручной замер анемометра" title="Замер" className="size-8 max-lg:size-9" icon={<Gauge size={14} />} />
      {!fromForecast && <Chip onClick={onReset} aria-label="Вернуть прогноз" title="Вернуть прогноз" className="size-8 max-lg:size-9" icon={<RotateCcw size={14} />} />}
    </>
  );
}

// ползунок: подпись обычным регистром, дорожка, значение белым справа; на телефоне во всю ширину
function Range({ label, v, min, max, step, on }: { label: string; v: number; min: number; max: number; step: number; on: (x: number) => void }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="w-[68px] shrink-0 text-[14px] text-ink-2 lg:w-auto">{label}</span>
      <div className="min-w-0 flex-1 lg:w-[104px] lg:flex-none">
        <Slider value={v} min={min} max={max} step={step} onChange={on} label={label} valueText={`${ru1(v)} м/с`} pill={false} />
      </div>
      <span className="w-[58px] shrink-0 whitespace-nowrap text-[15px] text-ink num">
        {ru1(v)} <span className="text-[13px] text-ink-2">м/с</span>
      </span>
    </div>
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
      width="44"
      height="44"
      viewBox="-44 -44 88 88"
      role="slider"
      tabIndex={0}
      aria-label="Направление ветра, откуда дует"
      aria-valuemin={0}
      aria-valuemax={359}
      aria-valuenow={Math.round(dir)}
      aria-valuetext={`${Math.round(dir)} градусов, ${fromName(dir)}`}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        setFrom(e);
      }}
      onPointerMove={(e) => e.buttons && setFrom(e)}
      className="focus-ring shrink-0 cursor-grab touch-none rounded-full active:cursor-grabbing"
    >
      <defs>
        <radialGradient id="cmp-bg" cx="50%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#2A2C32" />
          <stop offset="100%" stopColor="#17181C" />
        </radialGradient>
      </defs>
      <circle r="42" fill="url(#cmp-bg)" stroke="rgba(255,255,255,0.11)" />
      {Array.from({ length: 24 }, (_, i) => (
        <line key={i} x1="0" y1={-40} x2="0" y2={i % 6 === 0 ? -33 : -37} stroke={i % 6 === 0 ? 'var(--color-ink-2)' : 'var(--color-ink-4)'} strokeWidth={i % 6 === 0 ? 2.4 : 1.4} transform={`rotate(${i * 15})`} />
      ))}
      {['С'].map((l, i) => (
        <text key={l} x={[0, 26, 0, -26][i]} y={[-15, 4, 30, 4][i]} fontSize="17" textAnchor="middle" fill={i === 0 ? 'var(--color-ink)' : 'var(--color-ink-3)'} fontFamily="Onest" fontWeight={600}>
          {l}
        </text>
      ))}
      <motion.g animate={{ rotate: dir + 180 }} transition={{ type: 'spring', stiffness: 300, damping: 26 }}>
        <path d="M0 -30 L6 -14 L0 -17 L-6 -14 Z" fill="var(--color-ink)" />
        <line x1="0" y1="-15" x2="0" y2="18" stroke="var(--color-ink)" strokeOpacity={0.7} strokeWidth="1.6" strokeLinecap="round" />
        <circle cy="22" r="2.2" fill="none" stroke="var(--color-ink)" strokeOpacity={0.7} strokeWidth="1.2" />
      </motion.g>
      <circle r="2.5" fill="var(--color-ink)" />
    </svg>
  );
}

function Num({ label, v, step, on }: { label: string; v: number; step: number; on: (x: number) => void }) {
  return (
    <label className="block">
      <span className="text-[13px] text-ink-3">{label}</span>
      <input type="number" inputMode="decimal" step={step} value={Number.isFinite(v) ? Math.round(v * 10) / 10 : ''} onChange={(e) => e.target.value !== '' && on(Number(e.target.value))} className="focus-ring mt-0.5 w-full rounded-md border border-line-2 bg-surface px-2.5 py-1.5 font-mono text-[13px] text-ink num" />
    </label>
  );
}
