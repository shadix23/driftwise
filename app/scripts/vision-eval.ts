// Метрика движка зрения на реальных UAV-снимках CoFly-WeedDB (CC BY 4.0, см. eval/SOURCE.md).
//   node --experimental-strip-types scripts/vision-eval.ts [--json]
// Движок analyze() из src/engine/vision.ts запускается без изменений, как в браузере на 384 px.
import { readFileSync, readdirSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { analyze, L } from '../src/engine/vision.ts';

// минимальный декодер PNG (8 бит, без чересстрочности, типы 0/2/6), хватает для наших данных
function png(path: string): { w: number; h: number; ch: number; px: Uint8Array } {
  const b = readFileSync(path);
  let o = 8, w = 0, h = 0, ct = 0;
  const idat: Buffer[] = [];
  while (o < b.length) {
    const len = b.readUInt32BE(o), type = b.toString('ascii', o + 4, o + 8);
    if (type === 'IHDR') { w = b.readUInt32BE(o + 8); h = b.readUInt32BE(o + 12); ct = b[o + 17]; }
    if (type === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const ch = ct === 0 ? 1 : ct === 2 ? 3 : 4;
  const raw = inflateSync(Buffer.concat(idat));
  const px = new Uint8Array(w * h * ch);
  const st = w * ch;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (st + 1)];
    for (let i = 0; i < st; i++) {
      const x = raw[y * (st + 1) + 1 + i];
      const a = i >= ch ? px[y * st + i - ch] : 0;
      const u = y ? px[(y - 1) * st + i] : 0;
      const c = i >= ch && y ? px[(y - 1) * st + i - ch] : 0;
      const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
      const pr = f === 0 ? 0 : f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? u : c;
      px[y * st + i] = (x + pr) & 255;
    }
  }
  return { w, h, ch, px };
}

const dir = new URL('../eval/', import.meta.url).pathname;
const ids = readdirSync(dir + 'images').filter((f) => f.endsWith('.png')).sort();
const WEED = new Set<number>([L.weed]);
type Acc = { tp: number; fp: number; fn: number };
const add = (a: Acc, pred: boolean, gt: boolean) => { if (pred && gt) a.tp++; else if (pred) a.fp++; else if (gt) a.fn++; };
const m = (a: Acc) => ({ iou: a.tp / (a.tp + a.fp + a.fn || 1), precision: a.tp / (a.tp + a.fp || 1), recall: a.tp / (a.tp + a.fn || 1) });
const weed: Acc = { tp: 0, fp: 0, fn: 0 };
const anyFocus: Acc = { tp: 0, fp: 0, fn: 0 };
let gtPx = 0, gtVeg = 0, nPx = 0, vegPx = 0, boxHit = 0, boxN = 0, imgsWithWeed = 0, imgsDetected = 0;
const per: { id: string; gt: number; iou: number }[] = [];
for (const f of ids) {
  const im = png(dir + 'images/' + f), mk = png(dir + 'masks/' + f);
  const rgba = new Uint8ClampedArray(im.w * im.h * 4);
  for (let i = 0; i < im.w * im.h; i++) { rgba[i * 4] = im.px[i * im.ch]; rgba[i * 4 + 1] = im.px[i * im.ch + 1]; rgba[i * 4 + 2] = im.px[i * im.ch + 2]; rgba[i * 4 + 3] = 255; }
  const v = analyze({ width: im.w, height: im.h, data: rgba } as ImageData, { whiteIs: 'soil', cropInBloom: false }, { w: 5, h: 4 });
  const a: Acc = { tp: 0, fp: 0, fn: 0 };
  let g = 0;
  for (let i = 0; i < im.w * im.h; i++) {
    const gt = mk.px[i] > 0, lab = v.labels[i];
    const pw = WEED.has(lab), pf = lab === L.weed || lab === L.rust || lab === L.necrosis;
    add(a, pw, gt); add(weed, pw, gt); add(anyFocus, pf, gt);
    if (gt) { g++; gtVeg += lab !== L.soil && lab !== L.water ? 1 : 0; }
    vegPx += lab !== L.soil && lab !== L.water ? 1 : 0; nPx++;
  }
  gtPx += g;
  if (g > 0) { imgsWithWeed++; if (v.detections.length) imgsDetected++; }
  // по очагам: рамка детекции считается попаданием, если накрывает >=30% пикселей разметки внутри себя
  for (const d of v.detections) {
    boxN++;
    let inside = 0, hit = 0;
    for (let y = Math.floor(d.box.y * im.h); y < Math.ceil((d.box.y + d.box.h) * im.h); y++)
      for (let x = Math.floor(d.box.x * im.w); x < Math.ceil((d.box.x + d.box.w) * im.w); x++) { inside++; if (mk.px[y * im.w + x] > 0) hit++; }
    if (inside && hit / inside >= 0.3) boxHit++;
  }
  per.push({ id: f, gt: g / (im.w * im.h), iou: m(a).iou });
}
const r = (x: number) => Math.round(x * 1000) / 1000;
const W = m(weed), F = m(anyFocus);
const out = {
  images: ids.length,
  gtWeedShare: r(gtPx / nPx),
  weedClass: { iou: r(W.iou), precision: r(W.precision), recall: r(W.recall) },
  anyFocusClass: { iou: r(F.iou), precision: r(F.precision), recall: r(F.recall) },
  weedPolygonPixelsLabelledVegetation: r(gtVeg / (gtPx || 1)),
  predictedVegShareOfFrame: r(vegPx / nPx),
  objectLevel: { detections: boxN, detectionsOverlappingWeed30pct: boxHit, precision: r(boxHit / (boxN || 1)), imagesWithWeed: imgsWithWeed, imagesWithWeedAndAnyDetection: imgsDetected },
  perImageMedianIoU: r(per.map((p) => p.iou).sort((a, b) => a - b)[Math.floor(per.length / 2)]),
};
if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 2));
else {
  console.log(`Снимков: ${out.images}, доля сорняков в разметке: ${(out.gtWeedShare * 100).toFixed(1)}% пикселей`);
  console.log(`Класс "сорняк"    IoU ${out.weedClass.iou}  precision ${out.weedClass.precision}  recall ${out.weedClass.recall}`);
  console.log(`Любой очаг        IoU ${out.anyFocusClass.iou}  precision ${out.anyFocusClass.precision}  recall ${out.anyFocusClass.recall}`);
  console.log(`Пикселей разметки сорняка, попавших в маску растительности: ${out.weedPolygonPixelsLabelledVegetation}; всего растительности в кадре: ${out.predictedVegShareOfFrame}`);
  console.log(`Очаги-рамки: ${out.objectLevel.detections}, из них накрывают разметку >=30%: ${out.objectLevel.detectionsOverlappingWeed30pct} (precision ${out.objectLevel.precision}); снимков с сорняком ${out.objectLevel.imagesWithWeed}, из них с детекцией ${out.objectLevel.imagesWithWeedAndAnyDetection}`);
  console.log(`Медианный IoU по снимку (класс сорняк): ${out.perImageMedianIoU}`);
}
