import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { DriftParams, Plan, Pt, Scene, VisionResult, Zone } from '../engine/types';
import { L, CLASS_INFO } from '../engine/vision';
import { spawn, step, turbulence, windTo, mulberry32, type Particle, type Turb } from '../engine/drift';
import { hiveBufferM, PROT } from '../engine/optimize';
import { dirName } from '../engine/weather';
import NumberFlow from '@number-flow/react';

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
};

const MASK_RGBA: Record<number, [number, number, number, number]> = {
  [L.soil]: [0, 0, 0, 0],
  [L.veg]: [120, 200, 110, 34],
  [L.rust]: [214, 70, 48, 190],
  [L.necrosis]: [160, 44, 28, 205],
  [L.mildew]: [240, 236, 220, 170],
  [L.weed]: [92, 54, 200, 180],
  [L.flower]: [240, 190, 60, 130],
  [L.water]: [50, 120, 190, 140],
};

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
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // маска сегментации
  useEffect(() => {
    const c = maskRef.current;
    if (!c || !vision) return;
    c.width = vision.w;
    c.height = vision.h;
    const ctx = c.getContext('2d')!;
    const im = ctx.createImageData(vision.w, vision.h);
    for (let i = 0; i < vision.labels.length; i++) {
      const col = MASK_RGBA[vision.labels[i]];
      im.data[i * 4] = col[0];
      im.data[i * 4 + 1] = col[1];
      im.data[i * 4 + 2] = col[2];
      im.data[i * 4 + 3] = col[3];
    }
    ctx.putImageData(im, 0, 0);
  }, [vision]);

  const showDrift = stage === 'drift' || stage === 'plan';
  const dep = plan ? (mode === 'smart' ? plan.depSmart : plan.depBlanket) : null;

  // карта осевшего препарата
  useEffect(() => {
    const c = heatRef.current;
    if (!c || !vision) return;
    const { cols, rows } = vision.grid;
    c.width = cols;
    c.height = rows;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, cols, rows);
    if (!dep || !showDrift) return;
    let mx = 0;
    for (let k = 0; k < dep.length; k++) mx = Math.max(mx, dep[k]);
    const ref = Math.max(mx, 0.6);
    const cap = mode === 'smart' ? 175 : 120;
    const im = ctx.createImageData(cols, rows);
    const rgb = mode === 'smart' ? [19, 170, 150] : [232, 131, 58];
    for (let k = 0; k < dep.length; k++) {
      const a = Math.sqrt(Math.min(1, dep[k] / ref));
      im.data[k * 4] = rgb[0];
      im.data[k * 4 + 1] = rgb[1];
      im.data[k * 4 + 2] = rgb[2];
      im.data[k * 4 + 3] = Math.round(a * cap);
    }
    ctx.putImageData(im, 0, 0);
  }, [dep, mode, vision, showDrift]);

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
    const color = mode === 'smart' ? '25, 190, 168' : '232, 131, 58';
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
    const route = plan && mode === 'smart' ? plan.route.map((i) => plan.points[i]).filter(Boolean) : [];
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
        } else if (i + 1 < route.length) {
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
        ctx.fillStyle = `rgba(${color}, ${0.4 + 0.5 * zr})`;
        ctx.beginPath();
        ctx.arc(sx, sy, (1.6 + 2.2 * zr) * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      // аппарат
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.strokeStyle = 'rgba(17,26,20,0.9)';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.arc(drone.x * pxPerM, drone.y * pxPerM, 5 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [vision, showDrift, size, mode, plan, p.drift, p.blanketMask, scene, p.spotR, reduce]);

  // частицы ветра: тонкие штрихи с длинным следом, цвет по скорости (синий -> лесной)
  useEffect(() => {
    const c = windRef.current;
    if (!c || !vision || !size.w || reduce || stage === 'pick' || stage === 'scan') {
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
    const sp = Math.max(0.3, p.drift.wind);
    const vis = (W / scene.widthM) * sp * 9; // px/с на экране
    const k = Math.min(1, sp / 8);
    const col = `rgba(${Math.round(62 + (47 - 62) * k)}, ${Math.round(124 + (107 - 124) * k)}, ${Math.round(177 + (58 - 177) * k)}, 0.85)`;
    const rnd = mulberry32(5);
    const tr = Array.from({ length: 420 }, () => ({ x: rnd() * W, y: rnd() * H, life: rnd() * 2.5 }));
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,0.07)';
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.1 * dpr;
      ctx.beginPath();
      for (const t of tr) {
        const j = 1 + (rnd() - 0.5) * 0.16;
        const nx = t.x + tx * vis * dt * j;
        const ny = t.y + ty * vis * dt * j;
        ctx.moveTo(t.x, t.y);
        ctx.lineTo(nx, ny);
        t.x = nx;
        t.y = ny;
        t.life -= dt;
        if (t.life <= 0 || nx < 0 || ny < 0 || nx > W || ny > H) {
          t.x = rnd() * W;
          t.y = rnd() * H;
          t.life = 2 + rnd();
        }
      }
      ctx.stroke();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [vision, size, reduce, stage, p.drift.windDir, p.drift.wind, scene.widthM]);

  const buf = hiveBufferM(scene);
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
  const to = windTo(p.drift.windDir);
  const scanning = stage === 'scan';

  return (
    <div
      ref={wrapRef}
      onClick={onClick}
      className={`relative w-full overflow-hidden rounded-[14px] bg-night select-none ${p.addingHive ? 'cursor-crosshair' : ''}`}
      style={{ aspectRatio: `${scene.widthM} / ${scene.heightM}` }}
    >
      {scene.image && (
        <img
          src={scene.image}
          alt={`Снимок: ${scene.title}`}
          className="absolute inset-0 h-full w-full object-cover transition-[filter] duration-700"
          style={{ filter: stage === 'pick' ? 'none' : 'grayscale(0.85) contrast(1.05) brightness(1.04)' }}
          draggable={false}
        />
      )}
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
          animate={{ clipPath: 'inset(0 0% 0 0)', opacity: p.showMask ? (showDrift ? 0.45 : 1) : 0 }}
          transition={{ clipPath: { duration: reduce ? 0 : 1.1, ease: [0.65, 0, 0.35, 1] }, opacity: { duration: 0.4 } }}
        />
      )}
      <canvas ref={heatRef} className="absolute inset-0 h-full w-full transition-opacity duration-500" style={{ filter: 'blur(10px)', opacity: showDrift ? 1 : 0 }} />
      <canvas ref={windRef} className="absolute inset-0 h-full w-full" />
      <canvas ref={partRef} className="absolute inset-0 h-full w-full" />

      <AnimatePresence>
        {scanning && (
          <motion.div
            key="scan"
            className="absolute inset-y-0 w-[3px] bg-pollen shadow-[0_0_24px_6px_rgba(227,170,58,.55)]"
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
            <line x1="0" y1="0" x2="0" y2="8" stroke="#5FA8E0" strokeWidth="2" opacity=".55" />
          </pattern>
          <pattern id="hatch-f" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <line x1="0" y1="0" x2="0" y2="9" stroke="#F2C35B" strokeWidth="2" opacity=".6" />
          </pattern>
          <pattern id="hatch-h" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#E7E2D6" strokeWidth="2" opacity=".55" />
          </pattern>
          <marker id="arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill="#E9FFF9" />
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
              const stroke = z.kind === 'water' ? '#7DBCEB' : z.kind === 'flower' ? '#F2C35B' : '#E7E2D6';
              return (
                <motion.path key={z.id} d={d} fill={fill} stroke={stroke} strokeWidth={2} strokeDasharray="6 5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }} vectorEffect="non-scaling-stroke" />
              );
            }
            return null;
          })}
        {stage !== 'pick' &&
          zones.map((z, i) => {
            if (z.kind !== 'hive' || !z.center) return null;
            const cx = z.center.x * VW;
            const cy = z.center.y * VH;
            const rr = (buf / scene.widthM) * VW;
            const risk = hiveRisk[z.id] ?? 0;
            const hot = showDrift && risk > 0.05;
            return (
              <motion.g key={z.id} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.95 + i * 0.05, type: 'spring', stiffness: 260, damping: 22 }} style={{ transformOrigin: `${cx}px ${cy}px` }}>
                <circle cx={cx} cy={cy} r={rr} fill={hot ? 'rgba(179,38,30,.22)' : 'rgba(242,182,50,.12)'} stroke={hot ? '#FF6B5E' : '#F2C35B'} strokeWidth={1.5} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                {hot && <circle cx={cx} cy={cy} r={14} fill="none" stroke="#FF6B5E" strokeWidth={2} className="pulse-ring" vectorEffect="non-scaling-stroke" />}
                <path d={hex(cx, cy, 8.5)} fill={hot ? '#B3261E' : '#F2B632'} stroke="#111A14" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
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
            const col = CLASS_INFO[d.cls].color;
            const k = Math.min(14, w / 3, h / 3);
            return (
              <motion.g key={d.id} initial={{ opacity: 0, scale: 1.15 }} animate={{ opacity: showDrift ? 0.55 : 1, scale: 1 }} transition={{ delay: 0.15 + i * 0.06, duration: 0.35, ease: [0.16, 1, 0.3, 1] }} style={{ transformOrigin: `${x + w / 2}px ${y + h / 2}px` }}>
                <rect x={x} y={y} width={w} height={h} fill="none" stroke={col} strokeOpacity={0.35} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                <path d={`M${x} ${y + k}V${y}H${x + k} M${x + w - k} ${y}H${x + w}V${y + k} M${x + w} ${y + h - k}V${y + h}H${x + w - k} M${x + k} ${y + h}H${x}V${y + h - k}`} fill="none" stroke={col} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
                {!showDrift && (
                  <g transform={`translate(${x} ${Math.max(0, y - 22)})`}>
                    <rect width={d.id.length * 9 + 46} height={18} rx={4} fill="#111A14" opacity={0.86} />
                    <text x={6} y={13} fontSize={11.5} fontFamily="JetBrains Mono" fill={col}>{d.id}</text>
                    <text x={d.id.length * 9 + 8} y={13} fontSize={11.5} fontFamily="JetBrains Mono" fill="#F3EFE4">{Math.round(d.conf * 100)}%</text>
                  </g>
                )}
              </motion.g>
            );
          })}

        {/* предписание */}
        {plan && mode === 'smart' && stage === 'plan' && vision && (() => {
          // маршрут дрона прорисовывается от первой точки к последней, точки загораются, когда линия до них дошла
          const pts = plan.route.map((i) => [((plan.points[i].col + 0.5) / vision.grid.cols) * VW, ((plan.points[i].row + 0.5) / vision.grid.rows) * VH]);
          const cum = [0];
          for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
          const total = cum[cum.length - 1] || 1;
          const drawS = reduce ? 0 : Math.min(2.2, Math.max(0.9, pts.length * 0.14));
          const at = (order: number) => (reduce ? 0 : 0.2 + drawS * (cum[order] / total));
          const d = pts.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
          const unit = size.w ? VW / size.w : 1;
          return (
          <g>
            {pts.length > 1 && (
              <motion.path
                key={`route-${plan.route.join('-')}`}
                d={d}
                fill="none"
                stroke="#E9FFF9"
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
              stroke="#F3EFE4"
              strokeOpacity={0.75}
              strokeWidth={1.5}
              strokeDasharray="5 7"
              className="march"
              vectorEffect="non-scaling-stroke"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: reduce ? 0 : 0.2 + drawS }}
            />
            {plan.route.map((pi, order) => {
              const pt = plan.points[pi];
              const { cols, rows } = vision.grid;
              const sx = ((pt.col + 0.5) / cols) * VW;
              const sy = ((pt.row + 0.5) / rows) * VH;
              const hx = ((pt.hitCol + 0.5) / cols) * VW;
              const hy = ((pt.hitRow + 0.5) / rows) * VH;
              const far = Math.hypot(hx - sx, hy - sy) > 10;
              return (
                <motion.g key={pt.id} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: at(order), type: 'spring', stiffness: 380, damping: 24 }} style={{ transformOrigin: `${sx}px ${sy}px` }}>
                  {far && <line x1={sx} y1={sy} x2={hx} y2={hy} stroke="#E9FFF9" strokeWidth={1.6} markerEnd="url(#arrow)" vectorEffect="non-scaling-stroke" />}
                  <circle cx={sx} cy={sy} r={9} fill="#13968A" stroke="#E9FFF9" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                  <text x={sx} y={sy + 3.6} fontSize={9.5} textAnchor="middle" fontFamily="JetBrains Mono" fontWeight={500} fill="#fff">{order + 1}</text>
                </motion.g>
              );
            })}
            {plan.untreated.map((u, i) => {
              const { cols, rows } = vision.grid;
              const x = ((u.col + 0.5) / cols) * VW;
              const y = ((u.row + 0.5) / rows) * VH;
              return <path key={i} d={`M${x - 5} ${y - 5}L${x + 5} ${y + 5}M${x + 5} ${y - 5}L${x - 5} ${y + 5}`} stroke="#F2C35B" strokeWidth={2} vectorEffect="non-scaling-stroke" />;
            })}
          </g>
        );
        })()}
      </svg>

      {/* HUD: компас-циферблат ветра */}
      {stage !== 'pick' && (
        <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-2 rounded-[12px] bg-surface/92 p-1.5 pr-3 shadow-[0_8px_24px_rgba(30,42,31,0.18)]">
          <svg width="52" height="52" viewBox="-26 -26 52 52" aria-hidden>
            <circle r="24" fill="#FFFDF7" stroke="#CFC4AB" />
            {Array.from({ length: 24 }, (_, i) => (
              <line key={i} x1="0" y1={-24} x2="0" y2={i % 6 ? -21.5 : -19} stroke="#5E6B5C" strokeWidth={i % 6 ? 0.6 : 1.2} transform={`rotate(${i * 15})`} />
            ))}
            {['С', 'В', 'Ю', 'З'].map((l, i) => (
              <text key={l} x={[0, 13.5, 0, -13.5][i]} y={[-11, 3.5, 17, 3.5][i]} fontSize="7.5" textAnchor="middle" fill="#1E2A1F" fontFamily="Onest" fontWeight={600}>{l}</text>
            ))}
            <motion.g animate={{ rotate: p.drift.windDir + 180 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }}>
              <path d="M0 -17 L4 -6 L1.2 -7 L1.2 13 L-1.2 13 L-1.2 -7 L-4 -6 Z" fill="#3E7CB1" />
            </motion.g>
            <circle r="2.2" fill="#1E2A1F" />
          </svg>
          <div className="leading-tight">
            <div className="font-sans text-[18px] font-semibold text-ink num">
              <NumberFlow value={Math.round(p.drift.wind * 10) / 10} format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} locales="ru-RU" />
              <span className="ml-1 text-[11px] font-normal text-ink-3">м/с</span>
            </div>
            <div className="text-[11px] text-ink-3">{scene.windSource === 'ventilation' ? 'вентиляция' : `с ${dirName(p.drift.windDir)}, ${Math.round(p.drift.windDir)}°`}</div>
          </div>
        </div>
      )}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col gap-1 text-[11px] text-surface">
        <div className="h-[5px] border-x-2 border-b-2 border-surface/90" style={{ width: `${(scaleM / scene.widthM) * 100}%`, minWidth: 28 }} />
        <span className="font-mono drop-shadow">{scaleM} м</span>
      </div>
      {p.addingHive && (
        <div className="pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit rounded-full bg-pollen px-3 py-1.5 text-[12.5px] font-medium text-night shadow-lg">
          Нажмите на снимок, где стоит улей
        </div>
      )}
    </div>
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
