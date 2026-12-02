// Верхний ряд сеткой Weathry: hero главного числа (как «28°C») и плита «Сегодня» (как Today's Highlight):
// три большие карточки (ветер, риск для пчёл, окно вылета) и три маленькие (очаги, покрытие, без учёта ветра).
// Числа белые тонкие, цвет только мелкими метками.
import type { ReactNode } from 'react';
import { AlertTriangle, CalendarDays, ChevronDown, Droplets, Flower2, Leaf, MapPin, Plane, SlidersHorizontal, Wind } from 'lucide-react';
import type { HourWx, Plan, Scene, VisionResult } from '../engine/types';
import { riskLabel } from '../engine/optimize';
import { windows } from '../engine/weather';
import type { Mode, Stage } from './MapStage';
import { Icon3D } from './Dash';

const hh = (h: number) => String(h).padStart(2, '0');
const ru1 = (x: number) => x.toFixed(1).replace('.', ',');
const ru = (x: number, d: number) => x.toFixed(d).replace('.', ',');
export const liters = (v: number) => (v <= 0 ? '0' : v < 1 ? Math.max(0.01, v).toFixed(2).replace('.', ',') : v < 100 ? ru1(Math.round(v * 10) / 10) : String(Math.round(v)));
const FROM = ['с севера', 'с северо-востока', 'с востока', 'с юго-востока', 'с юга', 'с юго-запада', 'с запада', 'с северо-запада'];
const dirFrom = (d: number) => FROM[Math.round((((d % 360) + 360) % 360) / 45) % 8];
const plural = (n: number, a: string, b: string, c: string) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);

const STAGE_ICON: Record<Stage, [string, ReactNode]> = {
  pick: ['drone', <Plane size={44} strokeWidth={1.2} />],
  scan: ['drone', <Plane size={44} strokeWidth={1.2} />],
  vision: ['sprout', <Leaf size={44} strokeWidth={1.2} />],
  drift: ['wind', <Wind size={44} strokeWidth={1.2} />],
  plan: ['droplet', <Droplets size={44} strokeWidth={1.2} />],
};

// фаза растения продуктовыми словами: главное для цветения и для пчёл
const PHASE: Record<string, { t: string; tone: 'ok' | 'block' | 'warn' }> = {
  sunflower: { t: 'Бутонизация, до цветения около 14 дней', tone: 'ok' },
  wheat: { t: 'Колошение, пчёлы на посеве не кормятся', tone: 'ok' },
  orchard: { t: 'Цветение: обработка запрещена', tone: 'block' },
};
function phaseOf(scene: Scene) {
  const known = PHASE[scene.id];
  if (known) return known;
  if (scene.cropFlowering) return { t: 'Цветение: обработка запрещена', tone: 'block' as const };
  if (scene.cropFlowering === false) return { t: 'До цветения: окно для лечения открыто', tone: 'ok' as const };
  return { t: 'Фаза не указана: если посев цветёт, не опрыскиваем', tone: 'warn' as const };
}

type HeroProps = { plan: Plan | null; stage: Stage; mode: Mode; onMode: (m: Mode) => void; scene: Scene; hours: HourWx[]; selected: number; action: ReactNode };

// hero как «28°C»: объёмная иконка, огромное тонкое число, строка смысла, тонкая линия, место и час; действие в углу
export function Hero(p: HeroProps) {
  const parts = p.scene.title.split(',');
  const crop = parts[0];
  const area = parts.slice(1).join(',').trim();
  const region = p.scene.place.split(',')[0];
  const h = p.hours[p.selected];
  const [icon, fb] = STAGE_ICON[p.stage];
  const phase = phaseOf(p.scene);
  return (
    <section aria-label="Итог" className="hero-card relative flex h-full flex-col rounded-[30px] p-7 max-sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <Icon3D name={icon} size={104} fallback={fb} className="-ml-3 -mt-3 max-sm:size-20!" />
        <div className="max-lg:hidden">{p.action}</div>
      </div>
      <div className="mt-auto">
        <Summary plan={p.plan} stage={p.stage} mode={p.mode} onMode={p.onMode} area={area} />
        <div className="my-5 h-px bg-line-2" aria-hidden />
        <ul className="grid gap-3 text-[15px] leading-tight text-ink">
          <li className="flex min-w-0 items-center gap-3">
            <MapPin size={18} strokeWidth={1.6} className="shrink-0 text-ink-2" aria-hidden />
            <span className="min-w-0 truncate">
              {crop}
              {region && region !== crop && <span className="text-ink-2">, {region}</span>}
            </span>
          </li>
          <li className="flex min-w-0 items-center gap-3">
            <Flower2 size={18} strokeWidth={1.6} className={`shrink-0 ${phase.tone === 'block' ? 'text-plume' : 'text-ink-2'}`} aria-hidden />
            <span className={`min-w-0 truncate ${phase.tone === 'ok' ? '' : 'text-plume'}`} title={phase.t}>
              {phase.t}
            </span>
          </li>
          {h && (
            <li className="flex items-center gap-3 num">
              <CalendarDays size={18} strokeWidth={1.6} className="shrink-0 text-ink-2" aria-hidden />
              <span>
                {new Date(h.t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', '')} <b className="font-semibold">{hh(h.hour)}:00</b>
              </span>
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}

// одно число и одна фраза. До анализа - площадь поля, после сплошной - её литры, после предписания - литры DriftWise
function Summary({ plan, stage, mode, onMode, area }: { plan: Plan | null; stage: Stage; mode: Mode; onMode: (m: Mode) => void; area: string }) {
  const big = 'flex items-baseline text-[76px] font-extralight leading-[0.92] tracking-[-0.045em] num max-sm:text-[64px]';
  const unit = <span className="ml-2 text-[30px] font-extralight tracking-normal">л</span>;
  const line = 'mt-4 flex items-center gap-3 text-[17px] leading-snug text-ink';
  if (!plan || (stage !== 'drift' && stage !== 'plan')) {
    const m = area.match(/^([\d,.]+)\s*(.*)$/);
    return (
      <div>
        {m && (
          <p className={`${big} text-ink`}>
            {m[1]}
            <span className="ml-2 text-[30px] font-extralight tracking-normal">{m[2]}</span>
          </p>
        )}
        <p className={line}>
          <i className={`size-2 shrink-0 rounded-full ${stage === 'vision' ? 'bg-leaf' : 'bg-ink-2'}`} aria-hidden />
          {stage === 'vision' ? 'очаги найдены, дальше снос' : stage === 'scan' ? 'ищем очаги на снимке' : 'поле ждёт анализа'}
        </p>
      </div>
    );
  }
  const b = plan.blanket.liters;
  if (stage === 'drift') {
    return (
      <div>
        <p className={`${big} text-ink`}>
          {liters(b)}
          {unit}
        </p>
        <p className={line}>
          <i className="h-[3px] w-4 shrink-0 rounded-full" style={{ background: 'repeating-linear-gradient(90deg, var(--color-plume) 0 4px, transparent 4px 6px)' }} aria-hidden />
          уйдёт при сплошной обработке
        </p>
      </div>
    );
  }
  if (plan.bloom?.level === 'block') {
    return (
      <div>
        <p className={`${big} text-ink-3`} aria-label={`${liters(plan.smart.liters)} литров, план не выдаётся`}>
          {liters(plan.smart.liters)}
          {unit}
        </p>
        <p className={line}>
          <AlertTriangle size={16} className="shrink-0 text-plume" />
          план не выдаётся: цветение
        </p>
      </div>
    );
  }
  const smart = mode === 'smart';
  return (
    <div role="radiogroup" aria-label="Что показать на карте">
      <button type="button" role="radio" aria-checked={smart} onClick={() => onMode('smart')} className={`press focus-ring -mx-1 block rounded-[12px] px-1 text-left transition-opacity duration-200 ${smart ? '' : 'opacity-50 hover:opacity-80'}`}>
        <span className={`${big} text-ink`}>
          {liters(plan.smart.liters)}
          {unit}
        </span>
      </button>
      <p className={`${line} flex-wrap gap-x-3`}>
        <i className="h-[3px] w-4 shrink-0 rounded-full bg-leaf" aria-hidden />
        <span>
          на очаги, вместо{' '}
          <button
            type="button"
            role="radio"
            aria-checked={!smart}
            onClick={() => onMode('blanket')}
            className={`focus-ring rounded-[4px] text-ink underline decoration-1 underline-offset-[5px] transition-colors num ${smart ? 'decoration-dotted decoration-plume/70 hover:decoration-solid' : 'font-medium decoration-plume decoration-solid'}`}
          >
            {liters(b)} л
          </button>
        </span>
      </p>
    </div>
  );
}

export type DetailTab = 'vision' | 'diag' | 'drift' | 'plan';

type TodayProps = {
  plan: Plan | null;
  vision: VisionResult | null;
  stage: Stage;
  scene: Scene;
  hours: HourWx[];
  selected: number;
  wind: number;
  windDir: number;
  hives: number;
  risk: number;
  ready: boolean;
  windOpen: boolean;
  onWind: () => void;
  windPanel: ReactNode;
  onOpen: (t: DetailTab) => void;
  canOpen: (t: DetailTab) => boolean;
};

// плита «Сегодня», как Today's Highlight: 3 большие карточки сверху, 3 маленькие снизу
export function Today(p: TodayProps) {
  const ban = p.plan?.bloom?.level === 'block';
  const vent = p.scene.windSource === 'ventilation';
  const first = windows(p.hours, p.scene)[0];
  const sel = p.hours[p.selected];
  const haTotal = (p.scene.widthM * p.scene.heightM) / 1e4;
  const seen = p.vision !== null && p.stage !== 'scan';
  const sickHa = seen ? p.vision!.stressShare * haTotal : 0;
  const spots = seen ? p.vision!.detections.length : 0;
  const sprayed = p.stage === 'drift' || p.stage === 'plan';
  const cov = p.plan && sprayed ? p.plan.smart.coverage : null;
  const covN = p.plan && sprayed && p.plan.naive ? p.plan.naive.coverage : null;
  const lvl = riskLabel(p.risk);
  return (
    <section aria-labelledby="today-h" className="today-plate relative flex h-full flex-col rounded-[30px] p-6 max-sm:p-4">
      <header className="flex items-center justify-between gap-3 pb-4">
        <h2 id="today-h" className="whitespace-nowrap text-[17px] font-normal text-ink">
          Главное на сегодня
        </h2>
        <button type="button" disabled={!p.canOpen('diag')} onClick={() => p.onOpen('diag')} className="press focus-ring flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[0.05] px-3.5 text-[13.5px] text-ink transition-colors hover:bg-white/[0.09] disabled:opacity-40">
          <span className="max-sm:hidden">Диагноз и расчёт</span>
          <span className="sm:hidden">Детали</span>
          <ChevronDown size={14} className="-rotate-90 text-ink-2" aria-hidden />
        </button>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-3 grid-rows-[minmax(0,1fr)_auto] gap-3.5 max-md:grid-cols-2 max-md:grid-rows-none max-md:gap-2.5 max-md:[&>*:first-child]:col-span-2 max-md:[&>*:last-child]:col-span-2">
        {/* ветер: щелчок открывает ползунки и компас */}
        <button type="button" onClick={p.onWind} aria-expanded={p.windOpen} aria-controls="wind-pop" className={`hl-card press-soft focus-ring group flex min-h-[176px] flex-col p-5 text-left ${p.windOpen ? 'ring-1 ring-line-3' : ''}`}>
          <span className="flex w-full items-center justify-between text-[16px] text-ink">
            {vent ? 'Вентиляция' : 'Ветер'}
            <SlidersHorizontal size={16} className="text-ink-3 transition-colors group-hover:text-ink" aria-hidden />
          </span>
          <WindSpark hours={p.hours} sel={p.selected} />
          <span className="mt-auto flex w-full items-baseline justify-between gap-2">
            <Num v={ru1(p.wind)} u="м/с" />
            <span className="text-[14px] text-ink-2">{vent ? 'в теплице' : dirFrom(p.windDir)}</span>
          </span>
        </button>
        {/* риск для пчёл: дуга-гейдж как UV Index */}
        <Card label="Риск для пчёл" onClick={p.canOpen('plan') ? () => p.onOpen('plan') : undefined} title={p.ready ? `Риск ${p.risk} из 100: доля препарата у ульев и цветения с поправкой на лёт пчёл. До 20 низкий, до 50 средний.` : undefined}>
          <RiskGauge v={p.ready && !ban ? p.risk : null} />
          <span className="-mt-12 flex justify-center">{ban ? <Num v="стоп" /> : p.ready ? <Num v={String(p.risk)} u="из 100" /> : <Num v={String(p.hives)} u={plural(p.hives, 'улей', 'улья', 'ульев')} />}</span>
          <span className={`mt-auto pt-2 text-center text-[13px] ${ban || (p.ready && p.risk > 50) ? 'text-plume' : p.ready && p.risk <= 20 ? 'text-leaf' : 'text-ink-2'}`}>{ban ? 'цветение' : p.ready ? `риск ${lvl.t}` : 'риск после расчёта'}</span>
        </Card>
        {/* окно вылета: полудуга суток как Sunrise & Sunset */}
        <Card label="Окно вылета" title="Вечер и ночь, ветер 1,3-4,5 м/с, без дождя: пчёлы в ульях, облако не уносит.">
          <WindowArc start={first ? p.hours[first.start].hour : null} end={first ? p.hours[first.end].hour + 1 : null} now={sel?.hour ?? 0} ban={ban} />
          <span className="mt-auto flex w-full items-end justify-between gap-2">
            {ban || !first ? (
              <span className="text-[15px] text-ink">{ban ? 'Обработка запрещена' : 'Окон на 48 ч нет'}</span>
            ) : (
              <>
                <span className="grid gap-0.5">
                  <span className="text-[12.5px] text-leaf">Начало</span>
                  <span className="text-[17px] text-ink num">{hh(p.hours[first.start].hour)}:00</span>
                </span>
                <span className="grid gap-0.5 text-right">
                  <span className="text-[12.5px] text-leaf">Конец</span>
                  <span className="text-[17px] text-ink num">{hh((p.hours[first.end].hour + 1) % 24 || 24)}:00</span>
                </span>
              </>
            )}
          </span>
        </Card>
        <Small label="Очаги" v={seen ? ru(sickHa, sickHa < 10 ? 2 : 1) : null} u="га" note={seen ? `${spots} ${plural(spots, 'пятно', 'пятна', 'пятен')} на снимке` : 'после анализа'} onClick={p.canOpen('vision') ? () => p.onOpen('vision') : undefined} />
        <Small label="Покрытие" v={cov !== null ? String(Math.round(cov * 100)) : null} u="%" note={cov !== null ? 'очагов получат дозу' : 'после расчёта сноса'} onClick={p.canOpen('plan') ? () => p.onOpen('plan') : undefined} />
        <Small label="Без учёта ветра" v={covN !== null ? String(Math.round(covN * 100)) : null} u="%" note={covN !== null ? 'если лить прямо над очагом' : 'сравнение после сноса'} onClick={p.canOpen('drift') ? () => p.onOpen('drift') : undefined} />
      </div>
      {p.windOpen && p.windPanel}
    </section>
  );
}

export function Card({ label, title, onClick, children }: { label: string; title?: string; onClick?: () => void; children: ReactNode }) {
  const cls = 'hl-card flex min-h-[176px] flex-col p-5 text-left';
  const head = <span className="flex w-full items-center justify-between text-[16px] text-ink">{label}</span>;
  if (onClick)
    return (
      <button type="button" onClick={onClick} title={title} className={`${cls} press-soft focus-ring`}>
        {head}
        {children}
      </button>
    );
  return (
    <div className={cls} title={title}>
      {head}
      {children}
    </div>
  );
}

// маленькая карточка как Humidity: подпись, число слева, короткая пояснительная строка справа
export function Small({ label, v, u, note, onClick }: { label: string; v: string | null; u: string; note: string; onClick?: () => void }) {
  const inner = (
    <>
      <span className="text-[15px] text-ink">{label}</span>
      <span className="mt-2 flex w-full items-end justify-between gap-3 max-md:flex-col max-md:items-start max-md:gap-1.5">
        {v !== null ? <Num v={v} u={u} /> : <span className="text-[28px] font-extralight leading-none text-ink-4">0</span>}
        <span className="max-w-[120px] text-right text-[12.5px] leading-snug text-ink-2 max-md:max-w-none max-md:text-left">{note}</span>
      </span>
    </>
  );
  const cls = 'hl-card flex min-h-[92px] flex-col px-5 py-4 text-left';
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} press-soft focus-ring`}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

export function Num({ v, u }: { v: string; u?: string }) {
  return (
    <span className="flex items-baseline gap-1.5 whitespace-nowrap text-[34px] font-extralight leading-none tracking-[-0.035em] text-ink num">
      {v}
      {u && <span className="text-[13px] font-normal tracking-normal text-ink-2">{u}</span>}
    </span>
  );
}

// ветер: линия прогноза на сутки и столбики под ней, выбранный час светлый
function WindSpark({ hours, sel }: { hours: HourWx[]; sel: number }) {
  const from = Math.max(0, Math.min(sel, hours.length - 24));
  const h = hours.slice(from, from + 24);
  if (h.length < 2) return <div className="h-16" />;
  const max = Math.max(5, ...h.map((x) => x.wind));
  const W = 96;
  const x = (i: number) => (i / (h.length - 1)) * W;
  const y = (v: number) => 22 - (v / max) * 18;
  const d = h.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.wind).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} 40`} className="my-2 h-16 w-full" preserveAspectRatio="none" aria-hidden>
      <path d={d} fill="none" stroke="var(--color-ink-2)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      {h.map((p, i) => {
        const on = from + i === sel;
        const bh = 2 + (p.wind / max) * 10;
        return <rect key={i} x={x(i) - 0.8} y={39 - bh} width="1.6" height={bh} rx="0.8" fill={on ? 'var(--color-leaf)' : p.wind >= 1.3 && p.wind <= 4.5 ? 'var(--color-ink-3)' : 'var(--color-ink-4)'} />;
      })}
    </svg>
  );
}

// окно вылета: полудуга суток, окно зелёным, точка - выбранный час
export function WindowArc({ start, end, now, ban }: { start: number | null; end: number | null; now: number; ban: boolean }) {
  const R = 42;
  const pt = (hr: number) => {
    const a = Math.PI * (1 - Math.min(24, Math.max(0, hr)) / 24);
    return [50 + R * Math.cos(a), 48 - R * Math.sin(a)] as const;
  };
  const arc = (a: number, b: number) => {
    const [x1, y1] = pt(a);
    const [x2, y2] = pt(b);
    return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${R} ${R} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  };
  const [nx, ny] = pt(now);
  const e = start !== null && end !== null ? (end <= start ? 24 : end) : null;
  return (
    <svg viewBox="0 0 100 52" className="mx-auto my-1 h-[70px] w-full max-w-[200px]" aria-hidden>
      <path d={arc(0, 24)} fill="none" stroke="var(--color-ink-3)" strokeWidth="0.8" strokeDasharray="1.6 2.4" />
      {e !== null && start !== null && !ban && <path d={arc(start, e)} fill="none" stroke="var(--color-leaf)" strokeWidth="2.4" strokeLinecap="round" />}
      <line x1="2" y1="48.5" x2="98" y2="48.5" stroke="var(--color-line-2)" strokeWidth="0.8" />
      <line x1={nx} y1={ny} x2={nx} y2="48.5" stroke="var(--color-line-2)" strokeWidth="0.8" />
      <circle cx={nx} cy={ny} r="3" fill={ban ? 'var(--color-plume)' : 'var(--color-ink)'} />
    </svg>
  );
}

// риск для пчёл 0-100: толстая дуга с делениями, до 20 зелёная, до 50 светлая, выше коралловая
export function RiskGauge({ v }: { v: number | null }) {
  const R = 40;
  const len = Math.PI * R;
  const p = v === null ? 0 : Math.min(100, Math.max(0, v)) / 100;
  const c = v === null ? 'var(--color-ink-4)' : v > 50 ? 'var(--color-plume)' : v > 20 ? 'var(--color-ink)' : 'var(--color-leaf)';
  const d = `M10 50 A${R} ${R} 0 0 1 90 50`;
  const tick = (t: number) => {
    const a = Math.PI * (1 - t / 100);
    return [50 + 31 * Math.cos(a), 50 - 31 * Math.sin(a)];
  };
  return (
    <svg viewBox="0 0 100 54" className="mx-auto my-1 h-[88px] w-full max-w-[200px]" aria-hidden>
      <path d={d} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="9" />
      <path d={`M2 50 A48 48 0 0 1 98 50`} fill="none" stroke="var(--color-line-2)" strokeWidth="0.6" />
      {v !== null && <path d={d} fill="none" stroke={c} strokeWidth="9" strokeDasharray={`${Math.max(0.01, p * len)} ${len}`} />}
      {[0, 100].map((t) => {
        const [x, y] = tick(t);
        return (
          <text key={t} x={x} y={y + 2} textAnchor="middle" fontSize="5" fill="var(--color-ink-3)">
            {t}
          </text>
        );
      })}
    </svg>
  );
}
