// Демо-теплица: фермерская блочная, 4 пролёта по 7,2 м, длина 60 м (1728 кв. м), томат. Данные правдоподобные, не замер.
import type { ClimateHour, House } from './types.ts';

const PHOTO = '/demo/greenhouse-tomato.jpg';

export const DEMO_HOUSE: House = {
  id: 'gh-demo',
  title: 'Теплица 1, томат',
  crop: 'tomato',
  lengthM: 60,
  spans: 4,
  spanW: 7.2,
  rowPitch: 1.8,
  rowW: 0.8,
  headM: 4,
  tailM: 2,
  // HAF-контур: по пролётам 0 и 2 поток идёт к дальнему торцу, по 1 и 3 обратно
  fans: [
    { id: 'f1', x: 10, y: 3.6, dir: 1, u0: 4 },
    { id: 'f2', x: 34, y: 3.6, dir: 1, u0: 4 },
    { id: 'f3', x: 50, y: 10.8, dir: -1, u0: 4 },
    { id: 'f4', x: 26, y: 10.8, dir: -1, u0: 4 },
    { id: 'f5', x: 10, y: 18, dir: 1, u0: 4 },
    { id: 'f6', x: 34, y: 18, dir: 1, u0: 4 },
    { id: 'f7', x: 50, y: 25.2, dir: -1, u0: 4 },
    { id: 'f8', x: 26, y: 25.2, dir: -1, u0: 4 },
  ],
  hives: [
    { id: 'b1', x: 24, y: 3.6 },
    { id: 'b2', x: 54, y: 18 },
  ],
  hotspots: [
    { id: 'h1', cls: 'botrytis', x: 16, y: 4.5, row: 2, areaM2: 6, severity: 0.8, photo: { src: PHOTO, pos: '22% 35%' } },
    { id: 'h2', cls: 'mildew', x: 31, y: 11.7, row: 6, areaM2: 8, severity: 0.55, photo: { src: PHOTO, pos: '68% 40%' } },
    { id: 'h3', cls: 'whitefly', x: 45, y: 17.1, row: 9, areaM2: 5, severity: 0.6, photo: { src: PHOTO, pos: '40% 72%' } },
    { id: 'h4', cls: 'blight', x: 22, y: 24.3, row: 13, areaM2: 4, severity: 0.7, photo: { src: PHOTO, pos: '86% 76%' } },
  ],
  rateLM2: 0.12, // норма раствора: параметр хозяйства, без источника (research/02-greenhouse-facts.md, п. 4)
  outWind: 2.5,
  outDir: 290,
};

/** Сутки в декабре: сырая ночь и утро (роса), солнечный полдень с перегревом при закрытых форточках, короткий световой день. */
export const DEMO_CLIMATE: ClimateHour[] = [
  [15.8, 91, 0], [15.6, 92, 0], [15.4, 92, 0], [15.3, 93, 0], [15.1, 93, 0], [15.0, 94, 0],
  [14.9, 94, 0], [15.0, 94, 0], [15.6, 92, 5], [17.5, 86, 40], [20.5, 76, 120], [24.0, 66, 230],
  [27.5, 58, 310], [29.6, 54, 330], [29.0, 55, 280], [26.5, 60, 180], [23.0, 68, 70], [20.0, 75, 5],
  [18.6, 79, 0], [18.0, 81, 0], [17.4, 84, 0], [16.9, 86, 0], [16.4, 88, 0], [16.0, 90, 0],
].map(([t, rh, par], hour) => ({ hour, t, rh, par }));
