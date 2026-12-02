// Мелкие части режима «Теплица» в языке поля: мини-схема потока, гейдж шмелей, окно обработки на сутках,
// круглые кнопки и чипы карты, список действий по часам (как «Прогноз 48 ч»).
import { useEffect, useRef, type ReactNode } from 'react';
import { Droplets, Flame, Hexagon, Lightbulb, SprayCan, Sprout, Sun, Wind } from 'lucide-react';
import { Icon3D } from '../components/Dash';
import { hhmm, type BeePlan } from '../engine/greenhouse/bees.ts';
import type { ActionKind, ClimateReport } from '../engine/greenhouse/climate.ts';
import type { ClimateHour, VentMode } from '../engine/greenhouse/types.ts';

/** мини-схема потока: контур теплицы с рядами, как воздух ходит в выбранном режиме */
export function VentMini({ mode, active }: { mode: VentMode; active: boolean }) {
  const rows = [9, 15, 21, 27, 33];
  return (
    <svg viewBox="0 0 120 42" className="my-2 h-16 w-full" preserveAspectRatio="xMidYMid meet" aria-hidden>
      <rect x="1" y="2" width="118" height="38" rx="5" fill="none" stroke="var(--color-line-2)" strokeWidth="0.8" />
      {rows.map((y) => (
        <line key={y} x1="12" x2="108" y1={y + 1} y2={y + 1} stroke="var(--color-ink-4)" strokeWidth="2.2" strokeLinecap="round" />
      ))}
      {active && mode === 'haf' && (
        <g fill="none" stroke="var(--color-ink)" strokeWidth="1.1" strokeLinecap="round" className="gh-mini">
          <path d="M18 7 H100 Q112 7 112 21 Q112 35 100 35 H18 Q8 35 8 21 Q8 7 18 7" strokeDasharray="5 4" />
          <path d="M60 4.5 l3 2.5 -3 2.5 M60 32.5 l-3 2.5 3 2.5" strokeDasharray="none" />
        </g>
      )}
      {active && mode === 'vent' && (
        <g fill="none" stroke="var(--color-ink)" strokeWidth="1.1" strokeLinecap="round" className="gh-mini">
          {[30, 60, 90].map((x) => (
            <g key={x}>
              <path d={`M${x} 36 V8`} strokeDasharray="4 4" />
              <path d={`M${x - 3} 8 l3 -4 3 4`} strokeDasharray="none" />
            </g>
          ))}
        </g>
      )}
      {active && mode === 'off' && (
        <g fill="var(--color-ink-2)">
          {[24, 48, 72, 96].flatMap((x) => [12, 24, 30].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="0.9" />))}
        </g>
      )}
    </svg>
  );
}

/** риск для шмелей: дуга 0-5% выпуска в буфере ульев; до 0,5% зелёная, до 2% светлая, выше коралловая */
export function BeeGauge({ v }: { v: number | null }) {
  const R = 40;
  const len = Math.PI * R;
  const p = v === null ? 0 : Math.min(1, Math.max(0, v / 5));
  const c = v === null ? 'var(--color-ink-4)' : v > 2 ? 'var(--color-plume)' : v > 0.5 ? 'var(--color-ink)' : 'var(--color-leaf)';
  const d = `M10 50 A${R} ${R} 0 0 1 90 50`;
  return (
    <svg viewBox="0 0 100 54" className="mx-auto my-1 h-[88px] w-full max-w-[200px]" aria-hidden>
      <path d={d} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="9" />
      <path d="M2 50 A48 48 0 0 1 98 50" fill="none" stroke="var(--color-line-2)" strokeWidth="0.6" />
      {v !== null && <path d={d} fill="none" stroke={c} strokeWidth="9" strokeDasharray={`${Math.max(1.2, p * len)} ${len}`} />}
      <text x="19" y="54" textAnchor="middle" fontSize="5" fill="var(--color-ink-3)">
        0
      </text>
      <text x="81" y="54" textAnchor="middle" fontSize="5" fill="var(--color-ink-3)">
        5%
      </text>
    </svg>
  );
}

/** окно обработки на шкале суток: ночь темнее, леток закрыт, обработка ярким отрезком (не короче 6 px), продувка пунктиром */
export function DayWindow({ climate, bees }: { climate: ClimateReport; bees: BeePlan | null }) {
  const W = 150;
  const x = (h: number) => 4 + (Math.min(24, Math.max(0, h)) / 24) * (W - 8);
  const sprayW = bees ? Math.max(5, x(bees.sprayTo) - x(bees.sprayFrom)) : 0;
  const mid = bees ? x(bees.sprayFrom) + sprayW / 2 : 0;
  return (
    <svg viewBox={`0 0 ${W} 54`} className="my-1 h-[76px] w-full" aria-hidden>
      {/* светлое время суток */}
      {climate.hours.map((e, i) => (e.day ? <rect key={i} x={x(e.hour)} y={24} width={x(e.hour + 1) - x(e.hour)} height={9} fill="rgba(255,255,255,0.07)" /> : null))}
      <rect x={4} y={24} width={W - 8} height={9} rx={4.5} fill="none" stroke="var(--color-line-2)" strokeWidth="0.7" />
      {[0, 6, 12, 18, 24].map((h) => (
        <text key={h} x={x(h)} y={46} textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'} fontSize="8" fill="var(--color-ink-3)">
          {String(h).padStart(2, '0')}
        </text>
      ))}
      {bees && (
        <>
          <line x1={x(bees.closeAt)} x2={x(bees.sprayFrom)} y1={28.5} y2={28.5} stroke="var(--color-ink-2)" strokeWidth="1.3" />
          <circle cx={x(bees.closeAt)} cy={28.5} r={1.8} fill="var(--color-ink-2)" />
          <line x1={x(bees.sprayFrom) + sprayW} x2={x(Math.min(24, bees.purgeTo))} y1={28.5} y2={28.5} stroke="var(--color-ink-2)" strokeWidth="1.3" strokeDasharray="1.6 1.6" />
          <rect x={x(bees.sprayFrom)} y={22} width={sprayW} height={13} rx={2.5} fill="var(--color-leaf)" />
          {/* выноска: сколько длится обработка */}
          <path d={`M${mid} 20 V13`} stroke="var(--color-leaf)" strokeWidth="0.8" />
          <text x={Math.min(W - 2, mid + 12)} y={9} textAnchor="end" fontSize="9.5" fill="var(--color-ink)">
            {Math.round(bees.sprayMin)} мин
          </text>
        </>
      )}
    </svg>
  );
}

export function Fab({ children, on, disabled, pressed, label }: { children: ReactNode; on: () => void; disabled?: boolean; pressed?: boolean; label: string }) {
  return (
    <button type="button" disabled={disabled} onClick={on} aria-pressed={pressed} aria-label={label} title={label} className="gs-fab press focus-ring grid size-12 place-items-center rounded-full disabled:opacity-40 max-lg:size-10">
      {children}
    </button>
  );
}

export function Chip({ on, onClick, icon, title, sub }: { on: boolean; onClick: () => void; icon: ReactNode; title: string; sub: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={`press focus-ring flex w-[124px] shrink-0 flex-col items-start gap-1.5 rounded-[16px] border px-3 pb-2.5 pt-2.5 text-left transition-colors ${on ? 'border-white/20 bg-[#3A4250] text-ink' : 'border-line bg-surface/90 text-ink-2 hover:bg-surface-2 hover:text-ink'}`}>
      <span aria-hidden>{icon}</span>
      <span className="w-full truncate text-[14px] leading-tight">{title},</span>
      <span className="-mt-1 w-full truncate text-[14px] leading-tight">{sub}</span>
    </button>
  );
}

export type ActRow = { id: string; at: number; title: string; note: string; tone: 'main' | 'warn' | 'plain'; icon: ReactNode; tab: 'bees' | 'climate' | 'plan' };

const KIND_ICON: Record<ActionKind, ReactNode> = {
  dehumid: <Droplets size={22} strokeWidth={1.5} />,
  cool: <Sun size={22} strokeWidth={1.5} />,
  heat: <Flame size={22} strokeWidth={1.5} />,
  light: <Lightbulb size={22} strokeWidth={1.5} />,
};

/** строки дня: климат по часам и, после плана, летки, обработка, продувка */
export function actionRows(climate: ClimateReport, bees: BeePlan | null, stops: number): ActRow[] {
  const out: ActRow[] = climate.actions.map((a, i) => ({ id: `c${i}`, at: a.from, title: a.text, note: `до ${String((a.to + 1) % 24).padStart(2, '0')}:00`, tone: 'plain', icon: KIND_ICON[a.kind], tab: 'climate' }));
  if (bees && bees.needed && bees.action !== 'none' && bees.action !== 'block') {
    const rm = bees.action === 'remove';
    out.push({ id: 'close', at: bees.closeAt, title: rm ? 'Вынести ульи' : 'Закрыть летки', note: 'шмели в улье', tone: 'plain', icon: <Hexagon size={22} strokeWidth={1.5} />, tab: 'bees' });
    out.push({ id: 'ret', at: bees.returnAt, title: rm ? 'Вернуть ульи' : 'Открыть летки', note: rm ? `через ${bees.days} дн.` : 'с первым светом', tone: 'plain', icon: <Hexagon size={22} strokeWidth={1.5} />, tab: 'bees' });
  }
  if (bees && bees.action === 'block') out.push({ id: 'block', at: bees.sprayFrom, title: 'Обработка', note: 'препарат нельзя', tone: 'warn', icon: <SprayCan size={22} strokeWidth={1.5} />, tab: 'bees' });
  else if (bees) {
    out.push({ id: 'spray', at: bees.sprayFrom, title: 'Обработка', note: `${stops} ${stops % 10 === 1 && stops % 100 !== 11 ? 'участок' : stops % 10 >= 2 && stops % 10 <= 4 && (stops % 100 < 12 || stops % 100 > 14) ? 'участка' : 'участков'}, ${Math.round(bees.sprayMin)} мин`, tone: 'main', icon: <SprayCan size={22} strokeWidth={1.5} />, tab: 'plan' });
    out.push({ id: 'purge', at: bees.sprayTo, title: 'Продувка', note: `до ${hhmm(bees.purgeTo)}`, tone: 'plain', icon: <Wind size={22} strokeWidth={1.5} />, tab: 'bees' });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function ActionList({ rows, selected, onOpen, footer }: { rows: ActRow[]; selected: string | null; onOpen: (r: ActRow) => void; footer: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  // строка обработки видна сразу: список прокручивается внутри карточки
  useEffect(() => {
    const ul = ref.current;
    const el = ul?.querySelector<HTMLElement>('[data-main="true"]');
    if (ul && el) ul.scrollTop = Math.max(0, el.offsetTop - ul.offsetTop - 70);
  }, [selected, rows.length]);
  return (
    <div className="list-card flex h-full min-h-0 flex-col overflow-hidden rounded-[30px] max-lg:h-[520px]">
      <ul ref={ref} className="scrollbar-none min-h-0 flex-1 overflow-y-auto px-3 pt-3" aria-label="Действия по часам">
        {rows.map((r) => {
          const main = r.tone === 'main';
          const next = r.at >= 24;
          return (
            <li key={r.id}>
              <button type="button" data-main={main} onClick={() => onOpen(r)} className={`focus-ring grid w-full grid-cols-[32px_minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-3 rounded-[16px] px-3 py-2.5 text-left transition-colors ${main ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'}`}>
                <span className={main ? 'text-ink' : 'text-ink-3'} aria-hidden>
                  {r.icon}
                </span>
                <span className="whitespace-nowrap text-[22px] font-extralight tracking-[-0.02em] text-ink num">
                  {hhmm(r.at)}
                  {next && <span className="ml-1.5 text-[13px] font-normal tracking-normal text-ink-3">завтра</span>}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[14px] text-ink">{r.title}</span>
                  <span className={`flex items-center gap-1.5 truncate text-[13px] ${main ? 'text-leaf' : r.tone === 'warn' ? 'text-plume' : 'text-ink-2'}`}>
                    {r.tone !== 'plain' && <i className={`size-1.5 shrink-0 rounded-full ${main ? 'bg-leaf' : 'bg-plume'}`} aria-hidden />}
                    {r.note}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {footer}
    </div>
  );
}

/** нижняя карточка списка, как «Завтра»: индекс цветения и мини-кривая температуры до и после действий */
export function BloomFooter({ climate, series, onClick }: { climate: ClimateReport; series: ClimateHour[]; onClick: () => void }) {
  const W = 120;
  const all = [...series.map((h) => h.t), ...climate.projected.map((h) => h.t)];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const x = (i: number) => 4 + (i / (series.length - 1)) * (W - 8);
  const y = (t: number) => 34 - ((t - lo) / Math.max(1, hi - lo)) * 28;
  const path = (s: ClimateHour[]) => s.map((h, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(h.t).toFixed(1)}`).join(' ');
  return (
    <button type="button" onClick={onClick} className="focus-ring press-soft m-3 mt-2 flex shrink-0 items-center gap-3 rounded-[22px] bg-night px-4 py-3 text-left">
      <Icon3D name="sprout" size={56} fallback={<Sprout size={26} strokeWidth={1.4} />} className="-my-1" />
      <span className="min-w-0">
        <span className="block text-[13.5px] text-ink-2">Цветение</span>
        <span className="block text-[24px] font-extralight leading-tight tracking-[-0.02em] text-ink num">{climate.index === null ? 'нет норм' : `${climate.index} → ${climate.indexAfter}`}</span>
        <span className="block text-[13px] text-ink-2">индекс после действий</span>
      </span>
      <svg viewBox={`0 0 ${W} 40`} className="ml-auto h-10 w-[120px] shrink-0" aria-hidden>
        <path d={path(series)} fill="none" stroke="var(--color-ink-3)" strokeWidth="1.3" strokeLinejoin="round" />
        <path d={path(climate.projected)} fill="none" stroke="var(--color-leaf)" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
