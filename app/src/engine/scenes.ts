import type { Scene, Zone } from './types';

// Демо-снимки сгенерированы для прототипа (tools/codex-image.sh), разметка ульев, воды и жилья сделана вручную.
// Цветущие зоны дополнительно ищет зрение (auto).

const hives = (xs: number[], ys: number[], prefix: string): Zone[] =>
  xs.map((x, i) => ({ id: `${prefix}-h${i + 1}`, kind: 'hive', label: `Улей ${i + 1}`, center: { x, y: ys[i] ?? ys[0] } }));

export const SCENES: Scene[] = [
  {
    id: 'wheat',
    title: 'Пшеница, 15 га',
    short: 'Поле',
    place: 'Акмолинская обл., хозяйство у Шортанды',
    crop: 'яровая пшеница, фаза колошения',
    kind: 'field',
    image: '/demo/field-wheat.jpg',
    widthM: 480,
    heightM: 320,
    lat: 51.71,
    lon: 71.02,
    date: '2026-06-18',
    profile: { whiteIs: 'soil' },
    releaseH: 3,
    rateLHa: 10,
    windSource: 'forecast',
    seedWx: { tMean: 21, tAmp: 7, dirDay: 75, dirEve: 52, windDay: 5.6, windEve: 2.6 },
    zones: [
      ...hives([0.032, 0.07, 0.108, 0.147, 0.185, 0.225], [0.905], 'w'),
      {
        id: 'w-flower',
        kind: 'flower',
        label: 'Цветущая полоса: донник, шалфей',
        poly: [
          { x: 0, y: 0.7 },
          { x: 0.1, y: 0.75 },
          { x: 0.22, y: 0.85 },
          { x: 0.36, y: 1 },
          { x: 0, y: 1 },
        ],
      },
      {
        id: 'w-canal',
        kind: 'water',
        label: 'Арык',
        poly: [
          { x: 0.955, y: 0.03 },
          { x: 0.995, y: 0.03 },
          { x: 0.995, y: 1 },
          { x: 0.955, y: 1 },
        ],
      },
    ],
  },
  {
    id: 'orchard',
    title: 'Яблоневый сад, 3,8 га',
    short: 'Сад',
    place: 'Алматинская обл., предгорья у Талгара',
    crop: 'яблоня, полное цветение',
    kind: 'orchard',
    image: '/demo/orchard-apple.jpg',
    widthM: 240,
    heightM: 160,
    lat: 43.3,
    lon: 77.24,
    date: '2026-04-24',
    profile: { whiteIs: 'flower' },
    releaseH: 4,
    rateLHa: 12,
    windSource: 'forecast',
    seedWx: { tMean: 15, tAmp: 8, dirDay: 120, dirEve: 95, windDay: 4.8, windEve: 2.1 },
    zones: [
      ...hives([0.278, 0.278, 0.278, 0.278, 0.278, 0.278], [0.289, 0.371, 0.462, 0.552, 0.636, 0.718], 'o').map((z, i) => ({
        ...z,
        center: { x: 0.278, y: [0.289, 0.371, 0.462, 0.552, 0.636, 0.718][i] },
      })),
      {
        id: 'o-house',
        kind: 'house',
        label: 'Жилой дом',
        poly: [
          { x: 0.83, y: 0.03 },
          { x: 1, y: 0.03 },
          { x: 1, y: 0.3 },
          { x: 0.83, y: 0.3 },
        ],
      },
      {
        id: 'o-pond',
        kind: 'water',
        label: 'Пруд',
        poly: Array.from({ length: 14 }, (_, i) => {
          const a = (i / 14) * Math.PI * 2;
          return { x: 0.883 + Math.cos(a) * 0.075, y: 0.82 + Math.sin(a) * 0.11 };
        }),
      },
    ],
  },
  {
    id: 'greenhouse',
    title: 'Теплица, томат',
    short: 'Теплица',
    place: 'Туркестанская обл., блок 3',
    crop: 'томат, цветение и плодоношение',
    kind: 'greenhouse',
    image: '/demo/greenhouse-tomato.jpg',
    widthM: 48,
    heightM: 32,
    lat: 42.32,
    lon: 69.59,
    date: '2026-03-12',
    profile: { whiteIs: 'soil' },
    releaseH: 1.2,
    rateLHa: 600,
    windSource: 'ventilation',
    seedWx: { tMean: 23, tAmp: 4, dirDay: 180, dirEve: 175, windDay: 0.9, windEve: 0.5 },
    zones: [{ id: 'g-h1', kind: 'hive', label: 'Улей шмелей', center: { x: 0.475, y: 0.18 } }],
  },
];

export const sceneById = (id: string) => SCENES.find((s) => s.id === id) ?? SCENES[0];

export const UPLOAD_SCENE: Scene = {
  id: 'upload',
  title: 'Ваш снимок',
  short: 'Свой',
  place: 'Загруженное фото',
  crop: 'культура не указана',
  kind: 'field',
  image: '',
  widthM: 200,
  heightM: 133,
  lat: 43.24,
  lon: 76.89,
  date: '2026-06-18',
  profile: { whiteIs: 'soil' },
  releaseH: 3,
  rateLHa: 10,
  windSource: 'forecast',
  seedWx: { tMean: 22, tAmp: 7, dirDay: 270, dirEve: 250, windDay: 5, windEve: 2.5 },
  zones: [],
};
