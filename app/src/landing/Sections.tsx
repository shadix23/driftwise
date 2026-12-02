import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useMotionValueEvent, useScroll } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { AppWindow, ArrowUpRight, BrainCircuit, FileDown, History, Map as MapIcon, Wind } from 'lucide-react';
import { beeRisk, offsetMeters, releaseHeight } from '../three/field';
import { hasWebGL, useInView, useQuality, useReducedMotion } from './env';
import { NUM, ru } from './story';
import { fromName, useLiveWind } from './liveWind';

const FieldScene = lazy(() => import('../three/FieldScene'));
const GlobeScene = lazy(() => import('../three/GlobeScene'));

const GH = 'https://github.com/shadix23/driftwise';

/* общие значки статуса: цвет никогда не один */
const Check = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={`h-4 w-4 shrink-0 ${className}`} aria-hidden>
    <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Cross = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={`h-4 w-4 shrink-0 ${className}`} aria-hidden>
    <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);
const Pause = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={`h-4 w-4 shrink-0 ${className}`} aria-hidden>
    <path d="M5.5 3.5v9M10.5 3.5v9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

/* ---------- 0. Ветер над Казахстаном: короткая вставка с реальными данными ---------- */

export function WindOverKz() {
  const section = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const [ref, inView] = useInView<HTMLDivElement>('200px');
  const quality = useQuality();
  const reduced = useReducedMotion();
  const [gl] = useState(() => hasWebGL());
  const { scrollYProgress } = useScroll({ target: section, offset: ['start end', 'end start'] });
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    progress.current = reduced ? 0.5 : Math.min(1, Math.max(0, (v - 0.2) / 0.6));
  });
  return (
    <section ref={section} id="wind-kz" className="bg-bg py-[clamp(72px,10vh,120px)]">
      <div className="wrap"><div className="card grid items-center gap-6 p-6 md:grid-cols-12 md:gap-x-6 md:p-12">
        <div className="md:col-span-5">
          <h2 className="h2">Над Казахстаном ветер меняется каждый час.</h2>
          <p className="mt-6 text-[17px] text-ink-2">Снимок ветра за 18 июля 2025.</p>
        </div>
        <div ref={ref} className="relative -mx-2 aspect-square overflow-hidden md:col-span-7 md:mx-0 md:aspect-[5/4]">
          {gl ? (
            <Suspense fallback={null}>
              {inView ? <GlobeScene className="absolute inset-0 [mask-image:radial-gradient(closest-side,#000_74%,transparent_100%)]" progressRef={progress} quality={quality} still={reduced} active={inView} /> : null}
            </Suspense>
          ) : null}
        </div>
      </div></div>
    </section>
  );
}

/* ---------- 1. Идея: две схемы в рамке ---------- */

export function Idea() {
  return (
    <section id="idea" className="sec bg-bg">
      <div className="wrap">
        <h2 className="h2">
          Облако уносит к ульям, поэтому мы брызгаем выше по ветру.
        </h2>
        <div className="mt-14 grid gap-4 md:grid-cols-2">
          <DriftDiagram mode="over" />
          <DriftDiagram mode="upwind" />
        </div>
      </div>
    </section>
  );
}

function DriftDiagram({ mode }: { mode: 'over' | 'upwind' }) {
  const up = mode === 'upwind';
  const plume = up ? 'var(--color-hit)' : 'var(--color-miss)';
  const droneX = up ? 470 : 300;
  const path = up ? `M ${droneX} 104 Q 400 150 310 240` : 'M 300 104 Q 230 170 90 228';
  return (
    <figure className="frame m-0">
      <div className="px-5 pt-5 pb-4 md:px-7 md:pt-6">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-[17px] font-medium tracking-[-0.015em]">{up ? 'DriftWise' : 'Обычный полёт над очагом'}</span>
          <span className="shrink-0 whitespace-nowrap text-[14px] text-ink-2">ветер ←</span>
        </div>
        <svg viewBox="0 0 600 290" className="mt-3 w-full" aria-hidden>
          <line x1="0" y1="250" x2="600" y2="250" stroke="var(--color-line-2)" strokeWidth="1.5" />
          {[60, 100, 140].map((y, i) => (
            <line key={y} x1={560 - i * 20} y1={y} x2={420 - i * 20} y2={y} stroke="var(--color-ink)" strokeOpacity="0.35" strokeWidth="1.5" className="dash-flow" />
          ))}
          {/* очаг */}
          <ellipse cx="300" cy="250" rx="70" ry="12" fill={up ? 'var(--color-hit)' : 'none'} fillOpacity={up ? 0.22 : 1} stroke={up ? 'var(--color-hit)' : 'var(--color-ink)'} strokeWidth="1.5" />
          {/* улей и его буфер: линия риска только когда облако на пасеке */}
          <g transform="translate(70 222)">
            <rect width="34" height="28" rx="4" fill="none" stroke={up ? 'var(--color-ink)' : 'var(--color-miss)'} strokeWidth="2" />
            <ellipse cx="17" cy="28" rx="56" ry="10" fill="none" stroke={up ? 'var(--color-ink)' : 'var(--color-miss)'} strokeOpacity={up ? 0.4 : 1} strokeWidth="1.5" strokeDasharray="4 5" />
          </g>
          {/* дрон */}
          <g transform={`translate(${droneX} 92)`}>
            <rect x="-22" y="-6" width="44" height="12" rx="5" fill="var(--color-ink)" />
            <line x1="-40" y1="-10" x2="40" y2="-10" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" />
          </g>
          {/* облако */}
          {/* в цель: сплошная лента; мимо: прерывистая, чтобы отличие читалось и без цвета */}
          <path d={path} fill="none" stroke={plume} strokeWidth="18" strokeOpacity="0.14" strokeLinecap={up ? 'round' : 'butt'} strokeDasharray={up ? undefined : '10 9'} />
          <path d={path} fill="none" stroke={plume} strokeWidth={up ? 2 : 1.5} strokeDasharray={up ? undefined : '5 5'} className={up ? undefined : 'dash-flow'} />
        </svg>
        <figcaption className={`mt-1 flex items-center gap-2 text-[16px] font-medium ${up ? 'text-hit' : 'text-miss'}`}>
          {up ? <Check /> : <Cross />}
          {up ? 'Облако ложится на очаг' : 'Облако уходит на пасеку'}
        </figcaption>
      </div>
    </figure>
  );
}

/* ---------- 2. Ползунок ветра на живой сцене ---------- */

export function WindLab() {
  const [wind, setWind] = useState(3);
  const live = useLiveWind();
  const liveV = live.state === 'ok' ? Math.min(7, Math.max(0.5, Math.round(live.wind * 10) / 10)) : null;
  const [ref, inView] = useInView<HTMLDivElement>('100px');
  const quality = useQuality();
  const reduced = useReducedMotion();
  const [gl] = useState(() => hasWebGL());
  const risk = beeRisk(wind);
  const status =
    wind < 1.3
      ? { t: 'Штиль: риск инверсии, ждать', c: 'text-ink-2', I: Pause }
      : wind > 4.5
        ? { t: 'Лететь нельзя: снос дойдёт до ульев', c: 'text-miss', I: Cross }
        : { t: 'Окно открыто', c: 'text-hit', I: Check };
  const fill = `${((wind - 0.5) / 6.5) * 100}%`;
  return (
    <section id="wind" className="relative bg-bg">
      <div ref={ref} className="relative h-[88svh] min-h-[600px] overflow-hidden">
        {gl ? (
          <Suspense fallback={null}>
            {inView || wind !== 3 ? (
              <FieldScene
                className="absolute inset-0"
                camera="overview"
                quality={quality}
                still={reduced}
                active={inView}
                windSpeed={wind}
                mix={1}
                covered={1}
                spray={1}
                risk={risk}
                frameKey={wind}
                label={`Модель поля при ветре ${wind.toFixed(1)} м/с: точки выпуска и облако препарата`}
              />
            ) : null}
          </Suspense>
        ) : (
          <img src="/landing/hero-poster.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
        )}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-bg to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-bg via-bg/75 to-transparent" />
        <div className="wrap relative flex h-full flex-col justify-between py-[clamp(56px,9vh,96px)]">
          <h2 className="h2 max-w-[18ch]">Подвиньте ветер и смотрите, куда ляжет облако.</h2>
          <div className="grid items-end gap-8 md:grid-cols-12 md:gap-x-6">
            <div className="md:col-span-6">
              <label htmlFor="wind-speed" className="flex items-end justify-between gap-4">
                <span className="text-[15px] font-medium text-ink-2">Скорость ветра</span>
                <span className="num text-[clamp(56px,6.4vw,88px)] text-ink">
                  <NumberFlow value={wind} locales="ru-RU" format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />
                  <span className="u">м/с</span>
                </span>
              </label>
              <input
                id="wind-speed"
                type="range"
                min={0.5}
                max={7}
                step={0.1}
                value={wind}
                onChange={(e) => setWind(Number(e.target.value))}
                className="wind-range mt-4"
                style={{ ['--fill' as string]: fill }}
                aria-valuetext={`${wind.toFixed(1)} метра в секунду, ${status.t}`}
              />
              <p className={`mt-3 flex items-center gap-2.5 text-[17px] font-medium ${status.c}`} aria-live="polite">
                <status.I />
                {status.t}
              </p>
              {live.state === 'ok' && liveV !== null ? (
                <p className="m-0 mt-2 flex flex-wrap items-baseline gap-x-3 text-[14px] text-ink-2 tnum">
                  <span>
                    Сейчас над полем: {ru(live.wind)}&nbsp;м/с, {fromName(live.dir)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setWind(liveV)}
                    className="cursor-pointer rounded-sm text-ink underline decoration-white/30 underline-offset-4 transition-colors hover:decoration-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    aria-label={`Подставить живой ветер ${ru(liveV)} метра в секунду`}
                  >
                    подставить
                  </button>
                </p>
              ) : null}
            </div>
            <dl className="grid grid-cols-2 gap-6 md:col-span-4 md:col-start-9 md:text-right">
              <div>
                <dt className="text-[15px] font-medium text-ink-2">Высота выпуска</dt>
                <dd className="num m-0 mt-3 text-[44px] text-ink">
                  <NumberFlow value={releaseHeight(wind)} locales="ru-RU" format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />
                  <span className="u">м</span>
                </dd>
              </div>
              <div>
                <dt className="text-[15px] font-medium text-ink-2">Сдвиг против ветра</dt>
                <dd className="num m-0 mt-3 text-[44px] text-ink">
                  <NumberFlow value={Math.round(offsetMeters(wind))} locales="ru-RU" />
                  <span className="u">м</span>
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- 3. Как это работает: 4 шага, линия прорисовывается по скроллу ---------- */

const STEPS = [
  { n: '01', t: 'Снимок', d: 'Фото поля с дрона, разбор прямо в браузере.' },
  { n: '02', t: 'Очаги', d: 'Подсвечиваем подозрительные участки, агроном подтверждает очаги.' },
  { n: '03', t: 'Снос и план', d: 'Модель ведёт капли по ветру и ставит точки выпуска.' },
  { n: '04', t: 'Задание', d: 'Вечернее окно без пчёл и файл для дрона.' },
];

const HOT = [
  { x: 456, y: 384, r: 120, k: 'некроз' },
  { x: 1164, y: 246, r: 125, k: 'некроз' },
  { x: 671, y: 717, r: 112, k: 'некроз' },
];
const HIVES = [0.25, 0.39, 0.53, 0.67, 0.81].map((v) => v * 1024);

export function HowItWorks() {
  const [step, setStep] = useState(0);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && setStep(Number((e.target as HTMLElement).dataset.i))),
      { rootMargin: '-45% 0px -45% 0px' },
    );
    refs.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);
  const on = (i: number) => ({ opacity: step >= i ? 1 : 0, transition: 'opacity 420ms cubic-bezier(.16,1,.3,1)' });
  return (
    <section id="how" className="sec bg-bg-1">
      <div className="wrap">
        <h2 className="h2">От снимка до вылета: четыре шага.</h2>
        <div className="mt-14 flex flex-col gap-6 md:grid md:grid-cols-12 md:gap-x-6 md:gap-y-10">
          <div className="relative order-2 md:order-1 md:col-span-5">
            {STEPS.map((s, i) => (
              <div
                key={s.n}
                ref={(r) => void (refs.current[i] = r)}
                data-i={i}
                className="relative flex min-h-[30svh] flex-col justify-center border-t border-line py-8 transition-opacity duration-300 md:min-h-[34svh]"
                style={{ opacity: step === i ? 1 : 0.5 }}
              >
                {/* линия шага прорисовывается, когда до него доходит скролл */}
                <span
                  className="absolute inset-x-0 -top-px h-px origin-left bg-ink transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none"
                  style={{ transform: `scaleX(${step >= i ? 1 : 0})` }}
                  aria-hidden
                />
                <h3 className="m-0 text-[clamp(26px,2.6vw,36px)] font-medium tracking-[-0.025em]">{s.t}</h3>
                <p className="mt-3 max-w-[32ch] text-[18px] leading-snug text-ink-2">{s.d}</p>
              </div>
            ))}
          </div>
          <div className="sticky top-16 z-10 order-1 -mx-5 bg-bg-1 px-5 pb-2 pt-3 md:static md:order-2 md:col-span-7 md:mx-0 md:bg-transparent md:p-0">
            <figure className="sticky top-[max(80px,12svh)] m-0">
              <div className="frame relative aspect-[3/2]">
                <img src="/landing/field-bud.jpg" srcSet="/landing/field-bud-sm.jpg 720w, /landing/field-bud.jpg 1280w" sizes="(max-width: 820px) 100vw, 60vw" alt="Снимок поля подсолнечника в бутонах с дрона: пасека слева, три очага болезни" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                <svg viewBox="0 0 1536 1024" className="absolute inset-0 h-full w-full" aria-hidden>
                  <rect x="0" y="0" width="1536" height="1024" fill="var(--color-bg)" style={{ opacity: step >= 2 ? 0.45 : 0, transition: 'opacity 420ms' }} />
                  {step === 0 && (
                    <line x1="0" y1="0" x2="0" y2="1024" stroke="var(--color-ink)" strokeOpacity="0.8" strokeWidth="4">
                      <animate attributeName="x1" values="0;1536;0" dur="4s" repeatCount="indefinite" />
                      <animate attributeName="x2" values="0;1536;0" dur="4s" repeatCount="indefinite" />
                    </line>
                  )}
                  <g style={on(1)}>
                    {HOT.map((h) => {
                      const col = step >= 3 ? 'var(--color-hit)' : 'var(--color-ink)';
                      return (
                        <g key={h.x}>
                          <circle cx={h.x} cy={h.y} r={h.r} fill="none" stroke={col} strokeWidth="5" />
                        </g>
                      );
                    })}
                  </g>
                  <g style={on(2)}>
                    {HIVES.map((y) => (
                      <circle key={y} cx="52" cy={y} r="70" fill="none" stroke="var(--color-ink)" strokeOpacity="0.7" strokeWidth="4" strokeDasharray="10 10" />
                    ))}
                    {HOT.map((h) => (
                      <g key={h.x}>
                        <path d={`M ${h.x + 260} ${h.y - 30} Q ${h.x + 150} ${h.y - 90} ${h.x + 20} ${h.y}`} fill="none" stroke="var(--color-hit)" strokeWidth="5" className="dash-flow" />
                        <circle cx={h.x + 260} cy={h.y - 30} r="14" fill="var(--color-hit)" />
                      </g>
                    ))}
                  </g>
                  <g style={on(3)}>
                    <polyline points={HOT.map((h) => `${h.x + 260},${h.y - 30}`).join(' ')} fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeDasharray="2 10" strokeLinecap="round" />
                  </g>
                </svg>
              </div>
            </figure>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- 4. Раствор на одно поле: одна карточка, числа белые, цвет только в тонких линиях ---------- */

export function Numbers() {
  const reduced = useReducedMotion();
  const [ref, inView] = useInView<HTMLDivElement>('-20% 0px');
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (inView) setShown(true);
  }, [inView]);
  const on = shown || reduced;
  const rows = [
    { t: 'Сплошная обработка', v: NUM.blanket, d: 0, c: 'bg-miss', mode: 'all' as const },
    { t: 'DriftWise', v: NUM.smart, d: 1, c: 'bg-hit', mode: 'spots' as const },
  ];
  return (
    <section id="numbers" className="sec bg-bg">
      <div className="wrap">
        <div ref={ref} className="card grid gap-12 p-7 md:grid-cols-12 md:gap-x-6 md:p-12">
          <div className="md:col-span-5">
            <h2 className="m-0 text-[17px] font-medium text-ink">Раствор на одно поле</h2>
            <p className="num m-0 mt-10 text-[clamp(88px,11vw,160px)] text-ink">
              <NumberFlow value={on ? NUM.saving : 0} locales="ru-RU" animated={!reduced} />
              <span className="u">%</span>
            </p>
            <p className="m-0 mt-4 max-w-[26ch] text-[17px] text-ink-2">меньше раствора, чем при сплошной обработке</p>
          </div>
          <ul className="m-0 flex list-none flex-col justify-end gap-10 p-0 md:col-span-6 md:col-start-7">
            {rows.map((r) => (
              <li key={r.t} className="flex items-center gap-5">
                <MiniField mode={r.mode} on={on} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
                    <span className="text-[17px] text-ink-2">{r.t}</span>
                    <span className="num text-[clamp(40px,4.4vw,64px)] text-ink">
                      {ru(r.v, r.d)}
                      <span className="u">л</span>
                    </span>
                  </div>
                  <div className="mt-4 h-[2px] rounded-full bg-line-2">
                    <div
                      className={`h-full rounded-full ${r.c} origin-left transition-transform duration-1000 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none`}
                      style={{ width: `${(r.v / NUM.blanket) * 100}%`, transform: `scaleX(${on ? 1 : 0})` }}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p className="m-0 border-t border-line pt-6 text-[15px] leading-[1.55] text-ink-2 md:col-span-12">
            <span className="text-ink">Как посчитано:</span> снимок поля делим на клетки, капли ведём по почасовому ветру Open-Meteo, дозу считаем на каждом очаге. Ульи и запретные зоны отмечены на карте поля.{' '}
            <a href="#how" className="link whitespace-nowrap text-ink">Шаги расчёта</a>
          </p>
        </div>
        {/* CTA в момент наибольшего убеждения: сразу под числами */}
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a href="/app" className="btn btn-primary">
            Открыть демо-поле <ArrowUpRight className="arr" aria-hidden />
          </a>
          <a href={GH} target="_blank" rel="noreferrer" className="btn btn-outline">
            Открытый код
          </a>
        </div>
      </div>
    </section>
  );
}

/* мини-карта поля: клетки сетки; сплошная красит всё поле, DriftWise только клетки у трёх очагов */
const MF_C = 14, MF_R = 9;
const MF_HOT = [[0.74, 0.29], [0.31, 0.5], [0.79, 0.74]];
const MF_CELLS = Array.from({ length: MF_C * MF_R }, (_, k) => {
  const c = k % MF_C, r = Math.floor(k / MF_C);
  const hot = MF_HOT.some(([x, y]) => Math.hypot(c + 0.5 - x * MF_C, (r + 0.5 - y * MF_R) * 1.05) < 1.6);
  return { c, r, hot };
});
function MiniField({ mode, on }: { mode: 'all' | 'spots'; on: boolean }) {
  return (
    <svg viewBox={`0 0 ${MF_C * 8} ${MF_R * 8}`} className="w-[92px] shrink-0 md:w-[112px]" aria-hidden>
      {MF_CELLS.map(({ c, r, hot }) => {
        const lit = mode === 'all' || hot;
        return (
          <rect
            key={c + '-' + r}
            x={c * 8 + 1}
            y={r * 8 + 1}
            width="6"
            height="6"
            rx="1.5"
            fill={lit ? (mode === 'all' ? 'var(--color-miss)' : 'var(--color-hit)') : 'var(--color-ink)'}
            fillOpacity={lit ? (on ? (mode === 'all' ? 0.55 : 0.9) : 0.08) : 0.08}
            style={{ transition: `fill-opacity 500ms cubic-bezier(.16,1,.3,1) ${(c + r) * 18}ms` }}
          />
        );
      })}
    </svg>
  );
}

/* ---------- 6. Кому: роли строками ---------- */

const PEOPLE = [
  { who: 'Пасечнику', what: 'журнал обработок с временем и координатами, облако обходит ульи.' },
  { who: 'Оператору дрона', what: 'готовое задание: точки, курс, литры.' },
  { who: 'Фермеру', what: 'меньше препарата и никаких претензий от соседей.' },
];

/* светлая секция: пауза в ритме тёмной страницы, люди и второй сценарий */
export function People() {
  return (
    <section id="people" className="light sec">
      <div className="wrap">
        <h2 className="h2">Кому это нужно.</h2>
        <div className="mt-12 grid gap-8 md:grid-cols-12 md:gap-x-6">
          <figure className="photo m-0 aspect-[3/2] md:col-span-7">
            <img src="/landing/beekeeper.webp" srcSet="/landing/beekeeper-sm.webp 720w, /landing/beekeeper.webp 1280w" sizes="(max-width: 820px) 100vw, 58vw" alt="Пасечник в сетке держит рамку с пчёлами у края подсолнечного поля" loading="lazy" />
          </figure>
          <ul className="m-0 flex list-none flex-col justify-end p-0 md:col-span-5">
            {PEOPLE.map((p) => (
              <li key={p.who} className="border-t border-line-2 py-6 text-[18px] leading-[1.5] text-ink-2 last:pb-0">
                <span className="block text-[22px] font-medium tracking-[-0.02em] text-ink">{p.who}</span>
                {p.what}
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-16 grid gap-8 md:mt-24 md:grid-cols-12 md:items-end md:gap-x-6">
          <div className="md:col-span-5">
            <p className="m-0 text-[15px] text-ink-2">Второй сценарий</p>
            <h3 className="m-0 mt-3 text-[clamp(26px,2.4vw,34px)] font-medium leading-[1.15] tracking-[-0.03em] text-ink">Теплица со шмелями</h3>
            <p className="m-0 mt-4 max-w-[38ch] text-[18px] leading-[1.5] text-ink-2">
              Под стеклом облако несут вентиляторы и форточки. Показываем, куда уйдёт препарат, и подсказываем, что делать с домиком шмелей: оставить, закрыть, вынести или не обрабатывать.
            </p>
            <a href="/app" className="tlink mt-4">
              Режим «Теплица» в приложении <ArrowUpRight className="arr" aria-hidden />
            </a>
          </div>
          <figure className="photo m-0 aspect-[2/1] md:col-span-7">
            <img src="/landing/greenhouse.webp" srcSet="/landing/greenhouse-sm.webp 720w, /landing/greenhouse.webp 1280w" sizes="(max-width: 820px) 100vw, 58vw" alt="Теплица с томатами, домик шмелей у прохода, вентиляторы в торцевой стене" loading="lazy" />
          </figure>
        </div>
      </div>
    </section>
  );
}

/* ---------- полоса доверия под первым экраном: только то, на чём продукт реально построен ---------- */

const STACK = [
  { I: Wind, t: 'Прогноз ветра Open-Meteo' },
  { I: History, t: 'Реанализ ERA5' },
  { I: MapIcon, t: 'Карты Natural Earth' },
  { I: BrainCircuit, t: 'Своя нейросеть на снимке' },
  { I: AppWindow, t: 'Работает в браузере' },
  { I: FileDown, t: 'KML, GeoJSON, CSV для дрона' },
];

export function TrustStrip() {
  return (
    <section aria-label="На чём построено" className="border-b border-line bg-bg py-8 md:py-10">
      <div className="wrap flex flex-col gap-5 lg:flex-row lg:items-center lg:gap-10">
        <p className="m-0 shrink-0 text-[15px] text-ink-2">На чём построено</p>
        <ul className="m-0 grid list-none grid-cols-2 gap-x-6 gap-y-4 p-0 sm:grid-cols-3 lg:flex lg:flex-1 lg:justify-between lg:gap-6">
          {STACK.map(({ I, t }) => (
            <li key={t} className="flex items-center gap-2.5 text-[15px] leading-tight text-ink">
              <I className="h-[18px] w-[18px] shrink-0 text-ink-2" strokeWidth={1.6} aria-hidden />
              {t}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- 7. Коротко о главном: четыре ответа сразу, без аккордеона ---------- */

const FAQ = [
  { q: 'Очаги находит программа?', a: 'Подсвечивает подозрительные места на снимке. Очаг подтверждает агроном.' },
  { q: 'Откуда берётся ветер?', a: 'Почасовой прогноз Open-Meteo по координатам поля.' },
  { q: 'Нужно что-то устанавливать?', a: 'Нет, всё работает в браузере.' },
  { q: 'Можно лететь только по подсказке?', a: 'Нет. Этикетка препарата и закон важнее.' },
];

export function Faq() {
  return (
    <section id="faq" className="sec bg-bg">
      <div className="wrap grid gap-10 md:grid-cols-12 md:gap-x-6">
        <h2 className="h2 md:col-span-4">Коротко о главном.</h2>
        <dl className="m-0 grid gap-x-10 gap-y-12 md:col-span-8 md:grid-cols-2">
          {FAQ.map((f) => (
            <div key={f.q} className="border-t border-line-2 pt-6">
              <dt className="text-[20px] font-medium tracking-[-0.02em] text-ink">{f.q}</dt>
              <dd className="m-0 mt-3 text-[18px] leading-[1.5] text-ink/75">{f.a}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/* ---------- 8. Финал: плита с фото облака ---------- */

export function Close() {
  return (
    <section id="demo" className="relative bg-bg pb-[clamp(80px,12vw,152px)]">
      <div className="wrap">
        <div className="plate-photo px-6 py-16 md:px-16 md:py-28">
          <img src="/landing/hero-cloud-sm.jpg" srcSet="/landing/hero-cloud-sm.jpg 900w, /landing/hero-cloud.jpg 1536w" sizes="100vw" alt="" loading="lazy" />
          <h2 className="h1-display m-0 max-w-[16ch] text-[clamp(36px,4.4vw,64px)]">Подвиньте ветер и посмотрите план.</h2>
          <p className="lead mt-6 max-w-[40ch]">
            <span className="text-ink">{ru(NUM.smart)} л вместо {ru(NUM.blanket, 0)} л</span> на поле подсолнечника. Три очага и пасека уже на месте.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
            <a href="/app" className="btn btn-primary">
              Открыть демо-поле <ArrowUpRight className="arr" aria-hidden />
            </a>
            <a href={GH} target="_blank" rel="noreferrer" className="tlink">
              Код на GitHub <ArrowUpRight className="arr" aria-hidden />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
