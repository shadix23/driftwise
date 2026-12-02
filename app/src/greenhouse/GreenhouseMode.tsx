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
import { CROP_LABEL, GH_THEME, MODE_LABEL, ru } from './labels.ts';
import { PhotoStep } from './PhotoStep.tsx';
import { ArrowUpRight, ChevronLeft, MapPin, Warehouse } from 'lucide-react';
import { DashGrid, Icon3D } from '../components/Dash';
import { Card, Num, RiskGauge, Small, WindowArc } from '../components/FlightCard';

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
  const fmt = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
  const planned = step >= 3;
  const nav = (
    <div className="flex items-center gap-2">
      {step > 0 && (
        <button type="button" onClick={() => go(step - 1)} aria-label="Назад" className="press focus-ring grid size-12 shrink-0 place-items-center rounded-full bg-white/[0.06] text-ink-2 hover:text-ink">
          <ChevronLeft size={18} />
        </button>
      )}
      <button type="button" onClick={() => go(step + 1)} className="press focus-ring group flex h-12 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-btn pl-5 pr-4 text-[14.5px] font-semibold text-btn-ink transition-colors hover:bg-btn-hover max-lg:w-full max-lg:justify-center">
        {last ? 'Сначала' : GH_STEPS[step + 1]}
        {!last && <ArrowUpRight size={16} className="transition-transform duration-[180ms] group-hover:translate-x-[2px] group-hover:-translate-y-[2px]" />}
      </button>
    </div>
  );
  const hero = (
    <section aria-label="Итог теплицы" className="hero-card relative flex h-full flex-col rounded-[30px] p-7 max-sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <Icon3D name={planned ? 'droplet' : 'greenhouse'} size={104} fallback={<Warehouse size={44} strokeWidth={1.2} />} className="-ml-3 -mt-3 max-sm:size-20!" />
        <div className="max-lg:hidden">{nav}</div>
      </div>
      <div className="mt-auto">
        <p className="flex items-baseline text-[76px] font-extralight leading-[0.92] tracking-[-0.045em] text-ink num max-sm:text-[64px]">
          {planned ? ru(plan.smart.liters, plan.smart.liters < 10 ? 2 : 1) : base.hotspots.length}
          <span className="ml-2 text-[30px] font-extralight tracking-normal">{planned ? 'л' : plural(base.hotspots.length, 'очаг', 'очага', 'очагов')}</span>
        </p>
        <p className="mt-4 flex items-center gap-3 text-[17px] leading-snug text-ink">
          <i className={`h-[3px] w-4 shrink-0 rounded-full ${planned ? 'bg-leaf' : 'bg-ink-2'}`} aria-hidden />
          {planned ? `по рядам, вместо ${ru(plan.blanket.liters, 1)} л` : step === 0 ? 'фото ряда ждут анализа' : 'найдено на фото рядов'}
        </p>
        <div className="my-5 h-px bg-line-2" aria-hidden />
        <ul className="grid gap-3 text-[15px] leading-tight text-ink">
          <li className="flex min-w-0 items-center gap-3">
            <MapPin size={18} strokeWidth={1.6} className="shrink-0 text-ink-2" aria-hidden />
            <span className="min-w-0 truncate">
              Теплица 1, {CROP_LABEL[crop].toLowerCase()}
              <span className="text-ink-2 num">
                , {base.lengthM}×{ru(base.spans * base.spanW)} м
              </span>
            </span>
          </li>
          <li className="flex items-center gap-3">
            <span role="img" className="flex w-[18px] shrink-0 items-center justify-center gap-[2px]" aria-hidden>
              <i className="block h-[10px] w-[2px] rounded-full bg-ink-2" />
              <i className="block h-[14px] w-[2px] rounded-full bg-ink-2" />
              <i className="block h-[8px] w-[2px] rounded-full bg-ink-2" />
            </span>
            <span aria-live="polite">
              Шаг <b className="font-semibold num">{step + 1}</b> из {GH_STEPS.length}: {GH_STEPS[step].toLowerCase()}
            </span>
          </li>
        </ul>
      </div>
    </section>
  );
  const onT = Math.round(plan.smart.onTarget * 100);
  const hive = plan.smart.hiveLoad * 100;
  const today = (
    <section aria-labelledby="gh-today" className="today-plate relative flex h-full flex-col rounded-[30px] p-6 max-sm:p-4">
      <header className="flex items-center justify-between gap-3 pb-4">
        <h2 id="gh-today" className="text-[17px] font-normal text-ink">Главное на сегодня</h2>
        <span className="flex h-9 items-center rounded-full bg-white/[0.05] px-3.5 text-[13.5px] text-ink">{CROP_LABEL[crop]}</span>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-3 grid-rows-[minmax(0,1fr)_auto] gap-3.5 max-md:grid-cols-2 max-md:grid-rows-none max-md:gap-2.5 max-md:[&>*:first-child]:col-span-2 max-md:[&>*:last-child]:col-span-2">
        <Card label="Вентиляция" title="Как воздух несёт облако в каждом режиме: доля препарата на очагах">
          <span className="my-2 flex h-16 items-end gap-3" aria-hidden>
            {plan.modes.map((m) => (
              <span key={m.mode} className="flex flex-1 flex-col items-center gap-1.5">
                <i className={`block w-2 rounded-full ${m.mode === mode ? 'bg-ink' : 'bg-ink-4'}`} style={{ height: `${Math.round(6 + m.onTarget * 40)}px` }} />
                <span className="text-[11.5px] text-ink-3">{MODE_LABEL[m.mode]}</span>
              </span>
            ))}
          </span>
          <span className="mt-auto flex w-full items-baseline justify-between gap-2">
            <Num v={String(onT)} u="% на очагах" />
            <span className="text-[14px] text-ink-2">{MODE_LABEL[mode].toLowerCase()}</span>
          </span>
        </Card>
        <Card label="Риск для шмелей" title="Доля препарата в буфере ульев">
          <RiskGauge v={planned ? Math.min(100, hive) : null} />
          <span className="-mt-12 flex justify-center">{planned ? <Num v={ru(hive, hive < 10 ? 1 : 0)} u="% у ульев" /> : <Num v={String(base.hives.length)} u={plural(base.hives.length, 'улей', 'улья', 'ульев')} />}</span>
          <span className={`mt-auto pt-2 text-center text-[13px] ${planned && hive <= 5 ? 'text-leaf' : 'text-ink-2'}`}>{planned ? (hive <= 5 ? 'риск низкий' : 'закрыть ульи') : 'риск после плана'}</span>
        </Card>
        <Card label="Окно обработки" title="Шмели в улье, не жарко, лист успеет высохнуть">
          <WindowArc start={bees.sprayFrom % 24} end={bees.sprayTo % 24} now={bees.sprayFrom % 24} ban={false} />
          <span className="mt-auto flex w-full items-end justify-between gap-2">
            <span className="grid gap-0.5">
              <span className="text-[12.5px] text-leaf">Начало</span>
              <span className="text-[17px] text-ink num">{fmt(bees.sprayFrom)}</span>
            </span>
            <span className="grid gap-0.5 text-right">
              <span className="text-[12.5px] text-leaf">Конец</span>
              <span className="text-[17px] text-ink num">{fmt(bees.sprayTo)}</span>
            </span>
          </span>
        </Card>
        <Small label="Очаги" v={step > 0 ? String(base.hotspots.length) : null} u={plural(base.hotspots.length, 'очаг', 'очага', 'очагов')} note={step > 0 ? 'на фото рядов' : 'после анализа фото'} />
        <Small label="Сплошная" v={planned ? ru(plan.blanket.liters, 1) : null} u="л" note={planned ? 'если лить по всей теплице' : 'сравнение после плана'} />
        <Small label="Микроклимат" v={climate.index !== null ? String(Math.round(climate.index)) : null} u="из 100" note={climate.actions.length ? `${climate.actions.length} ${plural(climate.actions.length, 'действие', 'действия', 'действий')} на сутки` : 'в норме'} />
      </div>
    </section>
  );
  return (
    <div style={GH_THEME} className="contents">
      <DashGrid
        hero={hero}
        today={today}
        leftTitle={step >= 3 ? 'План и шмели' : 'Очаги и режим'}
        left={
          <div className="list-card flex h-full min-h-0 flex-col overflow-hidden rounded-[30px] max-lg:h-auto">
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
              {step >= 4 && (
                <div className="mb-4 border-b border-line pb-4">
                  <ClimateStrip series={series} report={climate} />
                </div>
              )}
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
            </div>
          </div>
        }
        rightTitle={step === 0 ? 'Фото ряда' : 'Схема теплицы'}
        rightAction={
          <span role="img" className="flex shrink-0 items-center gap-1 pr-2" aria-label={`Шаг ${step + 1} из ${GH_STEPS.length}`}>
            {GH_STEPS.map((t, k) => (
              <i key={t} className={`block h-[2px] w-4 rounded-full transition-colors duration-300 ${k === step ? 'bg-ink' : k < step ? 'bg-ink-3' : 'bg-line-2'}`} />
            ))}
          </span>
        }
        right={
          <div className="list-card flex h-full items-center justify-center overflow-hidden rounded-[30px] p-4 max-lg:h-auto [&_.gh-photo]:h-full">
            {step === 0 ? (
              <div className="h-full w-full max-lg:h-auto lg:[&>div]:mx-auto lg:[&>div]:h-full lg:[&>div]:max-w-full">
                <PhotoStep src={base.hotspots[0].photo.src} />
              </div>
            ) : (
              <div className="w-full">
                <GreenhouseTop house={base} flow={flow} plan={plan} mode={mode} selected={selected} onSelect={setSelected} hiveLoad={hiveLoad} layers={{ flow: step >= 2, plan: step >= 3 }} />
              </div>
            )}
          </div>
        }
      />
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg px-3 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">{nav}</div>
    </div>
  );
}

const plural = (n: number, a: string, b: string, c: string) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
