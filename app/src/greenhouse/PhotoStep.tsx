// Шаг 1 сценария: фото с телефона в теплице -> тот же CV-конвейер vision.ts (профиль «белое = плёнка и почва»).
// Очаги обводятся белым. Если анализ не удался, фото остаётся без рамок, демо не падает.
import { useEffect, useRef, useState } from 'react';
import { analyze, toImageData } from '../engine/vision';
import type { Detection } from '../engine/types';

export function PhotoStep({ src, onCount }: { src: string; onCount?: (n: number) => void }) {
  const img = useRef<HTMLImageElement>(null);
  const [dets, setDets] = useState<Detection[]>([]);
  const [ratio, setRatio] = useState(1.5);
  const run = () => {
    const el = img.current;
    if (!el || !el.naturalWidth) return;
    setRatio(el.naturalWidth / el.naturalHeight);
    try {
      const v = analyze(toImageData(el), { whiteIs: 'soil' }, { w: 6, h: 6 / (el.naturalWidth / el.naturalHeight) });
      const top = [...v.detections].sort((a, b) => b.areaM2 * b.severity - a.areaM2 * a.severity).slice(0, 6);
      setDets(top);
      onCount?.(top.length);
    } catch {
      setDets([]);
    }
  };
  useEffect(() => {
    if (img.current?.complete) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  return (
    <div className="relative overflow-hidden rounded-xl" style={{ aspectRatio: String(ratio) }}>
      <img ref={img} src={src} alt="Ряд томата в теплице, фото с телефона" onLoad={run} className="absolute inset-0 h-full w-full object-cover" />
      {dets.map((d) => (
        <span
          key={d.id}
          className="absolute rounded-md border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
          style={{ left: `${d.box.x * 100}%`, top: `${d.box.y * 100}%`, width: `${Math.max(3, d.box.w * 100)}%`, height: `${Math.max(3, d.box.h * 100)}%` }}
        />
      ))}
    </div>
  );
}
