// Карточка вылета: итог одним крупным тонким числом, задание тремя плитками-метриками (как в Weathry), тонкая шкала 48 ч.
// Как посадочный талон: без капительных подписей, без полосок риска, без дублей с вкладкой «Расчёт».
import { AlertTriangle } from 'lucide-react';
import type { HourWx, Plan, Scene } from '../engine/types';
import { riskLabel } from '../engine/optimize';
import { windows } from '../engine/weather';
import type { Mode, Stage } from './MapStage';
import WeatherStrip from './WeatherStrip';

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
  onSelect: (i: number) => void;
  live: boolean;
  liveState: 'off' | 'loading' | 'on' | 'error';
  onLive: (v: boolean) => void;
};

const hh = (h: number) => String(h).padStart(2, '0');
const ru1 = (x: number) => x.toFixed(1).replace('.', ',');
const liters = (v: number) => (v <= 0 ? '0' : v < 1 ? Math.max(0.01, v).toFixed(2).replace('.', ',') : v < 100 ? ru1(Math.round(v * 10) / 10) : String(Math.round(v)));
const FROM = ['с севера', 'с северо-востока', 'с востока', 'с юго-востока', 'с юга', 'с юго-запада', 'с запада', 'с северо-запада'];
const dirFrom = (d: number) => FROM[Math.round((((d % 360) + 360) % 360) / 45) % 8];
const hivesWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'улей' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'улья' : 'ульев');

export default function FlightCard(p: Props) {
  return (
    <section aria-label="Карточка вылета" className="px-5 pb-4 pt-5">
      <Summary plan={p.plan} stage={p.stage} mode={p.mode} onMode={p.onMode} />
      <Facts {...p} />
      <div className="mt-4">
        <WeatherStrip hours={p.hours} scene={p.scene} selected={p.selected} onSelect={p.onSelect} live={p.live} liveState={p.liveState} onLive={p.onLive} />
      </div>
    </section>
  );
}

// одно число и одна фраза. До анализа - подсказка, после сплошной - её литры, после предписания - литры DriftWise.
function Summary({ plan, stage, mode, onMode }: { plan: Plan | null; stage: Stage; mode: Mode; onMode: (m: Mode) => void }) {
  const big = 'flex items-baseline text-[76px] font-light leading-[0.9] tracking-[-0.035em] num';
  if (!plan || (stage !== 'drift' && stage !== 'plan')) {
    return (
      <p className="min-h-[84px] max-w-[320px] text-[15px] leading-snug text-ink-2">
        {stage === 'vision' ? 'Очаги найдены. Дальше посмотрим, куда ветер унесёт сплошную обработку.' : 'Сначала найдём очаги на снимке, потом сравним сплошную обработку с точечной.'}
      </p>
    );
  }
  const b = plan.blanket.liters;
  if (stage === 'drift') {
    return (
      <div className="min-h-[84px]">
        <p className={`${big} text-ink`}>
          {liters(b)}
          <span className="ml-2 text-[22px] font-normal tracking-normal text-ink-2">л</span>
        </p>
        <p className="mt-2 flex items-center gap-2 text-[15px] leading-snug text-ink-2"><i className="h-[3px] w-4 shrink-0 rounded-full" style={{ background: 'repeating-linear-gradient(90deg, var(--color-plume) 0 4px, transparent 4px 6px)' }} aria-hidden />уйдёт при сплошной обработке</p>
      </div>
    );
  }
  // цветение: план не выдаётся, число нейтральное, без зелёного «успеха»
  if (plan.bloom?.level === 'block') {
    return (
      <div className="min-h-[84px]">
        <p className={`${big} text-ink-3`} aria-label={`${liters(plan.smart.liters)} литров, план не выдаётся`}>
          {liters(plan.smart.liters)}
          <span className="ml-2 text-[22px] font-normal tracking-normal text-ink-2">л</span>
        </p>
        <p className="mt-2 flex items-center gap-2 text-[15px] font-medium leading-snug text-plume">
          <AlertTriangle size={15} className="shrink-0" />
          план не выдаётся: цветение
        </p>
        <p className="mt-1.5 text-[13px] leading-snug text-ink-2">{plan.bloom.text}</p>
      </div>
    );
  }
  const smart = mode === 'smart';
  return (
    <div className="min-h-[84px]" role="radiogroup" aria-label="Что показать на карте">
      <button type="button" role="radio" aria-checked={smart} onClick={() => onMode('smart')} className={`press focus-ring -mx-1 block rounded-[10px] px-1 text-left transition-opacity duration-200 ${smart ? '' : 'opacity-50 hover:opacity-80'}`}>
        <span className={`${big} text-ink`}>
          {liters(plan.smart.liters)}
          <span className="ml-2 text-[22px] font-normal tracking-normal text-ink-2">л</span>
        </span>
      </button>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[15px] leading-snug text-ink-2">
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
  const riskTone = !ready ? 'text-ink-2' : risk > 50 ? 'text-plume' : risk > 20 ? 'text-ink' : 'text-leaf';
  return (
    <div className="mt-5 grid grid-cols-3 gap-2">
      <Tile label={vent ? 'Вентиляция' : 'Ветер'}>
        <WindSpark hours={hours} sel={selected} />
        <Num v={ru1(wind)} u="м/с" />
        <p className="truncate text-[12.5px] text-ink-2">{vent ? 'в теплице' : dirFrom(windDir)}</p>
      </Tile>
      <Tile label={day ? `Вылет ${day === 'сегодня' ? 'вечером' : 'завтра'}` : 'Вылет'} title={ban ? 'Культура цветёт: вылет на обработку запрещён до конца цветения.' : 'Можно: вечер и ночь, ветер 1,3-4,5 м/с, без дождя (рекомендации extension-служб США). На шкале ниже окна выделены.'}>
        <WindowArc start={first ? hours[first.start].hour : null} end={first ? hours[first.end].hour + 1 : null} now={hours[selected]?.hour ?? 0} ban={ban} />
        {ban ? <Num v="нет" tone="text-plume" /> : first ? <Num v={`${hours[first.start].hour}-${hours[first.end].hour + 1}`} u="ч" /> : <Num v="нет" tone="text-plume" />}
        <p className="text-[12.5px] leading-tight text-ink-2">{ban ? 'цветение' : first ? 'пчёлы в ульях' : 'окна 48 ч'}</p>
      </Tile>
      <Tile label="Пасека" title={ban ? 'Пчёлы кормятся на цветущей культуре: обработка запрещена.' : ready ? `Риск для пчёл ${risk} из 100: доля препарата у ульев и цветения с поправкой на лёт пчёл. До 20 низкий, до 50 средний.` : undefined}>
        <RiskGauge v={ready ? risk : null} />
        <Num v={String(hives)} u={hivesWord(hives)} />
        <p className={`text-[12.5px] leading-tight ${ban ? 'text-plume' : riskTone}`}>{ban ? 'запрет' : hives === 0 ? 'не отмечены' : ready ? `риск ${lvl.t}` : 'риск после плана'}</p>
      </Tile>
    </div>
  );
}

function Tile({ label, title, children }: { label: string; title?: string; children: React.ReactNode }) {
  return (
    <div className="tile flex min-w-0 flex-col gap-1.5 px-3.5 pb-3 pt-3.5" title={title}>
      <p className="text-[13px] text-ink-2">{label}</p>
      {children}
    </div>
  );
}

function Num({ v, u, tone = 'text-ink' }: { v: string; u?: string; tone?: string }) {
  return (
    <p className={`flex items-baseline gap-1 whitespace-nowrap text-[30px] font-light leading-none tracking-[-0.03em] num ${tone}`}>
      {v}
      {u && <span className="text-[12.5px] font-normal tracking-normal text-ink-2">{u}</span>}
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
