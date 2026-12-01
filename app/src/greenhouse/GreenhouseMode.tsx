// Режим «Теплица» целиком: вид сверху и сутки климата слева, план справа. Самодостаточный компонент:
// подключается в App.tsx одной строкой, когда появится переключатель «Поле / Теплица».
import { useMemo, useState } from 'react';
import { beePlan, type Product } from '../engine/greenhouse/bees.ts';
import { climateReport } from '../engine/greenhouse/climate.ts';
import { DEMO_CLIMATE, DEMO_HOUSE } from '../engine/greenhouse/demo.ts';
import { computeFlow } from '../engine/greenhouse/flow.ts';
import { HIVE_BUFFER_M, planForMode, planGreenhouse } from '../engine/greenhouse/plan.ts';
import type { ClimateHour, GhCrop, House, VentMode } from '../engine/greenhouse/types.ts';
import { ClimateStrip } from './ClimateStrip.tsx';
import { GreenhousePanel } from './GreenhousePanel.tsx';
import { GreenhouseTop } from './GreenhouseTop.tsx';
import { CROP_LABEL, ru } from './labels.ts';

export default function GreenhouseMode({ house: base = DEMO_HOUSE, climate: series = DEMO_CLIMATE }: { house?: House; climate?: ClimateHour[] }) {
  const [crop, setCrop] = useState<GhCrop>(base.crop);
  const house = useMemo(() => ({ ...base, crop }), [base, crop]);
  const best = useMemo(() => planGreenhouse(base), [base]);
  const [mode, setMode] = useState<VentMode>(best.mode);
  const [product, setProduct] = useState<Product>('selective');
  const [selected, setSelected] = useState<string | null>(null);

  const plan = useMemo(() => (mode === best.mode ? best : planForMode(base, mode)), [base, best, mode]);
  const flow = useMemo(() => computeFlow(base, mode), [base, mode]);
  const climate = useMemo(() => climateReport(series, crop), [series, crop]);
  const bees = useMemo(() => beePlan(house, plan, climate, product), [house, plan, climate, product]);

  // доля выпуска в буфере каждого улья
  const hiveLoad = useMemo(() => {
    const out: Record<string, number> = {};
    const L = plan.smart.liters || 1;
    for (const b of base.hives) {
      let s = 0;
      for (let r = 0; r < flow.rows; r++)
        for (let c = 0; c < flow.cols; c++) {
          if (Math.hypot((c + 0.5) * flow.cellM - b.x, (r + 0.5) * flow.cellM - b.y) <= HIVE_BUFFER_M) s += plan.dep[r * flow.cols + c];
        }
      out[b.id] = s / L;
    }
    return out;
  }, [base, plan, flow]);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6">
      <div className="min-w-0 space-y-5">
        <div className="card overflow-hidden p-3 sm:p-4">
          <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
            <h2 className="truncate text-[15px] font-semibold text-ink">Теплица 1, {CROP_LABEL[crop].toLowerCase()}</h2>
            <span className="shrink-0 font-mono text-[12px] text-ink-3 num">
              {base.lengthM}×{ru(base.spans * base.spanW)} м
            </span>
          </div>
          <GreenhouseTop house={base} flow={flow} plan={plan} mode={mode} selected={selected} onSelect={setSelected} hiveLoad={hiveLoad} />
        </div>
        <div className="card p-3 sm:p-4">
          <ClimateStrip series={series} report={climate} />
        </div>
      </div>
      <aside className="card p-4 sm:p-5">
        <GreenhousePanel
          house={base}
          plan={plan}
          best={best.mode}
          mode={mode}
          onMode={setMode}
          product={product}
          onProduct={setProduct}
          crop={crop}
          onCrop={setCrop}
          bees={bees}
          climate={climate}
          selected={selected}
          onSelect={setSelected}
        />
      </aside>
    </div>
  );
}
