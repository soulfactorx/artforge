// 브라우저에서 파일을 읽어 픽셀 특성, 해시, 썸네일, 메타정보를 만듭니다.
import exifr from 'exifr';
import { computeFeatures, dHashFromGray, grayGrid9x8, type PixelFeatures } from './pixels';
import { normalizeExif, type FileMeta } from './meta';

export interface LoadedImage {
  meta: FileMeta;
  features: PixelFeatures;
  hash: string;
  /** 카드용 썸네일(JPEG, EXIF 제거) */
  thumb: string;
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

  // 썸네일: 카드 아트(3:4) 비율에 맞춰 가운데를 크롭
  const tw = 300, th = 400;
  const t = canvas(tw, th);
  const scale = Math.max(tw / bitmap.width, th / bitmap.height);
  const dw = bitmap.width * scale, dh = bitmap.height * scale;
  t.ctx.drawImage(bitmap, (tw - dw) / 2, (th - dh) / 2, dw, dh);
  const thumb = t.c.toDataURL('image/jpeg', 0.82);

  const [vw, vh] = fit(bitmap.width, bitmap.height, 768);
  const v = canvas(vw, vh);
  v.ctx.drawImage(bitmap, 0, 0, vw, vh);
  const visionUrl = v.c.toDataURL('image/jpeg', 0.85);
  bitmap.close();

  return { meta, features, hash, thumb, visionImage: { base64: visionUrl.split(',')[1], mediaType: 'image/jpeg' } };
}
