// Сверка модели сноса с опубликованными базовыми значениями сноса (Rautmann et al. 2001, JKI «Abdrifteckwerte», Ackerbau).
// Эталон: 90-й процентиль осевшего сноса, % от нормы внесения на единицу площади, на расстоянии x от края обработанного поля,
// штанговый опрыскиватель, полевые культуры (< 50 см), стандартные щелевые распылители.
// Наш прогон: тот же движок (turbulence/spawn/step из src/engine/drift.ts), выпуск 0,5 м, средние капли, ветер 2-5 м/с.
// Поле шириной L по ветру обработано равномерно, поэтому осадок на расстоянии x за краем = P(x <= снос < x + L) единиц нормы.
// Запуск: npm run validate:drift  (пишет ../hackathon/drift-validation.svg и .json)
import { writeFileSync } from 'node:fs';
import { mulberry32, spawn, SPREAD, step, turbulence } from '../src/engine/drift.ts';
import type { DriftParams } from '../src/engine/types.ts';

// JKI, Tabelle der Abdrifteckwerte (2010), Ackerbau, 1 обработка; = Rautmann, Streloke, Winkler (2001), Mitt. BBA 383, 133-141.
const REF: [number, number][] = [
  [1, 2.77], [3, 0.95], [5, 0.57], [10, 0.29], [15, 0.2], [20, 0.15], [30, 0.1], [40, 0.07], [50, 0.06],
];
const FIELD_L = 100; // глубина обработанного поля по ветру, м
const N = 200_000;

/** смещения по ветру (м) для N капель, выпущенных в одной точке; та же логика шагов, что simulateKernel */
function landings(p: DriftParams, n = N, seed = 11): { xs: Float64Array; lost: number } {
  const T = turbulence(p);
  const rnd = mulberry32(seed);
  const xs = new Float64Array(n);
  let k = 0;
  let lost = 0;
  for (let i = 0; i < n; i++) {
    const pt = spawn(rnd, T, p.droplet, 0, p.evap, SPREAD[p.atomizer ?? 'rotary']);
    const dt = pt.vs < 0.3 ? 0.12 : 0.05;
    let landed = false;
    for (let s = 0; s < 1400; s++) {
      step(pt, T, dt, rnd);
      if (pt.z <= 0) { landed = true; break; }
      if (pt.x > 420) break;
    }
    if (landed) xs[k++] = pt.x;
    else lost++;
  }
  return { xs: xs.slice(0, k).sort(), lost };
}

/** осадок за краем поля, % нормы: доля капель с x <= снос < x + L */
function deposit(xs: Float64Array, n: number, x: number): number {
  const lo = lowerBound(xs, x);
  const hi = lowerBound(xs, x + FIELD_L);
  return ((hi - lo) / n) * 100;
}
function lowerBound(a: Float64Array, v: number): number {
  let l = 0, r = a.length;
  while (l < r) { const m = (l + r) >> 1; if (a[m] < v) l = m + 1; else r = m; }
  return l;
}

const base: DriftParams = { wind: 3, windDir: 0, releaseH: 0.5, droplet: 'medium', stable: 0, gust: 0, evap: 1, atomizer: 'hydraulic' };
const cases = [
  { id: 'w2', label: 'ветер 2 м/с', p: { ...base, wind: 2 } },
  { id: 'w3', label: 'ветер 3 м/с (основной)', p: base },
  { id: 'w4', label: 'ветер 4 м/с', p: { ...base, wind: 4 } },
  { id: 'w5', label: 'ветер 5 м/с', p: { ...base, wind: 5 } },
  { id: 'old', label: 'до калибровки (сигма 0,35), 3 м/с', p: { ...base, atomizer: 'rotary' as const } },
];

const ru = (v: number, d = 2) => v.toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d });
const results = cases.map((c) => {
  const { xs, lost } = landings(c.p);
  const curve = REF.map(([x]) => deposit(xs, N, x));
  return { ...c, curve, lost: lost / N };
});

function metrics(curve: number[]) {
  const lr = REF.map(([, r]) => Math.log10(r));
  const lm = curve.map((m) => Math.log10(Math.max(m, 1e-4)));
  const err = lm.map((v, i) => v - lr[i]);
  const mean = lr.reduce((a, b) => a + b, 0) / lr.length;
  const ssRes = err.reduce((a, e) => a + e * e, 0);
  const ssTot = lr.reduce((a, v) => a + (v - mean) ** 2, 0);
  return {
    r2log: 1 - ssRes / ssTot,
    rmseLog: Math.sqrt(ssRes / err.length),
    bias: Math.pow(10, err.reduce((a, b) => a + b, 0) / err.length),
    fac2: err.filter((e) => Math.abs(e) <= Math.log10(2)).length,
    // форма кривой без учёта уровня: квадрат корреляции логарифмов и наклон степенной аппроксимации
    shapeR2: corr(lr, lm) ** 2,
    slope: slopeLog(lm),
  };
}
function corr(a: number[], b: number[]) {
  const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length;
  let sab = 0, saa = 0, sbb = 0;
  a.forEach((v, i) => { sab += (v - ma) * (b[i] - mb); saa += (v - ma) ** 2; sbb += (b[i] - mb) ** 2; });
  return sab / Math.sqrt(saa * sbb);
}
/** наклон log10(осадок) от log10(x) на 1-20 м (у Rautmann для полевых культур около -1) */
function slopeLog(lm: number[]) {
  const pts = REF.map(([x], i) => [Math.log10(x), lm[i]]).filter((_, i) => REF[i][0] <= 20);
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  return pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
}

console.log(`Эталон: JKI/Rautmann 2001, Ackerbau, 90-й процентиль. Модель: выпуск ${base.releaseH} м, капли ${base.droplet}, поле ${FIELD_L} м, ${N} капель\n`);
console.log(`| x, м | эталон, % | ${results.map((r) => r.label).join(' | ')} |`);
console.log(`|---|---|${results.map(() => '---').join('|')}|`);
REF.forEach(([x, r], i) => console.log(`| ${x} | ${ru(r)} | ${results.map((c) => `${ru(c.curve[i], 3)} (x${ru(c.curve[i] / r, 2)})`).join(' | ')} |`));
const out = results.map((r) => ({ id: r.id, label: r.label, wind: r.p.wind, curve: r.curve, lost: r.lost, ...metrics(r.curve) }));
console.log('');
for (const o of out) {
  console.log(`${o.label}: форма R2 ${ru(o.shapeR2)}, наклон ${ru(o.slope)} (эталон ${ru(slopeLog(REF.map(([, r]) => Math.log10(r))))}), R2(log10) ${ru(o.r2log)}, RMSE(log10) ${ru(o.rmseLog)}, среднее отношение модель/эталон x${ru(o.bias)}, в пределах коэффициента 2: ${o.fac2} из ${REF.length}, улетело дальше 420 м ${ru(o.lost * 100, 1)}%`);
}

// ---------- график SVG (лог-лог) ----------
const W = 1200, H = 760, ml = 110, mr = 40, mt = 90, mb = 100;
const x0 = Math.log10(0.8), x1 = Math.log10(60), y0 = -3, y1 = Math.log10(20);
const sx = (x: number) => ml + ((Math.log10(x) - x0) / (x1 - x0)) * (W - ml - mr);
const sy = (y: number) => mt + (1 - (Math.log10(Math.max(y, 1e-3)) - y0) / (y1 - y0)) * (H - mt - mb);
const main = out.find((o) => o.id === 'w4')!;
const w3 = out.find((o) => o.id === 'w3')!;
const old = out.find((o) => o.id === 'old')!;
const lo = out.find((o) => o.id === 'w2')!, hi = out.find((o) => o.id === 'w5')!;
const band = [...REF.map(([x], i) => `${sx(x)},${sy(Math.max(lo.curve[i], hi.curve[i]))}`), ...REF.map(([x], i) => `${sx(x)},${sy(Math.min(lo.curve[i], hi.curve[i]))}`).reverse()].join(' ');
const f2 = [...REF.map(([x, r]) => `${sx(x)},${sy(r * 2)}`), ...REF.map(([x, r]) => `${sx(x)},${sy(r / 2)}`).reverse()].join(' ');
const path = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(' ');
const xt = [1, 2, 3, 5, 10, 20, 30, 50];
const yt = [0.001, 0.01, 0.1, 1, 10];
const yl = (v: number) => (v >= 1 ? String(v) : v.toString().replace('.', ','));
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter, Helvetica, Arial, sans-serif">
<rect width="${W}" height="${H}" fill="#fbfaf6"/>
<text x="${ml}" y="44" font-size="28" font-weight="700" fill="#1d2a22">DriftWise и эталонные значения сноса (JKI / Rautmann 2001)</text>
<text x="${ml}" y="74" font-size="17" fill="#55605a">Осевший снос за краем поля, % от нормы. Штанга 0,5 м, средние капли, полевые культуры. Шкалы логарифмические.</text>
${yt.map((v) => `<line x1="${ml}" x2="${W - mr}" y1="${sy(v)}" y2="${sy(v)}" stroke="#e3e0d6"/><text x="${ml - 14}" y="${sy(v) + 6}" font-size="16" text-anchor="end" fill="#55605a">${yl(v)}</text>`).join('\n')}
${xt.map((v) => `<line y1="${mt}" y2="${H - mb}" x1="${sx(v)}" x2="${sx(v)}" stroke="#e3e0d6"/><text y="${H - mb + 28}" x="${sx(v)}" font-size="16" text-anchor="middle" fill="#55605a">${v}</text>`).join('\n')}
<text x="${(ml + W - mr) / 2}" y="${H - 34}" font-size="18" text-anchor="middle" fill="#1d2a22">расстояние от края обработки по ветру, м</text>
<text transform="translate(34 ${(mt + H - mb) / 2}) rotate(-90)" font-size="18" text-anchor="middle" fill="#1d2a22">осадок, % от нормы</text>
<polygon points="${f2}" fill="#8a7a3a" opacity="0.10"/>
<polygon points="${band}" fill="#2f7d55" opacity="0.18"/>
<path d="${path(REF.map(([x, r]) => [x, r]))}" fill="none" stroke="#1d2a22" stroke-width="3" stroke-dasharray="8 6"/>
${REF.map(([x, r]) => `<rect x="${sx(x) - 7}" y="${sy(r) - 7}" width="14" height="14" fill="#1d2a22"/>`).join('')}
<path d="${path(REF.map(([x], i) => [x, old.curve[i]]))}" fill="none" stroke="#a8a49a" stroke-width="2.5" stroke-dasharray="3 5"/>
<path d="${path(REF.map(([x], i) => [x, w3.curve[i]]))}" fill="none" stroke="#2f7d55" stroke-width="2.5" stroke-dasharray="10 6"/>
<path d="${path(REF.map(([x], i) => [x, main.curve[i]]))}" fill="none" stroke="#2f7d55" stroke-width="4"/>
${REF.map(([x], i) => `<circle cx="${sx(x)}" cy="${sy(main.curve[i])}" r="7" fill="#2f7d55"/>`).join('')}
<g transform="translate(${W - mr - 430} ${mt + 16})">
<rect width="420" height="212" fill="#fbfaf6" stroke="#e3e0d6"/>
<rect x="18" y="20" width="14" height="14" fill="#1d2a22"/><text x="46" y="33" font-size="16" fill="#1d2a22">эталон JKI, 90-й процентиль</text>
<circle cx="25" cy="58" r="7" fill="#2f7d55"/><text x="46" y="64" font-size="16" fill="#1d2a22">DriftWise, ветер 4 м/с</text>
<rect x="16" y="80" width="20" height="14" fill="#2f7d55" opacity="0.3"/><text x="46" y="93" font-size="16" fill="#1d2a22">DriftWise, ветер 2-5 м/с</text>
<rect x="16" y="108" width="20" height="14" fill="#8a7a3a" opacity="0.25"/><text x="46" y="121" font-size="16" fill="#1d2a22">коридор «в 2 раза» от эталона</text>
<line x1="14" x2="38" y1="150" y2="150" stroke="#2f7d55" stroke-width="2.5" stroke-dasharray="10 6"/><text x="46" y="156" font-size="16" fill="#1d2a22">DriftWise, ветер 3 м/с</text>
<line x1="14" x2="38" y1="184" y2="184" stroke="#a8a49a" stroke-width="2.5" stroke-dasharray="3 5"/><text x="46" y="190" font-size="16" fill="#1d2a22">до калибровки спектра, 3 м/с</text>
</g>
<text x="${ml}" y="${H - 8}" font-size="15" fill="#55605a">4 м/с: R² (log) ${ru(main.r2log)}, в пределах коэффициента 2: ${main.fac2} из ${REF.length}. 3 м/с: та же форма (R² формы ${ru(w3.shapeR2)}), уровень ниже в ${ru(1 / w3.bias, 1)} раза. Эталон: Rautmann et al. 2001.</text>
</svg>`;
const dir = new URL('../../hackathon/', import.meta.url).pathname;
writeFileSync(dir + 'drift-validation.svg', svg);
writeFileSync(dir + 'drift-validation.json', JSON.stringify({ reference: REF, fieldDepthM: FIELD_L, particles: N, params: base, results: out }, null, 1));
console.log(`\nSVG: ${dir}drift-validation.svg`);
