import { motion, useReducedMotion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { Info } from 'lucide-react';
import { useId, type ReactNode } from 'react';

// Кольцевой индикатор: своя SVG-реализация по мотивам ProgressCircle из Tremor (Apache-2.0),
// число в центре анимирует NumberFlow (MIT). Без новых зависимостей.
export function Ring({ value, size = 64, stroke = 6, color = 'var(--color-leaf)', label, big = true }: { value: number; size?: number; stroke?: number; color?: string; label?: string; big?: boolean }) {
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
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} />
        {/* риски по 10%: шкала читается без подписи */}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth={stroke} strokeDasharray={`1 ${c / 10 - 1}`} />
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
          style={{ filter: `drop-shadow(0 0 6px ${color})` }}
        />
      </svg>
      <span className={`absolute inset-0 grid place-items-center font-mono font-medium text-ink num ${big ? 'text-[17px]' : 'text-[10.5px]'}`}>
        <NumberFlow value={Math.round(v * 100)} />
      </span>
    </div>
  );
}

// Подсказка по наведению и фокусу (на телефоне по касанию): сюда уходят пояснения вместо серых абзацев.
export function Hint({ children, side = 'left', label = 'Подробнее' }: { children: ReactNode; side?: 'left' | 'right'; label?: string }) {
  return (
    <span className="hint relative inline-flex">
      <button type="button" className="focus-ring grid size-6 place-items-center rounded-full text-ink-3 hover:text-ink max-lg:size-8" aria-label={label}>
        <Info size={14} />
      </button>
      <span role="tooltip" className={`hint-pop top-full mt-1.5 ${side === 'left' ? 'right-0' : 'left-0'}`}>
        {children}
      </span>
    </span>
  );
}
