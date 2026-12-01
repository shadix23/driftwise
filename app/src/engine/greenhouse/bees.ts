// Шмели в теплице: что делать с ульем при обработке, когда опрыскивать, когда продуть и вернуть.
// Категории как в справочнике побочных эффектов Biobest (research/02-greenhouse-facts.md): совместим (улей на месте),
// закрыть улей, вынести до обработки и вернуть через N дней (дни задаются по конкретному препарату), несовместим.
// Вынесенный улей возвращают на то же место, леток в ту же сторону.
import type { ClimateReport } from './climate.ts';
import type { GhPlan, House } from './types.ts';

export type ProductCat = 'compatible' | 'close' | 'remove' | 'incompatible';

export const PRODUCT_CATS: Record<ProductCat, { label: string }> = {
  compatible: { label: 'Совместим' },
  close: { label: 'Закрыть улей' },
  remove: { label: 'Вынести улей' },
  incompatible: { label: 'Несовместим' },
};

/** срок для «вынести» по умолчанию, дней: пример, реальный берётся из базы Biobest или Koppert для препарата */
export const REMOVE_DAYS_DEFAULT = 3;

/** плотность шмелей: 1 семья на 1000 кв. м (Morandin et al. 2001: 7-15 семей на га; диапазон 0,5-3 на 1000 кв. м) */
export const HIVES_PER_1000 = 1;
export const hivesNeeded = (areaM2: number, per1000 = HIVES_PER_1000) => Math.max(1, Math.round((areaM2 / 1000) * per1000));

/** кратность воздухообмена, 1/ч: утечки плюс форточки с ветром снаружи (упрощённо) */
export const ach = (open: number, outWind: number) => 0.5 + open * (8 + 6 * outWind);
/** часы до 5% остаточной концентрации в воздухе: 3 / ACH */
export const purgeHours = (open: number, outWind: number) => 3 / ach(open, outWind);

export const PURGE_OPEN = 0.3;
const WALK = 0.5; // м/с с тележкой
const FLOW_LPM = 1.5; // л/мин из пистолета (параметр)

export type BeeAction = 'none' | 'close' | 'remove' | 'block';

export type BeePlan = {
  action: BeeAction;
  /** часы от полуночи демо-суток; больше 24 = следующие сутки */
  closeAt: number;
  sprayFrom: number;
  sprayTo: number;
  purgeTo: number;
  returnAt: number;
  sprayMin: number;
  needed: boolean;
  /** для «вынести»: через сколько дней вернуть на то же место */
  days: number;
};

export function beePlan(h: House, plan: GhPlan, climate: ClimateReport, cat: ProductCat, removeDays = REMOVE_DAYS_DEFAULT): BeePlan {
  const needed = climate.crop.pollinator === 'bumblebee';
  const sprayMin = plan.routeM / WALK / 60 + plan.smart.liters / FLOW_LPM;
  // шмели возвращаются в улей в сумерках: первый час после светлого дня
  const dusk = climate.hours.find((e, i) => i >= 12 && !e.day && (climate.hours[i - 1]?.day ?? false))?.hour ?? 18;
  const window = climate.sprayHours.filter((x) => x >= dusk);
  const closeAt = dusk + 0.5;
  const sprayFrom = Math.max(closeAt + 0.25, window[0] ?? closeAt + 0.25);
  const sprayTo = sprayFrom + sprayMin / 60;
  const purgeTo = sprayTo + purgeHours(PURGE_OPEN, h.outWind);
  const firstLight = climate.hours.find((e) => e.day)?.hour ?? 9;
  let action: BeeAction;
  if (!needed) action = 'none';
  else if (cat === 'incompatible') action = 'block';
  else if (cat === 'remove') action = 'remove';
  else if (cat === 'close') action = 'close';
  // совместимый препарат, но поток несёт туман к улью: закрыть на время обработки (правило модели)
  else action = plan.smart.hiveLoad > 0.02 ? 'close' : 'none';
  const days = action === 'remove' ? removeDays : 0;
  // вернуть: после продувки (и срока препарата); если это ночь, открыть леток утром с первым светом
  let returnAt = action === 'remove' ? sprayTo + days * 24 : purgeTo;
  const dayOf = Math.floor(returnAt / 24);
  const hod = returnAt - dayOf * 24;
  if (action !== 'none' && (hod > dusk || hod < firstLight)) returnAt = (hod > dusk ? dayOf + 1 : dayOf) * 24 + firstLight;
  return { action, closeAt, sprayFrom, sprayTo, purgeTo, returnAt, sprayMin, needed, days };
}

/** 18.5 -> «18:30», 33 -> «09:00» (следующие сутки помечает вызывающий) */
export const hhmm = (x: number) => {
  const m = Math.round((((x % 24) + 24) % 24) * 60);
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
