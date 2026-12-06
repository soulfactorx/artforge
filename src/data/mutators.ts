import type { MutatorId } from '../engine/types';

export const MUTATORS: Record<MutatorId, { name: string; rule: string }> = {
  abundance: { name: '풍요의 샘', rule: '턴 시작 시 이번 턴 에테르 +1' },
  smallGiants: { name: '작은 거인들', rule: '모든 유닛의 체력은 최대 5' },
  swap: { name: '뒤바뀜 세상', rule: '유닛이 소환될 때 공격력과 체력이 서로 바뀜(체력 최소 1)' },
  revealHand: { name: '사진사의 눈', rule: '상대 손패가 공개됨' },
  lastLight: { name: '마지막 빛', rule: '내 리더 체력이 10 이하면 내 카드 코스트 −1' },
  doubleDraw: { name: '드로우 축제', rule: '턴 시작 시 카드 1장 더 드로우' },
  glassCannon: { name: '유리 대포', rule: '유닛이 소환될 때 공격력 +1, 체력 −1(최소 1)' },
};

export const MUTATOR_IDS = Object.keys(MUTATORS) as MutatorId[];
