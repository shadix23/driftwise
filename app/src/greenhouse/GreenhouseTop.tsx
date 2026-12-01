// Вид сверху теплицы: ряды и пролёты, вентиляторы, форточки, ульи шмелей с буфером, очаги с фото, поток воздуха,
// осадок тумана из плана, участки обработки и маршрут тележки. На узком экране теплица разворачивается вертикально.
import { useEffect, useMemo, useRef, useState } from 'react';
import { HIVE_BUFFER_M, hotspotHalf } from '../engine/greenhouse/plan.ts';
import { houseW, rowCount, rowY } from '../engine/greenhouse/flow.ts';
import type { Airflow, GhPlan, House, VentMode } from '../engine/greenhouse/types.ts';
import { GH_CLASS } from './labels.ts';
import { themeRgb } from '../lib/theme.ts';
import { masks } from '../engine/greenhouse/plan.ts';

type Props = {
  house: House;
  flow: Airflow;
  plan: GhPlan;
  mode: VentMode;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** доля выпуска у каждого улья, по id */
  hiveLoad: Record<string, number>;
  /** слои сценария: поток, план (облако, участки, маршрут) */
  layers?: { flow: boolean; plan: boolean };
};

const PAD = 1.6;
/** нагрузка на буфер улья, выше которой он подсвечивается риском */
export const HIVE_ALERT = 0.005;

function useNarrow(ref: React.RefObject<HTMLElement | null>) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < 640));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return narrow;
}

/** линии тока по полю скоростей */
function streamlines(h: House, flow: Airflow) {
  if (flow.maxSpeed < 0.02) return [];
  const out: { pts: [number, number][]; speed: number }[] = [];
  const W = houseW(h);
  const at = (x: number, y: number) => {
    const c = Math.min(flow.cols - 1, Math.max(0, Math.floor(x / flow.cellM)));
    const r = Math.min(flow.rows - 1, Math.max(0, Math.floor(y / flow.cellM)));
    const i = r * flow.cols + c;
    return [flow.u[i], flow.v[i]] as const;
  };
  for (let y = 0.9; y < W; y += 1.8)
    for (let x0 = 2; x0 < h.lengthM; x0 += 7) {
      let x = x0 + ((y * 7) % 3);
      let yy = y;
      const pts: [number, number][] = [[x, yy]];
      let sp = 0;
      for (let s = 0; s < 22; s++) {
        const [u, v] = at(x, yy);
        const m = Math.hypot(u, v);
        if (m < 0.03) break;
        sp += m;
        x += (u / m) * 0.5;
        yy += (v / m) * 0.5;
        if (x < 0 || x > h.lengthM || yy < 0 || yy > W) break;
        pts.push([x, yy]);
      }
      if (pts.length > 4) out.push({ pts, speed: sp / (pts.length - 1) });
    }
  return out;
}

export function GreenhouseTop({ house: h, flow, plan, mode, selected, onSelect, hiveLoad, layers = { flow: true, plan: true } }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(box);
  const L = h.lengthM;
  const W = houseW(h);
  // широкий экран: x вправо; узкий: теплица стоит, головной проход сверху
  const P = (x: number, y: number): [number, number] => (narrow ? [W - y, x] : [x, y]);
  const R = (x: number, y: number, w: number, hh: number) => (narrow ? { x: W - y - hh, y: x, width: hh, height: w } : { x, y, width: w, height: hh });
  const vbW = (narrow ? W : L) + PAD * 2;
  const vbH = (narrow ? L : W) + PAD * 2;

  const lines = useMemo(() => streamlines(h, flow), [h, flow]);

  // осадок тумана: канвас по клеткам, цвет облака из темы
  const heat = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const { cols, rows, cellM } = flow;
    const cv = document.createElement('canvas');
    cv.width = narrow ? rows : cols;
    cv.height = narrow ? cols : rows;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    const img = ctx.createImageData(cv.width, cv.height);
    // зелёный - осело на очаге, коралл - мимо (мимо ещё и штриховкой: контраст красок всего 1,9)
    const HIT = themeRgb('--color-leaf'), MISS = themeRgb('--color-plume');
    const tgt = masks(h, flow).target;
    const norm = h.rateLM2 * cellM * cellM;
    // два прохода сглаживания 3x3: частицы дают шум, облако читается пятном
    let src: Float32Array = plan.dep;
    for (let pass = 0; pass < 2; pass++) {
      const out = new Float32Array(src.length);
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          let s = 0, k = 0;
          for (let dr = -1; dr <= 1; dr++)
            for (let dc = -1; dc <= 1; dc++) {
              const rr = r + dr, cc = c + dc;
              if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
              s += src[rr * cols + cc];
              k++;
            }
          out[r * cols + c] = s / k;
        }
      src = out;
    }
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const v = src[r * cols + c] / norm;
        if (v <= 0.012) continue;
        const a = Math.min(1, Math.sqrt(v)) * 0.9;
        const px = narrow ? rows - 1 - r : c;
        const py = narrow ? c : r;
        const o = (py * cv.width + px) * 4;
        const hit = tgt[r * cols + c];
        const [r0, g0, b0] = hit ? HIT : MISS;
        const ah = hit || (px + py) % 3 === 0 ? a : a * 0.3;
        img.data[o] = r0;
        img.data[o + 1] = g0;
        img.data[o + 2] = b0;
        img.data[o + 3] = Math.round(ah * 255);
      }
    ctx.putImageData(img, 0, 0);
    return cv.toDataURL();
  }, [flow, plan, h.rateLM2, narrow]);

  const nRows = rowCount(h);
  const rowLen = L - h.headM - h.tailM;
  const order = plan.route.map((i) => plan.stops[i]);
  const routeD = useMemo(() => {
    let d = `M ${P(0.8, 0).join(' ')}`;
    const seen = new Map<number, number>();
    for (const s of order) seen.set(s.aisleY, Math.max(seen.get(s.aisleY) ?? 0, s.x1));
    for (const [ay, far] of seen) d += ` L ${P(0.8, ay).join(' ')} L ${P(far, ay).join(' ')} L ${P(0.8, ay).join(' ')}`;
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, narrow]);
  const wind = 'var(--color-wind)';
  const fanOn = mode === 'haf' && layers.flow;

  return (
    <div ref={box} className="relative w-full">
      <svg viewBox={`${-PAD} ${-PAD} ${vbW} ${vbH}`} className="block h-auto w-full select-none" role="img" aria-label={`${h.title}: ${h.spans} пролёта, ${nRows} рядов, ${plan.stops.length} участка обработки`}>
        <style>{`
          @keyframes gh-flow { to { stroke-dashoffset: -2; } }
          .gh-flow { stroke-dasharray: 0.5 1.5; animation: gh-flow 1.6s linear infinite; }
          @keyframes gh-pulse { 0% { opacity: .9; transform: scale(.7) } 100% { opacity: 0; transform: scale(1.6) } }
          .gh-pulse { animation: gh-pulse 1.8s cubic-bezier(.16,1,.3,1) infinite; transform-box: fill-box; transform-origin: center; }
          @media (prefers-reduced-motion: reduce) { .gh-flow, .gh-pulse { animation: none; } }
        `}</style>
        <defs>
          {h.hotspots.map((s) => {
            const [cx, cy] = P(s.x, s.y);
            return (
              <clipPath key={s.id} id={`gh-clip-${s.id}`}>
                <circle cx={cx} cy={cy} r={selected === s.id ? 2.1 : 1.55} />
              </clipPath>
            );
          })}
        </defs>

        {/* корпус и пролёты */}
        <rect {...R(0, 0, L, W)} rx={0.4} fill="var(--color-surface)" stroke="var(--color-line-2)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {Array.from({ length: h.spans - 1 }, (_, i) => {
          const y = (i + 1) * h.spanW;
          const [x1, y1] = P(0, y);
          const [x2, y2] = P(L, y);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--color-line-2)" strokeWidth={1} strokeDasharray="0.3 0.5" vectorEffect="non-scaling-stroke" />;
        })}
        {/* форточки в коньке */}
        {Array.from({ length: h.spans }, (_, i) => {
          const y = (i + 0.5) * h.spanW;
          const on = mode === 'vent';
          return (
            <g key={i}>
              {Array.from({ length: 6 }, (_, k) => {
                const x = h.headM + 1 + k * ((rowLen - 4) / 5);
                return <rect key={k} {...R(x, y - 0.18, 2.4, 0.36)} rx={0.1} fill={on ? wind : 'var(--color-line)'} opacity={on ? 0.75 : 1} />;
              })}
            </g>
          );
        })}
        {/* ряды */}
        {Array.from({ length: nRows }, (_, k) => (
          <rect key={k} {...R(h.headM, rowY(h, k) - h.rowW / 2, rowLen, h.rowW)} rx={0.3} fill="var(--color-leaf)" opacity={0.2} />
        ))}
        {/* очаги вдоль ряда */}
        {h.hotspots.map((s) => {
          const a = hotspotHalf(h, s);
          return <rect key={s.id} {...R(s.x - a, s.y - h.rowW / 2, a * 2, h.rowW)} rx={0.3} fill="none" stroke="var(--color-necrosis)" strokeWidth={1} strokeDasharray="0.3 0.3" opacity={0.8} vectorEffect="non-scaling-stroke" />;
        })}
        {/* осадок тумана */}
        {layers.plan && heat && <image href={heat} {...R(0, 0, L, W)} preserveAspectRatio="none" style={{ mixBlendMode: 'screen' }} />}
        {/* поток */}
        <g fill="none" stroke={wind} strokeLinecap="round">
          {layers.flow && lines.map((l, i) => (
            <path
              key={i}
              d={`M ${l.pts.map((p) => P(p[0], p[1]).join(' ')).join(' L ')}`}
              className="gh-flow"
              strokeWidth={1.4}
              vectorEffect="non-scaling-stroke"
              opacity={Math.min(0.85, 0.25 + l.speed)}
              style={{ animationDuration: `${Math.max(0.6, 1.8 - l.speed * 1.2)}s` }}
            />
          ))}
        </g>
        {/* вентиляторы */}
        {h.fans.map((f) => {
          const [cx, cy] = P(f.x, f.y);
          const [tx, ty] = P(f.x + f.dir * 1.3, f.y);
          const [lx, ly] = P(f.x - f.dir * 0.3, f.y - 0.7);
          const [rx, ry] = P(f.x - f.dir * 0.3, f.y + 0.7);
          return (
            <g key={f.id}>
              <circle cx={cx} cy={cy} r={0.75} fill="var(--color-bg)" stroke={fanOn ? wind : 'var(--color-ink-3)'} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
              <path d={`M ${lx} ${ly} L ${tx} ${ty} L ${rx} ${ry} Z`} fill={fanOn ? wind : 'var(--color-ink-3)'} />
            </g>
          );
        })}
        {/* маршрут тележки и участки обработки */}
        {layers.plan && (<>
        <path d={routeD} fill="none" stroke="var(--color-ink-3)" strokeWidth={1} strokeDasharray="0.4 0.6" vectorEffect="non-scaling-stroke" />
        {order.map((s, n) => {
          const [x1, y1] = P(s.x0, s.aisleY);
          const [x2, y2] = P(s.x1, s.aisleY);
          const [bx, by] = P(s.x0 - 1.1, s.aisleY);
          return (
            <g key={s.id}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--color-leaf)" strokeWidth={3.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              <circle cx={bx} cy={by} r={0.95} fill="var(--color-leaf)" />
              <text x={bx} y={by} dy="0.36em" textAnchor="middle" fontSize={1.15} fontWeight={600} fill="var(--color-bg)" className="font-mono">
                {n + 1}
              </text>
            </g>
          );
        })}
        </>)}
        {/* ульи шмелей */}
        {h.hives.map((b) => {
          const [cx, cy] = P(b.x, b.y);
          const hot = layers.flow && (hiveLoad[b.id] ?? 0) > HIVE_ALERT;
          const c = hot ? 'var(--color-rust)' : 'var(--color-pollen)';
          return (
            <g key={b.id}>
              <circle cx={cx} cy={cy} r={HIVE_BUFFER_M} fill={hot ? 'var(--color-rust-soft)' : 'var(--color-pollen-soft)'} stroke={c} strokeWidth={1} strokeDasharray="0.35 0.45" vectorEffect="non-scaling-stroke" />
              {hot && <circle cx={cx} cy={cy} r={HIVE_BUFFER_M} fill="none" stroke={c} strokeWidth={1.5} className="gh-pulse" vectorEffect="non-scaling-stroke" />}
              <rect x={cx - 0.6} y={cy - 0.6} width={1.2} height={1.2} rx={0.25} fill="var(--color-bg)" stroke={c} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
        {/* очаги: фото с телефона */}
        {h.hotspots.map((s) => {
          const [cx, cy] = P(s.x, s.y);
          const r = selected === s.id ? 2.1 : 1.55;
          const [px, py] = s.photo.pos.split(' ').map((v) => parseFloat(v) / 100);
          const iw = 14, ih = 9.33;
          const color = GH_CLASS[s.cls].color;
          return (
            <g
              key={s.id}
              role="button"
              tabIndex={0}
              aria-label={`${GH_CLASS[s.cls].label}, ${s.areaM2} кв. м`}
              onClick={() => onSelect(selected === s.id ? null : s.id)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(selected === s.id ? null : s.id)}
              className="cursor-pointer outline-none [&:focus-visible>circle:last-child]:stroke-[var(--color-wind)]"
            >
              <image href={s.photo.src} x={cx - px * iw} y={cy - py * ih} width={iw} height={ih} clipPath={`url(#gh-clip-${s.id})`} preserveAspectRatio="xMidYMid slice" style={{ filter: 'saturate(0.8) brightness(0.78)' }} />
              <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={selected === s.id ? 3 : 2} vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
