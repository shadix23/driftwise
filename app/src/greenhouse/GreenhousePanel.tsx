// Правая колонка режима «Теплица»: раствор, вентиляция на время обработки, шмели, участки, цветение.
// Одно сильное число на блок, пояснения в подсказках.
import NumberFlow from '@number-flow/react';
import { motion } from 'motion/react';
import { useId, type ReactNode } from 'react';
import { Hint } from '../components/ui';
import { HIVES_PER_1000, hhmm, hivesNeeded, type BeePlan, type ProductCat } from '../engine/greenhouse/bees.ts';
import { houseW } from '../engine/greenhouse/flow.ts';
import { Minus, Plus } from 'lucide-react';
import type { ClimateReport } from '../engine/greenhouse/climate.ts';
import type { GhCrop, GhPlan, House, VentMode } from '../engine/greenhouse/types.ts';
import { ACTION_COLOR, CROP_LABEL, GH_CLASS, MODE_LABEL, PRODUCT_SHORT, ru } from './labels.ts';

export function Segmented<T extends string>({ value, options, onChange, label, mark }: { value: T; options: { v: T; t: string }[]; onChange: (v: T) => void; label: string; mark?: T }) {
  const id = useId();
  return (
    <div className="grid gap-1 rounded-xl bg-surface-2 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={`press focus-ring relative rounded-[9px] px-1 py-1.5 text-[12.5px] max-lg:min-h-10 ${value === o.v ? 'text-bg' : 'text-ink-2 hover:text-ink'}`}
        >
          {value === o.v && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-[9px] bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="relative inline-flex items-center gap-1.5 truncate">
            {o.t}
            {mark === o.v && <span className="size-1.5 shrink-0 rounded-full bg-leaf" aria-label="рекомендовано" />}
          </span>
        </button>
      ))}
    </div>
  );
}

function Block({ title, hint, children, right }: { title: string; hint?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-t border-line py-4 first:border-t-0 first:pt-0" aria-label={title}>
      <header className="mb-3 flex items-center gap-2">
        <h3 className="flex-1 text-[13px] font-medium text-ink-2">{title}</h3>
        {right}
        {hint && <Hint>{hint}</Hint>}
      </header>
      {children}
    </section>
  );
}

const dayMark = (x: number) => (x >= 24 ? ` +${Math.floor(x / 24)}` : '');

function Stepper({ value, onChange, min, max, step, label, fmt }: { value: number; onChange: (v: number) => void; min: number; max: number; step: number; label: string; fmt: (v: number) => string }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)));
  const btn = 'press focus-ring grid size-7 place-items-center rounded-full border border-line-2 text-ink-2 hover:text-ink disabled:opacity-40 max-lg:size-10';
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" className={btn} onClick={() => set(value - step)} disabled={value <= min} aria-label="Меньше"><Minus size={14} /></button>
      <span className="min-w-[78px] text-center font-mono text-[13px] text-ink num" aria-live="polite">{fmt(value)}</span>
      <button type="button" className={btn} onClick={() => set(value + step)} disabled={value >= max} aria-label="Больше"><Plus size={14} /></button>
    </div>
  );
}

type Props = {
  /** шаг сценария: 0-2 очаги, 3 план, 4 шмели и климат */
  step: number;
  house: House;
  plan: GhPlan;
  best: VentMode;
  mode: VentMode;
  onMode: (m: VentMode) => void;
  product: ProductCat;
  onProduct: (p: ProductCat) => void;
  days: number;
  onDays: (d: number) => void;
  rate: number;
  onRate: (r: number) => void;
  crop: GhCrop;
  onCrop: (c: GhCrop) => void;
  bees: BeePlan;
  climate: ClimateReport;
  selected: string | null;
  onSelect: (id: string | null) => void;
};

export function GreenhousePanel(p: Props) {
  const { plan, house: h, bees, climate } = p;
  const sel = h.hotspots.find((s) => s.id === p.selected) ?? null;
  const times: [string, number][] = [
    [bees.action === 'remove' ? 'вынести' : 'закрыть', bees.closeAt],
    ['обработка', bees.sprayFrom],
    ['продувка', bees.sprayTo],
    [bees.action === 'remove' ? 'вернуть' : 'открыть', bees.returnAt],
  ];
  const beeTitle = !bees.needed
    ? 'Шмели не нужны'
    : bees.action === 'block'
      ? 'Препарат нельзя при шмелях'
      : bees.action === 'remove'
        ? `Вынести ульи на ${bees.days} дн.`
        : bees.action === 'close'
          ? 'Закрыть ульи'
          : 'Ульи на месте';
  const area = h.lengthM * houseW(h);
  return (
    <div>
      {sel && (
        <section className="mb-4 overflow-hidden rounded-2xl border border-line" aria-label="Очаг">
          <img src={sel.photo.src} alt={GH_CLASS[sel.cls].label} className="h-32 w-full object-cover" style={{ objectPosition: sel.photo.pos }} />
          <div className="flex items-baseline gap-3 px-3.5 py-2.5">
            <span className="size-2 shrink-0 translate-y-[-1px] rounded-full" style={{ background: GH_CLASS[sel.cls].color }} />
            <span className="flex-1 text-[14px] text-ink">{GH_CLASS[sel.cls].label}</span>
            <span className="font-mono text-[13px] text-ink-2 num">ряд {sel.row + 1}</span>
            <span className="font-mono text-[13px] text-ink-2 num">{sel.areaM2} м²</span>
          </div>
        </section>
      )}

      {p.step < 3 && (
        <Block title={p.step === 0 ? 'Фото с телефона' : `Очаги: ${h.hotspots.length}`}>
          <ul className="-mx-1">
            {h.hotspots.map((s) => (
              <li key={s.id}>
                <button type="button" disabled={p.step === 0} onClick={() => p.onSelect(p.selected === s.id ? null : s.id)} className={`press focus-ring flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left text-[13px] max-lg:min-h-11 ${p.selected === s.id ? 'bg-surface-2' : 'enabled:hover:bg-surface-2'}`}>
                  <img src={s.photo.src} alt="" className="size-9 shrink-0 rounded-full border border-white object-cover" style={{ objectPosition: s.photo.pos }} />
                  <span className="flex-1 truncate text-ink">{GH_CLASS[s.cls].label}</span>
                  <span className="font-mono text-ink-2 num">ряд {s.row + 1}</span>
                </button>
              </li>
            ))}
          </ul>
        </Block>
      )}
      {p.step >= 3 && (<>
      <Block title="Раствор" hint={<>Сплошная обработка всей теплицы с той же нормой против участков по очагам. Норму задаёт хозяйство: надёжного источника для тепличного томата нет, 0,12 л на кв. м по умолчанию без источника. Модель.</>}>
        <div className="flex items-end justify-between gap-3">
          <div className="font-mono text-[40px] font-medium leading-none tracking-[-0.03em] text-ink num">
            <NumberFlow value={Number(plan.smart.liters.toFixed(1))} locales="ru-RU" />
            <span className="ml-1.5 font-sans text-[15px] font-normal tracking-normal text-ink-3">л</span>
          </div>
          <div className="pb-1 text-right">
            <div className="font-mono text-[15px] text-ink-3 line-through decoration-ink-3/60 num">{ru(plan.blanket.liters, 0)} л</div>
            <div className="mt-0.5 font-mono text-[13px] text-ink-2 num">
              {ru(plan.smart.flowerAreaM2, 0)} <span className="text-ink-3">из</span> {ru(plan.blanket.flowerAreaM2, 0)} м²
              <span className="ml-1 font-sans text-[11px] text-ink-3">цветущих рядов</span>
            </div>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-[13px]">
          <span className="text-ink-3">норма</span>
          <Stepper label="Норма раствора" value={p.rate} onChange={p.onRate} min={0.04} max={0.3} step={0.02} fmt={(v) => `${ru(v, 2)} л/м²`} />
        </div>
      </Block>

      <Block title="Вентиляция на время обработки" hint={<>Поток от вентиляторов и форточек несёт мелкую фракцию тумана. Точка - вариант оптимизатора. Доля у ульев - от всего выпущенного раствора.</>}>
        <Segmented label="Вентиляция" value={p.mode} onChange={p.onMode} mark={p.best} options={(['off', 'haf', 'vent'] as VentMode[]).map((v) => ({ v, t: MODE_LABEL[v] }))} />
        <div className="mt-3 flex items-baseline justify-between text-[13px]">
          <span className="text-ink-3">у ульев</span>
          <span className={`font-mono num ${plan.smart.hiveLoad > 0.005 ? 'text-rust' : 'text-ink'}`}>{ru(plan.smart.hiveLoad * 100, 2)}%</span>
        </div>
        <div className="mt-1 flex items-baseline justify-between text-[13px]">
          <span className="text-ink-3">на очагах</span>
          <span className="font-mono text-ink num">{ru(plan.smart.onTarget * 100, 0)}%</span>
        </div>
      </Block>

      <Block title="Участки" right={<span className="font-mono text-[12px] text-ink-3 num">{ru(plan.routeM, 0)} м, {Math.round(bees.sprayMin)} мин</span>}>
        <ul className="-mx-1">
          {plan.route.map((i, n) => {
            const s = plan.stops[i];
            const spot = h.hotspots.find((q) => q.id === s.hotspot)!;
            const on = p.selected === s.hotspot;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => p.onSelect(on ? null : s.hotspot)}
                  className={`press focus-ring flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left text-[13px] max-lg:min-h-11 ${on ? 'bg-surface-2' : 'hover:bg-surface-2'}`}
                >
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-leaf font-mono text-[11px] font-semibold text-bg">{n + 1}</span>
                  <span className="size-1.5 shrink-0 rounded-full" style={{ background: GH_CLASS[spot.cls].color }} />
                  <span className="flex-1 truncate text-ink-2">
                    ряд {s.row + 1}, <span className="font-mono num">{ru(s.x0, 0)}-{ru(s.x1, 0)} м</span>
                  </span>
                  <span className="font-mono text-ink num">{ru(s.liters)} л</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Block>

      </>)}
      {p.step >= 4 && (<>
      <Block
        title={beeTitle}
        hint={<>Категория препарата - по справочнику побочных эффектов Biobest или Koppert, срок «вынести» в днях задаётся для конкретного препарата. Вынесенный улей возвращают на то же место, леток в ту же сторону. Шмели собираются в улей в сумерках. Плотность {HIVES_PER_1000} семья на 1000 кв. м: здесь {hivesNeeded(area)} (Morandin et al. 2001). Продувка: форточки 30%, модель.</>}
      >
        <Segmented label="Препарат" value={p.product} onChange={p.onProduct} options={(['compatible', 'close', 'remove', 'incompatible'] as ProductCat[]).map((v) => ({ v, t: PRODUCT_SHORT[v] }))} />
        {p.product === 'remove' && bees.needed && (
          <div className="mt-3 flex items-center justify-between text-[13px]">
            <span className="text-ink-3">вернуть через</span>
            <Stepper label="Дней до возврата" value={p.days} onChange={p.onDays} min={1} max={14} step={1} fmt={(v) => `${v} дн.`} />
          </div>
        )}
        {bees.action === 'block' ? (
          <p className="mt-3 text-[13px] text-rust">Выбрать другой препарат</p>
        ) : bees.needed && (
        <ol className="mt-4 grid grid-cols-4">
          {times.map(([k, x], i) => (
            <li key={k} className="relative">
              <span className={`absolute left-0 right-0 top-[5px] h-px ${i === times.length - 1 ? 'hidden' : ''} bg-line-2`} />
              <span className={`relative block size-[11px] rounded-full border-2 ${i === 1 ? 'border-leaf bg-leaf' : 'border-ink-3 bg-bg'}`} />
              <div className="mt-2 font-mono text-[14px] text-ink num">
                {hhmm(x)}
                <span className="text-[10px] text-ink-3">{dayMark(x)}</span>
              </div>
              <div className="text-[11px] text-ink-3">{k}</div>
            </li>
          ))}
        </ol>
        )}
      </Block>

      <Block title="Цветение" hint={<>Индекс 0-100: часы, когда температура, влажность и дефицит давления пара в норме культуры, плюс свет за сутки ({ru(climate.dli)}{climate.norm ? ` из ${climate.norm.dli}` : ''} моль/м²). {climate.crop.sources.join('. ')}.</>}>
        <Segmented label="Культура" value={p.crop} onChange={p.onCrop} options={(['tomato', 'cucumber', 'pepper'] as GhCrop[]).map((v) => ({ v, t: CROP_LABEL[v] }))} />
        {climate.index === null || climate.indexAfter === null ? (
          <p className="mt-4 text-[13px] text-ink-3">Норм для этой культуры в источниках нет</p>
        ) : (
        <div className="mt-4 flex items-baseline gap-3 font-mono num">
          <span className="text-[28px] leading-none text-ink-3">
            <NumberFlow value={climate.index} />
          </span>
          <span className="text-ink-3">→</span>
          <span className="text-[40px] font-medium leading-none tracking-[-0.03em] text-leaf">
            <NumberFlow value={climate.indexAfter} />
          </span>
        </div>
        )}
        <ul className="mt-3 space-y-1.5">
          {climate.actions.map((a, i) => (
            <li key={i} className="flex items-center gap-3 text-[13px]">
              <span className="h-3 w-1 shrink-0 rounded-full" style={{ background: ACTION_COLOR[a.kind] }} />
              <span className="w-[86px] shrink-0 font-mono text-ink-2 num">
                {String(a.from).padStart(2, '0')}-{String(a.to + 1).padStart(2, '0')}
              </span>
              <span className="flex-1 truncate text-ink" title={a.why}>
                {a.text}
              </span>
            </li>
          ))}
        </ul>
      </Block>
      </>)}
    </div>
  );
}
