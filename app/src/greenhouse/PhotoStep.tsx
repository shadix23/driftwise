// Фото ряда с телефона -> тот же CV-конвейер vision.ts (профиль «белое = плёнка и почва»).
// До анализа фото чистое; после - рамки очагов и итог. Если анализ не удался, фото остаётся без рамок.
import { useEffect, useRef, useState } from 'react';
import { analyze, toImageData } from '../engine/vision';
import type { Detection } from '../engine/types';

export type PhotoResult = { count: number; stress: number; ms: number };

export function PhotoStep({ src, alt, analyzed, onResult, onError }: { src: string; alt: string; analyzed: boolean; onResult?: (r: PhotoResult) => void; onError?: () => void }) {
  const img = useRef<HTMLImageElement>(null);
  const [dets, setDets] = useState<Detection[]>([]);
  const run = () => {
    const el = img.current;
    if (!el || !el.naturalWidth || !analyzed) return setDets([]);
    try {
      const v = analyze(toImageData(el), { whiteIs: 'soil' }, { w: 6, h: 6 / (el.naturalWidth / el.naturalHeight) });
      const top = [...v.detections].sort((a, b) => b.areaM2 * b.severity - a.areaM2 * a.severity).slice(0, 6);
      setDets(top);
      onResult?.({ count: v.detections.length, stress: v.vegCover > 0 ? v.stressShare / Math.max(v.vegCover, 0.01) : 0, ms: v.ms });
    } catch {
      setDets([]);
      onResult?.({ count: 0, stress: 0, ms: 0 });
    }
  };
  useEffect(() => {
    if (img.current?.complete) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, analyzed]);
  return (
    <div className="relative h-full w-full overflow-hidden rounded-[24px] bg-night max-lg:aspect-[4/3] max-lg:h-auto">
      <img ref={img} src={src} alt={alt} onLoad={run} onError={onError} className="absolute inset-0 h-full w-full object-cover" style={{ filter: 'saturate(0.8)' }} />
      <div className="pointer-events-none absolute inset-0" style={{ background: 'var(--color-veil)' }} />
      {dets.map((d) => (
        <span key={d.id} className="absolute rounded-md border-2 border-necrosis ring-1 ring-bg/40" style={{ left: `${d.box.x * 100}%`, top: `${d.box.y * 100}%`, width: `${Math.max(3, d.box.w * 100)}%`, height: `${Math.max(3, d.box.h * 100)}%` }} />
      ))}
    </div>
  );
}
