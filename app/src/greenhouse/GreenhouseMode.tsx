// Режим «Теплица» в сетке Weathry, тем же языком, что поле: hero с главным числом и действием по шагам,
// плита «Главное на сегодня» 3+3, снизу действия по часам и схема теплицы. Детали - боковой панелью.
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { AlertTriangle, ArrowUpRight, CalendarDays, ChevronDown, ChevronLeft, Image as ImageIcon, ImageUp, Layers, MapPin, RotateCcw, Sprout, Warehouse, Wind } from 'lucide-react';
import { REMOVE_DAYS_DEFAULT, beePlan, hhmm, type ProductCat } from '../engine/greenhouse/bees.ts';
import { climateReport } from '../engine/greenhouse/climate.ts';
import { DEMO_CLIMATE, DEMO_HOUSE } from '../engine/greenhouse/demo.ts';
import { computeFlow, houseW, rowCount } from '../engine/greenhouse/flow.ts';
import { HIVE_BUFFER_M, planForMode, planGreenhouse } from '../engine/greenhouse/plan.ts';
import type { ClimateHour, GhCrop, House, VentMode } from '../engine/greenhouse/types.ts';
import { DashGrid, Drawer, Icon3D, PillSelect } from '../components/Dash';
import { Card, Num, Small, liters } from '../components/FlightCard';
import { Segmented } from '../components/gs';
import { FlatCard } from '../components/Panel';
import { GreenhouseTop } from './GreenhouseTop.tsx';
import { BeeDetails, ClimateDetails, PlanDetails } from './GreenhousePanel.tsx';
import { ActionList, BeeGauge, BloomFooter, Chip, DayWindow, Fab, VentMini, actionRows } from './GhCards.tsx';
import { CROP_LABEL, GH_THEME, MODE_LABEL, PRODUCT_LABEL, ru } from './labels.ts';
import { PhotoStep, type PhotoResult } from './PhotoStep.tsx';

export const GH_STEPS = ['Фото', 'Очаги', 'Поток', 'План', 'Шмели и климат'] as const;
const CTA = ['Анализировать фото', 'Поток воздуха', 'План по рядам', 'Шмели и климат', 'Сначала'] as const;
type Tab = 'plan' | 'bees' | 'climate';
const TABS: { id: Tab; label: string }[] = [
  { id: 'plan', label: 'План по рядам' },
  { id: 'bees', label: 'Шмели' },
  { id: 'climate', label: 'Климат' },
];
const plural = (n: number, a: string, b: string, c: string) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);

// шаг и культура переживают переход Поле -> Теплица -> Поле в пределах вкладки, как состояние поля
const memo: { step: number; crop: GhCrop | null; product: ProductCat } = { step: 0, crop: null, product: 'close' };

type Props = { house?: House; climate?: ClimateHour[]; pickRef?: MutableRefObject<(() => void) | null> };

export default function GreenhouseMode({ house: base = DEMO_HOUSE, climate: series = DEMO_CLIMATE, pickRef }: Props) {
  const [crop, setCrop] = useState<GhCrop>(memo.crop ?? base.crop);
  const house = useMemo(() => ({ ...base, crop }), [base, crop]);
  const best = useMemo(() => planGreenhouse(base), [base]);
  const [mode, setMode] = useState<VentMode>(best.mode);
  const [product, setProduct] = useState<ProductCat>(memo.product);
  const [days, setDays] = useState(REMOVE_DAYS_DEFAULT);
  const [rate, setRate] = useState(base.rateLM2);
  const [selected, setSelected] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [drawer, setDrawer] = useState<Tab | null>(null);
  const [view, setView] = useState<'top' | 'photo'>('photo');
  const [flowOn, setFlowOn] = useState(true);
  const [planOn, setPlanOn] = useState(true);
  const [upload, setUpload] = useState<{ src: string; name: string } | null>(null);
  const [upRes, setUpRes] = useState<PhotoResult | null>(null);
  const [upErr, setUpErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pickRef) return;
    pickRef.current = () => fileRef.current?.click();
    return () => {
      pickRef.current = null;
    };
  }, [pickRef]);
  useEffect(() => () => void (upload && URL.revokeObjectURL(upload.src)), [upload]);
  // ссылка на шаг: #greenhouse/3 открывает теплицу сразу на плане (для показа и скриншотов)
  useEffect(() => {
    const fromHash = Number(location.hash.split('/')[1]);
    if (location.hash.startsWith('#greenhouse')) history.replaceState(null, '', location.pathname + location.search);
    const n = fromHash > 0 ? fromHash : memo.step;
    if (n > 0 && n < GH_STEPS.length) {
      go(n);
      setView('top');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (n: number) => {
    const k = ((n % GH_STEPS.length) + GH_STEPS.length) % GH_STEPS.length;
    setStep(k);
    if (k === 0) {
      setView('photo');
      setUpRes(null);
    }
    // после анализа демо-фото переходим на схему; своё фото остаётся на экране с результатом
    if (k === 2 || (k === 1 && !upload)) setView('top');
    if (k === 2) setMode('haf'); // как воздух ходит сейчас
    if (k === 3) setMode(best.mode); // план выбирает режим сам
    if (k < 2) setSelected(null);
    if (k >= 2) setFlowOn(true);
    if (k >= 3) setPlanOn(true);
  };
  const onFile = (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return setUpErr('Это не фото. Подойдёт снимок ряда в JPG, PNG или HEIC, сделанный телефоном.');
    setUpErr(null);
    setUpRes(null);
    setUpload({ src: URL.createObjectURL(f), name: f.name.replace(/\.[^.]+$/, '') || 'фото' });
    setStep(0);
    setView('photo');
    if (fileRef.current) fileRef.current.value = '';
  };

  useEffect(() => {
    memo.step = upload ? 0 : step;
    memo.crop = crop;
    memo.product = product;
  }, [step, crop, product, upload]);

  const raw = useMemo(() => (mode === best.mode ? best : planForMode(base, mode)), [base, best, mode]);
  const plan = useMemo(() => {
    const k = rate / base.rateLM2;
    if (k === 1) return raw;
    return { ...raw, stops: raw.stops.map((s) => ({ ...s, liters: s.liters * k })), smart: { ...raw.smart, liters: raw.smart.liters * k }, blanket: { ...raw.blanket, liters: raw.blanket.liters * k } };
  }, [raw, rate, base.rateLM2]);
  const flow = useMemo(() => computeFlow(base, mode), [base, mode]);
  const climate = useMemo(() => climateReport(series, crop), [series, crop]);
  const bees = useMemo(() => beePlan(house, plan, climate, product, days), [house, plan, climate, product, days]);
  const hiveLoad = useMemo(() => {
    const out: Record<string, number> = {};
    const L = plan.smart.liters || 1;
    for (const b of base.hives) {
      let s = 0;
      for (let r = 0; r < flow.rows; r++)
        for (let c = 0; c < flow.cols; c++) if (Math.hypot((c + 0.5) * flow.cellM - b.x, (r + 0.5) * flow.cellM - b.y) <= HIVE_BUFFER_M) s += plan.dep[r * flow.cols + c];
      out[b.id] = s / L;
    }
    return out;
  }, [base, plan, flow]);

  const area = Math.round(base.lengthM * houseW(base));
  const nRows = rowCount(base);
  const planned = step >= 3;
  const beesOn = step >= 4;
  const spots = upload && upRes ? upRes.count : base.hotspots.length;
  const hotRows = new Set(base.hotspots.map((s) => s.row)).size;
  const last = step === GH_STEPS.length - 1;
  const canTab = (t: Tab) => t === 'climate' || planned;
  const open = (t: Tab) => canTab(t) && setDrawer(t);
  const nowH = Math.min(23, new Date().getHours());
  const nowC = series[nowH] ?? series[0];
  const norm = climate.norm;
  const hive = plan.smart.hiveLoad * 100;
  const bumble = climate.crop.pollinator === 'bumblebee';
  const onT = Math.round(plan.smart.onTarget * 100);
  const date = new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', '');

  const nav = (
    <div className="flex items-center gap-2">
      {step > 0 && (
        <button type="button" onClick={() => go(step - 1)} aria-label="Шаг назад" className="press focus-ring grid size-12 shrink-0 place-items-center rounded-full bg-white/[0.06] text-ink-2 hover:text-ink">
          <ChevronLeft size={18} />
        </button>
      )}
      <button type="button" onClick={() => go(step + 1)} className="press focus-ring group flex h-12 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-btn pl-5 pr-4 text-[14.5px] font-semibold text-btn-ink transition-colors hover:bg-btn-hover max-lg:flex-1 max-lg:justify-center">
        {CTA[step]}
        {last ? <RotateCcw size={15} /> : <ArrowUpRight size={16} className="transition-transform duration-[180ms] group-hover:-translate-y-[2px] group-hover:translate-x-[2px]" />}
      </button>
    </div>
  );

  const big = 'flex items-baseline text-[76px] font-extralight leading-[0.92] tracking-[-0.045em] text-ink num max-sm:text-[64px]';
  const unit = 'ml-2 text-[30px] font-extralight tracking-normal';
  const hero = (
    <section aria-label="Итог теплицы" className="hero-card relative flex h-full flex-col rounded-[30px] p-7 max-sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <Icon3D name="greenhouse" size={104} fallback={<Warehouse size={44} strokeWidth={1.2} />} className="-ml-3 -mt-3 max-sm:size-20!" />
        <div className="max-lg:hidden">{nav}</div>
      </div>
      <div className="mt-auto">
        {planned ? (
          <p className={big}>
            {liters(plan.smart.liters)}
            <span className={unit}>л</span>
          </p>
        ) : (
          <p className={big}>
            {area}
            <span className={unit}>м²</span>
          </p>
        )}
        <p className="mt-4 flex items-center gap-3 text-[17px] leading-snug text-ink" aria-live="polite">
          <i className={`shrink-0 rounded-full ${planned ? 'h-[3px] w-4 bg-leaf' : step > 0 ? 'size-2 bg-leaf' : 'size-2 bg-ink-2'}`} aria-hidden />
          {planned ? (
            <span>
              по рядам, вместо{' '}
              <button type="button" onClick={() => open('plan')} className="focus-ring rounded-[4px] underline decoration-plume/70 decoration-dotted decoration-1 underline-offset-[5px] hover:decoration-solid num">
                {ru(plan.blanket.liters, 0)} л
              </button>
            </span>
          ) : step === 0 ? (
            upload ? 'ваше фото ждёт анализа' : 'теплица ждёт анализа фото'
          ) : step === 1 ? (
            `${spots} ${plural(spots, 'очаг найден', 'очага найдено', 'очагов найдено')}, дальше поток`
          ) : (
            'воздух от вентиляторов, дальше план'
          )}
        </p>
        <div className="my-5 h-px bg-line-2" aria-hidden />
        <ul className="grid gap-3 text-[15px] leading-tight text-ink">
          <li className="flex min-w-0 items-center gap-3">
            <MapPin size={18} strokeWidth={1.6} className="shrink-0 text-ink-2" aria-hidden />
            <span className="min-w-0 truncate">
              Теплица 1, {CROP_LABEL[crop].toLowerCase()}
              <span className="text-ink-2 num">, {area} м²</span>
            </span>
          </li>
          <li className="flex items-center gap-3 num">
            <CalendarDays size={18} strokeWidth={1.6} className="shrink-0 text-ink-2" aria-hidden />
            <span>
              {date} <b className="font-semibold">{beesOn && bees.action !== 'block' ? hhmm(bees.sprayFrom) : `${String(nowH).padStart(2, '0')}:00`}</b>
            </span>
          </li>
        </ul>
      </div>
    </section>
  );

  const bloomV = climate.index === null ? null : beesOn ? `${climate.index}→${climate.indexAfter}` : String(climate.index);
  const today = (
    <section aria-labelledby="gh-today" className="today-plate relative flex h-full flex-col rounded-[30px] p-6 max-sm:p-4">
      <header className="flex items-center justify-between gap-3 pb-4">
        <h2 id="gh-today" className="whitespace-nowrap text-[17px] font-normal text-ink">
          Главное на сегодня
        </h2>
        <button type="button" onClick={() => open(planned ? 'plan' : 'climate')} className="press focus-ring flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[0.05] px-3.5 text-[13.5px] text-ink transition-colors hover:bg-white/[0.09]">
          <span className="max-sm:hidden">План и климат</span>
          <span className="sm:hidden">Детали</span>
          <ChevronDown size={14} className="-rotate-90 text-ink-2" aria-hidden />
        </button>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-3 grid-rows-[minmax(0,1fr)_auto] gap-3.5 max-md:grid-cols-2 max-md:grid-rows-none max-md:gap-2.5 max-md:[&>*:first-child]:col-span-2 max-md:[&>*:last-child]:col-span-2">
        <Card label="Вентиляция" onClick={planned ? () => open('plan') : undefined} title="Как воздух несёт туман в выбранном режиме и какая доля раствора ляжет на очаги">
          <VentMini mode={mode} active={step >= 2} />
          <span className="mt-auto flex w-full items-baseline justify-between gap-2">
            {step >= 2 ? <Num v={String(onT)} u="% на очагах" /> : <span className="text-[28px] font-extralight leading-none text-ink-4">0</span>}
            <span className="text-right text-[14px] text-ink-2">{step >= 2 ? MODE_LABEL[mode].toLowerCase() : 'после анализа'}</span>
          </span>
        </Card>
        <Card label="Риск для шмелей" onClick={planned ? () => open('bees') : undefined} title="Доля раствора в буфере 3 м вокруг ульев. До 0,5% низкий, выше 2% высокий">
          <BeeGauge v={planned && bumble ? hive : null} />
          <span className="-mt-12 flex justify-center">{planned && bumble ? <Num v={ru(hive, hive < 1 ? 1 : 0)} u="% у ульев" /> : <Num v={String(base.hives.length)} u={plural(base.hives.length, 'улей', 'улья', 'ульев')} />}</span>
          <span className={`mt-auto pt-2 text-center text-[13px] ${!bumble ? 'text-ink-2' : planned ? (hive <= 0.5 ? 'text-leaf' : hive > 2 ? 'text-plume' : 'text-ink') : 'text-ink-2'}`}>{!bumble ? 'шмели не нужны' : planned ? (hive <= 0.5 ? 'риск низкий' : hive > 2 ? 'риск высокий' : 'риск средний') : 'риск после плана'}</span>
        </Card>
        <Card label="Окно обработки" onClick={beesOn ? () => open('bees') : undefined} title="Шмели в улье, не жарко, лист успеет высохнуть до утра. Короткая обработка отмечена отрезком на шкале суток">
          <DayWindow climate={climate} bees={beesOn && bees.action !== 'block' ? bees : null} />
          <span className="mt-auto flex w-full items-end justify-between gap-2">
            {!beesOn ? (
              <span className="text-[14px] text-ink-2">после плана и шмелей</span>
            ) : bees.action === 'block' ? (
              <span className="flex items-center gap-2 text-[14px] text-ink">
                <i className="size-1.5 rounded-full bg-plume" aria-hidden />
                Препарат нельзя при шмелях
              </span>
            ) : (
              <>
                <span className="grid gap-0.5">
                  <span className="text-[12.5px] text-leaf">Начало</span>
                  <span className="text-[17px] text-ink num">{hhmm(bees.sprayFrom)}</span>
                </span>
                <span className="grid gap-0.5 text-right">
                  <span className="text-[12.5px] text-leaf">Конец</span>
                  <span className="text-[17px] text-ink num">{hhmm(bees.sprayTo)}</span>
                </span>
              </>
            )}
          </span>
        </Card>
        <Small label="Очаги" v={step > 0 ? String(spots) : null} u={plural(spots, 'очаг', 'очага', 'очагов')} note={step > 0 ? (upload ? 'на вашем фото' : `в ${hotRows} рядах из ${nRows}`) : 'после анализа фото'} onClick={planned ? () => open('plan') : undefined} />
        <Small label="Цветение" v={bloomV} u={beesOn ? '' : 'из 100'} note={climate.index === null ? 'норм нет' : beesOn ? 'индекс после действий' : `можно ${climate.indexAfter}`} onClick={() => open('climate')} />
        <Small label="Микроклимат" v={`${Math.round(nowC.t)}°`} u={`${Math.round(nowC.rh)}%`} note={norm ? `норма ${norm.day[0]}-${norm.day[1]}°` : 'сейчас'} onClick={() => open('climate')} />
      </div>
    </section>
  );

  const rows = actionRows(climate, beesOn ? bees : null, plan.stops.length);
  const photoSrc = upload?.src ?? base.hotspots[0].photo.src;
  const right = (
    <div className="list-card relative h-full overflow-hidden rounded-[30px] max-lg:h-auto">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Фото теплицы" />
      {view === 'photo' ? (
        <div className="h-full p-3 lg:pb-[104px]">
          <PhotoStep
            src={photoSrc}
            alt={upload ? `Ваше фото: ${upload.name}` : 'Ряд томата в теплице, фото с телефона'}
            analyzed={step >= 1}
            onResult={(r) => upload && setUpRes(r)}
            onError={() => {
              setUpErr('Фото не открылось. Попробуйте другой снимок, лучше JPG.');
              setUpload(null);
            }}
          />
          {step >= 1 && upload && upRes && (
            <div role="status" className="absolute left-6 top-6 z-10 max-w-[300px] rounded-[18px] border border-line-2 bg-night/95 px-4 py-3">
              <p className="text-[13px] text-ink-2">Ваше фото</p>
              {upRes.count > 0 ? (
                <>
                  <p className="text-[28px] font-extralight leading-tight tracking-[-0.02em] text-ink num">
                    {upRes.count} <span className="text-[15px] text-ink-2">{plural(upRes.count, 'очаг', 'очага', 'очагов')}</span>
                  </p>
                  <p className="text-[13px] text-ink-2">
                    поражено около {Math.max(1, Math.round(upRes.stress * 100))}% листвы, очаги в рамках
                  </p>
                </>
              ) : (
                <p className="mt-1 text-[14px] leading-snug text-ink">Очагов не видно. Если лист болеет, снимите ряд ближе при дневном свете.</p>
              )}
            </div>
          )}
          {step === 0 && (
            <p className="absolute left-6 top-6 z-10 flex items-center gap-2 rounded-full bg-night/90 px-3.5 py-2 text-[13.5px] text-ink">
              <i className="size-1.5 rounded-full bg-ink-2" aria-hidden />
              {upload ? upload.name : 'Ряд 3, снято с телефона'}
            </p>
          )}
        </div>
      ) : (
        <div className="flex h-full items-center justify-center p-4 lg:pb-[98px] lg:pl-3 lg:pr-[72px] lg:pt-3 lg:[&>div]:h-full lg:[&_svg]:h-full">
          <GreenhouseTop house={base} flow={flow} plan={plan} mode={mode} selected={selected} onSelect={setSelected} hiveLoad={hiveLoad} layers={{ flow: step >= 2 && flowOn, plan: planned && planOn }} />
        </div>
      )}
      <div role="toolbar" aria-label="Слои схемы" className="absolute bottom-4 right-4 z-10 flex flex-col items-center gap-2.5 max-lg:bottom-auto max-lg:right-2 max-lg:top-2 max-lg:gap-1.5">
        {view === 'top' && (
          <>
            <Fab disabled={step < 2} on={() => setFlowOn((v) => !v)} pressed={step >= 2 && flowOn} label="Поток воздуха">
              <Wind size={18} strokeWidth={1.6} />
            </Fab>
            <Fab disabled={!planned} on={() => setPlanOn((v) => !v)} pressed={planned && planOn} label="Туман и маршрут тележки">
              <Layers size={18} strokeWidth={1.6} />
            </Fab>
          </>
        )}
        <Fab on={() => setView((v) => (v === 'photo' ? 'top' : 'photo'))} pressed={view === 'photo'} label="Фото ряда">
          <ImageIcon size={18} strokeWidth={1.6} />
        </Fab>
        <Fab disabled={step === 0} on={() => go(0)} label="Начать заново">
          <RotateCcw size={18} strokeWidth={1.6} />
        </Fab>
      </div>
      <div role="group" aria-label="Культура и фото" className="scrollbar-none flex gap-2 max-lg:overflow-x-auto max-lg:px-3 max-lg:pb-3 lg:absolute lg:bottom-4 lg:left-4 lg:z-10">
        {(['tomato', 'cucumber', 'pepper'] as GhCrop[]).map((c) => (
          <Chip key={c} on={crop === c} onClick={() => setCrop(c)} icon={<Sprout size={17} strokeWidth={1.6} />} title={CROP_LABEL[c]} sub={c === 'cucumber' ? 'без шмелей' : 'со шмелями'} />
        ))}
        <Chip on={!!upload} onClick={() => fileRef.current?.click()} icon={<ImageUp size={17} strokeWidth={1.6} />} title="Своё фото" sub={upload ? upload.name : 'загрузить'} />
      </div>
      {upErr && (
        <div role="alert" className="absolute inset-x-3 top-3 z-20 mx-auto flex max-w-[400px] lg:left-auto lg:right-20 lg:mx-0 items-start gap-2 rounded-[14px] border border-line-2 bg-night/95 p-3 text-[14px] leading-snug text-ink">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-plume" />
          <span className="min-w-0 flex-1">{upErr}</span>
          <button type="button" onClick={() => setUpErr(null)} className="focus-ring -m-1 rounded-md px-2 py-1 text-[13px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
            Закрыть
          </button>
        </div>
      )}
    </div>
  );

  const tab = drawer && canTab(drawer) ? drawer : null;
  return (
    <div style={GH_THEME} className="contents">
      <h1 className="sr-only">Теплица 1, {CROP_LABEL[crop].toLowerCase()}</h1>
      <DashGrid
        hero={hero}
        today={today}
        leftTitle="Действия по часам"
        leftAction={<PillSelect label="Препарат" value={product} onChange={setProduct} options={(['compatible', 'close', 'remove', 'incompatible'] as ProductCat[]).map((v) => ({ v, t: PRODUCT_LABEL[v].long }))} />}
        left={<ActionList rows={rows} selected={beesOn ? 'spray' : null} onOpen={(r) => open(r.tab)} footer={<BloomFooter climate={climate} series={series} onClick={() => open('climate')} />} />}
        rightTitle={view === 'photo' ? 'Фото ряда' : 'Схема теплицы'}
        rightAction={
          <PillSelect
            label="Вид"
            value={view}
            onChange={setView}
            options={[
              { v: 'top', t: 'Схема' },
              { v: 'photo', t: 'Фото ряда' },
            ]}
          />
        }
        right={right}
      />
      <Drawer open={tab !== null} onClose={() => setDrawer(null)} label="Детали теплицы">
        <div className="shrink-0 px-5 pb-3 pr-16 pt-5">
          <Segmented role="tablist" label="Детали теплицы" value={tab} onChange={(v) => setDrawer(v)} options={TABS.filter((t) => canTab(t.id)).map((t) => ({ v: t.id, t: t.label }))} />
        </div>
        <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 pt-3">
          <FlatCard.Provider value={true}>
            {tab === 'plan' && <PlanDetails house={base} plan={plan} best={best.mode} mode={mode} onMode={setMode} rate={rate} onRate={setRate} sprayMin={bees.sprayMin} selected={selected} onSelect={setSelected} />}
            {tab === 'bees' && <BeeDetails house={house} bees={bees} product={product} onProduct={setProduct} days={days} onDays={setDays} />}
            {tab === 'climate' && <ClimateDetails series={series} climate={climate} crop={crop} onCrop={setCrop} />}
          </FlatCard.Provider>
        </div>
      </Drawer>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg px-3 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">{nav}</div>
    </div>
  );
}
