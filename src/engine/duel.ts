// SPDX-License-Identifier: AGPL-3.0-or-later
// 한 장 대결(실험실): 캐릭터 카드만으로, 매 턴 서로 한 장씩 동시에 내서 맞붙는 최소 규칙.
// 기능을 하나씩 더해 가는 출발점입니다.
//  v0.26: 공격력·체력으로 맞대결
//  v0.27: 힘 모으기 — 매 턴 힘이 쌓이고, 카드를 내려면 코스트만큼 힘을 씀
//  v0.29: 속성 상성·속도·스킬 — 화염>숲>해류>화염, 광휘↔그림자(유리 1.5배, 불리 0.75배).
//         속도가 빠른 쪽이 먼저 때리고(쓰러뜨리면 반격 없음), 카드마다 스킬 1개가 두 번 싸울 때마다 발동
//  v0.28: 필드 줄 — 낸 카드는 체력이 0이 될 때까지 필드에 남고, 새로 낸 카드는 그 뒤에 줄 서서 기다림.
//         매 턴 맨 앞 카드끼리 싸우고, 상대 필드가 비어 있으면 내 맨 앞 카드가 상대 생명력을 때림
// 카드의 원래 키워드·효과 문구는 아직 직접 쓰지 않고, 스킬과 속도를 정하는 데만 씁니다.
import type { Card, Element } from './types';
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

/** 필드에 선 카드(남은 체력과 상태) */
export interface DuelUnit extends DuelCard {
  hp: number;
  /** 스킬 게이지(싸울 때마다 1씩, 가득 차면 스킬 발동) */
  charge?: number;
  /** 독: 남은 턴 수(턴 끝에 체력 -1) */
  poison?: number;
  /** 기절: 다음 공격 한 번을 쉼 */
  stunned?: boolean;
  /** 보호막: 다음 피해 한 번을 막음 */
  shield?: boolean;
}

// ── 속성 상성

/** 공격 속성 → 유리한 상대 속성 */
const BEATS: Partial<Record<Element, Element[]>> = { fire: ['forest'], forest: ['water'], water: ['fire'], light: ['shadow'], shadow: ['light'] };
export const ADVANTAGE = 1.5;
export const DISADVANTAGE = 0.75;

/** 속성 배율: 유리 1.5, 불리 0.75, 그 밖 1 */
export function elementMult(att: Element, def: Element): number {
  if (BEATS[att]?.includes(def)) return ADVANTAGE;
  if (BEATS[def]?.includes(att) && !BEATS[att]?.includes(def)) return DISADVANTAGE;
  return 1;
}

// ── 속도: 약한 카드일수록 빠름(스탯 총합과 맞바꿈). 돌격·기습 +1, 수호 -1. 1~5

export function speedOf(c: Card): number {
  let v = 6 - Math.ceil((c.attack + c.health) / 2);
  if (c.keywords.includes('rush') || c.keywords.includes('charge')) v += 1;
  if (c.keywords.includes('guard')) v -= 1;
  return Math.max(1, Math.min(5, v));
}

// ── 스킬: 카드마다 하나. 키워드·효과가 있으면 그걸 따르고, 없으면 속성으로 정함

export type DuelSkill = 'smash' | 'heal' | 'poison' | 'stun' | 'shield';
export const SKILL_CHARGE = 2;
export const SKILL_INFO: Record<DuelSkill, { icon: string; name: string; text: string }> = {
  smash: { icon: '💥', name: '강타', text: '이번 공격 피해 2배' },
  heal: { icon: '💚', name: '회복', text: '공격하기 전에 자기 체력 +2' },
  poison: { icon: '☠️', name: '독', text: '맞은 카드가 2턴 동안 턴 끝에 체력 -1' },
  stun: { icon: '💫', name: '기절', text: '맞은 카드가 다음 공격 한 번을 쉼' },
  shield: { icon: '🛡️', name: '보호막', text: '다음 피해 한 번을 막음' },
};
const ELEMENT_SKILL: Record<Element, DuelSkill> = { fire: 'smash', water: 'stun', forest: 'heal', light: 'shield', shadow: 'poison', steel: 'shield', neutral: 'smash' };

export function skillOf(c: Card): DuelSkill {
  const acts = c.effects.map((e) => e.action);
  if (c.keywords.includes('barrier') || acts.includes('grantBarrier') || acts.includes('armor')) return 'shield';
  if (acts.includes('freeze')) return 'stun';
  if (acts.includes('heal') || c.keywords.includes('lifesteal')) return 'heal';
  if (acts.includes('debuff') || c.keywords.includes('stealth')) return 'poison';
  return ELEMENT_SKILL[c.element];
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

/** 맞붙는 동안 일어난 일(화면 연출 순서대로) */
export type DuelEvent =
  | { kind: 'attack'; from: DuelSide; /** 맞은 카드 iid(빈 필드면 null: 생명력을 때림) */ target: string | null; damage: number; mult: number; skill?: DuelSkill; blocked?: boolean; pierce: number }
  | { kind: 'stunned'; side: DuelSide }
  | { kind: 'poison'; side: DuelSide; damage: number };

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
  /** 맞붙는 동안 일어난 일 */
  events: DuelEvent[];
  /** 먼저 때린 쪽(속도가 같으면 null: 동시에) */
  first: DuelSide | null;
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
/**
 * 대결 코스트: 카드의 원래 코스트에는 대결에서 쓰지 않는 효과·키워드 값이 들어 있어서(같은 코스트라도 스탯이 낮음),
 * 대결에서는 공격력·체력만으로 다시 정합니다. ceil((공격력+체력)/2) - 1, 최소 1
 */
export const duelCost = (c: Card) => Math.max(1, Math.ceil((c.attack + c.health) / 2) - 1);

export const canAfford = (p: DuelPlayer, c: Card) => duelCost(c) <= p.power;
/** 필드 줄에 자리가 있는지 */
export const lineOpen = (s: DuelState, p: DuelPlayer) => p.line.length < s.rules.lineSize;
/** 지금 낼 수 있는 카드인지(힘과 자리) */
export const canPlay = (s: DuelState, p: DuelPlayer, c: Card) => canAfford(p, c) && lineOpen(s, p);

type Fighter = DuelUnit | null;

/**
 * 맨 앞 두 카드(또는 빈 필드)가 맞붙습니다. 받은 유닛을 직접 고칩니다(호출하는 쪽에서 복사본을 넘김).
 * 속도가 빠른 쪽이 먼저 때리고, 상대를 쓰러뜨리면 반격은 없습니다. 속도가 같으면 동시에 때립니다.
 * 남은 피해는 관통(pierce)으로 상대 생명력에, 빈 필드면 생명력을 그대로 때립니다.
 */
export function resolveFronts(units: [Fighter, Fighter], pierce = DUEL_RULES.pierce): { lifeLost: [number, number]; events: DuelEvent[]; first: DuelSide | null } {
  const lifeLost: [number, number] = [0, 0];
  const events: DuelEvent[] = [];
  const [a, b] = units;
  const sa = a ? speedOf(a.card) : 0;
  const sb = b ? speedOf(b.card) : 0;
  const first: DuelSide | null = a && b ? (sa > sb ? 0 : sb > sa ? 1 : null) : null;
  const order: DuelSide[] = first === 1 ? [1, 0] : [0, 1];
  const aliveAtStart = [!!a && a.hp > 0, !!b && b.hp > 0];
  for (const i of order) {
    const u = units[i];
    const j: DuelSide = i === 0 ? 1 : 0;
    const t = units[j];
    if (!u) continue;
    // 먼저 맞아 쓰러졌으면 반격 없음(동시면 그대로 때림)
    if (u.hp <= 0 && !(first === null && aliveAtStart[i])) continue;
    if (u.stunned) {
      u.stunned = false;
      events.push({ kind: 'stunned', side: i });
      continue;
    }
    u.charge = (u.charge ?? 0) + 1;
    const fire = u.charge >= SKILL_CHARGE;
    if (fire) u.charge = 0;
    const skill = fire ? skillOf(u.card) : undefined;
    if (skill === 'heal') u.hp = Math.min(u.card.health, u.hp + 2);
    if (skill === 'shield') u.shield = true;
    let dmg = u.card.attack * (skill === 'smash' ? 2 : 1);
    const mult = t ? elementMult(u.card.element, t.card.element) : 1;
    if (dmg > 0) dmg = Math.max(1, Math.round(dmg * mult));
    if (!t) {
      lifeLost[j] += dmg;
      events.push({ kind: 'attack', from: i, target: null, damage: dmg, mult, skill, pierce: 0 });
      continue;
    }
    if (t.shield && dmg > 0) {
      t.shield = false;
      events.push({ kind: 'attack', from: i, target: t.iid, damage: 0, mult, skill, blocked: true, pierce: 0 });
      continue;
    }
    const before = Math.max(0, t.hp);
    t.hp -= dmg;
    const over = pierce ? Math.max(0, dmg - before) : 0;
    lifeLost[j] += over;
    if (skill === 'poison') t.poison = 2;
    if (skill === 'stun') t.stunned = true;
    events.push({ kind: 'attack', from: i, target: t.iid, damage: dmg, mult, skill, pierce: over });
  }
  // 독: 턴 끝에 체력 -1
  units.forEach((u, i) => {
    if (u && u.hp > 0 && u.poison) {
      u.hp -= 1;
      u.poison -= 1;
      events.push({ kind: 'poison', side: i as DuelSide, damage: 1 });
    }
  });
  return { lifeLost, events, first };
}

/** 시험·AI용: 두 카드가 처음 맞붙을 때의 결과 */
export function fight(a: { card: Card; hp: number } | null, b: { card: Card; hp: number } | null, pierce = DUEL_RULES.pierce): { after: [number, number]; lifeLost: [number, number] } {
  const ua: Fighter = a ? { iid: 'a', card: a.card, hp: a.hp } : null;
  const ub: Fighter = b ? { iid: 'b', card: b.card, hp: b.hp } : null;
  const r = resolveFronts([ua, ub], pierce);
  return { after: [ua ? ua.hp : 0, ub ? ub.hp : 0], lifeLost: r.lifeLost };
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
    if (!canAfford(p, c)) throw new DuelIllegal(`힘이 모자라요(필요 ${duelCost(c)}, 지금 ${p.power}).`);
    if (!lineOpen(n, p)) throw new DuelIllegal(`필드 줄이 꽉 찼어요(최대 ${n.rules.lineSize}장).`);
    return p.hand.splice(k, 1)[0];
  }) as [DuelCard | null, DuelCard | null];
  n.players.forEach((p, i) => {
    const c = played[i];
    if (!c) return;
    p.power -= duelCost(c.card);
    p.line.push({ ...c, hp: c.card.health });
  });
  // 2) 맨 앞 카드끼리 싸움(상대 필드가 비었으면 상대 생명력을 때림)
  const [f0, f1] = [n.players[0].line[0] ?? null, n.players[1].line[0] ?? null];
  const before = [f0?.hp ?? 0, f1?.hp ?? 0];
  const r = resolveFronts([f0, f1], n.rules.pierce);
  const fronts = [f0, f1].map((f, i) => (f ? { iid: f.iid, card: f.card, before: before[i], after: f.hp } : null)) as [DuelFront | null, DuelFront | null];
  n.players.forEach((p, i) => {
    const f = p.line[0];
    if (f) {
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
    events: r.events,
    first: r.first,
    spent: [played[0] ? duelCost(played[0].card) : 0, played[1] ? duelCost(played[1].card) : 0],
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
  const a = me ? { ...me } : null;
  const b = foe ? { ...foe } : null;
  const res = resolveFronts([a, b], pierce);
  const r = { after: [a ? a.hp : 0, b ? b.hp : 0], lifeLost: res.lifeLost };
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
  const foeFront: Fighter = foe.line[0] ? { ...foe.line[0] } : null;
  const foeScenes: Fighter[] = foeFront
    ? [foeFront]
    : [...[...foe.deck, ...foe.hand].filter((h) => duelCost(h.card) <= foe.power).map((h) => ({ iid: h.iid, card: h.card, hp: h.card.health })), null];
  const rng = new Rng((s.rng ^ (s.round * 2654435761) ^ (side * 0x9e3779b9)) >>> 0);
  const options: { pick: DuelPick; card: Card | null }[] = [
    { pick: null, card: null },
    ...me.hand.filter((h) => canPlay(s, me, h.card)).map((h) => ({ pick: h.iid, card: h.card })),
  ];
  const want = Math.max(0, ...me.hand.map((h) => duelCost(h.card)));
  let best = options[0];
  let bestScore = -Infinity;
  for (const o of options) {
    const myFront: Fighter = me.line[0] ? { ...me.line[0] } : o.card ? { iid: o.pick!, card: o.card, hp: o.card.health } : null;
    let score = foeScenes.reduce((a, f) => a + sceneScore(myFront, f, s.rules.pierce), 0) / foeScenes.length;
    // 뒤에 줄 세우면 다음 턴들의 버팀목(줄이 짧을수록 값어치가 큼)
    if (o.card && me.line.length > 0) score += worth(o.card) * (me.line.length === 1 ? 0.45 : 0.2);
    const left = me.power - (o.card ? duelCost(o.card) : 0);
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
