// Правая колонка режима «Теплица»: раствор, вентиляция на время обработки, шмели, участки, цветение.
// Одно сильное число на блок, пояснения в подсказках.
import NumberFlow from '@number-flow/react';
import { motion } from 'motion/react';
import { useId, type ReactNode } from 'react';
import { Hint } from '../components/ui';
import { HIVES_PER_1000, hhmm, hivesNeeded, type BeePlan, type ProductCat } from '../engine/greenhouse/bees.ts';
import { houseW, rowCount } from '../engine/greenhouse/flow.ts';
import { Minus, Plus } from 'lucide-react';
import type { ClimateReport } from '../engine/greenhouse/climate.ts';
import type { GhCrop, GhPlan, House, VentMode } from '../engine/greenhouse/types.ts';
import { ACTION_COLOR, CROP_LABEL, GH_CLASS, MODE_LABEL, PRODUCT_SHORT, ru } from './labels.ts';

// сегменты теплицы - та же стеклянная капля, что в поле
import { Segmented } from '../components/glass';
import { DataTable } from '../components/DataTable';
export { Segmented };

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

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
};
const dayMark = (x: number) => (x >= 24 ? ` +${Math.floor(x / 24)}` : '');

function Stepper({ value, onChange, min, max, step, label, fmt }: { value: number; onChange: (v: number) => void; min: number; max: number; step: number; label: string; fmt: (v: number) => string }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)));
  const btn = 'lg-chip press focus-ring grid size-7 place-items-center rounded-full text-ink-2 hover:text-ink disabled:opacity-40 max-lg:size-10';
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" className={btn} onClick={() => set(value - step)} disabled={value <= min} aria-label="Меньше"><Minus size={14} /></button>
      <span className="min-w-[78px] text-center text-[13px] text-ink num" aria-live="polite">{fmt(value)}</span>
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
            <span className="text-[13px] text-ink-2 num">ряд {sel.row + 1}</span>
            <span className="text-[13px] text-ink-2 num">{sel.areaM2} м²</span>
          </div>
        </section>
      )}

      {p.step < 3 && (
        <Block title={p.step === 0 ? 'Фото с телефона' : 'Очаги'}>
          {/* одно крупное число, как «12,6 л» у поля; под ним список */}
          <div className="mb-3 flex items-end justify-between gap-3">
            <div className="text-[40px] font-medium leading-none tracking-[-0.03em] text-ink num">
              <NumberFlow value={h.hotspots.length} locales="ru-RU" />
              <span className="ml-1.5 font-sans text-[15px] font-normal tracking-normal text-ink-2">{p.step === 0 ? 'фото ждут анализа' : `${plural(h.hotspots.length, 'очаг', 'очага', 'очагов')} найдено`}</span>
            </div>
            {p.step > 0 && (
              <div className="pb-1 text-right text-[13px] text-ink-2 num">
                {new Set(h.hotspots.map((s) => s.row)).size} <span className="text-ink-3">из</span> {rowCount(h)} <span className="font-sans text-ink-3">рядов</span>
              </div>
            )}
          </div>
          <ul className="-mx-1">
            {h.hotspots.map((s, n) => (
              <li key={s.id}>
                <button type="button" disabled={p.step === 0} onClick={() => p.onSelect(p.selected === s.id ? null : s.id)} className={`press focus-ring flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left text-[13px] max-lg:min-h-11 ${p.selected === s.id ? 'bg-surface-2' : 'enabled:hover:bg-surface-2'}`}>
                  <img src={s.photo.src} alt="" className="size-9 shrink-0 rounded-full border border-line-2 object-cover" style={{ objectPosition: s.photo.pos }} />
                  {/* до анализа болезнь не называем: только номер фото */}
                  <span className="flex-1 truncate text-ink">{p.step === 0 ? `Фото ${n + 1}` : GH_CLASS[s.cls].label}</span>
                  <span className="text-ink-2 num">ряд {s.row + 1}</span>
                </button>
              </li>
            ))}
          </ul>
        </Block>
      )}
      {p.step >= 3 && (<>
      <Block title="Раствор" hint={<>Сплошная обработка всей теплицы с той же нормой против участков по очагам. Норму задаёт хозяйство: надёжного источника для тепличного томата нет, 0,12 л на кв. м по умолчанию без источника. Модель.</>}>
        <div className="flex items-end justify-between gap-3">
          <div className="text-[40px] font-medium leading-none tracking-[-0.03em] text-leaf num">
            <NumberFlow value={Number(plan.smart.liters.toFixed(1))} locales="ru-RU" />
            <span className="ml-1.5 font-sans text-[15px] font-normal tracking-normal text-ink-3">л</span>
          </div>
          <div className="pb-1 text-right">
            <div className="text-[15px] text-plume line-through decoration-plume/60 num">{ru(plan.blanket.liters, 0)} л</div>
            <div className="mt-0.5 text-[13px] text-ink-2 num">
              {ru(plan.smart.flowerAreaM2, 0)} <span className="text-ink-3">из</span> {ru(plan.blanket.flowerAreaM2, 0)} м²
              <span className="ml-1 font-sans text-[13px] text-ink-3">цветущих рядов</span>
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
          <span className={`num ${plan.smart.hiveLoad > 0.005 ? 'text-rust' : 'text-ink'}`}>{ru(plan.smart.hiveLoad * 100, 2)}%</span>
        </div>
        <div className="mt-1 flex items-baseline justify-between text-[13px]">
          <span className="text-ink-3">на очагах</span>
          <span className="text-ink num">{ru(plan.smart.onTarget * 100, 0)}%</span>
        </div>
      </Block>

      <Block title="Участки" right={<span className="text-[13px] text-ink-3 num">{ru(plan.routeM, 0)} м, {Math.round(bees.sprayMin)} мин</span>}>
        <DataTable
          label="Участки"
          sortable={false}
          data={plan.route.map((i, n) => ({ n: n + 1, s: plan.stops[i], cls: h.hotspots.find((q) => q.id === plan.stops[i].hotspot)!.cls }))}
          rowKey={(r) => String(r.s.id)}
          onRow={(r) => p.onSelect(p.selected === r.s.hotspot ? null : r.s.hotspot)}
          active={(r) => p.selected === r.s.hotspot}
          columns={[
            { id: 'n', header: '№', meta: { cls: 'w-9' }, cell: (c) => <span className="grid size-5 place-items-center rounded-full bg-leaf text-[12px] font-semibold text-bg num">{c.row.original.n}</span> },
            {
              id: 'row',
              header: 'Участок',
              cell: (c) => (
                <span className="flex items-center gap-2 text-ink-2">
                  <span className="size-1.5 shrink-0 rounded-full" style={{ background: GH_CLASS[c.row.original.cls].color }} />
                  ряд {c.row.original.s.row + 1}, <span className="num">{ru(c.row.original.s.x0, 0)}-{ru(c.row.original.s.x1, 0)} м</span>
                </span>
              ),
            },
            { id: 'l', header: 'Раствор', meta: { num: true }, cell: (c) => `${ru(c.row.original.s.liters)} л` },
          ]}
        />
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
              <div className="mt-2 text-[14px] text-ink num">
                {hhmm(x)}
                <span className="text-[13px] text-ink-3">{dayMark(x)}</span>
              </div>
              <div className="text-[13px] text-ink-3">{k}</div>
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
        <div className="mt-4 flex items-baseline gap-3 num">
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
              <span className="w-[86px] shrink-0 text-ink-2 num">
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
