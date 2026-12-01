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
  /** тусклая часть заголовка */
  dim: string;
  /** яркая ключевая фраза */
  key: string;
  value?: number;
  unit?: string;
  label?: string;
  tone?: 'wind' | 'cloud' | 'risk' | 'accent';
  decimals?: number;
  mono?: boolean;
};

const BEATS: Beat[] = [
  { eyebrow: 'ИИ для агродронов', dim: 'Препарат на очаг.', key: 'Облако мимо ульев.' },
  { eyebrow: '54,78° с. ш.  69,05° в. д.', mono: true, dim: 'Подсолнечник цветёт,', key: 'а ветер дует к пасеке.', value: 3, unit: 'м/с', label: 'ветер', tone: 'wind', decimals: 0 },
  { eyebrow: 'Как обрабатывают сейчас', dim: 'Сплошная обработка:', key: 'всё поле на всякий случай.', value: 99.8, unit: 'л', label: 'раствора', tone: 'cloud', decimals: 1 },
  { eyebrow: 'Что делает ветер', dim: 'Мелкие капли не падают на поле,', key: 'а уходят к ульям.', value: 5, unit: 'ульев', label: 'под облаком', tone: 'risk', decimals: 0 },
  { eyebrow: 'DriftWise', dim: 'Выпуск выше по ветру,', key: 'и снос сам кладёт капли на очаг.', value: 0, unit: 'ульев', label: 'под облаком', tone: 'accent', decimals: 0 },
];

const TONE = { wind: 'text-wind', cloud: 'text-cloud', risk: 'text-risk', accent: 'text-accent' } as const;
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
  // первый экран входит каскадом (Siriva: 800 мс, шаг 90 мс), дальше кадры сменяются коротко
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    if (beat !== 0) setIntro(false);
  }, [beat]);
  const EASE = [0.16, 1, 0.3, 1] as const;
  const step = (i: number) =>
    reduced
      ? { initial: false as const, animate: { opacity: 1, y: 0 } }
      : {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0 },
          transition: intro ? { duration: 0.8, delay: 0.15 + i * 0.09, ease: EASE } : { duration: 0.42, delay: i * 0.05, ease: EASE },
        };
  const poster = (
    <img src="/landing/hero-poster.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
  );

  return (
    <section ref={section} id="top" className="relative" style={{ height: '600svh' }} aria-label="Как DriftWise меняет обработку поля">
      <div className="sticky top-0 h-svh overflow-hidden bg-bg">
        <motion.div
          className="absolute inset-0"
          initial={reduced ? false : { opacity: 0, y: 32 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.1, ease: EASE }}
        >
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
        </motion.div>

        {/* затемнение под текстом */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-bg via-bg/60 to-transparent" />

        <div className="wrap relative flex h-full flex-col justify-end pb-[max(40px,7svh)] pt-24">
          <div className="grid items-end gap-6 md:grid-cols-[1fr_auto] md:gap-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={beat}
                exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -8, transition: { duration: 0.18 } }}
                className="max-w-[860px]"
              >
                <motion.p {...step(0)} className={`mb-4 ${B.mono ? 'mono text-ink-3' : 'eyebrow'}`}>
                  {B.eyebrow}
                </motion.p>
                {beat === 0 ? (
                  <motion.h1 {...step(1)} className="display text-[clamp(44px,5.6vw,84px)] text-ink-3">
                    {B.dim} <br className="hidden md:block" />
                    <b>{B.key}</b>
                  </motion.h1>
                ) : (
                  <motion.h2 {...step(1)} className="display max-w-[22ch] text-[clamp(32px,4.4vw,64px)] !font-medium text-ink-3">
                    {B.dim} <b>{B.key}</b>
                  </motion.h2>
                )}
                {beat === 0 && (
                  <motion.div {...step(2)} className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
                    <a href="/app" className="btn btn-primary btn-lg">
                      Открыть демо <span className="arr" aria-hidden>→</span>
                    </a>
                    <p className="text-[17px] text-ink-2">
                      <span className="tnum font-semibold text-ink">14,8 л</span> раствора вместо 99,8 л на демо-поле
                    </p>
                  </motion.div>
                )}
              </motion.div>
            </AnimatePresence>

            <div className="min-h-[1px] md:min-w-[240px] md:text-right" aria-live="polite">
              {B.value !== undefined && (
                <div className={TONE[B.tone ?? 'accent']}>
                  <div className="text-[clamp(56px,8vw,120px)] font-semibold leading-none tracking-[-0.035em] tnum">
                    <NumberFlow value={B.value} locales="ru-RU" format={{ maximumFractionDigits: B.decimals, minimumFractionDigits: B.decimals }} />
                    {B.unit && <span className="ml-2 text-[0.36em] font-medium tracking-[-0.01em]">{B.unit}</span>}
                  </div>
                  <p className="mt-3 text-[15px] font-medium text-ink-3">{B.label}</p>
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
                style={{ background: i === beat ? 'var(--color-accent)' : 'rgba(255,255,255,.18)' }}
              />
            ))}
          </ol>
          {beat === 0 && (
            <p className="mono absolute bottom-5 left-1/2 hidden -translate-x-1/2 text-ink-3 md:block" aria-hidden>
              листайте
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
