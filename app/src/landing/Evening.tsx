// «Три вещи решают, куда ляжет облако»: три карточки-метрики, ожившие при входе в экран.
// Вход: гейдж доезжает до скорости ветра с пружиной, линия дня прорисовывается, траектория сноса рисуется от выпуска к очагу.
// Дальше спокойный цикл, только пока блок на экране: порывы ±0,3 м/с, пчела идёт по линии дня в улей, капли летят на очаг.
// prefers-reduced-motion: сразу итоговый кадр без циклов.
import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { NUM } from './story';
import { DEMO_WX, fromName } from './liveWind';
import { beeActivity, seedForecast } from '../engine/weather';
import { SCENES } from '../engine/scenes';
import { useInView, useReducedMotion } from './env';

const SUN = SCENES.find((x) => x.id === 'sunflower') ?? SCENES[0];
const DAY = seedForecast(SUN).slice(0, 24);
/* активность пчёл по часам: та же формула движка, но без насыщения по солнцу, чтобы линия читалась как дуга дня */
const RAD_MAX = Math.max(...DAY.map((h) => h.rad), 1);
const BEE = DAY.map((h) => (beeActivity(h, SUN.kind) > 0 ? Math.min(1, h.rad / RAD_MAX) : 0));
const WMAX = 7;
/* выше этой скорости лететь нельзя: снос дойдёт до ульев (тот же порог, что в ползунке ниже) */
const WIND_STOP = 4.5;
/* порывы вокруг расчётной скорости, м/с */
const GUST = 0.3;
const EASE = [0.16, 1, 0.3, 1] as const;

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

/* траектория сноса: кубическая кривая от точки выпуска к очагу */
const TRAJ = [[34, 30], [120, 30], [182, 52], [206, 124]] as const;
const TRAJ_D = `M ${TRAJ[0].join(' ')} C ${TRAJ[1].join(' ')} ${TRAJ[2].join(' ')} ${TRAJ[3].join(' ')}`;
const bez = (t: number, k: 0 | 1) => {
  const u = 1 - t;
  return u * u * u * TRAJ[0][k] + 3 * u * u * t * TRAJ[1][k] + 3 * u * t * t * TRAJ[2][k] + t * t * t * TRAJ[3][k];
};
/* капля падает с ускорением: выборка по t^1.4 */
const DROP_T = Array.from({ length: 13 }, (_, i) => Math.pow(i / 12, 1.4));
const DROP_X = DROP_T.map((t) => bez(t, 0));
const DROP_Y = DROP_T.map((t) => bez(t, 1));
const DROPS = 4;
const DROP_DUR = 1.3;
const DROP_PERIOD = 3.4;
const DRAW = 1.2;

function MetricCard({ title, children, foot }: { title: string; children: ReactNode; foot: ReactNode }) {
  return (
    <article className="card-in flex min-h-[320px] flex-col p-6">
      <h3 className="m-0 text-[17px] font-medium tracking-[-0.01em] text-ink">{title}</h3>
      <div className="flex flex-1 items-center justify-center py-4">{children}</div>
      <div className="flex items-end justify-between gap-4">{foot}</div>
    </article>
  );
}

export function Evening() {
  const reduced = useReducedMotion();
  const [ref, inView] = useInView<HTMLDivElement>('-12% 0px');
  const [seen, setSeen] = useState(false);
  const [gusts, setGusts] = useState(false);
  useEffect(() => {
    if (inView) setSeen(true);
  }, [inView]);
  const on = seen || reduced;
  /* циклы идут только на экране и без reduced-motion */
  const run = inView && !reduced;

  const w = DEMO_WX.wind;
  const tStop = WIND_STOP / WMAX;
  /* дуга рисуется до w + GUST, базовая длина = доля до w */
  const tTop = (w + GUST) / WMAX;
  const base = w / (w + GUST);
  const low = (w - GUST) / (w + GUST);

  const bx = (i: number) => 8 + i * (264 / 23);
  const by = (v: number) => 64 - v * 50;
  const bee = smoothPath(BEE.map((v, i) => [bx(i), by(v)] as const));
  const evening = (h: number) => h >= 19 && h <= 23;
  /* пчела: путь по дуге дня от первого до последнего лётного часа, потом в улей */
  const d0 = BEE.findIndex((v) => v > 0);
  const d1 = BEE.length - 1 - [...BEE].reverse().findIndex((v) => v > 0);
  const flyIdx = d0 >= 0 ? Array.from({ length: d1 - d0 + 1 }, (_, k) => d0 + k) : [];
  const hx = bx(21);
  const beeX = [...flyIdx.map(bx), hx, hx];
  const beeY = [...flyIdx.map((i) => by(BEE[i])), 57, 57];
  const beeO = beeX.map((_, k) => (k === 0 ? 0 : k >= beeX.length - 1 ? 0 : 1));

  const gauge = reduced
    ? { pathLength: base, opacity: 1 }
    : !on
      ? { pathLength: 0, opacity: 0 }
      : gusts && run
        ? { pathLength: [base, 1, low, base], opacity: 1 }
        : { pathLength: base, opacity: 1 };
  const gaugeT = !on || !gusts
    ? { type: 'spring' as const, stiffness: 46, damping: 13, mass: 1, opacity: { duration: 0.2 } }
    : run
      ? { duration: 4.2, ease: 'easeInOut' as const, repeat: Infinity, times: [0, 0.35, 0.75, 1] }
      : { duration: 0.6, ease: EASE };

  return (
    <section id="evening" className="bg-bg pt-[clamp(72px,10vh,120px)]">
      <div className="wrap">
        <h2 className="h2">Три вещи решают, куда ляжет облако.</h2>
        <div ref={ref} className="card mt-12 grid gap-3 p-3 md:grid-cols-3 md:gap-4 md:p-5">
          <MetricCard
            title="Ветер"
            foot={
              <>
                <p className="num num-md m-0 text-[56px] text-ink">
                  <NumberFlow value={on ? w : 0} locales="ru-RU" format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} animated={!reduced} />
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
              <motion.path
                d={arcPath(0, tTop, 100)}
                fill="none"
                stroke="url(#ev-gauge)"
                strokeWidth="10"
                strokeLinecap="round"
                initial={reduced ? false : { pathLength: 0, opacity: 0 }}
                animate={gauge}
                transition={gaugeT}
                onAnimationComplete={() => on && !reduced && setGusts(true)}
              />
              {[0, 2, 4, 6].map((v) => {
                const [x, y] = arcPt(v / WMAX, 76);
                return (
                  <text key={v} x={x} y={y + 4} textAnchor="middle" fontSize="13" fill="var(--color-ink-2)">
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
              <motion.path
                d={bee}
                fill="none"
                stroke="var(--color-gold)"
                strokeWidth="1.6"
                strokeLinejoin="round"
                initial={reduced ? false : { pathLength: 0 }}
                animate={{ pathLength: on ? 1 : 0 }}
                transition={{ duration: 1.4, ease: EASE }}
              />
              {/* улей: сюда пчела уходит к вечеру */}
              <g fill="none" stroke="var(--color-ink-2)" strokeWidth="1.2" strokeLinejoin="round">
                <path d={`M ${hx - 8} 51 L ${hx} 45 L ${hx + 8} 51`} />
                <rect x={hx - 6} y="51" width="12" height="10" rx="1.5" />
              </g>
              {DAY.map((h, i) => {
                const hgt = 6 + (h.wind / WMAX) * 46;
                const ev = evening(h.hour);
                return (
                  <motion.rect
                    key={i}
                    x={bx(i) - 2}
                    y={124 - hgt}
                    width="4"
                    height={hgt}
                    rx="2"
                    fill={ev ? 'var(--color-ink)' : 'var(--color-ink-3)'}
                    style={{ originY: 1 }}
                    initial={reduced ? false : { scaleY: 0, opacity: ev ? 1 : 0.35 }}
                    animate={{ scaleY: on ? 1 : 0, opacity: ev && run && seen ? [1, 0.45, 1] : ev ? 1 : 0.35 }}
                    transition={{
                      scaleY: { duration: 0.7, delay: 0.25 + i * 0.035, ease: EASE },
                      opacity: ev && run ? { duration: 2.6, delay: 1.8 + (h.hour - 19) * 0.18, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.4 },
                    }}
                  />
                );
              })}
              {run && seen && beeX.length > 2 && (
                <motion.circle
                  r="2.6"
                  fill="var(--color-gold)"
                  initial={{ cx: beeX[0], cy: beeY[0], opacity: 0 }}
                  animate={{ cx: beeX, cy: beeY, opacity: beeO }}
                  transition={{ duration: 5.5, ease: 'linear', repeat: Infinity, repeatDelay: 1.4, delay: 1.6 }}
                />
              )}
            </svg>
          </MetricCard>

          <MetricCard
            title="Снос облака"
            foot={
              <>
                <p className="num num-md m-0 text-[56px] text-ink">
                  <NumberFlow value={on ? NUM.shiftM : 0} locales="ru-RU" animated={!reduced} />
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
                {/* траектория проявляется от выпуска к очагу: маска из сплошной линии, которая дорисовывается */}
                <mask id="ev-reveal" maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="146">
                  <motion.path
                    d={TRAJ_D}
                    fill="none"
                    stroke="#fff"
                    strokeWidth="8"
                    initial={reduced ? false : { pathLength: 0 }}
                    animate={{ pathLength: on ? 1 : 0 }}
                    transition={{ duration: DRAW, ease: EASE, delay: 0.15 }}
                  />
                </mask>
              </defs>
              <line x1="0" y1="124" x2="240" y2="124" stroke="var(--color-line-2)" strokeWidth="1" />
              <motion.path
                d="M 34 30 C 120 30 182 52 206 124 L 34 124 Z"
                fill="url(#ev-drift)"
                initial={reduced ? false : { opacity: 0 }}
                animate={{ opacity: on ? 1 : 0 }}
                transition={{ duration: 1, delay: DRAW * 0.7, ease: EASE }}
              />
              <path d={TRAJ_D} fill="none" stroke="var(--color-gold)" strokeWidth="1.4" strokeDasharray="3 5" strokeLinecap="round" mask="url(#ev-reveal)" />
              <rect x="22" y="24" width="24" height="7" rx="3.5" fill="var(--color-ink)" />
              <line x1="34" y1="31" x2="34" y2="124" stroke="var(--color-ink-3)" strokeOpacity="0.5" strokeWidth="1" strokeDasharray="2 4" />
              {/* очаг коротко вспыхивает, когда на него ложится первая капля цикла */}
              {run && seen && (
                <motion.ellipse
                  cx="206"
                  cy="122"
                  fill="none"
                  stroke="var(--color-hit)"
                  strokeWidth="1.2"
                  initial={{ rx: 10, ry: 3, opacity: 0 }}
                  animate={{ rx: [10, 26], ry: [3, 8], opacity: [0.7, 0] }}
                  transition={{ duration: 0.9, ease: EASE, repeat: Infinity, repeatDelay: DROP_PERIOD - 0.9, delay: DRAW + 0.2 + DROP_DUR }}
                />
              )}
              <rect x="196" y="120" width="20" height="4" rx="2" fill="var(--color-hit)" />
              {run && seen &&
                Array.from({ length: DROPS }, (_, i) => (
                  <motion.circle
                    key={i}
                    r="2.2"
                    fill="var(--color-ink)"
                    initial={{ cx: DROP_X[0], cy: DROP_Y[0], opacity: 0 }}
                    animate={{ cx: DROP_X, cy: DROP_Y, opacity: DROP_X.map((_, k) => (k === 0 || k === DROP_X.length - 1 ? 0 : 0.9)) }}
                    transition={{ duration: DROP_DUR, ease: 'linear', repeat: Infinity, repeatDelay: DROP_PERIOD - DROP_DUR, delay: DRAW + 0.2 + i * 0.26 }}
                  />
                ))}
              <text x="34" y="142" textAnchor="middle" fontSize="13" fill="var(--color-ink-2)">выпуск</text>
              <text x="206" y="142" textAnchor="middle" fontSize="13" fill="var(--color-ink-2)">очаг</text>
              <text x="230" y="34" textAnchor="end" fontSize="13" fill="var(--color-ink-2)">ветер →</text>
            </svg>
          </MetricCard>
        </div>
      </div>
    </section>
  );
}
