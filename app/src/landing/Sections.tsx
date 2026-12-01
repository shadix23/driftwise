import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useMotionValueEvent, useScroll } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { ArrowUpRight } from 'lucide-react';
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
    <section ref={section} id="wind-kz" className="border-t border-line bg-bg py-[clamp(72px,10vh,120px)]">
      <div className="wrap grid items-center gap-10 md:grid-cols-12 md:gap-x-6">
        <div className="md:col-span-5">
          <h2 className="h2">Над Казахстаном ветер меняется каждый час.</h2>
          <p className="mt-6 max-w-[40ch] text-[14px] text-ink-3">
            Снимок реанализа ERA5 за 18 июля 2025, 14:00, не текущий ветер. Open-Meteo, 10 м, сетка 2,5°.
          </p>
        </div>
        <div ref={ref} className="relative aspect-square overflow-hidden md:col-span-7 md:aspect-[5/4]">
          {gl ? (
            <Suspense fallback={null}>
              {inView ? <GlobeScene className="absolute inset-0 [mask-image:radial-gradient(closest-side,#000_74%,transparent_100%)]" progressRef={progress} quality={quality} still={reduced} active={inView} /> : null}
            </Suspense>
          ) : null}
          <span className="pointer-events-none absolute bottom-4 left-4 flex items-center gap-2 text-[14px] text-ink-2">
            <span className="inline-block h-2 w-2 rounded-full bg-hit" aria-hidden />
            демо-поле, 54,78° с. ш. 69,05° в. д.
          </span>
        </div>
      </div>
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
          <path d={path} fill="none" stroke={plume} strokeWidth="26" strokeOpacity="0.24" strokeLinecap={up ? 'round' : 'butt'} strokeDasharray={up ? undefined : '10 9'} />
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
    <section id="wind" className="relative border-t border-line bg-bg">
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
                <span className="text-[clamp(48px,6vw,80px)] font-medium leading-none tracking-[-0.035em] text-ink tnum">
                  <NumberFlow value={wind} locales="ru-RU" format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />
                  <span className="ml-2 text-[0.36em] font-medium">м/с</span>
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
                <dd className="m-0 mt-2 text-[32px] font-medium tracking-[-0.03em]">
                  <NumberFlow value={releaseHeight(wind)} locales="ru-RU" format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} /> м
                </dd>
              </div>
              <div>
                <dt className="text-[15px] font-medium text-ink-2">Сдвиг против ветра</dt>
                <dd className="m-0 mt-2 text-[32px] font-medium tracking-[-0.03em]">
                  <NumberFlow value={Math.round(offsetMeters(wind))} locales="ru-RU" /> м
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
              <figcaption className="mt-4 hidden text-[15px] text-ink-2 md:block" style={on(3)}>
                <span className="text-hit">Окно: вечер, 2,6 м/с.</span> Файл KML, GeoJSON или CSV.
              </figcaption>
            </figure>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- 4. Один герой-номер и сравнение на снимке ---------- */

export function Numbers() {
  const [cut, setCut] = useState(50);
  const reduced = useReducedMotion();
  const [ref, inView] = useInView<HTMLDivElement>('-20% 0px');
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (inView) setShown(true);
  }, [inView]);
  const on = shown || reduced;
  const fmt = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
  return (
    <section id="numbers" className="sec relative bg-bg">
      <div className="wrap relative">
        <h2 className="h2">Столько раствора уходит на одно поле.</h2>
        {/* сданный момент: одна пара чисел, зелёное против кораллового */}
        <div ref={ref} className="mt-12 grid items-end gap-x-6 gap-y-8 md:grid-cols-12">
          <div className="md:col-span-7">
            <p className="m-0 text-[clamp(84px,12vw,176px)] font-medium leading-[0.88] tracking-[-0.05em] text-hit">
              <NumberFlow value={on ? NUM.smart : 0} locales="ru-RU" format={fmt} animated={!reduced} />
              <span className="ml-3 text-[0.34em] tracking-[-0.01em]">л</span>
            </p>
            <p className="m-0 mt-4 text-[17px] text-ink-2">DriftWise, точечно</p>
          </div>
          <div className="md:col-span-5">
            <p className="m-0 inline-block border-b-2 border-dashed border-miss/70 pb-1 text-[clamp(52px,6.4vw,92px)] font-medium leading-[0.9] tracking-[-0.04em] text-miss">
              <NumberFlow value={on ? NUM.blanket : 0} locales="ru-RU" format={fmt} animated={!reduced} />
              <span className="ml-2 text-[0.4em] tracking-[-0.01em]">л</span>
            </p>
            <p className="m-0 mt-4 text-[17px] text-ink-2">сплошная обработка того же поля</p>
          </div>
        </div>
        <div className="mt-16 select-none">
          <div className="cmp frame relative aspect-[3/2] max-h-[72svh] w-full">
            <img src="/landing/field-bud.jpg" srcSet="/landing/field-bud-sm.jpg 720w, /landing/field-bud.jpg 1280w" sizes="100vw" alt="Демо-поле подсолнечника в бутонах: слева сплошная обработка, справа план DriftWise на три очага" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
            <svg viewBox="0 0 1536 1024" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
              <defs>
                <pattern id="cmp-hatch" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="22" height="22" fill="var(--color-miss)" fillOpacity="0.16" />
                  <rect width="7" height="22" fill="var(--color-miss)" fillOpacity="0.5" />
                </pattern>
                <clipPath id="cmp-left"><rect x="0" y="0" width={(cut / 100) * 1536} height="1024" /></clipPath>
                <clipPath id="cmp-right"><rect x={(cut / 100) * 1536} y="0" width="1536" height="1024" /></clipPath>
              </defs>
              <g clipPath="url(#cmp-left)">
                <rect x="0" y="0" width="1536" height="1024" fill="url(#cmp-hatch)" />
                {HIVES.map((y) => (
                  <circle key={y} cx="52" cy={y} r="60" fill="none" stroke="var(--color-miss)" strokeWidth="5" strokeDasharray="14 10" />
                ))}
              </g>
              <g clipPath="url(#cmp-right)">
                <rect x="0" y="0" width="1536" height="1024" fill="var(--color-bg)" fillOpacity="0.4" />
                {HOT.map((h) => (
                  <circle key={h.x} cx={h.x} cy={h.y} r={h.r * 1.05} fill="var(--color-hit)" fillOpacity="0.4" stroke="var(--color-hit)" strokeWidth="5" />
                ))}
                {HIVES.map((y) => (
                  <circle key={y} cx="52" cy={y} r="60" fill="none" stroke="var(--color-ink)" strokeOpacity="0.7" strokeWidth="4" strokeDasharray="10 10" />
                ))}
              </g>
            </svg>
            <div className="pointer-events-none absolute inset-y-0 w-px bg-ink" style={{ left: `${cut}%` }}>
              <span className="cmp-knob absolute top-1/2 left-1/2 grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-ink text-[18px] text-bg">↔</span>
            </div>
            <span className="absolute left-3 top-3 rounded-full border border-line-2 bg-bg/80 px-3.5 py-2 text-[14px] font-medium text-ink sm:left-4 sm:top-4">
              <span className="mr-2 inline-block h-3 w-3 rounded-[3px] align-middle" style={{ background: 'repeating-linear-gradient(45deg, var(--color-miss) 0 2px, transparent 2px 4px)' }} aria-hidden />
              Сплошная<span className="hidden sm:inline">, {ru(NUM.blanket)} л</span>
            </span>
            <span className="absolute right-3 top-3 rounded-full border border-line-2 bg-bg/80 px-3.5 py-2 text-[14px] font-medium text-ink sm:right-4 sm:top-4">
              <span className="mr-2 inline-block h-3 w-3 rounded-[3px] bg-hit align-middle" aria-hidden />
              DriftWise<span className="hidden sm:inline">, {ru(NUM.smart)} л</span>
            </span>
            <input
              type="range"
              min={4}
              max={96}
              value={cut}
              onChange={(e) => setCut(Number(e.target.value))}
              aria-label="Граница сравнения: сплошная обработка и план DriftWise"
              className="cmp-range absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
          </div>
        </div>
        <p className="mt-8 text-[15px] text-ink-3">Расчёт модели на демо-поле 420 × 280 м, не полевой замер.</p>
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
    <section id="people" className="border-t border-line bg-bg-1 py-[clamp(56px,8vh,88px)]">
      <div className="wrap grid gap-8 md:grid-cols-12 md:gap-x-6">
        <h2 className="m-0 text-[clamp(24px,2.4vw,30px)] font-medium tracking-[-0.025em] md:col-span-3">Кому это нужно</h2>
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

/* ---------- 7. Вопросы и честные пределы ---------- */

const FAQ = [
  { q: 'Экономия измерена в поле?', a: 'Нет, это расчёт модели на демо-поле. Полевые замеры впереди.' },
  { q: 'Насколько точна модель сноса?', a: 'Модель упрощённая. Сверка по ISO 22866 впереди.' },
  { q: 'Очаги находит программа?', a: 'Нет, только подсвечивает подозрительные участки. Очаги подтверждает агроном.' },
  { q: 'Есть своя нейросеть?', a: 'Для сорняков: IoU 0,28 на отложенных снимках одного поля. Без агронома ей не доверяем.' },
  { q: 'Можно лететь только по подсказке?', a: 'Нет. Этикетка препарата и закон важнее подсказки.' },
];

export function Faq() {
  return (
    <section id="faq" className="sec bg-bg">
      <div className="wrap grid gap-10 md:grid-cols-12 md:gap-x-6">
        <h2 className="h2 md:col-span-5">Честно о пределах.</h2>
        <div className="faq border-t border-line md:col-span-7">
          {FAQ.map((f) => (
            <details key={f.q} className="border-b border-line">
              <summary className="flex min-h-[72px] items-center justify-between gap-6 py-5 text-[19px] font-medium tracking-[-0.015em]">
                {f.q}
                <span className="plus grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line-2 text-ink-2" aria-hidden>
                  <svg viewBox="0 0 12 12" className="h-3 w-3">
                    <path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </span>
              </summary>
              <p className="max-w-[52ch] pb-6 text-[17px] leading-[1.55] text-ink-2">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- 8. Финал ---------- */

export function Close() {
  return (
    <section id="demo" className="relative border-t border-line bg-bg py-[clamp(80px,12vw,152px)]">
      <div className="wrap">
        {/* стекло 2 из 2: рифлёная плита со светом синего, коралла и зелёного */}
        <div className="ribbed px-6 py-14 md:px-16 md:py-24">
          <h2 className="h1-display m-0 max-w-[20ch]">Подвиньте ветер и посмотрите план.</h2>
          <p className="lead mt-6 max-w-[40ch]">Открывается в браузере, без установки.</p>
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
