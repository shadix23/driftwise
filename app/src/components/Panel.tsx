import { AnimatePresence, motion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { Check, ChevronDown, ClipboardCopy, Eye, Flower2, Plane, Sparkles, TriangleAlert, Wind } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Diagnosis, Droplet, Kernel, Plan, Scene, VisionResult } from '../engine/types';
import { CLASS_INFO } from '../engine/vision';
import { DROPLET_LABEL } from '../engine/drift';
import { dirName } from '../engine/weather';
import { PROT } from '../engine/optimize';
import type { Mode, Stage } from './MapStage';
import { Hint } from './ui';
import { GlassSlider, Segmented } from './glass';
import { DataTable, type Col } from './DataTable';

const ru = (x: number, d = 0) => x.toLocaleString('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });
/** литры: до литра с точностью 0,01 л и не меньше 0,01 (на маленьком участке не «0,0 л») */
export const lit = (v: number) => (v <= 0 ? '0' : v < 1 ? ru(Math.max(0.01, v), 2) : v < 100 ? ru(v, 1) : ru(v, 0));
const cellsWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'клетку' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'клетки' : 'клеток');

type Why = 'hive' | 'water' | 'house' | 'flower' | 'edge' | 'drift';
const WHY_TEXT: Record<Why, string> = { hive: 'у ульев', water: 'у воды', house: 'у жилья', flower: 'у цветущих растений', edge: 'у края участка', drift: 'из-за риска сноса' };
/**
 * Почему клетка очага осталась без обработки: ближайшая жёсткая зона (буфер улья, вода, жильё) в пределах
 * досягаемости облака, иначе край участка, иначе общий риск сноса. Движок отдаёт только список клеток.
 */
function untreatedReasons(plan: Plan, cols: number, cellM: number): Partial<Record<Why, number>> {
  const out: Partial<Record<Why, number>> = {};
  if (!cols || !plan.untreated.length) return out;
  const prot = plan.protectedMask;
  const rows = Math.round(prot.length / cols);
  const R = Math.max(3, Math.ceil(2.5 * (plan.shift?.cells ?? 0) + 6 / Math.max(0.1, cellM)));
  for (const { col, row } of plan.untreated) {
    let best: Why | null = null;
    let bestD = Infinity;
    let flower = false;
    for (let r = Math.max(0, row - R); r <= Math.min(rows - 1, row + R); r++)
      for (let c = Math.max(0, col - R); c <= Math.min(cols - 1, col + R); c++) {
        const v = prot[r * cols + c];
        if (v === PROT.flower) flower = true;
        const why: Why | null = v === PROT.hive ? 'hive' : v === PROT.water ? 'water' : v === PROT.house ? 'house' : null;
        if (!why) continue;
        const d = Math.hypot(c - col, r - row);
        if (d <= R && d < bestD) (bestD = d), (best = why);
      }
    if (!best && flower) best = 'flower';
    if (!best) best = Math.min(col, row, cols - 1 - col, rows - 1 - row) <= R ? 'edge' : 'drift';
    out[best] = (out[best] ?? 0) + 1;
  }
  return out;
}


// внутри вкладок вторичного уровня карточка рисуется без своей рамки и заголовка: название уже на вкладке
export const FlatCard = createContext(false);
const CLS_COLOR: Record<string, string> = { rust: 'var(--color-rust)', necrosis: 'var(--color-necrosis)', mildew: 'var(--color-mildew)', weed: 'var(--color-weed)' };

export function Card({ icon, title, children, right, hint, hintAt = 'right' }: { icon: ReactNode; title: string; children: ReactNode; right?: ReactNode; hint?: ReactNode; hintAt?: 'left' | 'right' }) {
  const flat = useContext(FlatCard);
  if (flat)
    return (
      <section aria-label={title} className="relative">
        {/* подсказка в углу поверх контента, без отдельной строки: место в панели дорого */}
        {(hint || right) && (
          <div className={`absolute -top-1 z-10 flex items-center gap-2 ${hintAt === 'left' ? 'left-0' : 'right-0'}`}>
            {right}
            {hint && <Hint side={hintAt === 'left' ? 'right' : 'left'}>{hint}</Hint>}
          </div>
        )}
        {children}
      </section>
    );
  return (
    <motion.section layout="position" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }} className="rounded-[14px] border border-line bg-surface p-4 sm:p-5">
      <header className="mb-3.5 flex items-center gap-2.5">
        <span className="text-ink-3">{icon}</span>
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">{title}</h2>
        {hint && <Hint>{hint}</Hint>}
        {right}
      </header>
      {children}
    </motion.section>
  );
}

// одно сильное число карточки
function Big({ value, unit, label, tone = 'text-ink' }: { value: ReactNode; unit?: string; label: string; tone?: string }) {
  return (
    <div>
      <div className={`text-[40px] font-medium leading-none tracking-[-0.03em] num ${tone}`}>
        {value}
        {unit && <span className="ml-1.5 font-sans text-[15px] font-normal tracking-normal text-ink-3">{unit}</span>}
      </div>
      <div className="mt-1.5 text-[13px] text-ink-2">{label}</div>
    </div>
  );
}

function Mini({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="text-right">
      <div className="text-[16px] font-medium text-ink num">{v}</div>
      <div className="text-[13px] text-ink-2">{k}</div>
    </div>
  );
}

/** подпись по типам детекций, как на лендинге и слайдах: «3 очага и пятно сорняков» */
function fociLabel(v: VisionResult) {
  const weeds = v.detections.filter((d) => d.cls === 'weed').length;
  const sick = v.detections.length - weeds;
  const w = weeds === 0 ? '' : weeds === 1 ? 'пятно сорняков' : `${weeds} ${weeds < 5 ? 'пятна' : 'пятен'} сорняков`;
  if (!sick) return w ? `поражено: ${w}` : 'очагов не найдено';
  return `поражено: ${sick} ${fociWord(sick)}${w ? ` и ${w}` : ''}`;
}
const fociWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'очаг' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'очага' : 'очагов');

type Det = VisionResult['detections'][number];
const VISION_COLS: Col<Det>[] = [
  { id: 'id', accessorKey: 'id', header: '№', meta: { num: true, cls: 'w-8 text-ink-3' }, cell: (c) => <span className="text-ink-3">{c.getValue() as number}</span> },
  {
    id: 'cls',
    accessorFn: (d) => CLASS_INFO[d.cls].label,
    header: 'Очаг',
    cell: (c) => (
      <span className="flex min-w-0 items-center gap-2">
        <span className="size-1.5 shrink-0 rounded-full" style={{ background: CLS_COLOR[c.row.original.cls] }} />
        <span className="truncate">{c.getValue() as string}</span>
      </span>
    ),
  },
  { id: 'sev', accessorFn: (d) => d.severity, header: 'Тяжесть', meta: { num: true }, cell: (c) => <span className="text-ink-2">{Math.round((c.getValue() as number) * 100)}%</span> },
  { id: 'area', accessorFn: (d) => d.areaM2, header: 'м²', meta: { num: true }, cell: (c) => ru(c.getValue() as number, 0) },
];

export function VisionCard({ vision, scene }: { vision: VisionResult; scene: Scene }) {
  const haTotal = (scene.widthM * scene.heightM) / 1e4;
  const sickHa = vision.stressShare * haTotal;
  const big = scene.widthM >= 100;
  return (
    <Card icon={<Eye size={15} />} title="Очаги" hint={<>ExG, порог Оцу {ru(vision.otsu, 3)}, (зажат в 0,03-0,14), правила по цвету, связные компоненты. Ульи и дом размечены вручную. Снимок {vision.w}x{vision.h} px, {ru(vision.ms, 0)} мс в браузере, без сервера.</>}>
      <div className="flex items-end justify-between gap-3">
        <Big value={big ? ru(sickHa, 2) : ru(sickHa * 1e4, 0)} unit={big ? 'га' : 'м²'} label={fociLabel(vision)} />
      </div>
      <div className="mt-4">
        <DataTable label="Очаги" data={vision.detections} columns={VISION_COLS} rowKey={(d) => String(d.id)} initialSort={[{ id: 'area', desc: true }]} empty="Очагов нет" />
      </div>
    </Card>
  );
}

export function DiagnosisCard({ diag, loading }: { diag: Diagnosis | null; loading: boolean }) {
  const source = diag?.source === 'vlm' ? 'ИИ-диагноз' : diag?.source === 'cache' ? 'сохранённый ответ ИИ' : 'предварительная оценка по цвету';
  const [top, ...rest] = diag?.items ?? [];
  return (
    <Card
      icon={<Sparkles size={15} />}
      title="Диагноз"
      hint={diag ? <>{diag.summary}{top?.evidence ? <span className="mt-1 block">{top.evidence}</span> : null}{diag.model ? <span className="mt-1 block font-mono text-[13px] text-ink-3">{diag.model}</span> : null}</> : undefined}
    >
      <AnimatePresence mode="wait">
        {loading || !diag ? (
          <motion.div key="sk" exit={{ opacity: 0 }} className="flex items-center gap-4" aria-busy="true" aria-label="Нейросеть смотрит снимок">
            <div className="h-10 w-[72px] animate-pulse rounded-[8px] bg-surface-2" />
            <div className="flex-1 space-y-2">
              {[80, 55].map((w) => (
                <div key={w} className="h-3 animate-pulse rounded bg-surface-2" style={{ width: `${w}%` }} />
              ))}
            </div>
          </motion.div>
        ) : (
          <motion.div key="d" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {top && (
              <div className="flex items-center gap-4">
                <div className="w-[72px] shrink-0 text-[40px] font-medium leading-none tracking-[-0.03em] text-ink num" aria-label={`уверенность ${Math.round(top.confidence * 100)}%`}>
                  <NumberFlow value={Math.round(top.confidence * 100)} />
                  <span className="ml-0.5 text-[17px]">%</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="pr-8 text-[15px] font-semibold leading-snug text-ink">{top.name}</div>
                  <div className="mt-1 text-[13px] text-ink-2" title={top.evidence}>уверенность, {source}</div>
                </div>
              </div>
            )}
            {rest.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
                {rest.map((it) => (
                  <li key={it.name} className="flex items-center gap-3" title={it.evidence}>
                    <span className="w-10 shrink-0 text-right text-[14px] font-medium text-ink-2 num">{Math.round(it.confidence * 100)}%</span>
                    <span className="min-w-0 flex-1 text-[13px] leading-snug text-ink-2">{it.name}</span>
                  </li>
                ))}
              </ul>
            )}
            <details className="group mt-3 border-t border-line pt-3 text-[13.5px]">
              <summary className="flex cursor-pointer list-none items-center gap-2 font-medium text-ink [&::-webkit-details-marker]:hidden">
                <Flower2 size={15} className="text-ink-3" /> Обработка и пчёлы
                <ChevronDown size={15} className="ml-auto text-ink-3 transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-2 leading-snug text-ink-2">{diag.treatment}</p>
              <p className="mt-1.5 leading-snug text-pollen-ink">{diag.beeNote}</p>
            </details>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

type DriftProps = {
  scene: Scene;
  wind: number;
  windDir: number;
  releaseH: number;
  droplet: Droplet;
  kernel: Kernel | null;
  manual: boolean;
  onH: (v: number) => void;
  onDroplet: (d: Droplet) => void;
  onAuto: () => void;
};

export function DriftCard(p: DriftProps) {
  const vent = p.scene.windSource === 'ventilation';
  const k = p.kernel;
  return (
    <Card
      icon={<Wind size={15} />}
      title="Снос облака"
      hint={<>{vent ? 'Поток вентиляции' : 'Ветер'} {p.wind.toFixed(1).replace('.', ',')} м/с, откуда {dirName(p.windDir)}. Упрощённая модель: 2 400 капель, логнормальный спектр, оседание по размеру, профиль ветра, турбулентность и поток от винтов. Не заменяет AGDISP.</>}
      right={
        p.manual && (
          <button type="button" onClick={p.onAuto} className="press focus-ring rounded-full border border-line-2 px-2.5 py-1 text-[13px] text-ink-2 hover:bg-surface-2 max-lg:min-h-9">
            по прогнозу
          </button>
        )
      }
    >
      <div className="space-y-4">
        {k && (
          <div className="flex items-end justify-between gap-3">
            <Big value={ru(k.p90M, 0)} unit="м" label="90% капель ложатся ближе" tone={k.p90M > 40 ? 'text-plume' : 'text-ink'} />
            <div className="flex gap-5 pb-1">
              <Mini k="медиана" v={`${ru(k.medianM, k.medianM < 10 ? 1 : 0)} м`} />
              <Mini k="за поле" v={`${ru(k.escaped * 100, 1)}%`} />
            </div>
          </div>
        )}
        <Slider label="Высота" value={p.releaseH} min={0.5} max={6} step={0.1} unit="м" onChange={p.onH} />
        <Segmented label="Размер капель" value={p.droplet} onChange={p.onDroplet} options={(['fine', 'medium', 'coarse'] as Droplet[]).map((d) => ({ v: d, t: DROPLET_LABEL[d] }))} />
      </div>
    </Card>
  );
}

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  return (
    <div className="grid grid-cols-[64px_minmax(0,1fr)] items-end gap-3 pt-6">
      <span className="pb-1 text-[14px] text-ink-2">{label}</span>
      <GlassSlider value={value} min={min} max={max} step={step} onChange={onChange} label={label} valueText={`${value.toFixed(1).replace('.', ',')} ${unit}`} />
    </div>
  );
}

export function PlanCard({ plan, scene, stage, onExport, riskB, riskS, riskN, cols }: { plan: Plan; scene: Scene; mode: Mode; onMode: (m: Mode) => void; stage: Stage; riskB: number; riskS: number; riskN: number; cols: number; onExport: (k: 'kml' | 'geojson' | 'csv') => void }) {
  const b = plan.blanket;
  const s = plan.smart;
  const [copied, setCopied] = useState(false);
  const isPlan = stage === 'plan';
  const blocked = plan.bloom?.level === 'block';

  const journal = () => {
    const lines = [
      `DriftWise: журнал обработки`,
      `Участок: ${scene.title}, ${scene.place}`,
      `Точек выпуска: ${plan.points.length}, раствор ${lit(s.liters)} л вместо ${lit(b.liters)} л при сплошной обработке`,
      `Буфер ульев ${Math.round(plan.hiveBufferM)} м: облако туда не ложится`,
      ...plan.route.map((i, n) => {
        const pt = plan.points[i];
        return `${n + 1}. ряд ${pt.row}, кол. ${pt.col}, ${lit(pt.liters)} л`;
      }),
    ];
    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };
  // три столбца, как на слайде 6: сплошная, точечно без учёта ветра, DriftWise
  const nv = plan.naive;
  const rows: PlanRow[] = [
    { k: 'Раствор, л', a: lit(b.liters), n: nv ? lit(nv.liters) : '-', c: lit(s.liters) },
    { k: 'Площадь', a: `${ru(b.areaHa, 2)} га`, n: nv ? `${ru(nv.areaHa, 2)} га` : '-', c: `${ru(s.areaHa, 2)} га` },
    { k: 'На очагах', a: `${ru(b.onTarget * 100, 0)}%`, n: nv ? `${ru(nv.onTarget * 100, 0)}%` : '-', c: `${ru(s.onTarget * 100, 0)}%` },
    { k: 'Покрытие очагов', a: `${ru(b.coverage * 100, 0)}%`, n: nv ? `${ru(nv.coverage * 100, 0)}%` : '-', c: `${ru(s.coverage * 100, 0)}%` },
    { k: 'Риск для пчёл', a: String(riskB), n: nv ? String(riskN) : '-', c: String(riskS) },
  ];
  const why = untreatedReasons(plan, cols, scene.widthM / Math.max(1, cols));
  const whyList = (Object.keys(why) as Why[]).map((w) => `${why[w]} ${WHY_TEXT[w]}`);
  const pts: PtRow[] = plan.route.map((i, n) => ({ n: n + 1, cell: `ряд ${plan.points[i].row}, кол. ${plan.points[i].col}`, l: plan.points[i].liters }));
  return (
    <Card
      icon={<Plane size={15} />}
      title={isPlan ? `Предписание: ${plan.points.length} точек` : 'Сплошная обработка'}
      hintAt="left"
      hint={<>Оценка модели сноса на этом снимке при текущем ветре, не полевое измерение. В независимых испытаниях точечное распыление гербицида экономило 43-59% (UAEX 2025, соя).</>}
    >
      <DataTable label="Сравнение" sortable={false} data={rows} columns={isPlan ? PLAN_COLS : PLAN_COLS.slice(0, 2)} rowKey={(r) => r.k} />
      {isPlan && plan.naive && (
        <p className="mt-3 text-[13px] leading-snug text-ink-2">
          Облако сносит на {ru(plan.shift.meters, 0)} м, поэтому точки выпуска сдвинуты против ветра.
        </p>
      )}
      {isPlan && plan.bloom && plan.bloom.level === 'warn' && (
        <p className="mt-3 flex gap-2 text-[13px] leading-snug text-ink">
          <TriangleAlert size={14} className="mt-0.5 shrink-0 text-plume" />
          {plan.bloom.text}
        </p>
      )}
      {isPlan && plan.untreated.length > 0 && (
        <p className="mt-3 text-[13px] leading-snug text-ink-2">
          Не трогаем {plan.untreated.length} {cellsWord(plan.untreated.length)} очагов
          {whyList.length > 1 ? `: ${whyList.join(', ')}.${why.hive ? ' У ульев облако задело бы пчёл.' : ''}` : whyList.length === 1 ? ` ${WHY_TEXT[Object.keys(why)[0] as Why]}${why.hive ? ': облако задело бы пчёл' : ''}.` : '.'}
          {' '}На карте крестик, вручную или биопрепаратом.
        </p>
      )}
      {isPlan && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={journal} className="lg-chip press focus-ring flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-ink hover:text-ink">
            {copied ? <Check size={14} className="text-leaf" /> : <ClipboardCopy size={14} />}
            {copied ? 'Скопировано' : 'Журнал пасечнику'}
          </button>
          <span className="ml-auto flex items-center gap-0.5" title={blocked ? 'Культура цветёт: задание для дрона недопустимо до конца цветения' : 'Скачать предписание для дрона'}>
            {blocked && <span className="mr-1 text-[13px] text-plume">недопустимо:</span>}
            {(['kml', 'geojson', 'csv'] as const).map((k) => (
              <button key={k} type="button" disabled={blocked} onClick={() => onExport(k)} className="focus-ring rounded-[6px] px-1 py-1 text-[13px] font-medium text-ink-2 transition-colors hover:text-ink disabled:text-ink-3 disabled:line-through disabled:hover:text-ink-3 max-lg:min-h-9" aria-label={`Скачать предписание ${k === 'geojson' ? 'GeoJSON' : k.toUpperCase()}${blocked ? ': недопустимо, культура цветёт' : ''}`}>
                {k === 'geojson' ? 'GeoJSON' : k.toUpperCase()}
              </button>
            ))}
          </span>
        </div>
      )}
      {isPlan && pts.length > 0 && (
        <div className="mt-4 border-t border-line pt-2">
          <DataTable label="Точки выпуска" data={pts} columns={PT_COLS} rowKey={(r) => String(r.n)} />
        </div>
      )}
    </Card>
  );
}

type PlanRow = { k: string; a: string; n: string; c: string };
const PLAN_COLS: Col<PlanRow>[] = [
  { id: 'k', accessorKey: 'k', header: '', cell: (c) => <span className="text-ink-2">{c.getValue() as string}</span> },
  { id: 'a', accessorKey: 'a', header: 'Сплошная', meta: { num: true }, cell: (c) => <span className="text-ink-2">{c.getValue() as string}</span> },
  { id: 'n', accessorKey: 'n', header: 'Без учёта ветра', meta: { num: true }, cell: (c) => <span className="text-ink-2">{c.getValue() as string}</span> },
  { id: 'c', accessorKey: 'c', header: 'DriftWise', meta: { num: true }, cell: (c) => <span className="text-ink">{c.getValue() as string}</span> },
];
type PtRow = { n: number; cell: string; l: number };
const PT_COLS: Col<PtRow>[] = [
  { id: 'n', accessorKey: 'n', header: 'Точка', meta: { num: true, cls: 'w-16' }, cell: (c) => <span className="text-ink-3">{c.getValue() as number}</span> },
  { id: 'cell', accessorKey: 'cell', header: 'Место на сетке', cell: (c) => <span className="text-ink-2 num">{c.getValue() as string}</span> },
  { id: 'l', accessorKey: 'l', header: 'Раствор, л', meta: { num: true }, cell: (c) => lit(c.getValue() as number) },
];
