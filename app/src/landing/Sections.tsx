import { lazy, Suspense, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import NumberFlow from '@number-flow/react';
import { beeRisk, offsetMeters, releaseHeight } from '../three/field';
import { hasWebGL, useInView, useQuality, useReducedMotion } from './env';

const FieldScene = lazy(() => import('../three/FieldScene'));

const FAO = 'https://www.fao.org/newsroom/detail/Pollinators-vital-to-our-food-supply-under-threat/en';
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

/* ---------- 1. Идея: две схемы в рамке ---------- */

export function Idea() {
  return (
    <section id="idea" className="sec bg-bg-1">
      <div className="wrap">
        <p className="eyebrow">Главная идея</p>
        <h2 className="h2 mt-4">
          Облако уносит к ульям, <b>поэтому мы брызгаем выше по ветру.</b>
        </h2>
        <div className="reveal mt-14 grid gap-4 md:grid-cols-2">
          <DriftDiagram mode="over" />
          <DriftDiagram mode="upwind" />
        </div>
      </div>
    </section>
  );
}

function DriftDiagram({ mode }: { mode: 'over' | 'upwind' }) {
  const up = mode === 'upwind';
  const plume = up ? 'var(--color-accent)' : 'var(--color-cloud)';
  const droneX = up ? 470 : 300;
  const path = up ? `M ${droneX} 104 Q 400 150 310 240` : 'M 300 104 Q 230 170 90 228';
  return (
    <figure className="frame m-0">
      <div className="frame-in px-5 pt-5 pb-4 md:px-7 md:pt-6">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-[17px] font-semibold tracking-[-0.015em]">{up ? 'DriftWise' : 'Обычный полёт над очагом'}</span>
          <span className="mono shrink-0 whitespace-nowrap text-wind">ветер ←</span>
        </div>
        <svg viewBox="0 0 600 290" className="mt-3 w-full" aria-hidden>
          <line x1="0" y1="250" x2="600" y2="250" stroke="rgba(255,255,255,.14)" strokeWidth="1.5" />
          {[60, 100, 140].map((y, i) => (
            <line key={y} x1={560 - i * 20} y1={y} x2={420 - i * 20} y2={y} stroke="var(--color-wind)" strokeOpacity="0.6" strokeWidth="1.5" className="dash-flow" />
          ))}
          {/* очаг */}
          <ellipse cx="300" cy="250" rx="70" ry="12" fill={up ? 'var(--color-accent)' : 'rgba(255,255,255,.06)'} fillOpacity={up ? 0.22 : 1} stroke={up ? 'var(--color-accent)' : 'rgba(255,255,255,.35)'} strokeWidth="1.5" />
          {/* улей и его буфер: линия риска только когда облако на пасеке */}
          <g transform="translate(70 222)">
            <rect width="34" height="28" rx="4" fill="var(--color-bee)" />
            <ellipse cx="17" cy="28" rx="56" ry="10" fill="none" stroke={up ? 'var(--color-bee)' : 'var(--color-risk)'} strokeOpacity={up ? 0.5 : 1} strokeWidth="1.5" strokeDasharray="4 5" />
          </g>
          {/* дрон */}
          <g transform={`translate(${droneX} 92)`}>
            <rect x="-22" y="-6" width="44" height="12" rx="5" fill="var(--color-ink)" />
            <line x1="-40" y1="-10" x2="40" y2="-10" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" />
          </g>
          {/* облако */}
          <path d={path} fill="none" stroke={plume} strokeWidth="26" strokeOpacity="0.26" strokeLinecap="round" />
          <path d={path} fill="none" stroke={plume} strokeWidth="1.5" className="dash-flow" />
        </svg>
        <figcaption className={`mt-1 flex items-center gap-2 text-[15px] font-medium ${up ? 'text-ok' : 'text-risk'}`}>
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
  const [ref, inView] = useInView<HTMLDivElement>('100px');
  const quality = useQuality();
  const reduced = useReducedMotion();
  const [gl] = useState(() => hasWebGL());
  const risk = beeRisk(wind);
  const status =
    wind < 1.3
      ? { t: 'Штиль: риск инверсии, ждать', c: 'text-ink-2', I: Pause }
      : wind > 4.5
        ? { t: 'Лететь нельзя: снос дойдёт до ульев', c: 'text-risk', I: Cross }
        : { t: 'Окно открыто', c: 'text-ok', I: Check };
  const fill = `${((wind - 0.5) / 6.5) * 100}%`;
  return (
    <section id="wind" className="relative border-t border-line bg-bg">
      <div ref={ref} className="relative h-svh min-h-[640px] overflow-hidden">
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
          <h2 className="h2 max-w-[18ch]">
            Подвиньте ветер <b>и смотрите, куда ляжет облако.</b>
          </h2>
          <div className="grid items-end gap-8 md:grid-cols-[minmax(0,520px)_1fr]">
            <div>
              <label htmlFor="wind" className="flex items-end justify-between gap-4">
                <span className="text-[15px] font-medium text-ink-3">Скорость ветра</span>
                <span className="text-[clamp(48px,6vw,80px)] font-semibold leading-none tracking-[-0.035em] text-wind tnum">
                  <NumberFlow value={wind} locales="ru-RU" format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />
                  <span className="ml-2 text-[0.36em] font-medium">м/с</span>
                </span>
              </label>
              <input
                id="wind"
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
            </div>
            <dl className="grid grid-cols-2 gap-8 md:justify-self-end md:text-right">
              <div>
                <dt className="text-[15px] font-medium text-ink-3">Высота выпуска</dt>
                <dd className="m-0 mt-2 text-[32px] font-semibold tracking-[-0.03em] tnum">
                  <NumberFlow value={releaseHeight(wind)} locales="ru-RU" format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} /> м
                </dd>
              </div>
              <div>
                <dt className="text-[15px] font-medium text-ink-3">Сдвиг против ветра</dt>
                <dd className="m-0 mt-2 text-[32px] font-semibold tracking-[-0.03em] tnum">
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
  { n: '01', t: 'Снимок', d: 'Фото поля с дрона. Зрение работает в браузере.' },
  { n: '02', t: 'Очаги', d: 'Сегментация находит некроз и хлороз, VLM уточняет диагноз.' },
  { n: '03', t: 'Снос и план', d: 'Модель частиц ведёт облако, оптимизатор ставит точки выпуска.' },
  { n: '04', t: 'Задание', d: 'Пчелобезопасное окно и файл для дрона.' },
];

const HOT = [
  { x: 456, y: 384, r: 120, k: 'некроз' },
  { x: 1164, y: 246, r: 125, k: 'некроз' },
  { x: 671, y: 717, r: 112, k: 'некроз' },
  { x: 1087, y: 538, r: 100, k: 'хлороз' },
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
        <p className="eyebrow">Как это работает</p>
        <h2 className="h2 mt-4">
          От снимка до вылета <b>за четыре шага.</b>
        </h2>
        <div className="mt-14 grid gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-14">
          <div className="relative order-2 md:order-1">
            {/* соединительная линия */}
            <span className="absolute left-[7px] top-0 bottom-0 w-px bg-line" aria-hidden />
            <span
              className="absolute left-[7px] top-0 bottom-0 w-px origin-top bg-accent transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none"
              style={{ transform: `scaleY(${(step + 1) / STEPS.length})` }}
              aria-hidden
            />
            {STEPS.map((s, i) => (
              <div
                key={s.n}
                ref={(r) => void (refs.current[i] = r)}
                data-i={i}
                className="relative flex min-h-[44svh] flex-col justify-center py-10 pl-10 transition-opacity duration-300 md:min-h-[68svh]"
                style={{ opacity: step === i ? 1 : 0.35 }}
              >
                <span className={`absolute left-0 top-1/2 h-[15px] w-[15px] -translate-y-1/2 rounded-full border ${step >= i ? 'border-accent bg-accent' : 'border-line-2 bg-bg-1'}`} aria-hidden />
                <span className="mono text-ink-3">{s.n}</span>
                <h3 className="mt-2 text-[clamp(28px,3vw,40px)] font-semibold tracking-[-0.03em]">{s.t}</h3>
                <p className="mt-3 max-w-[32ch] text-[18px] leading-snug text-ink-2">{s.d}</p>
              </div>
            ))}
          </div>
          <div className="order-1 md:order-2">
            <div className="frame sticky top-[max(80px,12svh)]">
              <div className="frame-in relative aspect-[3/2]">
                <img src="/landing/field.jpg" srcSet="/landing/field-sm.jpg 720w, /landing/field.jpg 1280w" sizes="(max-width: 820px) 100vw, 60vw" alt="Снимок поля подсолнечника с дрона: пасека слева, три очага болезни" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                <svg viewBox="0 0 1536 1024" className="absolute inset-0 h-full w-full" aria-hidden>
                  <rect x="0" y="0" width="1536" height="1024" fill="#000" style={{ opacity: step >= 2 ? 0.4 : 0, transition: 'opacity 420ms' }} />
                  {step === 0 && (
                    <line x1="0" y1="0" x2="0" y2="1024" stroke="var(--color-accent)" strokeWidth="5">
                      <animate attributeName="x1" values="0;1536;0" dur="4s" repeatCount="indefinite" />
                      <animate attributeName="x2" values="0;1536;0" dur="4s" repeatCount="indefinite" />
                    </line>
                  )}
                  <g style={on(1)}>
                    {HOT.map((h) => {
                      const col = step >= 3 ? 'var(--color-accent)' : 'var(--color-risk)';
                      return (
                        <g key={h.x}>
                          <circle cx={h.x} cy={h.y} r={h.r} fill="none" stroke={col} strokeWidth="5" />
                          <rect x={h.x - h.r} y={h.y - h.r - 50} width={h.k.length * 22 + 28} height="40" rx="20" fill={col} />
                          <text x={h.x - h.r + 14} y={h.y - h.r - 22} fill="#000" fontFamily="JetBrains Mono" fontSize="24" fontWeight="500">{h.k}</text>
                        </g>
                      );
                    })}
                  </g>
                  <g style={on(2)}>
                    {HIVES.map((y) => (
                      <circle key={y} cx="52" cy={y} r="70" fill="var(--color-bee)" fillOpacity="0.1" stroke="var(--color-bee)" strokeWidth="4" strokeDasharray="10 10" />
                    ))}
                    {HOT.map((h) => (
                      <g key={h.x}>
                        <path d={`M ${h.x + 260} ${h.y - 30} Q ${h.x + 150} ${h.y - 90} ${h.x + 20} ${h.y}`} fill="none" stroke="var(--color-accent)" strokeWidth="5" className="dash-flow" />
                        <circle cx={h.x + 260} cy={h.y - 30} r="14" fill="var(--color-accent)" />
                      </g>
                    ))}
                  </g>
                  <g style={on(3)}>
                    <polyline points={HOT.map((h) => `${h.x + 260},${h.y - 30}`).join(' ')} fill="none" stroke="#eee" strokeWidth="3" strokeDasharray="2 10" strokeLinecap="round" />
                  </g>
                </svg>
                <div className="absolute bottom-4 left-4 right-4 flex flex-wrap gap-2" style={on(3)}>
                  {['Окно: вечер, 2,7 м/с', 'KML', 'GeoJSON', 'CSV'].map((t, i) => (
                    <span key={t} className={`rounded-full px-3.5 py-2 font-mono text-[13px] ${i === 0 ? 'bg-accent text-black' : 'border border-line-2 bg-black/70 text-ink'}`}>
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- 4. Один герой-номер и сравнение на снимке ---------- */

export function Numbers() {
  const [cut, setCut] = useState(50);
  return (
    <section id="numbers" className="sec relative overflow-hidden bg-bg">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[480px] bg-[radial-gradient(60%_50%_at_50%_0%,rgba(94,200,180,0.12),transparent_70%)]" aria-hidden />
      <div className="wrap relative">
        <p className="eyebrow">Демо-поле подсолнечника, 420 на 280 м</p>
        <div className="mt-6 grid items-end gap-x-12 gap-y-4 md:grid-cols-[auto_1fr]">
          <p className="grad-num m-0 text-[clamp(84px,13vw,184px)] font-semibold leading-[0.88] tracking-[-0.05em] tnum">14,8 л</p>
          <p className="lead m-0 max-w-[26ch] pb-3 text-[clamp(18px,1.6vw,22px)]">
            раствора на четыре очага. <span className="text-ink">Сплошная обработка: 99,8 л.</span>
          </p>
        </div>
        <div className="frame reveal mt-14 select-none">
          <div className="frame-in relative aspect-[3/2] max-h-[72svh] w-full">
            <img src="/landing/field.jpg" srcSet="/landing/field-sm.jpg 720w, /landing/field.jpg 1280w" sizes="100vw" alt="Демо-поле подсолнечника: слева сплошная обработка, справа план DriftWise" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
            <svg viewBox="0 0 1536 1024" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
              <defs>
                <clipPath id="cmp-left"><rect x="0" y="0" width={(cut / 100) * 1536} height="1024" /></clipPath>
                <clipPath id="cmp-right"><rect x={(cut / 100) * 1536} y="0" width="1536" height="1024" /></clipPath>
                <filter id="soft"><feGaussianBlur stdDeviation="28" /></filter>
                <linearGradient id="cloud-fill" x1="1" y1="0" x2="0" y2="0">
                  <stop offset="0" stopColor="var(--color-cloud)" stopOpacity="0.55" />
                  <stop offset="1" stopColor="var(--color-cloud)" stopOpacity="0.3" />
                </linearGradient>
              </defs>
              <g clipPath="url(#cmp-left)">
                <rect x="120" y="40" width="1416" height="984" fill="url(#cloud-fill)" />
                {HIVES.map((y) => (
                  <ellipse key={y} cx="40" cy={y} rx="150" ry="70" fill="var(--color-cloud)" opacity="0.55" filter="url(#soft)" />
                ))}
              </g>
              <g clipPath="url(#cmp-right)">
                {HOT.map((h) => (
                  <circle key={h.x} cx={h.x} cy={h.y} r={h.r * 1.05} fill="var(--color-accent)" opacity="0.6" filter="url(#soft)" />
                ))}
              </g>
            </svg>
            <div className="pointer-events-none absolute inset-y-0 w-px bg-ink" style={{ left: `${cut}%` }}>
              <span className="absolute top-1/2 left-1/2 grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-ink text-[18px] text-black">↔</span>
            </div>
            <span className="absolute left-3 top-3 rounded-full border sm:left-4 sm:top-4 border-line-2 bg-black/75 px-3.5 py-2 text-[14px] font-medium text-ink">
              <span className="mr-2 inline-block h-2 w-2 rounded-full bg-cloud align-middle" aria-hidden />
              Сплошная<span className="hidden sm:inline">, 99,8 л</span>
            </span>
            <span className="absolute right-3 top-3 rounded-full border sm:right-4 sm:top-4 border-line-2 bg-black/75 px-3.5 py-2 text-[14px] font-medium text-ink">
              <span className="mr-2 inline-block h-2 w-2 rounded-full bg-accent align-middle" aria-hidden />
              DriftWise<span className="hidden sm:inline">, 14,8 л</span>
            </span>
            <input
              type="range"
              min={4}
              max={96}
              value={cut}
              onChange={(e) => setCut(Number(e.target.value))}
              aria-label="Граница сравнения: сплошная обработка и план DriftWise"
              className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
          </div>
        </div>
        <p className="mt-8 text-[15px] text-ink-3">
          <span className="text-ink-2">Треть мирового урожая зависит от опылителей.</span>{' '}
          <a href={FAO} target="_blank" rel="noreferrer" className="underline decoration-line-2 underline-offset-4 hover:text-ink">
            FAO, IPBES 2016
          </a>
        </p>
      </div>
    </section>
  );
}

/* ---------- 5. Технологии: bento с большой ячейкой ---------- */

function Tile({ className = '', children }: { className?: string; children: ReactNode }) {
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
  return (
    <div className={`tile ${className}`} onPointerMove={move}>
      {children}
    </div>
  );
}

export function Bento() {
  return (
    <section id="tech" className="sec bg-bg-1">
      <div className="wrap">
        <p className="eyebrow">Технологии</p>
        <h2 className="h2 mt-4">
          Четыре слоя, <b>и все работают в демо.</b>
        </h2>
        <div className="reveal mt-14 grid gap-4 md:auto-rows-[minmax(17rem,auto)] md:grid-cols-3">
          <Tile className="flex flex-col md:col-span-2 md:row-span-2">
            <div className="p-7 md:p-8">
              <h3 className="text-[20px] font-semibold tracking-[-0.015em]">Модель частиц</h3>
              <p className="mt-2 max-w-[30ch] text-[clamp(22px,2.2vw,28px)] font-medium leading-[1.2] tracking-[-0.02em] text-ink-3">
                Каждая капля летит по ветру. <span className="text-ink">Оптимизатор ставит точку выпуска.</span>
              </p>
            </div>
            <div className="relative mx-3 mb-3 mt-auto min-h-[240px] flex-1 overflow-hidden rounded-[16px]">
              <img src="/landing/field-sm.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
              <svg viewBox="0 0 1536 1024" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
                <rect width="1536" height="1024" fill="#000" opacity="0.35" />
                {HOT.map((h) => (
                  <g key={h.x}>
                    <circle cx={h.x} cy={h.y} r={h.r} fill="var(--color-accent)" fillOpacity="0.18" stroke="var(--color-accent)" strokeWidth="4" />
                    <path d={`M ${h.x + 260} ${h.y - 30} Q ${h.x + 150} ${h.y - 90} ${h.x + 20} ${h.y}`} fill="none" stroke="var(--color-accent)" strokeWidth="5" className="dash-flow" />
                    <circle cx={h.x + 260} cy={h.y - 30} r="14" fill="var(--color-accent)" />
                  </g>
                ))}
                {HIVES.map((y) => (
                  <circle key={y} cx="52" cy={y} r="60" fill="none" stroke="var(--color-bee)" strokeWidth="4" strokeDasharray="10 10" />
                ))}
                <g stroke="var(--color-wind)" strokeWidth="4" strokeLinecap="round" opacity="0.85">
                  {[180, 330, 480].map((y) => (
                    <line key={y} x1="1500" y1={y} x2="1320" y2={y} className="dash-flow" />
                  ))}
                </g>
              </svg>
            </div>
          </Tile>
          <Tile className="p-7">
            <h3 className="text-[20px] font-semibold tracking-[-0.015em]">Зрение в браузере</h3>
            <p className="mt-2 text-[22px] font-medium leading-[1.25] tracking-[-0.02em] text-ink-3">
              Очаги на снимке <span className="text-ink">без сети.</span>
            </p>
            <p className="mono mt-8 text-ink-3">ExG  VARI  Оцу  HSV</p>
          </Tile>
          <Tile className="p-7">
            <h3 className="text-[20px] font-semibold tracking-[-0.015em]">VLM-диагноз</h3>
            <p className="mt-2 text-[22px] font-medium leading-[1.25] tracking-[-0.02em] text-ink-3">
              Болезнь и препарат <span className="text-ink">по одному фото.</span>
            </p>
          </Tile>
          <Tile className="flex flex-col justify-between gap-6 p-7 md:col-span-3 md:min-h-0 md:flex-row md:items-center">
            <div>
              <h3 className="text-[20px] font-semibold tracking-[-0.015em]">Полётное задание</h3>
              <p className="mt-2 text-[22px] font-medium leading-[1.25] tracking-[-0.02em] text-ink-3">
                Точки, высота, курс и литры <span className="text-ink">в файле для дрона.</span>
              </p>
            </div>
            <div className="flex gap-2">
              {['KML', 'GeoJSON', 'CSV'].map((t) => (
                <span key={t} className="rounded-full border border-line-2 px-4 py-2 font-mono text-[14px] text-ink">
                  {t}
                </span>
              ))}
            </div>
          </Tile>
        </div>
      </div>
    </section>
  );
}

/* ---------- 6. Кому: роли строками ---------- */

const PEOPLE = [
  { who: 'Оператор дрона', what: 'Готовое задание: точки, высота, курс, литры.', dot: 'bg-accent' },
  { who: 'Фермер', what: 'Меньше препарата и никаких претензий от соседей.', dot: 'bg-wind' },
  { who: 'Пасечник', what: 'Журнал обработок с временем и координатами.', dot: 'bee-dot' },
];

export function People() {
  return (
    <section id="people" className="sec bg-bg">
      <div className="wrap">
        <h2 className="h2">
          Три человека <b>у одного поля.</b>
        </h2>
        <ul className="reveal mt-14 border-t border-line">
          {PEOPLE.map((p) => (
            <li key={p.who} className="grid items-baseline gap-3 border-b border-line py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:py-10">
              <h3 className="flex items-center gap-4 text-[clamp(24px,2.6vw,32px)] font-semibold tracking-[-0.03em]">
                <span className={`h-3 w-3 shrink-0 rounded-full ${p.dot}`} aria-hidden />
                {p.who}
              </h3>
              <p className="pl-7 text-[18px] text-ink-2 md:pl-0">{p.what}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- 7. Вопросы и честные пределы ---------- */

const FAQ = [
  { q: 'Экономия измерена в поле?', a: 'Нет. 14,8 л против 99,8 л посчитаны моделью на демо-снимке. Полевые замеры впереди.' },
  { q: 'Насколько точна модель сноса?', a: 'Она упрощённая: спектр капель, оседание, порывы. Сверка по ISO 22866 впереди.' },
  { q: 'Как находятся очаги?', a: 'Индексы ExG и VARI, порог Оцу и правила. YOLO-seg ещё не дообучен.' },
  { q: 'Можно лететь только по подсказке?', a: 'Нет. Этикетка препарата и закон важнее подсказки.' },
];

export function Faq() {
  return (
    <section id="faq" className="sec bg-bg-1">
      <div className="wrap grid gap-10 md:grid-cols-[0.8fr_1.2fr] md:gap-16">
        <h2 className="h2">
          Честно <b>о пределах.</b>
        </h2>
        <div className="faq border-t border-line">
          {FAQ.map((f) => (
            <details key={f.q} className="border-b border-line">
              <summary className="flex min-h-[72px] items-center justify-between gap-6 py-5 text-[19px] font-medium tracking-[-0.015em]">
                {f.q}
                <span className="plus grid h-7 w-7 shrink-0 place-items-center rounded-full bg-card-2 text-ink-2" aria-hidden>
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
    <section id="demo" className="relative overflow-hidden border-t border-line bg-bg py-[clamp(112px,16vw,200px)] text-center">
      <img src="/landing/hero-poster.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" loading="lazy" />
      <div className="absolute inset-0 bg-gradient-to-b from-bg via-bg/50 to-bg" />
      <div className="absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(60%_50%_at_50%_0%,rgba(94,200,180,0.12),transparent_70%)]" aria-hidden />
      <div className="wrap relative flex flex-col items-center">
        <img src="/landing/logo-3d.png" alt="" width={140} height={140} className="logo-float mb-8 h-[clamp(96px,10vw,140px)] w-auto" loading="lazy" />
        <h2 className="display max-w-[18ch] text-[clamp(40px,5.4vw,68px)] text-ink-3">
          Подвиньте ветер <b>и посмотрите план.</b>
        </h2>
        <p className="lead mt-5">Демо открывается в браузере.</p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <a href="/app" className="btn btn-primary btn-lg">
            Открыть демо <span className="arr" aria-hidden>→</span>
          </a>
          <a href={GH} target="_blank" rel="noreferrer" className="btn btn-ghost btn-lg">
            Код на GitHub
          </a>
        </div>
      </div>
    </section>
  );
}
