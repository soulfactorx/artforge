// SPDX-License-Identifier: AGPL-3.0-or-later
// 중복 사진 찾기. 사진 카드의 id에는 원본 사진의 dHash(64비트, 16진수 16자리)가 들어 있어요.
// 두 해시의 다른 비트 수(해밍 거리)가 작을수록 같은 사진이에요.
// 크기만 바꾸거나 다시 저장한 사진은 보통 0~4, 연속 촬영처럼 비슷한 사진은 5~10 정도예요.
import type { Hero } from '../game/types';

export const DUP_SAME = 4;
export const DUP_SIMILAR = 10;

export function photoHashOf(h: Pick<Hero, 'id' | 'source'>): string | null {
  if (h.source !== 'photo') return null;
  const m = /^p_([0-9a-f]{16})_/.exec(h.id);
  return m ? m[1] : null;
}

const POP = Array.from({ length: 16 }, (_, i) => ((i >> 3) & 1) + ((i >> 2) & 1) + ((i >> 1) & 1) + (i & 1));

export function hamming(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < 16; i++) d += POP[parseInt(a[i], 16) ^ parseInt(b[i], 16)];
  return d;
}

export interface DupGroup {
  heroes: Hero[];
  /** 남길 것으로 추천하는 카드 id */
  keepId: string;
  /** 묶음 안 가장 먼 거리(0이면 완전히 같은 사진) */
  maxDist: number;
}

/** 남길 카드 추천: 팀에 들어간 것 > AI 해석한 것 > 먼저 만든 것 */
export function pickKeeper(heroes: Hero[], inTeam: (id: string) => boolean): Hero {
  const score = (h: Hero) => (inTeam(h.id) ? 4 : 0) + (h.aiModel ? 2 : 0);
  return [...heroes].sort((a, b) => score(b) - score(a) || (a.createdAt ?? 0) - (b.createdAt ?? 0))[0];
}

/** 해밍 거리가 maxDist 이하인 사진 카드끼리 묶어요(이어진 것끼리 한 묶음) */
export function findDupGroups(heroes: Hero[], maxDist: number, inTeam: (id: string) => boolean = () => false): DupGroup[] {
  const items = heroes.map((h) => ({ h, hash: photoHashOf(h) })).filter((x): x is { h: Hero; hash: string } => !!x.hash);
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) if (hamming(items[i].hash, items[j].hash) <= maxDist) parent[find(i)] = find(j);
  const by = new Map<number, number[]>();
  items.forEach((_, i) => by.set(find(i), [...(by.get(find(i)) ?? []), i]));
  const groups: DupGroup[] = [];
  for (const idx of by.values()) {
    if (idx.length < 2) continue;
    let max = 0;
    for (const a of idx) for (const b of idx) max = Math.max(max, hamming(items[a].hash, items[b].hash));
    const hs = idx.map((i) => items[i].h).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
    groups.push({ heroes: hs, keepId: pickKeeper(hs, inTeam).id, maxDist: max });
  }
  return groups.sort((a, b) => a.maxDist - b.maxDist || b.heroes.length - a.heroes.length);
}

/** 새 사진 해시와 가장 가까운 기존 카드(maxDist 이하) */
export function closestPhoto(hash: string, heroes: Hero[], maxDist: number): { hero: Hero; dist: number } | null {
  let best: { hero: Hero; dist: number } | null = null;
  for (const h of heroes) {
    const o = photoHashOf(h);
    if (!o) continue;
    const d = hamming(hash, o);
    if (d <= maxDist && (!best || d < best.dist)) best = { hero: h, dist: d };
  }
  return best;
}
