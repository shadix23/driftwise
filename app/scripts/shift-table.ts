// Таблица «сдвиг против ветра» для лендинга из того же движка, что приложение (simulateKernel + kernelShift).
// Параметры как у демо-поля в приложении: мелкие капли, ночь (stable 1), порывы 1,4 x ветер, сетка 72, высота releaseHeight.
// Запуск: node --experimental-strip-types scripts/shift-table.ts  -> вставить массив в src/three/field.ts (SHIFT_TABLE).
import { simulateKernel } from '../src/engine/drift.ts';
import { kernelShift } from '../src/engine/optimize.ts';
import { releaseHeight } from '../src/three/field.ts';
const cellM = 420 / 72;
const spotR = Math.max(cellM * 1.6, 1.2);
const raw: number[] = [];
for (let i = 0; i <= 65; i++) {
  const w = 0.5 + i * 0.1;
  let s = 0;
  for (const seed of [7, 11, 23, 41]) {
    const K = simulateKernel({ wind: w, windDir: 270, releaseH: releaseHeight(w), droplet: 'fine', stable: 1, gust: Math.round(w * 14) / 10, evap: 1 }, cellM, spotR, 2400, seed);
    s += kernelShift(K, cellM).m;
  }
  raw.push(s / 4);
}
// сглаживание шумa Монте-Карло: скользящее среднее по 5 точкам, потом монотонность (сдвиг не убывает с ветром)
const sm = raw.map((_, i) => { const a = raw.slice(Math.max(0, i - 2), i + 3); return a.reduce((x, y) => x + y, 0) / a.length; });
for (let i = 1; i < sm.length; i++) sm[i] = Math.max(sm[i], sm[i - 1]);
console.log(JSON.stringify(sm.map((v) => Math.round(v * 10) / 10)));
console.log('2.6 ->', sm[21].toFixed(2), ' 3.0 ->', sm[25].toFixed(2), ' raw 2.6', raw[21].toFixed(2));
