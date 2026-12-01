import NumberFlow from '@number-flow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Eye, Hexagon, Layers, Plane, RotateCcw, Upload, Wind } from 'lucide-react';
import MapStage, { type Mode, type Stage } from './components/MapStage';
import WeatherStrip from './components/WeatherStrip';
import WindBar, { type Anemo } from './components/WindBar';
import { exportPlan } from './lib/export';
import { DiagnosisCard, DriftCard, PlanCard, VisionCard } from './components/Panel';
import { SCENES, UPLOAD_SCENE, sceneById } from './engine/scenes';
import { analyze, toImageData } from './engine/vision';
import { simulateKernel } from './engine/drift';
import { beeRisk, optimize, PROT, riskLabel } from './engine/optimize';
import { beeActivity, fetchLive, seedForecast, stabilityAt, windows } from './engine/weather';
import { getDiagnosis } from './lib/vlm';
import type { Diagnosis, Droplet, HourWx, Plan, Pt, Scene, VisionResult, Zone } from './engine/types';

const ORDER = ['sunflower', 'orchard', 'wheat'];

export default function App() {
  const [sceneId, setSceneId] = useState('sunflower');
  const [upload, setUpload] = useState<Scene | null>(null);
  const scene = upload ?? sceneById(sceneId);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [stage, setStage] = useState<Stage>('pick');
  const [vision, setVision] = useState<VisionResult | null>(null);
  const [diag, setDiag] = useState<Diagnosis | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [zones, setZones] = useState<Zone[]>(scene.zones);
  const [mode, setMode] = useState<Mode>('blanket');
  const [hours, setHours] = useState<HourWx[]>(() => seedForecast(scene));
  const [hourIdx, setHourIdx] = useState(20);
  const [live, setLive] = useState(false);
  const [liveState, setLiveState] = useState<'off' | 'loading' | 'on' | 'error'>('off');
  const [manual, setManual] = useState<Partial<Anemo>>({});
  const [showMeasure, setShowMeasure] = useState(false);
  const [releaseH, setReleaseH] = useState(scene.releaseH);
  const [droplet, setDroplet] = useState<Droplet>('fine');
  const [addingHive, setAddingHive] = useState(false);
  const [showMask, setShowMask] = useState(true);
  const reqId = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);

  // смена сцены: сброс состояния
  useEffect(() => {
    const hs = seedForecast(scene);
    setHours(hs);
    const w = windows(hs, scene)[0];
    setHourIdx(w ? w.start : 20);
    setZones(scene.zones);
    setStage('pick');
    setVision(null);
    setDiag(null);
    setMode('blanket');
    setManual({});
    setReleaseH(scene.releaseH);
    setLive(false);
    setLiveState('off');
    setAddingHive(false);
    const im = new Image();
    im.onload = () => setImg(im);
    im.src = scene.image;
    setImg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene.id, scene.image]);

  useEffect(() => {
    if (!live) return;
    const ctrl = new AbortController();
    setLiveState('loading');
    fetchLive(scene.lat, scene.lon, ctrl.signal)
      .then((hs) => {
        setHours(hs);
        const w = windows(hs, scene)[0];
        setHourIdx(w ? w.start : 0);
        setLiveState('on');
      })
      .catch(() => !ctrl.signal.aborted && setLiveState('error'));
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, scene.id]);

  const onLive = (v: boolean) => {
    setLive(v);
    if (!v) {
      const hs = seedForecast(scene);
      setHours(hs);
      const w = windows(hs, scene)[0];
      setHourIdx(w ? w.start : 20);
      setLiveState('off');
    }
  };

  const hour = hours[Math.min(hourIdx, hours.length - 1)];
  const anemo: Anemo = {
    wind: manual.wind ?? hour?.wind ?? 2,
    gust: manual.gust ?? Math.round((hour?.wind ?? 2) * 14) / 10,
    dir: manual.dir ?? hour?.windDir ?? 270,
    temp: manual.temp ?? hour?.temp ?? 20,
    rh: manual.rh ?? hour?.rh ?? 60,
  };
  // сухо и жарко: капли испаряются и мелеют
  const dryness = Math.min(1, Math.max(0, (anemo.temp - 18) / 15)) * Math.min(1, Math.max(0, (70 - anemo.rh) / 50));
  const drift = useMemo(
    () => ({
      wind: anemo.wind,
      windDir: anemo.dir,
      gust: anemo.gust,
      evap: 1 - 0.25 * dryness,
      releaseH,
      droplet,
      stable: scene.windSource === 'ventilation' ? 0.6 : hour ? stabilityAt(hour) : 0.5,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [anemo.wind, anemo.dir, anemo.gust, dryness, hour, releaseH, droplet, scene.windSource],
  );

  const cellM = vision?.grid.cellM ?? scene.widthM / 48;
  const spotR = Math.max(cellM * 1.6, 1.2);
  const kernel = useMemo(() => (vision ? simulateKernel(drift, cellM, spotR) : null), [vision, drift, cellM, spotR]);
  const plan = useMemo(() => (vision && kernel ? optimize(vision, zones, scene, kernel, spotR) : null), [vision, kernel, zones, scene, spotR]);
  const blanketMask = useMemo(() => {
    if (!plan || !vision) return null;
    const m = new Uint8Array(plan.hardMask.length);
    for (let k = 0; k < m.length; k++) m[k] = !plan.hardMask[k] && vision.grid.veg[k] >= 0.3 && plan.protectedMask[k] !== PROT.flower ? 1 : 0;
    return m;
  }, [plan, vision]);

  const activity = hour ? beeActivity({ ...hour, temp: anemo.temp, wind: anemo.wind }, scene.kind) : 0;
  const riskB = plan ? beeRisk(plan.blanket, activity) : 0;
  const riskS = plan ? beeRisk(plan.smart, activity) : 0;
  const riskNow = stage === 'plan' && mode === 'smart' ? riskS : riskB;

  const runAnalyze = useCallback(() => {
    if (!img) return;
    setStage('scan');
    setAddingHive(false);
    const id = ++reqId.current;
    requestAnimationFrame(() => {
      const marked = zones.filter((z) => z.poly && z.kind !== 'hive').map((z) => ({ kind: z.kind as 'flower' | 'water' | 'house', poly: z.poly! }));
      const v = analyze(toImageData(img), scene.profile, { w: scene.widthM, h: scene.heightM }, 48, marked);
      setVision(v);
      setTimeout(() => id === reqId.current && setStage('vision'), 1150);
      setDiag(null);
      setDiagLoading(true);
      getDiagnosis(scene.id, img, v, scene.crop, scene.kind).then((d) => {
        if (id !== reqId.current) return;
        setDiag(d);
        setDiagLoading(false);
      });
    });
  }, [img, scene, zones]);

  const cta = (() => {
    switch (stage) {
      case 'pick':
        return { label: 'Анализировать снимок', icon: <Eye size={18} />, on: runAnalyze, disabled: !img };
      case 'scan':
        return { label: 'Сканирую снимок', icon: <Eye size={18} />, on: () => {}, disabled: true };
      case 'vision':
        return { label: 'Смоделировать сплошную обработку', icon: <Wind size={18} />, on: () => (setStage('drift'), setMode('blanket')), disabled: false };
      case 'drift':
        return { label: 'Построить предписание DriftWise', icon: <Plane size={18} />, on: () => (setStage('plan'), setMode('smart')), disabled: !plan };
      default:
        return mode === 'smart'
          ? { label: 'Показать сплошную обработку', icon: <Wind size={18} />, on: () => setMode('blanket'), disabled: false }
          : { label: 'Показать предписание DriftWise', icon: <Plane size={18} />, on: () => setMode('smart'), disabled: false };
    }
  })();

  const onFile = (f: File | undefined) => {
    if (!f || !f.type.startsWith('image/')) return;
    const url = URL.createObjectURL(f);
    const probe = new Image();
    probe.onload = () => {
      const widthM = 200;
      setUpload({ ...UPLOAD_SCENE, id: `upload-${Date.now()}`, image: url, widthM, heightM: (widthM * probe.naturalHeight) / probe.naturalWidth, title: f.name.slice(0, 28) || 'Ваш снимок' });
    };
    probe.src = url;
  };

  const addHive = (p: Pt) => {
    setZones((z) => [...z, { id: `u-h${Date.now()}`, kind: 'hive', label: 'Улей', center: p }]);
    setAddingHive(false);
  };

  const hiveCount = zones.filter((z) => z.kind === 'hive').length;
  const stageIdx = { pick: 0, scan: 0, vision: 1, drift: 2, plan: 3 }[stage];

  return (
    <div className="mx-auto max-w-[1480px] px-3 pb-28 pt-3 sm:px-5 lg:pb-10">
      {/* шапка */}
      <header className="flex flex-wrap items-center gap-3 pb-3 sm:gap-5">
        <a href="#" className="flex items-center gap-2.5" aria-label="DriftWise">
          <Logo />
          <div className="leading-none">
            <div className="font-display text-[20px] font-semibold tracking-[-0.01em] text-ink">DriftWise</div>
          </div>
        </a>
        <HeroFacts plan={stage === 'plan' ? plan : null} />
        <nav className="order-3 -mx-3 flex w-[calc(100%+1.5rem)] gap-2 overflow-x-auto px-3 scrollbar-none sm:order-none sm:mx-0 sm:ml-auto sm:w-auto sm:px-0" aria-label="Снимки">
          {[...SCENES].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).map((s) => {
            const on = !upload && s.id === sceneId;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setUpload(null);
                  setSceneId(s.id);
                }}
                aria-current={on}
                className={`press focus-ring flex shrink-0 items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-[13px] ${on ? 'border-leaf/60 bg-leaf-soft text-ink' : 'border-line bg-surface text-ink-2 hover:border-line-2'}`}
              >
                <img src={s.image} alt="" className="size-7 rounded-full object-cover" />
                {s.short}
              </button>
            );
          })}
          <button type="button" onClick={() => fileRef.current?.click()} className={`press focus-ring flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] ${upload ? 'border-leaf/60 bg-leaf-soft text-ink' : 'border-dashed border-line-2 bg-transparent text-ink-2 hover:bg-surface'}`}>
            <Upload size={15} /> {upload ? 'Свой снимок' : 'Загрузить фото'}
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        </nav>
      </header>

      <main className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_410px] lg:gap-5">
        <div className="min-w-0 space-y-4">
          {/* карта */}
          <div className="card rounded-[22px] p-2 sm:p-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 pb-2 pt-1 text-ink sm:px-2.5">
              <h1 className="font-display text-[17px] font-semibold sm:text-[19px]">{scene.title}</h1>
              <span className="text-[12.5px] text-ink-3">{scene.place}</span>
              <div className="ml-auto flex items-center gap-1.5">
                {vision && (
                  <button type="button" onClick={() => setShowMask((v) => !v)} aria-pressed={showMask} className={`press focus-ring flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] max-lg:min-h-9 ${showMask ? 'bg-leaf-soft text-leaf' : 'text-ink-3 hover:text-ink'}`}>
                    <Layers size={13} /> Маска
                  </button>
                )}
                {stage !== 'scan' && (
                  <button type="button" onClick={() => setAddingHive((v) => !v)} aria-pressed={addingHive} className={`press focus-ring flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] max-lg:min-h-9 ${addingHive ? 'bg-pollen text-bg' : 'text-ink-3 hover:text-ink'}`}>
                    <Hexagon size={13} /> Улей +
                  </button>
                )}
                <div className="ml-1.5 hidden lg:block">
                  <CtaButton {...cta} compact={false} />
                </div>
              </div>
            </div>
            <MapStage
              scene={scene}
              vision={vision}
              stage={stage}
              zones={zones}
              plan={plan}
              blanketMask={blanketMask}
              mode={mode}
              drift={drift}
              spotR={spotR}
              addingHive={addingHive}
              onAddHive={addHive}
              showMask={showMask}
            />
            {(stage === 'drift' || stage === 'plan') && (
              <div className="mt-2">
                <WindBar
                  value={anemo}
                  fromForecast={Object.keys(manual).length === 0}
                  vent={scene.windSource === 'ventilation'}
                  risk={riskNow}
                  riskText={riskLabel(riskNow)}
                  onChange={(v) => setManual((m) => ({ ...m, ...v }))}
                  onReset={() => setManual({})}
                  showMeasure={showMeasure}
                  onMeasure={setShowMeasure}
                />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 pb-1 pt-2.5 text-[11.5px] text-ink-3 sm:px-2.5">
              <Legend c="#FF5A4E" t="очаг" />
              <Legend c="#9B7BFF" t="сорняки" />
              <Legend c="#FFC83D" t={`ульи ${hiveCount}`} hex />
              <Legend c="#5AA9FF" t="вода" />
              <Legend c="#FF8A3D" t="облако" />
              <Legend c="#34C77B" t="выпуск" />
            </div>
          </div>

          <WeatherStrip
            hours={hours}
            scene={scene}
            selected={hourIdx}
            onSelect={(i) => {
              setHourIdx(i);
              setManual({});
            }}
            live={live}
            liveState={liveState}
            onLive={onLive}
          />
        </div>

        {/* панель шагов */}
        <aside className="min-w-0 space-y-4" aria-label="Шаги анализа">
          <Steps idx={stageIdx} scanning={stage === 'scan'} />
          {vision && stage !== 'scan' && <VisionCard vision={vision} scene={scene} />}
          {vision && stage !== 'scan' && <DiagnosisCard diag={diag} loading={diagLoading} />}
          {(stage === 'drift' || stage === 'plan') && (
            <DriftCard
              scene={scene}
              wind={drift.wind}
              windDir={drift.windDir}
              releaseH={releaseH}
              droplet={droplet}
              kernel={kernel}
              manual={Object.keys(manual).length > 0}
              onH={setReleaseH}
              onDroplet={setDroplet}
              onAuto={() => setManual({})}
            />
          )}
          {plan && (stage === 'drift' || stage === 'plan') && <PlanCard plan={plan} scene={scene} mode={mode} onMode={setMode} stage={stage} riskB={riskB} riskS={riskS} onExport={(k) => exportPlan(k, plan, scene, vision!.grid.cols, drift)} />}
          {stage === 'plan' && (
            <button type="button" onClick={() => setStage('pick')} className="press focus-ring flex w-full items-center justify-center gap-2 rounded-xl py-2 text-[13px] text-ink-3 hover:text-ink">
              <RotateCcw size={14} /> Начать заново
            </button>
          )}
        </aside>
      </main>

      {/* закреплённая кнопка на телефоне */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/92 px-3 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
        <CtaButton {...cta} compact />
      </div>
    </div>
  );
}

// короткий hero в строке шапки: карта остаётся на первом экране
function HeroFacts({ plan }: { plan: Plan | null }) {
  const times = plan && plan.smart.liters > 0 ? plan.blanket.liters / plan.smart.liters : 0;
  return (
    <div className="hidden min-w-0 items-center lg:flex" aria-label="Ключевые цифры">
      <AnimatePresence initial={false}>
        {times > 1 && (
          <motion.div key="live" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2 rounded-full bg-forest py-1 pl-3 pr-3.5 text-forest-ink">
            <span className="font-mono text-[16px] font-medium leading-none">
              в <NumberFlow value={Math.round(times)} /> {raz(Math.round(times))}
            </span>
            <span className="text-[12px] opacity-75">меньше раствора</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const raz = (n: number) => (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'раза' : 'раз');


function CtaButton({ label, icon, on, disabled, compact }: { label: string; icon: React.ReactNode; on: () => void; disabled: boolean; compact: boolean }) {
  return (
    <motion.button
      type="button"
      onClick={on}
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -1 }}
      className={`press focus-ring group flex items-center justify-center gap-2.5 rounded-full bg-forest font-medium text-forest-ink shadow-[0_8px_28px_-6px_rgba(52,199,123,0.45)] hover:brightness-110 disabled:opacity-60 ${compact ? 'h-[52px] w-full text-[15px]' : 'h-11 px-5 text-[14px]'}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={label} className="flex items-center gap-2.5" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}>
          {icon}
          {label}
          {!disabled && <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-0.5" />}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

function Steps({ idx, scanning }: { idx: number; scanning: boolean }) {
  const labels = ['Зрение', 'Диагноз', 'Снос', 'Предписание'];
  return (
    <div className="card flex items-start gap-0 px-2 py-2" aria-label="Прогресс">
      {labels.map((l, i) => {
        const done = i < idx || (i === idx && idx === 3);
        const cur = i === idx && !done;
        return (
          <div key={l} className="relative flex flex-1 flex-col items-center gap-1.5 py-1.5 text-[12px]">
            {i > 0 && <span className={`absolute right-1/2 top-[19px] h-[2px] w-full -translate-x-[13px] rounded ${i <= idx ? 'bg-leaf' : 'bg-line-2'}`} style={{ width: 'calc(100% - 26px)' }} />}
            <motion.span
              animate={{ scale: cur ? 1.15 : 1 }}
              transition={{ type: 'spring', stiffness: 300, damping: 24 }}
              className={`relative grid size-[22px] place-items-center rounded-full font-mono text-[10.5px] ${done ? 'bg-leaf text-bg' : cur ? 'bg-ink text-bg ring-4 ring-leaf/25' : 'border border-line-2 bg-surface text-ink-3'} ${cur && scanning ? 'animate-pulse' : ''}`}
            >
              {done ? '✓' : i + 1}
            </motion.span>
            <span className={`relative ${cur ? 'font-medium text-ink' : done ? 'text-ink-2' : 'text-ink-3'}`}>{l}</span>
          </div>
        );
      })}
    </div>
  );
}

function Legend({ c, t, hex }: { c: string; t: string; hex?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      {hex ? (
        <svg width="11" height="11" viewBox="-6 -6 12 12">
          <path d="M5.2 -3V3L0 6L-5.2 3V-3L0 -6Z" fill={c} />
        </svg>
      ) : (
        <i className="size-2.5 rounded-full" style={{ background: c }} />
      )}
      {t}
    </span>
  );
}

function Logo() {
  return <img src="/brand/logo-180.png" alt="" width={34} height={34} className="size-[34px] rounded-[10px]" aria-hidden />;
}
