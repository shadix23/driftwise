// Первый экран сразу про продукт: поле подсолнечника, дрон, пасека, три очага.
// Скролл ведёт сюжет в четыре кадра: поле -> сплошная обработка -> облако у ульев -> DriftWise.
// Источник картинки: scroll-scrub видео (если подключено в story.ts) или живая FieldScene.
// Постер стоит под всем с первого кадра, поэтому экран не бывает чёрным.
import { lazy, Suspense, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { ArrowUpRight } from 'lucide-react';
import { defaultFieldState, smooth, type FieldState } from '../three/field';
import { hasWebGL, useQuality, useReducedMotion } from './env';
import { FIELD_POSTER, NUM, STORY_VIDEO, type StoryVideo } from './story';
import PlanWindow from './PlanWindow';

const FieldScene = lazy(() => import('../three/FieldScene'));

type Beat = {
  title: string;
  value?: number;
  unit?: string;
  label?: string;
  tone?: 'miss' | 'hit' | 'gold';
  decimals?: number;
};

const BEATS: Beat[] = [
  { title: '' },
  { title: 'Сплошная обработка: всё поле на всякий случай.', value: NUM.blanket, unit: 'л', label: 'раствора на всё поле', tone: 'miss', decimals: 0 },
  { title: 'Мелкие капли не падают сразу: ветер уносит облако с очага к ульям.', value: NUM.shiftM, unit: 'м', label: 'снос облака от точки выпуска', tone: 'gold', decimals: 0 },
  { title: 'DriftWise выпускает на столько же против ветра, и снос кладёт капли на три очага.', value: NUM.smart, unit: 'л', label: 'раствора, и все три очага закрыты', tone: 'hit', decimals: 1 },
];

/* цвет только мелкой меткой под числом, само число всегда белое */
const TICK = { miss: 'text-miss', hit: 'text-hit', gold: 'text-gold' } as const;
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
  /* первый кадр: фото облака над полем (как атмосферный слой National Weather); дальше сюжет ведёт 3D-поле */
  const cloud = beat === 0;

  return (
    <section ref={section} id="top" className="relative" style={{ height: `${N * 90}svh` }} aria-label="Как DriftWise меняет обработку поля">
      <div className={POSTER_MODE ? 'fixed inset-0 z-[200] bg-bg' : 'sticky top-0 h-svh overflow-hidden bg-bg'}>
        {/* постер виден с первого кадра и остаётся подложкой */}
        {/* сумеречная подложка: пока грузятся снимки, первый экран не пустой и не чёрный */}
        {!POSTER_MODE && <div className="hero-dusk absolute inset-0" aria-hidden />}
        {/* на первом кадре постер закрыт фото дрона: не отнимает у него канал */}
        <img src={posterSrc} alt="" fetchPriority={POSTER_MODE ? 'high' : 'low'} className="absolute inset-0 h-full w-full object-cover max-md:-translate-y-[72px]" />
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

        {!POSTER_MODE && (
          <>
            {/* первый кадр: агродрон в сумерках над подсолнечником в бутонах, ульи у дороги */}
            <picture>
              <source media="(max-width: 767px)" srcSet="/landing/drone-dusk-sm.webp" />
              <img
                src="/landing/drone-dusk.webp"
                alt=""
                fetchPriority="high"
                decoding="async"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_30%] brightness-[0.82] saturate-[0.85] transition-opacity duration-700 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none"
                style={{ opacity: cloud ? 1 : 0 }}
              />
            </picture>
            {/* затемнение под текстом: слева на широком экране, снизу везде */}
            <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-[60%] bg-gradient-to-r from-bg/90 via-bg/50 to-transparent md:block" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-bg via-bg/70 to-transparent md:h-[40%]" />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-bg/70 to-transparent" />
            <WindCurve />
          </>
        )}

        <div hidden={POSTER_MODE} className="wrap relative flex h-full flex-col pt-16">
          <div className="flex flex-1 flex-col justify-end pb-4 md:justify-center md:pb-0">
            <AnimatePresence mode="wait">
              <motion.div
                key={beat}
                exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -8, transition: { duration: 0.16 } }}
                className="max-w-[760px]"
              >
                {beat === 0 ? (
                  <>
                    <motion.p {...step(0)} className="cap m-0 mb-6 flex items-center gap-2.5">
                      <svg viewBox="0 0 20 20" className="h-5 w-5 text-ink" aria-hidden>
                        <path d="M2 8h10a3 3 0 1 0-3-3M2 12h14a3 3 0 1 1-3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                      </svg>
                      Опрыскивание дроном с учётом ветра
                    </motion.p>
                    <h1 className="h1-display m-0">
                      <span className="ln"><motion.span {...line(0)}>Препарат на очаг.</motion.span></span>
                      <span className="ln ln-fade"><motion.span {...line(1)}>Облако мимо ульев.</motion.span></span>
                    </h1>
                    <motion.p {...step(2)} className="mt-6 max-w-[40ch] text-[16px] leading-[1.5] text-ink-2 md:text-[17px]">
                      Выбираем, откуда брызгать, чтобы ветер донёс препарат на очаг, а не на пасеку.
                    </motion.p>
                    <motion.div {...step(3)} className="mt-9 flex flex-wrap items-center gap-3">
                      <a href="/app" className="btn btn-primary">
                        Открыть демо-поле <ArrowUpRight className="arr" aria-hidden />
                      </a>
                      <a href="#how" className="btn btn-outline hidden sm:inline-flex">
                        Как это считается
                      </a>
                    </motion.div>
                  </>
                ) : (
                  <motion.h2 {...step(0)} className="m-0 max-w-[22ch] text-[clamp(28px,3.2vw,44px)] font-medium leading-[1.12] tracking-[-0.032em] text-ink">
                    {B.title}
                  </motion.h2>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* окно плана: продукт выше сгиба, рядом с заголовком (только первый кадр и только на широком экране) */}
          <AnimatePresence>
            {beat === 0 && (
              <motion.div
                key="plan"
                className="pointer-events-none absolute bottom-[clamp(84px,11svh,112px)] right-0 hidden w-[min(34vw,500px)] lg:block"
                initial={reduced ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: 8, transition: { duration: 0.2 } }}
                transition={{ duration: 0.9, delay: intro ? 0.55 : 0.1, ease: EASE }}
              >
                <PlanWindow />
              </motion.div>
            )}
          </AnimatePresence>

          {/* нижний ряд как у National Weather: одно тонкое число, подпись и короткие черточки; цвет только в черточках */}
          <div className="flex items-end justify-between gap-6 pb-[max(20px,env(safe-area-inset-bottom))] pt-6 md:pb-10" aria-live="polite">
            <AnimatePresence mode="wait">
              <motion.div
                key={beat}
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, transition: { duration: 0.14 } }}
                transition={{ duration: intro ? 0.8 : 0.4, delay: intro ? 0.5 : 0, ease: EASE }}
              >
                {beat === 0 ? (
                  <HeroValue value={NUM.smart} decimals={1} unit="л" label="раствора на поле вместо сплошной" tick="text-hit" />
                ) : (
                  <HeroValue value={B.value ?? 0} decimals={B.decimals ?? 0} unit={B.unit ?? ''} label={B.label ?? ''} tick={TICK[B.tone ?? 'hit']} flow />
                )}
              </motion.div>
            </AnimatePresence>
            {/* тонкий индикатор сюжета без подписей */}
            <ol className="m-0 mb-3 flex list-none gap-1.5 p-0" aria-hidden>
              {STEPS.map((t, i) => (
                <li key={t} className="h-[2px] w-6 rounded-full transition-colors duration-300" style={{ background: i === beat ? 'var(--color-ink)' : 'var(--color-ink-3)', opacity: i === beat ? 1 : 0.4 }} />
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

function HeroValue({ value, decimals, unit, label, tick, flow }: { value: number; decimals: number; unit: string; label: string; tick: string; flow?: boolean }) {
  const fmt = { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
  return (
    <div>
      <p className="num m-0 text-[clamp(64px,7.4vw,112px)] text-ink">
        {flow ? <NumberFlow value={value} locales="ru-RU" format={fmt} /> : value.toLocaleString('ru-RU', fmt)}
        <span className="u">{unit}</span>
      </p>
      <p className="m-0 mt-3 text-[15px] text-ink-2">{label}</p>
      <span className={`ticks w-[112px] ${tick}`} aria-hidden />
    </div>
  );
}

/** Тонкая золотая кривая ветра поперёк кадра, как линия у National Weather. Рисуется один раз при входе. */
function WindCurve() {
  return (
    <svg viewBox="0 0 1440 200" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 top-[17%] h-[12%] w-full md:top-auto md:bottom-[20%] md:h-[18%]" aria-hidden>
      <defs>
        <linearGradient id="wc-fade" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="var(--color-gold)" stopOpacity="0" />
          <stop offset="0.18" stopColor="var(--color-gold)" stopOpacity="0.9" />
          <stop offset="0.85" stopColor="var(--color-gold)" stopOpacity="0.9" />
          <stop offset="1" stopColor="var(--color-gold)" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <path
        d="M0 150 C 140 150 200 92 330 96 S 520 160 640 150 S 820 70 960 64 S 1170 150 1270 120 S 1400 40 1440 46"
        pathLength={1}
        fill="none"
        stroke="url(#wc-fade)"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
        className="wind-curve"
      />
    </svg>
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
