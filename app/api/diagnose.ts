// Vercel Node-функция: тот же диагноз, что и в dev-сервере.
// Импорт с .js: в рантайме Vercel это ESM ("type": "module"), без расширения модуль не найдётся.
import { diagnose } from '../server/diagnose.js';

type Req = { method?: string; body?: unknown; headers?: Record<string, string | string[] | undefined> };
type Res = { status: (n: number) => Res; json: (b: unknown) => void };

export default async function handler(req: Req, res: Res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const xf = req.headers?.['x-forwarded-for'];
    const ip = String(Array.isArray(xf) ? xf[0] : xf ?? 'unknown').split(',')[0].trim();
    res.status(200).json(await diagnose(body as never, process.env, { ip }));
  } catch (e) {
    // Ни при каких ожиданных ситуациях не отдаём 4xx/5xx (лимит, таймаут, нет ключа, плохой снимок):
    // 200 с признаком, клиент тихо уходит на кэш или офлайн-оценку, в консоли браузера нет красных ошибок.
    const err = e as Error & { code?: string };
    if (!err.code) console.error('[api/diagnose]', err.message);
    return res.status(200).json({ unavailable: true, code: err.code ?? 'bad_request', error: err.code ? err.message : 'Некорректный запрос' });
  }
}
