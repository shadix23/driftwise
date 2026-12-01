// Открывающий сюжет: глобус с ветром -> Северный Казахстан -> поле -> сплошная обработка ->
// облако у ульев -> DriftWise переносит точку выпуска. Скролл ведёт камеру, текст по одной мысли на экран.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { defaultFieldState, smooth, type FieldState } from '../three/field';
import { hasWebGL, useQuality, useReducedMotion } from './env';

const FieldScene = lazy(() => import('../three/FieldScene'));
const GlobeScene = lazy(() => import('../three/GlobeScene'));

type Beat = {
  eyebrow: string;
  title: string;
  value?: number;
  unit?: string;
  label?: string;
  tone?: 'plume' | 'risk' | 'green';
  decimals?: number;
};

const BEATS: Beat[] = [
  { eyebrow: 'ИИ для агродронов', title: 'Препарат на очаг. Облако мимо ульев.' },
  { eyebrow: '54,78° с. ш.  69,05° в. д.', title: 'Северный Казахстан. Подсолнечник цветёт, ветер дует к пасеке.', value: 3, unit: 'м/с', label: 'ветер', decimals: 0 },
  { eyebrow: 'Как обрабатывают сейчас', title: 'Сплошная обработка: всё поле на всякий случай.', value: 99.8, unit: 'л', label: 'раствора', tone: 'plume', decimals: 1 },
  { eyebrow: 'Что делает ветер', title: 'Мелкие капли уходят к ульям.', value: 100, label: 'нагрузка на пасеку', tone: 'risk', decimals: 0 },
  { eyebrow: 'DriftWise', title: 'Выпуск выше по ветру. Снос сам кладёт капли на очаг.', value: 87, unit: '%', label: 'препарата на очагах', tone: 'green', decimals: 0 },
];

const TONE = { plume: 'text-plume', risk: 'text-risk', green: 'text-green' } as const;
const STILL_P = [0.3, 1.6, 2.6, 3.6, 4.7];

export default function HeroStory() {
  const section = useRef<HTMLElement>(null);
  const globeLayer = useRef<HTMLDivElement>(null);
  const fieldLayer = useRef<HTMLDivElement>(null);
  const globeP = useRef(0);
  const field = useRef<FieldState>(defaultFieldState({ spray: 0 }));
  const [beat, setBeat] = useState(0);
  const [phase, setPhase] = useState<'globe' | 'both' | 'field'>('globe');
  const reduced = useReducedMotion();
  const quality = useQuality();
  const [gl] = useState(() => hasWebGL());
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });

  const apply = (v: number) => {
    const raw = Math.min(4.999, Math.max(0, v * 5));
    const b = Math.floor(raw);
    const P = reduced ? STILL_P[b] : raw;
    globeP.current = smooth(0.15, 1.55, P);
    const s = field.current;
    s.progress = Math.min(3, Math.max(0, P - 1.7));
    s.spray = smooth(1.6, 2.2, P);
    s.risk = smooth(2.9, 3.4, P) * (1 - smooth(4.1, 4.6, P));
    s.mix = smooth(3.9, 4.4, P);
    s.covered = smooth(4.2, 4.7, P);
    const f = reduced ? (P > 1.5 ? 1 : 0) : smooth(1.45, 1.75, P);
    if (globeLayer.current) globeLayer.current.style.opacity = String(1 - f);
    if (fieldLayer.current) fieldLayer.current.style.opacity = String(f);
    const ph = P < 1.35 ? 'globe' : P > 1.85 ? 'field' : 'both';
    setPhase((old) => (old === ph ? old : ph));
    setBeat((old) => (old === b ? old : b));
  };
  useMotionValueEvent(scrollYProgress, 'change', apply);
  useEffect(() => apply(scrollYProgress.get()), [reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  const B = BEATS[beat];
  const poster = (
    <img src="/landing/hero-poster.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-80" />
  );

  return (
    <section ref={section} id="top" className="relative" style={{ height: '600svh' }} aria-label="Как DriftWise меняет обработку поля">
      <div className="sticky top-0 h-svh overflow-hidden bg-night">
        {gl ? (
          <>
            <div ref={globeLayer} className="absolute inset-0">
              <Suspense fallback={null}>
                <GlobeScene
                  className="absolute inset-0"
                  progressRef={globeP}
                  quality={quality}
                  still={reduced}
                  active={phase !== 'field'}
                  frameKey={beat}
                />
              </Suspense>
            </div>
            <div ref={fieldLayer} className="absolute inset-0" style={{ opacity: 0 }}>
              <Suspense fallback={null}>
                {phase !== 'globe' || beat > 0 ? (
                  <FieldScene
                    className="absolute inset-0"
                    stateRef={field}
                    quality={quality}
                    camera="story"
                    still={reduced}
                    active={phase !== 'globe'}
                    frameKey={beat}
                  />
                ) : null}
              </Suspense>
            </div>
          </>
        ) : (
          poster
        )}

        {/* затемнение под текстом */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-night via-night/60 to-transparent" />

        <div className="wrap relative flex h-full flex-col justify-end pb-[max(40px,7svh)] pt-24">
          <div className="grid items-end gap-8 md:grid-cols-[1fr_auto]">
            <AnimatePresence mode="wait">
              <motion.div
                key={beat}
                initial={reduced ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -8, transition: { duration: 0.18 } }}
                transition={{ duration: 0.42, ease: [0.2, 0, 0, 1] }}
                className="max-w-[760px]"
              >
                <p className={`eyebrow mb-4 ${beat === 0 ? 'text-green' : 'text-text-2'}`}>{B.eyebrow}</p>
                {beat === 0 ? (
                  <h1 className="display text-[clamp(40px,7.2vw,104px)] text-text">{B.title}</h1>
                ) : (
                  <h2 className="display text-[clamp(32px,5vw,72px)] text-text">{B.title}</h2>
                )}
                {beat === 0 && (
                  <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
                    <a href="/app" className="btn btn-green">
                      Открыть демо <span className="arr" aria-hidden>→</span>
                    </a>
                    <p className="text-[17px] text-text-2">
                      <span className="tnum font-semibold text-text">14,8 л</span> раствора вместо 99,8 л на демо-поле
                    </p>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            <div className="min-h-[1px] md:min-w-[260px] md:text-right" aria-live="polite">
              {B.value !== undefined && (
                <div className={TONE[B.tone ?? 'green'] + (B.tone ? '' : ' !text-wind')}>
                  <div className="font-sans text-[clamp(56px,8vw,120px)] font-semibold leading-none tracking-tight tnum">
                    <NumberFlow value={B.value} locales="ru-RU" format={{ maximumFractionDigits: B.decimals, minimumFractionDigits: B.decimals }} />
                    {B.unit && <span className="ml-2 text-[0.42em] font-medium">{B.unit}</span>}
                  </div>
                  <p className="eyebrow mt-3 text-text-2">{B.label}</p>
                </div>
              )}
            </div>
          </div>

          {/* шкала сюжета */}
          <ol className="absolute right-6 top-1/2 hidden -translate-y-1/2 flex-col gap-3 lg:flex" aria-hidden>
            {BEATS.map((_, i) => (
              <li
                key={i}
                className="h-8 w-[3px] rounded-full transition-colors duration-300"
                style={{ background: i === beat ? 'var(--color-green)' : 'color-mix(in oklab, var(--color-text) 18%, transparent)' }}
              />
            ))}
          </ol>
          {beat === 0 && (
            <p className="eyebrow absolute bottom-5 left-1/2 hidden -translate-x-1/2 text-text-2 md:block" aria-hidden>
              листайте
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
