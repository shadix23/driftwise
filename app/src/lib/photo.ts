// Своё фото: метаданные снимка (EXIF GPS, высота, фокусное, XMP дрона) и проверка «похоже ли на вид сверху».
// Без зависимостей: читаем JPEG по маркерам APP1 (EXIF и XMP).

export type PhotoMeta = {
  lat?: number;
  lon?: number;
  /** высота над уровнем моря из EXIF GPS, м (для масштаба не годится, только справка) */
  altMsl?: number;
  /** высота над точкой взлёта из XMP дрона (DJI RelativeAltitude), м */
  altRel?: number;
  /** наклон подвеса камеры, градусы: -90 = строго вниз */
  pitch?: number;
  /** фокусное в эквиваленте 35 мм */
  f35?: number;
  make?: string;
};

export type ViewCheck = {
  /** true: снимок, скорее всего, сделан сбоку или это не поле */
  suspicious: boolean;
  reason?: string;
  vegShare: number;
  skyShare: number;
};

export async function readPhotoMeta(file: File): Promise<PhotoMeta> {
  const out: PhotoMeta = {};
  try {
    const buf = await file.slice(0, 256 * 1024).arrayBuffer();
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return out;
    let off = 2;
    while (off + 4 < v.byteLength) {
      const marker = v.getUint16(off);
      const len = v.getUint16(off + 2);
      if (marker === 0xffda || len < 2) break;
      if (marker === 0xffe1) {
        const start = off + 4;
        const head = ascii(v, start, 6);
        if (head.startsWith('Exif')) parseExif(v, start + 6, out);
        else parseXmp(ascii(v, start, Math.min(len - 2, v.byteLength - start)), out);
      }
      off += 2 + len;
    }
  } catch {
    /* метаданных нет или файл не JPEG: работаем без них */
  }
  return out;
}

function ascii(v: DataView, start: number, n: number) {
  let s = '';
  for (let i = 0; i < n && start + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(start + i));
  return s;
}

function parseXmp(s: string, out: PhotoMeta) {
  const num = (re: RegExp) => {
    const m = s.match(re);
    return m ? Number(m[1]) : undefined;
  };
  const rel = num(/RelativeAltitude\s*=\s*"([+-]?[\d.]+)"/) ?? num(/<drone-dji:RelativeAltitude>([+-]?[\d.]+)</);
  const pitch = num(/GimbalPitchDegree\s*=\s*"([+-]?[\d.]+)"/) ?? num(/<drone-dji:GimbalPitchDegree>([+-]?[\d.]+)</);
  if (rel !== undefined && Number.isFinite(rel)) out.altRel = rel;
  if (pitch !== undefined && Number.isFinite(pitch)) out.pitch = pitch;
}

function parseExif(v: DataView, tiff: number, out: PhotoMeta) {
  const le = v.getUint16(tiff) === 0x4949;
  const u16 = (o: number) => v.getUint16(o, le);
  const u32 = (o: number) => v.getUint32(o, le);
  const rat = (o: number) => {
    const d = u32(o + 4);
    return d ? u32(o) / d : 0;
  };
  const ifd = (o: number, cb: (tag: number, type: number, count: number, valOff: number) => void) => {
    if (o <= 0 || o + 2 > v.byteLength) return;
    const n = u16(o);
    for (let i = 0; i < n; i++) {
      const e = o + 2 + i * 12;
      if (e + 12 > v.byteLength) break;
      cb(u16(e), u16(e + 2), u32(e + 4), e + 8);
    }
  };
  let gpsPtr = 0;
  let exifPtr = 0;
  ifd(tiff + u32(tiff + 4), (tag, _t, count, vo) => {
    if (tag === 0x8825) gpsPtr = u32(vo);
    else if (tag === 0x8769) exifPtr = u32(vo);
    else if (tag === 0x010f) out.make = ascii(v, count > 4 ? tiff + u32(vo) : vo, Math.min(count, 32)).replace(/\0.*$/, '').trim();
  });
  if (exifPtr)
    ifd(tiff + exifPtr, (tag, _t, _c, vo) => {
      if (tag === 0xa405) out.f35 = u16(vo) || undefined;
    });
  if (gpsPtr) {
    let latRef = 'N';
    let lonRef = 'E';
    let lat: number | undefined;
    let lon: number | undefined;
    let altRef = 0;
    ifd(tiff + gpsPtr, (tag, _t, _c, vo) => {
      const p = tiff + u32(vo);
      if (tag === 1) latRef = String.fromCharCode(v.getUint8(vo));
      else if (tag === 3) lonRef = String.fromCharCode(v.getUint8(vo));
      else if (tag === 2) lat = rat(p) + rat(p + 8) / 60 + rat(p + 16) / 3600;
      else if (tag === 4) lon = rat(p) + rat(p + 8) / 60 + rat(p + 16) / 3600;
      else if (tag === 5) altRef = v.getUint8(vo);
      else if (tag === 6) out.altMsl = rat(p) * (altRef ? -1 : 1);
    });
    if (lat !== undefined && lon !== undefined && (lat !== 0 || lon !== 0)) {
      out.lat = latRef === 'S' ? -lat : lat;
      out.lon = lonRef === 'W' ? -lon : lon;
    }
  }
}

/** ширина кадра на земле по высоте над полем и фокусному (эквивалент 35 мм). Без фокусного берём 24 мм, как у большинства дронов. */
export function groundWidthM(altM: number, f35 = 24, landscape = true) {
  const sensor = landscape ? 36 : 24;
  return 2 * altM * (sensor / (2 * f35));
}

/**
 * Эвристика «вид сверху»: у снимка сбоку в верхней части кадра небо или потолок (светлое, синеватое или бесцветное),
 * верх заметно светлее низа, а растительности мало. Не точный классификатор, а повод предупредить.
 */
export function checkTopView(img: HTMLImageElement, meta: PhotoMeta): ViewCheck {
  const N = 64;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { suspicious: false, vegShare: 1, skyShare: 0 };
  ctx.drawImage(img, 0, 0, N, N);
  const d = ctx.getImageData(0, 0, N, N).data;
  let veg = 0;
  let sky = 0;
  let topL = 0;
  let botL = 0;
  const band = Math.round(N * 0.28);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 4;
      const r = d[k] / 255;
      const g = d[k + 1] / 255;
      const b = d[k + 2] / 255;
      const l = (r + g + b) / 3;
      const mx = Math.max(r, g, b);
      const sat = mx ? (mx - Math.min(r, g, b)) / mx : 0;
      if (2 * g - r - b > 0.08) veg++;
      if (y < band) {
        topL += l;
        if ((b > r && b >= g && l > 0.5) || (l > 0.82 && sat < 0.12)) sky++;
      } else if (y >= N - band) botL += l;
    }
  const vegShare = veg / (N * N);
  const skyShare = sky / (band * N);
  const brighterTop = topL / (band * N) - botL / (band * N);
  if (meta.pitch !== undefined && meta.pitch > -60) return { suspicious: true, reason: `камера наклонена на ${Math.round(meta.pitch)}°, а нужна строго вниз`, vegShare, skyShare };
  if (skyShare > 0.3) return { suspicious: true, reason: 'вверху кадра небо или потолок', vegShare, skyShare };
  if (brighterTop > 0.22) return { suspicious: true, reason: 'верх кадра намного светлее низа', vegShare, skyShare };
  if (vegShare < 0.12) return { suspicious: true, reason: 'растений в кадре мало', vegShare, skyShare };
  return { suspicious: false, vegShare, skyShare };
}
