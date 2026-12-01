// Слот scroll-scrub видео первого экрана (рендер video-editor: smart-bloom/video/).
// Пока видео нет, первый экран живёт на FieldScene с мгновенным постером.
// Подключение одной правкой: заменить null на объект ниже (пути и опорные секунды из video/segments.json).
//
// export const STORY_VIDEO: StoryVideo | null = {
//   hd: '/landing/story-1080.mp4',
//   sd: '/landing/story-720.mp4',
//   poster: '/landing/story-poster.jpg',
//   beats: [6, 9, 11, 12.5, 17],
// };
//
// Для плавной перемотки видео кодируется с частыми ключевыми кадрами (например, ffmpeg -g 6 -movflags +faststart).

export type StoryVideo = {
  /** 1080p для широких экранов */
  hd: string;
  /** 720p для телефонов (ширина до 820 px) */
  sd: string;
  /** первый кадр сюжета, показывается сразу */
  poster: string;
  /**
   * Опорные секунды видео: начало кадра 1 (поле), 2 (сплошная), 3 (облако у ульев), 4 (DriftWise) и конец.
   * Скролл внутри кадра линейно ведёт currentTime между соседними опорами.
   */
  beats: [number, number, number, number, number];
};

export const STORY_VIDEO: StoryVideo | null = null;

/** Постер живой сцены: показывается до первого кадра WebGL и без WebGL. */
export const FIELD_POSTER = '/landing/hero-poster.jpg';

/**
 * Числа демо-сцены, одно место на весь лендинг. Источник: hackathon/jury/ui-text-fixes.md,
 * «Рекомендация: сетка 72» (решение: сетка 72). Когда мастер допишет блок «Числа для всех (сетка 72)»,
 * сверить значения здесь.
 */
export const NUM = {
  /** сплошная обработка, л */
  blanket: 101.0,
  /** точечно без учёта ветра, л */
  naive: 10.9,
  /** DriftWise, л */
  smart: 12.0,
  /** покрытие очагов дозой, % */
  covNaive: 85,
  covSmart: 94,
  /** средний сдвиг облака от точки выпуска, м */
  shiftM: 10,
  /** экономия раствора, % */
  saving: 88,
  hotspots: 3,
};

/** 101.0 -> «101,0» */
export const ru = (v: number, d = 1) => v.toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d });
