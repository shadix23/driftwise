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

export async function diagnose(input: DiagnoseInput, env: Env) {
  const key = env.VLM_API_KEY;
  if (!key) throw Object.assign(new Error('VLM_API_KEY не задан'), { status: 503 });
  if (!input?.image?.startsWith('data:image/')) throw Object.assign(new Error('Нужен image в data URL'), { status: 400 });
  if (input.image.length > 6_000_000) throw Object.assign(new Error('Снимок больше 4 МБ'), { status: 413 });
  const base = (env.VLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
  const model = env.VLM_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(`${base}/chat/completions`, {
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
    if (!r.ok) {
      const t = await r.text();
      throw Object.assign(new Error(`VLM ${r.status}: ${t.slice(0, 200)}`), { status: 502 });
    }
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
