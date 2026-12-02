// Окно плана на первом экране: аэрофото поля, три очага, пасека, ветер и точки выпуска против ветра.
// Это тот же язык, что в приложении: очаг контуром, путь капель пунктиром, цвет только в линиях.
// Числа только из NUM (story.ts).
import { NUM, ru } from './story';
import { DEMO_WX, fromName } from './liveWind';

/* координаты в пикселях снимка 1536x1024 */
const HOT = [
  { x: 1136, y: 300, r: 96 },
  { x: 470, y: 492, r: 92 },
  { x: 1210, y: 750, r: 96 },
];
/* ветер с востока: выпуск выше по ветру, справа от очага */
const REL = HOT.map((h) => ({ x: h.x + 250, y: h.y - 46 }));

export default function PlanWindow({ className = '' }: { className?: string }) {
  return (
    <figure className={`plan-win m-0 ${className}`} aria-label={`Фрагмент плана вылета: ${NUM.hotspots} очага на снимке поля, пасека у дороги, точки выпуска выше по ветру`}>
      <div className="flex h-11 items-center justify-between gap-3 border-b border-line px-4 text-[13px]">
        <span className="flex items-center gap-2 font-medium text-ink">
          <span className="h-1.5 w-1.5 rounded-full bg-hit" aria-hidden />
          План вылета
        </span>
        <span className="text-ink-2">Подсолнечник, бутоны</span>
      </div>
      <div className="relative aspect-[3/2]">
        <img
          src="/landing/aerial-plan.webp"
          srcSet="/landing/aerial-plan-sm.webp 640w, /landing/aerial-plan.webp 1100w"
          sizes="(max-width: 1280px) 34vw, 500px"
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
        <svg viewBox="0 0 1536 1024" className="absolute inset-0 h-full w-full" aria-hidden>
          <rect width="1536" height="1024" fill="#131518" opacity="0.32" />
          {/* пасека: зона, куда облако попасть не должно */}
          <rect x="14" y="226" width="86" height="590" rx="40" fill="none" stroke="var(--color-ink)" strokeOpacity="0.85" strokeWidth="5" strokeDasharray="14 12" />
          {/* ветер: золотая стрелка с востока */}
          <g stroke="var(--color-gold)" strokeWidth="7" strokeLinecap="round" fill="none">
            <path d="M 1500 104 C 1420 92 1340 120 1250 106" />
            <path d="M 1282 82 L 1250 106 L 1284 128" />
          </g>
          {HOT.map((h, i) => (
            <g key={h.x}>
              <circle cx={h.x} cy={h.y} r={h.r} fill="var(--color-hit)" fillOpacity="0.12" stroke="var(--color-hit)" strokeWidth="5" />
              <path d={`M ${REL[i].x} ${REL[i].y} Q ${h.x + 140} ${h.y - 92} ${h.x + 24} ${h.y - 4}`} fill="none" stroke="var(--color-hit)" strokeWidth="5" className="dash-flow" />
              <circle cx={REL[i].x} cy={REL[i].y} r="17" fill="var(--color-ink)" />
            </g>
          ))}
          <polyline points={REL.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--color-ink)" strokeOpacity="0.8" strokeWidth="4" strokeDasharray="2 14" strokeLinecap="round" />
        </svg>
        <span className="absolute left-[8%] top-[82%] rounded-full bg-[#131518]/80 px-2 py-0.5 text-[13px] text-ink">пасека</span>
        <span className="absolute right-[3%] top-[15%] rounded-full bg-[#131518]/80 px-2 py-0.5 text-[13px] text-ink">ветер {fromName(DEMO_WX.dir)}</span>
        <span className="absolute right-[3%] top-[31%] rounded-full bg-[#131518]/80 px-2 py-0.5 text-[13px] text-ink">выпуск</span>
      </div>
      <dl className="m-0 grid grid-cols-3 border-t border-line">
        {[
          { v: `${ru(NUM.smart)} л`, t: 'раствора' },
          { v: `${NUM.covSmart} %`, t: 'очагов под дозой' },
          { v: `${NUM.shiftM} м`, t: 'поправка на снос' },
        ].map((m, i) => (
          <div key={m.t} className={`flex flex-col-reverse gap-0.5 px-4 py-3 ${i ? 'border-l border-line' : ''}`}>
            <dt className="text-[13px] leading-tight text-ink-2">{m.t}</dt>
            <dd className="m-0 text-[20px] font-light tracking-[-0.02em] text-ink tnum">{m.v}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}
