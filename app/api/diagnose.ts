// Vercel Node-функция: тот же диагноз, что и в dev-сервере.
// Импорт с .js: в рантайме Vercel это ESM ("type": "module"), без расширения модуль не найдётся.
import { diagnose } from '../server/diagnose.js';

type Req = { method?: string; body?: unknown };
type Res = { status: (n: number) => Res; json: (b: unknown) => void };

export default async function handler(req: Req, res: Res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    res.status(200).json(await diagnose(body as never, process.env));
  } catch (e) {
    const err = e as Error & { status?: number };
    res.status(err.status ?? 500).json({ error: err.message });
  }
}
