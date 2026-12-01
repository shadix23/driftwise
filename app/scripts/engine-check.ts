// Проверки физики и оптимизатора DriftWise: node --experimental-strip-types scripts/engine-check.ts
import { simulateKernel } from '../src/engine/drift.ts';
import { bloomRule, HARD_BUDGET, hiveBufferM, optimize } from '../src/engine/optimize.ts';
import { sceneById, UPLOAD_SCENE } from '../src/engine/scenes.ts';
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

// монотонность по высоте выпуска (раньше был скачок потока винтов на 1,6 м)
for (const droplet of ['fine', 'medium'] as const) {
  const med = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((h) => k({ releaseH: h, droplet, wind: 2.6 }).medianM);
  const worst = Math.min(...med.slice(1).map((m, i) => m - med[i]));
  ok(worst > -0.3, `снос (медиана) не падает с высотой, ${droplet}: ${med.map((m) => m.toFixed(1)).join(' ')}`);
}
ok(k({ releaseH: 1.7 }).medianM >= k({ releaseH: 1.5 }).medianM, 'выпуск с 1,7 м сносит не меньше, чем с 1,5 м');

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

// новизна: учёт ветра, а не только точечность
ok(plan.smart.coverage > plan.naive.coverage + 0.05, `очаги закрыты лучше, чем точечно без учёта ветра (${(plan.smart.coverage * 100).toFixed(0)}% против ${(plan.naive.coverage * 100).toFixed(0)}%)`);
const share = (m: typeof plan.smart) => m.hiveLoad / Math.max(1e-9, m.released);
ok(share(plan.smart) <= share(plan.naive), `доля выпуска в буфере улья не больше, чем точечно без учёта ветра (${(share(plan.smart) * 100).toFixed(2)}% против ${(share(plan.naive) * 100).toFixed(2)}%)`);
ok(plan.shift.cells > 1, `сдвиг облака больше клетки сетки (${plan.shift.meters.toFixed(1)} м = ${plan.shift.cells.toFixed(1)} кл.)`);
ok(Math.abs(plan.shift.bearingTo - 90) < 20, `ветер с запада: облако уходит на восток (${plan.shift.bearingTo.toFixed(0)}°)`);
const up = plan.points.reduce((a, p) => a + (p.hitCol - p.col), 0) / plan.points.length;
ok(up > 0.5, `точки выпуска стоят против ветра от места оседания (${up.toFixed(1)} кл.)`);
ok(plan.smart.hiveLoad <= HARD_BUDGET * plan.smart.released + 1e-6, 'суммарно в буфер улья не больше 1% выпуска');

// сетка 72 (как в приложении): то же поле 480 на 320 м, клетка 6,7 м, ветер 2,6 м/с
{
  const C = 72, Rr = 48, M = C * Rr, cm = 480 / C;
  const g2 = { cols: C, rows: Rr, cellM: cm, infest: new Float32Array(M), veg: new Float32Array(M).fill(1), flower: new Float32Array(M), water: new Float32Array(M) };
  for (let r = 20; r < 28; r++) for (let c = 30; c < 39; c++) g2.infest[r * C + c] = 0.8;
  const v2 = { ...vis, grid: g2 } as VisionResult;
  const sp = Math.max(cm * 1.6, 1.2);
  const p2 = optimize(v2, zones, scene, simulateKernel({ ...base, wind: 2.6, droplet: 'fine', stable: 1 }, cm, sp), sp);
  ok(p2.shift.cells > 1.3, `сетка 72: сдвиг заметно больше клетки (${p2.shift.meters.toFixed(1)} м = ${p2.shift.cells.toFixed(1)} кл.)`);
  ok(p2.smart.coverage > p2.naive.coverage, `сетка 72: очаги закрыты лучше, чем без учёта ветра (${(p2.smart.coverage * 100).toFixed(0)}% против ${(p2.naive.coverage * 100).toFixed(0)}%)`);
  ok(p2.smart.hiveLoad <= HARD_BUDGET * p2.smart.released + 1e-6, 'сетка 72: суммарно в буфер улья не больше 1% выпуска');
}

// цветение и буфер
ok(bloomRule(sceneById('sunflower')).level === 'ok', 'главная сцена: подсолнечник до цветения, правило пропускает');
ok(bloomRule(sceneById('orchard')).level === 'block', 'цветущий сад: правило «не по цветущему» блокирует');
ok(bloomRule(UPLOAD_SCENE).level === 'warn', 'своё фото без фазы: предупреждение');
ok(hiveBufferM(sceneById('sunflower')) === 30, 'буфер улья на главной сцене 30 м');
process.exit(fail ? 1 : 0);
