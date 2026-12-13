// SPDX-License-Identifier: AGPL-3.0-or-later
// 한 장 대결(실험실): 캐릭터 카드만으로, 매 턴 서로 한 장씩 동시에 내서 맞붙는 최소 규칙.
// 기능을 하나씩 더해 가는 출발점입니다.
//  v0.26: 공격력·체력으로 맞대결
//  v0.27: 힘 모으기 — 매 턴 힘이 쌓이고, 카드를 내려면 코스트만큼 힘을 씀. 안 내면 빈손으로 맞음
// 키워드·효과·속성은 아직 쓰지 않습니다.
import type { Card } from './types';
import { Rng } from './rng';

export interface DuelRules {
  /** 시작 생명력 */
  life: number;
  /** 덱 장수(캐릭터가 더 많으면 섞어서 이만큼만) */
  deckSize: number;
  /** 덱에 필요한 최소 캐릭터 수 */
  minDeck: number;
  /** 시작 손패(카드를 낸 턴에만 한 장 뽑아 이만큼 유지) */
  hand: number;
  /** 첫 턴에 가진 힘 */
  startPower: number;
  /** 매 턴 쌓이는 힘 */
  powerPerTurn: number;
  /** 모아 둘 수 있는 힘의 최대치 */
  maxPower: number;
  /** 이 턴 수를 넘기면 생명력 비교로 끝 */
  maxRounds: number;
}

export const DUEL_RULES: DuelRules = { life: 10, deckSize: 20, minDeck: 10, hand: 3, startPower: 2, powerPerTurn: 2, maxPower: 10, maxRounds: 30 };

export type DuelSide = 0 | 1;

export interface DuelCard {
  iid: string;
  card: Card;
}

export interface DuelPlayer {
  name: string;
  isAI: boolean;
  life: number;
  /** 지금 쓸 수 있는 힘(이번 턴 몫 포함) */
  power: number;
  deck: DuelCard[];
  hand: DuelCard[];
  discard: DuelCard[];
}

/** 한 턴의 맞대결 결과 */
export interface DuelClash {
  round: number;
  /** 낸 카드(빈손이면 null) */
  cards: [Card | null, Card | null];
  /** 맞은 뒤 남은 체력(0 이하면 쓰러짐). 빈손이면 0 */
  left: [number, number];
  /** 이긴 쪽. 무승부면 null */
  winner: DuelSide | null;
  /** 진 사람이 잃은 생명력 */
  damage: number;
  /** 이번 턴에 쓴 힘 */
  spent: [number, number];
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

/** 이번 턴에 낼 것: 손패 카드 iid, 또는 빈손(null) */
export type DuelPick = string | null;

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
    return { name: s.name, isAI: !!s.isAI, life: rules.life, power: rules.startPower, deck, hand, discard: [] };
  };
  return { rules, players: [make(a), make(b)], round: 1, rng: rng.state, winner: null, history: [] };
}

/** 지금 힘으로 낼 수 있는 카드인지 */
export const canAfford = (p: DuelPlayer, c: Card) => c.cost <= p.power;

/** 두 카드(또는 빈손)가 맞붙은 결과(순수 계산) */
export function clash(a: Card | null, b: Card | null): { left: [number, number]; winner: DuelSide | null; damage: number } {
  if (!a && !b) return { left: [0, 0], winner: null, damage: 0 };
  if (!a) return { left: [0, b!.health], winner: 1, damage: b!.attack };
  if (!b) return { left: [a.health, 0], winner: 0, damage: a.attack };
  const left: [number, number] = [a.health - b.attack, b.health - a.attack];
  const alive = [left[0] > 0, left[1] > 0];
  let winner: DuelSide | null = null;
  if (alive[0] && !alive[1]) winner = 0;
  else if (alive[1] && !alive[0]) winner = 1;
  const damage = winner === null ? 0 : (winner === 0 ? a : b).attack;
  return { left, winner, damage };
}

/** 두 사람이 고른 것(카드 또는 빈손)으로 한 턴을 진행합니다 */
export function playRound(s: DuelState, picks: [DuelPick, DuelPick]): DuelState {
  if (s.winner !== null) throw new DuelIllegal('이미 끝난 대결이에요.');
  const n: DuelState = structuredClone(s);
  const played = n.players.map((p, i) => {
    const iid = picks[i];
    if (iid === null) return null;
    const k = p.hand.findIndex((h) => h.iid === iid);
    if (k < 0) throw new DuelIllegal('손패에 없는 카드예요.');
    if (!canAfford(p, p.hand[k].card)) throw new DuelIllegal(`힘이 모자라요(필요 ${p.hand[k].card.cost}, 지금 ${p.power}).`);
    return p.hand.splice(k, 1)[0];
  }) as [DuelCard | null, DuelCard | null];
  const cards: [Card | null, Card | null] = [played[0]?.card ?? null, played[1]?.card ?? null];
  const r = clash(cards[0], cards[1]);
  if (r.winner !== null) {
    const loser = n.players[other(r.winner)];
    loser.life = Math.max(0, loser.life - r.damage);
  }
  const spent: [number, number] = [cards[0]?.cost ?? 0, cards[1]?.cost ?? 0];
  n.history.unshift({ round: n.round, cards, left: r.left, winner: r.winner, damage: r.damage, spent });
  if (n.history.length > 60) n.history.pop();
  n.players.forEach((p, i) => {
    const c = played[i];
    if (c) {
      p.power -= c.card.cost;
      p.discard.push(c);
      const d = p.deck.shift();
      if (d) p.hand.push(d);
    }
    p.power = Math.min(n.rules.maxPower, p.power + n.rules.powerPerTurn);
  });
  n.round += 1;
  // 승패: 생명력 0, 카드가 다 떨어짐, 또는 턴 제한 → 생명력 비교
  const [l0, l1] = [n.players[0].life, n.players[1].life];
  const byLife = (): DuelSide | 'draw' => (l0 === l1 ? 'draw' : l0 > l1 ? 0 : 1);
  if (l0 <= 0 && l1 <= 0) n.winner = 'draw';
  else if (l0 <= 0) n.winner = 1;
  else if (l1 <= 0) n.winner = 0;
  else if (n.players.some((p) => p.hand.length === 0) || n.round > n.rules.maxRounds) n.winner = byLife();
  return n;
}

/**
 * AI가 낼 것. 상대 손패는 보지 않고, 상대가 지금 힘으로 낼 수 있는 카드(덱+손패 중 코스트 ≤ 상대 힘)와
 * 빈손을 상대의 선택지로 보고 기대 점수를 계산합니다. 남기는 힘에도 약간의 값을 줍니다.
 */
export function duelAiPick(s: DuelState, side: DuelSide): DuelPick {
  const me = s.players[side];
  const foe = s.players[other(side)];
  const foeOptions: (Card | null)[] = [...foe.deck, ...foe.hand].map((h) => h.card).filter((c) => c.cost <= foe.power);
  // 상대가 빈손일 가능성(낼 수 있는 게 적을수록 높음)
  foeOptions.push(null);
  const rng = new Rng((s.rng ^ (s.round * 2654435761) ^ (side * 0x9e3779b9)) >>> 0);
  const options: { pick: DuelPick; card: Card | null }[] = [
    { pick: null, card: null },
    ...me.hand.filter((h) => canAfford(me, h.card)).map((h) => ({ pick: h.iid, card: h.card })),
  ];
  // 손에 쥔 카드 중 가장 비싼 것을 낼 수 있을 만큼은 힘을 모아 둘 가치가 있음
  const want = Math.max(0, ...me.hand.map((h) => h.card.cost));
  let best = options[0];
  let bestScore = -Infinity;
  for (const o of options) {
    let score = 0;
    for (const c of foeOptions) {
      const r = clash(o.card, c);
      if (r.winner === 0) score += r.damage;
      else if (r.winner === 1) score -= r.damage;
    }
    score /= foeOptions.length;
    const left = me.power - (o.card?.cost ?? 0);
    score += Math.min(left, want) * 0.25;
    score += rng.next() * 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best.pick;
}

const cardText = (c: Card | null) => (c ? `${c.name}(${c.attack}/${c.health}, 힘 ${c.cost})` : '빈손');

/** 결과를 한 줄로 */
export function clashLine(c: DuelClash, names: [string, string]): string {
  const head = `${c.round}턴: ${cardText(c.cards[0])} 대 ${cardText(c.cards[1])}`;
  if (c.winner === null) {
    if (!c.cards[0] && !c.cards[1]) return `${head} → 둘 다 힘을 모음`;
    const both = c.left[0] <= 0 ? '둘 다 쓰러져' : '둘 다 버텨';
    return `${head} → ${both} 무승부`;
  }
  return `${head} → ${names[c.winner]} 승리, ${names[other(c.winner)]} 생명력 -${c.damage}`;
}
