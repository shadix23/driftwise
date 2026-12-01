// Первый экран сразу про продукт: поле подсолнечника, дрон, пасека, три очага.
// Скролл ведёт сюжет в четыре кадра: поле -> сплошная обработка -> облако у ульев -> DriftWise.
// Источник картинки: scroll-scrub видео (если подключено в story.ts) или живая FieldScene.
// Постер стоит под всем с первого кадра, поэтому экран не бывает чёрным.
import { lazy, Suspense, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { defaultFieldState, smooth, type FieldState } from '../three/field';
import { hasWebGL, useQuality, useReducedMotion } from './env';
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

  const posterSrc = video?.poster ?? FIELD_POSTER;

  return (
    <section ref={section} id="top" className="relative" style={{ height: `${N * 90}svh` }} aria-label="Как DriftWise меняет обработку поля">
      <div className={POSTER_MODE ? 'fixed inset-0 z-[200] bg-bg' : 'sticky top-0 h-svh overflow-hidden bg-bg'}>
        {/* постер виден с первого кадра и остаётся подложкой */}
        <img src={posterSrc} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
        {video ? (
          <ScrubVideo video={video} timeRef={videoT} still={reduced} />
        ) : gl ? (
          <div className="absolute inset-0 transition-opacity duration-500" style={{ opacity: ready ? 1 : 0 }}>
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

        {/* затемнение только под текстом */}
        {!POSTER_MODE && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[60%] bg-gradient-to-t from-bg via-bg/80 to-transparent" />}

        <div hidden={POSTER_MODE} className="wrap relative flex h-full flex-col justify-end pb-[max(36px,6svh)] pt-24">
          <div className="grid items-end gap-6 md:grid-cols-[1fr_auto] md:gap-10">
            <AnimatePresence mode="wait">
              <motion.div
                key={beat}
                exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -8, transition: { duration: 0.16 } }}
                className="max-w-[820px]"
              >
                {beat === 0 ? (
                  <>
                    <motion.h1 {...step(0)} className="display text-[clamp(42px,5.4vw,80px)] text-ink-3">
                      Препарат на очаг. <br className="hidden md:block" />
                      <b>Облако мимо ульев.</b>
                    </motion.h1>
                    <motion.p {...step(1)} className="mt-5 max-w-[46ch] text-[clamp(16px,1.3vw,19px)] leading-[1.5] text-ink-2">
                      Кейс Smart Bloom: условия для роста и цветения. Подсолнечник в бутонах: лечим больные участки точечно до цветения, чтобы листья кормили корзинку, а пчёлы получили чистый цветок.
                    </motion.p>
                    <motion.div {...step(2)} className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-4">
                      <a href="/app" className="btn btn-primary btn-lg">
                        Открыть демо <span className="arr" aria-hidden>→</span>
                      </a>
                      <p className="text-[16px] text-ink-2">
                        <span className="tnum font-semibold text-hit">{ru(NUM.smart)} л</span> вместо <span className="tnum text-miss">{ru(NUM.blanket)} л</span> на демо-поле
                      </p>
                    </motion.div>
                  </>
                ) : (
                  <motion.h2 {...step(0)} className="display max-w-[20ch] text-[clamp(30px,4vw,56px)] !font-medium text-ink">
                    {B.title}
                  </motion.h2>
                )}
              </motion.div>
            </AnimatePresence>

            <div className="min-h-[1px] md:min-w-[220px] md:text-right" aria-live="polite">
              {B.value !== undefined && (
                <div className={TONE[B.tone ?? 'hit']}>
                  <div className="text-[clamp(52px,7.5vw,112px)] font-semibold leading-none tracking-[-0.035em] tnum">
                    <NumberFlow value={B.value} locales="ru-RU" format={{ maximumFractionDigits: B.decimals, minimumFractionDigits: B.decimals }} />
                    {B.unit && <span className="ml-2 text-[0.36em] font-medium tracking-[-0.01em]">{B.unit}</span>}
                  </div>
                  <p className="mt-3 text-[15px] font-medium text-ink-2">{B.label}</p>
                </div>
              )}
            </div>
          </div>

          {/* шкала сюжета */}
          <ol className="absolute right-6 top-1/2 hidden -translate-y-1/2 flex-col gap-3 lg:flex" aria-hidden>
            {BEATS.map((_, i) => (
              <li
                key={i}
                className="h-7 w-[3px] rounded-full transition-colors duration-300"
                style={{ background: i === beat ? 'var(--color-ink)' : 'rgba(242,244,243,.18)' }}
              />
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
