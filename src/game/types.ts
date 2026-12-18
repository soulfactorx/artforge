// SPDX-License-Identifier: AGPL-3.0-or-later
// 3인 지휘전 공통 타입. 규칙 엔진은 DOM에 의존하지 않는 순수 TypeScript입니다.

export type Element = 'fire' | 'water' | 'forest' | 'light' | 'shadow' | 'steel' | 'neutral';
export const ELEMENTS: Element[] = ['fire', 'water', 'forest', 'light', 'shadow', 'steel', 'neutral'];

/** 역할: 같은 명령도 다르게 쓰는 캐릭터의 성격 */
export type Role = 'striker' | 'guardian' | 'tactician';
export const ROLES: Role[] = ['striker', 'guardian', 'tactician'];

export type SkillId =
  | 'double' | 'taunt' | 'firstaid' | 'cheer'
  | 'pierce' | 'sweep' | 'reflect' | 'push'
  | 'smite' | 'revive' | 'bind' | 'steal';

/** 캐릭터 그림: 샘플은 이모지 + 배경색, 내 사진은 JPEG 데이터 URL */
import type { Trait } from './traits';

export type HeroArt = { kind: 'emoji'; emoji: string; bg: string } | { kind: 'image'; url: string };

/** 스탯 포인트 배분(합계 = BUDGET). 사진이 정하는 건 이 모양뿐입니다 */
export interface Alloc {
  hp: number;
  pow: number;
  spd: number;
}

export interface Hero {
  id: string;
  name: string;
  art: HeroArt;
  role: Role;
  element: Element;
  skill: SkillId;
  alloc: Alloc;
  hp: number;
  pow: number;
  spd: number;
  /** 인연 태그: 촬영 날짜(date:2026-12-18), 장소·AI 태그 등 */
  tags: string[];
  flavor: string;
  source: 'sample' | 'photo';
  /** 카드가 만들어진 근거(공식 설명) */
  notes?: string[];
  createdAt?: number;
  /** 고유 특성(조건 + 효과). 가격만큼 스탯 포인트가 줄어요 */
  trait?: Trait;
  /** AI(비전 모델)로 해석했으면 그 모델 이름 */
  aiModel?: string;
  /** AI 해석 전 공식 결과(그림 빼고). 'AI 해석 지우기'로 되돌릴 때 씀 */
  preAi?: Omit<Hero, 'art' | 'preAi'>;
}
