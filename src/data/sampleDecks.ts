// 미리 만든 샘플 덱. 핵심 카드를 정해 두고 나머지는 같은 시드의 자동 완성으로 채우므로 항상 같은 덱이 됩니다.
import { autoComplete } from '../engine/deck';
import type { Card, Deck, Element } from '../engine/types';
import { BUILTIN_PRESETS } from './presets';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from './samples';

export interface SampleDeck extends Deck {
  description: string;
}

interface Spec {
  id: string;
  name: string;
  description: string;
  leader: string;
  secondary: Element | null;
  preset: string;
  core: [string, number][];
}

const SPECS: Spec[] = [
  {
    id: 'fire_rush', name: '불꽃 속공', description: '싼 유닛과 직접 피해로 상대 리더를 빠르게 몰아붙입니다.', leader: 'cook', secondary: 'shadow', preset: 'standard',
    core: [['chili', 2], ['fox', 2], ['sparkler', 2], ['tiger', 2], ['lightning', 2], ['spark', 2], ['ramen', 2], ['bonfire', 2], ['raccoon', 2], ['bat', 2]],
  },
  {
    id: 'ocean', name: '바다 여행', description: '빙결과 되돌리기로 시간을 벌고, 고래와 거북이로 버팁니다. [바다] 동료 시너지.', leader: 'photographer', secondary: 'light', preset: 'standard',
    core: [['crab', 2], ['otter', 2], ['gulls', 2], ['dolphin', 2], ['jelly', 2], ['turtle', 2], ['whale', 1], ['octopus', 2], ['swan', 2], ['shower', 2], ['tide', 2], ['rainbow', 2], ['diver', 2]],
  },
  {
    id: 'forest_growth', name: '숲의 성장', description: '토큰을 깔고 성장시켜 보드를 장악합니다. [식물] 동료 시너지.', leader: 'gardener', secondary: 'light', preset: 'standard',
    core: [['sprout', 2], ['hamster', 2], ['rabbit', 2], ['hedgehog', 2], ['deer', 2], ['cactus', 2], ['farmer', 2], ['kimbap', 2], ['weekend_farm', 2], ['elder_tree', 1], ['gardener_oak', 2], ['bear', 2], ['lantern', 2]],
  },
  {
    id: 'light_guard', name: '빛의 수호', description: '방벽과 회복으로 오래 버티며 큰 수호 유닛으로 마무리합니다.', leader: 'nurse', secondary: 'steel', preset: 'standard',
    core: [['bubble', 2], ['candle', 2], ['sunflower', 2], ['baby_angel', 2], ['swan', 2], ['nurse', 2], ['angel_dog', 2], ['grandma', 2], ['unicorn', 2], ['lighthouse', 1], ['iron_wall', 2], ['halo', 2], ['dawn', 2]],
  },
  {
    id: 'shadow_night', name: '밤의 그림자', description: '위장과 잔향 피해로 상대 보드를 갉아먹고 일식으로 끝냅니다.', leader: 'magician', secondary: 'fire', preset: 'standard',
    core: [['raccoon', 2], ['spider', 2], ['owl', 2], ['bat', 2], ['ghost', 2], ['crow', 2], ['magician', 2], ['blackout', 2], ['nightmare', 2], ['curtain', 2], ['vampire', 2], ['eclipse', 1], ['black_cloak', 2]],
  },
  {
    id: 'steel_fort', name: '강철 요새', description: '방어도와 수호로 단단하게 버티는 컨트롤 덱. [기계] 동료 시너지.', leader: 'smith', secondary: 'neutral', preset: 'standard',
    core: [['wrench', 2], ['robot_vac', 2], ['drone', 2], ['mechanic', 2], ['robot_dog', 2], ['smith', 2], ['mailbox', 2], ['vending', 2], ['subway', 2], ['excavator', 2], ['crane', 1], ['scrap', 2], ['iron_wall', 2], ['helmet', 2]],
  },
  {
    id: 'toy_box', name: '장난감 상자', description: '무색 카드만으로 만든 덱. 어느 리더에도 붙일 수 있는 범용 카드 모음입니다.', leader: 'smith', secondary: null, preset: 'standard',
    core: [['teddy', 2], ['brick_robot', 2], ['paper_crane', 2], ['paper_plane', 2], ['sword', 2], ['doodle', 2], ['clay', 2], ['kid_artist', 2], ['sketch', 2], ['coin', 2], ['eraser', 2], ['notebook', 2], ['polaroid', 2], ['snowman', 2], ['statue', 2]],
  },
  {
    id: 'cat_album', name: '집사의 고양이 앨범', description: '속성 상관없이 고양이 사진만 모은 앨범 덱. 동료 효과가 2배로 터집니다.', leader: 'magician', secondary: 'forest', preset: 'album',
    core: [['alley_cat', 2], ['cat_gang', 2], ['cheese_cat', 2], ['cat_mom', 2], ['cat_angel', 2], ['spider', 2], ['raccoon', 2]],
  },
  {
    id: 'midnight_snack', name: '야식 파티', description: '[음식] 태그를 모은 앨범 덱. 떡볶이 정령과 함께 먹으면 더 맵습니다.', leader: 'cook', secondary: 'forest', preset: 'album',
    core: [['ramen', 2], ['tteokbokki', 2], ['kimbap', 2], ['chili', 2], ['grill', 2], ['bear', 2], ['chef', 2], ['dragon_fruit', 2], ['weekend_farm', 2]],
  },
  {
    id: 'magic_school', name: '마법 학교 우등생', description: '유닛 10장 이하, 싸진 마법을 연달아 쓰는 콤보 덱.', leader: 'photographer', secondary: 'fire', preset: 'magicSchool',
    core: [['shower', 2], ['tide', 2], ['letter', 2], ['rainbow', 2], ['blizzard', 2], ['lightning', 2], ['spark', 2], ['ramen', 2], ['fireworks', 2], ['volcano', 1], ['umbrella', 2], ['surfer', 2], ['octopus', 2]],
  },
  {
    id: 'monster_park', name: '몬스터 파크 사파리', description: '캐릭터 없이 소환수로만 넓은 전열을 채웁니다.', leader: 'gardener', secondary: 'fire', preset: 'monsterPark',
    core: [['hamster', 2], ['rabbit', 2], ['hedgehog', 2], ['fox', 2], ['tiger', 2], ['deer', 2], ['bear', 2], ['cactus', 2], ['dragon_kite', 2], ['phoenix', 1], ['gardener_oak', 2]],
  },
  {
    id: 'speed_aggro', name: '스피드 어그로 20', description: '20장 스피드 배틀용. 2~3턴 안에 승부를 냅니다.', leader: 'cook', secondary: 'neutral', preset: 'speed',
    core: [['chili', 2], ['fox', 2], ['paper_plane', 2], ['spark', 2], ['lightning', 2], ['gloves', 2], ['sparkler', 2], ['sketch', 1], ['ramen', 1], ['tiger', 2], ['bonfire', 2]],
  },
  {
    id: 'giants', name: '거인들의 행진', description: '거인의 땅 전용. 시작부터 큰 유닛을 내려놓습니다.', leader: 'smith', secondary: 'forest', preset: 'giants',
    core: [['crane', 1], ['excavator', 2], ['subway', 2], ['elder_tree', 1], ['gardener_oak', 2], ['bear', 2], ['vending', 2], ['mailbox', 2], ['farmer', 2], ['weekend_farm', 2], ['iron_wall', 2]],
  },
  {
    id: 'highlander', name: '하이랜더 잡탕', description: '40장 모두 다른 카드. 매판 다른 전개를 즐기세요.', leader: 'nurse', secondary: null, preset: 'highlander',
    core: [],
  },
];

function build(spec: Spec, index: number): SampleDeck {
  const rules = (BUILTIN_PRESETS.find((p) => p.id === spec.preset) ?? BUILTIN_PRESETS[0]).rules;
  const leader = SAMPLE_LEADERS.find((l) => l.id === `leader_${spec.leader}`)!;
  const byId = new Map(SAMPLE_CARDS.map((c) => [c.id, c]));
  const core: Card[] = [];
  for (const [id, n] of spec.core) {
    const c = byId.get(`sample_${id}`);
    if (!c) throw new Error(`샘플 덱 ${spec.id}: 카드 ${id} 없음`);
    for (let i = 0; i < Math.min(n, rules.copies); i++) core.push(c);
  }
  const cards = autoComplete(core.slice(0, rules.deckSize), SAMPLE_CARDS, leader, spec.secondary, rules, 1000 + index);
  return {
    id: `sampledeck_${spec.id}`,
    name: spec.name,
    description: spec.description,
    leaderId: leader.id,
    secondary: spec.secondary,
    cardIds: cards.map((c) => c.id),
    presetId: spec.preset,
    updatedAt: 0,
  };
}

export const SAMPLE_DECKS: SampleDeck[] = SPECS.map(build);
