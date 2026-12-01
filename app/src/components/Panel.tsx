import { AnimatePresence, motion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { Check, ChevronDown, ClipboardCopy, Download, Eye, Flower2, Plane, Sparkles, TriangleAlert, Wind } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Diagnosis, Droplet, Kernel, Plan, Scene, VisionResult } from '../engine/types';
import { CLASS_INFO } from '../engine/vision';
import { DROPLET_LABEL } from '../engine/drift';
import { dirName } from '../engine/weather';
import type { Mode, Stage } from './MapStage';
import { Hint, Ring } from './ui';

const ru = (x: number, d = 0) => x.toLocaleString('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });

export function Card({ icon, title, children, right, hint }: { icon: ReactNode; title: string; children: ReactNode; right?: ReactNode; hint?: ReactNode }) {
  return (
    <motion.section layout="position" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }} className="card p-4 sm:p-5">
      <header className="mb-3.5 flex items-center gap-2.5">
        <span className="grid size-7 place-items-center rounded-[10px] bg-leaf-soft text-leaf">{icon}</span>
        <h2 className="min-w-0 flex-1 truncate font-display text-[15px] font-semibold text-ink">{title}</h2>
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
      <div className={`font-mono text-[40px] font-medium leading-none tracking-[-0.03em] num ${tone}`}>
        {value}
        {unit && <span className="ml-1.5 font-sans text-[15px] font-normal tracking-normal text-ink-3">{unit}</span>}
      </div>
      <div className="mt-1.5 text-[12px] text-ink-3">{label}</div>
    </div>
  );
}

function Mini({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="text-right">
      <div className="font-mono text-[15px] text-ink num">{v}</div>
      <div className="text-[11px] text-ink-3">{k}</div>
    </div>
  );
}

export function VisionCard({ vision, scene }: { vision: VisionResult; scene: Scene }) {
  const haTotal = (scene.widthM * scene.heightM) / 1e4;
  const sickHa = vision.stressShare * haTotal;
  const big = scene.widthM >= 100;
  return (
    <Card icon={<Eye size={15} />} title="Очаги" hint={<>ExG, порог Оцу {ru(vision.otsu, 3)}, HSV-правила, связные компоненты. Снимок {vision.w}x{vision.h} px, {ru(vision.ms, 0)} мс в браузере, без сервера.</>}>
      <div className="flex items-end justify-between gap-3">
        <Big value={big ? ru(sickHa, 2) : ru(sickHa * 1e4, 0)} unit={big ? 'га' : 'м²'} label="поражено" tone="text-rust" />
        <div className="flex gap-5 pb-1">
          <Mini k="очагов" v={<NumberFlow value={vision.detections.length} />} />
          <Mini k="растения" v={<NumberFlow value={Math.round(vision.vegCover * 100)} suffix="%" />} />
        </div>
      </div>
      <ul className="mt-4 divide-y divide-line">
        {vision.detections.slice(0, 6).map((d, i) => (
          <motion.li key={d.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.05 }} className="flex items-center gap-3 py-2" title={`тяжесть ${Math.round(d.severity * 100)}%`}>
            <span className="w-6 font-mono text-[11.5px] text-ink-3">{d.id}</span>
            <span className="size-2 shrink-0 rounded-full" style={{ background: CLASS_INFO[d.cls].color, boxShadow: `0 0 8px ${CLASS_INFO[d.cls].color}` }} />
            <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{CLASS_INFO[d.cls].label}</span>
            <span className="font-mono text-[12px] text-ink-3 num">{ru(d.areaM2, 0)} м²</span>
          </motion.li>
        ))}
        {vision.detections.length === 0 && <li className="py-2 text-[13.5px] text-ink-3">Очагов нет</li>}
      </ul>
    </Card>
  );
}

export function DiagnosisCard({ diag, loading }: { diag: Diagnosis | null; loading: boolean }) {
  const badge = diag?.source === 'vlm' ? { t: 'VLM', c: 'bg-leaf-soft text-leaf' } : diag?.source === 'cache' ? { t: 'VLM, кэш', c: 'bg-pollen-soft text-pollen' } : { t: 'офлайн', c: 'bg-surface-2 text-ink-3' };
  const [top, ...rest] = diag?.items ?? [];
  return (
    <Card
      icon={<Sparkles size={15} />}
      title="Диагноз"
      hint={diag ? <>{diag.summary}{diag.model ? <span className="mt-1 block font-mono text-[11px] text-ink-3">{diag.model}</span> : null}</> : undefined}
      right={diag && <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-medium ${badge.c}`}>{badge.t}</span>}
    >
      <AnimatePresence mode="wait">
        {loading || !diag ? (
          <motion.div key="sk" exit={{ opacity: 0 }} className="flex items-center gap-4" aria-busy="true" aria-label="VLM смотрит снимок">
            <div className="size-[76px] animate-pulse rounded-full border-[7px] border-surface-2" />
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
                <Ring value={top.confidence} size={76} stroke={7} color="var(--color-rust)" label={top.name} />
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold leading-snug text-ink">{top.name}</div>
                  <div className="mt-1 flex items-center gap-1 text-[12px] text-ink-3">
                    уверенность модели
                    <Hint side="right" label="Что видно на снимке">{top.evidence}</Hint>
                  </div>
                </div>
              </div>
            )}
            {rest.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
                {rest.map((it) => (
                  <li key={it.name} className="flex items-center gap-3" title={it.evidence}>
                    <Ring value={it.confidence} size={34} stroke={3.5} color="var(--color-plume)" label={it.name} big={false} />
                    <span className="min-w-0 flex-1 text-[13px] leading-snug text-ink-2">{it.name}</span>
                  </li>
                ))}
              </ul>
            )}
            <details className="group mt-3 rounded-xl bg-surface-2 px-3 py-2.5 text-[13px]">
              <summary className="flex cursor-pointer list-none items-center gap-2 font-medium text-ink [&::-webkit-details-marker]:hidden">
                <Flower2 size={15} className="text-pollen" /> Обработка и пчёлы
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
          <button type="button" onClick={p.onAuto} className="press focus-ring rounded-full border border-line-2 px-2.5 py-1 text-[11.5px] text-ink-2 hover:bg-surface-2 max-lg:min-h-9">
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
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Размер капель">
          {(['fine', 'medium', 'coarse'] as Droplet[]).map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={p.droplet === d}
              onClick={() => p.onDroplet(d)}
              className={`press focus-ring relative rounded-[9px] py-1.5 text-[12.5px] max-lg:min-h-10 ${p.droplet === d ? 'text-bg' : 'text-ink-2 hover:text-ink'}`}
            >
              {p.droplet === d && <motion.span layoutId="drop-pill" className="absolute inset-0 rounded-[9px] bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
              <span className="relative">{DROPLET_LABEL[d]}</span>
            </button>
          ))}
        </div>
      </div>
    </Card>
  );
}

function Slider({ label, value, min, max, step, unit, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="block">
      <div className="mb-1 flex items-baseline justify-between text-[12.5px]">
        <span className="text-ink-3">{label}</span>
        <span className="font-mono text-ink num">
          {fmt ? fmt(value) : value.toFixed(1).replace('.', ',')} {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="sb-range w-full"
        style={{ background: `linear-gradient(90deg, var(--color-leaf) ${pct}%, rgba(255,255,255,0.1) ${pct}%)` }}
      />
    </label>
  );
}

export function PlanCard({ plan, scene, mode, onMode, stage, riskB, riskS, onExport }: { plan: Plan; scene: Scene; mode: Mode; onMode: (m: Mode) => void; stage: Stage; riskB: number; riskS: number; onExport: (k: 'kml' | 'geojson' | 'csv') => void }) {
  const b = plan.blanket;
  const s = plan.smart;
  const saveL = b.liters ? 1 - s.liters / b.liters : 0;
  const beeCut = b.beeLoad > 1e-6 ? 1 - s.beeLoad / b.beeLoad : 0;
  const [copied, setCopied] = useState(false);
  const isPlan = stage === 'plan';
  const unitL = s.liters < 20 && b.liters < 200 ? 1 : 0;

  const journal = () => {
    const lines = [
      `DriftWise: журнал обработки`,
      `Участок: ${scene.title}, ${scene.place}`,
      `Точек выпуска: ${plan.points.length}, раствор ${ru(s.liters, 1)} л вместо ${ru(b.liters, 0)} л при сплошной обработке`,
      `Буфер ульев ${Math.round(scene.widthM * 0.08)} м: препарат не направляется`,
      ...plan.route.map((i, n) => {
        const pt = plan.points[i];
        return `${n + 1}. клетка ${pt.col}:${pt.row}, ${ru(pt.liters, 2)} л`;
      }),
    ];
    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };
  const beeLeft = b.beeLoad > 1e-6 ? (s.beeLoad / b.beeLoad) * 100 : 0;
  return (
    <Card
      icon={<Plane size={15} />}
      title={isPlan ? `Предписание: ${plan.points.length} точек` : 'Сплошная обработка'}
      hint={<>Оценка модели сноса на этом снимке при текущем ветре, не полевое измерение. В независимых испытаниях точечное распыление гербицида экономило 43-76% (UAEX 2025, Iowa State 2024).</>}
      right={
        isPlan && (
          <div className="grid grid-cols-2 gap-0.5 rounded-full bg-surface-2 p-0.5 text-[11.5px]" role="radiogroup" aria-label="Режим карты">
            {(['blanket', 'smart'] as Mode[]).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => onMode(m)} className={`press focus-ring relative rounded-full px-2.5 py-1 max-lg:min-h-9 max-lg:px-3.5 ${mode === m ? 'text-bg' : 'text-ink-2'}`}>
                {mode === m && <motion.span layoutId="mode-pill" className={`absolute inset-0 rounded-full ${m === 'smart' ? 'bg-leaf' : 'bg-plume'}`} transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                <span className="relative">{m === 'smart' ? 'DriftWise' : 'Сплошное'}</span>
              </button>
            ))}
          </div>
        )
      }
    >
      {isPlan && (
        <div className="mb-4 flex items-end justify-between gap-3">
          <Big value={<NumberFlow value={Math.round(saveL * 100)} prefix="-" suffix="%" />} label="раствора" tone="text-leaf" />
          <div className="flex items-center gap-2.5 pb-1" title={`Пчелиный риск-балл: ${riskB} при сплошной, ${riskS} по предписанию. Нагрузка на зоны пчёл -${Math.round(beeCut * 100)}%`}>
            <div className="text-right">
              <div className="font-mono text-[15px] text-ink num">
                <span className="mr-1.5 text-ink-3 line-through decoration-1">{riskB}</span>
                <NumberFlow value={riskS} />
              </div>
              <div className="text-[11px] text-ink-3">риск для пчёл</div>
            </div>
            <Flower2 size={18} className="text-pollen" />
          </div>
        </div>
      )}
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left text-[11px] text-ink-3">
            <th className="pb-1.5 font-normal" />
            <th className="pb-1.5 text-right font-normal">Сплошное</th>
            <th className="pb-1.5 text-right font-normal">{isPlan ? 'DriftWise' : ''}</th>
          </tr>
        </thead>
        <tbody className="num">
          <Row k="Раствор" a={`${ru(b.liters, unitL)} л`} c={isPlan ? `${ru(s.liters, 1)} л` : ''} />
          <Row k="Площадь" a={`${ru(b.areaHa, 2)} га`} c={isPlan ? `${ru(s.areaHa, 2)} га` : ''} />
          <Row k="На очагах" a={`${ru(b.onTarget * 100, 0)}%`} c={isPlan ? `${ru(s.onTarget * 100, 0)}%` : ''} good={isPlan} />
          <Row k="Покрытие очагов" a={`${ru(b.coverage * 100, 0)}%`} c={isPlan ? `${ru(s.coverage * 100, 0)}%` : ''} />
          <Row k="Зоны пчёл" a="100" c={isPlan ? ru(beeLeft, 1) : ''} good={isPlan} />
          <Row k="За поле" a={`${ru(b.offField * 100, 1)}%`} c={isPlan ? `${ru(s.offField * 100, 1)}%` : ''} />
        </tbody>
      </table>
      {isPlan && plan.untreated.length > 0 && (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-pollen-soft px-3 py-2 text-[12.5px] text-pollen-ink">
          <TriangleAlert size={15} className="shrink-0" />
          <span className="flex-1">{plan.untreated.length} у ульев не трогаем</span>
          <Hint>Эти клетки очагов слишком близко к ульям или цветению: облако задело бы их. На карте отмечены крестиком, обработать вручную или биопрепаратом.</Hint>
        </div>
      )}
      {isPlan && (
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={journal} className="press focus-ring flex flex-1 items-center justify-center gap-2 rounded-xl border border-line-2 bg-surface-2 px-3 py-2.5 text-[13px] font-medium text-ink hover:bg-[#22302A]">
            {copied ? <Check size={15} className="text-leaf" /> : <ClipboardCopy size={15} />}
            {copied ? 'Скопировано' : 'Журнал пасечнику'}
          </button>
          {(['kml', 'geojson', 'csv'] as const).map((k) => (
            <button key={k} type="button" onClick={() => onExport(k)} className="press focus-ring flex items-center justify-center gap-1.5 rounded-[12px] bg-forest px-2.5 py-2.5 font-mono text-[12px] font-medium uppercase text-forest-btn hover:brightness-110" aria-label={`Скачать предписание ${k}`}>
              <Download size={13} /> {k === 'geojson' ? 'json' : k}
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

function Row({ k, a, c, good }: { k: string; a: string; c: string; good?: boolean }) {
  return (
    <tr className="border-t border-line">
      <td className="py-1.5 text-ink-2">{k}</td>
      <td className="py-1.5 text-right font-mono text-[12.5px] text-plume">{a}</td>
      <td className={`py-1.5 text-right font-mono text-[12.5px] ${good ? 'font-medium text-leaf' : 'text-ink'}`}>{c}</td>
    </tr>
  );
}
