// 파일·EXIF 메타정보. 개인정보 보호를 위해 GPS 좌표는 읽기만 하고 저장하지 않습니다(있음/없음만 기록).

export interface ExifInfo {
  make?: string;
  model?: string;
  lens?: string;
  software?: string;
  dateTaken?: string; // ISO
  iso?: number;
  fNumber?: number;
  exposureTime?: number; // 초
  focalLength?: number; // mm
  focalLength35?: number; // 35mm 환산
  flashFired?: boolean;
  hasGps: boolean;
  /** GPS 고도(m). 좌표 대신 '높은 곳' 판단에만 사용 */
  altitude?: number;
}

export interface FileMeta {
  fileName: string;
  fileSize: number;
  mimeType: string;
  lastModified: number;
  width: number;
  height: number;
  exif: ExifInfo | null;
}

/** exifr 결과(임의 객체)를 안전하게 ExifInfo로 */
export function normalizeExif(raw: Record<string, unknown> | null | undefined): ExifInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : undefined);
  const num = (v: unknown): number | undefined => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    // 일부 기기는 분수를 [분자, 분모] 배열로 기록합니다
    if ((Array.isArray(v) || ArrayBuffer.isView(v)) && (v as ArrayLike<number>).length === 2) {
      const [a, b] = Array.from(v as ArrayLike<number>);
      return b ? a / b : undefined;
    }
    return undefined;
  };
  const date = raw.DateTimeOriginal ?? raw.CreateDate ?? raw.ModifyDate;
  let dateTaken: string | undefined;
  if (date instanceof Date && !Number.isNaN(date.getTime())) dateTaken = date.toISOString();
  else if (typeof date === 'string') dateTaken = date;
  const flash = raw.Flash;
  const flashFired =
    typeof flash === 'string' ? /fired/i.test(flash) && !/did not fire|no flash/i.test(flash) : typeof flash === 'number' ? (flash & 1) === 1 : undefined;
  const info: ExifInfo = {
    make: str(raw.Make),
    model: str(raw.Model),
    lens: str(raw.LensModel),
    software: str(raw.Software),
    dateTaken,
    iso: num(raw.ISO) ?? num(raw.ISOSpeedRatings),
    fNumber: num(raw.FNumber),
    exposureTime: num(raw.ExposureTime),
    focalLength: num(raw.FocalLength),
    focalLength35: num(raw.FocalLengthIn35mmFormat),
    flashFired,
    hasGps: typeof raw.latitude === 'number' || typeof raw.GPSLatitude !== 'undefined',
    altitude: num(raw.GPSAltitude),
  };
  const meaningful = Object.entries(info).some(([k, v]) => k !== 'hasGps' && v !== undefined) || info.hasGps;
  return meaningful ? info : null;
}

export function exifRichness(e: ExifInfo | null): number {
  if (!e) return 0;
  const keys: (keyof ExifInfo)[] = ['make', 'model', 'lens', 'dateTaken', 'iso', 'fNumber', 'exposureTime', 'focalLength'];
  return keys.filter((k) => e[k] !== undefined).length / keys.length + (e.hasGps ? 0.1 : 0);
}

const PHONE_MAKERS = /apple|samsung|google|xiaomi|huawei|oneplus|oppo|vivo|lg|motorola|sony mobile|nothing/i;

export function isPhone(e: ExifInfo | null): boolean {
  return !!e?.make && PHONE_MAKERS.test(e.make);
}

export function takenDate(meta: FileMeta): Date {
  const d = meta.exif?.dateTaken ? new Date(meta.exif.dateTaken) : new Date(meta.lastModified);
  return Number.isNaN(d.getTime()) ? new Date(meta.lastModified || 0) : d;
}
