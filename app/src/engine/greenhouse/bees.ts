// Шмели в теплице: закрыть леток или вынести улей, когда опрыскивать, когда продуть и вернуть.
// Сроки возврата по классу препарата - параметры по умолчанию, ГИПОТЕЗА: точные сроки берутся из справочника
// побочных эффектов производителя биозащиты для конкретного препарата (researcher).
import type { ClimateReport } from './climate.ts';
import type { GhPlan, House } from './types.ts';

export type Product = 'bio' | 'selective' | 'contact';

export const PRODUCTS: Record<Product, { label: string; reentryH: number }> = {
  bio: { label: 'Биопрепарат', reentryH: 0 },
  selective: { label: 'Селективный', reentryH: 12 },
  contact: { label: 'Контактный', reentryH: 72 },
};

/** кратность воздухообмена, 1/ч: утечки плюс форточки с ветром снаружи (упрощённо) */
export const ach = (open: number, outWind: number) => 0.5 + open * (8 + 6 * outWind);
/** часы до 5% остаточной концентрации в воздухе: 3 / ACH */
export const purgeHours = (open: number, outWind: number) => 3 / ach(open, outWind);

export const PURGE_OPEN = 0.3;
const WALK = 0.5; // м/с с тележкой
const FLOW_LPM = 1.5; // л/мин из пистолета (параметр)

export type BeeAction = 'none' | 'close' | 'remove';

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
};

export function beePlan(h: House, plan: GhPlan, climate: ClimateReport, product: Product): BeePlan {
  const needed = climate.crop.pollinator === 'bumblebee';
  const sprayMin = plan.routeM / WALK / 60 + plan.smart.liters / FLOW_LPM;
  // шмели возвращаются в улей в сумерках: первый час после светлого дня с ФАР <= 5
  const dusk = climate.hours.find((e, i) => i >= 12 && !e.day && (climate.hours[i - 1]?.day ?? false))?.hour ?? 18;
  const window = climate.sprayHours.filter((x) => x >= dusk);
  const closeAt = dusk + 0.5;
  const sprayFrom = Math.max(closeAt + 0.25, window[0] ?? closeAt + 0.25);
  const sprayTo = sprayFrom + sprayMin / 60;
  const purgeTo = sprayTo + purgeHours(PURGE_OPEN, h.outWind);
  const hiveHit = plan.smart.hiveLoad;
  const reentry = PRODUCTS[product].reentryH;
  let action: BeeAction = 'close';
  if (!needed) action = 'none';
  else if (reentry >= 48 || hiveHit > 0.02) action = 'remove';
  else if (product === 'bio' && hiveHit < 0.002) action = 'none';
  // вернуть: после продувки и срока препарата; если это ночь, открыть леток утром с первым светом
  let returnAt = Math.max(purgeTo, sprayTo + reentry);
  const firstLight = climate.hours.find((e) => e.day)?.hour ?? 9;
  const dayOf = Math.floor(returnAt / 24);
  const hod = returnAt - dayOf * 24;
  if (hod > dusk || hod < firstLight) returnAt = (hod > dusk ? dayOf + 1 : dayOf) * 24 + firstLight;
  return { action, closeAt, sprayFrom, sprayTo, purgeTo, returnAt, sprayMin, needed };
}

/** 18.5 -> «18:30», 33 -> «09:00» (следующие сутки помечает вызывающий) */
export const hhmm = (x: number) => {
  const m = Math.round((((x % 24) + 24) % 24) * 60);
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
