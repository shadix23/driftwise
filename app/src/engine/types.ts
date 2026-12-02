// Общие типы движка DriftWise. Координаты на снимке нормированы: x, y в [0, 1], y вниз, север сверху.

export type Pt = { x: number; y: number };

export type ZoneKind = 'hive' | 'flower' | 'water' | 'house';

export type Zone = {
  id: string;
  kind: ZoneKind;
  label: string;
  /** многоугольник в нормированных координатах */
  poly?: Pt[];
  /** точка (улей) */
  center?: Pt;
  auto?: boolean;
};

export type SceneKind = 'field' | 'orchard' | 'greenhouse';

export type HourWx = {
  /** ISO-время начала часа (местное) */
  t: string;
  hour: number;
  temp: number;
  /** м/с на 10 м */
  wind: number;
  /** метеорологическое направление: откуда дует, градусы */
  windDir: number;
  rainProb: number;
  rh: number;
  /** коротковолновая радиация, Вт/м2 */
  rad: number;
};

export type VisionProfile = {
  /** чем считать белое: цветы (сад), почва/плёнка (теплица) */
  whiteIs: 'flower' | 'soil';
  /** культура сама цветёт жёлтым (подсолнечник, рапс): жёлтые цветы = посев, а не отдельная зона */
  cropInBloom?: boolean;
};

export type DiagnosisItem = {
  name: string;
  confidence: number;
  evidence: string;
};

export type Diagnosis = {
  source: 'vlm' | 'cache' | 'heuristic';
  model?: string;
  at?: string;
  summary: string;
  items: DiagnosisItem[];
  treatment: string;
  beeNote: string;
};

export type Scene = {
  id: string;
  title: string;
  short: string;
  place: string;
  crop: string;
  kind: SceneKind;
  image: string;
  widthM: number;
  heightM: number;
  lat: number;
  lon: number;
  /** дата съёмки и прогноза в демо */
  date: string;
  zones: Zone[];
  profile: VisionProfile;
  /** высота выпуска по умолчанию, м */
  releaseH: number;
  /** норма рабочего раствора, л/га (параметр агронома) */
  rateLHa: number;
  /** источник «ветра»: прогноз или вентиляция теплицы */
  windSource: 'forecast' | 'ventilation';
  /** культура сама цветёт и пчёлы кормятся на ней (undefined - фаза не указана) */
  cropFlowering?: boolean;
  seedWx: { tMean: number; tAmp: number; dirDay: number; dirEve: number; windDay: number; windEve: number };
};

export type DetClass = 'rust' | 'necrosis' | 'mildew' | 'weed';

export type Detection = {
  id: string;
  cls: DetClass;
  /** нормированная рамка */
  box: { x: number; y: number; w: number; h: number };
  centroid: Pt;
  areaM2: number;
  severity: number;
  conf: number;
};

export type Grid = {
  cols: number;
  rows: number;
  cellM: number;
  infest: Float32Array;
  veg: Float32Array;
  flower: Float32Array;
  water: Float32Array;
};

export type VisionResult = {
  w: number;
  h: number;
  /** классы пикселей на рабочем разрешении */
  labels: Uint8Array;
  vegCover: number;
  stressShare: number;
  flowerShare: number;
  detections: Detection[];
  grid: Grid;
  ms: number;
  otsu: number;
};

export type Droplet = 'fine' | 'medium' | 'coarse';

export type DriftParams = {
  wind: number;
  windDir: number;
  releaseH: number;
  droplet: Droplet;
  /** 0 - нейтрально днём, 1 - устойчиво ночью */
  stable: number;
  /** порывы, м/с (0 = нет) */
  gust: number;
  /** множитель диаметра капель от испарения (сухо и жарко < 1) */
  evap: number;
  /** тип распылителя: rotary - центробежный у дрона (по умолчанию), hydraulic - щелевой у штанги (сверка с JKI) */
  atomizer?: Atomizer;
};

export type Atomizer = 'rotary' | 'hydraulic';

export type Kernel = {
  /** разреженный список вкладов: смещение в клетках и доля массы */
  dc: Int16Array;
  dr: Int16Array;
  m: Float32Array;
  /** доля массы, ушедшая за 400 м или зависшая в воздухе */
  escaped: number;
  /** медиана дальности оседания, м */
  medianM: number;
  p90M: number;
};

export type SprayPoint = {
  id: number;
  col: number;
  row: number;
  /** куда в среднем ложится облако */
  hitCol: number;
  hitRow: number;
  liters: number;
  coverGain: number;
};

export type PlanMetrics = {
  released: number;
  liters: number;
  areaHa: number;
  onTarget: number;
  offField: number;
  beeLoad: number;
  hiveLoad: number;
  flowerLoad: number;
  coverage: number;
};

/** правило цветения: block - культура цветёт, план не выполнять; warn - фаза не указана */
export type BloomRule = { level: 'ok' | 'warn' | 'block'; text: string };

/** средний сдвиг облака от точки выпуска (по ветру); точки DriftWise стоят на столько же против ветра */
export type UpwindShift = {
  meters: number;
  /** сдвиг в клетках сетки */
  cells: number;
  /** м, x на восток, y на юг */
  dx: number;
  dy: number;
  /** куда уходит облако, градусы от севера по часовой */
  bearingTo: number;
};

export type Plan = {
  points: SprayPoint[];
  route: number[];
  smart: PlanMetrics;
  /** точечно без учёта ветра: выпуск прямо над очагом, ложится по той же модели сноса */
  naive: PlanMetrics;
  blanket: PlanMetrics;
  depSmart: Float32Array;
  depNaive: Float32Array;
  depBlanket: Float32Array;
  naivePoints: { col: number; row: number }[];
  shift: UpwindShift;
  bloom: BloomRule;
  /** радиус буфера улья, м (рисовать кольца этим числом) */
  hiveBufferM: number;
  protectedMask: Uint8Array;
  hardMask: Uint8Array;
  targetMask: Uint8Array;
  untreated: { col: number; row: number }[];
  ms: number;
};
