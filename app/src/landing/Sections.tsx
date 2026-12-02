import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useMotionValueEvent, useScroll } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { ArrowUpRight } from 'lucide-react';
import { beeRisk, offsetMeters, releaseHeight } from '../three/field';
import { hasWebGL, useInView, useQuality, useReducedMotion } from './env';
import { NUM, ru } from './story';
import { DEMO_WX, fromName, useLiveWind } from './liveWind';
import { beeActivity, seedForecast } from '../engine/weather';
import { SCENES } from '../engine/scenes';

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

/* ---------- 0. Вечер на демо-поле: три карточки-метрики в духе Weathry ---------- */

const SUN = SCENES.find((x) => x.id === 'sunflower') ?? SCENES[0];
const DAY = seedForecast(SUN).slice(0, 24);
/* активность пчёл по часам: та же формула движка, но без насыщения по солнцу, чтобы линия читалась как дуга дня */
const RAD_MAX = Math.max(...DAY.map((h) => h.rad), 1);
const BEE = DAY.map((h) => (beeActivity(h, SUN.kind) > 0 ? Math.min(1, h.rad / RAD_MAX) : 0));
const WMAX = 7;
/* выше этой скорости лететь нельзя: снос дойдёт до ульев (тот же порог, что в ползунке ниже) */
const WIND_STOP = 4.5;

/** точка на полудуге гейджа: 0 слева, 1 справа */
const arcPt = (t: number, r: number, cx = 120, cy = 120) => {
  const a = Math.PI * (1 - t);
  return [cx + r * Math.cos(a), cy - r * Math.sin(a)] as const;
};
const arcPath = (t0: number, t1: number, r: number) => {
  const [x0, y0] = arcPt(t0, r);
  const [x1, y1] = arcPt(t1, r);
  return `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};

/** плавная линия через точки (Catmull-Rom в кубические Безье) */
function smoothPath(p: readonly (readonly [number, number])[]) {
  let d = `M ${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i], b = p[i], c = p[i + 1], e = p[i + 2] ?? c;
    const c1 = [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6];
    const c2 = [c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6];
    d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
  }
  return d;
}

function MetricCard({ title, children, foot }: { title: string; children: React.ReactNode; foot: React.ReactNode }) {
  return (
    <article className="card-in flex min-h-[320px] flex-col p-6">
      <h3 className="m-0 text-[17px] font-medium tracking-[-0.01em] text-ink">{title}</h3>
      <div className="flex flex-1 items-center justify-center py-4">{children}</div>
      <div className="flex items-end justify-between gap-4">{foot}</div>
    </article>
  );
}

export function Evening() {
  const w = DEMO_WX.wind;
  const tW = w / WMAX;
  const tStop = WIND_STOP / WMAX;
  /* линия активности пчёл и столбики ветра по часам суток */
  const bx = (i: number) => 8 + i * (264 / 23);
  const bee = smoothPath(BEE.map((v, i) => [bx(i), 64 - v * 50] as const));
  const evening = (h: number) => h >= 19 && h <= 23;
  return (
    <section id="evening" className="bg-bg pt-[clamp(72px,10vh,120px)]">
      <div className="wrap">
        <h2 className="h2">Три вещи решают, куда ляжет облако.</h2>
        <div className="card mt-12 grid gap-3 p-3 md:grid-cols-3 md:gap-4 md:p-5">
          <MetricCard
            title="Ветер"
            foot={
              <>
                <p className="num num-md m-0 text-[56px] text-ink">
                  {ru(w)}
                  <span className="u">м/с</span>
                </p>
                <p className="m-0 mb-1 text-[15px] text-ink-2">{fromName(DEMO_WX.dir)}</p>
              </>
            }
          >
            <svg viewBox="0 0 240 132" className="w-full max-w-[260px]" aria-hidden>
              <path d={arcPath(0, 1, 100)} fill="none" stroke="var(--color-line-2)" strokeWidth="10" strokeLinecap="round" />
              <path d={arcPath(tStop, 1, 100)} fill="none" stroke="var(--color-miss)" strokeOpacity="0.55" strokeWidth="2" />
              <defs>
                <linearGradient id="ev-gauge" x1="0" x2="1" y1="1" y2="0">
                  <stop offset="0" stopColor="var(--color-ink)" stopOpacity="0.35" />
                  <stop offset="1" stopColor="var(--color-ink)" />
                </linearGradient>
              </defs>
              <path d={arcPath(0, tW, 100)} fill="none" stroke="url(#ev-gauge)" strokeWidth="10" strokeLinecap="round" />
              {[0, 2, 4, 6].map((v) => {
                const [x, y] = arcPt(v / WMAX, 78);
                return (
                  <text key={v} x={x} y={y + 4} textAnchor="middle" fontSize="11" fill="var(--color-ink-3)">
                    {v}
                  </text>
                );
              })}
            </svg>
          </MetricCard>

          <MetricCard
            title="Пчёлы"
            foot={
              <>
                <p className="m-0 text-[28px] font-light leading-tight tracking-[-0.03em] text-ink">Вечером в ульях</p>
                <p className="m-0 mb-1 text-[15px] text-ink-2">летают днём</p>
              </>
            }
          >
            <svg viewBox="0 0 280 132" className="w-full" aria-hidden>
              <path d={bee} fill="none" stroke="var(--color-gold)" strokeWidth="1.6" strokeLinejoin="round" />
              {DAY.map((h, i) => {
                const hgt = 6 + (h.wind / WMAX) * 46;
                return <rect key={i} x={bx(i) - 2} y={124 - hgt} width="4" height={hgt} rx="2" fill={evening(h.hour) ? 'var(--color-ink)' : 'var(--color-ink-3)'} fillOpacity={evening(h.hour) ? 1 : 0.35} />;
              })}
            </svg>
          </MetricCard>

          <MetricCard
            title="Снос облака"
            foot={
              <>
                <p className="num num-md m-0 text-[56px] text-ink">
                  {NUM.shiftM}
                  <span className="u">м</span>
                </p>
                <p className="m-0 mb-1 max-w-[16ch] text-right text-[15px] text-ink-2">выпуск выше по ветру</p>
              </>
            }
          >
            <svg viewBox="0 0 240 146" className="w-full max-w-[260px]" aria-hidden>
              <defs>
                <linearGradient id="ev-drift" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor="var(--color-gold)" stopOpacity="0.16" />
                  <stop offset="1" stopColor="var(--color-gold)" stopOpacity="0" />
                </linearGradient>
              </defs>
              <line x1="0" y1="124" x2="240" y2="124" stroke="var(--color-line-2)" strokeWidth="1" />
              <path d="M 34 30 C 120 30 182 52 206 124 L 34 124 Z" fill="url(#ev-drift)" />
              <path d="M 34 30 C 120 30 182 52 206 124" fill="none" stroke="var(--color-gold)" strokeWidth="1.4" strokeDasharray="3 5" strokeLinecap="round" />
              <rect x="22" y="24" width="24" height="7" rx="3.5" fill="var(--color-ink)" />
              <line x1="34" y1="31" x2="34" y2="124" stroke="var(--color-ink-3)" strokeOpacity="0.5" strokeWidth="1" strokeDasharray="2 4" />
              <rect x="196" y="120" width="20" height="4" rx="2" fill="var(--color-hit)" />
              <text x="34" y="140" textAnchor="middle" fontSize="11" fill="var(--color-ink-3)">выпуск</text>
              <text x="206" y="140" textAnchor="middle" fontSize="11" fill="var(--color-ink-3)">очаг</text>
              <text x="226" y="34" textAnchor="end" fontSize="11" fill="var(--color-ink-3)">ветер →</text>
            </svg>
          </MetricCard>
        </div>
      </div>
    </section>
  );
}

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
    { t: 'Сплошная обработка', v: NUM.blanket, d: 0, c: 'bg-miss' },
    { t: 'DriftWise', v: NUM.smart, d: 1, c: 'bg-hit' },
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
              <li key={r.t}>
                <div className="flex items-end justify-between gap-6">
                  <span className="text-[17px] text-ink-2">{r.t}</span>
                  <span className="num text-[clamp(44px,4.4vw,64px)] text-ink">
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
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ---------- 6. Кому: роли строками ---------- */

const PEOPLE = [
  { who: 'Оператору дрона', what: 'готовое задание: точки, курс, литры.' },
  { who: 'Фермеру', what: 'меньше препарата и никаких претензий от соседей.' },
  { who: 'Пасечнику', what: 'журнал обработок с временем и координатами.' },
];

export function People() {
  return (
    <section id="people" className="bg-bg py-[clamp(56px,8vh,88px)]">
      <div className="wrap grid gap-8 md:grid-cols-12 md:gap-x-6">
        <h2 className="m-0 text-[clamp(24px,2.4vw,30px)] font-medium tracking-[-0.03em] md:col-span-3">Кому это нужно</h2>
        <ul className="m-0 grid list-none gap-6 p-0 md:col-span-9 md:grid-cols-3">
          {PEOPLE.map((p) => (
            <li key={p.who} className="text-[17px] leading-[1.5] text-ink-2">
              <span className="font-medium text-ink">{p.who}:</span> {p.what}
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
          <p className="lead mt-6 max-w-[40ch]">Поле подсолнечника, три очага и пасека уже на месте.</p>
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
