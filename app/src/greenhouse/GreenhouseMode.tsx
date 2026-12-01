// Режим «Теплица» целиком: вид сверху и сутки климата слева, план справа. Самодостаточный компонент:
// подключается в App.tsx одной строкой, когда появится переключатель «Поле / Теплица».
import { useMemo, useState } from 'react';
import { REMOVE_DAYS_DEFAULT, beePlan, type ProductCat } from '../engine/greenhouse/bees.ts';
import { climateReport } from '../engine/greenhouse/climate.ts';
import { DEMO_CLIMATE, DEMO_HOUSE } from '../engine/greenhouse/demo.ts';
import { computeFlow } from '../engine/greenhouse/flow.ts';
import { HIVE_BUFFER_M, planForMode, planGreenhouse } from '../engine/greenhouse/plan.ts';
import type { ClimateHour, GhCrop, House, VentMode } from '../engine/greenhouse/types.ts';
import { ClimateStrip } from './ClimateStrip.tsx';
import { GreenhousePanel } from './GreenhousePanel.tsx';
import { GreenhouseTop } from './GreenhouseTop.tsx';
import { CROP_LABEL, GH_THEME, ru } from './labels.ts';
import { PhotoStep } from './PhotoStep.tsx';
import { ArrowUpRight, ChevronLeft } from 'lucide-react';

export const GH_STEPS = ['Фото', 'Очаги', 'Поток', 'План', 'Шмели и климат'] as const;

export default function GreenhouseMode({ house: base = DEMO_HOUSE, climate: series = DEMO_CLIMATE }: { house?: House; climate?: ClimateHour[] }) {
  const [crop, setCrop] = useState<GhCrop>(base.crop);
  const house = useMemo(() => ({ ...base, crop }), [base, crop]);
  const best = useMemo(() => planGreenhouse(base), [base]);
  const [mode, setMode] = useState<VentMode>(best.mode);
  const [product, setProduct] = useState<ProductCat>('close');
  const [days, setDays] = useState(REMOVE_DAYS_DEFAULT);
  // норма раствора: параметр хозяйства (источника нет), литры пересчитываются линейно, облако от нормы не зависит
  const [rate, setRate] = useState(base.rateLM2);
  const [selected, setSelected] = useState<string | null>(null);
  // сценарий: фото -> очаги -> поток вентиляции -> план по рядам -> окно для шмелей и микроклимат
  const [step, setStep] = useState(0);
  const go = (n: number) => {
    const k = ((n % GH_STEPS.length) + GH_STEPS.length) % GH_STEPS.length;
    setStep(k);
    if (k === 2) setMode('haf'); // как воздух ходит сейчас
    if (k === 3) setMode(best.mode); // план выбирает режим сам
    if (k < 2) setSelected(null);
  };

  const raw = useMemo(() => (mode === best.mode ? best : planForMode(base, mode)), [base, best, mode]);
  const plan = useMemo(() => {
    const k = rate / base.rateLM2;
    if (k === 1) return raw;
    return { ...raw, stops: raw.stops.map((s) => ({ ...s, liters: s.liters * k })), smart: { ...raw.smart, liters: raw.smart.liters * k }, blanket: { ...raw.blanket, liters: raw.blanket.liters * k } };
  }, [raw, rate, base.rateLM2]);
  const flow = useMemo(() => computeFlow(base, mode), [base, mode]);
  const climate = useMemo(() => climateReport(series, crop), [series, crop]);
  const bees = useMemo(() => beePlan(house, plan, climate, product, days), [house, plan, climate, product, days]);

  // доля выпуска в буфере каждого улья
  const hiveLoad = useMemo(() => {
    const out: Record<string, number> = {};
    const L = plan.smart.liters || 1;
    for (const b of base.hives) {
      let s = 0;
      for (let r = 0; r < flow.rows; r++)
        for (let c = 0; c < flow.cols; c++) {
          if (Math.hypot((c + 0.5) * flow.cellM - b.x, (r + 0.5) * flow.cellM - b.y) <= HIVE_BUFFER_M) s += plan.dep[r * flow.cols + c];
        }
      out[b.id] = s / L;
    }
    return out;
  }, [base, plan, flow]);

  const last = step === GH_STEPS.length - 1;
  return (
    <div style={GH_THEME} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6">
      <div className="min-w-0 space-y-5">
        <div className="min-w-0">
          <div className="mb-3 flex items-center gap-3">
            <h2 className="min-w-0 flex-1 text-balance leading-snug sm:truncate text-[17px] font-medium tracking-[-0.02em] text-ink sm:text-[19px]">Теплица 1, {CROP_LABEL[crop].toLowerCase()}<span className="max-sm:hidden">, </span><span className="num max-sm:mt-0.5 max-sm:block max-sm:text-[13px] max-sm:font-normal max-sm:tracking-normal max-sm:text-ink-2">{base.lengthM}×{ru(base.spans * base.spanW)} м</span></h2>
            {/* шаг штрихами, как внизу hero на лендинге: текущий ледяной */}
            <span role="img" className="flex shrink-0 items-center gap-1" aria-label={`Шаг ${step + 1} из ${GH_STEPS.length}`} aria-live="polite">
              {GH_STEPS.map((t, k) => (
                <i key={t} className={`block h-[2px] w-3.5 rounded-full transition-colors duration-300 ${k === step ? 'bg-ink' : k < step ? 'bg-ink-3' : 'bg-line-2'}`} />
              ))}
            </span>
            {step > 0 && (
              <button type="button" onClick={() => go(step - 1)} aria-label="Назад" className="lg-chip press focus-ring grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:text-ink max-lg:size-10">
                <ChevronLeft size={16} />
              </button>
            )}
            <button type="button" onClick={() => go(step + 1)} className="press focus-ring group flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-btn px-4 text-[14px] font-semibold text-btn-ink transition-colors hover:bg-btn-hover">
              {last ? 'Сначала' : GH_STEPS[step + 1]}
              {!last && <ArrowUpRight size={16} className="transition-transform duration-[180ms] group-hover:translate-x-[2px] group-hover:-translate-y-[2px]" />}
            </button>
          </div>
          {step === 0 ? (
            <PhotoStep src={base.hotspots[0].photo.src} />
          ) : (
            <GreenhouseTop house={base} flow={flow} plan={plan} mode={mode} selected={selected} onSelect={setSelected} hiveLoad={hiveLoad} layers={{ flow: step >= 2, plan: step >= 3 }} />
          )}
        </div>
        {step >= 4 && (
          <div className="border-t border-line pt-4">
            <ClimateStrip series={series} report={climate} />
          </div>
        )}
      </div>
      <aside className="panel-glow self-start rounded-[14px] border border-line p-4 sm:p-5">
        <GreenhousePanel
          step={step}
          house={base}
          plan={plan}
          best={best.mode}
          mode={mode}
          onMode={setMode}
          product={product}
          onProduct={setProduct}
          days={days}
          onDays={setDays}
          rate={rate}
          onRate={setRate}
          crop={crop}
          onCrop={setCrop}
          bees={bees}
          climate={climate}
          selected={selected}
          onSelect={setSelected}
        />
      </aside>
    </div>
  );
}
