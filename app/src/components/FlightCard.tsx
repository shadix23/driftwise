// Карточка вылета: итог одной фразой и одним числом, задание тремя строками-фактами, тонкая шкала 48 ч.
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
  const big = 'flex items-baseline text-[56px] font-medium leading-[0.95] tracking-[-0.04em]';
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
        <p className={`${big} text-plume`}>
          {liters(b)}
          <span className="ml-2 font-normal">л</span>
        </p>
        <p className="mt-2 text-[15px] leading-snug text-ink-2">уйдёт при сплошной обработке</p>
      </div>
    );
  }
  // цветение: план не выдаётся, число нейтральное, без зелёного «успеха»
  if (plan.bloom?.level === 'block') {
    return (
      <div className="min-h-[84px]">
        <p className={`${big} text-ink-3`} aria-label={`${liters(plan.smart.liters)} литров, план не выдаётся`}>
          {liters(plan.smart.liters)}
          <span className="ml-2 font-normal">л</span>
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
        <span className={`${big} text-leaf`}>
          {liters(plan.smart.liters)}
          <span className="ml-2 font-normal">л</span>
        </span>
      </button>
      <p className="mt-2 text-[15px] leading-snug text-ink-2">
        вместо{' '}
        <button
          type="button"
          role="radio"
          aria-checked={!smart}
          onClick={() => onMode('blanket')}
          className={`focus-ring rounded-[4px] text-plume underline decoration-1 underline-offset-[5px] transition-colors ${smart ? 'decoration-dotted decoration-plume/60 hover:decoration-solid' : 'font-medium decoration-solid'}`}
        >
          {liters(b)} л
        </button>{' '}
        при сплошной обработке
      </p>
    </div>
  );
}

// задание пилоту словами: подпись слева, значение справа, без рамок
function Facts({ hours, scene, wind, windDir, hives, risk, ready, plan }: Props) {
  const ban = plan?.bloom?.level === 'block';
  const first = windows(hours, scene)[0];
  const midnight = hours.findIndex((h, i) => i > 0 && h.hour === 0);
  const vent = scene.windSource === 'ventilation';
  const flight = first ? `${midnight > 0 && first.start >= midnight ? 'завтра' : 'сегодня'} ${hh(hours[first.start].hour)}:00-${hh(hours[first.end].hour + 1)}:00` : 'окна нет 48 ч';
  const apiary = hives === 0 ? 'ульи не отмечены' : `${hives} ${hivesWord(hives)}${ban ? ', цветение: запрет' : ready ? `, риск ${riskLabel(risk).t}` : ''}`;
  const rows = [
    { k: 'Вылет', v: ban ? 'запрещено' : flight, tone: first && !ban ? 'text-ink' : 'text-plume', title: ban ? 'Культура цветёт: вылет на обработку запрещён до конца цветения.' : 'Можно: вечер и ночь, ветер 1,3-4,5 м/с, без дождя (рекомендации extension-служб США). На шкале ниже окна выделены.' },
    { k: vent ? 'Вентиляция' : 'Ветер', v: vent ? `${ru1(wind)} м/с` : `${ru1(wind)} м/с ${dirFrom(windDir)}`, tone: 'text-ink' },
    { k: 'Пасека', v: apiary, tone: ban ? 'text-plume' : 'text-ink', title: ban ? 'Пчёлы кормятся на цветущей культуре: обработка запрещена.' : ready ? `Риск для пчёл ${risk} из 100: доля препарата у ульев и цветения с поправкой на лёт пчёл. До 20 низкий, до 50 средний.` : undefined },
  ];
  return (
    <dl className="mt-5 grid gap-y-2 text-[15px] leading-snug">
      {rows.map((r) => (
        <div key={r.k} className="flex items-baseline justify-between gap-4" title={r.title}>
          <dt className="text-ink-2">{r.k}</dt>
          <dd className={`min-w-0 text-right ${r.tone}`}>{r.v}</dd>
        </div>
      ))}
    </dl>
  );
}
