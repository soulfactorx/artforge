// 튜토리얼 3판: 정해진 덱과 시드로, 내가 선공인 쉬운 판을 만듭니다
import { createGame, type GameState } from '../engine/game';
import type { AiProfile } from '../engine/aiBrain';
import type { Card } from '../engine/types';
import { CORE_RULES } from './presets';
import { CORE_SAMPLE_CARDS } from './coreSamples';
import { SAMPLE_LEADERS } from './samples';

export interface Tutorial {
  n: number;
  title: string;
  goal: string;
  intro: string[];
  me: [string, number][];
  foe: [string, number][];
  foeHp: number;
  ace?: string;
  profile: AiProfile;
}

export const TUTORIALS: Tutorial[] = [
  {
    n: 1,
    title: '카드 내고 공격하기',
    goal: '상대 리더의 체력 10을 0으로 만드세요.',
    intro: [
      '에테르 💧는 카드를 내는 데 쓰는 힘이에요. 처음엔 1이고 턴마다 1씩 늘어요(최대 8).',
      '빛나는 카드는 지금 낼 수 있는 카드예요. 누르고 빈 칸을 누르면 유닛이 나와요.',
      '유닛은 나온 다음 턴부터 공격해요. 초록 테두리 유닛을 누르고 상대를 누르세요.',
    ],
    me: [['spark_imp', 3], ['paper_crane', 3], ['fox', 2], ['sprout', 2], ['otter', 2], ['swan', 2], ['dolphin', 2], ['tiger', 2], ['deer', 2]],
    foe: [['sprout', 6], ['bat', 4], ['crab', 4], ['candle', 3], ['hedgehog', 3]],
    foeHp: 10,
    profile: { style: 'balanced', difficulty: 'easy' },
  },
  {
    n: 2,
    title: '수호와 돌격',
    goal: '수호 유닛을 뚫고 상대 리더의 체력 12를 0으로 만드세요.',
    intro: [
      '🛡 수호: 상대는 수호 유닛부터 공격해야 해요.',
      '⚡ 돌격: 나온 턴에 바로 공격할 수 있어요.',
      '공격하면 서로 공격력만큼 피해를 줘요(반격). 공격 대상을 고를 때 결과 미리보기를 확인하세요.',
    ],
    me: [['fox', 3], ['spark_imp', 3], ['tiger', 3], ['chili', 2], ['grill_cook', 2], ['swan', 2], ['alley_cat', 2], ['ghost', 2], ['sprout', 2], ['dragon', 1]],
    foe: [['crab', 4], ['hedgehog', 4], ['teddy', 4], ['turtle', 3], ['sprout', 5]],
    foeHp: 12,
    profile: { style: 'control', difficulty: 'easy' },
  },
  {
    n: 3,
    title: '마법과 에이스',
    goal: '마법으로 길을 열고, 에이스를 각성시켜 이기세요.',
    intro: [
      '마법은 한 번 쓰고 사라지는 카드예요. 대상을 고르는 마법은 누른 뒤 대상을 누르세요.',
      '☆ 에이스: 덱 위쪽 5장 안에 섞여 있어요. 보드에 둔 채 내 턴이 시작되면 +2/+2로 각성해요(한 판에 한 번).',
      '이번 덱의 에이스는 석양 호랑이예요.',
    ],
    me: [['bonfire', 2], ['firework', 2], ['surf', 2], ['curtain', 2], ['kimbap', 2], ['spark_imp', 2], ['otter', 2], ['hedgehog', 2], ['tiger', 2], ['diver', 2]],
    foe: [['sprout', 3], ['bat', 3], ['crow', 3], ['hedgehog', 3], ['ghost', 3], ['spider', 3], ['teddy', 2]],
    foeHp: 15,
    ace: 'core_tiger',
    profile: { style: 'balanced', difficulty: 'easy' },
  },
];

const byId = new Map(CORE_SAMPLE_CARDS.map((c) => [c.id, c]));
const expand = (list: [string, number][]): Card[] => list.flatMap(([id, n]) => Array(n).fill(byId.get(`core_${id}`)!) as Card[]);

/** 튜토리얼 판 만들기: 내가 선공인 시드를 고릅니다 */
export function tutorialGame(t: Tutorial, myName = '나'): GameState {
  const leaders = SAMPLE_LEADERS;
  const meLeader = leaders.find((l) => l.id === 'leader_gardener') ?? leaders[0];
  const foeLeader = leaders.find((l) => l.id === 'leader_magician') ?? leaders[1];
  let s: GameState | null = null;
  for (let seed = t.n * 1000 + 1; seed < t.n * 1000 + 200; seed++) {
    s = createGame(
      // 튜토리얼은 턴 시간제한 없음
      { ...CORE_RULES, turnSeconds: 0 },
      { name: myName, leader: meLeader, deck: expand(t.me), ace: t.ace },
      { name: '연습 상대', leader: foeLeader, deck: expand(t.foe), isAI: true },
      seed,
    );
    if (s.current === 0) break;
  }
  const g = s!;
  g.players[1].hp = t.foeHp;
  g.players[1].maxHp = t.foeHp;
  g.tutorial = t.n;
  return g;
}
