// Метрика обученной модели (ONNX) в node через onnxruntime-node на тесте блочного разбиения (ml/data/split.json).
//   node --experimental-strip-types scripts/nn-eval.ts [--set test|val|train|eval28] [--model public/models/weed-seg.onnx]
// Те же приёмы, что в браузере: src/engine/nn/prep.ts, кадр 384 px по ширине.
import { readFileSync, readdirSync } from 'node:fs';
import * as ort from 'onnxruntime-node';
import { png } from './png.ts';
import { rgbaToChw, logitsToMask } from '../src/engine/nn/prep.ts';

const arg = (k: string, d: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const set = arg('--set', 'test');
const root = new URL('../', import.meta.url).pathname;
const modelPath = root + arg('--model', 'public/models/weed-seg.onnx');
const meta = JSON.parse(readFileSync(modelPath.replace(/\.onnx$/, '.json'), 'utf8'));
let dir = root + 'ml/data/', ids: string[];
if (set === 'eval28') { dir = root + 'eval/'; ids = readdirSync(dir + 'images').filter((f) => f.endsWith('.png')).sort(); }
else ids = (JSON.parse(readFileSync(dir + 'split.json', 'utf8'))[set] as string[]).sort();
const sess = await ort.InferenceSession.create(modelPath);
let tp = 0, fp = 0, fn = 0, tn = 0, withW = 0, withHit = 0;
const t0 = performance.now();
for (const f of ids) {
  const im = png(dir + 'images/' + f), mk = png(dir + 'masks/' + f);
  const rgba = new Uint8Array(im.w * im.h * 4);
  for (let i = 0; i < im.w * im.h; i++) { rgba[i * 4] = im.px[i * im.ch]; rgba[i * 4 + 1] = im.px[i * im.ch + 1]; rgba[i * 4 + 2] = im.px[i * im.ch + 2]; }
  const out = await sess.run({ image: new ort.Tensor('float32', rgbaToChw(rgba, im.w, im.h), [1, 3, im.h, im.w]) });
  const m = logitsToMask(out.logits.data as Float32Array, meta.threshold);
  let g = 0, h = 0;
  for (let i = 0; i < m.length; i++) {
    const gt = mk.px[i] > 0;
    if (gt) g++;
    if (m[i] && gt) { tp++; h++; } else if (m[i]) fp++; else if (gt) fn++; else tn++;
  }
  if (g > 0) { withW++; if (h > 0) withHit++; }
}
const r = (x: number) => Math.round(x * 1000) / 1000;
const res = { set, images: ids.length, threshold: meta.threshold, iou: r(tp / (tp + fp + fn || 1)), precision: r(tp / (tp + fp || 1)), recall: r(tp / (tp + fn || 1)), msPerImage: Math.round((performance.now() - t0) / ids.length) };
console.log(JSON.stringify(res));
