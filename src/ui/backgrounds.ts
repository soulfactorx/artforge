// 대전 배경 프리셋(CSS로 그려 저작권 걱정 없음)과 내 그림 배경
import type { CustomBackground } from '../store/store';

export interface BgPreset {
  id: string;
  name: string;
  css: string;
}

export const BG_PRESETS: BgPreset[] = [
  { id: 'plain', name: '기본(단색)', css: '#15161c' },
  {
    id: 'night',
    name: '별밤',
    css: 'radial-gradient(1px 1px at 12% 18%, #fff9 50%, transparent 51%), radial-gradient(1.5px 1.5px at 72% 30%, #fffc 50%, transparent 51%), radial-gradient(1px 1px at 40% 70%, #fff8 50%, transparent 51%), radial-gradient(1px 1px at 85% 80%, #fff7 50%, transparent 51%), radial-gradient(1.2px 1.2px at 25% 45%, #fffa 50%, transparent 51%), radial-gradient(ellipse at 50% 120%, #3a2a6b 0%, transparent 60%), linear-gradient(180deg, #0b1026 0%, #1b1f45 60%, #2a2350 100%)',
  },
  { id: 'forest', name: '숲속 빈터', css: 'radial-gradient(ellipse at 50% 0%, #e8f5b066 0%, transparent 45%), radial-gradient(ellipse at 20% 100%, #1d4d2a 0%, transparent 55%), radial-gradient(ellipse at 85% 90%, #2e6b34 0%, transparent 50%), linear-gradient(180deg, #24432b 0%, #12251a 100%)' },
  { id: 'ocean', name: '깊은 바다', css: 'repeating-linear-gradient(170deg, #ffffff08 0 2px, transparent 2px 40px), radial-gradient(ellipse at 50% -10%, #6fd3ff55 0%, transparent 50%), linear-gradient(180deg, #0b4a6e 0%, #06263f 70%, #031628 100%)' },
  { id: 'sunset', name: '노을 언덕', css: 'radial-gradient(circle at 50% 75%, #ffd27a 0%, #ff8a4c 18%, transparent 40%), linear-gradient(180deg, #2b1a4a 0%, #8a3b5c 45%, #f07a4a 75%, #3a2030 76%, #1f1420 100%)' },
  { id: 'forge', name: '대장간', css: 'radial-gradient(ellipse at 50% 110%, #ff7a2a99 0%, transparent 55%), repeating-linear-gradient(90deg, #ffffff05 0 1px, transparent 1px 60px), repeating-linear-gradient(0deg, #00000030 0 1px, transparent 1px 30px), linear-gradient(180deg, #2a1d18 0%, #1a1210 100%)' },
  { id: 'paper', name: '스케치북', css: 'repeating-linear-gradient(0deg, #0000000f 0 1px, transparent 1px 28px), radial-gradient(ellipse at 50% 50%, #f4ecd8 0%, #d9ccae 100%)' },
  { id: 'arena', name: '결투장', css: 'radial-gradient(ellipse at 50% 50%, #ffffff10 0%, transparent 35%), repeating-conic-gradient(from 0deg at 50% 50%, #ffffff06 0deg 10deg, transparent 10deg 20deg), radial-gradient(ellipse at 50% 50%, #4a3a2a 0%, #1c1611 75%)' },
];

/** 배경 설정 → CSS background 값 */
export function backgroundCss(id: string, custom: CustomBackground[]): string {
  if (id.startsWith('custom:')) {
    const b = custom.find((x) => `custom:${x.id}` === id);
    if (b) return `center / cover no-repeat url("${b.dataUrl}")`;
  }
  return (BG_PRESETS.find((p) => p.id === id) ?? BG_PRESETS[1]).css;
}

/** 올린 그림을 긴 변 1920px JPEG로 줄입니다(EXIF 제거) */
export async function fileToBackground(file: File): Promise<string> {
  if (file.size > 20 * 1024 * 1024) throw new Error('20MB를 넘는 그림은 쓸 수 없습니다');
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('이 브라우저가 열 수 없는 그림 형식입니다');
  });
  const k = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL('image/jpeg', 0.82);
}
