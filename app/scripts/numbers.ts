// Числа демо-сцены ровно тем же путём, что App.tsx: снимок -> downsample -> analyze(72) -> ядро сноса -> optimize.
// Запуск: npm run numbers [-- sceneId]. Снимок декодируется через python3 + Pillow (тот же JPEG, что в public/).
import { execFileSync } from 'node:child_process';
import { analyze, downsample } from '../src/engine/vision.ts';
import { simulateKernel } from '../src/engine/drift.ts';
import { beeRisk, optimize } from '../src/engine/optimize.ts';
import { sceneById } from '../src/engine/scenes.ts';
import { beeActivity, seedForecast, stabilityAt, windows } from '../src/engine/weather.ts';
import type { Droplet, PlanMetrics } from '../src/engine/types.ts';

const COLS = 72; // как в App.tsx
const DROPLET: Droplet = 'fine'; // useState<Droplet>('fine') в App.tsx
const scene = sceneById(process.argv[2] ?? 'sunflower');
const file = new URL(`../public${scene.image}`, import.meta.url).pathname;
const py = 'import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert("RGBA");sys.stdout.write(f"{im.width} {im.height}\\n");sys.stdout.flush();sys.stdout.buffer.write(im.tobytes())';
const raw = execFileSync('python3', ['-c', py, file], { maxBuffer: 1 << 26 });
const nl = raw.indexOf(10);
const [sw, sh] = raw.subarray(0, nl).toString().split(' ').map(Number);
const img = downsample(new Uint8ClampedArray(raw.subarray(nl + 1)), sw, sh);

const zones = scene.zones;
const marked = zones.filter((z) => z.poly && z.kind !== 'hive').map((z) => ({ kind: z.kind as 'flower' | 'water' | 'house', poly: z.poly! }));
const vision = analyze(img as unknown as ImageData, scene.profile, { w: scene.widthM, h: scene.heightM }, COLS, marked);
const hours = seedForecast(scene);
const w0 = windows(hours, scene)[0];
const hour = hours[w0 ? w0.start : 20];

function run(windOverride?: number) {
  const anemo = { wind: windOverride ?? hour.wind, gust: Math.round(hour.wind * 14) / 10, dir: hour.windDir, temp: hour.temp, rh: hour.rh };
  const dryness = Math.min(1, Math.max(0, (anemo.temp - 18) / 15)) * Math.min(1, Math.max(0, (70 - anemo.rh) / 50));
  const drift = { wind: anemo.wind, windDir: anemo.dir, gust: anemo.gust, evap: 1 - 0.25 * dryness, releaseH: scene.releaseH, droplet: DROPLET, stable: stabilityAt(hour) };
  const cellM = vision.grid.cellM;
  const spotR = Math.max(cellM * 1.6, 1.2);
  const plan = optimize(vision, zones, scene, simulateKernel(drift, cellM, spotR), spotR);
  const act = beeActivity({ ...hour, temp: anemo.temp, wind: anemo.wind }, scene.kind);
  return { plan, act, wind: anemo.wind };
}

const ru = (v: number, d = 0) => v.toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d });
const hits = vision.detections.reduce((a, d) => a + d.areaM2, 0);
console.log(`${scene.title}: снимок ${sw}x${sh} -> ${img.width}x${img.height}, сетка ${COLS} (клетка ${ru(vision.grid.cellM, 2)} м), Оцу ${ru(vision.otsu, 3)}`);
console.log(`Час ${hour.hour}:00, ветер ${ru(hour.wind, 1)} м/с откуда ${hour.windDir}°, ${hour.temp} °C, RH ${hour.rh}%, капли ${DROPLET}, высота ${scene.releaseH} м, ульев ${zones.filter((z) => z.kind === 'hive').length}`);
console.log(`Очагов: ${vision.detections.length}, площадь ${ru(hits / 1e4, 2)} га: ${vision.detections.map((d) => `${d.id} ${d.cls} ${ru(d.areaM2)} м2 (x ${ru(d.centroid.x * 100)}%, y ${ru(d.centroid.y * 100)}%)`).join('; ')}`);
for (const wv of [undefined, 4]) {
  const { plan, act, wind } = run(wv);
  const row = (name: string, m: PlanMetrics) =>
    `| ${name} | ${ru(m.liters, 1)} л | ${ru(m.coverage * 100)}% | ${ru(m.onTarget * 100)}% | ${beeRisk(m, act)} | ${ru(m.areaHa, 2)} га |`;
  console.log(`\nВетер ${ru(wind, 1)} м/с: точек ${plan.points.length}, сдвиг ${ru(plan.shift.meters, 1)} м = ${ru(plan.shift.cells, 1)} клетки, не обработано клеток ${plan.untreated.length}, буфер ${plan.hiveBufferM} м, цветение: ${plan.bloom.level}`);
  console.log('| Вариант | Раствор | Очаги закрыты | Доля на очагах | Риск | Площадь |\n|---|---|---|---|---|---|');
  console.log(row('Сплошная', plan.blanket));
  console.log(row('Без учёта ветра', plan.naive));
  console.log(row('DriftWise', plan.smart));
  console.log(`Экономия раствора ${ru((1 - plan.smart.liters / plan.blanket.liters) * 100)}%`);
}
