// Сутки микроклимата: температура против нормы культуры (полоса), линия «по плану», часы цветения,
// окно обработки (шмели в улье) и действия по часам. Подписи только часов, детали в title столбца.
import type { ClimateHour } from '../engine/greenhouse/types.ts';
import type { ClimateReport } from '../engine/greenhouse/climate.ts';
import { ACTION_COLOR, ru } from './labels.ts';

const T0 = 10, T1 = 34;
const H = 60;
const ty = (t: number) => H * (1 - (Math.min(T1, Math.max(T0, t)) - T0) / (T1 - T0));

const line = (s: ClimateHour[]) => s.map((h, i) => `${i === 0 ? 'M' : 'L'} ${i * 10 + 5} ${ty(h.t)}`).join(' ');

export function ClimateStrip({ series, report, now }: { series: ClimateHour[]; report: ClimateReport; now?: number }) {
  const n = report.norm;
  const spray = report.sprayHours;
  return (
    <div className="w-full">
      <div className="relative">
        <svg viewBox={`0 0 240 ${H + 22}`} preserveAspectRatio="none" className="block h-[118px] w-full max-lg:h-[104px]" role="img" aria-label={`Температура и условия цветения за сутки, индекс ${report.index ?? 'не считается'}`}>
          {/* норма температуры: день и ночь */}
          {n && report.hours.map((e, i) => {
            const [lo, hi] = e.day ? n.day : n.night;
            return <rect key={i} x={i * 10} y={ty(hi)} width={10} height={ty(lo) - ty(hi)} fill="var(--color-leaf)" opacity={0.13} />;
          })}
          {/* окно обработки */}
          {spray.length > 0 && (
            <rect x={spray[0] * 10} y={0.5} width={(spray[spray.length - 1] - spray[0] + 1) * 10} height={H - 1} fill="none" stroke="var(--color-leaf)" strokeWidth={1.2} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" rx={2} />
          )}
          {/* жара для пыльцы */}
          {n && <line x1={0} x2={240} y1={ty(n.pollenDay)} y2={ty(n.pollenDay)} stroke="var(--color-rust)" strokeWidth={1} strokeDasharray="2 4" vectorEffect="non-scaling-stroke" opacity={0.7} />}
          <path d={line(report.projected)} fill="none" stroke="var(--color-leaf)" strokeWidth={2} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          <path d={line(series)} fill="none" stroke="var(--color-ink)" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {/* условия цветения по часам */}
          {n && report.hours.map((e, i) => (
            <rect key={i} x={i * 10 + 0.8} y={H + 4} width={8.4} height={6} rx={1.2} fill={e.hot ? 'var(--color-rust)' : 'var(--color-leaf)'} opacity={e.hot ? 0.9 : 0.12 + 0.88 * e.score} />
          ))}
          {/* действия */}
          {report.actions.map((a, i) => (
            <rect key={i} x={a.from * 10 + 0.8} y={H + 13} width={(a.to - a.from + 1) * 10 - 1.6} height={4} rx={2} fill={ACTION_COLOR[a.kind]} />
          ))}
          {now !== undefined && <line x1={now * 10} x2={now * 10} y1={0} y2={H + 20} stroke="var(--color-ink-2)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
          {series.map((h, i) => (
            <rect key={`t${i}`} x={i * 10} y={0} width={10} height={H + 20} fill="transparent">
              <title>{`${String(h.hour).padStart(2, '0')}:00  ${ru(h.t)} °C, ${h.rh}%, VPD ${ru(report.hours[i].vpd, 2)} кПа`}</title>
            </rect>
          ))}
        </svg>
        {/* шмели работают */}
        <div className="pointer-events-none absolute inset-x-0 top-1 flex">
          {series.map((h) => (
            <span key={h.hour} className="flex flex-1 justify-center">
              {report.beeHours.includes(h.hour) && report.crop.pollinator === 'bumblebee' && <span className="size-1.5 rounded-full bg-pollen" />}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-ink-3 num">
        {[0, 6, 12, 18, 24].map((x) => (
          <span key={x}>{String(x).padStart(2, '0')}</span>
        ))}
      </div>
    </div>
  );
}
