// SPDX-License-Identifier: AGPL-3.0-or-later
// 여러 이미지를 올렸을 때 지울 만한 것을 AI 없이 찾아 '정리 제안'으로 묶습니다.
// 중복, 비슷한 연사, 흐림, 너무 작음, 너무 어둡거나 밝음, 처리 불가.

export type CleanReason = 'unusable' | 'owned' | 'duplicate' | 'burst' | 'small' | 'blurry' | 'dark' | 'bright';

export const CLEAN_LABEL: Record<CleanReason, string> = {
  unusable: '처리할 수 없음',
  owned: '이미 컬렉션에 있음',
  duplicate: '중복',
  burst: '비슷한 연사',
  small: '너무 작음',
  blurry: '흐림',
  dark: '너무 어두움',
  bright: '너무 밝음',
};

export interface CleanInput {
  key: string;
  status: 'analyzing' | 'ready' | 'error' | 'saved';
  hash?: string;
  width?: number;
  height?: number;
  brightness?: number;
  sharpness?: number;
  /** 촬영 시각(ms, EXIF에 있을 때만) */
  takenAt?: number;
}

export interface CleanHit {
  reason: CleanReason;
  detail: string;
  /** 같은 묶음에서 남기기를 권하는 이미지 */
  keepKey?: string;
}

export const DUP_BITS = 3;
export const BURST_BITS = 12;
export const BURST_MS = 5000;
export const MIN_SIDE = 256;
export const BLUR_LIMIT = 0.00025;

/** 16진 dHash 두 개의 다른 비트 수 */
export function hamming(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}

/** 지울 만한 이미지와 이유. 저장했거나 분석 중인 항목은 제안하지 않습니다(처리 불가 제외) */
export function suggestCleanup(items: CleanInput[], ownedHashes: string[] = []): Map<string, CleanHit> {
  const out = new Map<string, CleanHit>();
  const put = (key: string, hit: CleanHit) => {
    if (!out.has(key)) out.set(key, hit);
  };
  for (const it of items) if (it.status === 'error') put(it.key, { reason: 'unusable', detail: '파일을 읽지 못했거나 지원하지 않는 형식이에요' });
  const ready = items.filter((it) => it.status === 'ready' && it.hash);
  const sharp = (it: CleanInput) => it.sharpness ?? 0;

  for (const it of ready) {
    if (ownedHashes.some((h) => hamming(h, it.hash!) <= DUP_BITS)) put(it.key, { reason: 'owned', detail: '같은 사진으로 만든 카드가 이미 있어요' });
  }
  // 중복·연사: 비슷한 것끼리 묶고, 가장 선명한 1장을 남김
  const seen = new Set<string>();
  for (const a of ready) {
    if (seen.has(a.key)) continue;
    const group = ready.filter((b) => {
      if (seen.has(b.key)) return false;
      const d = hamming(a.hash!, b.hash!);
      if (d <= DUP_BITS) return true;
      return d <= BURST_BITS && a.takenAt !== undefined && b.takenAt !== undefined && Math.abs(a.takenAt - b.takenAt) <= BURST_MS;
    });
    if (group.length < 2) continue;
    group.forEach((g) => seen.add(g.key));
    const keep = [...group].sort((x, y) => sharp(y) - sharp(x))[0];
    const allDup = group.every((g) => hamming(keep.hash!, g.hash!) <= DUP_BITS);
    for (const g of group) {
      if (g.key === keep.key) continue;
      put(g.key, allDup
        ? { reason: 'duplicate', detail: `거의 같은 사진이 ${group.length}장 있어요`, keepKey: keep.key }
        : { reason: 'burst', detail: `몇 초 안에 찍은 비슷한 사진 ${group.length}장 중 가장 선명한 1장만 남겨요`, keepKey: keep.key });
    }
  }
  for (const it of ready) {
    if (it.width !== undefined && it.height !== undefined && Math.min(it.width, it.height) < MIN_SIDE)
      put(it.key, { reason: 'small', detail: `짧은 변이 ${Math.min(it.width, it.height)}px로 ${MIN_SIDE}px보다 작아요` });
    else if (it.brightness !== undefined && it.brightness < 0.08) put(it.key, { reason: 'dark', detail: '거의 검게 보여요' });
    else if (it.brightness !== undefined && it.brightness > 0.94) put(it.key, { reason: 'bright', detail: '거의 하얗게 보여요' });
    else if (it.sharpness !== undefined && it.sharpness < BLUR_LIMIT) put(it.key, { reason: 'blurry', detail: '초점이 맞지 않거나 흔들린 것 같아요' });
  }
  return out;
}
