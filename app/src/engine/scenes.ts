import type { Scene, Zone } from './types';

// Демо-снимки сгенерированы для прототипа (tools/codex-image.sh). Ульи и жильё размечены вручную (зрение их не ищет),
// воду и цветущие зоны зрение дополнительно ищет по цвету (HSV), арык и пруд тоже размечены.
// Главная сцена - подсолнечник в бутонизации: до цветения пчёлы на посеве не кормятся (правило bloomRule).

const hives = (xs: number[], ys: number[], prefix: string): Zone[] =>
  xs.map((x, i) => ({ id: `${prefix}-h${i + 1}`, kind: 'hive', label: `Улей ${i + 1}`, center: { x, y: ys[i] ?? ys[0] } }));

export const SCENES: Scene[] = [
  {
    id: 'wheat',
    title: 'Пшеница, 15 га',
    short: 'Поле',
    place: 'Акмолинская обл., хозяйство у Шортанды',
    crop: 'яровая пшеница, фаза колошения',
    cropFlowering: false,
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
    cropFlowering: true,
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
    id: 'sunflower',
    title: 'Подсолнечник, 11,8 га',
    short: 'Подсолнечник',
    place: 'Северо-Казахстанская обл., у Петропавловска',
    crop: 'подсолнечник, бутонизация (до цветения)',
    cropFlowering: false,
    kind: 'field',
    image: '/demo/sunflower-bud.jpg',
    widthM: 420,
    heightM: 280,
    lat: 54.78,
    lon: 69.05,
    date: '2026-07-22',
    profile: { whiteIs: 'soil', cropInBloom: false },
    releaseH: 3,
    rateLHa: 10,
    windSource: 'forecast',
    seedWx: { tMean: 22, tAmp: 7, dirDay: 110, dirEve: 84, windDay: 5.2, windEve: 2.7 },
    zones: [
      ...hives(Array(8).fill(0.034), [0.235, 0.312, 0.387, 0.47, 0.552, 0.629, 0.716, 0.817], 's').map((z, i) => ({
        ...z,
        center: { x: 0.034, y: [0.235, 0.312, 0.387, 0.47, 0.552, 0.629, 0.716, 0.817][i] },
      })),
      {
        id: 's-house',
        kind: 'house',
        label: 'Жилой дом и двор',
        poly: [
          { x: 0.79, y: 0.66 },
          { x: 1, y: 0.66 },
          { x: 1, y: 0.93 },
          { x: 0.79, y: 0.93 },
        ],
      },
    ],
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
