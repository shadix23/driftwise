import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { DriftParams, Plan, Pt, Scene, VisionResult, Zone } from '../engine/types';
import { L } from '../engine/vision';
import { spawn, step, turbulence, windTo, mulberry32, type Particle, type Turb } from '../engine/drift';
import { hiveBufferM, PROT } from '../engine/optimize';
import { rgba, themeRgb } from '../lib/theme';
import type { WeedMask } from '../engine/nn/index.ts';
import { Hint } from './ui';

export type Mode = 'blanket' | 'smart';
export type Stage = 'pick' | 'scan' | 'vision' | 'drift' | 'plan';

type Props = {
  scene: Scene;
  vision: VisionResult | null;
  stage: Stage;
  zones: Zone[];
  plan: Plan | null;
  blanketMask: Uint8Array | null;
  mode: Mode;
  drift: DriftParams;
  spotR: number;
  addingHive: boolean;
  onAddHive: (p: Pt) => void;
  showMask: boolean;
  /** маска обученного сегментатора сорняков (кадр до 384 px, растягивается без сглаживания) */
  nnMask?: WeedMask | null;
};

type RGBA = [number, number, number, number];
// цвета маски и рамок берутся из CSS-переменных (index.css)
function maskColors(): Record<number, RGBA> {
  const t = (n: string, a: number) => [...themeRgb(n), a] as RGBA;
  return {
    [L.soil]: [0, 0, 0, 0],
    // «Ночная смена»: культура без заливки, очаги ледяным, сорняки и вода серо-синим; зелёный и коралл только у препарата
    [L.veg]: [0, 0, 0, 0],
    // заливка очагов 9%: вместе с контуром слой маски в среднем не плотнее 18% над пятном (замер по альфе канваса),
    // под маской видно само бурое пятно на снимке, граница идёт контуром 1,5 px
    [L.rust]: t('--color-ink', 23),
    [L.necrosis]: t('--color-necrosis', 23),
    [L.mildew]: t('--color-mildew', 23),
    // сорняки без заливки: штриховка и контур (отличаются от очагов рисунком, а не только цветом)
    [L.weed]: [0, 0, 0, 0],
    [L.flower]: t('--color-pollen', 23),
    [L.water]: t('--color-water', 60),
  };
}
// очаги белым контуром, сорняки серым: цвет детекции не спорит с «в цель / мимо»
const CLS_COLOR: Record<string, string> = { rust: 'var(--color-ink)', necrosis: 'var(--color-ink)', mildew: 'var(--color-ink)', weed: 'var(--color-weed)' };

const VW = 1000;

export default function MapStage(p: Props) {
  const { scene, vision, stage, zones, plan, mode } = p;
  const VH = (VW * scene.heightM) / scene.widthM;
  const wrapRef = useRef<HTMLDivElement>(null);
  const maskRef = useRef<HTMLCanvasElement>(null);
  const heatRef = useRef<HTMLCanvasElement>(null);
  const partRef = useRef<HTMLCanvasElement>(null);
  const windRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hoverPt, setHoverPt] = useState<number | null>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // маска сегментации: лёгкая заливка, сорняки штриховкой, граница очагов и сорняков контуром 1,5 px
  useEffect(() => {
    const c = maskRef.current;
    if (!c || !vision || !size.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = (c.width = Math.round(size.w * dpr));
    const H = (c.height = Math.round(size.h * dpr));
    const ctx = c.getContext('2d')!;
    const { w, h, labels } = vision;
    const MASK = maskColors();
    const fill = document.createElement('canvas');
    fill.width = w;
    fill.height = h;
    const fg = fill.getContext('2d')!;
    const im = fg.createImageData(w, h);
    const weedIm = fg.createImageData(w, h);
    const grp = new Uint8Array(w * h);
    for (let i = 0; i < labels.length; i++) {
      const lb = labels[i];
      const col = MASK[lb];
      im.data[i * 4] = col[0];
      im.data[i * 4 + 1] = col[1];
      im.data[i * 4 + 2] = col[2];
      im.data[i * 4 + 3] = col[3];
      if (lb === L.rust || lb === L.necrosis || lb === L.mildew) grp[i] = 1;
      else if (lb === L.weed) {
        grp[i] = 2;
        weedIm.data[i * 4 + 3] = 255;
      }
    }
    fg.putImageData(im, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(fill, 0, 0, W, H);
    // штриховка сорняков: маска сорняков в экранном разрешении, линии под 45° только внутри неё
    fg.putImageData(weedIm, 0, 0);
    const hatch = document.createElement('canvas');
    hatch.width = W;
    hatch.height = H;
    const hg = hatch.getContext('2d')!;
    hg.imageSmoothingEnabled = false;
    hg.drawImage(fill, 0, 0, W, H);
    hg.globalCompositeOperation = 'source-in';
    hg.strokeStyle = rgba(themeRgb('--color-weed'), 0.55);
    hg.lineWidth = 1 * dpr;
    hg.beginPath();
    const step = 6 * dpr;
    for (let x = -H; x < W; x += step) {
      hg.moveTo(x, H);
      hg.lineTo(x + H, 0);
    }
    hg.stroke();
    ctx.drawImage(hatch, 0, 0);
    // контур: грани пикселей, где очаг (или сорняк) граничит с чем-то другим
    const sx = W / w;
    const sy = H / h;
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : grp[y * w + x]);
    for (const g of [2, 1]) {
      ctx.beginPath();
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          if (grp[y * w + x] !== g) continue;
          const X0 = x * sx, X1 = (x + 1) * sx, Y0 = y * sy, Y1 = (y + 1) * sy;
          if (at(x - 1, y) !== g) (ctx.moveTo(X0, Y0), ctx.lineTo(X0, Y1));
          if (at(x + 1, y) !== g) (ctx.moveTo(X1, Y0), ctx.lineTo(X1, Y1));
          if (at(x, y - 1) !== g) (ctx.moveTo(X0, Y0), ctx.lineTo(X1, Y0));
          if (at(x, y + 1) !== g) (ctx.moveTo(X0, Y1), ctx.lineTo(X1, Y1));
        }
      ctx.strokeStyle = rgba(themeRgb(g === 1 ? '--color-ink' : '--color-weed'), g === 1 ? 0.7 : 0.65);
      ctx.lineWidth = 1.5 * dpr;
      ctx.stroke();
    }
  }, [vision, size.w, size.h]);

  // слой «Сорняки (нейросеть)»: ледяная заливка поверх снимка
  const nnRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = nnRef.current;
    const m = p.nnMask;
    if (!c || !m) return;
    c.width = m.width;
    c.height = m.height;
    const ctx = c.getContext('2d')!;
    const im = ctx.createImageData(m.width, m.height);
    const col = themeRgb('--color-wind');
    for (let i = 0; i < m.mask.length; i++) {
      if (!m.mask[i]) continue;
      im.data[i * 4] = col[0];
      im.data[i * 4 + 1] = col[1];
      im.data[i * 4 + 2] = col[2];
      im.data[i * 4 + 3] = 150;
    }
    ctx.putImageData(im, 0, 0);
  }, [p.nnMask]);

  const showDrift = stage === 'drift' || stage === 'plan';
  // точки маршрута по порядку облёта. Только существующие точки: после горячей перезагрузки модуля движка
  // или пересчёта плана индекс маршрута мог указывать мимо массива точек (ошибка «reading 'col'» в цикле частиц)
  const routePts = useMemo(() => (plan ? plan.route.map((i) => plan.points[i]).filter((q): q is NonNullable<typeof q> => !!q && Number.isFinite(q.col) && Number.isFinite(q.row)) : []), [plan]);
  const dep = plan ? (mode === 'smart' ? plan.depSmart : plan.depBlanket) : null;

  // карта осевшего препарата: облако красится исходом. Осело на очаге - зелёная заливка («в цель»),
  // ушло мимо - коралловая штриховка поверх слабой заливки (зелёный и коралл различаются не только цветом).
  // Сплошная обработка вся коралловая, план DriftWise зелёный с коротким коралловым хвостом.
  useEffect(() => {
    const c = heatRef.current;
    if (!c || !vision || !size.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = (c.width = Math.round(size.w * dpr));
    const H = (c.height = Math.round(size.h * dpr));
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);
    if (!dep || !showDrift) return;
    const { cols, rows } = vision.grid;
    let mx = 0;
    for (let k = 0; k < dep.length; k++) mx = Math.max(mx, dep[k]);
    const ref = Math.max(mx, 0.6);
    const tgt = mode === 'smart' && plan ? plan.targetMask : null;
    const small = (hit: boolean) => {
      const cv = document.createElement('canvas');
      cv.width = cols;
      cv.height = rows;
      const g = cv.getContext('2d')!;
      const im = g.createImageData(cols, rows);
      const rgb = themeRgb(hit ? '--color-leaf' : '--color-plume');
      for (let k = 0; k < dep.length; k++) {
        if (!!(tgt && tgt[k]) !== hit) continue;
        const a = Math.sqrt(Math.min(1, dep[k] / ref));
        im.data[k * 4] = rgb[0];
        im.data[k * 4 + 1] = rgb[1];
        im.data[k * 4 + 2] = rgb[2];
        im.data[k * 4 + 3] = Math.round(a * 255);
      }
      g.putImageData(im, 0, 0);
      return cv;
    };
    const blur = `blur(${Math.round(6 * dpr)}px)`;
    // мимо: слабая заливка
    const miss = small(false);
    // сплошная покрывает всё поле: тише, чтобы снимок оставался читаемым
    const loud = mode === 'smart';
    ctx.filter = blur;
    ctx.globalAlpha = loud ? 0.3 : 0.16;
    ctx.drawImage(miss, 0, 0, W, H);
    // мимо: штриховка 45°, вырезанная по форме облака
    const hatch = document.createElement('canvas');
    hatch.width = W;
    hatch.height = H;
    const hg = hatch.getContext('2d')!;
    hg.filter = blur;
    hg.drawImage(miss, 0, 0, W, H);
    hg.filter = 'none';
    hg.globalCompositeOperation = 'source-in';
    hg.strokeStyle = rgba(themeRgb('--color-plume'), 1);
    hg.lineWidth = 1.6 * dpr;
    const gap = 8 * dpr;
    hg.beginPath();
    for (let x = -H; x < W; x += gap) {
      hg.moveTo(x, H);
      hg.lineTo(x + H, 0);
    }
    hg.stroke();
    ctx.filter = 'none';
    ctx.globalAlpha = loud ? 0.9 : 0.5;
    ctx.drawImage(hatch, 0, 0);
    // в цель: сплошная заливка
    if (tgt) {
      ctx.filter = blur;
      ctx.globalAlpha = 0.75;
      ctx.drawImage(small(true), 0, 0, W, H);
    }
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
  }, [dep, mode, vision, showDrift, plan, size]);

  // живые частицы облака
  useEffect(() => {
    const c = partRef.current;
    if (!c || !vision || !showDrift || !size.w || reduce) {
      if (c) c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
      return;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(size.w * dpr);
    c.height = Math.round(size.h * dpr);
    const ctx = c.getContext('2d')!;
    const pxPerM = (size.w * dpr) / scene.widthM;
    const T: Turb = turbulence(p.drift);
    const { tx, ty } = windTo(p.drift.windDir);
    const rnd = mulberry32(11);
    const { cols, rows, cellM } = vision.grid;
    type P = Particle & { ox: number; oy: number };
    const parts: P[] = [];
    // шлейф: мягкие пятна, цвет по исходу. Над очагом зелёные («в цель»), остальное коралловое («мимо»)
    const ink = themeRgb('--color-ink');
    const night = themeRgb('--color-night');
    const sr = Math.round(14 * dpr);
    const mkSprite = (col: [number, number, number]) => {
      const sp = document.createElement('canvas');
      sp.width = sp.height = sr * 2;
      const sg = sp.getContext('2d')!;
      const grad = sg.createRadialGradient(sr, sr, 0, sr, sr, sr);
      grad.addColorStop(0, rgba(col, 0.42));
      grad.addColorStop(0.4, rgba(col, 0.18));
      grad.addColorStop(1, rgba(col, 0));
      sg.fillStyle = grad;
      sg.fillRect(0, 0, sr * 2, sr * 2);
      return sp;
    };
    const spriteMiss = mkSprite(themeRgb('--color-plume'));
    const spriteHit = mkSprite(themeRgb('--color-leaf'));
    const tgt = mode === 'smart' && plan ? plan.targetMask : null;
    const speed = 2.2;

    // источники выпуска
    const blanketCells: number[] = [];
    if (p.blanketMask) p.blanketMask.forEach((v, k) => v && blanketCells.push(k));
    blanketCells.sort((a, b) => {
      const ra = Math.floor(a / cols);
      const rb = Math.floor(b / cols);
      if (ra !== rb) return ra - rb;
      return ra % 2 ? (b % cols) - (a % cols) : (a % cols) - (b % cols);
    });
    const route = mode === 'smart' ? routePts : [];
    let tSim = 0;
    let raf = 0;
    let last = performance.now();
    let drone = { x: 0, y: 0 };

    const emit = (cx: number, cy: number, n: number, r: number) => {
      for (let i = 0; i < n && parts.length < 2200; i++) {
        const pt = spawn(rnd, T, p.drift.droplet, r, p.drift.evap) as P;
        pt.ox = cx;
        pt.oy = cy;
        parts.push(pt);
      }
    };

    const frame = (now: number) => {
      const dtReal = Math.min(0.05, (now - last) / 1000);
      last = now;
      const dt = dtReal * speed;
      tSim += dt;
      if (mode === 'blanket' && blanketCells.length) {
        const per = 9 / blanketCells.length;
        const idx = Math.floor((tSim / per) % blanketCells.length);
        for (let j = 0; j < 3; j++) {
          const k = blanketCells[(idx + j * 7) % blanketCells.length];
          const cx = ((k % cols) + 0.5) * cellM;
          const cy = (Math.floor(k / cols) + 0.5) * cellM;
          emit(cx, cy, 3, cellM * 0.8);
          drone = { x: cx, y: cy };
        }
      } else if (route.length) {
        const hover = 0.9;
        const fly = 0.7;
        const cyc = route.length * (hover + fly) + 1.5;
        const tt = tSim % cyc;
        const i = Math.min(route.length - 1, Math.floor(tt / (hover + fly)));
        const local = tt - i * (hover + fly);
        const a = route[i];
        if (!a) {
          raf = requestAnimationFrame(frame);
          return;
        }
        const ax = (a.col + 0.5) * cellM;
        const ay = (a.row + 0.5) * cellM;
        if (local < hover && tt < route.length * (hover + fly)) {
          drone = { x: ax, y: ay };
          emit(ax, ay, 6, p.spotR);
        } else if (route[i + 1]) {
          const b = route[i + 1];
          const f = Math.min(1, (local - hover) / fly);
          const e = f * f * (3 - 2 * f);
          drone = { x: ax + ((b.col + 0.5) * cellM - ax) * e, y: ay + ((b.row + 0.5) * cellM - ay) * e };
        }
      }
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.globalCompositeOperation = 'source-over';
      for (let i = parts.length - 1; i >= 0; i--) {
        const pt = parts[i];
        step(pt, T, Math.min(0.08, dt), rnd);
        if (pt.z <= 0 || pt.x > 450 || pt.t > 60) {
          parts[i] = parts[parts.length - 1];
          parts.pop();
          continue;
        }
        const wx = pt.ox + pt.x * tx - pt.y * ty;
        const wy = pt.oy + pt.x * ty + pt.y * tx;
        const sx = wx * pxPerM;
        const sy = wy * pxPerM;
        const zr = Math.min(1, pt.z / Math.max(0.5, T.H));
        const rr = (4 + 7 * (1 - zr)) * dpr;
        ctx.globalAlpha = 0.55 + 0.45 * zr;
        const gc = Math.floor(wx / cellM), gr = Math.floor(wy / cellM);
        const hit = !!tgt && gc >= 0 && gr >= 0 && gc < cols && gr < rows && tgt[gr * cols + gc] === 1;
        ctx.drawImage(hit ? spriteHit : spriteMiss, sx - rr, sy - rr, rr * 2, rr * 2);
      }
      ctx.globalAlpha = 1;
      // аппарат
      ctx.fillStyle = rgba(ink, 0.95);
      ctx.strokeStyle = rgba(night, 0.9);
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.arc(drone.x * pxPerM, drone.y * pxPerM, 5 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [vision, showDrift, size, mode, routePts, p.drift, p.blanketMask, scene, p.spotR, reduce, plan]);

  // линии тока ветра: плавные кривые поля поперёк снимка, по ним бегут светлые «кометы»
  const scanningWind = stage === 'scan';
  useEffect(() => {
    const c = windRef.current;
    if (!c || !size.w || scanningWind) {
      if (c) c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
      return;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(size.w * dpr);
    c.height = Math.round(size.h * dpr);
    const ctx = c.getContext('2d')!;
    const W = c.width;
    const H = c.height;
    const { tx, ty } = windTo(p.drift.windDir);
    const base = Math.atan2(ty, tx);
    const ang = (x: number, y: number) => base + 0.26 * Math.sin(x / (W * 0.21) + y / (H * 0.9) + 0.7) + 0.12 * Math.sin(y / (H * 0.17) - x / (W * 0.45));
    const D = Math.hypot(W, H);
    const nx = -ty;
    const ny = tx;
    const gap = Math.max(30 * dpr, D / 18);
    const stepL = 5 * dpr;
    const m = 30 * dpr;
    const rnd = mulberry32(7);
    const lines: { path: Path2D; len: number; phase: number }[] = [];
    for (let v = -D / 2 - gap; v <= D / 2 + gap; v += gap) {
      const vv = v + (rnd() - 0.5) * gap * 0.45;
      let x = W / 2 - tx * D * 0.7 + nx * vv;
      let y = H / 2 - ty * D * 0.7 + ny * vv;
      const path = new Path2D();
      let n = 0;
      for (let i = 0; i < (D * 1.5) / stepL; i++) {
        const a = ang(x, y);
        x += Math.cos(a) * stepL;
        y += Math.sin(a) * stepL;
        const inside = x > -m && y > -m && x < W + m && y < H + m;
        if (inside) {
          if (n === 0) path.moveTo(x, y);
          else path.lineTo(x, y);
          n++;
        } else if (n) break;
      }
      if (n > 10) lines.push({ path, len: n * stepL, phase: rnd() * 400 * dpr });
    }
    const wc = themeRgb('--color-wind');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const drawBase = (a: number) => {
      ctx.setLineDash([]);
      ctx.strokeStyle = rgba(wc, a);
      ctx.lineWidth = 1 * dpr;
      for (const l of lines) ctx.stroke(l.path);
    };
    if (reduce) {
      ctx.clearRect(0, 0, W, H);
      drawBase(0.42);
      return;
    }
    const sp = Math.max(0.3, p.drift.wind);
    const vis = Math.min(240 * dpr, Math.max(24 * dpr, (W / scene.widthM) * sp * 7));
    const period = 300 * dpr;
    const passes = [
      { L: 140 * dpr, a: 0.14, w: 1.2 },
      { L: 70 * dpr, a: 0.28, w: 1.5 },
      { L: 24 * dpr, a: 0.7, w: 1.8 },
    ];
    let raf = 0;
    const t0 = performance.now();
    const frame = (now: number) => {
      const s0 = ((now - t0) / 1000) * vis;
      ctx.clearRect(0, 0, W, H);
      drawBase(0.14);
      for (const ps of passes) {
        ctx.setLineDash([ps.L, period - ps.L]);
        ctx.strokeStyle = rgba(wc, ps.a);
        ctx.lineWidth = ps.w * dpr;
        for (const l of lines) {
          // головы всех проходов совпадают: хвост тусклее и длиннее
          ctx.lineDashOffset = -(s0 + l.phase) + ps.L;
          ctx.stroke(l.path);
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [size, reduce, scanningWind, p.drift.windDir, p.drift.wind, scene.widthM, scene.id]);

  const buf = plan?.hiveBufferM ?? hiveBufferM(scene);
  const hiveRisk = useMemo(() => {
    const out: Record<string, number> = {};
    if (!vision || !dep || !showDrift) return out;
    const { cols, rows } = vision.grid;
    for (const z of zones) {
      if (z.kind !== 'hive' || !z.center) continue;
      let s = 0;
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const dx = ((c + 0.5) / cols - z.center.x) * scene.widthM;
          const dy = ((r + 0.5) / rows - z.center.y) * scene.heightM;
          if (Math.hypot(dx, dy) < buf) s += dep[r * cols + c];
        }
      out[z.id] = s;
    }
    return out;
  }, [vision, dep, zones, showDrift, buf, scene]);

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!p.addingHive) return;
    const r = e.currentTarget.getBoundingClientRect();
    p.onAddHive({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };

  const scaleM = scene.widthM >= 300 ? 100 : scene.widthM >= 100 ? 50 : 10;
  const autoFlowerCells = useMemo(() => {
    if (!plan && !vision) return [] as number[];
    const prot = plan?.protectedMask;
    if (!prot || !vision) return [];
    const out: number[] = [];
    prot.forEach((v, k) => v === PROT.flower && out.push(k));
    return out;
  }, [plan, vision]);
  const scanning = stage === 'scan';
  const shiftTag = (() => {
    if (!plan || mode !== 'smart' || stage !== 'plan' || !vision || !plan.shift || plan.shift.meters < 2 || !vision.detections[0] || (size.w > 0 && size.w < 600)) return null;
    const d0 = [...vision.detections].sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)[0];
    const fx = d0.box.x + d0.box.w / 2;
    const fy = d0.box.y + d0.box.h / 2;
    const tx = fx - plan.shift.dx / scene.widthM;
    const ty = fy - plan.shift.dy / scene.heightM;
    const drawS = reduce ? 0 : Math.min(2.2, Math.max(0.9, routePts.length * 0.14));
    return {
      x: Math.min(80, Math.max(20, tx * 100)),
      y: Math.min(94, Math.max(6, ty * 100)),
      above: ty < fy,
      angle: (Math.atan2(-plan.shift.dy, -plan.shift.dx) * 180) / Math.PI,
      m: Math.round(plan.shift.meters),
      delay: 0.4 + drawS,
    };
  })();

  return (
    // рамка на всю колонку: на lg высота до низа экрана,
    // снимок со всеми слоями лежит во внутреннем «мире» с родной пропорцией и обрезается сверху и снизу поровну
    <div
      className={`relative w-full overflow-hidden rounded-[24px] bg-night select-none lg:h-full ${p.addingHive ? 'cursor-crosshair' : ''}`}
      style={{ aspectRatio: `${scene.widthM} / ${scene.heightM}` }}
    >
    {/* на широком экране рамка выше снимка: поля сверху и снизу заполняет тот же снимок, размытый и притушенный */}
    {scene.image && <img src={scene.image} alt="" aria-hidden draggable={false} className="pointer-events-none absolute inset-0 hidden h-full w-full scale-110 object-cover lg:block" style={{ filter: 'blur(22px) saturate(0.35) brightness(0.42)' }} />}
    <div
      ref={wrapRef}
      onClick={onClick}
      className="absolute inset-x-0 top-1/2 -translate-y-1/2"
      style={{ aspectRatio: `${scene.widthM} / ${scene.heightM}` }}
    >
      {scene.image && (
        <img
          src={scene.image}
          alt={`Снимок: ${scene.title}`}
          className="absolute inset-0 h-full w-full object-cover transition-[filter] duration-700"
          style={{ filter: stage === 'pick' ? 'saturate(0.8)' : 'saturate(0.4) brightness(0.82) contrast(1.05)' }}
          draggable={false}
        />
      )}
      {/* ночная вуаль: снимок приглушён синим тоном до 30%, слои в цель и мимо читаются на траве */}
      <div className="absolute inset-0" style={{ background: 'var(--color-veil)' }} />
      <motion.div
        className="absolute inset-0 bg-night"
        initial={false}
        animate={{ opacity: showDrift ? 0.12 : 0 }}
        transition={{ duration: 0.6 }}
      />
      {/* маска: проявляется сканом слева направо */}
      {vision && (
        <motion.canvas
          ref={maskRef}
          className="absolute inset-0 h-full w-full"
          style={{ imageRendering: 'auto' }}
          initial={{ clipPath: 'inset(0 100% 0 0)' }}
          animate={{ clipPath: 'inset(0 0% 0 0)', opacity: p.showMask && !p.nnMask ? (showDrift ? 0.45 : 1) : 0 }}
          transition={{ clipPath: { duration: reduce ? 0 : 1.1, ease: [0.65, 0, 0.35, 1] }, opacity: { duration: 0.4 } }}
        />
      )}
      {p.nnMask && <canvas ref={nnRef} className="absolute inset-0 h-full w-full" style={{ imageRendering: 'pixelated', opacity: showDrift ? 0.5 : 1 }} aria-label={`Сорняки по нейросети: ${Math.round(p.nnMask.weedShare * 100)}% кадра`} role="img" />}
      <canvas ref={heatRef} className="absolute inset-0 h-full w-full transition-opacity duration-500" style={{ opacity: showDrift ? 1 : 0 }} />
      <canvas ref={windRef} className="absolute inset-0 h-full w-full" />
      <canvas ref={partRef} className="absolute inset-0 h-full w-full" />

      <AnimatePresence>
        {scanning && (
          <motion.div
            key="scan"
            className="absolute inset-y-0 w-[2px] bg-ink"
            initial={{ left: '0%', opacity: 1 }}
            animate={{ left: '100%' }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.1, ease: [0.65, 0, 0.35, 1] }}
          />
        )}
      </AnimatePresence>

      <svg viewBox={`0 0 ${VW} ${VH}`} className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
        <defs>
          <pattern id="hatch-w" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="var(--color-water)" strokeWidth="2" opacity=".55" />
          </pattern>
          <pattern id="hatch-f" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <line x1="0" y1="0" x2="0" y2="9" stroke="var(--color-pollen)" strokeWidth="2" opacity=".6" />
          </pattern>
          <pattern id="hatch-h" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="var(--color-ink-2)" strokeWidth="2" opacity=".55" />
          </pattern>
          <marker id="arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill="var(--color-ink)" />
          </marker>
        </defs>

        {/* автонайденные цветущие клетки */}
        {vision && stage !== 'scan' && autoFlowerCells.length > 0 && (
          <g opacity={0.9}>
            {autoFlowerCells.map((k) => {
              const { cols, rows } = vision.grid;
              return <rect key={k} x={((k % cols) / cols) * VW} y={(Math.floor(k / cols) / rows) * VH} width={VW / cols + 0.5} height={VH / rows + 0.5} fill="url(#hatch-f)" />;
            })}
          </g>
        )}

        {/* зоны */}
        {stage !== 'pick' &&
          zones.map((z) => {
            if (z.poly) {
              const d = z.poly.map((q, i) => `${i ? 'L' : 'M'}${q.x * VW} ${q.y * VH}`).join(' ') + 'Z';
              const fill = z.kind === 'water' ? 'url(#hatch-w)' : z.kind === 'flower' ? 'url(#hatch-f)' : 'url(#hatch-h)';
              const stroke = z.kind === 'water' ? 'var(--color-water)' : z.kind === 'flower' ? 'var(--color-pollen)' : 'var(--color-ink-2)';
              return (
                <motion.path key={z.id} d={d} fill={fill} stroke={stroke} strokeWidth={2} strokeDasharray="6 5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }} vectorEffect="non-scaling-stroke" />
              );
            }
            return null;
          })}
        {/* ульи: мёд, пунктирный буфер; если облако дотягивается, контур становится красным */}
        {zones.map((z, i) => {
            if (z.kind !== 'hive' || !z.center) return null;
            const cx = z.center.x * VW;
            const cy = z.center.y * VH;
            const rr = (buf / scene.widthM) * VW;
            const risk = hiveRisk[z.id] ?? 0;
            const hot = showDrift && risk > 0.05;
            const unit = size.w ? VW / size.w : 1;
            return (
              <motion.g key={z.id} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.3 + i * 0.05, type: 'spring', stiffness: 260, damping: 22 }} style={{ transformOrigin: `${cx}px ${cy}px` }}>
                <circle cx={cx} cy={cy} r={rr} fill={hot ? 'var(--color-rust)' : 'none'} fillOpacity={0.06} stroke={hot ? 'var(--color-rust)' : 'var(--color-pollen)'} strokeOpacity={hot ? 0.75 : 0.32} strokeWidth={1.2} strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
                {hot && <circle cx={cx} cy={cy} r={16 * unit} fill="none" stroke="var(--color-rust)" strokeWidth={2} className="pulse-ring" vectorEffect="non-scaling-stroke" />}
                {/* улей: белый шестиугольник-контур со значком соты, без заливки цветом */}
                <path d={hex(cx, cy, 8.5 * unit)} fill="var(--color-night)" fillOpacity={0.82} stroke={hot ? 'var(--color-rust)' : 'var(--color-ink)'} strokeOpacity={0.9} strokeWidth={1.3} vectorEffect="non-scaling-stroke" />
                <path d={hex(cx, cy - 1.6 * unit, 2 * unit)} fill="none" stroke="var(--color-ink)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                <path d={hex(cx - 1.75 * unit, cy + 1.4 * unit, 2 * unit)} fill="none" stroke="var(--color-ink)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                <path d={hex(cx + 1.75 * unit, cy + 1.4 * unit, 2 * unit)} fill="none" stroke="var(--color-ink)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              </motion.g>
            );
          })}

        {/* детекции */}
        {vision &&
          stage !== 'scan' &&
          vision.detections.map((d, i) => {
            const x = d.box.x * VW;
            const y = d.box.y * VH;
            const w = d.box.w * VW;
            const h = d.box.h * VH;
            const col = CLS_COLOR[d.cls] ?? 'var(--color-ink)';
            const k = Math.min(14, w / 3, h / 3);
            const lu = size.w ? VW / size.w : 1; // подпись в экранных пикселях: 13 px на любой ширине
            return (
              <motion.g key={d.id} initial={{ opacity: 0, scale: 1.15 }} animate={{ opacity: showDrift ? 0.55 : 1, scale: 1 }} transition={{ delay: 0.15 + i * 0.06, duration: 0.35, ease: [0.16, 1, 0.3, 1] }} style={{ transformOrigin: `${x + w / 2}px ${y + h / 2}px` }}>
                <rect x={x} y={y} width={w} height={h} fill="none" stroke={col} strokeOpacity={0.35} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                <path d={`M${x} ${y + k}V${y}H${x + k} M${x + w - k} ${y}H${x + w}V${y + k} M${x + w} ${y + h - k}V${y + h}H${x + w - k} M${x + k} ${y + h}H${x}V${y + h - k}`} fill="none" stroke={col} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
                {!showDrift && (
                  <g transform={`translate(${x} ${Math.max(0, y - 22 * lu)})`}>
                    <rect width={(d.id.length * 9 + 10) * lu} height={18 * lu} rx={4 * lu} fill="var(--color-night)" opacity={0.86} />
                    <text x={6 * lu} y={13 * lu} fontSize={13 * lu} fontFamily="JetBrains Mono" fill={col}>{d.id}</text>
                  </g>
                )}
              </motion.g>
            );
          })}

        {/* предписание */}
        {plan && mode === 'smart' && stage === 'plan' && vision && (() => {
          // маршрут дрона прорисовывается от первой точки к последней, точки загораются, когда линия до них дошла
          const pts = routePts.map((pt) => [((pt.col + 0.5) / vision.grid.cols) * VW, ((pt.row + 0.5) / vision.grid.rows) * VH]);
          const cum = [0];
          for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
          const total = cum[cum.length - 1] || 1;
          const drawS = reduce ? 0 : Math.min(2.2, Math.max(0.9, pts.length * 0.14));
          const at = (order: number) => (reduce ? 0 : 0.2 + drawS * (cum[order] / total));
          const d = pts.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
          const unit = size.w ? VW / size.w : 1;
          const narrow = size.w > 0 && size.w < 600;
          return (
          <g>
            {pts.length > 1 && (
              <motion.path
                key={`route-${plan.route.join('-')}`}
                d={d}
                fill="none"
                stroke="var(--color-ink)"
                strokeWidth={2 * unit}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0, opacity: 0.95 }}
                animate={{ pathLength: 1, opacity: 0 }}
                transition={{ pathLength: { duration: drawS, delay: 0.2, ease: [0.45, 0, 0.25, 1] }, opacity: { duration: 0.5, delay: 0.2 + drawS + 0.2 } }}
              />
            )}
            <motion.polyline
              points={pts.map(([x, y]) => `${x},${y}`).join(' ')}
              fill="none"
              stroke="var(--color-leaf)"
              strokeOpacity={0.9}
              strokeWidth={2}
              strokeDasharray="5 7"
              className="march"
              vectorEffect="non-scaling-stroke"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: reduce ? 0 : 0.2 + drawS }}
            />
            {routePts.map((pt, order) => {
              const { cols, rows } = vision.grid;
              const sx = ((pt.col + 0.5) / cols) * VW;
              const sy = ((pt.row + 0.5) / rows) * VH;
              const hx = ((pt.hitCol + 0.5) / cols) * VW;
              const hy = ((pt.hitRow + 0.5) / rows) * VH;
              const far = Math.hypot(hx - sx, hy - sy) > 10;
              return (
                <motion.g key={pt.id} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: at(order), type: 'spring', stiffness: 380, damping: 24 }} style={{ transformOrigin: `${sx}px ${sy}px` }}>
                  {far && (!narrow || hoverPt === order) && <line x1={sx} y1={sy} x2={hx} y2={hy} stroke="var(--color-ink)" strokeOpacity={hoverPt === order ? 0.95 : 0.4} strokeWidth={1.1} markerEnd="url(#arrow)" vectorEffect="non-scaling-stroke" />}
                  {/* точки мелкие и без номеров: номер и литры по наведению, иначе 46 кружков с цифрами превращаются в россыпь */}
                  {hoverPt === order && <circle cx={sx} cy={sy} r={9 * unit} fill="none" stroke="var(--color-leaf)" strokeOpacity={0.6} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />}
                  <circle cx={sx} cy={sy} r={(narrow ? 3.5 : 4.5) * unit} fill="var(--color-leaf)" stroke="var(--color-night)" strokeOpacity={0.7} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                  <circle cx={sx} cy={sy} r={10 * unit} fill="transparent" onPointerEnter={() => setHoverPt(order)} onPointerLeave={() => setHoverPt((h) => (h === order ? null : h))} style={{ cursor: 'default' }} />
                </motion.g>
              );
            })}
            {/* вектор сдвига: от крупнейшего очага к месту выпуска, на столько же против ветра, на сколько ветер уносит облако */}
            {plan.shift && plan.shift.meters >= 2 && vision.detections[0] && (() => {
              const d0 = [...vision.detections].sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)[0];
              const fx = (d0.box.x + d0.box.w / 2) * VW;
              const fy = (d0.box.y + d0.box.h / 2) * VH;
              const k = VW / scene.widthM;
              const tx = fx - plan.shift.dx * k;
              const ty = fy - plan.shift.dy * k;
              return (
                <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0 : 0.4 + drawS }}>
                  <line x1={fx} y1={fy} x2={tx} y2={ty} stroke="var(--color-ink)" strokeWidth={2.5} markerEnd="url(#arrow)" vectorEffect="non-scaling-stroke" />
                  <circle cx={fx} cy={fy} r={3.5 * unit} fill="var(--color-ink)" />
                </motion.g>
              );
            })()}
            {plan.untreated.map((u, i) => {
              const { cols, rows } = vision.grid;
              const x = ((u.col + 0.5) / cols) * VW;
              const y = ((u.row + 0.5) / rows) * VH;
              return <path key={i} d={`M${x - 5} ${y - 5}L${x + 5} ${y + 5}M${x + 5} ${y - 5}L${x - 5} ${y + 5}`} stroke="var(--color-ink-3)" strokeWidth={2} vectorEffect="non-scaling-stroke" />;
            })}
          </g>
        );
        })()}
      </svg>

      {/* тег сдвига: Badge outline gluestack со стрелкой по направлению выпуска */}
      {shiftTag && (
        <motion.div
          className="gs-badge pointer-events-none absolute z-10 flex items-center gap-1.5 whitespace-nowrap py-1 pl-1 pr-2.5 text-[13px] font-medium"
          style={{ left: `${shiftTag.x}%`, top: `${shiftTag.y}%`, translateX: '-50%', translateY: shiftTag.above ? '-140%' : '40%' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: reduce ? 0 : shiftTag.delay, duration: 0.3 }}
        >
          <span className="grid size-5 place-items-center rounded-[4px] bg-ink text-bg">
            <svg width="11" height="11" viewBox="-6 -6 12 12" style={{ transform: `rotate(${shiftTag.angle}deg)` }} aria-hidden>
              <path d="M-4 0H4M1 -3L4 0L1 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          выпуск на {shiftTag.m} м против ветра
        </motion.div>
      )}
      {/* точка выпуска под курсором: номер и литры */}
      {hoverPt !== null && vision && routePts[hoverPt] && mode === 'smart' && stage === 'plan' && (
        <div
          className="gs-tip pointer-events-none absolute z-20 whitespace-nowrap px-2.5 py-1 text-[13px] num"
          style={{ left: `${((routePts[hoverPt].col + 0.5) / vision.grid.cols) * 100}%`, top: `${((routePts[hoverPt].row + 0.5) / vision.grid.rows) * 100}%`, transform: 'translate(-50%, calc(-100% - 12px))' }}
        >
          <span className="font-medium text-ink">Точка {hoverPt + 1}</span>
          <span className="ml-2 text-ink-2">{routePts[hoverPt].liters.toFixed(2).replace('.', ',')} л</span>
        </div>
      )}
    </div>
      {/* легенда как «Precipitation» в Weathry: карточка слева сверху, градиентная полоска от «в цель» к «мимо» */}
      <div className="gs-surface absolute left-3 top-3 z-[5] flex items-start gap-2 rounded-[16px] py-2.5 pl-3.5 pr-1.5 text-[12.5px] text-ink-2 max-sm:left-2 max-sm:top-2 max-sm:py-1.5 max-sm:pl-2.5" onClick={(e) => e.stopPropagation()}>
        <span className="grid gap-1.5" aria-hidden>
          <span className="text-[13px] text-ink max-sm:hidden">Куда ляжет препарат</span>
          <i className="block h-[4px] w-[176px] rounded-full max-sm:w-[112px]" style={{ background: 'linear-gradient(90deg, var(--color-leaf), #9FE8C4 38%, #C9CDD3 55%, var(--color-plume))' }} />
          <span className="flex justify-between"><span>в цель</span><span>мимо</span></span>
        </span>
        <Hint label="Легенда карты" side="right">
          <span className="grid gap-1.5 py-0.5">
            <Key c="var(--color-leaf)" t="точки выпуска и маршрут" />
            <Key c="var(--color-leaf)" t="препарат осел на очаге" soft />
            <Key c="var(--color-plume)" t="облако ушло мимо" hatch />
            <Key c="var(--color-wind)" t="ветер" line />
            <Key c="var(--color-pollen)" t={`улей и буфер ${Math.round(buf)} м`} ring />
            <Key c="var(--color-ink)" t="очаг болезни" ring />
            <Key c="var(--color-weed)" t="сорняки" />
            <Key c="var(--color-water)" t="вода" />
            {p.nnMask && <Key c="var(--color-wind)" t="сорняки (нейросеть)" />}
            {p.nnMask && <span className="max-w-[240px] whitespace-normal leading-snug text-ink-2">U-Net, обучена на CoFly-WeedDB; IoU 0,28 на отложенных снимках</span>}
            <span className="mt-1 max-w-[240px] whitespace-normal leading-snug text-ink-2">Буфер {Math.round(buf)} м - зона, куда облако не ложится совсем. Пчёл на поле защищают час обработки и запрет по цветущему.</span>
          </span>
        </Hint>
      </div>
      <div className="gs-surface pointer-events-none absolute right-3 top-3 flex flex-col items-end gap-1 rounded-xl px-2.5 pb-1.5 pt-2 text-[13px] max-sm:right-2 max-sm:top-2" style={{ width: `max(52px, calc(${(scaleM / scene.widthM) * 100}% + 20px))` }}>
        <div className="h-[5px] w-full border-x-2 border-b-2 border-ink/90" />
        <span className="num">{scaleM} м</span>
      </div>
      {p.addingHive && (
        <div className="gs-surface pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit rounded-md px-3 py-1.5 text-[13.5px] font-medium">
          Нажмите на снимок, где стоит улей
        </div>
      )}
    </div>
  );
}

function Key({ c, t, soft, line, ring, hatch }: { c: string; t: string; soft?: boolean; line?: boolean; ring?: boolean; hatch?: boolean }) {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <i className={line ? 'h-[2px] w-3 rounded' : 'size-2.5 rounded-full'} style={ring ? { border: `1.5px solid ${c}` } : hatch ? { background: `repeating-linear-gradient(45deg, ${c} 0 1.5px, transparent 1.5px 4px)`, border: `1px dashed ${c}` } : { background: soft ? `radial-gradient(circle, ${c}, transparent 75%)` : c }} />
      {t}
    </span>
  );
}

function hex(cx: number, cy: number, r: number) {
  return (
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      return `${i ? 'L' : 'M'}${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
    }).join(' ') + 'Z'
  );
}
