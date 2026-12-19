// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전 샘플 덱 4개: 샘플 캐릭터 24명으로 성격이 다른 덱을 만들어 AI 상대로 씁니다.
import { SAMPLE_HEROES } from '../game/samples';
import type { Hero } from '../game/types';
import { DECK_SIZE, MAX_COPIES, type DeckEntry } from './card';

export interface SampleDeck {
  id: string;
  name: string;
  icon: string;
  text: string;
  /** 이 덱에 쓰는 샘플 캐릭터 12명 */
  heroes: string[];
  /** 코스트 곡선(합계 24) */
  curve: Record<number, number>;
}

export const SAMPLE_DECKS: SampleDeck[] = [
  {
    id: 'rush', name: '속공 덱', icon: '💨', text: '싼 신속 캐릭터로 빈 줄을 파고들어 소환사를 빨리 몰아붙여요',
    heroes: ['ember-fox', 'cat', 'bat', 'surfer', 'deer', 'owl', 'ghost', 'sunflower', 'traveler', 'chili', 'firework', 'sprout'],
    curve: { 1: 5, 2: 6, 3: 5, 4: 4, 5: 2, 6: 1, 7: 1 },
  },
  {
    id: 'guard', name: '수비 덱', icon: '🛡️', text: '체력 높은 수호로 줄을 막고 버티다가 큰 캐릭터로 뒤집어요',
    heroes: ['diver', 'whale', 'robot', 'knight', 'nurse', 'chef', 'bear', 'angel', 'gardener', 'rain', 'painter', 'lantern'],
    curve: { 1: 2, 2: 4, 3: 5, 4: 4, 5: 4, 6: 3, 7: 2 },
  },
  {
    id: 'bond', name: '인연 덱', icon: '🔗', text: '밤·바다·숲 친구끼리 나란히 세워 인연으로 힘을 올려요',
    heroes: ['owl', 'cat', 'ghost', 'bat', 'lantern', 'diver', 'whale', 'surfer', 'sprout', 'bear', 'deer', 'gardener'],
    curve: { 1: 3, 2: 5, 3: 5, 4: 4, 5: 3, 6: 2, 7: 2 },
  },
  {
    id: 'skill', name: '필살기 덱', icon: '✦', text: '책략으로 기세를 모아 일격·휩쓸기·속박을 몰아 써요',
    heroes: ['firework', 'rain', 'sprout', 'gardener', 'angel', 'lantern', 'owl', 'ghost', 'painter', 'chili', 'bear', 'traveler'],
    curve: { 1: 3, 2: 5, 3: 5, 4: 4, 5: 3, 6: 2, 7: 2 },
  },
];

export const sampleHeroes = (d: SampleDeck): Hero[] => d.heroes.map((id) => SAMPLE_HEROES.find((h) => h.id === `s_${id}`)!);

/** 샘플 덱 24장: 곡선 칸마다, 그 코스트에서 가장 잘 버티는(체력 몫이 큰 쪽은 높은 코스트로) 캐릭터를 2장까지 */
export function sampleDeckEntries(d: SampleDeck): DeckEntry[] {
  const heroes = sampleHeroes(d);
  const order = [...heroes].sort((a, b) => a.alloc.hp - b.alloc.hp || a.id.localeCompare(b.id));
  const used = new Map<string, number>();
  const out: DeckEntry[] = [];
  const costs = Object.entries(d.curve).flatMap(([c, n]) => Array<number>(n).fill(Number(c)));
  costs.forEach((cost, i) => {
    // 낮은 코스트는 체력이 적은(빠른) 캐릭터부터, 높은 코스트는 단단한 캐릭터부터
    const want = Math.floor((i / costs.length) * order.length);
    let k = want;
    for (let step = 0; step < order.length * 2; step++) {
      const cand = order[(want + (step % 2 ? -1 : 1) * Math.ceil(step / 2) + order.length) % order.length];
      if ((used.get(cand.id) ?? 0) < MAX_COPIES) {
        k = order.indexOf(cand);
        break;
      }
    }
    const h = order[k];
    used.set(h.id, (used.get(h.id) ?? 0) + 1);
    out.push({ heroId: h.id, cost });
  });
  if (out.length !== DECK_SIZE) throw new Error(`${d.name}: ${out.length}장`);
  return out;
}
