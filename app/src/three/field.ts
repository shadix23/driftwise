// Данные и чистые функции сцены поля: рельеф, маршрут, точки выпуска.
// Единицы сцены: поле 16 x 10,7 (двойник демо-снимка подсолнечника 420 x 280 м).

export type Spot = { x: number; z: number; r: number };
export type Release = { x: number; z: number; h: number; target: Spot };

export const FIELD_W = 16;
export const FIELD_H = 10.67;

/** Нормированные координаты снимка (u, v) в координаты сцены. */
export const fromImage = (u: number, v: number): [number, number] => [(u - 0.5) * FIELD_W, (v - 0.5) * FIELD_H];

const spot = (u: number, v: number, r: number): Spot => {
  const [x, z] = fromImage(u, v);
  return { x, z, r };
};

/** Очаги с демо-снимка: три некроза и пятно хлороза. */
export const DEFAULT_HOTSPOTS: Spot[] = [
  spot(0.297, 0.375, 1.25),
  spot(0.758, 0.24, 1.3),
  spot(0.437, 0.7, 1.15),
  spot(0.708, 0.525, 1.05),
];

/** Пасека вдоль полевой дороги слева, как на снимке. */
export const DEFAULT_HIVES: Spot[] = [0.25, 0.39, 0.53, 0.67, 0.81].map((v) => spot(0.034, v, 1.05));

export const terrain = (x: number, z: number) =>
  0.18 * Math.sin(x * 0.35 + 1.0) * Math.cos(z * 0.3) + 0.1 * Math.sin(z * 0.7 + x * 0.2);

/** Змейка сплошной обработки: x0, x1, z0, z1. Совпадает с pathPos в шейдере. */
export const PATH = { x0: -6.2, x1: 7.4, z0: -4.4, z1: 4.6, rows: 6, period: 26 };

export function pathPos(s: number): [number, number] {
  const r = Math.floor(s * PATH.rows);
  const f = s * PATH.rows - r;
  const x = r % 2 === 0 ? PATH.x0 + (PATH.x1 - PATH.x0) * f : PATH.x1 + (PATH.x0 - PATH.x1) * f;
  const z = PATH.z0 + (PATH.z1 - PATH.z0) * ((r + 0.5) / PATH.rows);
  return [x, z];
}

/** Масштаб сноса в шейдере: смещение = ветер * K * время полёта капли. */
export const DRIFT_K = 0.22;
export const MEAN_FALL = 0.55;

/** Высота выпуска: сильнее ветер, ниже выпуск (как в оптимизаторе приложения). */
export const releaseHeight = (wind: number) => Math.min(3.5, Math.max(1.2, 3 - (wind - 3) * 0.35));

/**
 * Обратная задача в упрощённом виде: точка выпуска сдвигается против ветра так,
 * чтобы облако средней капли легло на центр очага.
 */
export function computeReleases(hotspots: Spot[], wind: number, dirRad: number, h = releaseHeight(wind)): Release[] {
  const dx = Math.cos(dirRad);
  const dz = Math.sin(dirRad);
  const off = (wind * DRIFT_K * h) / MEAN_FALL;
  return hotspots.map((t) => ({ x: t.x - dx * off, z: t.z - dz * off, h, target: t }));
}

/** Пчелиный риск демо-модели: ветер выше 4,5 м/с уносит мелкую фракцию за буфер ульев. */
export const beeRisk = (wind: number) => Math.min(1, Math.max(0, (wind - 4.2) / 2.6));

/** Смещение точки выпуска в метрах для подписи (масштаб снимка 420 м на 16 единиц). */
export const offsetMeters = (wind: number) => ((wind * DRIFT_K * releaseHeight(wind)) / MEAN_FALL) * (420 / FIELD_W) * 0.18;

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export type FieldState = {
  /** Скорость ветра, м/с */
  windSpeed: number;
  /** Куда дует ветер, радианы в плоскости поля: 0 = +x, PI = к пасеке */
  windDir: number;
  /** 0 = сплошная обработка, 1 = план DriftWise */
  mix: number;
  /** 0..1 риск для пасеки (цвет буферов) */
  risk: number;
  /** 0..1 очаги обработаны (цвет колец очагов) */
  covered: number;
  /** 0..1 интенсивность распыления */
  spray: number;
  /** Сюжет камеры 0..3 (режим story) */
  progress: number;
};

export const defaultFieldState = (p: Partial<FieldState> = {}): FieldState => ({
  windSpeed: 3,
  windDir: Math.PI + 0.08,
  mix: 0,
  risk: 0,
  covered: 0,
  spray: 1,
  progress: 0,
  ...p,
});


/** Цвет из CSS-переменной лендинга (одна правка палитры в landing.css), иначе запасной. */
export function cssColor(name: string, fallback: string) {
  if (typeof document === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}
