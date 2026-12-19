// SPDX-License-Identifier: AGPL-3.0-or-later
// 필살기 12종. 같은 기세 비용끼리는 시뮬레이션으로 승률을 맞춥니다.
import type { SkillId } from './types';

/** 대상 종류: 적 무대 캐릭터, 아군 무대 캐릭터, 이웃 없음(자신), 대상 없음 */
export type SkillTarget = 'enemy' | 'ally' | 'none';
/** instant: 막기·집중과 함께 라운드 시작에 적용 / speed: 공격처럼 SPD 순서로 적용 */
export type SkillTiming = 'instant' | 'speed';

export interface SkillDef {
  id: SkillId;
  icon: string;
  name: string;
  cost: number;
  target: SkillTarget;
  timing: SkillTiming;
  text: string;
}

export const SKILLS: Record<SkillId, SkillDef> = {
  double: { id: 'double', icon: '🌀', name: '연타', cost: 3, target: 'enemy', timing: 'speed', text: '대상에게 두 번 공격(각 POW-2, 집중 보너스는 첫 타격에만)' },
  taunt: { id: 'taunt', icon: '📣', name: '도발', cost: 3, target: 'none', timing: 'instant', text: '이번 라운드 적의 단일 공격이 모두 이 캐릭터에게 옴. 받는 피해 -2' },
  firstaid: { id: 'firstaid', icon: '🩹', name: '응급처치', cost: 3, target: 'ally', timing: 'instant', text: '아군 하나 HP +6' },
  cheer: { id: 'cheer', icon: '📯', name: '응원', cost: 3, target: 'none', timing: 'instant', text: '이번 라운드 다른 아군 전원의 공격 피해 +2' },
  pierce: { id: 'pierce', icon: '🗡️', name: '관통', cost: 4, target: 'enemy', timing: 'speed', text: '막기를 무시하는 POW+2 공격' },
  sweep: { id: 'sweep', icon: '🌪️', name: '휩쓸기', cost: 4, target: 'none', timing: 'speed', text: '적 무대 전원에게 2 피해' },
  reflect: { id: 'reflect', icon: '🪞', name: '반사', cost: 4, target: 'none', timing: 'instant', text: '이번 라운드 이 캐릭터가 받는 공격을 공격자에게 돌려줌' },
  push: { id: 'push', icon: '👐', name: '밀쳐내기', cost: 4, target: 'enemy', timing: 'speed', text: '대상에게 2 피해 후 상대 대기석과 강제로 교대. 대기석이 비었으면 5 피해' },
  smite: { id: 'smite', icon: '💥', name: '일격', cost: 5, target: 'enemy', timing: 'speed', text: 'POW×2 공격' },
  revive: { id: 'revive', icon: '🕊️', name: '재기', cost: 5, target: 'none', timing: 'speed', text: '쓰러진 아군 하나를 HP 3으로 대기석에 복귀(대기석이 비어 있을 때)' },
  bind: { id: 'bind', icon: '⛓️', name: '속박', cost: 5, target: 'enemy', timing: 'speed', text: '대상에게 POW+1 피해, 대상은 다음 라운드 행동 불가' },
  steal: { id: 'steal', icon: '🫳', name: '기세 탈취', cost: 4, target: 'enemy', timing: 'speed', text: '대상에게 POW 피해, 적 기세를 4 빼앗음' },
};

export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];
