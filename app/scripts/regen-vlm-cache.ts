// Пересоздаёт запись кэша VLM для сцены на её актуальном снимке:
//   node --experimental-strip-types scripts/regen-vlm-cache.ts sunflower
// Нужны ключ VLM_API_KEY в ../.env и python3 с Pillow (уменьшение снимка до 512 px, JPEG 0.7 как в браузере).
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { diagnose } from '../server/diagnose.ts';

const SCENES: Record<string, { image: string; crop: string; kind: string; findings: string }> = {
  sunflower: {
    image: 'public/demo/sunflower-bud.jpg',
    crop: 'подсолнечник, бутонизация (до цветения)',
    kind: 'поле',
    findings: 'Некроз, усыхание: 3, Сорняки: 1; растительность 85% кадра, поражено 7.4%',
  },
};
const id = process.argv[2] ?? 'sunflower';
const sc = SCENES[id];
if (!sc) throw new Error('неизвестная сцена ' + id);
const env: Record<string, string> = {};
for (const l of readFileSync(new URL('../../.env', import.meta.url), 'utf8').split('\n')) {
  const m = l.match(/^(VLM_\w+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const b64 = execFileSync('python3', ['-c', `
import sys,base64,io
from PIL import Image
im=Image.open(sys.argv[1]).convert('RGB'); w=512; im=im.resize((w,round(im.size[1]/im.size[0]*w)))
b=io.BytesIO(); im.save(b,'JPEG',quality=70); sys.stdout.write(base64.b64encode(b.getvalue()).decode())`, sc.image]).toString();
const out = (await diagnose({ image: 'data:image/jpeg;base64,' + b64, crop: sc.crop, kind: sc.kind, findings: sc.findings }, env, { ip: 'regen' })) as Record<string, unknown>;
delete out.cached;
const p = new URL('../src/data/vlm-cache.json', import.meta.url);
const cache = JSON.parse(readFileSync(p, 'utf8'));
cache[id] = out;
writeFileSync(p, JSON.stringify(cache, null, 1) + '\n');
console.log('кэш обновлён:', id, String(out.summary).slice(0, 120));
