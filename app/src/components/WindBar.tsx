// «А если ветер»: живые ползунки ветра, порывов и направления прямо под картой + ручной замер анемометра.
import { AnimatePresence, motion } from 'motion/react';
import { Gauge, RotateCcw } from 'lucide-react';
import { dirName } from '../engine/weather';

export type Anemo = { wind: number; gust: number; dir: number; temp: number; rh: number };

type Props = {
  value: Anemo;
  fromForecast: boolean;
  vent: boolean;
  risk: number;
  riskText: { t: string; c: string };
  onChange: (v: Partial<Anemo>) => void;
  onReset: () => void;
  showMeasure: boolean;
  onMeasure: (v: boolean) => void;
};

export default function WindBar({ value, fromForecast, vent, risk, riskText, onChange, onReset, showMeasure, onMeasure }: Props) {
  const tone = riskText.c === 'safe' ? 'bg-safe text-white' : riskText.c === 'warn' ? 'bg-pollen text-ink' : 'bg-rust text-white';
  return (
    <div className="rounded-2xl bg-surface-2 px-3 py-3 sm:px-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-medium uppercase tracking-[0.08em] text-ink-3">А если ветер</span>
        <span className="text-[12px] text-ink-3">{fromForecast ? 'из прогноза на выбранный час' : 'ручной сценарий'}</span>
        <div className="ml-auto flex items-center gap-1.5">
          <motion.span key={riskText.c} initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={`rounded-full px-2.5 py-1 text-[12px] font-medium num ${tone}`} title="Пчелиный риск-балл предписания">
            Риск для пасеки {risk}: {riskText.t}
          </motion.span>
          {!fromForecast && (
            <button type="button" onClick={onReset} className="press focus-ring grid size-7 place-items-center rounded-full text-ink-3 max-lg:size-9 hover:bg-surface hover:text-ink" aria-label="Вернуть прогноз">
              <RotateCcw size={14} />
            </button>
          )}
          <button type="button" onClick={() => onMeasure(!showMeasure)} aria-pressed={showMeasure} className={`press focus-ring flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] max-lg:min-h-9 ${showMeasure ? 'bg-ink text-surface' : 'border border-line text-ink-2 hover:bg-surface'}`}>
            <Gauge size={13} /> Замер
          </button>
        </div>
      </div>
      <div className="grid gap-x-5 gap-y-2 sm:grid-cols-3">
        <Range label={vent ? 'Поток вентиляции' : 'Ветер'} v={value.wind} min={0.2} max={vent ? 2 : 9} step={0.1} unit="м/с" on={(x) => onChange({ wind: x, gust: Math.max(value.gust, x) })} />
        <Range label="Порывы" v={value.gust} min={0.2} max={vent ? 3 : 14} step={0.1} unit="м/с" on={(x) => onChange({ gust: Math.max(x, value.wind) })} />
        <Range label="Откуда" v={value.dir} min={0} max={359} step={1} unit={`° ${dirName(value.dir)}`} on={(x) => onChange({ dir: x })} fmt={(x) => String(Math.round(x))} />
      </div>
      <AnimatePresence initial={false}>
        {showMeasure && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }} className="overflow-hidden">
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 sm:grid-cols-5">
              <Num label="Ветер, м/с" v={value.wind} step={0.1} on={(x) => onChange({ wind: x })} />
              <Num label="Порывы, м/с" v={value.gust} step={0.1} on={(x) => onChange({ gust: x })} />
              <Num label="Откуда, °" v={value.dir} step={1} on={(x) => onChange({ dir: ((x % 360) + 360) % 360 })} />
              <Num label="Температура, °C" v={value.temp} step={0.5} on={(x) => onChange({ temp: x })} />
              <Num label="Влажность, %" v={value.rh} step={1} on={(x) => onChange({ rh: Math.max(5, Math.min(100, x)) })} />
            </div>
            <p className="mt-2 text-[11.5px] text-ink-3">Данные ручного анемометра на краю поля. Жарко и сухо: капли испаряются, мелеют и улетают дальше, модель это учитывает.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Range({ label, v, min, max, step, unit, on, fmt }: { label: string; v: number; min: number; max: number; step: number; unit: string; on: (x: number) => void; fmt?: (x: number) => string }) {
  const pct = ((v - min) / (max - min)) * 100;
  return (
    <label className="block">
      <div className="mb-1 flex items-baseline justify-between text-[12.5px]">
        <span className="text-ink-3">{label}</span>
        <span className="font-mono text-ink num">{fmt ? fmt(v) : v.toFixed(1).replace('.', ',')} {unit}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(Number(e.target.value))} className="sb-range w-full" style={{ background: `linear-gradient(90deg, var(--color-wind) ${pct}%, var(--color-line) ${pct}%)` }} />
    </label>
  );
}

function Num({ label, v, step, on }: { label: string; v: number; step: number; on: (x: number) => void }) {
  return (
    <label className="block">
      <span className="text-[11.5px] text-ink-3">{label}</span>
      <input type="number" inputMode="decimal" step={step} value={Number.isFinite(v) ? Math.round(v * 10) / 10 : ''} onChange={(e) => e.target.value !== '' && on(Number(e.target.value))} className="focus-ring mt-0.5 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-[13px] text-ink num" />
    </label>
  );
}
