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
            <div className="mt-1 hidden text-[12px] leading-tight text-ink-3 sm:block xl:max-w-[200px]">точечная защита растений без вреда для пчёл</div>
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
                className={`press focus-ring flex shrink-0 items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-[13px] ${on ? 'border-ink bg-night text-surface' : 'border-line bg-surface text-ink-2 hover:border-line-2'}`}
              >
                <img src={s.image} alt="" className="size-7 rounded-full object-cover" />
                {s.short}
              </button>
            );
          })}
          <button type="button" onClick={() => fileRef.current?.click()} className={`press focus-ring flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] ${upload ? 'border-ink bg-night text-surface' : 'border-dashed border-line-2 bg-transparent text-ink-2 hover:bg-surface'}`}>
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
              <span className="hidden text-[12.5px] text-ink-3 md:inline">{scene.crop}</span>
              <div className="ml-auto flex items-center gap-1.5">
                {vision && (
                  <button type="button" onClick={() => setShowMask((v) => !v)} aria-pressed={showMask} className={`press focus-ring flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] max-lg:min-h-9 ${showMask ? 'bg-ink text-surface' : 'text-ink-3 hover:text-ink'}`}>
                    <Layers size={13} /> Маска
                  </button>
                )}
                {stage !== 'scan' && (
                  <button type="button" onClick={() => setAddingHive((v) => !v)} aria-pressed={addingHive} className={`press focus-ring flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] max-lg:min-h-9 ${addingHive ? 'bg-pollen text-night' : 'text-ink-3 hover:text-ink'}`}>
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
              <Legend c="#D6462F" t="очаг болезни" />
              <Legend c="#5C36C8" t="сорняки" />
              <Legend c="#F2C35B" t={`ульи и цветение (${hiveCount})`} hex />
              <Legend c="#3E7CB1" t="вода" />
              <Legend c="#E8833A" t="облако сплошной обработки" />
              <Legend c="#19BEA8" t="точечный выпуск" />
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
          <AnimatePresence initial={false}>
            {!vision && (
              <motion.div key="intro" exit={{ opacity: 0, height: 0 }} className="card overflow-hidden p-5">
                <p className="font-display text-[22px] font-semibold leading-snug text-ink">Не где болеет, а откуда брызгать, чтобы ветер сам донёс препарат на очаг.</p>
                <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
                  DriftWise находит очаги на снимке с дрона, моделирует, куда ветер унесёт облако, и решает обратную задачу: точки, высоту и курс выпуска, при которых препарат ложится на очаг и не долетает до ульев, цветения и жилья.
                </p>
                <ol className="mt-4 space-y-2 text-[13.5px] text-ink-2">
                  {['Зрение: растения, очаги, цветение, вода', 'Диагноз VLM простыми словами', 'Снос облака по ветру и каплям', 'Точки, маршрут и пчелобезопасное окно'].map((t, i) => (
                    <li key={t} className="flex gap-3">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 font-mono text-[11.5px] text-ink">{i + 1}</span>
                      {t}
                    </li>
                  ))}
                </ol>
                <p className="mt-4 text-[12px] text-ink-3">35% мирового объёма урожая зависит от опылителей (FAO, IPBES 2016).</p>
              </motion.div>
            )}
          </AnimatePresence>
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
      <footer className="mt-8 text-center text-[11.5px] text-ink-3">
        DriftWise, прототип для Abai Bol Hackathon 2026, кейс 2 Smart Bloom. Демо-снимки сгенерированы для прототипа. Модель сноса упрощённая. Теплицы: следующий этап.
      </footer>
    </div>
  );
}

// короткий hero в строке шапки: карта остаётся на первом экране
function HeroFacts({ plan }: { plan: Plan | null }) {
  const times = plan && plan.smart.liters > 0 ? plan.blanket.liters / plan.smart.liters : 0;
  return (
    <div className="hidden min-w-0 items-center gap-4 border-l border-line pl-4 xl:flex" aria-label="Ключевые цифры">
      <Fact n="43-76%" t="меньше препарата у точечных систем" src="UAEX 2025, Iowa State 2024" />
      <Fact n="35%" t="мирового урожая зависит от опылителей" src="FAO, IPBES 2016" />
      <AnimatePresence initial={false}>
        {times > 1 && (
          <motion.div key="live" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2 rounded-full bg-forest py-1 pl-3 pr-3.5 text-forest-ink">
            <span className="font-mono text-[16px] font-medium leading-none">
              в <NumberFlow value={Math.round(times)} /> {raz(Math.round(times))}
            </span>
            <span className="text-[11px] leading-tight opacity-80">меньше раствора
              <br />на этом поле
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const raz = (n: number) => (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'раза' : 'раз');

function Fact({ n, t, src }: { n: string; t: string; src: string }) {
  return (
    <div className="flex items-center gap-2" title={`Источник: ${src}`}>
      <span className="font-mono text-[16px] font-medium leading-none text-ink">{n}</span>
      <span className="max-w-[124px] text-[11px] leading-tight text-ink-3">{t}</span>
    </div>
  );
}

function CtaButton({ label, icon, on, disabled, compact }: { label: string; icon: React.ReactNode; on: () => void; disabled: boolean; compact: boolean }) {
  return (
    <motion.button
      type="button"
      onClick={on}
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -1 }}
      className={`press focus-ring group flex items-center justify-center gap-2.5 rounded-full bg-forest font-medium text-forest-ink shadow-[0_8px_24px_rgba(32,56,42,0.28)] hover:bg-[#2a4736] disabled:opacity-60 ${compact ? 'h-[52px] w-full text-[15px]' : 'h-11 px-5 text-[14px]'}`}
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
            {i > 0 && <span className={`absolute right-1/2 top-[19px] h-[2px] w-full -translate-x-[13px] rounded ${i <= idx ? 'bg-forest' : 'bg-line'}`} style={{ width: 'calc(100% - 26px)' }} />}
            <motion.span
              animate={{ scale: cur ? 1.15 : 1 }}
              transition={{ type: 'spring', stiffness: 300, damping: 24 }}
              className={`relative grid size-[22px] place-items-center rounded-full font-mono text-[10.5px] ${done ? 'bg-forest text-forest-btn' : cur ? 'bg-pollen text-ink ring-4 ring-pollen/25' : 'border border-line-2 bg-surface text-ink-3'} ${cur && scanning ? 'animate-pulse' : ''}`}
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
  return (
    <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="10" fill="#111A14" />
      <g fill="#E3AA3A">
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} cx="16" cy="9.6" rx="3.4" ry="5" transform={`rotate(${a} 16 16)`} />
        ))}
      </g>
      <circle cx="16" cy="16" r="3" fill="#111A14" stroke="#13968A" strokeWidth="1.6" />
    </svg>
  );
}
