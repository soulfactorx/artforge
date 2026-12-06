// 브라우저에서 파일을 읽어 픽셀 특성, 해시, 썸네일, 메타정보를 만듭니다.
import exifr from 'exifr';
import { computeFeatures, dHashFromGray, grayGrid9x8, type PixelFeatures } from './pixels';
import { normalizeExif, type FileMeta } from './meta';

export interface LoadedImage {
  meta: FileMeta;
  features: PixelFeatures;
  hash: string;
  /** 카드용 썸네일(JPEG, EXIF 제거). 기본값은 가운데를 카드 그림 비율로 자른 것 */
  thumb: string;
  /** 자르기 편집용 원본(긴 변 1600px, EXIF 제거). 카드를 저장하면 나중에 다시 자를 수 있게 기기 안에 같이 저장합니다 */
  sourceUrl: string;
  sourceBlob?: Blob;
  sourceWidth: number;
  sourceHeight: number;
  /** 비전 모델에 보낼 이미지(긴 변 768px JPEG, EXIF 제거) */
  visionImage: { base64: string; mediaType: 'image/jpeg' };
}

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('캔버스를 만들 수 없습니다');
  return { c, ctx };
}

function fit(w: number, h: number, longSide: number) {
  const s = Math.min(1, longSide / Math.max(w, h));
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
}

export async function loadImageFile(file: File): Promise<LoadedImage> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name}: 10MB를 넘는 파일은 올릴 수 없습니다`);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`${file.name}: 이 브라우저가 열 수 없는 이미지 형식입니다(HEIC는 Safari에서만 열립니다. JPG/PNG/WebP로 바꿔 주세요)`);
  }

  let rawExif: Record<string, unknown> | null = null;
  try {
    rawExif = (await exifr.parse(file, { tiff: true, exif: true, gps: true, xmp: false, icc: false, iptc: false })) ?? null;
  } catch {
    rawExif = null;
  }

  const meta: FileMeta = {
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type || 'application/octet-stream',
    lastModified: file.lastModified,
    width: bitmap.width,
    height: bitmap.height,
    exif: normalizeExif(rawExif),
  };

  // 특성 분석: 긴 변 256px
  const [aw, ah] = fit(bitmap.width, bitmap.height, 256);
  const a = canvas(aw, ah);
  a.ctx.drawImage(bitmap, 0, 0, aw, ah);
  const px = a.ctx.getImageData(0, 0, aw, ah).data;
  const features = computeFeatures(px, aw, ah);
  const hash = dHashFromGray(grayGrid9x8(px, aw, ah));

  // 자르기 편집용 원본
  const [sw, sh] = fit(bitmap.width, bitmap.height, 1600);
  const src = canvas(sw, sh);
  src.ctx.drawImage(bitmap, 0, 0, sw, sh);
  const blob = await new Promise<Blob | null>((r) => src.c.toBlob(r, 'image/jpeg', 0.9));
  const sourceUrl = blob ? URL.createObjectURL(blob) : src.c.toDataURL('image/jpeg', 0.9);
  const thumb = renderCrop(src.c, sw, sh, DEFAULT_CROP);

  const [vw, vh] = fit(bitmap.width, bitmap.height, 768);
  const v = canvas(vw, vh);
  v.ctx.drawImage(bitmap, 0, 0, vw, vh);
  const visionUrl = v.c.toDataURL('image/jpeg', 0.85);
  bitmap.close();

  return { meta, features, hash, thumb, sourceUrl, sourceBlob: blob ?? undefined, sourceWidth: sw, sourceHeight: sh, visionImage: { base64: visionUrl.split(',')[1], mediaType: 'image/jpeg' } };
}

// ───────── 카드 그림 자르기

/** 카드 그림 비율. 그림이 카드 전체를 덮으므로 카드와 같은 2:3 */
export const ART_ASPECT = 2 / 3;
export const ART_OUT_W = 400;
export const ART_OUT_H = Math.round(ART_OUT_W / ART_ASPECT);

/** zoom 1 = 칸을 꽉 채움(cover). 1보다 작으면 전체가 보이고 남는 곳은 채움색 */
export interface Crop {
  zoom: number;
  /** 보이는 영역의 가운데(이미지 좌표 0..1) */
  cx: number;
  cy: number;
}

export const DEFAULT_CROP: Crop = { zoom: 1, cx: 0.5, cy: 0.5 };

/** 전체가 다 보이는 최소 배율 */
export function minZoom(iw: number, ih: number): number {
  const coverW = Math.min(iw, ih * ART_ASPECT);
  const coverH = coverW / ART_ASPECT;
  return Math.min(coverW / iw, coverH / ih);
}

/** 자르기 상태 → 원본에서 잘라 올 사각형(이미지 px). 칸 밖으로 못 나가게 가운데를 보정 */
export function cropRect(iw: number, ih: number, crop: Crop) {
  // 칸을 꽉 채우는 배율에서 보이는 원본 크기
  const coverW = Math.min(iw, ih * ART_ASPECT);
  const coverH = coverW / ART_ASPECT;
  const w = coverW / crop.zoom;
  const h = coverH / crop.zoom;
  const clampAxis = (c: number, size: number, full: number) => (size >= full ? full / 2 : Math.min(full - size / 2, Math.max(size / 2, c * full)));
  const cx = clampAxis(crop.cx, w, iw);
  const cy = clampAxis(crop.cy, h, ih);
  return { x: cx - w / 2, y: cy - h / 2, w, h, cx: cx / iw, cy: cy / ih };
}

export function renderCrop(source: CanvasImageSource, iw: number, ih: number, crop: Crop): string {
  const out = document.createElement('canvas');
  out.width = ART_OUT_W;
  out.height = ART_OUT_H;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#16171d';
  ctx.fillRect(0, 0, ART_OUT_W, ART_OUT_H);
  const r = cropRect(iw, ih, crop);
  // 사각형이 원본 밖으로 나간 부분(전체 보기)은 비율대로 안쪽에만 그림
  const sx = Math.max(0, r.x), sy = Math.max(0, r.y);
  const ex = Math.min(iw, r.x + r.w), ey = Math.min(ih, r.y + r.h);
  const k = ART_OUT_W / r.w;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, ex - sx, ey - sy, (sx - r.x) * k, (sy - r.y) * k, (ex - sx) * k, (ey - sy) * k);
  return out.toDataURL('image/jpeg', 0.85);
}
