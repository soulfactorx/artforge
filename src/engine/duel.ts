// SPDX-License-Identifier: AGPL-3.0-or-later
// 한 장 대결(실험실): 캐릭터 카드만으로, 매 턴 서로 한 장씩 동시에 내서 맞붙는 최소 규칙.
// 기능을 하나씩 더해 가는 출발점입니다.
//  v0.26: 공격력·체력으로 맞대결
//  v0.27: 힘 모으기 — 매 턴 힘이 쌓이고, 카드를 내려면 코스트만큼 힘을 씀
//  v0.28: 필드 줄 — 낸 카드는 체력이 0이 될 때까지 필드에 남고, 새로 낸 카드는 그 뒤에 줄 서서 기다림.
//         매 턴 맨 앞 카드끼리 싸우고, 상대 필드가 비어 있으면 내 맨 앞 카드가 상대 생명력을 때림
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
  /** 필드 줄에 설 수 있는 카드 수(맨 앞 1장 + 대기) */
  lineSize: number;
  /** 맨 앞 카드를 쓰러뜨리고 남은 피해가 상대 생명력으로 넘어감(관통) */
  pierce: boolean;
  /** 이 턴 수를 넘기면 생명력 비교로 끝 */
  maxRounds: number;
}

export const DUEL_RULES: DuelRules = { life: 10, deckSize: 20, minDeck: 10, hand: 3, startPower: 3, powerPerTurn: 1, maxPower: 10, lineSize: 3, pierce: true, maxRounds: 30 };

export type DuelSide = 0 | 1;

export interface DuelCard {
  iid: string;
  card: Card;
}

/** 필드에 선 카드(남은 체력과 함께) */
export interface DuelUnit extends DuelCard {
  hp: number;
}

export interface DuelPlayer {
  name: string;
  isAI: boolean;
  life: number;
  /** 지금 쓸 수 있는 힘(이번 턴 몫 포함) */
  power: number;
  deck: DuelCard[];
  hand: DuelCard[];
  /** 필드 줄: [0]이 맨 앞(싸우는 카드), 나머지는 뒤에서 대기 */
  line: DuelUnit[];
  discard: DuelCard[];
}

/** 맨 앞 카드 한 장의 이번 턴 기록 */
export interface DuelFront {
  iid: string;
  card: Card;
  /** 싸우기 전 체력 */
  before: number;
  /** 싸운 뒤 체력(0 이하면 쓰러짐) */
  after: number;
}

/** 한 턴 결과 */
export interface DuelClash {
  round: number;
  /** 이번 턴에 낸 카드(빈손이면 null) */
  played: [Card | null, Card | null];
  /** 낸 카드의 iid */
  playedIid: [string | null, string | null];
  /** 맞붙은 맨 앞 카드(필드가 비었으면 null) */
  fronts: [DuelFront | null, DuelFront | null];
  /** 이번 턴에 각자 잃은 생명력 */
  lifeLost: [number, number];
  /** 이번 턴에 쓴 힘 */
  spent: [number, number];
}

export interface DuelState {
  rules: DuelRules;
  players: [DuelPlayer, DuelPlayer];
  round: number;
  rng: number;
  winner: DuelSide | 'draw' | null;
  /** 최근 턴 기록(앞쪽이 최신) */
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
    return { name: s.name, isAI: !!s.isAI, life: rules.life, power: rules.startPower, deck, hand, line: [], discard: [] };
  };
  return { rules, players: [make(a), make(b)], round: 1, rng: rng.state, winner: null, history: [] };
}

/** 지금 힘으로 낼 수 있는 카드인지 */
export const canAfford = (p: DuelPlayer, c: Card) => c.cost <= p.power;
/** 필드 줄에 자리가 있는지 */
export const lineOpen = (s: DuelState, p: DuelPlayer) => p.line.length < s.rules.lineSize;
/** 지금 낼 수 있는 카드인지(힘과 자리) */
export const canPlay = (s: DuelState, p: DuelPlayer, c: Card) => canAfford(p, c) && lineOpen(s, p);

type Fighter = { card: Card; hp: number } | null;

/** 맨 앞 두 카드(또는 빈 필드)가 맞붙은 결과(순수 계산): 싸운 뒤 체력과 잃은 생명력 */
export function fight(a: Fighter, b: Fighter, pierce = DUEL_RULES.pierce): { after: [number, number]; lifeLost: [number, number] } {
  if (a && b) {
    const after: [number, number] = [a.hp - b.card.attack, b.hp - a.card.attack];
    return { after, lifeLost: pierce ? [Math.max(0, -after[0]), Math.max(0, -after[1])] : [0, 0] };
  }
  if (a) return { after: [a.hp, 0], lifeLost: [0, a.card.attack] };
  if (b) return { after: [0, b.hp], lifeLost: [b.card.attack, 0] };
  return { after: [0, 0], lifeLost: [0, 0] };
}

/** 두 사람이 고른 것(카드 또는 빈손)으로 한 턴을 진행합니다 */
export function playRound(s: DuelState, picks: [DuelPick, DuelPick]): DuelState {
  if (s.winner !== null) throw new DuelIllegal('이미 끝난 대결이에요.');
  const n: DuelState = structuredClone(s);
  // 1) 낸 카드를 줄 맨 뒤에 세움
  const played = n.players.map((p, i) => {
    const iid = picks[i];
    if (iid === null) return null;
    const k = p.hand.findIndex((h) => h.iid === iid);
    if (k < 0) throw new DuelIllegal('손패에 없는 카드예요.');
    const c = p.hand[k].card;
    if (!canAfford(p, c)) throw new DuelIllegal(`힘이 모자라요(필요 ${c.cost}, 지금 ${p.power}).`);
    if (!lineOpen(n, p)) throw new DuelIllegal(`필드 줄이 꽉 찼어요(최대 ${n.rules.lineSize}장).`);
    return p.hand.splice(k, 1)[0];
  }) as [DuelCard | null, DuelCard | null];
  n.players.forEach((p, i) => {
    const c = played[i];
    if (!c) return;
    p.power -= c.card.cost;
    p.line.push({ ...c, hp: c.card.health });
  });
  // 2) 맨 앞 카드끼리 싸움(상대 필드가 비었으면 상대 생명력을 때림)
  const [f0, f1] = [n.players[0].line[0] ?? null, n.players[1].line[0] ?? null];
  const r = fight(f0, f1, n.rules.pierce);
  const fronts = [f0, f1].map((f, i) => (f ? { iid: f.iid, card: f.card, before: f.hp, after: r.after[i] } : null)) as [DuelFront | null, DuelFront | null];
  n.players.forEach((p, i) => {
    const f = p.line[0];
    if (f) {
      f.hp = r.after[i];
      if (f.hp <= 0) {
        p.line.shift();
        p.discard.push({ iid: f.iid, card: f.card });
      }
    }
    p.life = Math.max(0, p.life - r.lifeLost[i]);
  });
  n.history.unshift({
    round: n.round,
    played: [played[0]?.card ?? null, played[1]?.card ?? null],
    playedIid: [played[0]?.iid ?? null, played[1]?.iid ?? null],
    fronts,
    lifeLost: r.lifeLost,
    spent: [played[0]?.card.cost ?? 0, played[1]?.card.cost ?? 0],
  });
  if (n.history.length > 60) n.history.pop();
  // 3) 낸 사람만 한 장 뽑고, 힘이 쌓임
  n.players.forEach((p, i) => {
    if (played[i]) {
      const d = p.deck.shift();
      if (d) p.hand.push(d);
    }
    p.power = Math.min(n.rules.maxPower, p.power + n.rules.powerPerTurn);
  });
  n.round += 1;
  // 승패: 생명력 0이면 패배. 둘 다 더 낼 카드도 필드도 없거나 턴 제한이면 생명력 비교
  const [l0, l1] = [n.players[0].life, n.players[1].life];
  const out = (p: DuelPlayer) => p.hand.length === 0 && p.deck.length === 0 && p.line.length === 0;
  if (l0 <= 0 && l1 <= 0) n.winner = 'draw';
  else if (l0 <= 0) n.winner = 1;
  else if (l1 <= 0) n.winner = 0;
  else if (n.players.every(out) || n.round > n.rules.maxRounds) n.winner = l0 === l1 ? 'draw' : l0 > l1 ? 0 : 1;
  return n;
}

const worth = (c: Card) => (c.attack + c.health) / 2;

/** 한 장면(내 맨 앞 vs 상대 맨 앞)의 점수: 생명력 피해와 쓰러뜨린 카드 값 */
function sceneScore(me: Fighter, foe: Fighter, pierce: boolean): number {
  const r = fight(me, foe, pierce);
  let score = (r.lifeLost[1] - r.lifeLost[0]) * 1.2;
  if (me && foe) {
    if (r.after[1] <= 0) score += worth(foe.card) + 0.5;
    if (r.after[0] <= 0) score -= worth(me.card) + 0.5;
    score += (Math.min(foe.hp, me.card.attack) - Math.min(me.hp, foe.card.attack)) * 0.3;
  }
  return score;
}

/**
 * AI가 낼 것. 상대 손패는 보지 않고 필드는 봅니다. 상대 필드가 비어 있으면 상대가 지금 힘으로 낼 수 있는
 * 카드(덱+손패 중 코스트 ≤ 상대 힘)와 빈손을 상대의 선택지로 보고 기대 점수를 계산합니다.
 * 뒤에 줄 세우는 카드와 남기는 힘에도 약간의 값을 줍니다.
 */
export function duelAiPick(s: DuelState, side: DuelSide): DuelPick {
  const me = s.players[side];
  const foe = s.players[other(side)];
  const foeFront: Fighter = foe.line[0] ? { card: foe.line[0].card, hp: foe.line[0].hp } : null;
  const foeScenes: Fighter[] = foeFront
    ? [foeFront]
    : [...[...foe.deck, ...foe.hand].map((h) => h.card).filter((c) => c.cost <= foe.power).map((c) => ({ card: c, hp: c.health })), null];
  const rng = new Rng((s.rng ^ (s.round * 2654435761) ^ (side * 0x9e3779b9)) >>> 0);
  const options: { pick: DuelPick; card: Card | null }[] = [
    { pick: null, card: null },
    ...me.hand.filter((h) => canPlay(s, me, h.card)).map((h) => ({ pick: h.iid, card: h.card })),
  ];
  const want = Math.max(0, ...me.hand.map((h) => h.card.cost));
  let best = options[0];
  let bestScore = -Infinity;
  for (const o of options) {
    const myFront: Fighter = me.line[0] ? { card: me.line[0].card, hp: me.line[0].hp } : o.card ? { card: o.card, hp: o.card.health } : null;
    let score = foeScenes.reduce((a, f) => a + sceneScore(myFront, f, s.rules.pierce), 0) / foeScenes.length;
    // 뒤에 줄 세우면 다음 턴들의 버팀목(줄이 짧을수록 값어치가 큼)
    if (o.card && me.line.length > 0) score += worth(o.card) * (me.line.length === 1 ? 0.45 : 0.2);
    const left = me.power - (o.card?.cost ?? 0);
    score += Math.min(left, want) * 0.2;
    score += rng.next() * 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best.pick;
}

const unitText = (f: DuelFront | null) => (f ? `${f.card.name}(${f.card.attack}/${Math.max(0, f.after)})${f.after <= 0 ? ' 쓰러짐' : ''}` : '빈 필드');

/** 결과를 한 줄로 */
export function clashLine(c: DuelClash, names: [string, string]): string {
  const plays = c.played.map((p, i) => `${names[i]} ${p ? `${p.name} 냄` : '빈손'}`).join(', ');
  const vs = c.fronts[0] || c.fronts[1] ? ` · ${unitText(c.fronts[0])} 대 ${unitText(c.fronts[1])}` : '';
  const hurt = c.lifeLost.map((l, i) => (l ? ` · ${names[i]} 생명력 -${l}` : '')).join('');
  return `${c.round}턴: ${plays}${vs}${hurt}`;
}
