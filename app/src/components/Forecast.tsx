// Прогноз 48 ч как «7 days Forecast» в Weathry: строки по три часа (иконка, час крупно, ветер, состояние),
// внизу карточка «Завтра» с мини-кривой ветра. Строка выбирает час для расчёта.
import { useEffect, useRef } from 'react';
import { CloudRain, Moon, Sun, Sunset, Wind } from 'lucide-react';
import type { HourWx, Scene } from '../engine/types';
import { windows } from '../engine/weather';
import { Icon3D } from './Dash';

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const ru1 = (x: number) => x.toFixed(1).replace('.', ',');

type Props = { hours: HourWx[]; scene: Scene; selected: number; onSelect: (i: number) => void };

export default function Forecast({ hours, scene, selected, onSelect }: Props) {
  const ws = windows(hours, scene);
  const listRef = useRef<HTMLUListElement>(null);
  // выбранный час виден сразу: список прокручивается внутри карточки, страница не двигается
  useEffect(() => {
    const ul = listRef.current;
    const el = ul?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (ul && el) ul.scrollTop = Math.max(0, el.offsetTop - ul.offsetTop - 8);
  }, [selected, hours]);
  const inWin = (i: number) => ws.some((w) => i >= w.start && i <= w.end);
  const midnight = hours.findIndex((h, i) => i > 0 && h.hour === 0);
  // строки по 3 часа начиная с первого полного трёхчасового блока
  const rows: number[] = [];
  for (let i = 0; i < hours.length; i++) if (hours[i].hour % 3 === 0) rows.push(i);
  const state = (i: number) => {
    const h = hours[i];
    if (inWin(i)) return { t: 'можно лететь', c: 'text-leaf', dot: 'bg-leaf' };
    if (h.rainProb >= 50) return { t: 'дождь', c: 'text-ink-2', dot: 'bg-ink-4' };
    if (h.wind > 4.5) return { t: 'сильный ветер', c: 'text-plume', dot: 'bg-plume' };
    if (h.rad > 120) return { t: 'пчёлы летают', c: 'text-ink-2', dot: 'bg-ink-4' };
    if (h.wind < 1.3) return { t: 'штиль', c: 'text-ink-2', dot: 'bg-ink-4' };
    return { t: 'ночь', c: 'text-ink-2', dot: 'bg-ink-4' };
  };
  const icon = (h: HourWx) => (h.rainProb >= 50 ? <CloudRain size={22} strokeWidth={1.5} /> : h.wind > 4.5 ? <Wind size={22} strokeWidth={1.5} /> : h.rad > 120 ? <Sun size={22} strokeWidth={1.5} /> : h.hour >= 18 && h.hour <= 21 ? <Sunset size={22} strokeWidth={1.5} /> : <Moon size={22} strokeWidth={1.5} />);
  const tomorrow = midnight > 0 ? hours.slice(midnight, midnight + 24) : [];
  const tWin = ws.find((w) => midnight > 0 && w.start >= midnight);
  return (
    <div className="list-card flex h-full min-h-0 flex-col overflow-hidden rounded-[30px] max-lg:h-[520px]">
      <ul ref={listRef} className="scrollbar-none min-h-0 flex-1 overflow-y-auto px-3 pt-3" aria-label="Часы на 48 ч">
        {rows.map((i) => {
          const h = hours[i];
          const s = state(i);
          const on = selected >= i && selected < i + 3;
          return (
            <li key={i}>
              <button type="button" onClick={() => onSelect(i)} aria-pressed={on} className={`focus-ring grid w-full grid-cols-[32px_minmax(0,1fr)_64px_minmax(0,1.2fr)] items-center gap-3 rounded-[16px] px-3 py-2.5 text-left transition-colors ${on ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'}`}>
                <span className={inWin(i) ? 'text-ink' : 'text-ink-3'} aria-hidden>
                  {icon(h)}
                </span>
                <span className="text-[22px] font-extralight tracking-[-0.02em] text-ink num">
                  {hh(h.hour)}
                  <span className="ml-1.5 text-[13px] font-normal tracking-normal text-ink-3">{midnight > 0 && i >= midnight ? 'завтра' : ''}</span>
                </span>
                <span className="text-[14px] text-ink-2 num">{ru1(h.wind)} м/с</span>
                <span className={`flex items-center gap-2 text-[14px] ${s.c}`}>
                  <i className={`size-1.5 shrink-0 rounded-full ${s.dot}`} aria-hidden />
                  {s.t}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {tomorrow.length > 1 && (
        <div className="m-3 mt-2 flex shrink-0 items-center gap-3 rounded-[22px] bg-night px-4 py-3">
          <Icon3D name="wind" size={56} fallback={<Wind size={26} strokeWidth={1.4} />} className="-my-1" />
          <div className="min-w-0">
            <p className="text-[13.5px] text-ink-2">Завтра</p>
            <p className="text-[24px] font-extralight leading-tight tracking-[-0.02em] text-ink num">{tWin ? `${hours[tWin.start].hour}-${hours[tWin.end].hour + 1} ч` : 'окон нет'}</p>
            <p className="text-[13px] text-ink-2">{tWin ? 'окно вылета' : 'ветер или дождь'}</p>
          </div>
          <MiniCurve hours={tomorrow} />
        </div>
      )}
    </div>
  );
}

// мини-кривая ветра на завтра, как в карточке Tomorrow: линия и две точки на краях окна
function MiniCurve({ hours }: { hours: HourWx[] }) {
  const max = Math.max(5, ...hours.map((h) => h.wind));
  const W = 120;
  const x = (i: number) => 4 + (i / (hours.length - 1)) * (W - 8);
  const y = (v: number) => 34 - (v / max) * 28;
  const d = hours.map((h, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(h.wind).toFixed(1)}`).join(' ');
  const lo = hours.reduce((m, h, i) => (h.wind < hours[m].wind ? i : m), 0);
  const hi = hours.reduce((m, h, i) => (h.wind > hours[m].wind ? i : m), 0);
  return (
    <svg viewBox={`0 0 ${W} 40`} className="ml-auto h-10 w-[120px] shrink-0" aria-hidden>
      <defs>
        <linearGradient id="mc" x1="0" x2="1">
          <stop offset="0" stopColor="var(--color-leaf)" />
          <stop offset="1" stopColor="var(--color-plume)" />
        </linearGradient>
      </defs>
      <path d={d} fill="none" stroke="url(#mc)" strokeWidth="1.5" strokeLinejoin="round" />
      {[lo, hi].map((i) => (
        <circle key={i} cx={x(i)} cy={y(hours[i].wind)} r="3" fill="var(--color-night)" stroke="var(--color-ink)" strokeWidth="1.2" />
      ))}
    </svg>
  );
}
