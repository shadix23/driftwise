// Карточка вылета: hero с итогом одним крупным тонким числом и местом, ниже задание тремя плитками-метриками (как в Weathry).
// Как посадочный талон: без капительных подписей, без полосок риска, без дублей с вкладкой «Расчёт».
import { AlertTriangle, CalendarDays, MapPin } from 'lucide-react';
import type { HourWx, Plan, Scene } from '../engine/types';
import { riskLabel } from '../engine/optimize';
import { windows } from '../engine/weather';
import type { Mode, Stage } from './MapStage';

type Props = {
  plan: Plan | null;
  stage: Stage;
  mode: Mode;
  onMode: (m: Mode) => void;
  risk: number;
  ready: boolean;
  hives: number;
  wind: number;
  windDir: number;
  hours: HourWx[];
  scene: Scene;
  selected: number;
};

const hh = (h: number) => String(h).padStart(2, '0');
const ru1 = (x: number) => x.toFixed(1).replace('.', ',');
const liters = (v: number) => (v <= 0 ? '0' : v < 1 ? Math.max(0.01, v).toFixed(2).replace('.', ',') : v < 100 ? ru1(Math.round(v * 10) / 10) : String(Math.round(v)));
const FROM = ['с севера', 'с северо-востока', 'с востока', 'с юго-востока', 'с юга', 'с юго-запада', 'с запада', 'с северо-запада'];
const dirFrom = (d: number) => FROM[Math.round((((d % 360) + 360) % 360) / 45) % 8];
const hivesWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'улей' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'улья' : 'ульев');

export default function FlightCard(p: Props) {
  return (
    <>
      <Hero {...p} />
      <Facts {...p} />
    </>
  );
}

// hero как «28°C» в Weathry: крупное тонкое число, одна строка смысла, тонкая линия, ниже место и час
function Hero(p: Props) {
  const parts = p.scene.title.split(',');
  const crop = parts[0];
  const area = parts.slice(1).join(',').trim();
  const region = p.scene.place.split(',')[0];
  const h = p.hours[p.selected];
  return (
    <section aria-label="Итог" className="hero-card shrink-0 rounded-[28px] border border-line p-6 max-sm:p-5">
      <Summary plan={p.plan} stage={p.stage} mode={p.mode} onMode={p.onMode} area={area} />
      <div className="my-4 h-px bg-line-2" aria-hidden />
      <ul className="grid gap-2 text-[15px] leading-tight text-ink">
        <li className="flex min-w-0 items-center gap-2.5">
          <MapPin size={17} className="shrink-0 text-ink-2" aria-hidden />
          <span className="min-w-0">
            {crop}
            {area && <span className="num">, {area}</span>}
            {region && region !== crop && <span className="text-ink-2">, {region}</span>}
          </span>
        </li>
        {h && (
          <li className="flex items-center gap-2.5 num">
            <CalendarDays size={17} className="shrink-0 text-ink-2" aria-hidden />
            <span>
              {new Date(h.t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} <b className="font-semibold">{hh(h.hour)}:00</b>
            </span>
          </li>
        )}
      </ul>
    </section>
  );
}

// одно число и одна фраза. До анализа - что будет, после сплошной - её литры, после предписания - литры DriftWise.
function Summary({ plan, stage, mode, onMode, area }: { plan: Plan | null; stage: Stage; mode: Mode; onMode: (m: Mode) => void; area: string }) {
  const big = 'flex items-baseline text-[64px] font-light leading-[0.95] tracking-[-0.04em] num lg:text-[72px]';
  const unit = <span className="ml-2 text-[24px] font-light tracking-normal text-ink-2">л</span>;
  const line = 'mt-3 flex items-center gap-2.5 text-[16px] leading-snug text-ink';
  // до расчёта: площадь поля тем же крупным числом, высота hero не прыгает после анализа
  if (!plan || (stage !== 'drift' && stage !== 'plan')) {
    const m = area.match(/^([\d,.]+)\s*(.*)$/);
    return (
      <div>
        {m && (
          <p className={`${big} text-ink`}>
            {m[1]}
            <span className="ml-2 text-[24px] font-light tracking-normal text-ink-2">{m[2]}</span>
          </p>
        )}
        <p className={line}>
          <i className={`size-2 shrink-0 rounded-full ${stage === 'vision' ? 'bg-leaf' : 'bg-ink-2'}`} aria-hidden />
          {stage === 'vision' ? 'очаги найдены, дальше снос' : stage === 'scan' ? 'ищем очаги на снимке' : 'снимок готов к анализу'}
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
  // цветение: план не выдаётся, число нейтральное, без зелёного «успеха»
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
        <p className="mt-1.5 line-clamp-2 text-[13.5px] leading-snug text-ink-2">{plan.bloom.text}</p>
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
      <p className={`${line} flex-wrap gap-x-2.5`}>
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
          </button>{' '}
          при сплошной
        </span>
      </p>
    </div>
  );
}

// задание пилоту тремя плитками: подпись, мини-визуализация, крупное тонкое число с маленькой единицей
function Facts({ hours, scene, wind, windDir, hives, risk, ready, plan, selected }: Props) {
  const ban = plan?.bloom?.level === 'block';
  const first = windows(hours, scene)[0];
  const midnight = hours.findIndex((h, i) => i > 0 && h.hour === 0);
  const vent = scene.windSource === 'ventilation';
  const day = first ? (midnight > 0 && first.start >= midnight ? 'завтра' : 'сегодня') : '';
  const lvl = riskLabel(risk);
  const riskTone = ready && risk > 50 ? 'text-plume' : 'text-ink-2';
  return (
    <div className="grid shrink-0 grid-cols-2 gap-2.5">
      <Tile label={vent ? 'Вентиляция' : 'Ветер'}>
        <WindSpark hours={hours} sel={selected} />
        <Num v={ru1(wind)} u="м/с" />
        <p className="text-[14px] leading-tight text-ink-2">{vent ? 'в теплице' : dirFrom(windDir)}</p>
      </Tile>
      <Tile label={day ? `Вылет ${day === 'сегодня' ? 'вечером' : 'завтра'}` : 'Вылет'} title={ban ? 'Культура цветёт: вылет на обработку запрещён до конца цветения.' : 'Можно: вечер и ночь, ветер 1,3-4,5 м/с, без дождя (рекомендации extension-служб США). На шкале часов окна выделены.'}>
        <WindowArc start={first ? hours[first.start].hour : null} end={first ? hours[first.end].hour + 1 : null} now={hours[selected]?.hour ?? 0} ban={ban} />
        {ban || !first ? <Num v="нет" /> : <Num v={`${hours[first.start].hour}-${hours[first.end].hour + 1}`} u="ч" />}
        <p className={`text-[14px] leading-tight ${ban || !first ? 'text-plume' : 'text-ink-2'}`}>{ban ? 'цветение' : first ? 'пчёлы в ульях' : 'окон 48 ч нет'}</p>
      </Tile>
      {/* пасека широкой плиткой, как нижний ряд Weathry: слева число, справа гейдж риска */}
      <div className="tile col-span-2 flex items-center gap-4 px-5 py-4" title={ban ? 'Пчёлы кормятся на цветущей культуре: обработка запрещена.' : ready ? `Риск для пчёл ${risk} из 100: доля препарата у ульев и цветения с поправкой на лёт пчёл. До 20 низкий, до 50 средний.` : undefined}>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] text-ink">Пасека</p>
          <Num v={String(hives)} u={hivesWord(hives)} />
        </div>
        <p className={`max-w-[150px] text-right text-[14px] leading-snug ${ban ? 'text-plume' : riskTone}`}>{ban ? 'обработка запрещена' : hives === 0 ? 'ульи не отмечены' : ready ? `риск для пчёл ${lvl.t}` : 'риск после расчёта'}</p>
        <div className="w-[88px] shrink-0">
          <RiskGauge v={ready ? risk : null} />
        </div>
      </div>
    </div>
  );
}

function Tile({ label, title, children }: { label: string; title?: string; children: React.ReactNode }) {
  return (
    <div className="tile flex min-w-0 flex-col gap-1.5 px-4 pb-4 pt-3.5 lg:px-5 lg:pt-4" title={title}>
      <p className="text-[15px] text-ink">{label}</p>
      {children}
    </div>
  );
}

function Num({ v, u, tone = 'text-ink' }: { v: string; u?: string; tone?: string }) {
  return (
    <p className={`mt-1 flex items-baseline gap-1 whitespace-nowrap text-[30px] font-light leading-none tracking-[-0.035em] num ${tone}`}>
      {v}
      {u && <span className="text-[13px] font-normal tracking-normal text-ink-2">{u}</span>}
    </p>
  );
}

// ветер: линия прогноза на сутки и столбики под ней, выбранный час светлый
function WindSpark({ hours, sel }: { hours: HourWx[]; sel: number }) {
  const from = Math.max(0, Math.min(sel, hours.length - 24));
  const h = hours.slice(from, from + 24);
  if (h.length < 2) return <div className="h-12" />;
  const max = Math.max(5, ...h.map((x) => x.wind));
  const W = 96;
  const x = (i: number) => (i / (h.length - 1)) * W;
  const y = (v: number) => 20 - (v / max) * 17;
  const d = h.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.wind).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} 36`} className="h-12 w-full" preserveAspectRatio="none" aria-hidden>
      <path d={d} fill="none" stroke="var(--color-ink-2)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      {h.map((p, i) => {
        const on = from + i === sel;
        const bh = 2 + (p.wind / max) * 9;
        return <rect key={i} x={x(i) - 0.9} y={35 - bh} width="1.8" height={bh} rx="0.9" fill={on ? 'var(--color-ink)' : p.wind >= 1.3 && p.wind <= 4.5 ? 'var(--color-ink-3)' : 'var(--color-ink-4)'} />;
      })}
    </svg>
  );
}

// окно вылета: полудуга суток как «восход и закат», окно зелёным, точка - выбранный час
function WindowArc({ start, end, now, ban }: { start: number | null; end: number | null; now: number; ban: boolean }) {
  const R = 40;
  const pt = (hr: number) => {
    const a = Math.PI * (1 - Math.min(24, Math.max(0, hr)) / 24);
    return [48 + R * Math.cos(a), 44 - R * Math.sin(a)] as const;
  };
  const arc = (a: number, b: number) => {
    const [x1, y1] = pt(a);
    const [x2, y2] = pt(b);
    return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${R} ${R} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  };
  const [nx, ny] = pt(now);
  const e = start !== null && end !== null ? (end <= start ? 24 : end) : null;
  return (
    <svg viewBox="0 0 96 46" className="h-12 w-full" aria-hidden>
      <path d={arc(0, 24)} fill="none" stroke="var(--color-ink-4)" strokeWidth="1.25" strokeDasharray="2 3" />
      {e !== null && start !== null && !ban && <path d={arc(start, e)} fill="none" stroke="var(--color-leaf)" strokeWidth="2.5" strokeLinecap="round" />}
      <line x1="4" y1="44.5" x2="92" y2="44.5" stroke="var(--color-line-2)" strokeWidth="1" />
      <circle cx={nx} cy={ny} r="3.2" fill={ban ? 'var(--color-plume)' : 'var(--color-ink)'} />
    </svg>
  );
}

// риск для пчёл 0-100: дуга-гейдж, до 20 зелёная, до 50 светлая, выше коралловая
function RiskGauge({ v }: { v: number | null }) {
  const R = 40;
  const len = Math.PI * R;
  const p = v === null ? 0 : Math.min(100, Math.max(0, v)) / 100;
  const c = v === null ? 'var(--color-ink-4)' : v > 50 ? 'var(--color-plume)' : v > 20 ? 'var(--color-ink)' : 'var(--color-leaf)';
  const d = `M8 44 A${R} ${R} 0 0 1 88 44`;
  return (
    <svg viewBox="0 0 96 46" className="h-12 w-full" aria-hidden>
      <path d={d} fill="none" stroke="var(--color-ink-4)" strokeWidth="5" strokeLinecap="round" />
      {v !== null && <path d={d} fill="none" stroke={c} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${Math.max(0.01, p * len)} ${len}`} />}
    </svg>
  );
}
