// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전 규칙 엔진.
// 두 소환사가 번갈아 턴을 진행합니다. 24장 덱에서 캐릭터를 뽑아 소환력으로 4칸 무대에 소환하고,
// 상대 소환사의 HP를 먼저 0으로 만들면 이깁니다.
// apply()는 순수 함수라서 화면, AI, 시뮬레이션이 모두 같은 코드를 씁니다(입력 상태는 바꾸지 않음).
import { hasAdvantage } from '../game/hero';
import { Rng } from '../game/rng';
import type { TraitTrigger } from '../game/traits';
import type { SkillId } from '../game/types';
import type { SummonCard } from './card';

export const SUMMON_RULES = {
  lanes: 4,
  leaderHp: 30,
  maxEnergy: 7,
  maxMomentum: 6,
  maxHand: 8,
  openingHand: [3, 4] as const,
  /** 후공이 첫 몇 턴 동안 소환력 +1을 더 받는지 */
  secondBonusTurns: 2,
  /** 각인: 손패 1장 → 기세 */
  engraveMomentum: 2,
  /** 턴 시작 기세 */
  turnMomentum: 1,
  /** 내 캐릭터가 쓰러지면 얻는 기세 */
  koMomentum: 1,
  /** 이 라운드(양쪽 한 턴씩 = 1라운드)부터 모든 공격 피해 +1 */
  climaxRound: 10,
  /** 이 라운드가 끝나면 HP가 많은 쪽이 이김 */
  maxRounds: 30,
  moveCost: 1,
  chargeBonus: 2,
};

export type Side = 0 | 1;
export const other = (s: Side): Side => (s === 0 ? 1 : 0);

export interface SkillDefS {
  id: SkillId;
  cost: number;
  target: 'enemy' | 'enemyOrFace' | 'ally' | 'none';
  text: string;
}

/** 소환 대전 필살기(기세 비용과 효과는 지휘전과 다름) */
export const SUMMON_SKILLS: Record<SkillId, SkillDefS> = {
  firstaid: { id: 'firstaid', cost: 2, target: 'ally', text: '아군 하나 체력 +4' },
  taunt: { id: 'taunt', cost: 2, target: 'none', text: '다음 내 턴까지 적은 이 캐릭터부터 공격해야 함, 받는 피해 -1' },
  double: { id: 'double', cost: 3, target: 'none', text: '이번 턴 공격 2번(두 번째는 힘 -1)' },
  cheer: { id: 'cheer', cost: 2, target: 'none', text: '이번 턴 다른 아군 전원 힘 +1' },
  pierce: { id: 'pierce', cost: 3, target: 'enemyOrFace', text: '맞섬·엄호를 무시하고 힘+1 피해, 반격 없음' },
  reflect: { id: 'reflect', cost: 3, target: 'none', text: '다음 내 턴까지 처음 받는 공격 피해를 공격자에게 돌려줌' },
  push: { id: 'push', cost: 3, target: 'enemy', text: '적 하나를 옆 빈칸으로 밀어냄. 빈칸이 없으면 3 피해' },
  steal: { id: 'steal', cost: 3, target: 'none', text: '상대 기세 2를 빼앗음' },
  sweep: { id: 'sweep', cost: 4, target: 'none', text: '적 캐릭터 전원에게 1 피해' },
  smite: { id: 'smite', cost: 5, target: 'enemy', text: '대상에게 힘×2 피해, 반격 없음' },
  bind: { id: 'bind', cost: 4, target: 'enemy', text: '대상에게 힘 피해, 대상은 다음 턴 공격·필살기 불가' },
  revive: { id: 'revive', cost: 4, target: 'none', text: '이번 판에 쓰러진 내 캐릭터 하나를 손패로 되돌림' },
};

export interface Unit {
  uid: string;
  card: SummonCard;
  hp: number;
  maxHp: number;
  /** 특성으로 얻은 힘 */
  bonusAtk: number;
  /** 이번 턴에 공격할 수 있는 횟수 */
  attacksLeft: number;
  /** 이번 턴에 한 공격 수(연타 두 번째 공격 감소용) */
  attacksMade: number;
  skillUsed: boolean;
  awakened: boolean;
  shield: number;
  /** 다음 공격 +2 */
  charged: boolean;
  /** 다음 내 턴에 행동 불가 */
  bound: boolean;
  /** 이번 내 턴 행동 불가(속박 적용 중) */
  stunned: boolean;
  taunt: boolean;
  reflect: boolean;
}

export interface PlayerState {
  name: string;
  isAI: boolean;
  hp: number;
  deck: SummonCard[];
  hand: SummonCard[];
  board: (Unit | null)[];
  fallen: SummonCard[];
  maxEnergy: number;
  energy: number;
  momentum: number;
  /** 내가 시작한 턴 수 */
  turns: number;
  engraved: boolean;
  /** 이번 턴 응원한 캐릭터(그 캐릭터 말고 아군 전원 힘 +1) */
  cheer: string | null;
  fatigue: number;
  mulliganDone: boolean;
  climaxSeen: boolean;
  /** 이번 턴에 맞은 적(연계 +1) */
  hitThisTurn: string[];
}

export interface SummonState {
  players: [PlayerState, PlayerState];
  first: Side;
  active: Side;
  phase: 'mulligan' | 'play' | 'over';
  /** 지금까지 시작한 턴 수(양쪽 합계) */
  turn: number;
  winner: Side | 'draw' | null;
  rng: number;
  nextUid: number;
}

export type Target = { kind: 'unit'; side: Side; slot: number } | { kind: 'face'; side: Side };

export type Action =
  | { t: 'mulligan'; side: Side; replace: number[] }
  | { t: 'summon'; hand: number; slot: number }
  | { t: 'engrave'; hand: number }
  | { t: 'move'; slot: number; to: number }
  | { t: 'attack'; slot: number; target: Target }
  | { t: 'skill'; slot: number; target?: Target }
  | { t: 'end' };

export type SummonEvent =
  | { t: 'turn'; side: Side; turn: number; energy: number }
  | { t: 'draw'; side: Side; card?: string; burned?: string }
  | { t: 'fatigue'; side: Side; amount: number }
  | { t: 'summon'; side: Side; slot: number; uid: string; card: string }
  | { t: 'engrave'; side: Side; card: string; gain: number }
  | { t: 'move'; side: Side; from: number; to: number }
  | { t: 'attack'; side: Side; slot: number; target: Target; amount: number }
  | { t: 'counter'; side: Side; slot: number; amount: number }
  | { t: 'reflect'; side: Side; uid: string; amount: number }
  | { t: 'overflow'; side: Side; amount: number }
  | { t: 'skill'; side: Side; slot: number; skill: SkillId; target?: Target }
  | { t: 'damage'; side: Side; uid: string; amount: number }
  | { t: 'face'; side: Side; amount: number }
  | { t: 'heal'; side: Side; uid: string; amount: number }
  | { t: 'awaken'; side: Side; uid: string }
  | { t: 'trait'; side: Side; uid: string; trigger: TraitTrigger }
  | { t: 'ko'; side: Side; uid: string; card: string }
  | { t: 'momentum'; side: Side; amount: number }
  | { t: 'climax' }
  | { t: 'win'; winner: Side | 'draw' };

export interface ApplyResult {
  state: SummonState;
  events: SummonEvent[];
}

// ── 만들기

function newPlayer(name: string, isAI: boolean, deck: SummonCard[]): PlayerState {
  return {
    name, isAI, hp: SUMMON_RULES.leaderHp, deck, hand: [], board: Array(SUMMON_RULES.lanes).fill(null), fallen: [],
    maxEnergy: 0, energy: 0, momentum: 0, turns: 0, engraved: false, cheer: null, fatigue: 0, mulliganDone: false, climaxSeen: false, hitThisTurn: [],
  };
}

export interface PlayerInput {
  name: string;
  isAI?: boolean;
  deck: SummonCard[];
}

/**
 * 판 만들기: 덱을 섞고, 맨 위 카드 코스트가 낮은 쪽이 선공(같으면 무작위),
 * 선공 3장·후공 4장을 받고 바꾸기(멀리건) 단계에서 시작합니다.
 */
export function createGame(a: PlayerInput, b: PlayerInput, seed: number): SummonState {
  const rng = new Rng(seed >>> 0);
  const p0 = newPlayer(a.name, !!a.isAI, rng.shuffle([...a.deck]));
  const p1 = newPlayer(b.name, !!b.isAI, rng.shuffle([...b.deck]));
  const top0 = p0.deck.at(-1)?.cost ?? 0;
  const top1 = p1.deck.at(-1)?.cost ?? 0;
  const first: Side = top0 < top1 ? 0 : top1 < top0 ? 1 : (rng.int(2) as Side);
  const players: [PlayerState, PlayerState] = [p0, p1];
  players[first].hand = players[first].deck.splice(-SUMMON_RULES.openingHand[0]).reverse();
  players[other(first)].hand = players[other(first)].deck.splice(-SUMMON_RULES.openingHand[1]).reverse();
  return { players, first, active: first, phase: 'mulligan', turn: 0, winner: null, rng: rng.state, nextUid: 1 };
}

// ── 계산 도우미 (화면과 AI도 씀)

export const unitAt = (s: SummonState, side: Side, slot: number) => s.players[side].board[slot] ?? null;
const neighbors = (slot: number) => [slot - 1, slot + 1].filter((i) => i >= 0 && i < SUMMON_RULES.lanes);
export const roundOf = (s: SummonState) => Math.ceil(s.turn / 2);
export const climaxOn = (s: SummonState) => roundOf(s) >= SUMMON_RULES.climaxRound;

/** 인연: 이웃 칸에 같은 태그를 가진 아군이 있는지 */
export function hasBond(s: SummonState, side: Side, slot: number): boolean {
  const u = unitAt(s, side, slot);
  if (!u || !u.card.tags.length) return false;
  return neighbors(slot).some((n) => {
    const v = unitAt(s, side, n);
    return !!v && v.card.tags.some((t) => u.card.tags.includes(t));
  });
}

/** 지금 이 캐릭터의 힘(대상과 무관한 보너스까지) */
export function powerOf(s: SummonState, side: Side, slot: number): number {
  const u = unitAt(s, side, slot);
  if (!u) return 0;
  const p = s.players[side];
  return Math.max(0, u.card.atk + u.bonusAtk + (u.awakened ? 1 : 0) + (hasBond(s, side, slot) ? 1 : 0) + (p.cheer && p.cheer !== u.uid && s.active === side ? 1 : 0));
}

export function skillCost(u: Unit): number {
  const base = SUMMON_SKILLS[u.card.skill].cost;
  return Math.max(1, base - (u.card.role === 'tactician' ? 1 : 0) - (u.awakened ? 1 : 0));
}

/**
 * 수호(엄호)가 이웃을 지키는지: 대상 칸 옆에 수호 캐릭터가 있으면 대상으로 고를 수 없음.
 * 수호 자신은 다른 수호에게 엄호받지 않아요(수호끼리 붙어 있어도 언제나 칠 수 있어서 공격이 막히지 않음).
 */
export function covered(s: SummonState, side: Side, slot: number): boolean {
  if (unitAt(s, side, slot)?.card.role === 'guardian') return false;
  return neighbors(slot).some((n) => unitAt(s, side, n)?.card.role === 'guardian');
}

function tauntSlots(s: SummonState, side: Side): number[] {
  return s.players[side].board.flatMap((u, i) => (u?.taunt ? [i] : []));
}

/** 일반 공격으로 고를 수 있는 대상 */
export function attackTargets(s: SummonState, side: Side, slot: number): Target[] {
  const u = unitAt(s, side, slot);
  if (!u || u.attacksLeft <= 0 || u.stunned || s.phase !== 'play' || s.active !== side) return [];
  const foe = other(side);
  const taunts = tauntSlots(s, foe);
  if (taunts.length) return taunts.map((i) => ({ kind: 'unit', side: foe, slot: i }));
  const out: Target[] = [];
  s.players[foe].board.forEach((v, i) => {
    if (v && !covered(s, foe, i)) out.push({ kind: 'unit', side: foe, slot: i });
  });
  // 맞섬: 바로 맞은편에 적이 있으면 소환사를 칠 수 없음
  if (!unitAt(s, foe, slot)) out.push({ kind: 'face', side: foe });
  return out;
}

const sameTarget = (a: Target, b: Target) => a.kind === b.kind && a.side === b.side && (a.kind === 'face' || (b.kind === 'unit' && a.slot === b.slot));

export function skillTargets(s: SummonState, side: Side, slot: number): Target[] | null {
  const u = unitAt(s, side, slot);
  if (!u || u.skillUsed || u.stunned || s.phase !== 'play' || s.active !== side) return null;
  if (s.players[side].momentum < skillCost(u)) return null;
  const def = SUMMON_SKILLS[u.card.skill];
  const foe = other(side);
  const enemyUnits: Target[] = s.players[foe].board.flatMap((v, i) => (v ? [{ kind: 'unit', side: foe, slot: i } as Target] : []));
  switch (def.target) {
    case 'none':
      if (u.card.skill === 'revive' && (!s.players[side].fallen.length || s.players[side].hand.length >= SUMMON_RULES.maxHand)) return null;
      if (u.card.skill === 'double' && (u.attacksMade > 0 || u.attacksLeft <= 0)) return null;
      return [];
    case 'ally':
      return s.players[side].board.flatMap((v, i) => (v ? [{ kind: 'unit', side, slot: i } as Target] : []));
    case 'enemy':
      return enemyUnits.length ? enemyUnits : null;
    case 'enemyOrFace':
      return [...enemyUnits, { kind: 'face', side: foe }];
  }
}

export function legalActions(s: SummonState): Action[] {
  if (s.phase !== 'play') return [];
  const side = s.active;
  const p = s.players[side];
  const out: Action[] = [];
  const empty = p.board.flatMap((u, i) => (u ? [] : [i]));
  p.hand.forEach((c, h) => {
    if (c.cost <= p.energy) for (const slot of empty) out.push({ t: 'summon', hand: h, slot });
    if (!p.engraved) out.push({ t: 'engrave', hand: h });
  });
  p.board.forEach((u, slot) => {
    if (!u) return;
    for (const target of attackTargets(s, side, slot)) out.push({ t: 'attack', slot, target });
    const st = skillTargets(s, side, slot);
    if (st) {
      if (!st.length) out.push({ t: 'skill', slot });
      for (const target of st) out.push({ t: 'skill', slot, target });
    }
    if (p.energy >= SUMMON_RULES.moveCost) for (const to of neighbors(slot)) if (!p.board[to]) out.push({ t: 'move', slot, to });
  });
  out.push({ t: 'end' });
  return out;
}

// ── 적용

class Ctx {
  ev: SummonEvent[] = [];
  constructor(public s: SummonState) {}
  push(e: SummonEvent) {
    this.ev.push(e);
  }
  find(uid: string): { side: Side; slot: number; u: Unit } | null {
    for (const side of [0, 1] as Side[]) {
      const slot = this.s.players[side].board.findIndex((u) => u?.uid === uid);
      if (slot >= 0) return { side, slot, u: this.s.players[side].board[slot]! };
    }
    return null;
  }
  gainMomentum(side: Side, n: number) {
    const p = this.s.players[side];
    const before = p.momentum;
    p.momentum = Math.max(0, Math.min(SUMMON_RULES.maxMomentum, p.momentum + n));
    if (p.momentum !== before) this.push({ t: 'momentum', side, amount: p.momentum - before });
  }
  heal(side: Side, u: Unit, n: number) {
    const amount = Math.min(n, u.maxHp - u.hp);
    if (amount > 0) {
      u.hp += amount;
      this.push({ t: 'heal', side, uid: u.uid, amount });
    }
  }
  /** 캐릭터 피해. 실제로 깎인 양을 돌려줌 */
  damage(side: Side, u: Unit, n: number, byAttack: boolean): number {
    let amount = Math.max(0, n - (u.taunt ? 1 : 0));
    if (u.shield > 0 && amount > 0) {
      const absorbed = Math.min(u.shield, amount);
      u.shield -= absorbed;
      amount -= absorbed;
    }
    if (amount <= 0) return 0;
    u.hp -= amount;
    this.push({ t: 'damage', side, uid: u.uid, amount });
    if (u.hp > 0 && !u.awakened && u.hp * 2 <= u.maxHp) {
      u.awakened = true;
      this.push({ t: 'awaken', side, uid: u.uid });
      this.trait(side, u, 'awaken');
    }
    if (byAttack && u.hp > 0) this.trait(side, u, 'hurt');
    return amount;
  }
  face(side: Side, n: number) {
    if (n <= 0) return;
    this.s.players[side].hp -= n;
    this.push({ t: 'face', side, amount: n });
  }
  /** 고유 특성 발동 */
  trait(side: Side, u: Unit, trigger: TraitTrigger) {
    const t = u.card.trait;
    if (!t || t.trigger !== trigger || u.hp <= 0) return;
    this.push({ t: 'trait', side, uid: u.uid, trigger });
    const at = this.find(u.uid);
    switch (t.effect) {
      case 'momentum':
        this.gainMomentum(side, t.amount);
        break;
      case 'heal':
        this.heal(side, u, t.amount);
        break;
      case 'power':
        u.bonusAtk += t.amount;
        break;
      case 'shield':
        u.shield += t.amount;
        break;
      case 'charge':
        u.charged = true;
        break;
      case 'mend':
        if (at) for (const n of neighbors(at.slot)) {
          const v = this.s.players[side].board[n];
          if (v) this.heal(side, v, t.amount);
        }
        break;
      case 'jab':
        if (at) {
          const foe = other(side);
          const v = this.s.players[foe].board[at.slot];
          if (v) this.damage(foe, v, t.amount, false);
        }
        break;
    }
  }
  /** 쓰러진 캐릭터 정리. killer가 있으면 처치 특성 */
  cleanup(killer?: { side: Side; uid: string }) {
    for (let guard = 0; guard < 10; guard++) {
      const dead: { side: Side; slot: number; u: Unit }[] = [];
      for (const side of [0, 1] as Side[]) this.s.players[side].board.forEach((u, slot) => u && u.hp <= 0 && dead.push({ side, slot, u }));
      if (!dead.length) break;
      for (const d of dead) {
        this.s.players[d.side].board[d.slot] = null;
        this.s.players[d.side].fallen.push(d.u.card);
        this.push({ t: 'ko', side: d.side, uid: d.u.uid, card: d.u.card.id });
        this.gainMomentum(d.side, SUMMON_RULES.koMomentum);
        if (killer && killer.side !== d.side) {
          const k = this.find(killer.uid);
          if (k) this.trait(k.side, k.u, 'kill');
        }
        for (const v of this.s.players[d.side].board) if (v) this.trait(d.side, v, 'allyDown');
      }
      killer = undefined;
    }
    this.checkWin();
  }
  checkWin() {
    if (this.s.phase === 'over') return;
    const dead = this.s.players.map((p) => p.hp <= 0);
    if (dead[0] || dead[1]) {
      this.s.winner = dead[0] && dead[1] ? 'draw' : dead[0] ? 1 : 0;
      this.s.phase = 'over';
      this.push({ t: 'win', winner: this.s.winner });
    }
  }
}

function clone(s: SummonState): SummonState {
  return structuredClone(s);
}

function draw(c: Ctx, side: Side) {
  const p = c.s.players[side];
  const card = p.deck.pop();
  if (!card) {
    p.fatigue += 1;
    const amount = p.fatigue + 1;
    p.hp -= amount;
    c.push({ t: 'fatigue', side, amount });
    return;
  }
  if (p.hand.length >= SUMMON_RULES.maxHand) {
    p.fallen.push(card);
    c.push({ t: 'draw', side, burned: card.id });
  } else {
    p.hand.push(card);
    c.push({ t: 'draw', side, card: card.id });
  }
}

function startTurn(c: Ctx) {
  const s = c.s;
  const side = s.active;
  const p = s.players[side];
  s.turn += 1;
  p.turns += 1;
  p.maxEnergy = Math.min(SUMMON_RULES.maxEnergy, p.maxEnergy + 1);
  p.energy = p.maxEnergy + (side !== s.first && p.turns <= SUMMON_RULES.secondBonusTurns ? 1 : 0);
  p.engraved = false;
  p.cheer = null;
  p.hitThisTurn = [];
  c.push({ t: 'turn', side, turn: s.turn, energy: p.energy });
  for (const u of p.board) {
    if (!u) continue;
    u.attacksLeft = 1;
    u.attacksMade = 0;
    u.skillUsed = false;
    u.taunt = false;
    u.reflect = false;
    u.stunned = u.bound;
    u.bound = false;
  }
  c.gainMomentum(side, SUMMON_RULES.turnMomentum);
  if (climaxOn(s) && !p.climaxSeen) {
    p.climaxSeen = true;
    if (!s.players[other(side)].climaxSeen) c.push({ t: 'climax' });
    for (const u of p.board) if (u) c.trait(side, u, 'climax');
  }
  draw(c, side);
  c.cleanup();
}

function endTurn(c: Ctx) {
  const s = c.s;
  if (s.active !== s.first && roundOf(s) >= SUMMON_RULES.maxRounds) {
    const [a, b] = s.players.map((p) => p.hp);
    s.winner = a > b ? 0 : b > a ? 1 : 'draw';
    s.phase = 'over';
    c.push({ t: 'win', winner: s.winner });
    return;
  }
  for (const u of s.players[s.active].board) if (u) u.stunned = false;
  s.active = other(s.active);
  startTurn(c);
}

function summonUnit(c: Ctx, side: Side, card: SummonCard, slot: number) {
  const s = c.s;
  const u: Unit = {
    uid: `u${s.nextUid++}`, card, hp: card.hp, maxHp: card.hp, bonusAtk: 0,
    attacksLeft: card.swift ? 1 : 0, attacksMade: 0, skillUsed: false, awakened: false, shield: 0, charged: false, bound: false, stunned: false, taunt: false, reflect: false,
  };
  s.players[side].board[slot] = u;
  c.push({ t: 'summon', side, slot, uid: u.uid, card: card.id });
  if (card.role === 'tactician') c.gainMomentum(side, 1);
  c.trait(side, u, 'start');
  c.trait(side, u, 'entry');
  c.cleanup({ side, uid: u.uid });
}

/** 공격 피해(대상에 따라 달라지는 보너스 포함). 화면의 예상 피해도 이 함수를 씀 */
export function attackDamage(s: SummonState, side: Side, slot: number, target: Target, extra = 0): number {
  const u = unitAt(s, side, slot);
  if (!u) return 0;
  let dmg = powerOf(s, side, slot) + extra;
  if (u.charged) dmg += SUMMON_RULES.chargeBonus;
  if (u.attacksMade > 0 && u.attacksLeft > 0) dmg -= 1; // 연타 두 번째
  if (climaxOn(s)) dmg += 1;
  if (target.kind === 'unit') {
    const v = unitAt(s, target.side, target.slot);
    if (v) {
      if (hasAdvantage(u.card.element, v.card.element)) dmg += 1;
      if (s.players[side].hitThisTurn.includes(v.uid)) dmg += 1;
    }
  }
  return Math.max(0, dmg);
}

function doAttack(c: Ctx, side: Side, slot: number, target: Target, opts: { extra?: number; counter: boolean; skill?: boolean }) {
  const s = c.s;
  const u = unitAt(s, side, slot)!;
  const dmg = attackDamage(s, side, slot, target, opts.extra ?? 0);
  if (!opts.skill) {
    u.attacksLeft -= 1;
    u.attacksMade += 1;
  }
  u.charged = false;
  c.push({ t: 'attack', side, slot, target, amount: dmg });
  if (target.kind === 'face') {
    c.face(target.side, dmg);
    c.trait(side, u, 'hit');
    c.cleanup({ side, uid: u.uid });
    return;
  }
  const foe = target.side;
  const v = unitAt(s, foe, target.slot)!;
  const hpBefore = v.hp;
  if (v.reflect && !opts.skill) {
    v.reflect = false;
    c.push({ t: 'reflect', side: foe, uid: v.uid, amount: dmg });
    c.damage(side, u, dmg, true);
    c.cleanup({ side: foe, uid: v.uid });
    return;
  }
  if (v.card.role === 'guardian' && neighbors(target.slot).some((n) => unitAt(s, foe, n))) c.trait(foe, v, 'guarded');
  const dealt = c.damage(foe, v, dmg, true);
  if (dealt > 0) {
    s.players[side].hitThisTurn.push(v.uid);
    c.trait(side, u, 'hit');
  }
  // 돌파: 돌격이 맞은편 적을 쓰러뜨리면 남은 피해가 소환사에게
  if (!opts.skill && u.card.role === 'striker' && target.slot === slot && v.hp <= 0) {
    const over = dmg - hpBefore;
    if (over > 0) {
      c.push({ t: 'overflow', side: foe, amount: over });
      c.face(foe, over);
    }
  }
  if (opts.counter && v.hp > 0 && u.hp > 0) {
    let back = powerOf(s, foe, target.slot) + (climaxOn(s) ? 1 : 0) + (hasAdvantage(v.card.element, u.card.element) ? 1 : 0);
    back = Math.max(0, back);
    if (back > 0) {
      c.push({ t: 'counter', side: foe, slot: target.slot, amount: back });
      c.damage(side, u, back, true);
    }
  }
  c.cleanup({ side, uid: u.uid });
}

function doSkill(c: Ctx, side: Side, slot: number, target: Target | undefined) {
  const s = c.s;
  const u = unitAt(s, side, slot)!;
  const p = s.players[side];
  const foe = other(side);
  c.gainMomentum(side, -skillCost(u));
  u.skillUsed = true;
  c.push({ t: 'skill', side, slot, skill: u.card.skill, target });
  const tgt = target?.kind === 'unit' ? unitAt(s, target.side, target.slot) : null;
  switch (u.card.skill) {
    case 'firstaid':
      if (tgt) c.heal(side, tgt, 4);
      break;
    case 'taunt':
      u.taunt = true;
      break;
    case 'double':
      u.attacksLeft = 2;
      break;
    case 'cheer':
      p.cheer = u.uid;
      break;
    case 'pierce':
      if (target) doAttack(c, side, slot, target, { extra: 1, counter: false, skill: true });
      return;
    case 'reflect':
      u.reflect = true;
      break;
    case 'push':
      if (tgt && target?.kind === 'unit') {
        const free = neighbors(target.slot).find((n) => !s.players[foe].board[n]);
        if (free !== undefined) {
          s.players[foe].board[free] = tgt;
          s.players[foe].board[target.slot] = null;
          c.push({ t: 'move', side: foe, from: target.slot, to: free });
        } else c.damage(foe, tgt, 3, false);
      }
      break;
    case 'steal': {
      const n = Math.min(2, s.players[foe].momentum);
      c.gainMomentum(foe, -n);
      c.gainMomentum(side, n);
      break;
    }
    case 'sweep':
      for (const v of [...s.players[foe].board]) if (v) c.damage(foe, v, 1, false);
      break;
    case 'smite':
      if (tgt) c.damage(foe, tgt, powerOf(s, side, slot) * 2, false);
      break;
    case 'bind':
      if (tgt) {
        c.damage(foe, tgt, powerOf(s, side, slot), false);
        tgt.bound = true;
      }
      break;
    case 'revive': {
      const card = p.fallen.pop();
      if (card) p.hand.push(card);
      break;
    }
  }
  c.cleanup({ side, uid: u.uid });
}

export class IllegalAction extends Error {}

/** 행동 하나를 적용한 새 상태와 이벤트. 규칙에 맞지 않으면 IllegalAction */
export function apply(state: SummonState, action: Action): ApplyResult {
  const s = clone(state);
  const c = new Ctx(s);
  const bad = (why: string): never => {
    throw new IllegalAction(why);
  };
  if (s.phase === 'over') bad('이미 끝난 판');

  if (action.t === 'mulligan') {
    if (s.phase !== 'mulligan') bad('바꾸기 단계가 아님');
    const p = s.players[action.side];
    if (p.mulliganDone) bad('이미 바꿈');
    const idx = [...new Set(action.replace)].filter((i) => i >= 0 && i < p.hand.length).sort((a, b) => b - a);
    const back = idx.map((i) => p.hand.splice(i, 1)[0]);
    const rng = new Rng(s.rng);
    p.deck.push(...back);
    rng.shuffle(p.deck);
    for (let i = 0; i < back.length; i++) p.hand.push(p.deck.pop()!);
    s.rng = rng.state;
    p.mulliganDone = true;
    if (s.players.every((q) => q.mulliganDone)) {
      s.phase = 'play';
      startTurn(c);
    }
    return { state: s, events: c.ev };
  }

  if (s.phase !== 'play') bad('대전 중이 아님');
  const side = s.active;
  const p = s.players[side];
  switch (action.t) {
    case 'summon': {
      const card = p.hand[action.hand] ?? bad('없는 카드');
      if (card.cost > p.energy) bad('소환력이 모자람');
      if (action.slot < 0 || action.slot >= SUMMON_RULES.lanes || p.board[action.slot]) bad('빈칸이 아님');
      p.energy -= card.cost;
      p.hand.splice(action.hand, 1);
      summonUnit(c, side, card, action.slot);
      break;
    }
    case 'engrave': {
      if (p.engraved) bad('각인은 턴에 한 번');
      const card = p.hand[action.hand] ?? bad('없는 카드');
      p.hand.splice(action.hand, 1);
      p.fallen.push(card);
      p.engraved = true;
      c.push({ t: 'engrave', side, card: card.id, gain: SUMMON_RULES.engraveMomentum });
      c.gainMomentum(side, SUMMON_RULES.engraveMomentum);
      for (const u of p.board) if (u) c.trait(side, u, 'focus');
      c.cleanup();
      break;
    }
    case 'move': {
      const u = p.board[action.slot] ?? bad('캐릭터가 없음');
      if (!neighbors(action.slot).includes(action.to) || p.board[action.to]) bad('옆 빈칸으로만');
      if (p.energy < SUMMON_RULES.moveCost) bad('소환력이 모자람');
      p.energy -= SUMMON_RULES.moveCost;
      p.board[action.to] = u;
      p.board[action.slot] = null;
      c.push({ t: 'move', side, from: action.slot, to: action.to });
      c.trait(side, u, 'entry');
      c.cleanup();
      break;
    }
    case 'attack': {
      if (!attackTargets(s, side, action.slot).some((t) => sameTarget(t, action.target))) bad('공격할 수 없는 대상');
      doAttack(c, side, action.slot, action.target, { counter: true });
      break;
    }
    case 'skill': {
      const ts = skillTargets(s, side, action.slot) ?? bad('필살기를 쓸 수 없음');
      if (ts.length ? !action.target || !ts.some((t) => sameTarget(t, action.target!)) : !!action.target) bad('필살기 대상이 맞지 않음');
      doSkill(c, side, action.slot, action.target);
      break;
    }
    case 'end':
      endTurn(c);
      break;
  }
  return { state: s, events: c.ev };
}
