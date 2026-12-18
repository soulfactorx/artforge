// SPDX-License-Identifier: AGPL-3.0-or-later
// 샘플 캐릭터 24명. 모두 같은 예산 규칙으로 스탯을 정합니다. 태그가 같은 캐릭터끼리는 인연이 생깁니다.
import { makeHero } from './hero';
import type { Element, Hero, Role, SkillId } from './types';

type Spec = [id: string, name: string, emoji: string, role: Role, element: Element, skill: SkillId, w: [hp: number, pow: number, spd: number], tags: string[], flavor: string];

const BG: Record<Element, string> = {
  fire: 'linear-gradient(160deg,#5a1d14,#c2452d)',
  water: 'linear-gradient(160deg,#10284a,#2f6fbf)',
  forest: 'linear-gradient(160deg,#123a1c,#3b8f4c)',
  light: 'linear-gradient(160deg,#4d3c10,#d1a93a)',
  shadow: 'linear-gradient(160deg,#1c1030,#5f3a99)',
  steel: 'linear-gradient(160deg,#20252c,#6b7686)',
  neutral: 'linear-gradient(160deg,#26262a,#6d6d73)',
};

const SPECS: Spec[] = [
  ['ember-fox', '불꼬리 여우', '🦊', 'striker', 'fire', 'double', [1, 3, 4], ['축제'], '꼬리를 흔들 때마다 불씨가 튄다'],
  ['chili', '매운 고추 전사', '🌶️', 'striker', 'fire', 'smite', [1, 5, 1], ['시장'], '한 입 베어 물면 눈물이 난다'],
  ['firework', '불꽃놀이 소녀', '🎆', 'tactician', 'fire', 'sweep', [2, 2, 3], ['축제'], '밤하늘이 그녀의 도화지'],
  ['chef', '불판 요리사', '🧑‍🍳', 'guardian', 'fire', 'firstaid', [4, 2, 1], ['시장'], '배고픈 동료는 두고 보지 않는다'],
  ['diver', '심해 잠수부', '🤿', 'guardian', 'water', 'taunt', [5, 1, 1], ['바다'], '깊은 곳의 압력에도 끄떡없다'],
  ['whale', '푸른 고래', '🐋', 'guardian', 'water', 'reflect', [5, 2, 0.5], ['바다'], '거대한 몸이 파도를 되돌린다'],
  ['surfer', '파도 타는 아이', '🏄', 'striker', 'water', 'pierce', [1, 2, 5], ['바다', '여름'], '가장 높은 파도만 노린다'],
  ['rain', '비 오는 날 우산', '☔', 'tactician', 'water', 'bind', [3, 1, 3], ['도시'], '비가 그칠 때까지 아무도 못 간다'],
  ['sprout', '새싹 정령', '🌱', 'tactician', 'forest', 'revive', [3, 1, 3], ['숲', '봄'], '쓰러진 자리에서 다시 돋아난다'],
  ['bear', '숲의 곰', '🐻', 'guardian', 'forest', 'smite', [4, 3, 0.5], ['숲'], '겨울잠을 깨우면 큰일 난다'],
  ['deer', '이슬 사슴', '🦌', 'striker', 'forest', 'push', [2, 2, 4], ['숲', '봄'], '뿔 끝에 아침 이슬이 맺힌다'],
  ['gardener', '꽃밭 정원사', '👩‍🌾', 'tactician', 'forest', 'cheer', [3, 1, 2], ['봄', '시장'], '오늘도 모두에게 꽃 한 송이'],
  ['nurse', '새벽 간호사', '👩‍⚕️', 'guardian', 'light', 'firstaid', [4, 2, 1], ['도시'], '야간 근무는 내가 맡을게'],
  ['angel', '아기 천사', '👼', 'tactician', 'light', 'cheer', [4, 1, 2], ['축제'], '날개는 작아도 응원은 크다'],
  ['sunflower', '해바라기 기사', '🌻', 'striker', 'light', 'pierce', [2, 3, 2], ['여름', '봄'], '해가 뜨는 쪽으로 돌격'],
  ['lantern', '등불 순례자', '🏮', 'tactician', 'light', 'steal', [3, 2, 2], ['축제', '밤'], '빛을 빌려 가면 꼭 갚는다'],
  ['owl', '밤 올빼미', '🦉', 'tactician', 'shadow', 'bind', [2, 2, 3], ['밤', '숲'], '보고 있다, 전부'],
  ['cat', '골목 검은 고양이', '🐈‍⬛', 'striker', 'shadow', 'double', [1, 3, 4], ['밤', '도시'], '발소리 없이 다가온다'],
  ['ghost', '장난꾸러기 유령', '👻', 'tactician', 'shadow', 'push', [3, 1, 4], ['밤'], '깜짝 놀랐지?'],
  ['bat', '달빛 박쥐', '🦇', 'striker', 'shadow', 'steal', [1, 3, 3], ['밤'], '달이 뜨면 사냥 시간'],
  ['robot', '고철 로봇', '🤖', 'guardian', 'steel', 'taunt', [5, 2, 0.5], ['도시'], '녹슬어도 동료는 지킨다'],
  ['knight', '연필 스케치 기사', '✏️', 'guardian', 'steel', 'reflect', [4, 2, 1], ['학교'], '지우개 한 번이면 새 갑옷'],
  ['painter', '꼬마 화가', '🧑‍🎨', 'tactician', 'neutral', 'revive', [3, 1, 2], ['학교', '축제'], '다시 그리면 되지'],
  ['traveler', '배낭 여행자', '🎒', 'striker', 'neutral', 'sweep', [2, 3, 2], ['여름', '도시'], '지도에 없는 길이 좋아'],
];

export const SAMPLE_HEROES: Hero[] = SPECS.map(([id, name, emoji, role, element, skill, w, tags, flavor]) =>
  makeHero({ id: `s_${id}`, name, art: { kind: 'emoji', emoji, bg: BG[element] }, role, element, skill, weights: { hp: w[0], pow: w[1], spd: w[2] }, tags, flavor, source: 'sample' }),
);

export const ELEMENT_BG = BG;
