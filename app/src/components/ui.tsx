import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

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
