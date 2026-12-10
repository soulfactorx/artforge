// SPDX-License-Identifier: AGPL-3.0-or-later
// 모험 모드(설계서 9.5) 데이터: 능력치, 특성, 유물 20개, 사건 15종.
import type { Element } from '../engine/types';

export type StatId = 'str' | 'agi' | 'wis' | 'luck';
export const STAT_IDS: StatId[] = ['str', 'agi', 'wis', 'luck'];
export const STAT_LABEL: Record<StatId, string> = { str: '힘', agi: '민첩', wis: '지혜', luck: '행운' };
export const STAT_ICON: Record<StatId, string> = { str: '💪', agi: '🏃', wis: '📖', luck: '🍀' };
export const STAT_HELP: Record<StatId, string> = {
  str: '사건 판정. 전투 시작 방어도 +힘÷2',
  agi: '사건 판정. 6 이상이면 전투 첫 손패 +1',
  wis: '사건 판정. 6 이상이면 전투 시작 에테르 +1',
  luck: '사건 판정. 전투 골드 +행운×5%',
};
export type Stats = Record<StatId, number>;

/** 리더 속성으로 정하는 능력치 초깃값(합 8) */
export const BASE_STATS: Record<Element, Stats> = {
  fire: { str: 3, agi: 2, wis: 1, luck: 2 },
  water: { str: 1, agi: 2, wis: 3, luck: 2 },
  forest: { str: 2, agi: 3, wis: 2, luck: 1 },
  light: { str: 2, agi: 1, wis: 3, luck: 2 },
  shadow: { str: 2, agi: 3, wis: 1, luck: 2 },
  steel: { str: 3, agi: 1, wis: 2, luck: 2 },
  neutral: { str: 2, agi: 2, wis: 2, luck: 2 },
};

// ───────── 특성(레벨업 보상)
export type TraitId = 'etherStart' | 'quickHands' | 'thickSkin' | 'beastKin' | 'sharp' | 'medic' | 'scholar' | 'fortune';
export const TRAITS: Record<TraitId, { name: string; text: string }> = {
  etherStart: { name: '이른 불씨', text: '전투 시작 에테르 +1' },
  quickHands: { name: '빠른 손', text: '전투 첫 손패 +1' },
  thickSkin: { name: '두꺼운 가죽', text: '전투 시작 방어도 +3' },
  beastKin: { name: '짐승의 벗', text: '내 소환수 카드 +0/+1' },
  sharp: { name: '날 선 기세', text: '내 캐릭터 카드 +1/+0' },
  medic: { name: '응급 처치', text: '전투가 끝나면 체력 3 회복' },
  scholar: { name: '수집가', text: '전투 골드 +10' },
  fortune: { name: '운명의 실', text: '사건 판정 +1' },
};
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];

// ───────── 유물 20개(모험 안에서만)
export type RelicId =
  | 'oldShield' | 'whetstone' | 'gloves' | 'etherCrystal' | 'mapPiece' | 'coinPouch' | 'herbs' | 'luckyCoin' | 'charm' | 'feather'
  | 'backpack' | 'scale' | 'hammer' | 'mirror' | 'orb' | 'doll' | 'starShard' | 'boots' | 'book' | 'bracelet';
export const RELICS: Record<RelicId, { name: string; emoji: string; text: string }> = {
  oldShield: { name: '낡은 방패', emoji: '🛡️', text: '전투 시작 방어도 +4' },
  whetstone: { name: '숫돌', emoji: '🪨', text: '내 캐릭터 카드 공격력 +1' },
  gloves: { name: '가죽 장갑', emoji: '🧤', text: '내 소환수 카드 체력 +1' },
  etherCrystal: { name: '에테르 결정', emoji: '💎', text: '전투 시작 에테르 +1' },
  mapPiece: { name: '지도 조각', emoji: '🗺️', text: '골드 획득 +25%' },
  coinPouch: { name: '금화 주머니', emoji: '💰', text: '얻는 즉시 골드 +60' },
  herbs: { name: '약초 꾸러미', emoji: '🌿', text: '모닥불 회복 30% → 45%' },
  luckyCoin: { name: '행운의 동전', emoji: '🪙', text: '사건 판정에서 1이 나오면 한 번 다시 굴림' },
  charm: { name: '부적', emoji: '🧿', text: '사건 판정 +2' },
  feather: { name: '빨간 깃털', emoji: '🪶', text: '전투에서 이기면 체력 4 회복' },
  backpack: { name: '큰 배낭', emoji: '🎒', text: '전투 첫 손패 +1' },
  scale: { name: '상인의 저울', emoji: '⚖️', text: '상점 가격 −20%' },
  hammer: { name: '강화 망치', emoji: '🔨', text: '얻는 즉시 무작위 카드 1장 강화' },
  mirror: { name: '거울', emoji: '🪞', text: '카드 보상 후보 3장 → 4장' },
  orb: { name: '수정구', emoji: '🔮', text: '정예·보스 골드 +30' },
  doll: { name: '수호 인형', emoji: '🧸', text: '전투에서 쓰러지면 한 번 체력 10으로 버팀(전투는 무승부 처리)' },
  starShard: { name: '별 조각', emoji: '⭐', text: '레벨업 때 능력치 1점 더' },
  boots: { name: '날쌘 신발', emoji: '👟', text: '얻는 즉시 민첩 +2' },
  book: { name: '지혜의 책', emoji: '📘', text: '얻는 즉시 지혜 +2' },
  bracelet: { name: '힘의 팔찌', emoji: '📿', text: '얻는 즉시 힘 +2' },
};
export const RELIC_IDS = Object.keys(RELICS) as RelicId[];

// ───────── 사건 15종: '1d20 + 능력치 ≥ 난이도'. 20은 대성공(보상 2배), 1은 대실패
export interface Outcome {
  text: string;
  hp?: number;
  maxHp?: number;
  gold?: number;
  xp?: number;
  /** 무작위 카드 1장 얻기 / 덱에서 무작위 1장 잃기 / 무작위 1장 강화 */
  card?: 'gain' | 'lose' | 'upgrade';
  relic?: boolean;
  stat?: StatId;
  /** 전투를 한 번 치름 */
  battle?: boolean;
}
export interface EventChoice {
  label: string;
  stat?: StatId;
  dc?: number;
  /** 판정 없는 선택지는 success만 씀 */
  success: Outcome;
  fail?: Outcome;
  /** 골드가 이만큼 있어야 고를 수 있음 */
  cost?: number;
}
export interface EventDef {
  id: string;
  title: string;
  /** {tag}: 내 카드 태그, {leader}: 리더 이름 */
  text: string;
  choices: EventChoice[];
}

export const EVENTS: EventDef[] = [
  {
    id: 'bridge',
    title: '무너진 다리',
    text: '{leader} 앞에 반쯤 무너진 다리가 있다. 건너편 난간에 {tag} 모양 장식이 반짝인다.',
    choices: [
      { label: '뛰어 건너기', stat: 'agi', dc: 12, success: { text: '가볍게 건너 장식을 챙겼다.', gold: 40 }, fail: { text: '발을 헛디뎌 다쳤다.', hp: -5 } },
      { label: '돌아가기', success: { text: '먼 길을 돌다 적과 마주쳤다.', battle: true } },
    ],
  },
  {
    id: 'stray',
    title: '길 잃은 {tag}',
    text: '길가에서 {tag}을(를) 만났다. 배가 고픈 듯 {leader}를 빤히 본다.',
    choices: [
      { label: '먹을 것을 나눠 주기', stat: 'luck', dc: 10, success: { text: '고마운 듯 따라와 동료가 되었다.', card: 'gain' }, fail: { text: '먹을 것만 물고 달아났다.', hp: -2 } },
      { label: '지나치기', success: { text: '조용히 갈 길을 갔다.' } },
    ],
  },
  {
    id: 'shrine',
    title: '오래된 사당',
    text: '이끼 낀 사당에 {tag} 그림이 새겨져 있다. 제단 위에 무언가 놓여 있다.',
    choices: [
      { label: '경건하게 기도하기', stat: 'wis', dc: 13, success: { text: '따스한 빛이 감쌌다.', maxHp: 4, hp: 4 }, fail: { text: '아무 일도 없었다. 조금 머쓱하다.' } },
      { label: '제물 가져가기', stat: 'luck', dc: 15, success: { text: '아무도 보지 못했다.', relic: true }, fail: { text: '저주가 내렸다.', hp: -8 } },
    ],
  },
  {
    id: 'boulder',
    title: '길을 막은 바위',
    text: '커다란 바위가 길을 막았다. 틈새로 {tag}이(가) 끼어 있는 게 보인다.',
    choices: [
      { label: '힘으로 밀기', stat: 'str', dc: 12, success: { text: '바위가 굴러가고 길이 열렸다.', xp: 6, gold: 20 }, fail: { text: '허리를 삐끗했다.', hp: -4 } },
      { label: '틈새로 비집고 가기', stat: 'agi', dc: 10, success: { text: '요령 있게 빠져나왔다.', xp: 4 }, fail: { text: '옷이 찢어지고 긁혔다.', hp: -3 } },
    ],
  },
  {
    id: 'merchant',
    title: '떠돌이 상인',
    text: '{tag} 무늬 보따리를 멘 상인이 말을 건다. "귀한 물건 있수다."',
    choices: [
      { label: '유물 사기(60골드)', cost: 60, success: { text: '쓸 만한 물건이다.', gold: -60, relic: true } },
      { label: '흥정하기', stat: 'wis', dc: 14, success: { text: '덤으로 카드를 받았다.', card: 'gain' }, fail: { text: '말만 많은 손님 취급을 받았다.' } },
      { label: '그냥 가기', success: { text: '다음에 보자며 손을 흔들었다.' } },
    ],
  },
  {
    id: 'spring',
    title: '맑은 샘',
    text: '맑은 샘물에 {tag}의 그림자가 비친다. 물이 차갑고 달다.',
    choices: [
      { label: '물 마시기', success: { text: '기운이 돌아왔다.', hp: 8 } },
      { label: '샘 바닥 뒤지기', stat: 'luck', dc: 12, success: { text: '동전이 한가득!', gold: 50 }, fail: { text: '미끄러져 흠뻑 젖었다.', hp: -3 } },
    ],
  },
  {
    id: 'library',
    title: '버려진 서고',
    text: '먼지 쌓인 책장 사이에 {tag}에 관한 낡은 책이 꽂혀 있다.',
    choices: [
      { label: '꼼꼼히 읽기', stat: 'wis', dc: 11, success: { text: '전투 요령을 깨쳤다.', card: 'upgrade', xp: 4 }, fail: { text: '읽다가 깜빡 졸았다.' } },
      { label: '쓸 만한 것만 챙기기', success: { text: '팔 만한 것을 챙겼다.', gold: 25 } },
    ],
  },
  {
    id: 'ambush',
    title: '매복',
    text: '수풀 뒤에서 {tag} 깃발을 든 무리가 튀어나왔다!',
    choices: [
      { label: '맞서 싸우기', success: { text: '싸움이 벌어졌다.', battle: true, xp: 4 } },
      { label: '재빨리 도망치기', stat: 'agi', dc: 13, success: { text: '흔적도 없이 빠져나왔다.' }, fail: { text: '등에 한 방 맞았다.', hp: -6 } },
    ],
  },
  {
    id: 'gamble',
    title: '주사위 노름판',
    text: '{tag} 그림이 그려진 노름판에서 사람들이 주사위를 굴리고 있다.',
    choices: [
      { label: '한 판 걸기(30골드)', cost: 30, stat: 'luck', dc: 11, success: { text: '대박이다!', gold: 50 }, fail: { text: '잃었다.', gold: -30 } },
      { label: '구경만 하기', success: { text: '요령을 하나 배웠다.', xp: 3 } },
    ],
  },
  {
    id: 'forge',
    title: '대장간',
    text: '불꽃 튀는 대장간에서 {tag}을(를) 닮은 대장장이가 망치를 든다.',
    choices: [
      { label: '카드 강화 맡기기(40골드)', cost: 40, success: { text: '번쩍번쩍해졌다.', gold: -40, card: 'upgrade' } },
      { label: '일 도와주기', stat: 'str', dc: 12, success: { text: '품삯을 받았다.', gold: 35 }, fail: { text: '망치에 손가락을 찧었다.', hp: -3 } },
    ],
  },
  {
    id: 'riddle',
    title: '수수께끼 문',
    text: '{tag} 얼굴이 새겨진 문이 말한다. "답을 맞히면 열어 주지."',
    choices: [
      { label: '수수께끼 풀기', stat: 'wis', dc: 14, success: { text: '문이 열리고 보물이 보였다.', relic: true }, fail: { text: '문이 불을 뿜었다.', hp: -5 } },
      { label: '문 부수기', stat: 'str', dc: 16, success: { text: '문이 산산조각 났다.', gold: 40 }, fail: { text: '어깨만 아프다.', hp: -4 } },
    ],
  },
  {
    id: 'healer',
    title: '떠돌이 치유사',
    text: '{tag} 향이 나는 치유사가 약을 권한다.',
    choices: [
      { label: '치료받기(35골드)', cost: 35, success: { text: '상처가 말끔히 나았다.', gold: -35, hp: 15 } },
      { label: '약초 이야기 듣기', stat: 'wis', dc: 10, success: { text: '약초 쓰는 법을 배웠다.', hp: 5, xp: 3 }, fail: { text: '무슨 말인지 하나도 모르겠다.' } },
    ],
  },
  {
    id: 'storm',
    title: '갑작스러운 폭풍',
    text: '하늘이 어두워지더니 {tag}만 한 우박이 쏟아진다.',
    choices: [
      { label: '버티며 전진', stat: 'str', dc: 11, success: { text: '폭풍을 뚫고 나아갔다.', xp: 5 }, fail: { text: '우박에 흠씬 맞았다.', hp: -6 } },
      { label: '동굴에 숨기', stat: 'luck', dc: 9, success: { text: '동굴에서 무언가를 주웠다.', card: 'gain' }, fail: { text: '동굴에 박쥐 떼가!', hp: -3 } },
    ],
  },
  {
    id: 'mirrorPool',
    title: '거울 웅덩이',
    text: '웅덩이에 비친 {leader}가 속삭인다. "카드 한 장을 내게 주면…"',
    choices: [
      { label: '카드 한 장 주기', success: { text: '덱이 가벼워지고 마음이 맑아졌다.', card: 'lose', maxHp: 3, hp: 3 } },
      { label: '거절하기', stat: 'wis', dc: 12, success: { text: '웅덩이가 감탄하며 선물을 줬다.', gold: 30 }, fail: { text: '웅덩이가 화를 냈다.', hp: -4 } },
    ],
  },
  {
    id: 'festival',
    title: '마을 축제',
    text: '{tag} 가면을 쓴 사람들이 춤을 춘다. 축제가 한창이다.',
    choices: [
      { label: '춤추기', stat: 'agi', dc: 10, success: { text: '박수갈채를 받고 선물을 받았다.', gold: 30, hp: 4 }, fail: { text: '넘어져 망신만 당했다.', hp: -2 } },
      { label: '음식 즐기기', success: { text: '배불리 먹고 쉬었다.', hp: 6 } },
    ],
  },
];

/** 사건 문장에 태그·리더 이름 끼우기 */
export function fillText(t: string, tag: string, leader: string): string {
  return t.replace(/\{tag\}/g, tag).replace(/\{leader\}/g, leader);
}
