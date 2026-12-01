// Генератор public/landing/globe.json (точки суши, Казахстан плотнее, граница). Данные: world-atlas (ISC, Natural Earth).
// Запуск: npm i --no-save world-atlas@2 topojson-client@3 d3-geo@3 && node src/three/make-globe-data.mjs public/landing/globe.json

import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoContains } from 'd3-geo';
const land = JSON.parse(readFileSync('node_modules/world-atlas/land-110m.json'));
const countries = JSON.parse(readFileSync('node_modules/world-atlas/countries-50m.json'));
const L = feature(land, land.objects.land);
const kz = feature(countries, countries.objects.countries).features.find((f) => f.id === '398');
const N = 30000, dots = [], kzd = [];
const ga = Math.PI * (3 - Math.sqrt(5));
for (let i = 0; i < N; i++) {
  const y = 1 - (i / (N - 1)) * 2, th = ga * i;
  const lat = Math.asin(y) * 180 / Math.PI;
  let lon = ((th * 180 / Math.PI) % 360); if (lon > 180) lon -= 360;
  const p = [lon, lat];
  if (geoContains(kz, p)) continue;
  else if (geoContains(L, p)) dots.push(Math.round(lat * 10), Math.round(lon * 10));
}
for (let la = 40; la < 56; la += 0.45) for (let lo = 46; lo < 88; lo += 0.45 / Math.cos(la * Math.PI / 180)) if (geoContains(kz, [lo, la])) kzd.push(Math.round(la * 10), Math.round(lo * 10));
// граница Казахстана
const border = [];
const polys = kz.geometry.type === 'Polygon' ? [kz.geometry.coordinates] : kz.geometry.coordinates;
for (const poly of polys) { const ring = poly[0]; const r = []; ring.forEach(([lo, la], i) => { if (i % 2 === 0) r.push(Math.round(la * 100) / 100, Math.round(lo * 100) / 100); }); border.push(r); }
writeFileSync(process.argv[2], JSON.stringify({ land: dots, kz: kzd, border }));
console.log(dots.length / 2, kzd.length / 2, border.map((b) => b.length / 2));
