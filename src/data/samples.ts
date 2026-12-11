// 8.3 샘플 카드와 8.4 샘플 리더. 모두 6절 예산 공식(allocateStats)으로 스탯을 계산합니다.
import { allocateStats } from '../engine/budget';
import type { Action, Card, Category, Effect, Element, Keyword, LeaderDef, Rarity, TargetKind, Trigger } from '../engine/types';

export function fx(action: Action, target: TargetKind, amount: number, extra: Partial<Effect> & { trigger?: Trigger } = {}): Effect {
  return { trigger: 'play', condition: { type: 'none' }, action, target, amount, ...extra };
}
export const death = (e: Effect): Effect => ({ ...e, trigger: 'death' });
export const ally = (tag: string, e: Effect): Effect => ({ ...e, condition: { type: 'allyTag', tag } });

export interface Spec {
  id: string;
  name: string;
  emoji: string;
  cat: Category;
  el: Element;
  cost: number;
  kw?: Keyword[];
  fx?: Effect[];
  agg?: number;
  tags: string[];
  flavor: string;
  rarity?: Rarity;
}

export function make(s: Spec, prefix = 'sample_'): Card {
  const kws = s.kw ?? [];
  const effects = s.fx ?? [];
  const stats = allocateStats(s.cat, s.cost, kws, effects, s.agg ?? 0.5);
  return {
    id: `${prefix}${s.id}`,
    name: s.name,
    category: s.cat,
    element: s.el,
    cost: s.cost,
    attack: stats.attack,
    health: stats.health,
    rarity: s.rarity ?? (s.cat === 'character' ? 'rare' : effects.length ? 'rare' : 'common'),
    keywords: stats.keywords,
    effects: stats.effects,
    tags: s.tags,
    flavor: s.flavor,
    source: 'sample',
    emoji: s.emoji,
  };
}

const SPECS: Spec[] = [
  // ── 숲
  { id: 'sprout', name: '화분 새싹이', emoji: '🌱', cat: 'beast', el: 'forest', cost: 1, kw: ['growth'], agg: 0, tags: ['식물', '집'], flavor: '물만 주면 쑥쑥.' },
  { id: 'squirrel', name: '도토리 다람쥐', emoji: '🐿️', cat: 'beast', el: 'forest', cost: 1, agg: 0.6, tags: ['동물', '숲'], flavor: '볼 주머니는 언제나 만석.' },
  { id: 'hiker', name: '등산객 궁수', emoji: '🏹', cat: 'character', el: 'forest', cost: 3, kw: ['ranged'], agg: 0.4, tags: ['사람', '산'], flavor: '정상에서 보면 다 보인다.' },
  { id: 'deer', name: '안개숲 사슴', emoji: '🦌', cat: 'beast', el: 'forest', cost: 2, fx: [fx('summon', 'none', 1, { amount2: 1, amount3: 1 })], agg: 0.5, tags: ['동물', '숲'], flavor: '새끼가 늘 뒤따른다.' },
  { id: 'bear', name: '꿀단지 곰', emoji: '🐻', cat: 'beast', el: 'forest', cost: 5, kw: ['guard'], agg: 0.45, tags: ['동물', '음식'], flavor: '꿀만 있으면 순하다.' },
  { id: 'gardener_oak', name: '정자나무 수호목', emoji: '🌳', cat: 'beast', el: 'forest', cost: 6, kw: ['guard', 'growth'], agg: 0.3, tags: ['식물', '마을'], flavor: '마을의 그늘을 지켜 온 400년.' },
  { id: 'kimbap', name: '할머니표 김밥', emoji: '🍙', cat: 'spell', el: 'forest', cost: 2, fx: [fx('buff', 'chosenAllyUnit', 1, { amount2: 2 }), fx('heal', 'myLeader', 4)], tags: ['음식'], flavor: '한 줄이면 하루가 든든.' },
  { id: 'spring_rain', name: '봄비 내리는 텃밭', emoji: '🌦️', cat: 'spell', el: 'forest', cost: 3, fx: [fx('summon', 'none', 2, { amount2: 1, amount3: 2 })], tags: ['식물', '비'], flavor: '하룻밤 새 싹이 텄다.' },
  // ── 해류
  { id: 'umbrella', name: '우산 든 꼬마', emoji: '☂️', cat: 'character', el: 'water', cost: 2, fx: [fx('freeze', 'chosenEnemyUnit', 1)], agg: 0.4, tags: ['사람', '비'], flavor: '물웅덩이는 일부러 밟는다.' },
  { id: 'gulls', name: '해변 갈매기 무리', emoji: '🕊️', cat: 'beast', el: 'water', cost: 2, fx: [fx('summon', 'none', 1, { amount2: 1, amount3: 1 })], agg: 0.5, tags: ['새', '바다'], flavor: '새우깡 냄새를 맡았다.' },
  { id: 'turtle', name: '바다거북 할아버지', emoji: '🐢', cat: 'beast', el: 'water', cost: 5, kw: ['barrier'], agg: 0.22, tags: ['바다', '동물'], flavor: '서두르지 않아도 도착한다.' },
  { id: 'otter', name: '조개 깨는 수달', emoji: '🦦', cat: 'beast', el: 'water', cost: 1, agg: 0.5, tags: ['동물', '바다'], flavor: '돌멩이는 평생 친구.' },
  { id: 'surfer', name: '파도 위 서퍼', emoji: '🏄', cat: 'character', el: 'water', cost: 3, kw: ['rush'], fx: [fx('draw', 'none', 1)], agg: 0.6, tags: ['사람', '바다'], flavor: '다음 파도가 진짜다.' },
  { id: 'whale', name: '등대 너머 고래', emoji: '🐋', cat: 'beast', el: 'water', cost: 7, kw: ['guard'], fx: [fx('draw', 'none', 1)], agg: 0.4, tags: ['바다', '동물'], flavor: '숨을 쉬면 무지개가 뜬다.' },
  { id: 'shower', name: '소나기', emoji: '🌧️', cat: 'spell', el: 'water', cost: 1, fx: [fx('freeze', 'chosenEnemyUnit', 1), fx('heal', 'myLeader', 3)], tags: ['비'], flavor: '우산은 언제나 집에 있다.' },
  { id: 'tide', name: '밀물', emoji: '🌊', cat: 'spell', el: 'water', cost: 2, fx: [fx('bounce', 'chosenEnemyUnit', 1), fx('heal', 'myLeader', 5)], tags: ['바다'], flavor: '모래성은 다시 쌓으면 된다.' },
  { id: 'letter', name: '유리병 편지', emoji: '🍾', cat: 'spell', el: 'water', cost: 2, fx: [fx('draw', 'none', 2), fx('heal', 'myLeader', 2)], tags: ['바다', '추억'], flavor: '누군가 읽어 주길.' },
  // ── 화염
  { id: 'cheese_cat', name: '낮잠 수호자 냥이', emoji: '🐈', cat: 'beast', el: 'fire', cost: 3, kw: ['guard'], agg: 0.35, tags: ['고양이', '집'], flavor: '깨우면 진짜 화낸다.' },
  { id: 'dragon_kite', name: '축제의 용 연', emoji: '🐉', cat: 'beast', el: 'fire', cost: 6, kw: ['charge'], agg: 0.5, tags: ['축제', '하늘'], flavor: '바람만 불면 하늘의 왕.' },
  { id: 'chili', name: '청양고추 꼬마', emoji: '🌶️', cat: 'beast', el: 'fire', cost: 2, kw: ['rush'], agg: 0.9, tags: ['음식'], flavor: '작다고 무시하면 눈물 난다.' },
  { id: 'fox', name: '노을 여우', emoji: '🦊', cat: 'beast', el: 'fire', cost: 2, kw: ['rush'], agg: 0.65, tags: ['동물', '숲'], flavor: '꼬리 끝이 타오른다.' },
  { id: 'chef', name: '화덕 요리사', emoji: '👩‍🍳', cat: 'character', el: 'fire', cost: 4, fx: [fx('damage', 'randomEnemy', 2)], agg: 0.6, tags: ['사람', '음식'], flavor: '불 조절이 생명이다.' },
  { id: 'bonfire', name: '캠프파이어 정령', emoji: '🔥', cat: 'beast', el: 'fire', cost: 5, kw: ['charge'], agg: 0.7, tags: ['밤', '캠핑'], flavor: '마시멜로를 노린다.' },
  { id: 'lightning', name: '한여름 낙뢰', emoji: '⚡', cat: 'spell', el: 'fire', cost: 2, fx: [fx('damage', 'chosenEnemy', 3)], tags: ['하늘'], flavor: '하나, 둘, 셋… 쾅.' },
  { id: 'fireworks', name: '불꽃놀이', emoji: '🎆', cat: 'spell', el: 'fire', cost: 4, fx: [fx('damage', 'allEnemyUnits', 2), fx('damage', 'enemyLeader', 3)], tags: ['축제', '밤'], flavor: '강 위로 꽃이 핀다.' },
  { id: 'spark', name: '성냥불', emoji: '🔥', cat: 'spell', el: 'fire', cost: 1, fx: [fx('damage', 'enemyLeader', 3)], tags: ['밤'], flavor: '작은 불씨가 시작이다.' },
  // ── 광휘
  { id: 'lighthouse', name: '노을 바다의 등대지기', emoji: '🗼', cat: 'character', el: 'light', cost: 7, kw: ['guard'], fx: [fx('buff', 'allAllyUnits', 0, { amount2: 1 }), death(fx('grantBarrier', 'randomAllyUnit', 1))], agg: 0.4, tags: ['사람', '바다'], flavor: '오늘도 불을 켠다.', rarity: 'legendary' },
  { id: 'nurse', name: '새벽 병동 간호사', emoji: '👩‍⚕️', cat: 'character', el: 'light', cost: 3, fx: [fx('heal', 'myLeader', 4)], agg: 0.4, tags: ['사람'], flavor: '아침이 오기 전까지 깨어 있다.' },
  { id: 'sunflower', name: '해바라기 밭', emoji: '🌻', cat: 'beast', el: 'light', cost: 2, kw: ['barrier'], agg: 0.4, tags: ['식물', '여름'], flavor: '고개는 늘 해를 향한다.' },
  { id: 'angel_dog', name: '골든 리트리버', emoji: '🐕', cat: 'beast', el: 'light', cost: 4, kw: ['lifesteal', 'guard'], agg: 0.45, tags: ['강아지', '동물'], flavor: '세상 모두가 친구다.' },
  { id: 'chick', name: '병아리 삼총사', emoji: '🐤', cat: 'beast', el: 'light', cost: 3, fx: [fx('summon', 'none', 2, { amount2: 1, amount3: 1 })], agg: 0.5, tags: ['새', '동물'], flavor: '삐약삐약 합창단.' },
  { id: 'dawn', name: '첫 햇살', emoji: '🌅', cat: 'spell', el: 'light', cost: 3, fx: [fx('buff', 'allAllyUnits', 0, { amount2: 2 }), fx('heal', 'myLeader', 4)], tags: ['하늘'], flavor: '오늘은 좋은 날이 될 거야.' },
  { id: 'bubble', name: '비눗방울', emoji: '🫧', cat: 'spell', el: 'light', cost: 1, fx: [fx('grantBarrier', 'chosenAllyUnit', 1), fx('heal', 'myLeader', 2)], tags: ['놀이'], flavor: '터지기 전까지는 무적.' },
  // ── 그림자
  { id: 'alley_cat', name: '골목 길고양이', emoji: '🐈‍⬛', cat: 'beast', el: 'shadow', cost: 1, agg: 0.67, tags: ['고양이', '도시'], flavor: '담장 위가 내 영역.' },
  { id: 'owl', name: '밤하늘 부엉이', emoji: '🦉', cat: 'beast', el: 'shadow', cost: 2, kw: ['stealth'], agg: 0.7, tags: ['새', '밤'], flavor: '보고 있다. 늘.' },
  { id: 'bat', name: '지하철 박쥐', emoji: '🦇', cat: 'beast', el: 'shadow', cost: 2, kw: ['lifesteal'], agg: 0.6, tags: ['도시', '밤'], flavor: '막차 시간을 안다.' },
  { id: 'magician', name: '골목의 마술사', emoji: '🎩', cat: 'character', el: 'shadow', cost: 4, kw: ['stealth'], fx: [death(fx('damage', 'randomEnemyUnit', 3))], agg: 0.6, tags: ['사람', '도시'], flavor: '사라지는 건 비둘기만이 아니다.' },
  { id: 'crow', name: '전깃줄 까마귀', emoji: '🐦‍⬛', cat: 'beast', el: 'shadow', cost: 3, kw: ['rush'], fx: [death(fx('damage', 'randomEnemy', 2))], agg: 0.6, tags: ['새', '도시'], flavor: '반짝이는 건 다 내 거.' },
  { id: 'curtain', name: '밤의 장막', emoji: '🎭', cat: 'spell', el: 'shadow', cost: 4, fx: [fx('destroy', 'chosenEnemyUnit', 1), fx('heal', 'myLeader', 2)], tags: ['밤'], flavor: '막이 내리면 끝이다.' },
  { id: 'blackout', name: '정전', emoji: '🌑', cat: 'spell', el: 'shadow', cost: 2, fx: [fx('damage', 'chosenEnemyUnit', 3), fx('heal', 'myLeader', 1)], tags: ['밤', '도시'], flavor: '누가 스위치를 내렸지?' },
  // ── 강철
  { id: 'mailbox', name: '철제 우체통 골렘', emoji: '📮', cat: 'beast', el: 'steel', cost: 4, kw: ['guard'], agg: 0.375, tags: ['도시', '기계'], flavor: '편지는 반드시 지킨다.' },
  { id: 'robot_vac', name: '로봇 청소기', emoji: '🤖', cat: 'beast', el: 'steel', cost: 2, kw: ['barrier'], agg: 0.5, tags: ['기계', '집'], flavor: '오늘도 양말을 먹었다.' },
  { id: 'smith', name: '대장간 장인', emoji: '⚒️', cat: 'character', el: 'steel', cost: 3, fx: [fx('armor', 'myLeader', 3)], agg: 0.5, tags: ['사람', '기계'], flavor: '쇠는 달궈졌을 때 친다.' },
  { id: 'excavator', name: '공사장 굴착기', emoji: '🚜', cat: 'beast', el: 'steel', cost: 6, kw: ['guard', 'barrier'], agg: 0.4, tags: ['기계', '도시'], flavor: '안전제일.' },
  { id: 'bike', name: '출근길 자전거', emoji: '🚲', cat: 'beast', el: 'steel', cost: 3, kw: ['charge'], agg: 0.5, tags: ['도시', '탈것'], flavor: '지각은 없다.' },
  { id: 'camera', name: '오래된 필름 카메라', emoji: '📷', cat: 'equipment', el: 'steel', cost: 3, kw: ['ranged'], agg: 0.5, tags: ['기계', '추억'], flavor: '찰칵, 그 순간이 남는다.' },
  { id: 'helmet', name: '공사장 안전모', emoji: '⛑️', cat: 'equipment', el: 'steel', cost: 2, kw: ['guard'], agg: 0.2, tags: ['도시'], flavor: '머리 조심.' },
  { id: 'scrap', name: '고철 더미', emoji: '🔩', cat: 'spell', el: 'steel', cost: 2, fx: [fx('armor', 'myLeader', 3), fx('draw', 'none', 1)], tags: ['기계'], flavor: '쓸모없는 건 없다.' },
  // ── 무색
  { id: 'paper_plane', name: '종이비행기', emoji: '✈️', cat: 'beast', el: 'neutral', cost: 2, kw: ['rush'], agg: 0.6, tags: ['놀이'], flavor: '멀리 날아라.' },
  { id: 'snowman', name: '눈사람', emoji: '⛄', cat: 'beast', el: 'neutral', cost: 2, kw: ['guard'], agg: 0.25, tags: ['겨울'], flavor: '봄이 오기 전까지.' },
  { id: 'sketch', name: '연필 스케치 기사', emoji: '✏️', cat: 'character', el: 'neutral', cost: 3, kw: ['barrier'], agg: 0.5, tags: ['사람', '그림'], flavor: '지우개만 조심하면 된다.' },
  { id: 'clay', name: '찰흙 골렘', emoji: '🗿', cat: 'beast', el: 'neutral', cost: 4, agg: 0.45, tags: ['그림', '놀이'], flavor: '아이가 빚은 첫 작품.' },
  { id: 'statue', name: '광장 동상', emoji: '🗽', cat: 'beast', el: 'neutral', cost: 5, kw: ['guard'], agg: 0.35, tags: ['도시'], flavor: '비둘기의 휴식처.' },
  { id: 'sword', name: '낙서가 목검', emoji: '🗡️', cat: 'equipment', el: 'neutral', cost: 2, kw: ['barrier'], agg: 0.67, tags: ['장난감'], flavor: '최강의 전설의 검(자칭).' },
  { id: 'notebook', name: '스프링 노트', emoji: '📒', cat: 'spell', el: 'neutral', cost: 2, fx: [fx('draw', 'none', 2), fx('heal', 'myLeader', 2)], tags: ['그림'], flavor: '다음 장엔 뭘 그릴까.' },
  { id: 'polaroid', name: '즉석 사진', emoji: '🖼️', cat: 'spell', el: 'neutral', cost: 1, fx: [fx('draw', 'none', 1), fx('armor', 'myLeader', 1)], tags: ['추억'], flavor: '흔들어도 소용없다.' },
  { id: 'gloves', name: '권투 글러브', emoji: '🥊', cat: 'equipment', el: 'fire', cost: 1, agg: 0.67, tags: ['운동'], flavor: '원투!' },
  { id: 'scarf', name: '털목도리', emoji: '🧣', cat: 'equipment', el: 'water', cost: 1, agg: 0.0, tags: ['겨울'], flavor: '엄마가 떠 준 것.' },
  { id: 'pack_wolves', name: '들개 무리', emoji: '🐺', cat: 'beast', el: 'shadow', cost: 4, fx: [ally('동물', fx('buff', 'allyTagUnits', 1, { amount2: 0, tag: '동물' }))], agg: 0.6, tags: ['동물', '밤'], flavor: '하나가 울면 모두 운다.', rarity: 'epic' },
  { id: 'cat_mom', name: '고양이 엄마', emoji: '😺', cat: 'beast', el: 'forest', cost: 3, fx: [ally('고양이', fx('heal', 'myLeader', 4))], agg: 0.4, tags: ['고양이', '집'], flavor: '새끼들 밥은 먼저.', rarity: 'epic' },

  // ───────── 확장 샘플(2차)
  // 화염
  { id: 'ramen', name: '야식 라멘', emoji: '🍜', cat: 'spell', el: 'fire', cost: 1, fx: [fx('heal', 'myLeader', 2), fx('damage', 'enemyLeader', 2)], tags: ['음식', '밤'], flavor: '자정의 유혹.' },
  { id: 'tteokbokki', name: '떡볶이 정령', emoji: '🥘', cat: 'beast', el: 'fire', cost: 3, fx: [ally('음식', fx('damage', 'randomEnemy', 3))], agg: 0.55, tags: ['음식'], flavor: '맵고 달고 쫄깃하다.', rarity: 'epic' },
  { id: 'phoenix', name: '불사조 연', emoji: '🦅', cat: 'beast', el: 'fire', cost: 7, kw: ['charge'], fx: [death(fx('damage', 'randomEnemy', 3))], agg: 0.6, tags: ['새', '하늘'], flavor: '줄이 끊겨도 다시 난다.', rarity: 'legendary' },
  { id: 'tiger', name: '민화 속 호랑이', emoji: '🐅', cat: 'beast', el: 'fire', cost: 4, kw: ['rush'], agg: 0.6, tags: ['동물', '그림'], flavor: '담배는 끊었다고 한다.' },
  { id: 'grill', name: '바비큐 집게', emoji: '🍖', cat: 'equipment', el: 'fire', cost: 2, agg: 0.8, tags: ['음식'], flavor: '고기는 내가 굽는다.' },
  { id: 'volcano', name: '화산 폭발', emoji: '🌋', cat: 'spell', el: 'fire', cost: 6, fx: [fx('damage', 'allEnemyUnits', 3), fx('damage', 'enemyLeader', 4)], tags: ['산'], flavor: '산이 화를 냈다.' },
  { id: 'sparkler', name: '불꽃막대 소녀', emoji: '🎇', cat: 'character', el: 'fire', cost: 2, fx: [fx('damage', 'randomEnemy', 1)], agg: 0.6, tags: ['사람', '축제'], flavor: '이름을 공중에 쓴다.' },
  { id: 'dragon_fruit', name: '용과 기사', emoji: '🐲', cat: 'character', el: 'fire', cost: 5, kw: ['rush'], fx: [fx('damage', 'chosenEnemyUnit', 2)], agg: 0.6, tags: ['사람', '음식'], flavor: '겉은 사납고 속은 달다.' },
  // 해류
  { id: 'penguin', name: '펭귄 행진', emoji: '🐧', cat: 'beast', el: 'water', cost: 3, fx: [fx('summon', 'none', 1, { amount2: 1, amount3: 1 })], agg: 0.4, tags: ['새', '바다'], flavor: '뒤뚱뒤뚱, 줄은 안 맞는다.' },
  { id: 'jelly', name: '수족관 해파리', emoji: '🪼', cat: 'beast', el: 'water', cost: 2, kw: ['stealth'], agg: 0.6, tags: ['바다'], flavor: '보이지 않아도 따끔하다.' },
  { id: 'octopus', name: '문어 선장', emoji: '🐙', cat: 'character', el: 'water', cost: 5, kw: ['ranged'], fx: [fx('freeze', 'chosenEnemyUnit', 1)], agg: 0.5, tags: ['바다', '사람'], flavor: '팔이 여덟이라 키도 여덟 개.' },
  { id: 'diver', name: '심해 잠수부', emoji: '🤿', cat: 'character', el: 'water', cost: 4, fx: [fx('draw', 'none', 1)], agg: 0.45, tags: ['사람', '바다'], flavor: '아래로, 더 아래로.' },
  { id: 'dolphin', name: '물보라 돌고래', emoji: '🐬', cat: 'beast', el: 'water', cost: 3, fx: [ally('바다', fx('draw', 'none', 1))], agg: 0.55, tags: ['바다', '동물'], flavor: '친구가 있으면 더 높이 뛴다.', rarity: 'epic' },
  { id: 'rainbow', name: '비 갠 뒤 무지개', emoji: '🌈', cat: 'spell', el: 'water', cost: 3, fx: [fx('draw', 'none', 2), fx('heal', 'myLeader', 6)], tags: ['하늘', '비'], flavor: '우산을 접을 시간.' },
  { id: 'blizzard', name: '눈보라', emoji: '❄️', cat: 'spell', el: 'water', cost: 5, fx: [fx('freeze', 'allEnemyUnits', 1), fx('damage', 'allEnemyUnits', 2), fx('heal', 'myLeader', 2)], tags: ['겨울'], flavor: '창밖이 하얗게 지워졌다.' },
  { id: 'clear_umbrella', name: '투명 우산', emoji: '🌂', cat: 'equipment', el: 'water', cost: 2, kw: ['barrier'], agg: 0.3, tags: ['비'], flavor: '비도 보이고 하늘도 보인다.' },
  { id: 'crab', name: '갯벌 꽃게', emoji: '🦀', cat: 'beast', el: 'water', cost: 1, kw: ['guard'], agg: 0.5, tags: ['바다', '동물'], flavor: '옆으로 걸어도 길은 안다.' },
  // 숲
  { id: 'hamster', name: '해바라기씨 햄스터', emoji: '🐹', cat: 'beast', el: 'forest', cost: 1, agg: 0.5, tags: ['동물', '집'], flavor: '볼이 빵빵할수록 행복하다.' },
  { id: 'rabbit', name: '토끼 가족', emoji: '🐇', cat: 'beast', el: 'forest', cost: 2, fx: [fx('summon', 'none', 1, { amount2: 1, amount3: 1 })], agg: 0.5, tags: ['동물'], flavor: '세어 볼 때마다 늘어난다.' },
  { id: 'mushroom', name: '숲속 독버섯', emoji: '🍄', cat: 'beast', el: 'forest', cost: 2, fx: [death(fx('damage', 'randomEnemy', 2))], agg: 0.5, tags: ['식물', '숲'], flavor: '예쁜 건 먹지 마세요.' },
  { id: 'cactus', name: '창가 선인장', emoji: '🌵', cat: 'beast', el: 'forest', cost: 3, kw: ['guard'], agg: 0.45, tags: ['식물', '집'], flavor: '물은 한 달에 한 번.' },
  { id: 'farmer', name: '할아버지 농부', emoji: '👨‍🌾', cat: 'character', el: 'forest', cost: 4, fx: [fx('buff', 'allAllyUnits', 0, { amount2: 1 })], agg: 0.5, tags: ['사람', '식물'], flavor: '올해 농사는 풍년이다.' },
  { id: 'weekend_farm', name: '주말 농장', emoji: '🥕', cat: 'spell', el: 'forest', cost: 4, fx: [fx('summon', 'none', 3, { amount2: 1, amount3: 1 }), fx('heal', 'myLeader', 3)], tags: ['식물', '음식'], flavor: '심은 대로 거둔다.' },
  { id: 'watering_can', name: '물뿌리개', emoji: '🪴', cat: 'equipment', el: 'forest', cost: 1, agg: 0.3, tags: ['식물'], flavor: '쑥쑥 자라라.' },
  { id: 'elder_tree', name: '할머니 느티나무', emoji: '🌳', cat: 'beast', el: 'forest', cost: 8, kw: ['guard', 'growth'], fx: [ally('식물', fx('buff', 'allyTagUnits', 1, { amount2: 1, tag: '식물' }))], agg: 0.4, tags: ['식물', '마을'], flavor: '마을의 모든 이야기를 들었다.', rarity: 'legendary' },
  { id: 'hedgehog', name: '고슴도치', emoji: '🦔', cat: 'beast', el: 'forest', cost: 2, kw: ['barrier'], agg: 0.5, tags: ['동물', '숲'], flavor: '안아 주고 싶지만 아프다.' },
  // 광휘
  { id: 'baby_angel', name: '날개 단 아기', emoji: '👼', cat: 'character', el: 'light', cost: 2, fx: [fx('heal', 'myLeader', 2)], agg: 0.4, tags: ['사람'], flavor: '돌잔치 사진에서 왔다.' },
  { id: 'unicorn', name: '회전목마 유니콘', emoji: '🦄', cat: 'beast', el: 'light', cost: 5, kw: ['barrier', 'lifesteal'], agg: 0.55, tags: ['놀이', '동물'], flavor: '음악이 멈추면 달린다.', rarity: 'epic' },
  { id: 'swan', name: '호수의 백조', emoji: '🦢', cat: 'beast', el: 'light', cost: 3, kw: ['barrier'], agg: 0.5, tags: ['새', '바다'], flavor: '물 밑에서는 열심히 젓는다.' },
  { id: 'candle', name: '생일 촛불', emoji: '🕯️', cat: 'spell', el: 'light', cost: 1, fx: [fx('heal', 'myLeader', 4), fx('armor', 'myLeader', 1)], tags: ['축제'], flavor: '소원은 비밀.' },
  { id: 'grandma', name: '아침 산책 할머니', emoji: '👵', cat: 'character', el: 'light', cost: 4, fx: [fx('grantBarrier', 'allAllyUnits', 1)], agg: 0.4, tags: ['사람', '마을'], flavor: '모두에게 인사하는 사람.', rarity: 'epic' },
  { id: 'halo', name: '머리 위 후광', emoji: '💫', cat: 'equipment', el: 'light', cost: 3, kw: ['barrier'], agg: 0.5, tags: ['하늘'], flavor: '사진 보정이 아니다.' },
  { id: 'cat_angel', name: '천사 고양이', emoji: '😇', cat: 'beast', el: 'light', cost: 2, fx: [ally('고양이', fx('heal', 'myLeader', 4))], agg: 0.5, tags: ['고양이', '집'], flavor: '창가 햇살이 머무는 자리.', rarity: 'epic' },
  { id: 'lantern', name: '풍등', emoji: '🏮', cat: 'spell', el: 'light', cost: 2, fx: [fx('buff', 'allAllyUnits', 0, { amount2: 1 }), fx('heal', 'myLeader', 5)], tags: ['축제', '밤'], flavor: '소원을 싣고 날아간다.' },
  // 그림자
  { id: 'ghost', name: '폐교 유령', emoji: '👻', cat: 'beast', el: 'shadow', cost: 3, kw: ['stealth'], fx: [death(fx('damage', 'randomEnemy', 2))], agg: 0.6, tags: ['밤'], flavor: '출석은 매일 한다.' },
  { id: 'spider', name: '처마 밑 거미', emoji: '🕷️', cat: 'beast', el: 'shadow', cost: 2, kw: ['stealth'], agg: 0.7, tags: ['동물', '집'], flavor: '아침이면 이슬이 걸린다.' },
  { id: 'vampire', name: '밤의 백작', emoji: '🧛', cat: 'character', el: 'shadow', cost: 6, kw: ['lifesteal'], fx: [fx('damage', 'chosenEnemyUnit', 3)], agg: 0.6, tags: ['사람', '밤'], flavor: '토마토 주스만 마신다.', rarity: 'epic' },
  { id: 'cat_gang', name: '검은 고양이 패거리', emoji: '😼', cat: 'beast', el: 'shadow', cost: 3, fx: [ally('고양이', fx('buff', 'allyTagUnits', 1, { amount2: 0, tag: '고양이' }))], agg: 0.6, tags: ['고양이', '도시'], flavor: '골목은 우리 구역.', rarity: 'epic' },
  { id: 'nightmare', name: '악몽', emoji: '😱', cat: 'spell', el: 'shadow', cost: 3, fx: [fx('damage', 'randomEnemyUnit', 3), fx('heal', 'myLeader', 4), fx('damage', 'enemyLeader', 2)], tags: ['밤'], flavor: '다시 잠들 수 없다.' },
  { id: 'eclipse', name: '일식', emoji: '🌘', cat: 'spell', el: 'shadow', cost: 7, fx: [fx('destroy', 'chosenEnemyUnit', 1), fx('damage', 'enemyLeader', 4), fx('heal', 'myLeader', 6)], tags: ['하늘'], flavor: '낮에 밤이 왔다.' },
  { id: 'black_cloak', name: '검은 망토', emoji: '🥷', cat: 'equipment', el: 'shadow', cost: 2, kw: ['stealth'], agg: 0.7, tags: ['밤'], flavor: '입으면 아무도 못 본다(주장).' },
  { id: 'raccoon', name: '쓰레기통 너구리', emoji: '🦝', cat: 'beast', el: 'shadow', cost: 2, kw: ['rush'], agg: 0.7, tags: ['동물', '도시'], flavor: '오늘 밤 메뉴는 뭘까.' },
  // 강철
  { id: 'drone', name: '택배 드론', emoji: '🛸', cat: 'beast', el: 'steel', cost: 2, kw: ['ranged'], agg: 0.5, tags: ['기계', '하늘'], flavor: '문 앞에 두고 갑니다.' },
  { id: 'subway', name: '막차 지하철', emoji: '🚇', cat: 'beast', el: 'steel', cost: 5, kw: ['charge', 'guard'], agg: 0.5, tags: ['도시', '탈것'], flavor: '문 닫습니다.' },
  { id: 'robot_dog', name: '로봇 강아지', emoji: '🐕‍🦺', cat: 'beast', el: 'steel', cost: 3, fx: [ally('기계', fx('armor', 'myLeader', 3))], agg: 0.5, tags: ['기계', '강아지'], flavor: '배터리가 닳으면 꼬리를 덜 흔든다.', rarity: 'epic' },
  { id: 'mechanic', name: '자전거 수리공', emoji: '🧑‍🔧', cat: 'character', el: 'steel', cost: 2, fx: [fx('buff', 'chosenAllyUnit', 1, { amount2: 1 })], agg: 0.5, tags: ['사람', '기계'], flavor: '체인에 기름칠은 기본.' },
  { id: 'crane', name: '타워 크레인', emoji: '🏗️', cat: 'beast', el: 'steel', cost: 7, kw: ['guard'], fx: [fx('armor', 'myLeader', 4)], agg: 0.45, tags: ['기계', '도시'], flavor: '도시는 위에서 자란다.' },
  { id: 'wrench', name: '몽키 스패너', emoji: '🔧', cat: 'equipment', el: 'steel', cost: 1, agg: 0.6, tags: ['기계'], flavor: '안 맞으면 큰 걸로.' },
  { id: 'iron_wall', name: '철벽 수비', emoji: '🛡️', cat: 'spell', el: 'steel', cost: 3, fx: [fx('armor', 'myLeader', 5), fx('grantBarrier', 'chosenAllyUnit', 1)], tags: ['도시'], flavor: '한 골도 안 준다.' },
  { id: 'vending', name: '자판기 골렘', emoji: '🥫', cat: 'beast', el: 'steel', cost: 4, fx: [fx('draw', 'none', 1)], agg: 0.45, tags: ['기계', '도시'], flavor: '동전을 넣으면 뭔가 나온다.' },
  // 무색
  { id: 'paper_crane', name: '종이학', emoji: '🕊️', cat: 'beast', el: 'neutral', cost: 1, kw: ['barrier'], agg: 0.5, tags: ['놀이', '새'], flavor: '천 마리 접으면 소원이 이뤄진다.' },
  { id: 'teddy', name: '낡은 곰인형', emoji: '🧸', cat: 'beast', el: 'neutral', cost: 3, kw: ['guard'], agg: 0.35, tags: ['장난감', '집'], flavor: '한쪽 눈은 단추다.' },
  { id: 'brick_robot', name: '블록 로봇', emoji: '🧱', cat: 'beast', el: 'neutral', cost: 4, fx: [death(fx('summon', 'none', 2, { amount2: 1, amount3: 1 }))], agg: 0.5, tags: ['장난감', '기계'], flavor: '부서지면 둘이 된다.' },
  { id: 'doodle', name: '공책 낙서 괴물', emoji: '👾', cat: 'beast', el: 'neutral', cost: 2, agg: 0.6, tags: ['그림'], flavor: '수업 시간에 태어났다.' },
  { id: 'eraser', name: '지우개', emoji: '🧽', cat: 'spell', el: 'neutral', cost: 3, fx: [fx('bounce', 'chosenEnemyUnit', 1), fx('draw', 'none', 1), fx('heal', 'myLeader', 5)], tags: ['그림'], flavor: '없던 일로 하자.' },
  { id: 'coin', name: '동전 던지기', emoji: '🪙', cat: 'spell', el: 'neutral', cost: 1, fx: [fx('gainEther', 'none', 1), fx('heal', 'myLeader', 3)], tags: ['놀이'], flavor: '앞면이면 내 턴.' },
  { id: 'kid_artist', name: '꼬마 화가', emoji: '🧑‍🎨', cat: 'character', el: 'neutral', cost: 3, fx: [fx('draw', 'none', 1)], agg: 0.45, tags: ['사람', '그림'], flavor: '벽도 도화지다.' },
  { id: 'umbrella_stand', name: '우산꽂이 기사', emoji: '🗡️', cat: 'character', el: 'neutral', cost: 5, kw: ['guard'], fx: [fx('armor', 'myLeader', 3)], agg: 0.45, tags: ['사람', '집'], flavor: '현관은 내가 지킨다.' },
];

export const SAMPLE_CARDS: Card[] = SPECS.map((x) => make(x));

export const DAWN_STONE: Card = {
  id: 'token_dawnstone',
  name: '여명석',
  category: 'spell',
  element: 'neutral',
  cost: 0,
  attack: 0,
  health: 0,
  rarity: 'common',
  keywords: [],
  effects: [fx('gainEther', 'none', 1)],
  tags: [],
  flavor: '후공에게 주는 작은 빛.',
  source: 'token',
  emoji: '💎',
};

const L = (id: string, name: string, el: Element, emoji: string, skillName: string, skill: Effect): LeaderDef => ({
  id: `leader_${id}`,
  name,
  element: el,
  emoji,
  skillName,
  skill,
});

export const SAMPLE_LEADERS: LeaderDef[] = [
  L('cook', '불꽃을 모으는 요리사', 'fire', '🧑‍🍳', '불맛 한 스푼', fx('damage', 'randomEnemy', 2)),
  L('photographer', '파도를 찍는 사진사', 'water', '📸', '셔터 프리즈', fx('freeze', 'chosenEnemyUnit', 1)),
  L('gardener', '햇살 정원사', 'forest', '👩‍🌾', '새싹 심기', fx('summon', 'none', 1, { amount2: 1, amount3: 1 })),
  L('nurse', '새벽의 간호사', 'light', '👩‍⚕️', '응급 처치', fx('heal', 'myLeader', 4)),
  L('magician', '골목의 마술사', 'shadow', '🎩', '사라지는 손수건', fx('debuff', 'chosenEnemyUnit', 2)),
  L('smith', '대장간 장인', 'steel', '⚒️', '단조 갑옷', fx('armor', 'myLeader', 2)),
];

/** 리더 스킬 후보(속성별 3개). 사용자 이미지로 리더를 만들 때 고릅니다. 가치 2~2.5 고정 */
export const LEADER_SKILL_OPTIONS: Record<Element, { name: string; skill: Effect }[]> = {
  fire: [
    { name: '불맛 한 스푼', skill: fx('damage', 'randomEnemy', 2) },
    { name: '불티', skill: fx('damage', 'chosenEnemyUnit', 1) },
    { name: '열기', skill: fx('buff', 'chosenAllyUnit', 2, { amount2: 0 }) },
  ],
  water: [
    { name: '셔터 프리즈', skill: fx('freeze', 'chosenEnemyUnit', 1) },
    { name: '파도 소리', skill: fx('heal', 'myLeader', 4) },
    { name: '물보라', skill: fx('damage', 'randomEnemyUnit', 2) },
  ],
  forest: [
    { name: '새싹 심기', skill: fx('summon', 'none', 1, { amount2: 1, amount3: 1 }) },
    { name: '거름 주기', skill: fx('buff', 'chosenAllyUnit', 1, { amount2: 1 }) },
    { name: '숲의 숨', skill: fx('heal', 'myLeader', 4) },
  ],
  light: [
    { name: '응급 처치', skill: fx('heal', 'myLeader', 4) },
    { name: '빛의 막', skill: fx('grantBarrier', 'chosenAllyUnit', 1) },
    { name: '격려', skill: fx('buff', 'chosenAllyUnit', 0, { amount2: 2 }) },
  ],
  shadow: [
    { name: '사라지는 손수건', skill: fx('debuff', 'chosenEnemyUnit', 2) },
    { name: '그림자 바늘', skill: fx('damage', 'randomEnemy', 2) },
    { name: '밤의 갈증', skill: fx('damage', 'enemyLeader', 2) },
  ],
  steel: [
    { name: '단조 갑옷', skill: fx('armor', 'myLeader', 2) },
    { name: '담금질', skill: fx('buff', 'chosenAllyUnit', 1, { amount2: 1 }) },
    { name: '나사 조이기', skill: fx('grantBarrier', 'chosenAllyUnit', 1) },
  ],
  neutral: [
    { name: '정리 정돈', skill: fx('armor', 'myLeader', 2) },
    { name: '한숨 돌리기', skill: fx('heal', 'myLeader', 4) },
    { name: '연필 찌르기', skill: fx('damage', 'randomEnemy', 2) },
  ],
};
