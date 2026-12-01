// Обученный сегментатор сорняков (U-Net на MobileNetV3-Large, ONNX). Ленивая загрузка: onnxruntime-web и модель
// подтягиваются только при первом вызове segmentWeeds, основной бандл не растёт.
// Подключение: const r = await segmentWeeds(imageData); r.mask[i] === 1 -> пиксель сорняка (r.width x r.height).
import { NN_WIDTH, rgbaToChw, logitsToMask } from './prep.ts';

export type WeedMask = { width: number; height: number; mask: Uint8Array; weedShare: number };
export type NnOptions = { modelUrl?: string; wasmBase?: string; threshold?: number };

const ORT_VERSION = '1.31.1';
let session: Promise<{ ort: any; sess: any; threshold: number }> | null = null;

function load(o: NnOptions) {
  session ??= (async () => {
    const ort: any = await import('onnxruntime-web');
    // wasm-рантайм (~14 МБ, около 4 МБ по сети со сжатием) берём с CDN, чтобы не раздувать деплой; можно переопределить wasmBase
    ort.env.wasm.wasmPaths = o.wasmBase ?? `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
    ort.env.wasm.numThreads = 1; // без SharedArrayBuffer и COOP/COEP
    const base = o.modelUrl ?? '/models/weed-seg.onnx';
    const meta = await fetch(base.replace(/\.onnx$/, '.json')).then((r) => r.json()).catch(() => ({ threshold: 0.5 }));
    const sess = await ort.InferenceSession.create(base, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    return { ort, sess, threshold: meta.threshold ?? 0.5 };
  })().catch((e) => { session = null; throw e; });
  return session;
}

/** уменьшает до NN_WIDTH по ширине (как на обучении), если снимок шире */
function fit(img: ImageData): ImageData {
  if (img.width <= NN_WIDTH) return img;
  const h = Math.round((img.height / img.width) * NN_WIDTH);
  const src = new OffscreenCanvas(img.width, img.height); src.getContext('2d')!.putImageData(img, 0, 0);
  const dst = new OffscreenCanvas(NN_WIDTH, h); const c = dst.getContext('2d')!;
  c.imageSmoothingQuality = 'high'; c.drawImage(src, 0, 0, NN_WIDTH, h);
  return c.getImageData(0, 0, NN_WIDTH, h);
}

/** Маска сорняков для снимка. Маска имеет размер уменьшенного кадра (width x height в результате, не больше 384 px по ширине). */
export async function segmentWeeds(imageData: ImageData, opts: NnOptions = {}): Promise<WeedMask> {
  const { ort, sess, threshold } = await load(opts);
  const im = fit(imageData);
  const x = new ort.Tensor('float32', rgbaToChw(im.data, im.width, im.height), [1, 3, im.height, im.width]);
  const out = await sess.run({ image: x });
  const mask = logitsToMask(out.logits.data as Float32Array, opts.threshold ?? threshold);
  let s = 0; for (let i = 0; i < mask.length; i++) s += mask[i];
  return { width: im.width, height: im.height, mask, weedShare: s / mask.length };
}
