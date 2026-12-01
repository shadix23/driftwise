// минимальный декодер PNG (8 бит, без чересстрочности, типы 0/2/6), общий для скриптов замера
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
export function png(path: string): { w: number; h: number; ch: number; px: Uint8Array } {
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
