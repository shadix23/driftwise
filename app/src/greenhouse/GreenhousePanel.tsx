// Детали режима «Теплица» для боковой панели, как «Очаги / Диагноз / Снос / Расчёт» у поля:
// план по рядам, шмели, климат. Числа белые тонкие, цвет только метками, нормы с источниками в подсказках.
import { useId, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Hint } from '../components/ui';
import { Segmented } from '../components/gs';
import { DataTable } from '../components/DataTable';
import { HIVES_PER_1000, hhmm, hivesNeeded, type BeePlan, type ProductCat } from '../engine/greenhouse/bees.ts';
import { houseW } from '../engine/greenhouse/flow.ts';
import type { ClimateReport } from '../engine/greenhouse/climate.ts';
import type { ClimateHour, GhCrop, GhPlan, House, VentMode } from '../engine/greenhouse/types.ts';
import { ClimateStrip } from './ClimateStrip.tsx';
import { CROP_LABEL, GH_CLASS, MODE_LABEL, PRODUCT_LABEL, ru } from './labels.ts';
import { liters } from '../components/FlightCard';

export { Segmented };

function Block({ title, hint, children, right }: { title: string; hint?: ReactNode; children: ReactNode; right?: ReactNode }) {
  const id = useId();
  return (
    <section className="border-t border-line py-5 first:border-t-0 first:pt-1" aria-labelledby={id}>
      <header className="mb-3 flex items-center gap-2">
        <h3 id={id} className="flex-1 text-[15px] font-normal text-ink">
          {title}
        </h3>
        {right}
        {hint && <Hint>{hint}</Hint>}
      </header>
      {children}
    </section>
  );
}

const Big = ({ v, u }: { v: string; u: string }) => (
  <span className="flex items-baseline gap-2 text-[48px] font-extralight leading-none tracking-[-0.04em] text-ink num">
    {v}
    <span className="text-[18px] font-extralight tracking-normal text-ink-2">{u}</span>
  </span>
);

const dayMark = (x: number) => (x >= 24 ? ' завтра' : '');

function Stepper({ value, onChange, min, max, step, label, fmt }: { value: number; onChange: (v: number) => void; min: number; max: number; step: number; label: string; fmt: (v: number) => string }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)));
  const btn = 'press focus-ring grid size-9 place-items-center rounded-full bg-surface-2 text-ink-2 hover:text-ink disabled:opacity-40';
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" className={btn} onClick={() => set(value - step)} disabled={value <= min} aria-label="Меньше">
        <Minus size={14} />
      </button>
      <span className="min-w-[84px] text-center text-[14px] text-ink num" aria-live="polite">
        {fmt(value)}
      </span>
      <button type="button" className={btn} onClick={() => set(value + step)} disabled={value >= max} aria-label="Больше">
        <Plus size={14} />
      </button>
    </div>
  );
}

const Row = ({ k, v, mark }: { k: string; v: ReactNode; mark?: string }) => (
  <div className="flex items-baseline justify-between gap-3 py-1 text-[14px]">
    <span className="flex items-center gap-2 text-ink-2">
      {mark && <i className="size-1.5 shrink-0 rounded-full" style={{ background: mark }} aria-hidden />}
      {k}
    </span>
    <span className="text-ink num">{v}</span>
  </div>
);

export function PlanDetails({ house: h, plan, best, mode, onMode, rate, onRate, sprayMin, selected, onSelect }: { house: House; plan: GhPlan; best: VentMode; mode: VentMode; onMode: (m: VentMode) => void; rate: number; onRate: (r: number) => void; sprayMin: number; selected: string | null; onSelect: (id: string | null) => void }) {
  return (
    <div>
      <Block title="Раствор по рядам" hint={<>Сплошная обработка всей теплицы с той же нормой против участков по очагам. Норму рабочего раствора задаёт хозяйство, по умолчанию 0,12 л на кв. м.</>}>
        <div className="flex items-end justify-between gap-3">
          <Big v={liters(plan.smart.liters)} u="л" />
          <div className="pb-1 text-right text-[14px] leading-snug">
            <div className="text-ink-2">
              вместо <span className="text-ink line-through decoration-plume decoration-1 num">{ru(plan.blanket.liters, 0)} л</span>
            </div>
            <div className="text-ink-2 num">
              {ru(plan.smart.flowerAreaM2, 0)} из {ru(plan.blanket.flowerAreaM2, 0)} м² цветущих рядов
            </div>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between text-[14px]">
          <span className="text-ink-2">Норма</span>
          <Stepper label="Норма раствора" value={rate} onChange={onRate} min={0.04} max={0.3} step={0.02} fmt={(v) => `${ru(v, 2)} л/м²`} />
        </div>
      </Block>

      <Block title="Вентиляция на время обработки" hint={<>Поток от вентиляторов и форточек несёт мелкую фракцию тумана. Точка отмечает лучший вариант. Доля у ульев считается от всего выпущенного раствора, буфер {3} м вокруг улья.</>}>
        <Segmented label="Вентиляция" value={mode} onChange={onMode} mark={best} options={(['off', 'haf', 'vent'] as VentMode[]).map((v) => ({ v, t: MODE_LABEL[v] }))} />
        <div className="mt-3">
          <Row k="На очагах" v={`${ru(plan.smart.onTarget * 100, 0)}%`} mark="var(--color-leaf)" />
          <Row k="У ульев" v={`${ru(plan.smart.hiveLoad * 100, 2)}%`} mark={plan.smart.hiveLoad > 0.005 ? 'var(--color-plume)' : 'var(--color-ink-3)'} />
        </div>
      </Block>

      <Block title="Участки и маршрут тележки" right={<span className="text-[14px] text-ink-2 num">{ru(plan.routeM, 0)} м, {Math.round(sprayMin)} мин</span>}>
        <DataTable
          label="Участки"
          sortable={false}
          data={plan.route.map((i, n) => ({ n: n + 1, s: plan.stops[i], cls: h.hotspots.find((q) => q.id === plan.stops[i].hotspot)!.cls }))}
          rowKey={(r) => String(r.s.id)}
          onRow={(r) => onSelect(selected === r.s.hotspot ? null : r.s.hotspot)}
          active={(r) => selected === r.s.hotspot}
          columns={[
            { id: 'n', header: '№', meta: { cls: 'w-9' }, cell: (c) => <span className="grid size-5 place-items-center rounded-full bg-ink text-[12px] font-semibold text-bg num">{c.row.original.n}</span> },
            {
              id: 'row',
              header: 'Участок',
              cell: (c) => (
                <span className="flex flex-col text-ink">
                  {GH_CLASS[c.row.original.cls].label}
                  <span className="text-[12.5px] text-ink-2 num">
                    ряд {c.row.original.s.row + 1}, {ru(c.row.original.s.x0, 0)}-{ru(c.row.original.s.x1, 0)} м
                  </span>
                </span>
              ),
            },
            { id: 'l', header: 'Раствор', meta: { num: true }, cell: (c) => `${ru(c.row.original.s.liters)} л` },
          ]}
        />
      </Block>
    </div>
  );
}

export function BeeDetails({ house: h, bees, product, onProduct, days, onDays }: { house: House; bees: BeePlan; product: ProductCat; onProduct: (p: ProductCat) => void; days: number; onDays: (d: number) => void }) {
  const area = h.lengthM * houseW(h);
  const title = !bees.needed ? 'Шмели этой культуре не нужны' : bees.action === 'block' ? 'Препарат нельзя при шмелях' : bees.action === 'remove' ? `Вынести ульи на ${bees.days} дн.` : bees.action === 'close' ? 'Закрыть летки на обработку' : 'Ульи остаются открытыми';
  const times: [string, number, boolean][] = [
    [bees.action === 'remove' ? 'Вынести ульи' : 'Закрыть летки', bees.closeAt, false],
    ['Обработка по рядам', bees.sprayFrom, true],
    ['Продувка, форточки 30%', bees.sprayTo, false],
    [bees.action === 'remove' ? 'Вернуть ульи на место' : 'Открыть летки', bees.returnAt, false],
  ];
  return (
    <div>
      <Block
        title="Препарат"
        hint={<>Категория препарата по справочнику побочных эффектов Biobest или Koppert, срок «вынести» задаётся для конкретного препарата. Вынесенный улей возвращают на то же место, леток в ту же сторону. Плотность {HIVES_PER_1000} семья на 1000 кв. м: здесь {hivesNeeded(area)} (Morandin et al. 2001).</>}
      >
        <Segmented label="Препарат" value={product} onChange={onProduct} options={(['compatible', 'close', 'remove', 'incompatible'] as ProductCat[]).map((v) => ({ v, t: PRODUCT_LABEL[v].short }))} />
        {product === 'remove' && bees.needed && (
          <div className="mt-4 flex items-center justify-between text-[14px]">
            <span className="text-ink-2">Вернуть через</span>
            <Stepper label="Дней до возврата" value={days} onChange={onDays} min={1} max={14} step={1} fmt={(v) => `${v} дн.`} />
          </div>
        )}
      </Block>
      <Block title={title}>
        {bees.action === 'block' ? (
          <p className="flex items-center gap-2 text-[14px] text-ink">
            <i className="size-1.5 rounded-full bg-plume" aria-hidden />
            Выберите препарат, совместимый со шмелями
          </p>
        ) : !bees.needed ? (
          <p className="text-[14px] text-ink-2">Огурец опыляется без шмелей: окно обработки зависит только от климата.</p>
        ) : (
          <ol className="relative grid gap-4 pl-6">
            <i className="absolute bottom-2 left-[5px] top-2 w-px bg-line-2" aria-hidden />
            {times.map(([k, x, main]) => (
              <li key={k} className="relative">
                <i className={`absolute -left-6 top-[7px] size-[11px] rounded-full border-2 ${main ? 'border-leaf bg-leaf' : 'border-ink-3 bg-surface'}`} aria-hidden />
                <span className="text-[22px] font-extralight tracking-[-0.02em] text-ink num">{hhmm(x)}</span>
                <span className="ml-2 text-[13px] text-ink-2">{dayMark(x)}</span>
                <p className="text-[14px] text-ink-2">{k}</p>
              </li>
            ))}
          </ol>
        )}
      </Block>
    </div>
  );
}

export function ClimateDetails({ series, climate, crop, onCrop }: { series: ClimateHour[]; climate: ClimateReport; crop: GhCrop; onCrop: (c: GhCrop) => void }) {
  return (
    <div>
      <Block title="Цветение" hint={<>Индекс 0-100: часы, когда температура, влажность и дефицит давления пара в норме культуры, плюс свет за сутки ({ru(climate.dli)}{climate.norm ? ` из ${climate.norm.dli}` : ''} моль/м²). {climate.crop.sources.join('. ')}.</>}>
        <Segmented label="Культура" value={crop} onChange={onCrop} options={(['tomato', 'cucumber', 'pepper'] as GhCrop[]).map((v) => ({ v, t: CROP_LABEL[v] }))} />
        {climate.index === null || climate.indexAfter === null ? (
          <p className="mt-4 text-[14px] text-ink-2">Норм для этой культуры в источниках нет</p>
        ) : (
          <div className="mt-5 flex items-baseline gap-3">
            <span className="text-[32px] font-extralight leading-none text-ink-2 num">{climate.index}</span>
            <span className="text-ink-3" aria-hidden>
              →
            </span>
            <Big v={String(climate.indexAfter)} u="из 100 после действий" />
          </div>
        )}
      </Block>
      <Block title="Сутки микроклимата">
        <ClimateStrip series={series} report={climate} />
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
          <li className="flex items-center gap-1.5">
            <i className="h-0.5 w-3 rounded-full bg-ink" aria-hidden />
            температура
          </li>
          <li className="flex items-center gap-1.5">
            <i className="h-0.5 w-3 rounded-full bg-leaf" aria-hidden />
            после действий
          </li>
          <li className="flex items-center gap-1.5">
            <i className="size-2 rounded-[2px] bg-leaf/25" aria-hidden />
            норма культуры
          </li>
          <li className="flex items-center gap-1.5">
            <i className="size-1.5 rounded-full bg-pollen" aria-hidden />
            шмели летают
          </li>
        </ul>
      </Block>
      <Block title="Действия по часам">
        <ul className="grid gap-2">
          {climate.actions.length === 0 && <li className="text-[14px] text-ink-2">Климат в норме, действий не нужно</li>}
          {climate.actions.map((a, i) => (
            <li key={i} className="grid grid-cols-[86px_minmax(0,1fr)] gap-3 text-[14px]">
              <span className="text-ink num">
                {String(a.from).padStart(2, '0')}-{String(a.to + 1).padStart(2, '0')}
              </span>
              <span>
                <span className="text-ink">{a.text}</span>
                <span className="block text-[13px] text-ink-2">{a.why}</span>
              </span>
            </li>
          ))}
        </ul>
      </Block>
    </div>
  );
}
