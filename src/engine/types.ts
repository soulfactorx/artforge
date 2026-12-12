// 아트포지 공통 타입. 규칙 엔진은 DOM에 의존하지 않는 순수 TypeScript라서
// 웹, 모바일(Capacitor), 데스크톱(Tauri), 이후 대전 서버(Node)에서 그대로 재사용합니다.

import type { CardTraits, DesignOptions } from './designer';
import type { CardPrivacy } from './privacy';
import type { ModuleConfig } from './modules';
import type { CustomDie } from './dice';

export type Element = 'fire' | 'water' | 'forest' | 'light' | 'shadow' | 'steel' | 'neutral';
export const ELEMENTS: Element[] = ['fire', 'water', 'forest', 'light', 'shadow', 'steel', 'neutral'];

/** MVP 카테고리: 캐릭터, 소환수, 아이템(장비), 마법 */
export type Category = 'character' | 'beast' | 'equipment' | 'spell';
export const CATEGORIES: Category[] = ['character', 'beast', 'equipment', 'spell'];

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export const RARITIES: Rarity[] = ['common', 'rare', 'epic', 'legendary'];

/** 스탯 키워드(예산 비용이 고정). 등장/잔향/동료는 효과(Effect)의 트리거·조건으로 표현합니다. */
export type Keyword =
  | 'guard' // 수호
  | 'charge' // 돌격
  | 'rush' // 기습
  | 'ranged' // 원거리
  | 'barrier' // 방벽
  | 'lifesteal' // 흡수
  | 'stealth' // 위장
  | 'growth'; // 성장

export type Trigger = 'play' | 'death' | 'turnStart' | 'turnEnd';

export type Condition = { type: 'none' } | { type: 'allyTag'; tag: string };

export type Action =
  | 'damage'
  | 'heal'
  | 'draw'
  | 'buff'
  | 'debuff'
  | 'summon'
  | 'freeze'
  | 'grantBarrier'
  | 'bounce'
  | 'destroy'
  | 'gainEther'
  | 'armor'
  /** 주사위 피해: amount개의 amount2면 주사위 합만큼 피해 */
  | 'rollDamage';

export type TargetKind =
  | 'self' // 이 유닛
  | 'chosenEnemy' // 선택한 적(유닛 또는 리더)
  | 'chosenEnemyUnit'
  | 'chosenAllyUnit'
  | 'randomEnemy' // 무작위 적(유닛 또는 리더)
  | 'randomEnemyUnit'
  | 'randomAllyUnit'
  | 'enemyLeader'
  | 'myLeader'
  | 'allEnemyUnits'
  | 'allAllyUnits'
  | 'allyTagUnits' // 같은 태그의 아군 전체
  | 'none';

/** 효과 DSL: 트리거 + 조건 + 행동 + 대상 + 수치. AI도 이 값들만 고를 수 있습니다. */
export interface Effect {
  trigger: Trigger;
  condition: Condition;
  action: Action;
  target: TargetKind;
  /** 피해/회복/드로우/에테르/방어도 양, 버프 공격력, 소환 수 */
  amount: number;
  /** 버프 체력, 소환 토큰 공격력 */
  amount2?: number;
  /** 소환 토큰 체력 */
  amount3?: number;
  /** allyTagUnits 대상의 태그 */
  tag?: string;
}

export type CardSource = 'sample' | 'image' | 'token';

export interface CardImage {
  /** 256px로 다시 인코딩한 썸네일(EXIF 제거됨) */
  thumb: string;
  /** 지각 해시(dHash, 16진 16자리). 같은 사진 판별과 난수 시드에 사용 */
  hash: string;
  /** 마지막으로 자른 위치(다시 자르기 편집용) */
  crop?: { zoom: number; cx: number; cy: number };
}

export interface Card {
  id: string;
  name: string;
  category: Category;
  element: Element;
  cost: number;
  /** 유닛: 공격력/체력. 장비: 증가량 */
  attack: number;
  health: number;
  rarity: Rarity;
  keywords: Keyword[];
  effects: Effect[];
  tags: string[];
  flavor: string;
  source: CardSource;
  /** 샘플 카드의 대체 그림 */
  emoji?: string;
  /** 대지 자원형에서 자동으로 덱에 들어가는 대지 카드 */
  land?: boolean;
  image?: CardImage;
  /** 카드 생성 근거(분석 리포트) */
  origin?: CardOrigin;
  /** 다른 사람 얼굴·로고·기존 캐릭터가 감지된 카드. 공개 공유·랭크전 제외 */
  privateOnly?: boolean;
  /** 개인용 표시 근거(AI 판단·사용자 사유) */
  privacy?: CardPrivacy;
  createdAt?: number;
  /** 진형 대전(실험)의 공격 유형. 없으면 키워드·태그·속성으로 정함 */
  stance?: 'melee' | 'ranged' | 'magic';
}

export interface CardOrigin {
  mode: 'formula' | 'vision';
  modelName?: string;
  /** 공식에 들어간 입력값과 설명 */
  notes: string[];
  /** 공격 성향 0..1 (미리보기에서 조정) */
  aggression: number;
  /** 원래 계산된 코스트 (미리보기 ±2 기준) */
  baseCost: number;
  keywordCandidates: Keyword[];
  /** 카드를 나중에 고칠 때 같은 공식으로 다시 계산하기 위한 입력값(v0.5부터 저장) */
  traits?: CardTraits;
  opts?: DesignOptions;
}

export interface LeaderDef {
  id: string;
  name: string;
  element: Element;
  emoji?: string;
  image?: CardImage;
  skillName: string;
  skill: Effect;
}

export interface Deck {
  id: string;
  name: string;
  leaderId: string;
  secondary: Element | null;
  cardIds: string[];
  updatedAt: number;
  /** 이 덱에 어울리는 규칙 프리셋 */
  presetId?: string;
  /** 에이스 카드 id(유닛). 덱 위쪽 5장 안에 섞이고 보드에서 각성 */
  aceId?: string;
}

/** 8.1 변이 규칙 */
export type MutatorId = 'abundance' | 'smallGiants' | 'swap' | 'revealHand' | 'lastLight' | 'doubleDraw' | 'glassCannon';

/** 대전 방식: 마나 성장형(기본), 진화형, 제물 소환형, 대지 자원형 */
export type GameStyle = 'growth' | 'evolve' | 'tribute' | 'land';
export const GAME_STYLES: GameStyle[] = ['growth', 'evolve', 'tribute', 'land'];

export interface Rules {
  /** 대전 방식(없으면 마나 성장형) */
  style?: GameStyle;
  /** 화면에 보이는 수치 배율(제물 소환형은 500: 생명력 16 → 8000) */
  statScale?: number;
  leaderHp: number;
  deckSize: number;
  copies: number;
  startHandFirst: number;
  startHandSecond: number;
  startEther: number;
  maxEther: number;
  etherPerTurn: number;
  drawPerTurn: number;
  handLimit: number;
  /** 전장 칸 수(한 줄) */
  frontSlots: number;
  /** 예전 규칙의 후열 칸(전장 칸에 더해짐). 새 규칙은 0 */
  backSlots: number;
  turnSeconds: number; // 0 = 무제한
  skillCost: number;
  /** 동료(같은 태그) 효과 배율 */
  tagSynergy: number;
  enforceElements: boolean;
  /** 덱과 대전에서 금지할 카테고리 */
  bannedCategories?: Category[];
  /** 카테고리별 코스트 보정(−2~+2). 음수여도 마법은 최소 1 */
  costMod?: Partial<Record<Category, number>>;
  /** 덱에 넣을 수 있는 유닛 최대 장수(0 또는 없음 = 무제한) */
  maxUnits?: number;
  /** 처음부터 켜 둘 변이 규칙 */
  mutators?: MutatorId[];
  /** N라운드마다 변이 규칙을 하나씩 무작위로 추가(0 = 끔) */
  chaosEvery?: number;
  /** 8.5 룰 모듈(주사위 등). 없으면 공식 구성 */
  modules?: ModuleConfig[];
  /** 이 규칙에서 쓰는 커스텀·사진 주사위 */
  customDice?: CustomDie[];
  /** 설계 2.0 코어 규칙: 한 줄 보드(누구든 리더 공격 가능, 수호만 막음), 리더 스킬 없음, 멀리건 1회, 에이스 각성, 레전드 덱에 1장 */
  core?: boolean;
}

export interface RulePreset {
  id: string;
  name: string;
  description: string;
  rules: Rules;
  builtin?: boolean;
}
