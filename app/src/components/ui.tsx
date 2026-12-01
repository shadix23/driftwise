import { motion, useReducedMotion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { Info } from 'lucide-react';
import { useId, type ReactNode } from 'react';

// Кольцевой индикатор: своя SVG-реализация по мотивам ProgressCircle из Tremor (Apache-2.0),
// число в центре анимирует NumberFlow (MIT). Без новых зависимостей.
export function Ring({ value, size = 64, stroke = 6, color = 'var(--color-leaf)', label, big = true, numClass, empty, children }: { value: number; size?: number; stroke?: number; color?: string; label?: string; big?: boolean; numClass?: string; empty?: boolean; children?: ReactNode }) {
  const id = useId();
  const reduce = useReducedMotion();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label ?? ''} ${Math.round(v * 100)}%`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.55} />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-line)" strokeWidth={stroke} />
        {/* риски по 10%: шкала читается без подписи */}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-line-2)" strokeWidth={stroke} strokeDasharray={`1 ${c / 10 - 1}`} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ duration: reduce ? 0 : 0.9, ease: [0.16, 1, 0.3, 1] }}
          style={{ filter: `drop-shadow(0 0 5px color-mix(in oklab, ${color} 60%, transparent))` }}
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`font-display font-semibold leading-none text-ink num ${numClass ?? (big ? 'text-[17px]' : 'text-[13px]')}`}>{empty ? '-' : <NumberFlow value={Math.round(v * 100)} />}</span>
        {children}
      </span>
    </div>
  );
}

// Подсказка по наведению и фокусу (на телефоне по касанию): сюда уходят пояснения вместо серых абзацев.
export function Hint({ children, side = 'left', label = 'Подробнее', up }: { children: ReactNode; side?: 'left' | 'right'; label?: string; up?: boolean }) {
  return (
    <span className="hint relative inline-flex">
      <button type="button" className="focus-ring grid size-6 place-items-center rounded-full text-ink-3 hover:text-ink max-lg:size-8" aria-label={label}>
        <Info size={14} />
      </button>
      <span role="tooltip" className={`hint-pop ${up ? 'bottom-full mb-1.5' : 'top-full mt-1.5'} ${side === 'left' ? 'right-0' : 'left-0'}`}>
        {children}
      </span>
    </span>
  );
}
