// SPDX-License-Identifier: AGPL-3.0-or-later
// 설계 2.0 공식 샘플 카드 60장과 스타터 덱 2개.
// 키워드 4개(수호·돌격·방벽·흡수)와 등장·잔향, 행동 6개(피해·회복·드로우·버프·토큰 소환·파괴)만 씁니다.
// 스탯은 모두 예산 공식(allocateStats)으로 계산하므로 내 사진 카드와 같은 기준입니다.
import type { Card, Deck } from '../engine/types';
import { ally, death, fx, make, type Spec } from './samples';

const R = 'rare' as const;
const L = 'legendary' as const;

const SPECS: Spec[] = [
  // ── 화염: 피해와 돌격
  { id: 'spark_imp', name: '성냥불 도깨비', emoji: '🔥', cat: 'beast', el: 'fire', cost: 1, agg: 0.7, tags: ['불', '장난감'], flavor: '한 번 켜지면 멈추지 않는다.' },
  { id: 'chili', name: '매운 고추 전사', emoji: '🌶️', cat: 'character', el: 'fire', cost: 2, fx: [fx('damage', 'randomEnemy', 1)], agg: 0.5, tags: ['음식', '사람'], flavor: '한 입이면 눈물이 쏙.' },
  { id: 'fox', name: '불꼬리 여우', emoji: '🦊', cat: 'beast', el: 'fire', cost: 2, kw: ['charge'], agg: 0.6, tags: ['동물', '숲'], flavor: '꼬리가 지나간 자리는 따뜻하다.' },
  { id: 'tiger', name: '석양 호랑이', emoji: '🐯', cat: 'beast', el: 'fire', cost: 4, kw: ['charge'], agg: 0.6, tags: ['동물', '산'], flavor: '노을이 지면 사냥이 시작된다.' },
  { id: 'grill_cook', name: '불판 요리사', emoji: '🧑‍🍳', cat: 'character', el: 'fire', cost: 3, fx: [fx('damage', 'chosenEnemyUnit', 2)], agg: 0.5, tags: ['사람', '음식'], flavor: '고기는 한 번만 뒤집는다.' },
  { id: 'firework', name: '불꽃놀이', emoji: '🎆', cat: 'spell', el: 'fire', cost: 2, fx: [fx('damage', 'chosenEnemy', 2), fx('damage', 'enemyLeader', 2)], rarity: R, tags: ['불', '하늘'], flavor: '펑, 하고 여름이 터진다.' },
  { id: 'bonfire', name: '모닥불', emoji: '🪵', cat: 'spell', el: 'fire', cost: 1, fx: [fx('damage', 'chosenEnemyUnit', 2)], rarity: 'common', tags: ['불', '여행'], flavor: '둘러앉으면 이야기가 나온다.' },
  { id: 'volcano', name: '화산 폭발', emoji: '🌋', cat: 'spell', el: 'fire', cost: 4, fx: [fx('damage', 'allEnemyUnits', 2), fx('damage', 'enemyLeader', 2)], rarity: R, tags: ['불', '산'], flavor: '산이 참았던 숨을 내쉰다.' },
  { id: 'dragon', name: '축제의 용', emoji: '🐉', cat: 'beast', el: 'fire', cost: 6, kw: ['charge'], fx: [fx('damage', 'allEnemyUnits', 1)], agg: 0.6, rarity: L, tags: ['불', '하늘'], flavor: '등불 행렬 끝에서 진짜가 나타났다.' },
  { id: 'ramen', name: '한밤의 라면', emoji: '🍜', cat: 'spell', el: 'fire', cost: 3, fx: [fx('draw', 'none', 2), fx('damage', 'randomEnemy', 3)], rarity: R, tags: ['음식', '밤'], flavor: '자정에 먹으면 두 배 맛있다.' },
  // ── 해류: 드로우와 방벽, 단단한 몸
  { id: 'crab', name: '모래 게', emoji: '🦀', cat: 'beast', el: 'water', cost: 1, kw: ['guard'], agg: 0.45, tags: ['바다', '동물'], flavor: '옆으로 걸어도 길은 안 잃는다.' },
  { id: 'otter', name: '조개 수달', emoji: '🦦', cat: 'beast', el: 'water', cost: 2, fx: [ally('바다', fx('draw', 'none', 1))], agg: 0.5, tags: ['바다', '동물'], flavor: '제일 좋아하는 조개는 주머니에.' },
  { id: 'gulls', name: '갈매기 떼', emoji: '🕊️', cat: 'beast', el: 'water', cost: 2, fx: [fx('summon', 'none', 1, { amount2: 1, amount3: 1 })], agg: 0.5, tags: ['새', '바다'], flavor: '새우깡 냄새를 맡았다.' },
  { id: 'dolphin', name: '돌고래', emoji: '🐬', cat: 'beast', el: 'water', cost: 3, kw: ['barrier'], agg: 0.55, tags: ['바다', '동물'], flavor: '파도 위에서 웃는다.' },
  { id: 'turtle', name: '바다거북', emoji: '🐢', cat: 'beast', el: 'water', cost: 4, kw: ['guard'], agg: 0.3, tags: ['바다', '동물'], flavor: '백 년째 같은 해변으로 돌아온다.' },
  { id: 'diver', name: '심해 잠수부', emoji: '🤿', cat: 'character', el: 'water', cost: 4, fx: [fx('draw', 'none', 1)], agg: 0.45, tags: ['사람', '바다'], flavor: '바닥에서 본 하늘을 기억한다.' },
  { id: 'surf', name: '파도 타기', emoji: '🏄', cat: 'spell', el: 'water', cost: 2, fx: [fx('damage', 'chosenEnemyUnit', 2), fx('draw', 'none', 1)], rarity: R, tags: ['바다', '여행'], flavor: '넘어지는 것까지 연습이다.' },
  { id: 'shower', name: '소나기', emoji: '🌧️', cat: 'spell', el: 'water', cost: 3, fx: [fx('damage', 'allEnemyUnits', 1), fx('draw', 'none', 2)], rarity: R, tags: ['비', '하늘'], flavor: '우산이 없을 때만 온다.' },
  { id: 'whale', name: '등대 너머 고래', emoji: '🐋', cat: 'beast', el: 'water', cost: 7, kw: ['guard'], fx: [fx('heal', 'myLeader', 4)], agg: 0.45, rarity: L, tags: ['바다', '동물'], flavor: '숨 한 번에 바다가 출렁인다.' },
  { id: 'conch', name: '소라 껍데기', emoji: '🐚', cat: 'equipment', el: 'water', cost: 1, kw: ['barrier'], agg: 0.5, tags: ['바다', '장난감'], flavor: '귀에 대면 파도 소리가 난다.' },
  // ── 숲: 토큰과 버프, 수호
  { id: 'sprout', name: '새싹', emoji: '🌱', cat: 'beast', el: 'forest', cost: 1, agg: 0.35, tags: ['식물', '숲'], flavor: '물만 주면 쑥쑥.' },
  { id: 'squirrel', name: '도토리 다람쥐', emoji: '🐿️', cat: 'beast', el: 'forest', cost: 2, fx: [death(fx('summon', 'none', 1, { amount2: 1, amount3: 1 }))], agg: 0.5, tags: ['동물', '숲'], flavor: '숨겨 둔 도토리가 싹을 틔운다.' },
  { id: 'rabbit', name: '토끼 가족', emoji: '🐇', cat: 'beast', el: 'forest', cost: 2, fx: [ally('동물', fx('summon', 'none', 2, { amount2: 1, amount3: 1 }))], agg: 0.5, tags: ['동물', '숲'], flavor: '친구가 있으면 동생들이 따라 나온다.' },
  { id: 'hedgehog', name: '고슴도치', emoji: '🦔', cat: 'beast', el: 'forest', cost: 2, kw: ['guard'], agg: 0.45, tags: ['동물', '숲'], flavor: '안기고 싶지만 안기기 어렵다.' },
  { id: 'deer', name: '안개숲 사슴', emoji: '🦌', cat: 'beast', el: 'forest', cost: 3, fx: [fx('heal', 'myLeader', 4)], agg: 0.45, tags: ['동물', '숲'], flavor: '사슴이 지나간 길은 안개가 걷힌다.' },
  { id: 'bear', name: '꿀단지 곰', emoji: '🐻', cat: 'beast', el: 'forest', cost: 5, kw: ['guard'], agg: 0.4, tags: ['동물', '음식'], flavor: '꿀만 있으면 순하다.' },
  { id: 'farmer', name: '텃밭 농부', emoji: '👩‍🌾', cat: 'character', el: 'forest', cost: 3, fx: [fx('buff', 'chosenAllyUnit', 1, { amount2: 1 })], agg: 0.45, tags: ['사람', '식물'], flavor: '흙을 만지면 마음이 편해진다.' },
  { id: 'kimbap', name: '할머니 김밥', emoji: '🍙', cat: 'spell', el: 'forest', cost: 2, fx: [fx('buff', 'chosenAllyUnit', 1, { amount2: 1 }), fx('heal', 'myLeader', 4)], rarity: R, tags: ['음식', '여행'], flavor: '한 줄이면 하루가 든든.' },
  { id: 'old_tree', name: '정자나무', emoji: '🌳', cat: 'beast', el: 'forest', cost: 6, kw: ['guard'], fx: [death(fx('summon', 'none', 2, { amount2: 1, amount3: 1 }))], agg: 0.35, rarity: L, tags: ['식물', '마을'], flavor: '마을의 그늘을 지켜 온 400년.' },
  { id: 'flower_fest', name: '꽃밭 축제', emoji: '🌷', cat: 'spell', el: 'forest', cost: 4, fx: [fx('buff', 'allAllyUnits', 1, { amount2: 1 }), fx('heal', 'myLeader', 6)], rarity: R, tags: ['꽃', '축제'], flavor: '모두가 머리에 꽃을 꽂았다.' },
  // ── 광휘: 회복과 방벽
  { id: 'candle', name: '작은 촛불', emoji: '🕯️', cat: 'beast', el: 'light', cost: 2, kw: ['barrier'], agg: 0.45, tags: ['빛', '집'], flavor: '작아도 어둠을 이긴다.' },
  { id: 'baby_angel', name: '아기 천사', emoji: '👼', cat: 'character', el: 'light', cost: 2, fx: [fx('heal', 'myLeader', 2)], agg: 0.5, tags: ['빛', '사람'], flavor: '날개는 아직 연습 중.' },
  { id: 'nurse', name: '새벽 간호사', emoji: '👩‍⚕️', cat: 'character', el: 'light', cost: 3, fx: [fx('heal', 'myLeader', 4)], agg: 0.45, tags: ['사람', '빛'], flavor: '밤새 불을 끄지 않았다.' },
  { id: 'swan', name: '호수의 백조', emoji: '🦢', cat: 'beast', el: 'light', cost: 3, kw: ['lifesteal'], agg: 0.5, tags: ['새', '빛'], flavor: '물 아래 발은 바쁘다.' },
  { id: 'unicorn', name: '무지개 유니콘', emoji: '🦄', cat: 'beast', el: 'light', cost: 5, kw: ['barrier'], fx: [fx('heal', 'myLeader', 4)], agg: 0.5, rarity: R, tags: ['빛', '동물'], flavor: '비 갠 뒤에만 나타난다.' },
  { id: 'light_knight', name: '빛의 기사', emoji: '🛡️', cat: 'character', el: 'light', cost: 4, kw: ['lifesteal'], fx: [fx('heal', 'myLeader', 3)], agg: 0.5, tags: ['사람', '빛'], flavor: '방패에 아침이 비친다.' },
  { id: 'halo', name: '빛무리', emoji: '✨', cat: 'spell', el: 'light', cost: 1, fx: [fx('buff', 'chosenAllyUnit', 1, { amount2: 1 }), fx('heal', 'myLeader', 2)], rarity: R, tags: ['빛'], flavor: '어깨 위에 내려앉은 반짝임.' },
  { id: 'dawn', name: '새벽빛', emoji: '🌅', cat: 'spell', el: 'light', cost: 4, fx: [fx('heal', 'myLeader', 8), fx('draw', 'none', 2)], rarity: R, tags: ['빛', '하늘'], flavor: '가장 어두운 때가 지나면.' },
  { id: 'lighthouse', name: '등대', emoji: '🗼', cat: 'beast', el: 'light', cost: 6, kw: ['guard', 'barrier'], fx: [fx('heal', 'myLeader', 6)], agg: 0.3, rarity: L, tags: ['빛', '바다'], flavor: '돌아올 길을 밝혀 둔다.' },
  { id: 'sunflower', name: '해바라기', emoji: '🌻', cat: 'beast', el: 'light', cost: 2, fx: [fx('heal', 'myLeader', 2)], agg: 0.5, tags: ['꽃', '빛'], flavor: '고개는 늘 해를 따라간다.' },
  // ── 그림자: 파괴와 잔향, 흡수
  { id: 'bat', name: '밤 박쥐', emoji: '🦇', cat: 'beast', el: 'shadow', cost: 1, kw: ['lifesteal'], agg: 0.5, tags: ['밤', '동물'], flavor: '거꾸로 보면 세상이 재밌다.' },
  { id: 'alley_cat', name: '골목 고양이', emoji: '🐈‍⬛', cat: 'beast', el: 'shadow', cost: 2, fx: [death(fx('damage', 'randomEnemy', 2))], agg: 0.6, tags: ['고양이', '밤'], flavor: '아홉 번째 목숨은 비밀이다.' },
  { id: 'crow', name: '까마귀', emoji: '🐦‍⬛', cat: 'beast', el: 'shadow', cost: 2, fx: [fx('damage', 'randomEnemyUnit', 2)], agg: 0.5, tags: ['새', '밤'], flavor: '반짝이는 건 다 내 거.' },
  { id: 'ghost', name: '장난 유령', emoji: '👻', cat: 'beast', el: 'shadow', cost: 3, kw: ['barrier'], agg: 0.55, tags: ['밤', '장난감'], flavor: '놀라게 하려다 먼저 놀란다.' },
  { id: 'magician', name: '골목 마술사', emoji: '🎩', cat: 'character', el: 'shadow', cost: 3, fx: [fx('damage', 'chosenEnemyUnit', 2)], agg: 0.5, tags: ['사람', '밤'], flavor: '사라지는 건 비둘기만이 아니다.' },
  { id: 'vampire', name: '흡혈 백작', emoji: '🧛', cat: 'character', el: 'shadow', cost: 5, kw: ['lifesteal'], fx: [fx('damage', 'enemyLeader', 2)], agg: 0.55, tags: ['사람', '밤'], flavor: '토마토 주스로 참는 중.' },
  { id: 'blackout', name: '정전', emoji: '🌑', cat: 'spell', el: 'shadow', cost: 4, fx: [fx('destroy', 'chosenEnemyUnit', 1)], rarity: R, tags: ['밤'], flavor: '불이 다시 켜지면 하나가 없다.' },
  { id: 'curtain', name: '검은 커튼', emoji: '🎭', cat: 'spell', el: 'shadow', cost: 2, fx: [fx('damage', 'chosenEnemyUnit', 3)], rarity: 'common', tags: ['밤', '집'], flavor: '막이 내리면 끝이다.' },
  { id: 'eclipse', name: '일식', emoji: '🌘', cat: 'spell', el: 'shadow', cost: 5, fx: [fx('damage', 'allEnemyUnits', 2), fx('damage', 'enemyLeader', 2), fx('draw', 'none', 1)], rarity: L, tags: ['밤', '하늘'], flavor: '한낮에 별이 보였다.' },
  { id: 'spider', name: '창가 거미', emoji: '🕷️', cat: 'beast', el: 'shadow', cost: 3, fx: [death(fx('damage', 'randomEnemy', 3))], agg: 0.45, tags: ['밤', '집'], flavor: '아침마다 새 그물을 짠다.' },
  // ── 무색: 어디에나 어울리는 카드
  { id: 'paper_crane', name: '종이학', emoji: '🕊️', cat: 'beast', el: 'neutral', cost: 1, agg: 0.6, tags: ['새', '장난감'], flavor: '천 마리 접으면 소원이 이뤄진다.' },
  { id: 'teddy', name: '낡은 곰인형', emoji: '🧸', cat: 'beast', el: 'neutral', cost: 3, kw: ['guard'], agg: 0.35, tags: ['장난감', '집'], flavor: '한쪽 눈은 단추다.' },
  { id: 'brick_robot', name: '블록 로봇', emoji: '🤖', cat: 'beast', el: 'neutral', cost: 4, fx: [death(fx('summon', 'none', 2, { amount2: 1, amount3: 1 }))], agg: 0.5, tags: ['장난감', '기계'], flavor: '부서지면 둘이 된다.' },
  { id: 'kid_artist', name: '꼬마 화가', emoji: '🧑‍🎨', cat: 'character', el: 'neutral', cost: 2, fx: [fx('draw', 'none', 1)], agg: 0.45, tags: ['사람', '그림'], flavor: '벽도 도화지다.' },
  { id: 'backpacker', name: '배낭 여행자', emoji: '🎒', cat: 'character', el: 'neutral', cost: 4, fx: [fx('draw', 'none', 1)], agg: 0.5, tags: ['사람', '여행'], flavor: '지도는 접지 않고 다닌다.' },
  { id: 'bicycle', name: '자전거', emoji: '🚲', cat: 'equipment', el: 'neutral', cost: 2, agg: 0.4, tags: ['여행'], flavor: '내리막에서는 바람이 된다.' },
  { id: 'wood_sword', name: '나무 칼', emoji: '🗡️', cat: 'equipment', el: 'neutral', cost: 1, agg: 0.6, tags: ['장난감'], flavor: '놀이터에서는 전설의 검.' },
  { id: 'lucky_coin', name: '행운의 동전', emoji: '🪙', cat: 'spell', el: 'neutral', cost: 1, fx: [fx('draw', 'none', 1), fx('heal', 'myLeader', 2)], rarity: R, tags: ['놀이'], flavor: '앞면이면 좋은 일.' },
  { id: 'instant_photo', name: '즉석 사진', emoji: '📸', cat: 'spell', el: 'neutral', cost: 2, fx: [fx('draw', 'none', 2), fx('heal', 'myLeader', 2)], rarity: R, tags: ['여행', '그림'], flavor: '흔들어야 나온다.' },
  { id: 'statue', name: '광장 동상', emoji: '🗽', cat: 'beast', el: 'neutral', cost: 8, kw: ['guard'], fx: [fx('buff', 'allAllyUnits', 1, { amount2: 1 })], agg: 0.4, rarity: L, tags: ['마을', '기계'], flavor: '비둘기들의 영원한 친구.' },
];

export const CORE_SAMPLE_CARDS: Card[] = SPECS.map((x) => make(x, 'core_'));

const deck = (id: string, name: string, leaderId: string, aceId: string, list: [string, number][]): Deck & { description: string } => ({
  id: `starter_${id}`,
  name,
  leaderId: `leader_${leaderId}`,
  secondary: null,
  cardIds: list.flatMap(([c, n]) => Array(n).fill(`core_${c}`)),
  aceId: `core_${aceId}`,
  presetId: 'core',
  updatedAt: 0,
  description: '',
});

/** 처음부터 주는 스타터 덱 2개 */
export const STARTER_DECKS: (Deck & { description: string })[] = [
  {
    ...deck('animals', '동물 친구들', 'gardener', 'tiger', [
      ['fox', 2], ['swan', 2], ['rabbit', 2], ['hedgehog', 2], ['otter', 1], ['unicorn', 1], ['dolphin', 2], ['farmer', 2], ['tiger', 2], ['flower_fest', 2], ['bear', 1], ['whale', 1],
    ]),
    description: '소환수를 깔고 [동물] 함께 효과와 꽃밭 축제로 판을 키웁니다. 에이스는 석양 호랑이.',
  },
  {
    ...deck('magic', '마법 여행', 'magician', 'diver', [
      ['chili', 2], ['baby_angel', 2], ['grill_cook', 2], ['farmer', 2], ['diver', 2], ['lucky_coin', 2], ['surf', 2], ['kimbap', 2], ['instant_photo', 2], ['shower', 1], ['eclipse', 1],
    ]),
    description: '캐릭터와 마법으로 상대 유닛을 정리하며 나아갑니다. 에이스는 심해 잠수부.',
  },
];
