// Проверки физики и оптимизатора DriftWise: node --experimental-strip-types scripts/engine-check.ts
import { simulateKernel } from '../src/engine/drift.ts';
import { optimize } from '../src/engine/optimize.ts';
import type { DriftParams, Scene, VisionResult } from '../src/engine/types.ts';

let fail = 0;
const ok = (cond: boolean, msg: string) => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`);
  if (!cond) fail++;
};
const base: DriftParams = { wind: 3, windDir: 270, releaseH: 3, droplet: 'medium', stable: 0.5, gust: 3, evap: 1 };
const k = (p: Partial<DriftParams>) => simulateKernel({ ...base, ...p }, 10, 12, 3000);

ok(k({ wind: 6 }).p90M > k({ wind: 2 }).p90M, 'сильнее ветер -> дальше снос (p90)');
ok(k({ droplet: 'fine' }).p90M > k({ droplet: 'coarse' }).p90M, 'мелкие капли улетают дальше крупных');
ok(k({ releaseH: 5 }).p90M > k({ releaseH: 1 }).p90M, 'выше выпуск -> дальше снос');
ok(k({ evap: 0.75, droplet: 'fine' }).p90M >= k({ evap: 1, droplet: 'fine' }).p90M, 'испарение (сухо, жарко) не уменьшает снос');
const east = k({ windDir: 270 });
let dx = 0;
for (let i = 0; i < east.m.length; i++) dx += east.dc[i] * east.m[i];
ok(dx > 0, 'ветер с запада сносит облако на восток');

// синтетическое поле 48x32: очаг в центре, улей с подветренной стороны
const cols = 48, rows = 32, N = cols * rows;
const grid = { cols, rows, cellM: 10, infest: new Float32Array(N), veg: new Float32Array(N).fill(1), flower: new Float32Array(N), water: new Float32Array(N) };
for (let r = 13; r < 19; r++) for (let c = 20; c < 26; c++) grid.infest[r * cols + c] = 0.8;
const vis = { w: 384, h: 256, labels: new Uint8Array(1), vegCover: 1, stressShare: 0.02, flowerShare: 0, detections: [], grid, ms: 0, otsu: 0.05 } as unknown as VisionResult;
const scene = { id: 't', widthM: 480, heightM: 320, rateLHa: 10 } as Scene;
const zones = [{ id: 'h', kind: 'hive' as const, label: 'улей', center: { x: 0.68, y: 0.5 } }];
const plan = optimize(vis, zones, scene, simulateKernel({ ...base, wind: 4, droplet: 'fine' }, 10, 16), 16);
ok(plan.points.length > 0, `оптимизатор нашёл точки (${plan.points.length})`);
ok(plan.smart.liters < plan.blanket.liters * 0.5, `раствора меньше вдвое и больше (${plan.smart.liters.toFixed(1)} против ${plan.blanket.liters.toFixed(1)} л)`);
ok(plan.smart.hiveLoad <= plan.blanket.hiveLoad * 0.1, 'нагрузка на буфер улья не больше 10% от сплошной');
ok(plan.smart.onTarget > plan.blanket.onTarget, 'доля на очагах выше, чем при сплошной');
process.exit(fail ? 1 : 0);
