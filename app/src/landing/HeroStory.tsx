// Первый экран сразу про продукт: поле подсолнечника, дрон, пасека, три очага.
// Скролл ведёт сюжет в четыре кадра: поле -> сплошная обработка -> облако у ульев -> DriftWise.
// Источник картинки: scroll-scrub видео (если подключено в story.ts) или живая FieldScene.
// Постер стоит под всем с первого кадра, поэтому экран не бывает чёрным.
import { lazy, Suspense, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { ArrowUpRight } from 'lucide-react';
import Aurora from './Aurora';
import { DEMO_WX, useLiveWind, type LiveWind } from './liveWind';
import { defaultFieldState, smooth, type FieldState } from '../three/field';
import { hasWebGL, useMedia, useQuality, useReducedMotion } from './env';
import { FIELD_POSTER, NUM, STORY_VIDEO, ru, type StoryVideo } from './story';

const FieldScene = lazy(() => import('../three/FieldScene'));

type Beat = {
  title: string;
  value?: number;
  unit?: string;
  label?: string;
  tone?: 'miss' | 'hit';
  decimals?: number;
};

const BEATS: Beat[] = [
  { title: '' },
  { title: 'Сплошная обработка: всё поле на всякий случай.', value: NUM.blanket, unit: 'л', label: 'раствора на всё поле', tone: 'miss', decimals: 1 },
  { title: 'Мелкие капли не падают сразу: ветер уносит облако с очага к ульям.', value: NUM.shiftM, unit: 'м', label: 'снос облака от точки выпуска', tone: 'miss', decimals: 0 },
  { title: 'DriftWise выпускает на столько же против ветра, и снос кладёт капли на три очага.', value: NUM.smart, unit: 'л', label: `раствора, очаги закрыты на ${NUM.covSmart}%`, tone: 'hit', decimals: 1 },
];

const TONE = { miss: 'text-miss', hit: 'text-hit' } as const;
const STILL_P = [0.3, 1.6, 2.6, 3.7];
const STEPS = ['Поле', 'Сплошная', 'Снос', 'DriftWise'];
const N = BEATS.length;
/** ?poster: только сцена во весь экран, без текста и шапки (для съёмки постера headless Chrome). */
const POSTER_MODE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('poster');

export default function HeroStory() {
  const section = useRef<HTMLElement>(null);
  const field = useRef<FieldState>(defaultFieldState({ spray: 0 }));
  const videoT = useRef(0);
  const [beat, setBeat] = useState(0);
  const [ready, setReady] = useState(false);
  const reduced = useReducedMotion();
  const quality = useQuality();
  const [gl] = useState(() => hasWebGL());
  const video = STORY_VIDEO;
  const wide = useMedia('(min-width: 768px)');
  const live = useLiveWind();
  const chromium = typeof window !== 'undefined' && 'chrome' in window;
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });

  const apply = (v: number) => {
    const raw = Math.min(N - 0.001, Math.max(0, v * N));
    const b = Math.floor(raw);
    const P = reduced ? STILL_P[b] : raw;
    const s = field.current;
    s.progress = Math.min(3, Math.max(0, P - 0.7));
    s.spray = smooth(0.6, 1.2, P);
    s.risk = smooth(1.9, 2.4, P) * (1 - smooth(3.1, 3.6, P));
    s.mix = smooth(2.9, 3.4, P);
    s.covered = smooth(3.2, 3.7, P);
    if (video) {
      const t = video.beats;
      videoT.current = t[b] + (t[b + 1] - t[b]) * (P - b);
    }
    setBeat((old) => (old === b ? old : b));
  };
  useMotionValueEvent(scrollYProgress, 'change', apply);
  useEffect(() => apply(scrollYProgress.get()), [reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  const B = BEATS[beat];
  const EASE = [0.16, 1, 0.3, 1] as const;
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    if (beat !== 0) setIntro(false);
  }, [beat]);
  const step = (i: number) =>
    reduced
      ? { initial: false as const, animate: { opacity: 1, y: 0 } }
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: intro ? { duration: 0.7, delay: 0.1 + i * 0.08, ease: EASE } : { duration: 0.38, delay: i * 0.04, ease: EASE },
        };

  const line = (i: number) =>
    reduced || !intro
      ? { initial: false as const }
      : { initial: { y: '105%' }, animate: { y: '0%' }, transition: { duration: 0.7, delay: 0.15 + i * 0.09, ease: EASE } };

  const posterSrc = video?.poster ?? FIELD_POSTER;

  return (
    <section ref={section} id="top" className="relative" style={{ height: `${N * 90}svh` }} aria-label="Как DriftWise меняет обработку поля">
      <div className={POSTER_MODE ? 'fixed inset-0 z-[200] bg-bg' : 'sticky top-0 h-svh overflow-hidden bg-bg'}>
        {/* постер виден с первого кадра и остаётся подложкой */}
        <img src={posterSrc} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover max-md:-translate-y-[72px]" />
        {video ? (
          <ScrubVideo video={video} timeRef={videoT} still={reduced} />
        ) : gl ? (
          <div className="absolute inset-0 transition-opacity duration-500 max-md:-translate-y-[72px]" style={{ opacity: ready ? 1 : 0 }}>
            <Suspense fallback={null}>
              <FieldScene
                className="absolute inset-0"
                stateRef={field}
                quality={quality}
                camera="story"
                still={reduced}
                active
                frameKey={beat}
                onReady={() => setReady(true)}
                label="Поле подсолнечника в бутонах с дроном, пасекой и тремя очагами болезни"
              />
            </Suspense>
          </div>
        ) : null}

        {/* затемнение под текстом: слева на широком экране, снизу на телефоне */}
        {!POSTER_MODE && (
          <>
            <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-[64%] bg-gradient-to-r from-bg via-bg/75 to-transparent md:block" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-bg via-bg/80 to-transparent md:h-[34%]" />
            {/* телефон: сцена поднята на 72 px; первый кадр: под заголовком сплошной фон, кольца очагов не проходят через H1; поле видно выше */}
            <div
              className="pointer-events-none absolute inset-0 transition-opacity duration-500 md:hidden"
              style={{ opacity: beat === 0 ? 1 : 0, background: 'linear-gradient(to top, var(--color-bg) 0, var(--color-bg) 420px, rgba(0,4,18,0.6) 446px, transparent 520px)' }}
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-bg/80 to-transparent" />
          </>
        )}

        {/* аврора-ветер: светлый слой поверх поля; до 768 px и при reduced motion статичный градиент */}
        {!POSTER_MODE && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[46%] mix-blend-screen" aria-hidden>
            {wide && !reduced && gl ? (
              <Aurora className="h-full w-full" tone={beat === 1 || beat === 2 ? 1 : 0} speed={0.4} height={0.28} layers={3} paused={false} />
            ) : (
              <div className="aurora-still h-full w-full" />
            )}
          </div>
        )}

        <LiquidGlassDefs />

        <div hidden={POSTER_MODE} className="wrap relative flex h-full flex-col pt-16">
          <WindCard live={live} warp={chromium} className="mt-4 md:absolute md:right-0 md:top-[96px] md:mt-0 md:w-[280px]" />

          <div className="flex flex-1 flex-col justify-end pb-6 md:justify-center md:pb-0">
            <div className="grid items-end gap-6 md:grid-cols-12 md:gap-x-6">
              <AnimatePresence mode="wait">
                <motion.div
                  key={beat}
                  exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -8, transition: { duration: 0.16 } }}
                  className="md:col-span-8 lg:col-span-7"
                >
                  {beat === 0 ? (
                    <>
                      <h1 className="h1-display m-0">
                        <span className="ln"><motion.span {...line(0)}>Препарат на очаг.</motion.span></span>
                        <span className="ln"><motion.span {...line(1)}>Облако мимо ульев.</motion.span></span>
                      </h1>
                      <motion.p {...step(2)} className="mt-5 max-w-[40ch] md:max-w-[42ch] text-[15px] leading-[1.5] text-ink-2 md:text-[16px]">
                        Выбираем, откуда брызгать, чтобы ветер донёс препарат на очаг, а не на пасеку.
                      </motion.p>
                      <motion.div {...step(3)} className="mt-8 flex flex-wrap items-center gap-3">
                        <a href="/app" className="btn btn-primary">
                          Открыть демо-поле <ArrowUpRight className="arr" aria-hidden />
                        </a>
                        <a href="#how" className="btn btn-outline hidden sm:inline-flex">
                          Как это считается
                        </a>
                      </motion.div>
                      <motion.p {...step(4)} className="mt-5 text-[15px] text-ink-2">
                        <span className="font-medium text-hit">{ru(NUM.smart)} л</span> вместо <span className="font-medium text-miss">{ru(NUM.blanket, 0)} л</span>
                      </motion.p>
                    </>
                  ) : (
                    <motion.h2 {...step(0)} className="m-0 max-w-[22ch] text-[clamp(28px,3.2vw,46px)] font-medium leading-[1.12] tracking-[-0.025em] text-ink">
                      {B.title}
                    </motion.h2>
                  )}
                </motion.div>
              </AnimatePresence>

              {/* число шага в левой колонке под заголовком, на затемнении: справа внизу 3D-сцена кладёт кольца очагов и облако */}
              <div className="min-h-[1px] md:col-span-8 lg:col-span-7" aria-live="polite">
                {B.value !== undefined && (
                  <div className={TONE[B.tone ?? 'hit']}>
                    <div className="text-[clamp(52px,7vw,104px)] font-medium leading-none tracking-[-0.035em]">
                      <NumberFlow value={B.value} locales="ru-RU" format={{ maximumFractionDigits: B.decimals, minimumFractionDigits: B.decimals }} />
                      {B.unit && <span className="ml-2 text-[0.36em] tracking-[-0.01em]">{B.unit}</span>}
                    </div>
                    <p className="mt-3 text-[15px] font-medium text-ink-2">{B.label}</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* тонкий индикатор сюжета без подписей */}
          <ol className="m-0 flex list-none gap-1.5 p-0 py-5 pb-[max(20px,env(safe-area-inset-bottom))]" aria-hidden>
            {STEPS.map((t, i) => (
              <li key={t} className="h-[2px] w-6 rounded-full transition-colors duration-300" style={{ background: i === beat ? 'var(--color-ink)' : 'var(--color-ink-3)', opacity: i === beat ? 1 : 0.45 }} />
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/** Видео, которое перематывает скролл. currentTime догоняет цель плавно, без рывков на быстрой прокрутке. */
function ScrubVideo({ video, timeRef, still }: { video: StoryVideo; timeRef: MutableRefObject<number>; still: boolean }) {
  const el = useRef<HTMLVideoElement>(null);
  const [shown, setShown] = useState(false);
  const [src] = useState(() => (window.matchMedia('(max-width: 820px)').matches ? video.sd : video.hd));
  useEffect(() => {
    const v = el.current;
    if (!v) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (v.readyState < 2 || v.seeking) return;
      const target = Math.min(Math.max(0, timeRef.current), (v.duration || 1e9) - 0.05);
      const d = target - v.currentTime;
      if (Math.abs(d) < 1 / 60) return;
      v.currentTime = still ? target : v.currentTime + d * 0.25;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [timeRef, still]);
  return (
    <video
      ref={el}
      src={src}
      poster={video.poster}
      muted
      playsInline
      preload="auto"
      disablePictureInPicture
      aria-hidden
      tabIndex={-1}
      onLoadedData={() => setShown(true)}
      className="absolute inset-0 h-full w-full object-cover transition-opacity duration-300"
      style={{ opacity: shown ? 1 : 0 }}
    />
  );
}

/** SVG-фильтр преломления для «жидкого стекла»: лёгкая волна смещает фон за карточкой (только Chromium). */
function LiquidGlassDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
      <filter id="lg-warp" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="n" />
        <feGaussianBlur in="n" stdDeviation="2" result="nb" />
        <feDisplacementMap in="SourceGraphic" in2="nb" scale="38" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}

const FROM = ['с севера', 'с северо-востока', 'с востока', 'с юго-востока', 'с юга', 'с юго-запада', 'с запада', 'с северо-запада'];
const fromName = (deg: number) => FROM[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** Стеклянная карточка: условия демо-поля (числа сюжета) и мелкой строкой живой ветер над тем же полем. */
function WindCard({ live, warp, className = '' }: { live: LiveWind; warp: boolean; className?: string }) {
  const d = DEMO_WX;
  return (
    <div className={`glass ${warp ? 'lg-warp' : ''} px-4 py-3 md:px-5 md:py-4 ${className}`}>
      <p className="m-0 hidden text-[14px] text-ink-2 md:block">Демо-поле, вечер {d.hour}</p>
      <p className="m-0 flex items-baseline gap-3 text-[22px] font-medium md:mt-1 md:text-[28px] leading-tight tracking-[-0.02em] text-ink tnum">
        {ru(d.wind)} м/с
        <svg viewBox="0 0 16 16" className="h-4 w-4 self-center text-ink-2" style={{ transform: `rotate(${d.dir + 180}deg)` }} aria-hidden>
          <path d="M8 2v12M8 2l-4 4M8 2l4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </p>
      <p className="m-0 mt-1 text-[14px] text-ink-2">
        <span className="md:hidden">Демо-поле, {d.hour}, </span>
        {fromName(d.dir)}, {d.dir}°. Окно <span className="whitespace-nowrap text-hit">{d.window}</span>
      </p>
      <p className="m-0 mt-2 border-t border-white/10 pt-2 text-[13px] text-ink-2 tnum" role="status" aria-live="polite">
        {live.state === 'loading' && 'Сейчас над полем: загружаем'}
        {live.state === 'error' && 'Живой прогноз сейчас недоступен'}
        {live.state === 'ok' && (
          <>
            Сейчас над полем: {ru(live.wind)} м/с, {fromName(live.dir)}
            <span className="block">
              прогноз{' '}
              <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="text-ink-2 underline decoration-white/25 underline-offset-2 hover:text-ink">
                Open-Meteo
              </a>
            </span>
          </>
        )}
      </p>
    </div>
  );
}
