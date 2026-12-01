import NumberFlow from '@number-flow/react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Eye, Hexagon, Layers, Plane, RotateCcw, Upload, Wind } from 'lucide-react';
import { Hint, Ring } from './components/ui';
import MapStage, { type Mode, type Stage } from './components/MapStage';
import WeatherStrip from './components/WeatherStrip';
import WindBar, { type Anemo } from './components/WindBar';
import { exportPlan } from './lib/export';
import { DiagnosisCard, DriftCard, FlatCard, PlanCard, VisionCard } from './components/Panel';
import { SCENES, UPLOAD_SCENE, sceneById } from './engine/scenes';
import { analyze, toImageData } from './engine/vision';
import { simulateKernel } from './engine/drift';
import { beeRisk, optimize, PROT, riskLabel } from './engine/optimize';
import { beeActivity, fetchLive, seedForecast, stabilityAt, windows } from './engine/weather';
import { getDiagnosis } from './lib/vlm';
import type { Diagnosis, Droplet, HourWx, Plan, Pt, Scene, VisionResult, Zone } from './engine/types';

type Tab = 'vision' | 'diag' | 'drift' | 'plan';

// 3D-двойник грузится отдельным чанком только при первом включении
const loadTwin = () => import('./three/DriftTwin3D');
const DriftTwin3D = lazy(loadTwin);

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
  const [tab, setTab] = useState<Tab | null>(null);
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [twinOn, setTwinOn] = useState(false);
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
  const seen = vision !== null && stage !== 'scan';
  const sprayed = stage === 'drift' || stage === 'plan';
  const tabs: { id: Tab; label: string; ok: boolean }[] = [
    { id: 'vision', label: 'Очаги', ok: seen },
    { id: 'diag', label: 'Диагноз', ok: seen },
    { id: 'drift', label: 'Снос', ok: sprayed },
    { id: 'plan', label: 'Расчёт', ok: !!plan && sprayed },
  ];
  const activeTab = tabs.find((t) => t.id === tab && t.ok)?.id ?? null;

  return (
    <div className="mx-auto max-w-[1480px] px-3 pb-28 pt-3 sm:px-5 lg:pb-8">
      {/* шапка: только знак и снимки */}
      <header className="flex flex-wrap items-center gap-3 pb-3 sm:gap-5">
        <a href="#" className="flex items-center gap-2.5" aria-label="DriftWise">
          <img src="/brand/logo-3d-96.png" alt="" width={34} height={34} className="size-[34px] rounded-[10px]" aria-hidden />
          <span className="font-display text-[20px] font-semibold tracking-[-0.03em] text-ink">DriftWise</span>
        </a>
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

      <main className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-5">
        {/* карта */}
        <div className="card min-w-0 p-2 sm:p-2.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 pb-2 pt-1 text-ink sm:px-2.5">
            <h1 className="font-display text-[17px] font-semibold tracking-[-0.015em] sm:text-[19px]">{scene.title}</h1>
            <span className="text-[13px] text-ink-3">{scene.place}</span>
            <div className="ml-auto flex items-center gap-1.5">
              <div className="flex rounded-full border border-line-2 p-0.5" role="group" aria-label="Вид карты">
                {(['2d', '3d'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={view === v}
                    onPointerEnter={v === '3d' ? () => void loadTwin() : undefined}
                    onFocus={v === '3d' ? () => void loadTwin() : undefined}
                    onClick={() => {
                      setView(v);
                      if (v === '3d') setTwinOn(true);
                    }}
                    className={`press focus-ring rounded-full px-2.5 py-0.5 font-mono text-[12px] font-medium uppercase max-lg:min-h-8 ${view === v ? 'bg-leaf text-forest-ink' : 'text-ink-3 hover:text-ink'}`}
                  >
                    {v}
                  </button>
                ))}
              </div>
              {vision && (
                <button type="button" onClick={() => setShowMask((v) => !v)} aria-pressed={showMask} className={`press focus-ring flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] max-lg:min-h-9 ${showMask ? 'border-leaf/50 bg-leaf-soft text-leaf' : 'border-line-2 text-ink-3 hover:text-ink'}`}>
                  <Layers size={13} /> Маска
                </button>
              )}
              {stage !== 'scan' && (
                <button type="button" onClick={() => setAddingHive((v) => !v)} aria-pressed={addingHive} className={`press focus-ring flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] max-lg:min-h-9 ${addingHive ? 'border-pollen bg-pollen text-bg' : 'border-line-2 text-ink-3 hover:text-ink'}`}>
                  <Hexagon size={13} /> Улей +
                </button>
              )}
              {stage === 'plan' && (
                <button type="button" onClick={() => setStage('pick')} aria-label="Начать заново" title="Начать заново" className="press focus-ring grid size-8 place-items-center rounded-full border border-line-2 text-ink-3 hover:text-ink max-lg:size-9">
                  <RotateCcw size={14} />
                </button>
              )}
              <div className="ml-1.5 hidden lg:block">
                <CtaButton {...cta} compact={false} />
              </div>
            </div>
          </div>
          <div className={view === '3d' ? 'hidden' : undefined}>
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
          </div>
          {twinOn && (
            <div className={view === '3d' ? undefined : 'hidden'}>
              <Suspense fallback={<div className="grid aspect-square w-full place-items-center rounded-[14px] bg-night text-[13px] text-ink-3 lg:aspect-[3/2]">Загружаю 3D</div>}>
                <DriftTwin3D
                  scene={scene}
                  img={img}
                  vision={vision}
                  stage={stage}
                  zones={zones}
                  plan={plan}
                  blanketMask={blanketMask}
                  mode={mode}
                  drift={drift}
                  spotR={spotR}
                  showMask={showMask}
                  addingHive={addingHive}
                  onAddHive={addHive}
                  active={view === '3d'}
                />
              </Suspense>
            </div>
          )}
        </div>

        {/* полоса «Ветер» под картой */}
        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <WindBar
            value={anemo}
            fromForecast={Object.keys(manual).length === 0}
            vent={scene.windSource === 'ventilation'}
            onChange={(v) => setManual((m) => ({ ...m, ...v }))}
            onReset={() => setManual({})}
            showMeasure={showMeasure}
            onMeasure={setShowMeasure}
          />
        </div>

        {/* правая колонка: три ответа и детали по вкладкам */}
        <aside className="min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-label="Итог">
          <div className="card divide-y divide-line">
            <div className="p-5">
              <Compare plan={plan} stage={stage} mode={mode} onMode={setMode} />
            </div>
            <div className="p-5">
              <BeeRisk risk={riskNow} ready={!!plan && seen} blanket={riskB} showBlanket={stage === 'plan' && mode === 'smart'} hives={hiveCount} />
            </div>
            <div className="p-5">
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
          </div>

          {tabs.some((t) => t.ok) && (
            <div className="card p-2">
              <div className="flex gap-1" role="tablist" aria-label="Детали">
                {tabs
                  .filter((t) => t.ok)
                  .map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === t.id}
                      onClick={() => setTab(activeTab === t.id ? null : t.id)}
                      className={`press focus-ring relative flex-1 rounded-full px-3 py-2 text-[13.5px] max-lg:min-h-10 ${activeTab === t.id ? 'text-ink' : 'text-ink-3 hover:text-ink'}`}
                    >
                      {activeTab === t.id && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-full border border-line-2 bg-surface-2" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                      <span className="relative">{t.label}</span>
                    </button>
                  ))}
              </div>
              <AnimatePresence initial={false} mode="wait">
                {activeTab && (
                  <motion.div key={activeTab} role="tabpanel" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
                    <div className="px-3 pb-3 pt-4">
                      <FlatCard.Provider value={true}>
                        {activeTab === 'vision' && vision && <VisionCard vision={vision} scene={scene} />}
                        {activeTab === 'diag' && <DiagnosisCard diag={diag} loading={diagLoading} />}
                        {activeTab === 'drift' && (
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
                        {activeTab === 'plan' && plan && (
                          <PlanCard plan={plan} scene={scene} mode={mode} onMode={setMode} stage={stage} riskB={riskB} riskS={riskS} onExport={(k) => exportPlan(k, plan, scene, vision!.grid.cols, drift)} />
                        )}
                      </FlatCard.Provider>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </aside>

      </main>

      {/* закреплённая кнопка на телефоне */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/90 px-3 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
        <CtaButton {...cta} compact />
      </div>
    </div>
  );
}

// одно сильное число экрана: раствор по предписанию против сплошной обработки; на шаге «предписание» это ещё и переключатель карты
function Compare({ plan, stage, mode, onMode }: { plan: Plan | null; stage: Stage; mode: Mode; onMode: (m: Mode) => void }) {
  const ready = !!plan && stage !== 'pick' && stage !== 'scan';
  const isPlan = ready && stage === 'plan';
  const side = (m: Mode) => {
    const smart = m === 'smart';
    const known = smart ? isPlan : ready;
    const v = plan ? (smart ? plan.smart.liters : plan.blanket.liters) : 0;
    const dim = isPlan && mode !== m;
    const body = (
      <>
        <span className="block text-[13px] text-ink-3">{smart ? 'DriftWise' : 'Сплошная'}</span>
        <span className={`mt-1 block font-display text-[44px] font-semibold leading-none tracking-[-0.035em] num transition-opacity duration-200 ${known ? (smart ? 'text-leaf' : 'text-rust') : 'text-ink-3/35'} ${dim ? 'opacity-40' : ''} ${stage === 'scan' ? 'animate-pulse' : ''}`}>
          {known ? <NumberFlow value={v < 100 ? Math.round(v * 10) / 10 : Math.round(v)} locales="ru-RU" format={{ minimumFractionDigits: v < 100 ? 1 : 0, maximumFractionDigits: v < 100 ? 1 : 0 }} /> : '- -'}
          <span className="ml-1.5 text-[24px] font-medium">л</span>
        </span>
      </>
    );
    return isPlan ? (
      <button type="button" role="radio" aria-checked={mode === m} onClick={() => onMode(m)} className={`press focus-ring -m-1.5 rounded-[16px] p-1.5 text-left ${smart ? '' : 'justify-self-end text-right'}`}>
        {body}
      </button>
    ) : (
      <div className={smart ? '' : 'justify-self-end text-right'}>{body}</div>
    );
  };
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3" role={isPlan ? 'radiogroup' : undefined} aria-label="Расход раствора">
      {side('smart')}
      <span className="pb-1.5 text-[15px] text-ink-3">vs</span>
      {side('blanket')}
    </div>
  );
}

function BeeRisk({ risk, ready, blanket, showBlanket, hives }: { risk: number; ready: boolean; blanket: number; showBlanket: boolean; hives: number }) {
  const lv = riskLabel(risk);
  const color = lv.c === 'safe' ? 'var(--color-ok)' : lv.c === 'warn' ? 'var(--color-pollen)' : 'var(--color-rust)';
  return (
    <section aria-label="Риск для пчёл">
      <div className="flex items-center gap-2">
        <h2 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-ink">Риск для пчёл</h2>
        <Hint side="right">Балл 0-100: какая доля препарата долетает до ульев и цветения, с поправкой на то, летают ли пчёлы в выбранный час. До 20 низкий, до 50 средний. Оценка модели на этом снимке.</Hint>
      </div>
      <div className="mt-3 flex items-center gap-6">
        <Ring value={ready ? risk / 100 : 0} size={124} stroke={9} color={color} label="Риск для пчёл" numClass="text-[34px]" empty={!ready}>
          {ready && (
            <span className="mt-1.5 text-[13px] font-medium" style={{ color }}>
              {lv.t}
            </span>
          )}
        </Ring>
        <div className="grid gap-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-[22px] font-medium text-ink num">
              <svg width="14" height="14" viewBox="-6 -6 12 12" aria-hidden>
                <path d="M5.2 -3V3L0 6L-5.2 3V-3L0 -6Z" fill="var(--color-pollen)" />
              </svg>
              {hives}
            </div>
            <div className="text-[13px] text-ink-3">{hives === 1 ? 'улей' : hives >= 2 && hives <= 4 ? 'улья' : 'ульев'}</div>
          </div>
          <AnimatePresence initial={false}>
            {showBlanket && (
              <motion.div initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.24 }}>
                <div className="font-mono text-[22px] font-medium text-ink-3 line-through decoration-rust/80 decoration-2 num">{blanket}</div>
                <div className="text-[13px] text-ink-3">при сплошной</div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

function CtaButton({ label, icon, on, disabled, compact }: { label: string; icon: React.ReactNode; on: () => void; disabled: boolean; compact: boolean }) {
  return (
    <button
      type="button"
      onClick={on}
      disabled={disabled}
      className={`press focus-ring group flex items-center justify-center gap-2.5 rounded-full bg-forest font-semibold text-forest-ink transition-colors hover:bg-leaf-hover disabled:opacity-60 ${compact ? 'h-[52px] w-full text-[16px]' : 'h-11 px-5 text-[14.5px]'}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={label} className="flex items-center gap-2.5" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}>
          {icon}
          {label}
          {!disabled && <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-[3px]" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
