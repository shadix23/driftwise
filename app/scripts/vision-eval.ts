// Метрика движка зрения на реальных UAV-снимках CoFly-WeedDB (CC BY 4.0, см. eval/SOURCE.md).
//   node --experimental-strip-types scripts/vision-eval.ts [--json]
// Движок analyze() из src/engine/vision.ts запускается без изменений, как в браузере на 384 px.
import { readFileSync, readdirSync } from 'node:fs';
import { png } from './png.ts';
import { analyze, L } from '../src/engine/vision.ts';

// по умолчанию 28 снимков из eval/; `--test` берёт тестовую часть блочного разбиения (ml/data, см. ml/prepare.py)
const useTest = process.argv.includes('--test');
const dir = new URL(useTest ? '../ml/data/' : '../eval/', import.meta.url).pathname;
const ids = useTest ? (JSON.parse(readFileSync(dir + 'split.json', 'utf8')).test as string[]).sort() : readdirSync(dir + 'images').filter((f) => f.endsWith('.png')).sort();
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
