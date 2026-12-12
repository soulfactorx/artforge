// SPDX-License-Identifier: AGPL-3.0-or-later
// 진형 대전(실험)용 샘플 덱. 코어 샘플 카드를 그대로 쓰고 공격 유형만 정해 둡니다.
import type { Card } from '../engine/types';
import type { Stance } from '../engine/squad';
import { CORE_SAMPLE_CARDS } from './coreSamples';
import { SAMPLE_CARDS } from './samples';

/** 샘플 카드의 공격 유형(정하지 않은 카드는 자동 규칙) */
const STANCE: Record<string, Stance> = {
  chili: 'ranged',
  grill_cook: 'melee',
  diver: 'ranged',
  farmer: 'melee',
  baby_angel: 'magic',
  nurse: 'magic',
  light_knight: 'melee',
  magician: 'magic',
  vampire: 'melee',
  kid_artist: 'ranged',
  backpacker: 'melee',
  bat: 'melee',
};

export const SQUAD_SAMPLE_CARDS: Card[] = CORE_SAMPLE_CARDS.map((c) => {
  const st = STANCE[c.id.replace(/^core_/, '')];
  return st ? { ...c, stance: st } : c;
});

const byId = new Map(SQUAD_SAMPLE_CARDS.map((c) => [c.id, c]));

export interface SquadDeck {
  id: string;
  name: string;
  description: string;
  cards: Card[];
  /** 추천 시작 파티(카드 id) */
  party: string[];
}

const deck = (id: string, name: string, description: string, party: string[], list: [string, number][]): SquadDeck => ({
  id: `squad_${id}`,
  name,
  description,
  party: party.map((x) => `core_${x}`),
  cards: list.flatMap(([c, n]) => Array.from({ length: n }, () => byId.get(`core_${c}`)!)),
});

export const SQUAD_DECKS: SquadDeck[] = [
  deck('vanguard', '불꽃 원정대', '근접·원거리 캐릭터로 앞줄을 밀어붙이는 공격형.', ['grill_cook', 'chili', 'kid_artist'], [
    ['chili', 2], ['grill_cook', 2], ['kid_artist', 2], ['backpacker', 1], ['vampire', 1],
    ['fox', 2], ['crab', 2], ['crow', 2], ['bonfire', 2], ['curtain', 1], ['wood_sword', 2], ['firework', 1],
  ]),
  deck('light', '빛과 바다', '마법 캐릭터를 뒤에 두고 방벽과 회복으로 버티는 수비형.', ['light_knight', 'nurse', 'baby_angel'], [
    ['baby_angel', 2], ['nurse', 2], ['light_knight', 2], ['diver', 2],
    ['hedgehog', 2], ['dolphin', 2], ['gulls', 2], ['halo', 2], ['surf', 2], ['conch', 2],
  ]),
  deck('village', '숲 마을', '소환수로 앞줄을 메우고 마술사와 농부가 뒤에서 돕는 물량형.', ['farmer', 'kid_artist', 'magician'], [
    ['farmer', 2], ['magician', 2], ['kid_artist', 2], ['backpacker', 1], ['grill_cook', 1],
    ['squirrel', 2], ['rabbit', 2], ['bear', 1], ['teddy', 2], ['kimbap', 2], ['flower_fest', 1], ['blackout', 1], ['bicycle', 1],
  ]),
];

// ── 캐릭터 덱(합체) 샘플: 덱 전체가 캐릭터

const anyById = new Map([...SQUAD_SAMPLE_CARDS, ...SAMPLE_CARDS].map((c) => [c.id, c]));
const charDeck = (id: string, name: string, description: string, list: [string, number][]): SquadDeck => ({
  id: `squadchar_${id}`,
  name,
  description,
  party: [],
  cards: list.flatMap(([c, n]) => Array.from({ length: n }, () => anyById.get(c)!)),
});

export const SQUAD_CHAR_DECKS: SquadDeck[] = [
  charDeck('sea', '바다 사람들', '해류·무색 캐릭터. 바다 태그끼리 합체해 진화해요.', [
    ['core_diver', 2], ['sample_umbrella', 2], ['sample_surfer', 2], ['sample_octopus', 2], ['sample_diver', 2],
    ['core_kid_artist', 2], ['core_backpacker', 2], ['sample_sketch', 2], ['sample_kid_artist', 2], ['sample_umbrella_stand', 2],
  ]),
  charDeck('fire', '불꽃과 그림자', '화염·그림자 캐릭터. 같은 속성끼리 합체해 강한 공격수로 키워요.', [
    ['core_chili', 2], ['core_grill_cook', 2], ['core_vampire', 2], ['core_magician', 2], ['sample_sparkler', 2],
    ['sample_chef', 2], ['sample_dragon_fruit', 2], ['sample_magician', 2], ['sample_vampire', 1], ['core_backpacker', 2], ['sample_sketch', 1],
  ]),
];
