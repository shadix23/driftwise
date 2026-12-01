import { AnimatePresence, motion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { Bug, Check, ClipboardCopy, Download, Droplets, Eye, Flower2, Info, Leaf, Plane, Sparkles, TriangleAlert, Wind } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Diagnosis, Droplet, Kernel, Plan, Scene, VisionResult } from '../engine/types';
import { CLASS_INFO } from '../engine/vision';
import { DROPLET_LABEL } from '../engine/drift';
import { dirName } from '../engine/weather';
import type { Mode, Stage } from './MapStage';

const ru = (x: number, d = 0) => x.toLocaleString('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });

export function Card({ icon, title, kicker, children, active = true, right }: { icon: ReactNode; title: string; kicker: string; children: ReactNode; active?: boolean; right?: ReactNode }) {
  return (
    <motion.section
      layout="position"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: active ? 1 : 0.55, y: 0 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="card p-4 sm:p-5"
    >
      <header className="mb-3 flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-[10px] bg-night text-pollen">{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-medium uppercase tracking-[0.09em] text-ink-3">{kicker}</div>
          <h2 className="text-[15.5px] font-semibold leading-tight text-ink">{title}</h2>
        </div>
        {right}
      </header>
      {children}
    </motion.section>
  );
}

function Stat({ label, value, unit, tone = 'ink' }: { label: string; value: ReactNode; unit?: string; tone?: 'ink' | 'rust' | 'mist' | 'plume' }) {
  const toneCls = { ink: 'text-ink', rust: 'text-rust', mist: 'text-mist', plume: 'text-plume' }[tone];
  return (
    <div className="min-w-0 rounded-xl bg-surface-2 px-3 py-2.5">
      <div className="truncate text-[11.5px] text-ink-3">{label}</div>
      <div className={`mt-0.5 font-display text-[20px] font-medium leading-none num ${toneCls}`}>
        {value}
        {unit && <span className="ml-1 font-sans text-[12px] font-normal text-ink-3">{unit}</span>}
      </div>
    </div>
  );
}

export function VisionCard({ vision, scene }: { vision: VisionResult; scene: Scene }) {
  const haTotal = (scene.widthM * scene.heightM) / 1e4;
  const sickHa = vision.stressShare * haTotal;
  return (
    <Card icon={<Eye size={16} />} kicker="Шаг 1. Зрение" title="Растения и очаги на снимке">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Растения" value={<NumberFlow value={Math.round(vision.vegCover * 100)} />} unit="%" />
        <Stat label="Очагов" value={<NumberFlow value={vision.detections.length} />} tone="rust" />
        <Stat label="Поражено" value={scene.widthM >= 100 ? ru(sickHa, 2) : ru(sickHa * 1e4, 0)} unit={scene.widthM >= 100 ? 'га' : 'м²'} tone="rust" />
      </div>
      <ul className="mt-3 divide-y divide-line/70">
        {vision.detections.slice(0, 6).map((d, i) => (
          <motion.li key={d.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.05 }} className="flex items-center gap-3 py-2">
            <span className="w-7 font-mono text-[12px] text-ink-3">{d.id}</span>
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: CLASS_INFO[d.cls].color }} />
            <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{CLASS_INFO[d.cls].label}</span>
            <span className="font-mono text-[12px] text-ink-3 num">{ru(d.areaM2, 0)} м²</span>
            <span className="relative h-1.5 w-14 overflow-hidden rounded-full bg-line" title={`тяжесть ${Math.round(d.severity * 100)}%`}>
              <span className="absolute inset-y-0 left-0 rounded-full bg-rust" style={{ width: `${Math.round(d.severity * 100)}%` }} />
            </span>
          </motion.li>
        ))}
        {vision.detections.length === 0 && <li className="py-2 text-[13.5px] text-ink-3">Очагов не найдено: обработка не нужна.</li>}
      </ul>
      <p className="mt-2 font-mono text-[11px] leading-relaxed text-ink-3">
        ExG + порог Оцу {ru(vision.otsu, 3)}, HSV-правила, связные компоненты | {vision.w}x{vision.h} px | {ru(vision.ms, 0)} мс в браузере
      </p>
    </Card>
  );
}

export function DiagnosisCard({ diag, loading }: { diag: Diagnosis | null; loading: boolean }) {
  const badge = diag?.source === 'vlm' ? { t: `VLM онлайн`, c: 'bg-mist-soft text-mist' } : diag?.source === 'cache' ? { t: 'ответ VLM из кэша', c: 'bg-pollen-soft text-pollen-ink' } : { t: 'офлайн-оценка', c: 'bg-line text-ink-2' };
  return (
    <Card icon={<Sparkles size={16} />} kicker="Шаг 2. Диагноз" title="Что с растениями" right={diag && <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-medium ${badge.c}`}>{badge.t}</span>}>
      <AnimatePresence mode="wait">
        {loading || !diag ? (
          <motion.div key="sk" exit={{ opacity: 0 }} className="space-y-2" aria-busy="true" aria-label="VLM смотрит снимок">
            <div className="flex items-center gap-2 text-[13px] text-ink-3">
              <span className="size-2 animate-pulse rounded-full bg-pollen" /> VLM смотрит снимок и выводы зрения
            </div>
            {[92, 78, 64].map((w) => (
              <div key={w} className="h-3 animate-pulse rounded bg-surface-2" style={{ width: `${w}%` }} />
            ))}
          </motion.div>
        ) : (
          <motion.div key="d" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3">
            <p className="text-[14px] leading-relaxed text-ink-2">{diag.summary}</p>
            <ul className="space-y-2">
              {diag.items.map((it) => (
                <li key={it.name} className="rounded-xl bg-surface-2 px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <Bug size={14} className="text-rust" />
                    <span className="flex-1 text-[13.5px] font-medium text-ink">{it.name}</span>
                    <span className="font-mono text-[12px] text-ink-3 num">{Math.round(it.confidence * 100)}%</span>
                  </div>
                  <p className="mt-1 text-[12.5px] leading-snug text-ink-3">{it.evidence}</p>
                </li>
              ))}
            </ul>
            <div className="text-[13px] leading-snug text-ink-2">
              <span className="font-medium text-ink">Обработка: </span>
              {diag.treatment}
            </div>
            <div className="flex gap-2 rounded-xl border border-pollen/50 bg-pollen-soft px-3 py-2.5 text-[13px] leading-snug text-pollen-ink">
              <Flower2 size={16} className="mt-0.5 shrink-0" />
              <span>{diag.beeNote}</span>
            </div>
            {diag.model && <p className="font-mono text-[11px] text-ink-3">{diag.model}</p>}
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
  onWind: (v: number) => void;
  onDir: (v: number) => void;
  onH: (v: number) => void;
  onDroplet: (d: Droplet) => void;
  onAuto: () => void;
  active: boolean;
};

export function DriftCard(p: DriftProps) {
  const vent = p.scene.windSource === 'ventilation';
  return (
    <Card
      icon={<Wind size={16} />}
      kicker="Шаг 3. Снос облака"
      title="Куда уйдёт препарат"
      active={p.active}
      right={
        p.manual ? (
          <button type="button" onClick={p.onAuto} className="press focus-ring rounded-full border border-line px-2.5 py-1 text-[11.5px] text-ink-2 hover:bg-surface-2">
            по прогнозу
          </button>
        ) : (
          <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[11.5px] text-ink-3">из прогноза</span>
        )
      }
    >
      <div className="space-y-3">
        <Slider label={vent ? 'Поток вентиляции' : 'Ветер на 10 м'} value={p.wind} min={0.2} max={vent ? 2 : 8} step={0.1} unit="м/с" onChange={p.onWind} />
        <Slider label="Откуда дует" value={p.windDir} min={0} max={359} step={1} unit={`° ${dirName(p.windDir)}`} onChange={p.onDir} fmt={(v) => String(Math.round(v))} />
        <Slider label="Высота выпуска" value={p.releaseH} min={0.5} max={6} step={0.1} unit="м" onChange={p.onH} />
        <div>
          <div className="mb-1.5 text-[12.5px] text-ink-3">Капли</div>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Размер капель">
            {(['fine', 'medium', 'coarse'] as Droplet[]).map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={p.droplet === d}
                onClick={() => p.onDroplet(d)}
                className={`press focus-ring relative rounded-[9px] py-1.5 text-[12.5px] ${p.droplet === d ? 'text-surface' : 'text-ink-2 hover:text-ink'}`}
              >
                {p.droplet === d && <motion.span layoutId="drop-pill" className="absolute inset-0 rounded-[9px] bg-night" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                <span className="relative">{DROPLET_LABEL[d]}</span>
              </button>
            ))}
          </div>
        </div>
        {p.kernel && (
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Медиана сноса" value={ru(p.kernel.medianM, p.kernel.medianM < 10 ? 1 : 0)} unit="м" />
            <Stat label="90% капель" value={ru(p.kernel.p90M, 0)} unit="м" tone={p.kernel.p90M > 40 ? 'plume' : 'ink'} />
            <Stat label="Улетает" value={ru(p.kernel.escaped * 100, 1)} unit="%" tone={p.kernel.escaped > 0.05 ? 'plume' : 'ink'} />
          </div>
        )}
        <p className="text-[11.5px] leading-snug text-ink-3">
          Упрощённая модель: 2 400 капель, логнормальный спектр, оседание по размеру, логарифмический профиль ветра, турбулентность и поток от винтов. Не заменяет AGDISP.
        </p>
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
        style={{ background: `linear-gradient(90deg, var(--color-ink) ${pct}%, var(--color-line) ${pct}%)` }}
      />
    </label>
  );
}

export function PlanCard({ plan, scene, mode, onMode, stage }: { plan: Plan; scene: Scene; mode: Mode; onMode: (m: Mode) => void; stage: Stage }) {
  const b = plan.blanket;
  const s = plan.smart;
  const saveL = b.liters ? 1 - s.liters / b.liters : 0;
  const beeCut = b.beeLoad > 1e-6 ? 1 - s.beeLoad / b.beeLoad : 0;
  const [copied, setCopied] = useState(false);
  const isPlan = stage === 'plan';
  const unitL = s.liters < 20 && b.liters < 200 ? 1 : 0;

  const journal = () => {
    const lines = [
      `Smart Bloom: журнал обработки`,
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
  const csv = () => {
    const cellM = scene.widthM / 48;
    const rows = ['n,x_m,y_m,target_x_m,target_y_m,liters', ...plan.route.map((i, n) => {
      const pt = plan.points[i];
      return [n + 1, ((pt.col + 0.5) * cellM).toFixed(1), ((pt.row + 0.5) * cellM).toFixed(1), ((pt.hitCol + 0.5) * cellM).toFixed(1), ((pt.hitRow + 0.5) * cellM).toFixed(1), pt.liters.toFixed(2)].join(',');
    })];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv' }));
    a.download = `smart-bloom-${scene.id}-prescription.csv`;
    a.click();
  };

  return (
    <Card
      icon={<Plane size={16} />}
      kicker="Шаг 4. Предписание"
      title={isPlan ? `${plan.points.length} точек выпуска по маршруту` : 'Сплошная обработка: так делают сейчас'}
      right={
        isPlan && (
          <div className="grid grid-cols-2 gap-0.5 rounded-full bg-surface-2 p-0.5 text-[11.5px]" role="radiogroup" aria-label="Режим карты">
            {(['blanket', 'smart'] as Mode[]).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => onMode(m)} className={`press focus-ring relative rounded-full px-2.5 py-1 ${mode === m ? 'text-surface' : 'text-ink-2'}`}>
                {mode === m && <motion.span layoutId="mode-pill" className={`absolute inset-0 rounded-full ${m === 'smart' ? 'bg-mist' : 'bg-plume'}`} transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                <span className="relative">{m === 'smart' ? 'Наше' : 'Сплошное'}</span>
              </button>
            ))}
          </div>
        )
      }
    >
      {isPlan && (
        <div className="mb-3 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-night p-3.5 text-surface">
            <div className="text-[11.5px] text-surface/60">Раствора меньше</div>
            <div className="mt-1 font-display text-[30px] font-medium leading-none text-mist-soft num">
              <NumberFlow value={Math.round(saveL * 100)} prefix="-" suffix="%" />
            </div>
          </div>
          <div className="rounded-2xl bg-night p-3.5 text-surface">
            <div className="text-[11.5px] text-surface/60">Нагрузка на зоны пчёл</div>
            <div className="mt-1 font-display text-[30px] font-medium leading-none text-pollen num">
              <NumberFlow value={Math.round(beeCut * 100)} prefix="-" suffix="%" />
            </div>
          </div>
        </div>
      )}
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left text-[11.5px] text-ink-3">
            <th className="pb-1.5 font-normal">Модель на этом снимке</th>
            <th className="pb-1.5 text-right font-normal">Сплошное</th>
            <th className="pb-1.5 text-right font-normal">{isPlan ? 'Smart Bloom' : ''}</th>
          </tr>
        </thead>
        <tbody className="num">
          <Row k="Рабочий раствор" a={`${ru(b.liters, unitL)} л`} c={isPlan ? `${ru(s.liters, 1)} л` : ''} />
          <Row k="Площадь обработки" a={`${ru(b.areaHa, 2)} га`} c={isPlan ? `${ru(s.areaHa, 2)} га` : ''} />
          <Row k="Доля на очагах" a={`${ru(b.onTarget * 100, 0)}%`} c={isPlan ? `${ru(s.onTarget * 100, 0)}%` : ''} good={isPlan} />
          <Row k="Покрытие очагов" a={`${ru(b.coverage * 100, 0)}%`} c={isPlan ? `${ru(s.coverage * 100, 0)}%` : ''} />
          <Row k="Нагрузка на зоны пчёл" a="100" c={isPlan ? ru(b.beeLoad > 1e-6 ? (s.beeLoad / b.beeLoad) * 100 : 0, 1) : ''} good={isPlan} />
          <Row k="Улетает за поле" a={`${ru(b.offField * 100, 1)}%`} c={isPlan ? `${ru(s.offField * 100, 1)}%` : ''} />
        </tbody>
      </table>
      {isPlan && plan.untreated.length > 0 && (
        <div className="mt-3 flex gap-2 rounded-xl bg-pollen-soft px-3 py-2.5 text-[12.5px] leading-snug text-pollen-ink">
          <TriangleAlert size={15} className="mt-0.5 shrink-0" />
          <span>
            {plan.untreated.length} кл. очагов слишком близко к ульям или цветению: облако задело бы их. Отмечены крестиком, обработать вручную или биопрепаратом.
          </span>
        </div>
      )}
      {isPlan && (
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={journal} className="press focus-ring flex flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-[13px] font-medium text-ink hover:bg-surface">
            {copied ? <Check size={15} className="text-mist" /> : <ClipboardCopy size={15} />}
            {copied ? 'Скопировано' : 'Журнал для пасечника'}
          </button>
          <button type="button" onClick={csv} className="press focus-ring flex items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-[13px] font-medium text-ink hover:bg-surface" aria-label="Скачать предписание CSV">
            <Download size={15} /> CSV
          </button>
        </div>
      )}
      <p className="mt-2 flex gap-1.5 text-[11.5px] leading-snug text-ink-3">
        <Info size={13} className="mt-0.5 shrink-0" />
        Оценка модели сноса на этом снимке при текущем ветре, не полевое измерение. В независимых испытаниях точечное распыление гербицида экономило 43-76% (UAEX 2025, Iowa State 2024).
      </p>
    </Card>
  );
}

function Row({ k, a, c, good }: { k: string; a: string; c: string; good?: boolean }) {
  return (
    <tr className="border-t border-line/70">
      <td className="py-1.5 text-ink-2">{k}</td>
      <td className="py-1.5 text-right font-mono text-[12.5px] text-plume">{a}</td>
      <td className={`py-1.5 text-right font-mono text-[12.5px] ${good ? 'font-medium text-mist' : 'text-ink'}`}>{c}</td>
    </tr>
  );
}

export const Icons = { Leaf, Droplets };
