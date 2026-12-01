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
    const err = e as Error & { status?: number; code?: string };
    // наружу только нейтральные ошибки с кодом; всё неожиданное (в т.ч. ошибки разбора) без деталей
    // сервис ИИ недоступен (нет ключа, квота, сбой провайдера): 200 с признаком, чтобы клиент тихо перешёл на кэш или офлайн-оценку без красной ошибки в консоли
    if (err.code === 'vlm_unavailable') return res.status(200).json({ unavailable: true, code: err.code, error: err.message });
    if (err.code) return res.status(err.status ?? 500).json({ error: err.message, code: err.code });
    console.error('[api/diagnose]', err.message);
    res.status(400).json({ error: 'Некорректный запрос', code: 'bad_request' });
  }
}
