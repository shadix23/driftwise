import { createHash } from 'node:crypto';
// VLM-диагноз через любой OpenAI-совместимый API (по умолчанию Groq, Llama 4 Scout с поддержкой изображений).
// Ключ только из окружения сервера, в браузер не попадает.
export type DiagnoseInput = {
  image: string; // data:image/jpeg;base64,...
  crop?: string;
  kind?: string;
  findings?: string;
};

export type Env = { VLM_BASE_URL?: string; VLM_MODEL?: string; VLM_API_KEY?: string };

const SYSTEM = `Ты агроном-фитопатолог. Тебе показывают снимок поля, сада или теплицы и результаты компьютерного зрения.
Ответь строго JSON без пояснений вокруг, на русском, по схеме:
{"summary":"1-2 предложения, что происходит с растениями","items":[{"name":"болезнь, вредитель или стресс","confidence":0.0-1.0,"evidence":"какие признаки видно на снимке"}],"treatment":"класс обработки и способ (точечно, по очагам), без торговых названий","beeNote":"как защитить пчёл и цветущие растения при этой обработке"}
Не выдумывай то, чего не видно. 1-3 пункта в items. Если уверенность низкая, так и скажи.`;

// Нейтральные ошибки: текст провайдера (id организации, лимиты) наружу не уходит, детали только в лог сервера.
const fail = (status: number, error: string, code: string) => Object.assign(new Error(error), { status, code });

// Кэш ответов по хешу снимка (живёт, пока жива функция) и простой лимит частоты.
const memCache = new Map<string, { at: number; out: Diagnosis }>();
const CACHE_TTL = 6 * 3600_000;
const hits = new Map<string, number[]>();
const PER_IP = 5; // запросов в минуту с одного адреса
const GLOBAL = 25; // и всего на функцию (защита ключа)

function allow(ip: string): boolean {
  const now = Date.now();
  const take = (k: string, max: number) => {
    const arr = (hits.get(k) ?? []).filter((t) => now - t < 60_000);
    if (arr.length >= max) { hits.set(k, arr); return false; }
    arr.push(now);
    hits.set(k, arr);
    return true;
  };
  if (hits.size > 500) hits.clear();
  return take('*', GLOBAL) && take(ip, PER_IP);
}

type Diagnosis = Awaited<ReturnType<typeof callVlm>>;

// Снимок приходит уже уменьшенным клиентом (512 px, JPEG ~0.7, около 30-60 КБ). Здесь жёсткий потолок.
const MAX_IMAGE = 900_000;

export async function diagnose(input: DiagnoseInput, env: Env, opts: { ip?: string } = {}) {
  if (!env.VLM_API_KEY) throw fail(503, 'Диагноз по ИИ сейчас недоступен', 'vlm_unavailable');
  if (!input?.image?.startsWith('data:image/')) throw fail(400, 'Нужен image в data URL', 'bad_request');
  if (input.image.length > MAX_IMAGE) throw fail(413, 'Снимок слишком большой, уменьшите до 512 px', 'too_large');
  const ck = createHash('sha256').update(input.image).update('|' + (input.crop ?? '') + '|' + (input.kind ?? '')).digest('hex');
  const hit = memCache.get(ck);
  if (hit && Date.now() - hit.at < CACHE_TTL) return { ...hit.out, cached: true };
  if (!allow(opts.ip || 'local')) throw fail(429, 'Слишком много запросов, повторите через минуту', 'rate_limited');
  try {
    const out = await callVlm(input, env);
    if (memCache.size > 100) memCache.clear();
    memCache.set(ck, { at: Date.now(), out });
    return out;
  } catch (e) {
    const err = e as Error & { code?: string };
    if (err.code) throw err;
    console.error('[diagnose] provider error:', err.message);
    throw fail(503, 'Диагноз по ИИ сейчас недоступен', 'vlm_unavailable');
  }
}

async function callVlm(input: DiagnoseInput, env: Env) {
  const key = env.VLM_API_KEY!;
  const base = (env.VLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
  const model = env.VLM_MODEL || 'qwen/qwen3.8-27b';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000) // общий бюджет на запрос с ретраем; функция живёт до 30 с;
  try {
    const send = () => fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 700,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          {
            role: 'user',
            content: [
              { type: 'text', text: `Культура: ${input.crop || 'не указана'}. Тип участка: ${input.kind || 'поле'}. Компьютерное зрение нашло: ${input.findings || 'нет данных'}.` },
              { type: 'image_url', image_url: { url: input.image } },
            ],
          },
        ],
      }),
    });
    let r = await send();
    // лимит токенов в минуту: один повтор после паузы (по Retry-After, не дольше 8 с)
    // суточный лимит (TPD) повтором не лечится: сразу отказ, без 8 с ожидания
    if (r.status === 429 && /per day|TPD/.test(await r.clone().text())) throw new Error('VLM 429 daily quota');
    if (r.status === 429) {
      const wait = Math.min(3, Math.max(1, Number(r.headers.get('retry-after')) || 2));
      await new Promise((ok) => setTimeout(ok, wait * 1000));
      r = await send();
    }
    if (!r.ok) throw new Error(`VLM ${r.status}: ${(await r.text()).slice(0, 200)}`); // только в лог
    const j = await r.json();
    const text: string = j.choices?.[0]?.message?.content ?? '';
    const parsed = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    return {
      source: 'vlm' as const,
      model,
      at: new Date().toISOString(),
      summary: String(parsed.summary ?? ''),
      items: (Array.isArray(parsed.items) ? parsed.items : []).slice(0, 3).map((it: Record<string, unknown>) => ({
        name: String(it.name ?? ''),
        confidence: Math.max(0, Math.min(1, Number(it.confidence) || 0)),
        evidence: String(it.evidence ?? ''),
      })),
      treatment: String(parsed.treatment ?? ''),
      beeNote: String(parsed.beeNote ?? ''),
    };
  } finally {
    clearTimeout(timer);
  }
}
