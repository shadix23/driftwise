// Каркас приложения сеткой Weathry: узкая иконочная навигация слева, сверху hero и плита «Сегодня»,
// снизу список часов и карта. На телефоне колонки складываются в ленту: hero, сегодня, карта, прогноз.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Box, CircleHelp, ImageUp, Map as MapIcon, Warehouse, X } from 'lucide-react';

export type NavId = 'field' | 'greenhouse' | '3d' | 'upload';

export function Rail({ active, onNav }: { active: NavId; onNav: (id: NavId) => void }) {
  const items: { id: NavId; label: string; icon: ReactNode }[] = [
    { id: 'field', label: 'Поле', icon: <MapIcon size={21} strokeWidth={1.6} /> },
    { id: 'greenhouse', label: 'Теплица', icon: <Warehouse size={21} strokeWidth={1.6} /> },
    { id: '3d', label: '3D-вид', icon: <Box size={21} strokeWidth={1.6} /> },
    { id: 'upload', label: 'Загрузить фото', icon: <ImageUp size={21} strokeWidth={1.6} /> },
  ];
  return (
    <nav aria-label="Разделы" className="rail flex shrink-0 items-center gap-1 rounded-[22px] px-2 py-1.5 lg:h-full lg:w-[84px] lg:flex-col lg:gap-0 lg:rounded-[26px] lg:px-0 lg:py-0">
      <a href="#" className="focus-ring flex shrink-0 items-center gap-2 rounded-[12px] px-1.5 lg:w-full lg:flex-col lg:gap-1.5 lg:border-b lg:border-line lg:px-0 lg:pb-5 lg:pt-6" aria-label="DriftWise">
        <img src="/brand/logo-180.png" alt="" width={30} height={30} className="size-[30px] rounded-[9px]" aria-hidden />
        <span className="text-[15px] font-medium tracking-[-0.02em] text-ink lg:text-[12.5px]">DriftWise</span>
      </a>
      <ul className="ml-auto flex items-center gap-0.5 lg:ml-0 lg:mt-5 lg:w-full lg:flex-col lg:gap-2.5">
        {items.map((it) => {
          const on = active === it.id;
          return (
            <li key={it.id} className="relative lg:flex lg:w-full lg:justify-center">
              {on && <motion.i layoutId="rail-bar" className="absolute bottom-0 left-1/2 h-[3px] w-5 -translate-x-1/2 rounded-full bg-ink lg:bottom-auto lg:left-0 lg:top-1/2 lg:h-9 lg:w-[3px] lg:-translate-x-0 lg:-translate-y-1/2" transition={{ type: 'spring', duration: 0.35, bounce: 0.15 }} aria-hidden />}
              <button
                type="button"
                onClick={() => onNav(it.id)}
                aria-current={on ? 'page' : undefined}
                aria-label={it.label}
                title={it.label}
                className={`press focus-ring grid size-11 place-items-center rounded-[14px] transition-colors lg:size-[52px] lg:rounded-[16px] ${on ? 'bg-white/[0.07] text-ink' : 'text-ink-3 hover:bg-white/[0.04] hover:text-ink'}`}
              >
                {it.icon}
              </button>
            </li>
          );
        })}
      </ul>
      <a href={import.meta.env.DEV ? "/landing.html" : "/"} title="Как это работает" aria-label="Как это работает" className="press focus-ring grid size-11 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:text-ink max-lg:hidden lg:mb-6 lg:mt-auto lg:size-[52px] lg:bg-night">
        <CircleHelp size={21} strokeWidth={1.6} />
      </a>
    </nav>
  );
}

/** сетка 1440x900 без прокрутки: верхний ряд hero + плита, заголовки нижних карточек, нижний ряд список + карта */
export function DashGrid({ hero, today, leftTitle, leftAction, left, rightTitle, rightAction, right }: { hero: ReactNode; today: ReactNode; leftTitle: ReactNode; leftAction?: ReactNode; left: ReactNode; rightTitle: ReactNode; rightAction?: ReactNode; right: ReactNode }) {
  return (
    <main className="grid min-w-0 flex-1 gap-4 lg:grid-cols-[minmax(340px,33fr)_minmax(0,67fr)] lg:grid-rows-[minmax(372px,47fr)_auto_minmax(340px,53fr)] lg:gap-x-6 lg:gap-y-0">
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">{hero}</div>
      <div className="min-w-0 lg:col-start-2 lg:row-start-1">{today}</div>
      <section className="order-4 flex min-h-0 min-w-0 flex-col lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-2" aria-labelledby="dash-left">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 pl-1 lg:h-[68px] lg:pl-2">
          <h2 id="dash-left" className="text-[19px] font-normal tracking-[-0.015em] text-ink">{leftTitle}</h2>
          {leftAction}
        </header>
        <div className="min-h-0 flex-1">{left}</div>
      </section>
      <section className="order-3 flex min-h-0 min-w-0 flex-col lg:order-none lg:col-start-2 lg:row-span-2 lg:row-start-2" aria-labelledby="dash-right">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 pl-1 lg:h-[68px]">
          <h2 id="dash-right" className="text-[19px] font-normal tracking-[-0.015em] text-ink">{rightTitle}</h2>
          {rightAction}
        </header>
        <div className="relative min-h-0 flex-1">{right}</div>
      </section>
    </main>
  );
}

/** выпадающий выбор-пилюля, как «7 day ⌄» и «24 hr ⌄» в Weathry */
export function PillSelect<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; t: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <label className="relative flex items-center">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="focus-ring h-10 cursor-pointer appearance-none rounded-full bg-surface pl-4 pr-9 text-[14px] text-ink transition-colors hover:bg-surface-2 [&>option]:bg-surface">
        {options.map((o) => (
          <option key={o.v} value={o.v}>
            {o.t}
          </option>
        ))}
      </select>
      <svg viewBox="0 0 12 12" className="pointer-events-none absolute right-3.5 size-3 text-ink-2" aria-hidden>
        <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  );
}

/** объёмная иконка из design/icons3d: фон #121418 растворяется в карточке через lighten. Нет файла - тихая заглушка */
export function Icon3D({ name, size = 96, fallback, className = '' }: { name: string; size?: number; fallback: ReactNode; className?: string }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [name]);
  if (bad)
    return (
      <span className={`grid shrink-0 place-items-center text-ink-2 ${className}`} style={{ width: size, height: size }} aria-hidden>
        {fallback}
      </span>
    );
  return <img src={`/icons/${name}.webp`} alt="" width={size} height={size} onError={() => setBad(true)} className={`shrink-0 object-contain ${className}`} style={{ width: size, height: size }} aria-hidden draggable={false} />;
}

/** боковая панель деталей: выезжает справа, Esc и щелчок мимо закрывают, фокус возвращается на карточку */
export function Drawer({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => ref.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      back.current?.focus?.();
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="veil" className="fixed inset-0 z-40 bg-black/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onClose} aria-hidden />
          <motion.div
            key="panel"
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            tabIndex={-1}
            className="fixed z-50 flex flex-col bg-surface outline-none max-lg:inset-x-0 max-lg:bottom-0 max-lg:max-h-[86svh] max-lg:rounded-t-[26px] lg:bottom-3 lg:right-3 lg:top-3 lg:w-[460px] lg:rounded-[26px] border border-line-2"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24, transition: { duration: 0.14 } }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          >
            <button type="button" onClick={onClose} aria-label="Закрыть" className="press focus-ring absolute right-4 top-4 z-10 grid size-10 place-items-center rounded-full bg-surface-2 text-ink-2 hover:text-ink">
              <X size={17} />
            </button>
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/** общий фон страницы: рамка навигации + сетка, на lg ровно в высоту окна */
export function Shell({ rail, children, ...rest }: { rail: ReactNode; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className="flex flex-col gap-3 px-3 pb-28 pt-3 sm:px-4 lg:h-svh lg:min-h-[800px] lg:flex-row lg:gap-6 lg:p-4" {...rest}>
      {rail}
      {children}
    </div>
  );
}
