// SPDX-License-Identifier: AGPL-3.0-or-later
// 비전 모델 해석 + 공식 결과 → 캐릭터. 숫자는 여전히 같은 예산 규칙으로 정합니다.
import type { PixelFeatures } from '../analysis/pixels';
import { ELEMENT_INFO, makeHero, ROLE_INFO } from '../game/hero';
import type { Hero } from '../game/types';
import type { VisionResult } from '../vision/schema';
import { weightsOf } from './fromPhoto';

/** 되돌리기용 보관본: 그림(용량 큼)과 중첩 보관본은 빼요 */
export function stripForBackup(h: Hero): Omit<Hero, 'art' | 'preAi'> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { art, preAi, ...rest } = h;
  return rest;
}

export function heroFromVision(base: Hero, f: PixelFeatures, hash: string, v: VisionResult, modelLabel: string): Hero {
  const fw = weightsOf(f, hash);
  const ft = fw.hp + fw.pow + fw.spd;
  const vt = Math.max(0.01, v.sturdiness + v.power + v.agility);
  const w = {
    hp: 0.6 * (v.sturdiness / vt) + 0.4 * (fw.hp / ft),
    pow: 0.6 * (v.power / vt) + 0.4 * (fw.pow / ft),
    spd: 0.6 * (v.agility / vt) + 0.4 * (fw.spd / ft),
  };
  const tags = [...new Set([...v.tags, ...base.tags])].slice(0, 4);
  return makeHero({
    ...base,
    alloc: undefined,
    name: v.names[0] || base.name,
    element: v.element,
    role: v.role,
    weights: w,
    tags,
    flavor: v.flavor || base.flavor,
    aiModel: modelLabel,
    preAi: base.aiModel ? base.preAi : stripForBackup(base),
    notes: [
      `${modelLabel}이(가) 본 것: ${v.subject}`,
      `속성 ${ELEMENT_INFO[v.element].name}, 역할 ${ROLE_INFO[v.role].name}`,
      `스탯 성향(모델 60% + 사진 공식 40%): 체력 ${Math.round(w.hp * 100)}% · 힘 ${Math.round(w.pow * 100)}% · 속도 ${Math.round(w.spd * 100)}%`,
      ...(base.notes ?? []).filter((n) => n.startsWith('필살기') || n.startsWith('특성')),
      ...(v.private_only ? ['다른 사람 얼굴이나 로고가 보여서 개인용으로만 쓰는 게 좋아요'] : []),
    ],
  });
}
