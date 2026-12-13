// SPDX-License-Identifier: AGPL-3.0-or-later
// 한 장 대결(실험실): 캐릭터 카드만으로, 매 턴 서로 한 장씩 동시에 내서 맞붙는 최소 규칙.
// 기능을 하나씩 더해 가기 위한 출발점이라 공격력·체력만 씁니다(코스트·키워드·효과·속성은 아직 안 씀).
import type { Card } from './types';
import { Rng } from './rng';

export interface DuelRules {
  /** 시작 생명력 */
  life: number;
  /** 덱 장수(캐릭터가 더 많으면 섞어서 이만큼만) */
  deckSize: number;
  /** 덱에 필요한 최소 캐릭터 수 */
  minDeck: number;
  /** 시작 손패 */
  hand: number;
}

export const DUEL_RULES: DuelRules = { life: 10, deckSize: 20, minDeck: 10, hand: 3 };

export type DuelSide = 0 | 1;

export interface DuelCard {
  iid: string;
  card: Card;
}

export interface DuelPlayer {
  name: string;
  isAI: boolean;
  life: number;
  deck: DuelCard[];
  hand: DuelCard[];
  discard: DuelCard[];
}

/** 한 턴의 맞대결 결과 */
export interface DuelClash {
  round: number;
  cards: [Card, Card];
  /** 맞은 뒤 남은 체력(0 이하면 쓰러짐) */
  left: [number, number];
  /** 이긴 쪽(한쪽만 살아남음). 무승부면 null */
  winner: DuelSide | null;
  /** 진 사람이 잃은 생명력 */
  damage: number;
}

export interface DuelState {
  rules: DuelRules;
  players: [DuelPlayer, DuelPlayer];
  round: number;
  rng: number;
  winner: DuelSide | 'draw' | null;
  /** 최근 맞대결(앞쪽이 최신) */
  history: DuelClash[];
}

export interface DuelSetup {
  name: string;
  deck: Card[];
  isAI?: boolean;
}

export class DuelIllegal extends Error {}

const other = (p: DuelSide): DuelSide => (p === 0 ? 1 : 0);
export const isCharacter = (c: Card) => c.category === 'character';

/** 덱 문제(없으면 빈 배열) */
export function validateDuelDeck(cards: Card[], rules: DuelRules = DUEL_RULES): string[] {
  const n = cards.filter(isCharacter).length;
  return n < rules.minDeck ? [`캐릭터 카드가 ${rules.minDeck}장 이상 필요해요(지금 ${n}장)`] : [];
}

export function createDuel(rules: DuelRules, a: DuelSetup, b: DuelSetup, seed: number): DuelState {
  const rng = new Rng(seed >>> 0);
  let seq = 0;
  const make = (s: DuelSetup): DuelPlayer => {
    const chars = rng.shuffle(s.deck.filter(isCharacter).slice()).slice(0, rules.deckSize);
    const deck = chars.map((card) => ({ iid: `d${++seq}`, card }));
    const hand = deck.splice(0, rules.hand);
    return { name: s.name, isAI: !!s.isAI, life: rules.life, deck, hand, discard: [] };
  };
  return { rules, players: [make(a), make(b)], round: 1, rng: rng.state, winner: null, history: [] };
}

/** 두 카드가 맞붙은 결과(순수 계산) */
export function clash(a: Card, b: Card): { left: [number, number]; winner: DuelSide | null; damage: number } {
  const left: [number, number] = [a.health - b.attack, b.health - a.attack];
  const alive = [left[0] > 0, left[1] > 0];
  let winner: DuelSide | null = null;
  if (alive[0] && !alive[1]) winner = 0;
  else if (alive[1] && !alive[0]) winner = 1;
  const damage = winner === null ? 0 : (winner === 0 ? a : b).attack;
  return { left, winner, damage };
}

/** 두 사람이 고른 카드로 한 턴을 진행합니다 */
export function playRound(s: DuelState, picks: [string, string]): DuelState {
  if (s.winner !== null) throw new DuelIllegal('이미 끝난 대결이에요.');
  const n: DuelState = structuredClone(s);
  const played = n.players.map((p, i) => {
    const k = p.hand.findIndex((h) => h.iid === picks[i]);
    if (k < 0) throw new DuelIllegal('손패에 없는 카드예요.');
    return p.hand.splice(k, 1)[0];
  }) as [DuelCard, DuelCard];
  const r = clash(played[0].card, played[1].card);
  if (r.winner !== null) {
    const loser = n.players[other(r.winner)];
    loser.life = Math.max(0, loser.life - r.damage);
  }
  n.history.unshift({ round: n.round, cards: [played[0].card, played[1].card], left: r.left, winner: r.winner, damage: r.damage });
  if (n.history.length > 50) n.history.pop();
  n.players.forEach((p, i) => {
    p.discard.push(played[i]);
    const d = p.deck.shift();
    if (d) p.hand.push(d);
  });
  n.round += 1;
  // 승패: 생명력 0, 또는 누군가 낼 카드가 없으면 생명력 비교
  const [l0, l1] = [n.players[0].life, n.players[1].life];
  if (l0 <= 0 && l1 <= 0) n.winner = 'draw';
  else if (l0 <= 0) n.winner = 1;
  else if (l1 <= 0) n.winner = 0;
  else if (n.players.some((p) => p.hand.length === 0)) n.winner = l0 === l1 ? 'draw' : l0 > l1 ? 0 : 1;
  return n;
}

/**
 * AI가 낼 카드. 상대 손패는 보지 않고, 상대가 아직 낼 수 있는 카드(덱+손패, 버린 카드 제외)
 * 전체와 붙였을 때의 기대 점수가 가장 높은 카드를 고릅니다. 약간의 무작위로 수를 덜 읽히게 합니다.
 */
export function duelAiPick(s: DuelState, side: DuelSide): string {
  const me = s.players[side];
  const foe = s.players[other(side)];
  const pool = [...foe.deck, ...foe.hand].map((h) => h.card);
  const rng = new Rng((s.rng ^ (s.round * 2654435761)) >>> 0);
  let best = me.hand[0];
  let bestScore = -Infinity;
  for (const h of me.hand) {
    let score = 0;
    for (const c of pool) {
      const r = clash(h.card, c);
      if (r.winner === 0) score += r.damage;
      else if (r.winner === 1) score -= r.damage;
    }
    score = pool.length ? score / pool.length : 0;
    // 다음 턴을 위해 너무 센 카드를 아끼는 성향을 조금
    score -= (h.card.attack + h.card.health) * 0.05;
    score += rng.next() * 0.6;
    if (score > bestScore) {
      bestScore = score;
      best = h;
    }
  }
  return best.iid;
}

/** 결과를 한 줄로 */
export function clashLine(c: DuelClash, names: [string, string]): string {
  const [a, b] = c.cards;
  const head = `${c.round}턴: ${a.name}(${a.attack}/${a.health}) 대 ${b.name}(${b.attack}/${b.health})`;
  if (c.winner === null) {
    const both = c.left[0] <= 0 ? '둘 다 쓰러져' : '둘 다 버텨';
    return `${head} → ${both} 무승부`;
  }
  return `${head} → ${names[c.winner]} 승리, ${names[other(c.winner)]} 생명력 -${c.damage}`;
}
