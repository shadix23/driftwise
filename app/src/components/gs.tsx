// Общие детали интерфейса по рецептам gluestack-ui (https://gluestack.io, MIT): ButtonGroup/Tabs, Button outline, Slider, Tooltip.
// gluestack рассчитан на React Native + NativeWind, поэтому перенесены не файлы, а их классы и состояния
// (радиусы, обводки, hover/active/focus/disabled) на наши токены «Ночной смены». Без blur, бликов и внутренних градиентов.
import * as RSlider from '@radix-ui/react-slider';
import { motion, useReducedMotion } from 'motion/react';
import { forwardRef, useId, type ButtonHTMLAttributes, type ReactNode } from 'react';

const SLIDE = { type: 'tween', duration: 0.18, ease: [0.16, 1, 0.3, 1] } as const;

type SegOpt<T extends string> = { v: T; t: ReactNode; disabled?: boolean; aria?: string };

/** ButtonGroup/Tabs gluestack: дорожка bg-surface с обводкой, активный пункт - плоский фон surface-2, переезжает (layoutId). role: radiogroup или tablist */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = 'md',
  role = 'radiogroup',
  stretch = true,
  mark,
  onHover,
}: {
  value: T | null;
  options: SegOpt<T>[];
  onChange: (v: T) => void;
  label: string;
  size?: 'sm' | 'md';
  role?: 'radiogroup' | 'tablist';
  stretch?: boolean;
  mark?: T;
  onHover?: (v: T) => void;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  const item = role === 'tablist' ? 'tab' : 'radio';
  const pad = size === 'sm' ? 'px-2.5 py-1 text-[13px]' : 'px-3 py-1.5 text-[13.5px]';
  return (
    <div
      className={`gs-group ${stretch ? 'grid' : 'inline-grid'} gap-0.5 p-[3px]`}
      style={{ gridTemplateColumns: `repeat(${options.length}, ${stretch ? 'minmax(0, 1fr)' : 'auto'})` }}
      role={role}
      aria-label={label}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        const ok = options.filter((o) => !o.disabled);
        const i = ok.findIndex((o) => o.v === value);
        const next = ok[(i + d + ok.length) % ok.length];
        if (next) {
          e.preventDefault();
          onChange(next.v);
          (e.currentTarget.querySelector(`[data-v="${next.v}"]`) as HTMLElement | null)?.focus();
        }
      }}
    >
      {options.map((o) => {
        const on = value === o.v;
        return (
          <button
            key={o.v}
            data-v={o.v}
            type="button"
            role={item}
            aria-checked={item === 'radio' ? on : undefined}
            aria-selected={item === 'tab' ? on : undefined}
            aria-label={o.aria}
            tabIndex={on || (value === null && o === options[0]) ? 0 : -1}
            disabled={o.disabled}
            onClick={() => onChange(o.v)}
            onPointerEnter={onHover ? () => onHover(o.v) : undefined}
            onFocus={onHover ? () => onHover(o.v) : undefined}
            className={`focus-ring relative whitespace-nowrap rounded-md font-medium transition-colors duration-200 disabled:opacity-35 max-lg:min-h-9 ${pad} ${on ? 'text-ink' : 'text-ink-2 hover:text-ink'}`}
          >
            {on && <motion.span layoutId={`ind-${id}`} className="gs-ind" transition={reduce ? { duration: 0 } : SLIDE} />}
            <span className="relative inline-flex items-center justify-center gap-1.5">
              {o.t}
              {mark === o.v && <span className="size-1.5 shrink-0 rounded-full bg-leaf" aria-label="рекомендовано" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Button gluestack, вариант outline: сцены, фото, замер. aria-pressed / aria-current - плотный фон и светлая обводка */
export const Chip = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { icon?: ReactNode }>(function Chip({ icon, children, className = '', ...rest }, ref) {
  return (
    <button ref={ref} type="button" {...rest} className={`gs-btn press focus-ring flex shrink-0 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium text-ink-2 hover:text-ink disabled:opacity-40 aria-pressed:text-ink aria-[current=true]:text-ink ${className}`}>
      {icon}
      {children}
    </button>
  );
});

/** Slider gluestack на Radix: дорожка 6 px, сплошная заливка, значение в тултипе над бегунком */
export function Slider({ value, min, max, step, onChange, label, valueText, fill, pill = true }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string; valueText: string; fill?: string; pill?: boolean }) {
  return (
    <RSlider.Root className="rs-root" value={[value]} min={min} max={max} step={step} onValueChange={(v) => onChange(v[0])} aria-label={label}>
      <RSlider.Track className="rs-track">
        <RSlider.Range className="rs-range" style={fill ? { background: fill } : undefined} />
      </RSlider.Track>
      <RSlider.Thumb className="rs-thumb relative" aria-label={label} aria-valuetext={valueText}>
        {pill && (
          <span className="rs-pill gs-tip" aria-hidden>
            {valueText}
          </span>
        )}
      </RSlider.Thumb>
    </RSlider.Root>
  );
}
