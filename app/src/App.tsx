import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ArrowUpRight, Ban, LoaderCircle, Sprout, Camera, Download, Eye, Hexagon, Layers, MapPin, Plane, RotateCcw, Upload, Wind } from 'lucide-react';
import { Chip, Segmented } from './components/gs';
import MapStage, { type Mode, type Stage } from './components/MapStage';
import FlightCard from './components/FlightCard';
import WindBar, { type Anemo } from './components/WindBar';
import { exportPlan } from './lib/export';
import { DiagnosisCard, DriftCard, FlatCard, PlanCard, VisionCard } from './components/Panel';
import { SCENES, UPLOAD_SCENE, sceneById } from './engine/scenes';
import { analyze, toImageData } from './engine/vision';
import type { WeedMask } from './engine/nn/index.ts';
import { simulateKernel } from './engine/drift';
import { beeRisk, optimize, PROT } from './engine/optimize';
import { beeActivity, fetchLive, seedForecast, stabilityAt, windows } from './engine/weather';
import { getDiagnosis } from './lib/vlm';
import { checkTopView, groundWidthM, readPhotoMeta, type PhotoMeta, type ViewCheck } from './lib/photo';
import type { Diagnosis, Droplet, HourWx, Plan, Pt, Scene, VisionResult, Zone } from './engine/types';

type Tab = 'vision' | 'diag' | 'drift' | 'plan';

// 3D-двойник грузится отдельным чанком только при первом включении
const loadTwin = () => import('./three/DriftTwin3D');
const DriftTwin3D = lazy(loadTwin);
// режим «Теплица» тоже отдельным чанком
const GreenhouseMode = lazy(() => import('./greenhouse/GreenhouseMode'));

type UploadInfo = { meta: PhotoMeta; check: ViewCheck; widthM: number | null; fromAlt: boolean; aspect: number };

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
  // обученный сегментатор сорняков: грузится лениво после анализа, основной путь не ждёт
  const [nn, setNn] = useState<WeedMask | null>(null);
  const [nnState, setNnState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [showNn, setShowNn] = useState(false);
  const [tab, setTab] = useState<Tab | null>(null);
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [twinOn, setTwinOn] = useState(false);
  const [world, setWorld] = useState<'field' | 'greenhouse'>('field');
  const [upInfo, setUpInfo] = useState<UploadInfo | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [upErr, setUpErr] = useState<string | null>(null);
  const reqId = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  // смена сцены: сброс состояния
  useEffect(() => {
    const hs = seedForecast(scene);
    setHours(hs);
    const w = windows(hs, scene)[0];
    setHourIdx(w ? w.start : 20);
    setZones(scene.zones);
    setStage('pick');
    setVision(null);
    setNn(null);
    setNnState('idle');
    setShowNn(false);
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

  const cellM = vision?.grid.cellM ?? scene.widthM / 72;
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
  const riskN = plan?.naive ? beeRisk(plan.naive, activity) : 0;
  const riskNow = stage === 'plan' && mode === 'smart' ? riskS : riskB;

  const runAnalyze = useCallback(() => {
    if (!img) return;
    setStage('scan');
    setAddingHive(false);
    const id = ++reqId.current;
    requestAnimationFrame(() => {
      const marked = zones.filter((z) => z.poly && z.kind !== 'hive').map((z) => ({ kind: z.kind as 'flower' | 'water' | 'house', poly: z.poly! }));
      const v = analyze(toImageData(img), scene.profile, { w: scene.widthM, h: scene.heightM }, 72, marked);
      setVision(v);
      setTimeout(() => id === reqId.current && setStage('vision'), 1150);
      // нейросеть параллельно и без блокировки: не загрузилась - слой просто недоступен
      setNn(null);
      setNnState('loading');
      const frame = toImageData(img, 384);
      import('./engine/nn/index.ts')
        .then(({ segmentWeeds }) => segmentWeeds(frame))
        .then((r) => {
          if (id !== reqId.current) return;
          setNn(r);
          setNnState('ready');
        })
        .catch((e) => {
          if (id !== reqId.current) return;
          console.warn('Сегментатор сорняков недоступен', e);
          setNnState('error');
        });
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
        if (upload && upInfo && !upInfo.widthM) return { label: 'Укажите ширину участка', icon: <Eye size={18} />, on: () => {}, disabled: true };
        return { label: 'Анализировать снимок', icon: <Eye size={18} />, on: runAnalyze, disabled: !img };
      case 'scan':
        return { label: 'Сканирую снимок', icon: <Eye size={18} />, on: () => {}, disabled: true };
      case 'vision':
        return { label: 'Смоделировать сплошную', icon: <Wind size={18} />, on: () => (setStage('drift'), setMode('blanket')), disabled: false };
      case 'drift':
        return { label: 'Построить предписание', icon: <Plane size={18} />, on: () => (setStage('plan'), setMode('smart')), disabled: !plan };
      default:
        // финал пути: задание для дрона. Культура цветёт: план посчитан, но как готовый не выдаётся
        if (plan?.bloom.level === 'block') return { label: 'Сейчас цветение: обработка запрещена', icon: <Ban size={18} />, on: () => {}, disabled: true, blocked: true };
        return { label: 'Скачать задание KML', icon: <Download size={18} />, on: () => onExport('kml'), disabled: !plan, final: true };
    }
  })();

  const onExport = (k: 'kml' | 'csv' | 'geojson') => plan && vision && plan.bloom.level !== 'block' && exportPlan(k, plan, scene, vision.grid.cols, drift);

  // своё фото: масштаб не угадываем. Есть высота полёта в метаданных дрона - считаем ширину кадра, иначе просим ввести.
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setUpErr(null);
    if (!f.type.startsWith('image/')) {
      setUpErr(`Не удалось открыть файл «${f.name.slice(0, 40)}»: это не изображение. Нужен JPG или PNG, снимок поля сверху.`);
      return;
    }
    setWorld('field');
    const meta = await readPhotoMeta(f).catch(() => ({}) as Awaited<ReturnType<typeof readPhotoMeta>>);
    const url = URL.createObjectURL(f);
    const probe = new Image();
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      setUpErr(`Не удалось открыть файл «${f.name.slice(0, 40)}»: изображение повреждено или формат не поддерживается. Попробуйте JPG или PNG.`);
    };
    probe.onload = () => {
      const aspect = probe.naturalHeight / probe.naturalWidth;
      const check = checkTopView(probe, meta);
      const fromAlt = meta.altRel !== undefined && meta.altRel > 5 && !check.suspicious;
      const altW = fromAlt ? Math.round(groundWidthM(meta.altRel!, meta.f35, aspect <= 1)) : null;
      // узкий кадр не считаем: облако сносит на 10-20 м и целиком уходит за край, литры выходят по 0,00
      const widthM = altW && altW >= MIN_WIDTH_M ? altW : null;
      setUpInfo({ meta, check, widthM, fromAlt: fromAlt && !!widthM, aspect });
      const w = widthM ?? 100;
      setUpload({
        ...UPLOAD_SCENE,
        id: `upload-${Date.now()}`,
        image: url,
        widthM: w,
        heightM: w * aspect,
        lat: meta.lat ?? UPLOAD_SCENE.lat,
        lon: meta.lon ?? UPLOAD_SCENE.lon,
        place: meta.lat !== undefined ? `${meta.lat.toFixed(4)}, ${meta.lon!.toFixed(4)}` : 'координат в снимке нет',
        title: f.name.replace(/\.[^.]+$/, '').slice(0, 28) || 'Ваш снимок',
      });
    };
    probe.src = url;
  };
  const setUploadWidth = (w: number | null) => {
    if (!upload || !upInfo) return;
    setUpInfo({ ...upInfo, widthM: w, fromAlt: false });
    if (w && w > 0) setUpload({ ...upload, id: `upload-${Date.now()}`, widthM: w, heightM: w * upInfo.aspect });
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
    <div
      className="mx-auto max-w-[1480px] px-3 pb-28 pt-3 sm:px-5 lg:pb-4"
      onDragOver={(e) => {
        if (world !== 'field' || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragOver(false)}
      onDrop={(e) => {
        if (world !== 'field') return;
        e.preventDefault();
        setDragOver(false);
        void onFile(e.dataTransfer.files?.[0]);
      }}
    >
      {/* шапка: знак, поле или теплица, снимки */}
      <header className="flex flex-wrap items-center gap-3 pb-3 sm:gap-4">
        <a href="#" className="flex items-center gap-2.5" aria-label="DriftWise">
          <img src="/brand/logo-180.png" alt="" width={28} height={28} className="size-7 rounded-[8px]" aria-hidden />
          <span className="text-[19px] font-semibold tracking-[-0.025em] text-ink">DriftWise</span>
        </a>
        <div className="ml-auto sm:ml-2">
          <Segmented value={world} onChange={setWorld} label="Режим" stretch={false} options={[{ v: 'field', t: 'Поле' }, { v: 'greenhouse', t: 'Теплица' }]} />
        </div>
        {world === 'field' && (
          <nav className="order-3 -mx-3 flex w-[calc(100%+1.5rem)] gap-2 overflow-x-auto px-3 scrollbar-none max-sm:snap-x max-sm:snap-proximity max-sm:scroll-px-3 max-sm:pr-12 max-sm:[mask-image:linear-gradient(to_right,#000_85%,transparent)] max-sm:[&>*]:snap-start sm:order-none sm:mx-0 sm:ml-auto sm:w-auto sm:px-0" aria-label="Снимки">
            {[...SCENES].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).map((s) => {
              const on = !upload && s.id === sceneId;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setUpload(null);
                    setUpInfo(null);
                    setSceneId(s.id);
                  }}
                  aria-current={on}
                  title={s.title}
                  className="gs-btn press focus-ring flex shrink-0 items-center gap-2 rounded-md py-[3px] pl-[3px] pr-3 text-[13px] font-medium text-ink-2 hover:text-ink aria-[current=true]:text-ink"
                >
                  <img src={s.image} alt="" className="size-6 rounded-[4px] object-cover" />
                  {s.short}
                </button>
              );
            })}
            <Chip onClick={() => fileRef.current?.click()} aria-current={!!upload} className="h-[32px] px-3" icon={<Upload size={14} />}>
              {upload ? 'Свой снимок' : 'Фото'}
            </Chip>
            <Chip onClick={() => camRef.current?.click()} className="h-[32px] px-3 lg:hidden" icon={<Camera size={14} />}>
              Камера
            </Chip>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          </nav>
        )}
      </header>

      {world === 'greenhouse' ? (
        <Suspense fallback={<div className="grid h-[70svh] place-items-center rounded-[14px] border border-line bg-surface text-[14px] text-ink-3" role="status">Загружаю теплицу</div>}>
          <GreenhouseMode />
        </Suspense>
      ) : (
      <main className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-4">
        {/* карта */}
        <div className="min-w-0">
          {/* ряд действий одной строкой: кнопки есть всегда, меняется только их состояние, карта не прыгает */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-3 pt-1 text-ink">
            {/* блок места как в Weathry: иконка, название поля, ниже мелко площадь, область и час */}
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-full border border-line-2 bg-surface text-ink-2" aria-hidden><MapPin size={16} /></span>
              <div className="min-w-0">
                <h1 className="truncate text-[17px] font-medium leading-tight tracking-[-0.015em]">{scene.title.split(',')[0]}</h1>
                <p className="truncate text-[13px] leading-tight text-ink-3 num">
                  {scene.title.split(',').slice(1).join(',').trim()}
                  <span className="max-sm:hidden">, {scene.place.split(',')[0]}</span>
                  {hours[hourIdx] && <span>, {new Date(hours[hourIdx].t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} {String(hours[hourIdx].hour).padStart(2, '0')}:00</span>}
                </p>
              </div>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              <Segmented
                value={view}
                size="sm"
                stretch={false}
                label="Вид карты"
                onHover={(v) => v === '3d' && void loadTwin()}
                onChange={(v) => {
                  setView(v);
                  if (v === '3d') setTwinOn(true);
                }}
                options={[{ v: '2d', t: '2D' }, { v: '3d', t: '3D' }]}
              />
              <div className="ml-1.5 hidden lg:block">
                <CtaButton {...cta} compact={false} />
              </div>
            </div>
          </div>
          <div className="relative">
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
                nnMask={showMask && showNn ? nn : null}
              />
            </div>
            {twinOn && (
              <div className={view === '3d' ? undefined : 'hidden'}>
                <Suspense fallback={<div className="grid aspect-square w-full place-items-center rounded-[14px] bg-night text-[14px] text-ink-3 lg:aspect-[3/2]">Загружаю 3D</div>}>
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
            {/* слои карты: круглые плавающие кнопки справа, как зум и слои в Weathry */}
            {!(upload && upInfo && stage === 'pick') && (
              <div role="toolbar" aria-label="Слои карты" className="absolute right-3 top-3 z-10 flex flex-col items-center gap-2 max-sm:right-2 max-sm:top-2 max-sm:gap-1.5" onClick={(e) => e.stopPropagation()}>
                <button type="button" disabled={!vision} onClick={() => setShowMask((v) => !v)} aria-pressed={showMask && !!vision} aria-label="Маска" title="Маска очагов" className="gs-fab press focus-ring grid size-10 place-items-center rounded-full disabled:opacity-40 max-sm:size-9">
                  <Layers size={17} />
                </button>
                {showMask && vision && (
                  <button
                    type="button"
                    disabled={nnState !== 'ready'}
                    onClick={() => setShowNn((v) => !v)}
                    aria-pressed={showNn && nnState === 'ready'}
                    aria-label="Сорняки (нейросеть)"
                    title={nnState === 'ready' ? `Сорняки (нейросеть): ${Math.round((nn?.weedShare ?? 0) * 100)}% кадра` : nnState === 'loading' ? 'Нейросеть загружается' : 'Нейросеть недоступна'}
                    className="gs-fab press focus-ring grid size-10 place-items-center rounded-full disabled:opacity-40 max-sm:size-9"
                  >
                    {nnState === 'loading' ? <LoaderCircle size={17} className="animate-spin" /> : <Sprout size={17} />}
                  </button>
                )}
                <button type="button" disabled={stage === 'scan'} onClick={() => setAddingHive((v) => !v)} aria-pressed={addingHive} aria-label="Добавить улей" title="Добавить улей" className="gs-fab press focus-ring grid size-10 place-items-center rounded-full disabled:opacity-40 max-sm:size-9">
                  <Hexagon size={17} />
                </button>
                <button type="button" disabled={stage === 'pick' || stage === 'scan'} onClick={() => setStage('pick')} aria-label="Начать заново" title="Начать заново" className="gs-fab press focus-ring grid size-10 place-items-center rounded-full disabled:opacity-40 max-sm:size-9">
                  <RotateCcw size={17} />
                </button>
              </div>
            )}
            {upload && upInfo && <UploadPanel info={upInfo} stage={stage} onWidth={setUploadWidth} />}
            {upErr && (
              <div role="alert" className="absolute inset-x-3 top-3 z-20 mx-auto flex max-w-[460px] items-start gap-2 rounded-[14px] border border-line-2 bg-night/95 p-3 text-[14px] leading-snug text-ink">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-plume" />
                <span className="min-w-0 flex-1">{upErr}</span>
                <button type="button" onClick={() => setUpErr(null)} className="focus-ring -m-1 rounded-md px-2 py-1 text-[13px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">Закрыть</button>
              </div>
            )}
            {dragOver && (
              <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center rounded-[14px] border-2 border-dashed border-ink/70 bg-night/80 text-[16px] font-medium text-ink">
                Отпустите снимок поля сверху
              </div>
            )}
          </div>
        </div>

        {/* полоса «Ветер» под картой */}
        <div className="order-3 min-w-0 lg:order-none lg:col-start-1 lg:row-start-2">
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

        {/* правая колонка: итог, риск, окно и детали по вкладкам; высота колонки не больше экрана */}
        <aside className="order-2 flex min-w-0 flex-col lg:order-none lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-h-[calc(100svh-84px)]" aria-label="Итог">
          <div className="panel-glow flex min-h-0 flex-col divide-y divide-line rounded-[24px] border border-line">
            <FlightCard
              plan={plan}
              stage={stage}
              mode={mode}
              onMode={setMode}
              risk={riskNow}
              ready={!!plan && sprayed}
              hives={hiveCount}
              wind={anemo.wind}
              windDir={anemo.dir}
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

          {/* детали по вкладкам: появляются после анализа, в той же панели под разделителем */}
          {tabs.some((t) => t.ok) && (
          <div className="flex min-h-0 shrink flex-col p-2">
            <div className="shrink-0">
              <Segmented role="tablist" label="Детали" value={activeTab} onChange={(v) => setTab(activeTab === v ? null : v)} options={tabs.filter((t) => t.ok).map((t) => ({ v: t.id, t: t.label }))} />
            </div>
            <AnimatePresence initial={false} mode="wait">
              {activeTab && (
                <motion.div key={activeTab} role="tabpanel" aria-label={tabs.find((t) => t.id === activeTab)?.label} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }} className="min-h-0 overflow-y-auto">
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
                      {activeTab === 'plan' && plan && <PlanCard plan={plan} scene={scene} mode={mode} onMode={setMode} stage={stage} riskB={riskB} riskS={riskS} riskN={riskN} cols={vision?.grid.cols ?? 0} onExport={onExport} />}
                    </FlatCard.Provider>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          )}
          </div>
        </aside>
      </main>
      )}

      {/* закреплённая кнопка на телефоне */}
      {world === 'field' && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg px-3 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">
          <CtaButton {...cta} compact />
        </div>
      )}
    </div>
  );
}

// своё фото: предупреждение про вид сверху, ширина участка (масштаб), что нашли в метаданных
/** минимальная ширина своего снимка, м: около трёх сдвигов облака при среднем ветре */
const MIN_WIDTH_M = 50;

function UploadPanel({ info, stage, onWidth }: { info: UploadInfo; stage: Stage; onWidth: (w: number | null) => void }) {
  const [val, setVal] = useState(info.widthM ? String(info.widthM) : '');
  const id = useId();
  const { meta, check } = info;
  if (stage !== 'pick') {
    return check.suspicious || !info.fromAlt ? (
      <div className="pointer-events-none absolute left-2 top-14 z-10 flex max-w-[calc(100%-24px)] items-center gap-2 rounded-full bg-night/85 px-3 py-1.5 text-[13px] text-ink">
        {check.suspicious && <AlertTriangle size={14} className="shrink-0 text-plume" />}
        <span className="truncate">{check.suspicious ? 'Снимок не сверху: результат условный' : `Масштаб по вашей ширине: ${info.widthM} м`}</span>
      </div>
    ) : null;
  }
  const n = Number(val.replace(',', '.'));
  const bad = val !== '' && (!Number.isFinite(n) || n < MIN_WIDTH_M || n > 5000);
  return (
    <form
      className="absolute left-3 top-3 z-10 grid w-[min(340px,calc(100%-24px))] gap-3 rounded-lg border border-line-2 bg-surface p-4 text-[14px] text-ink"
      onSubmit={(e) => {
        e.preventDefault();
        if (!bad && val) onWidth(Math.round(n));
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {check.suspicious ? (
        <p className="flex gap-2 leading-snug">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-plume" />
          <span>
            <b className="font-semibold">Нужен снимок сверху.</b> На этом фото {check.reason}, похоже на съёмку сбоку или не поле. Снос считается по плану поля, здесь расчёт будет условным.
          </span>
        </p>
      ) : (
        <p className="leading-snug text-ink-2">Нужен снимок поля сверху: дрон на высоте 20-120 м, камера вниз.</p>
      )}
      <label htmlFor={id} className="grid gap-1.5">
        <span className="font-medium">Ширина участка на снимке, м</span>
        <span className="flex gap-2">
          <input
            id={id}
            inputMode="decimal"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            placeholder="например, 150"
            aria-invalid={bad}
            aria-describedby={`${id}-h`}
            className="focus-ring h-10 min-w-0 flex-1 rounded-[10px] border border-line-2 bg-surface px-3 text-[15px] text-ink num placeholder:text-ink-3"
          />
          <button type="submit" disabled={!val || bad} className="press focus-ring h-10 rounded-full bg-btn px-4 font-semibold text-btn-ink hover:bg-btn-hover disabled:opacity-40">
            Задать
          </button>
        </span>
      </label>
      <p id={`${id}-h`} className={`text-[13px] leading-snug ${bad ? 'text-error' : 'text-ink-3'}`}>
        {bad
          ? `Введите число от ${MIN_WIDTH_M} до 5000 метров. На участке уже ${MIN_WIDTH_M} м облако сносит за край, расчёт теряет смысл.`
          : info.fromAlt
            ? `Из метаданных: высота полёта ${Math.round(meta.altRel!)} м, ширина кадра около ${info.widthM} м. Можно поправить.`
            : info.widthM
              ? `Масштаб задан: ${info.widthM} м.`
              : `Без масштаба не считаем: от него зависят литры и снос. Ширина от ${MIN_WIDTH_M} м.`}
        {meta.lat !== undefined ? ' Координаты взяты из снимка, погода и задание для дрона будут в этой точке.' : ' Координат в снимке нет: погода и задание в условной точке.'}
      </p>
    </form>
  );
}

function CtaButton({ label, icon, on, disabled, compact, final, blocked }: { label: string; icon: React.ReactNode; on: () => void; disabled: boolean; compact: boolean; final?: boolean; blocked?: boolean }) {
  return (
    <button
      type="button"
      onClick={on}
      disabled={disabled}
      aria-disabled={disabled}
      className={`press focus-ring group flex items-center justify-center gap-2.5 rounded-full font-semibold transition-colors ${blocked ? 'border border-plume/50 bg-plume/10 text-plume' : 'bg-btn text-btn-ink hover:bg-btn-hover disabled:opacity-60'} ${compact ? 'h-12 w-full text-[16px]' : 'h-11 min-w-[256px] px-5 text-[15px]'}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={label} className="flex items-center gap-2.5" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}>
          {icon}
          {label}
          {!disabled && !final && <ArrowUpRight size={16} className="transition-transform duration-[180ms] group-hover:translate-x-[2px] group-hover:-translate-y-[2px]" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
