// Типы режима «Теплица». Координаты в метрах: x вдоль рядов (длина теплицы), y поперёк (через пролёты), y вниз.

export type GhCrop = 'tomato' | 'cucumber' | 'pepper';

export type GhClass = 'botrytis' | 'mildew' | 'whitefly' | 'blight';

export type Fan = { id: string; x: number; y: number; /** направление струи: +1 по x или -1 */ dir: 1 | -1; /** скорость на выходе, м/с */ u0: number };

export type Hive = { id: string; x: number; y: number };

export type Hotspot = {
  id: string;
  cls: GhClass;
  /** центр очага, м */
  x: number;
  y: number;
  /** индекс ряда */
  row: number;
  /** площадь поражения, кв. м */
  areaM2: number;
  /** 0..1 */
  severity: number;
  /** кадр с телефона: файл и смещение кадрирования для object-position */
  photo: { src: string; pos: string };
};

export type House = {
  id: string;
  title: string;
  crop: GhCrop;
  /** длина вдоль рядов, м */
  lengthM: number;
  spans: number;
  spanW: number;
  /** шаг рядов, м; ряды по y = rowPitch * (k + 0.5) */
  rowPitch: number;
  /** ширина двойного ряда (листва), м */
  rowW: number;
  /** головной проход у x = 0, м */
  headM: number;
  /** ряды заканчиваются, не доходя до торца, м */
  tailM: number;
  fans: Fan[];
  hives: Hive[];
  hotspots: Hotspot[];
  /** норма рабочего раствора, л на кв. м (настраивается в интерфейсе, по умолчанию без источника) */
  rateLM2: number;
  /** ветер снаружи для форточек, м/с, и откуда дует, градусы */
  outWind: number;
  outDir: number;
};

export type VentMode = 'off' | 'haf' | 'vent';

export type Airflow = {
  cols: number;
  rows: number;
  cellM: number;
  u: Float32Array;
  v: Float32Array;
  /** 1 - листва ряда, 0 - проход */
  canopy: Uint8Array;
  maxSpeed: number;
};

export type Deposit = {
  /** доля выпущенной массы по клеткам */
  m: Float32Array;
  /** ушло через форточки или зависло в воздухе */
  airborne: number;
};

export type GhStop = {
  id: number;
  hotspot: string;
  /** y прохода, м */
  aisleY: number;
  /** участок прохода, который опрыскиватель проходит с факелом, м */
  x0: number;
  x1: number;
  /** куда направлен факел: +1 вниз по y, -1 вверх */
  side: 1 | -1;
  liters: number;
  row: number;
};

export type GhMetrics = {
  liters: number;
  /** доля массы на очагах */
  onTarget: number;
  /** доля массы в буфере ульев */
  hiveLoad: number;
  /** кв. м цветущих рядов вне очагов, получивших заметную дозу */
  flowerAreaM2: number;
};

export type GhPlan = {
  mode: VentMode;
  stops: GhStop[];
  /** порядок обхода: индексы stops */
  route: number[];
  routeM: number;
  smart: GhMetrics;
  blanket: GhMetrics;
  dep: Float32Array;
  /** оценки всех режимов вентиляции, чтобы показать, почему выбран этот */
  modes: { mode: VentMode; score: number; hiveLoad: number; onTarget: number }[];
  ms: number;
};

export type ClimateHour = { hour: number; t: number; rh: number; /** ФАР у растений, мкмоль/(м2 с) */ par: number };
