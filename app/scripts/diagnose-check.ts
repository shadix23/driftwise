// Проверка /api/diagnose без сети и ключа (fetch подменён): node --experimental-strip-types scripts/diagnose-check.ts
import { diagnose } from '../server/diagnose.ts';

let bad = 0;
const ok = (c: boolean, m: string) => { console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); if (!c) bad++; };
const env = { VLM_API_KEY: 'test-key' };
const img = (s: string) => 'data:image/jpeg;base64,' + Buffer.from(s).toString('base64');
const good = { choices: [{ message: { content: '{"summary":"ок","items":[{"name":"x","confidence":0.5,"evidence":"y"}],"treatment":"t","beeNote":"b"}' } }] };
let calls = 0;
let mode: 'ok' | '429' = 'ok';
globalThis.fetch = (async () => {
  calls++;
  if (mode === '429') return new Response('{"error":{"message":"Rate limit org_SECRET123 ITPM"}}', { status: 429, headers: { 'retry-after': '0' } });
  return new Response(JSON.stringify(good), { status: 200 });
}) as typeof fetch;

const err = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return e as Error & { status?: number; code?: string }; } };

// успех и кэш по хешу снимка
const a = (await diagnose({ image: img('A'), crop: 'пшеница' }, env, { ip: '1.1.1.1' })) as { source: string };
ok(a.source === 'vlm' && calls === 1, 'успешный запрос: source vlm, один вызов провайдера');
const b = (await diagnose({ image: img('A'), crop: 'пшеница' }, env, { ip: '1.1.1.1' })) as { cached?: boolean };
ok(b.cached === true && calls === 1, 'повтор того же снимка: из кэша, провайдер не вызван');
// неверные данные
ok((await err(diagnose({ image: 'x' }, env)))?.status === 400, 'не data URL: 400');
ok((await err(diagnose({ image: 'data:image/jpeg;base64,' + 'A'.repeat(1_000_000) }, env)))?.status === 413, 'слишком большой снимок: 413');
ok((await err(diagnose({ image: img('B') }, {})))?.status === 503, 'нет ключа: 503');
// 429 провайдера: ретрай и нейтральная ошибка без текста провайдера
mode = '429';
const before = calls;
const e = await err(diagnose({ image: img('C') }, env, { ip: '2.2.2.2' }));
ok(calls - before === 2, 'при 429 один повтор');
ok(e?.status === 503 && e.code === 'vlm_unavailable' && !/org_|ITPM|Rate limit/.test(e.message), `наружу нейтральная ошибка: "${e?.message}"`);
// лимит частоты: 5 в минуту с адреса
mode = 'ok';
const codes: (number | string)[] = [];
for (let i = 0; i < 7; i++) codes.push((await err(diagnose({ image: img('D' + i) }, env, { ip: '3.3.3.3' })))?.status ?? 'ok');
ok(codes.slice(0, 5).every((c) => c === 'ok') && codes[5] === 429 && codes[6] === 429, `лимит 5 в минуту на адрес (${codes.join(',')})`);

// обработчик Vercel: ни 4xx, ни 5xx на ожидаемые ситуации, всегда 200 с unavailable
// Vercel собирает api/*.ts сам и ждёт импорт с .js; в Node это сопоставляем с .ts только для проверки
const { registerHooks } = await import('node:module');
registerHooks({ resolve: (spec, ctx, next) => next(/\/server\/diagnose\.js$/.test(spec) ? spec.replace(/\.js$/, '.ts') : spec, ctx) });
const { default: handler } = await import('../api/diagnose.ts');
const call = async (body: unknown, key: string | undefined) => {
  if (key) process.env.VLM_API_KEY = key; else delete process.env.VLM_API_KEY;
  let st = 0; let out: Record<string, unknown> = {};
  const res = { status(n: number) { st = n; return res; }, json(b: unknown) { out = b as Record<string, unknown>; } };
  await handler({ method: 'POST', body, headers: { 'x-forwarded-for': '9.9.' + Math.floor(Math.random() * 250) } }, res);
  return { st, out };
};
let r = await call({ image: img('H') }, undefined);
ok(r.st === 200 && r.out.unavailable === true, 'handler: нет ключа -> 200 unavailable');
r = await call({ image: 'x' }, 'k');
ok(r.st === 200 && r.out.unavailable === true, 'handler: плохой снимок -> 200 unavailable');
r = await call('{не json', 'k');
ok(r.st === 200 && r.out.unavailable === true, 'handler: битый JSON -> 200 unavailable');
mode = '429';
r = await call({ image: img('I') }, 'k');
ok(r.st === 200 && r.out.unavailable === true, 'handler: лимит провайдера -> 200 unavailable');
globalThis.fetch = ((_u: unknown, init?: { signal?: AbortSignal }) => new Promise((_ok, no) => init?.signal?.addEventListener('abort', () => no(new Error('aborted'))))) as typeof fetch;
const t0 = Date.now();
r = await call({ image: img('J') }, 'k');
ok(r.st === 200 && r.out.unavailable === true && Date.now() - t0 < 14000, `handler: зависший провайдер -> 200 за ${Date.now() - t0} мс (< 14 с)`);
process.exit(bad ? 1 : 0);
