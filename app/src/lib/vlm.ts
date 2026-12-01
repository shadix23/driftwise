// Диагноз: живой VLM -> кэш настоящего ответа VLM для демо-снимка -> офлайн-эвристика по детекциям.
// Источник всегда показывается в интерфейсе.
import type { Diagnosis, VisionResult } from '../engine/types';
import { CLASS_INFO } from '../engine/vision';
import cache from '../data/vlm-cache.json';

const CACHE = cache as Record<string, Diagnosis>;

export function findingsText(v: VisionResult): string {
  if (!v.detections.length) return 'очагов не найдено';
  const by: Record<string, number> = {};
  v.detections.forEach((d) => (by[CLASS_INFO[d.cls].label] = (by[CLASS_INFO[d.cls].label] ?? 0) + 1));
  return `${Object.entries(by).map(([k, n]) => `${k}: ${n}`).join(', ')}; растительность ${Math.round(v.vegCover * 100)}% кадра, поражено ${(v.stressShare * 100).toFixed(1)}%`;
}

export function snapshot(img: HTMLImageElement, w = 512): string {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = Math.round((img.naturalHeight / img.naturalWidth) * w);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}

export function heuristic(v: VisionResult, crop: string): Diagnosis {
  const has = (c: string) => v.detections.some((d) => d.cls === c);
  const items = [] as Diagnosis['items'];
  if (has('rust')) items.push({ name: 'Хлороз листьев, вероятна ржавчина', confidence: 0.55, evidence: 'жёлто-оранжевые пятна с низким индексом ExG внутри посева' });
  if (has('necrosis')) items.push({ name: 'Некроз и усыхание', confidence: 0.5, evidence: 'бурые участки без зелёного сигнала' });
  if (has('weed')) items.push({ name: 'Очаг сорняков', confidence: 0.45, evidence: 'плотное пятно более тёмной и насыщенной зелени, чем культура' });
  return {
    source: 'heuristic',
    summary: items.length ? `Диагноз из офлайн-оценки (ИИ-сервис сейчас недоступен). По цвету и индексам на снимке (${crop}) видны очаги стресса. Без VLM это предварительная оценка, нужен осмотр агронома.` : 'Диагноз из офлайн-оценки (ИИ-сервис сейчас недоступен): явных очагов не видно.',
    items,
    treatment: has('weed') && !has('rust') ? 'Гербицид точечно по очагу сорняков.' : 'Фунгицид точечно по очагам после подтверждения диагноза на месте.',
    beeNote: 'Обрабатывать вечером или ночью, не задевать цветущие растения, предупредить пасечников заранее.',
  };
}

export async function getDiagnosis(sceneId: string, img: HTMLImageElement, v: VisionResult, crop: string, kind: string): Promise<Diagnosis> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 22000);
    const r = await fetch('/api/diagnose', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: snapshot(img), crop, kind, findings: findingsText(v) }),
    });
    clearTimeout(t);
    if (!r.ok) throw new Error(String(r.status));
    const d = (await r.json()) as Diagnosis;
    if (!d.summary) throw new Error('empty');
    return d;
  } catch {
    if (CACHE[sceneId]) return { ...CACHE[sceneId], source: 'cache' };
    return heuristic(v, crop);
  }
}
