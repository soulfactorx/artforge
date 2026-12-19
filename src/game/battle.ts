// SPDX-License-Identifier: AGPL-3.0-or-later
// 3인 지휘전 규칙 엔진.
// 두 사람이 무대 위 캐릭터 3명에게 각각 명령을 몰래 정하고, 동시에 공개한 뒤 한 번에 해결합니다.
// 해결 순서: 1) 교대와 등장기 2) 막기·집중·즉시 필살기 3) 공격과 나머지 필살기를 SPD 높은 순(같으면 동시) 4) 정리
// resolveRound는 순수 함수라서 화면, AI 탐색, 시뮬레이션이 모두 같은 코드를 씁니다.
import { hasAdvantage } from './hero';
import { Rng } from './rng';
import type { TraitTrigger } from './traits';
import { SKILLS } from './skills';
import type { Hero, Role, SkillId } from './types';

export const RULES = {
  stageSize: 3,
  maxMomentum: 6,
  /** 이 라운드부터 모든 공격 피해 +1 */
  climaxRound: 8,
  /** 이 라운드가 끝나면 남은 HP 합으로 판정 */
  maxRounds: 12,
  /** 상대 캐릭터를 이만큼 쓰러뜨리면 승리 */
  koToWin: 3,
  /** 대기석에서 쉬면 라운드마다 회복 */
  benchHeal: 2,
  /** 재기로 돌아올 때 HP */
  reviveHp: 3,
  /** 내 캐릭터가 쓰러지면 얻는 기세(역전 장치) */
  koMomentum: 2,
  /** 집중으로 얻는 기세(전략가는 +1 더) */
  focusMomentum: 2,
  /** 집중한 다음 공격에 더하는 피해 */
  focusCharge: 3,
  /** 집중 중인 캐릭터가 받는 추가 피해(무방비) */
  focusVulnerable: 0,
  /** 집중한 힘이 공격할 때까지 남는지(아니면 다음 라운드에만 유효) */
  chargeKeeps: true,
  /** 배수진: 한 명만 더 쓰러지면 지는 편의 공격 피해 + */
  lastStand: 2,
};

/** 필살기 수치(밸런스 조정용) */
export const SKILL_NUM = {
  /** 연타: 한 번에 POW - doublePenalty */
  doublePenalty: 2,
  /** 연타 두 번째 타격엔 집중·자기 연계 보너스 없음(1이면 켬) */
  doubleOneCharge: 1,
  /** 도발: 받는 피해 감소 */
  tauntReduce: 2,
  /** 응급처치 회복량 */
  firstaidHeal: 6,
  /** 관통: POW + */
  pierceBonus: 2,
  /** 휩쓸기 피해 */
  sweepDamage: 2,
  /** 밀쳐내기: 밀어낼 때도 주는 피해 */
  pushHit: 2,
  /** 밀쳐내기: 대기석이 비었을 때 피해 */
  pushDamage: 5,
  /** 일격: POW × 2 + */
  smiteBonus: 0,
  /** 기세 탈취 양 */
  stealAmount: 4,
  /** 속박: 추가 피해 */
  bindBonus: 1,
};

export type Side = 0 | 1;
export const other = (s: Side): Side => (s === 0 ? 1 : 0);

export interface Unit {
  uid: string;
  hero: Hero;
  hp: number;
  maxHp: number;
  /** 지난 라운드에 집중 → 이번 라운드 공격 +2 */
  charged: boolean;
  /** 연속으로 막은 라운드 수(1 이상이면 이번 막기는 절반만) */
  guardStreak: number;
  /** HP가 처음으로 절반 이하가 되면 각성: POW +1, 필살기 비용 -1 */
  awakened: boolean;
  /** 속박: 이번 라운드 행동 불가 */
  bound: boolean;
  /** 특성으로 얻은 힘 */
  bonusPow?: number;
  /** 특성 보호막: 다음에 받는 피해를 이만큼 줄임 */
  shield?: number;
  /** 무대에 처음 선 적이 있는지('처음 무대에 설 때' 특성용) */
  started?: boolean;
  /** 지난 정리 단계에 빈자리로 들어와서, 다음 라운드 시작에 '들어올 때' 특성을 씀 */
  pendingEntry?: boolean;
}

export interface SideState {
  name: string;
  isAI: boolean;
  /** 무대 [왼쪽, 가운데, 오른쪽]. 비면 null */
  stage: (Unit | null)[];
  bench: Unit | null;
  fallen: Unit[];
  momentum: number;
  /** 쓰러진 내 캐릭터 수 */
  ko: number;
  /** 지금까지 낸 명령 종류 횟수(AI가 습관을 읽는 데 씀) */
  habits: Record<OrderKind, number>;
}

export type OrderKind = 'attack' | 'guard' | 'focus' | 'skill' | 'swap' | 'rest';

export type Order =
  | { kind: 'attack'; target: number }
  | { kind: 'guard'; target: number }
  | { kind: 'focus' }
  | { kind: 'skill'; target?: number }
  | { kind: 'swap' }
  | { kind: 'rest' };

/** 무대 칸별 명령(빈 칸은 null) */
export type Orders = (Order | null)[];

export interface Ref {
  side: Side;
  uid: string;
}

export type BattleEvent =
  | { t: 'swap'; side: Side; slot: number; out: string; in: string }
  | { t: 'entry'; side: Side; slot: number; uid: string; role: Role }
  | { t: 'guard'; side: Side; uid: string; target: string; half: boolean }
  | { t: 'focus'; side: Side; uid: string; gain: number }
  | { t: 'skill'; side: Side; uid: string; skill: SkillId; target?: string }
  | { t: 'hit'; from: Ref; to: Ref; amount: number; blocked?: 'full' | 'half'; reflected?: boolean; tags: string[] }
  | { t: 'counter'; from: Ref; to: Ref; amount: number }
  | { t: 'damage'; from: Ref; to: Ref; amount: number; source: string }
  | { t: 'heal'; side: Side; uid: string; amount: number }
  | { t: 'awaken'; side: Side; uid: string }
  | { t: 'idle'; side: Side; uid: string; reason: 'bound' | 'ko' | 'gone' }
  | { t: 'push'; side: Side; slot: number; out: string; in: string }
  | { t: 'revive'; side: Side; uid: string }
  | { t: 'steal'; side: Side; amount: number }
  | { t: 'ko'; side: Side; uid: string }
  | { t: 'enter'; side: Side; slot: number; uid: string }
  | { t: 'rest'; side: Side; uid: string; amount: number }
  | { t: 'trait'; side: Side; uid: string; text: string };

export interface RoundReport {
  round: number;
  orders: [Orders, Orders];
  events: BattleEvent[];
}

export interface BattleState {
  sides: [SideState, SideState];
  round: number;
  winner: Side | 'draw' | null;
  /** 판정승일 때 이유 */
  endReason?: 'ko' | 'hp';
  rng: number;
  /** 지난 라운드 결과(최근 것이 마지막) */
  reports: RoundReport[];
}

export interface TeamSetup {
  name: string;
  isAI?: boolean;
  /** [왼쪽, 가운데, 오른쪽, 대기석] */
  heroes: Hero[];
}

const emptyHabits = (): Record<OrderKind, number> => ({ attack: 0, guard: 0, focus: 0, skill: 0, swap: 0, rest: 0 });

export function createBattle(a: TeamSetup, b: TeamSetup, seed = 1): BattleState {
  let seq = 0;
  const unit = (hero: Hero): Unit => ({ uid: `u${++seq}`, hero, hp: hero.hp, maxHp: hero.hp, charged: false, guardStreak: 0, awakened: false, bound: false });
  const side = (t: TeamSetup): SideState => {
    if (t.heroes.length !== RULES.stageSize + 1) throw new Error(`캐릭터 ${RULES.stageSize + 1}명이 필요해요`);
    return {
      name: t.name,
      isAI: !!t.isAI,
      stage: t.heroes.slice(0, RULES.stageSize).map(unit),
      bench: unit(t.heroes[RULES.stageSize]),
      fallen: [],
      momentum: 0,
      ko: 0,
      habits: emptyHabits(),
    };
  };
  return { sides: [side(a), side(b)], round: 1, winner: null, rng: new Rng(seed >>> 0).state, reports: [] };
}

// ───────── 조회

export const alive = (u: Unit | null | undefined): u is Unit => !!u && u.hp > 0;
export const powOf = (u: Unit) => u.hero.pow + (u.awakened ? 1 : 0) + (u.bonusPow ?? 0);
export const skillCost = (u: Unit) => Math.max(1, SKILLS[u.hero.skill].cost - (u.awakened ? 1 : 0));

export function findUnit(s: SideState, uid: string): { unit: Unit; slot: number | 'bench' } | null {
  const i = s.stage.findIndex((u) => u?.uid === uid);
  if (i >= 0) return { unit: s.stage[i]!, slot: i };
  if (s.bench?.uid === uid) return { unit: s.bench, slot: 'bench' };
  return null;
}

export function slotOf(s: SideState, uid: string): number {
  return s.stage.findIndex((u) => u?.uid === uid);
}

/** 공격 대상 칸이 비었으면 가장 가까운 살아 있는 적(같으면 왼쪽) */
export function nearestAlive(s: SideState, slot: number): number {
  let best = -1;
  let bestD = Infinity;
  s.stage.forEach((u, i) => {
    if (!alive(u)) return;
    const d = Math.abs(i - slot);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** 한 칸의 캐릭터가 낼 수 있는 명령들(대상까지 펼친 목록). 기세 합계와 교대 1회 제한은 validateOrders에서 봅니다 */
export function legalOrders(state: BattleState, side: Side, slot: number): Order[] {
  const me = state.sides[side];
  const foe = state.sides[other(side)];
  const u = me.stage[slot];
  if (!alive(u)) return [];
  if (u.bound) return [{ kind: 'rest' }];
  const out: Order[] = [];
  foe.stage.forEach((e, i) => {
    if (alive(e)) out.push({ kind: 'attack', target: i });
  });
  for (const i of [slot - 1, slot, slot + 1]) if (alive(me.stage[i])) out.push({ kind: 'guard', target: i });
  out.push({ kind: 'focus' });
  if (me.momentum >= skillCost(u)) {
    const def = SKILLS[u.hero.skill];
    if (def.target === 'enemy') foe.stage.forEach((e, i) => alive(e) && out.push({ kind: 'skill', target: i }));
    else if (def.target === 'ally') me.stage.forEach((a, i) => alive(a) && out.push({ kind: 'skill', target: i }));
    else if (def.id !== 'revive' || (me.fallen.length > 0 && !me.bench)) out.push({ kind: 'skill' });
  }
  if (alive(me.bench)) out.push({ kind: 'swap' });
  return out;
}

/** 명령 묶음이 규칙에 맞는지. 맞으면 null, 아니면 이유 */
export function validateOrders(state: BattleState, side: Side, orders: Orders): string | null {
  const me = state.sides[side];
  let spend = 0;
  let swaps = 0;
  for (let i = 0; i < RULES.stageSize; i++) {
    const u = me.stage[i];
    const o = orders[i];
    if (!alive(u)) continue;
    if (!o) return `${u.hero.name}에게 명령을 내려 주세요`;
    const ok = legalOrders(state, side, i).some((l) => JSON.stringify(l) === JSON.stringify(o));
    if (!ok) return `${u.hero.name}은(는) 그 명령을 할 수 없어요`;
    if (o.kind === 'skill') spend += skillCost(u);
    if (o.kind === 'swap') swaps++;
  }
  if (spend > me.momentum) return `기세가 모자라요 (필요 ${spend}, 가진 ${me.momentum})`;
  if (swaps > 1) return '교대는 한 라운드에 한 번만 할 수 있어요';
  return null;
}

// ───────── 해결

interface Flags {
  focusing: Set<string>;
  usedCharge: Set<string>;
  guarded: Set<string>;
  protect: Map<string, { guarder: string; side: Side; half: boolean; used: boolean }>;
  taunt: [string | null, string | null];
  reflect: Set<string>;
  cheer: [string | null, string | null];
  hits: Map<string, string[]>;
  boundNext: Set<string>;
}

export function resolveRound(state: BattleState, orders0: Orders, orders1: Orders): { state: BattleState; report: RoundReport } {
  if (state.winner !== null) throw new Error('이미 끝난 대결이에요');
  const s: BattleState = structuredClone(state);
  const ord: [Orders, Orders] = [orders0, orders1];
  const ev: BattleEvent[] = [];
  const climax = s.round >= RULES.climaxRound;
  const f: Flags = {
    focusing: new Set(),
    usedCharge: new Set(),
    guarded: new Set(),
    protect: new Map(),
    taunt: [null, null],
    reflect: new Set(),
    cheer: [null, null],
    hits: new Map(),
    boundNext: new Set(),
  };
  const gain = (side: Side, n: number) => {
    const sd = s.sides[side];
    sd.momentum = Math.max(0, Math.min(RULES.maxMomentum, sd.momentum + n));
  };

  // 라운드 시작 때 각 칸에 있던 캐릭터와 그 명령
  type Act = { side: Side; uid: string; order: Order };
  const acts: Act[] = [];
  for (const side of [0, 1] as Side[]) {
    const sd = s.sides[side];
    sd.stage.forEach((u, i) => {
      if (!alive(u)) return;
      let o = ord[side][i] ?? { kind: 'rest' };
      if (u.bound) {
        ev.push({ t: 'idle', side, uid: u.uid, reason: 'bound' });
        o = { kind: 'rest' };
      }
      sd.habits[o.kind]++;
      acts.push({ side, uid: u.uid, order: o });
    });
  }
  const unitOf = (side: Side, uid: string) => findUnit(s.sides[side], uid)?.unit ?? s.sides[side].fallen.find((x) => x.uid === uid) ?? null;
  const onStage = (side: Side, uid: string) => slotOf(s.sides[side], uid) >= 0;

  const awakenCheck = (side: Side, u: Unit) => {
    if (u.hp > 0 && !u.awakened && u.hp * 2 <= u.maxHp) {
      u.awakened = true;
      ev.push({ t: 'awaken', side, uid: u.uid });
      fire(side, u, 'awaken');
    }
  };
  const hurt = (side: Side, u: Unit, n: number) => {
    if (n <= 0) return;
    if (u.shield) {
      const absorbed = Math.min(u.shield, n);
      u.shield -= absorbed;
      n -= absorbed;
      if (n <= 0) return;
    }
    u.hp = Math.max(0, u.hp - n);
    awakenCheck(side, u);
  };

  /** 고유 특성 발동 */
  function fire(side: Side, u: Unit, trigger: TraitTrigger) {
    const t = u.hero.trait;
    if (!t || t.trigger !== trigger || u.hp <= 0) return;
    const sd = s.sides[side];
    const n = t.amount;
    const say = (text: string) => ev.push({ t: 'trait', side, uid: u.uid, text });
    switch (t.effect) {
      case 'momentum':
        gain(side, n);
        say(`기세 +${n}`);
        break;
      case 'heal': {
        const amt = Math.min(n, u.maxHp - u.hp);
        if (!amt) break; // 이미 가득 차 있으면 조용히
        u.hp += amt;
        say(`HP +${amt}`);
        ev.push({ t: 'heal', side, uid: u.uid, amount: amt });
        break;
      }
      case 'mend': {
        const slot = slotOf(sd, u.uid);
        for (const i of [slot - 1, slot + 1]) {
          const a = slot >= 0 ? sd.stage[i] : null;
          if (!alive(a)) continue;
          const amt = Math.min(n, a.maxHp - a.hp);
          a.hp += amt;
          if (amt) ev.push({ t: 'heal', side, uid: a.uid, amount: amt });
        }
        say(`이웃 HP +${n}`);
        break;
      }
      case 'jab': {
        const foeSide = other(side);
        const foe = s.sides[foeSide];
        const slot = Math.max(0, slotOf(sd, u.uid));
        const ti = alive(foe.stage[slot]) ? slot : nearestAlive(foe, slot);
        if (ti < 0) break;
        const target = foe.stage[ti]!;
        say(`${n} 피해`);
        hurt(foeSide, target, n);
        ev.push({ t: 'damage', from: { side, uid: u.uid }, to: { side: foeSide, uid: target.uid }, amount: n, source: '특성' });
        break;
      }
      case 'power': {
        const before = u.bonusPow ?? 0;
        u.bonusPow = Math.min(2, before + n);
        if (u.bonusPow > before) say(`힘 +${u.bonusPow - before}`);
        break;
      }
      case 'shield':
        u.shield = (u.shield ?? 0) + n;
        say(`보호막 ${n}`);
        break;
      case 'charge':
        u.charged = true;
        say('다음 공격 +3');
        break;
    }
  }

  // 0) 라운드 시작: 처음 선 캐릭터, 지난 라운드에 빈자리로 들어온 캐릭터, 클라이맥스
  for (const side of [0, 1] as Side[]) {
    const sd = s.sides[side];
    for (const u of sd.stage) {
      if (!alive(u)) continue;
      if (!u.started) {
        u.started = true;
        fire(side, u, 'start');
      }
      if (u.pendingEntry) {
        u.pendingEntry = false;
        fire(side, u, 'entry');
      }
    }
    if (s.round === RULES.climaxRound) for (const u of [...sd.stage, sd.bench]) if (alive(u)) fire(side, u, 'climax');
  }

  // 1) 교대와 등장기
  for (const a of acts) {
    if (a.order.kind !== 'swap') continue;
    const sd = s.sides[a.side];
    const slot = slotOf(sd, a.uid);
    if (slot < 0 || !alive(sd.bench)) continue;
    const out = sd.stage[slot]!;
    const inn = sd.bench;
    sd.stage[slot] = inn;
    sd.bench = out;
    ev.push({ t: 'swap', side: a.side, slot, out: out.uid, in: inn.uid });
    ev.push({ t: 'entry', side: a.side, slot, uid: inn.uid, role: inn.hero.role });
    if (!inn.started) {
      inn.started = true;
      fire(a.side, inn, 'start');
    }
    fire(a.side, inn, 'entry');
    if (inn.hero.role === 'striker') {
      const foe = s.sides[other(a.side)];
      const ti = alive(foe.stage[slot]) ? slot : nearestAlive(foe, slot);
      if (ti >= 0) {
        const t = foe.stage[ti]!;
        hurt(other(a.side), t, 2);
        ev.push({ t: 'damage', from: { side: a.side, uid: inn.uid }, to: { side: other(a.side), uid: t.uid }, amount: 2, source: '등장기' });
      }
    } else if (inn.hero.role === 'guardian') {
      const cands = [slot - 1, slot + 1].map((i) => sd.stage[i]).filter(alive);
      cands.sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp);
      const t = cands[0];
      if (t && !f.protect.has(t.uid)) {
        f.protect.set(t.uid, { guarder: inn.uid, side: a.side, half: false, used: false });
        ev.push({ t: 'guard', side: a.side, uid: inn.uid, target: t.uid, half: false });
      }
    } else {
      gain(a.side, 2);
      ev.push({ t: 'focus', side: a.side, uid: inn.uid, gain: 2 });
    }
  }

  // 2) 필살기 비용 지불, 막기·집중·즉시 필살기
  for (const a of acts) {
    const u = unitOf(a.side, a.uid);
    if (!u || !onStage(a.side, a.uid) || u.hp <= 0) continue;
    if (a.order.kind === 'skill') s.sides[a.side].momentum = Math.max(0, s.sides[a.side].momentum - skillCost(u));
  }
  for (const a of acts) {
    const sd = s.sides[a.side];
    const u = unitOf(a.side, a.uid);
    if (!u || !onStage(a.side, a.uid) || u.hp <= 0) continue;
    const o = a.order;
    if (o.kind === 'guard') {
      f.guarded.add(u.uid);
      const t = sd.stage[o.target];
      if (alive(t) && !f.protect.has(t.uid)) {
        const half = u.guardStreak >= 1;
        f.protect.set(t.uid, { guarder: u.uid, side: a.side, half, used: false });
        ev.push({ t: 'guard', side: a.side, uid: u.uid, target: t.uid, half });
      }
    } else if (o.kind === 'focus') {
      const n = RULES.focusMomentum + (u.hero.role === 'tactician' ? 1 : 0);
      f.focusing.add(u.uid);
      gain(a.side, n);
      ev.push({ t: 'focus', side: a.side, uid: u.uid, gain: n });
      fire(a.side, u, 'focus');
    } else if (o.kind === 'skill' && SKILLS[u.hero.skill].timing === 'instant') {
      const id = u.hero.skill;
      if (id === 'taunt') f.taunt[a.side] = u.uid;
      if (id === 'reflect') f.reflect.add(u.uid);
      if (id === 'cheer') f.cheer[a.side] = u.uid;
      let target: string | undefined;
      if (id === 'firstaid') {
        const t = sd.stage[o.target ?? -1];
        if (alive(t)) {
          const amt = Math.min(SKILL_NUM.firstaidHeal, t.maxHp - t.hp);
          t.hp += amt;
          target = t.uid;
          ev.push({ t: 'skill', side: a.side, uid: u.uid, skill: id, target });
          ev.push({ t: 'heal', side: a.side, uid: t.uid, amount: amt });
          continue;
        }
      }
      ev.push({ t: 'skill', side: a.side, uid: u.uid, skill: id, target });
    }
  }

  // 3) 공격과 속도형 필살기: SPD 높은 순, 같은 SPD는 동시(그룹 시작 때 살아 있던 캐릭터는 모두 행동)
  const speedActs = acts.filter((a) => a.order.kind === 'attack' || (a.order.kind === 'skill' && SKILLS[unitOf(a.side, a.uid)!.hero.skill].timing === 'speed'));
  const spdOf = (a: Act) => unitOf(a.side, a.uid)!.hero.spd;
  speedActs.sort((x, y) => spdOf(y) - spdOf(x));

  const resolveTarget = (foeSide: Side, slot: number, useTaunt = true): Unit | null => {
    const foe = s.sides[foeSide];
    const tauntUid = f.taunt[foeSide];
    if (useTaunt && tauntUid) {
      const t = findUnit(foe, tauntUid);
      if (t && t.slot !== 'bench' && alive(t.unit)) return t.unit;
    }
    const i = alive(foe.stage[slot]) ? slot : nearestAlive(foe, slot);
    return i >= 0 ? foe.stage[i] : null;
  };

  /** 한 번의 공격. bonusPow: POW 대신 쓸 값 */
  const strike = (side: Side, actor: Unit, target: Unit, opts: { pow?: number; ignoreGuard?: boolean; label?: string; followUp?: boolean } = {}) => {
    const foeSide = other(side);
    const tags: string[] = [];
    if (opts.label) tags.push(opts.label);
    let dmg = opts.pow ?? powOf(actor);
    // 연타의 두 번째 타격에는 집중 보너스가 다시 붙지 않아요
    if (actor.charged && !(opts.followUp && SKILL_NUM.doubleOneCharge)) {
      f.usedCharge.add(actor.uid);
      dmg += RULES.focusCharge;
      tags.push(`집중 +${RULES.focusCharge}`);
    }
    const cheer = f.cheer[side];
    if (cheer && cheer !== actor.uid) {
      dmg += 2;
      tags.push('응원 +2');
    }
    if (hasAdvantage(actor.hero.element, target.hero.element)) {
      dmg += 1;
      tags.push('상성 +1');
    }
    if (f.focusing.has(target.uid)) {
      if (RULES.focusVulnerable) {
        dmg += RULES.focusVulnerable;
        tags.push(`무방비 +${RULES.focusVulnerable}`);
      }
      if (actor.hero.role === 'striker') {
        dmg += 2;
        tags.push('돌격 +2');
      }
    }
    if (RULES.lastStand && s.sides[side].ko >= RULES.koToWin - 1) {
      dmg += RULES.lastStand;
      tags.push(`배수진 +${RULES.lastStand}`);
    }
    if (climax) {
      dmg += 1;
      tags.push('클라이맥스 +1');
    }
    // 연계는 다른 캐릭터가 먼저 때렸을 때만(연타 두 번째 타격은 자기 연계 없음)
    const prior = (f.hits.get(target.uid) ?? []).filter((p) => !(opts.followUp && SKILL_NUM.doubleOneCharge && p === actor.uid));
    if (prior.length) {
      const mySlot = slotOf(s.sides[side], actor.uid);
      const bond = prior.some((p) => {
        const pu = findUnit(s.sides[side], p);
        if (!pu || pu.slot === 'bench' || p === actor.uid) return false;
        return Math.abs(pu.slot - mySlot) === 1 && pu.unit.hero.tags.some((t) => actor.hero.tags.includes(t));
      });
      dmg += bond ? 2 : 1;
      tags.push(bond ? '인연 +2' : '연계 +1');
    }
    if (f.taunt[foeSide] === target.uid) {
      dmg -= SKILL_NUM.tauntReduce;
      tags.push(`도발 -${SKILL_NUM.tauntReduce}`);
    }
    dmg = Math.max(0, dmg);
    const from: Ref = { side, uid: actor.uid };
    const to: Ref = { side: foeSide, uid: target.uid };
    if (f.reflect.has(target.uid)) {
      hurt(side, actor, dmg);
      ev.push({ t: 'hit', from, to, amount: dmg, reflected: true, tags });
      return;
    }
    const p = f.protect.get(target.uid);
    let blocked: 'full' | 'half' | undefined;
    if (p && !p.used && !opts.ignoreGuard) {
      p.used = true;
      blocked = p.half ? 'half' : 'full';
      dmg = p.half ? Math.floor(dmg / 2) : 0;
    }
    const wasAlive = target.hp > 0;
    hurt(foeSide, target, dmg);
    ev.push({ t: 'hit', from, to, amount: dmg, blocked, tags });
    if (dmg > 0) {
      f.hits.set(target.uid, [...prior, actor.uid]);
      fire(side, actor, 'hit');
      fire(foeSide, target, 'hurt');
      if (wasAlive && target.hp <= 0) fire(side, actor, 'kill');
    }
    if (blocked && p) {
      const g0 = findUnit(s.sides[foeSide], p.guarder)?.unit;
      if (g0) fire(foeSide, g0, 'guarded');
      const g = findUnit(s.sides[foeSide], p.guarder)?.unit;
      if (alive(g) && actor.hp > 0) {
        const c = g.hero.role === 'guardian' ? powOf(g) : 1;
        hurt(side, actor, c);
        ev.push({ t: 'counter', from: { side: foeSide, uid: g.uid }, to: from, amount: c });
      }
    }
  };

  let gi = 0;
  while (gi < speedActs.length) {
    const spd = spdOf(speedActs[gi]);
    const group: Act[] = [];
    while (gi < speedActs.length && spdOf(speedActs[gi]) === spd) group.push(speedActs[gi++]);
    const ready = new Set(group.filter((a) => alive(unitOf(a.side, a.uid)) && onStage(a.side, a.uid)).map((a) => a.uid));
    for (const a of group) {
      const u = unitOf(a.side, a.uid)!;
      if (!ready.has(a.uid)) {
        ev.push({ t: 'idle', side: a.side, uid: a.uid, reason: onStage(a.side, a.uid) || u.hp <= 0 ? 'ko' : 'gone' });
        continue;
      }
      const foeSide = other(a.side);
      const o = a.order;
      if (o.kind === 'attack') {
        const t = resolveTarget(foeSide, o.target);
        if (t) strike(a.side, u, t);
        continue;
      }
      if (o.kind !== 'skill') continue;
      const id = u.hero.skill;
      const foe = s.sides[foeSide];
      const me = s.sides[a.side];
      if (id === 'sweep') {
        ev.push({ t: 'skill', side: a.side, uid: u.uid, skill: id });
        for (const t of foe.stage) {
          if (!alive(t)) continue;
          hurt(foeSide, t, SKILL_NUM.sweepDamage);
          ev.push({ t: 'damage', from: { side: a.side, uid: u.uid }, to: { side: foeSide, uid: t.uid }, amount: SKILL_NUM.sweepDamage, source: '휩쓸기' });
        }
        continue;
      }
      if (id === 'revive') {
        ev.push({ t: 'skill', side: a.side, uid: u.uid, skill: id });
        if (me.fallen.length && !me.bench) {
          const r = me.fallen.pop()!;
          r.hp = Math.min(RULES.reviveHp, r.maxHp);
          r.charged = false;
          r.bound = false;
          r.guardStreak = 0;
          me.bench = r;
          me.ko = Math.max(0, me.ko - 1);
          ev.push({ t: 'revive', side: a.side, uid: r.uid });
        }
        continue;
      }
      const t = resolveTarget(foeSide, o.target ?? 1, id !== 'push');
      ev.push({ t: 'skill', side: a.side, uid: u.uid, skill: id, target: t?.uid });
      if (!t) continue;
      if (id === 'double') {
        const p = Math.max(1, powOf(u) - SKILL_NUM.doublePenalty);
        strike(a.side, u, t, { pow: p, label: '연타' });
        if (alive(t) && u.hp > 0) strike(a.side, u, t, { pow: p, label: '연타', followUp: true });
      } else if (id === 'pierce') {
        strike(a.side, u, t, { pow: powOf(u) + SKILL_NUM.pierceBonus, ignoreGuard: true, label: '관통' });
      } else if (id === 'smite') {
        strike(a.side, u, t, { pow: powOf(u) * 2 + SKILL_NUM.smiteBonus, label: '일격' });
      } else if (id === 'bind') {
        strike(a.side, u, t, SKILL_NUM.bindBonus ? { pow: powOf(u) + SKILL_NUM.bindBonus, label: '속박' } : { label: '속박' });
        if (alive(t)) f.boundNext.add(t.uid);
      } else if (id === 'steal') {
        strike(a.side, u, t, { label: '기세 탈취' });
        const n = Math.min(SKILL_NUM.stealAmount, foe.momentum);
        foe.momentum -= n;
        gain(a.side, n);
        ev.push({ t: 'steal', side: a.side, amount: n });
      } else if (id === 'push') {
        const slot = slotOf(foe, t.uid);
        if (alive(foe.bench) && slot >= 0) {
          const inn = foe.bench;
          if (SKILL_NUM.pushHit) {
            hurt(foeSide, t, SKILL_NUM.pushHit);
            ev.push({ t: 'damage', from: { side: a.side, uid: u.uid }, to: { side: foeSide, uid: t.uid }, amount: SKILL_NUM.pushHit, source: '밀쳐내기' });
          }
          foe.stage[slot] = inn;
          foe.bench = t;
          ev.push({ t: 'push', side: foeSide, slot, out: t.uid, in: inn.uid });
        } else {
          hurt(foeSide, t, SKILL_NUM.pushDamage);
          ev.push({ t: 'damage', from: { side: a.side, uid: u.uid }, to: { side: foeSide, uid: t.uid }, amount: SKILL_NUM.pushDamage, source: '밀쳐내기' });
        }
      }
    }
  }

  // 4) 정리: 쓰러짐, 빈자리 채우기, 대기석 회복, 상태 갱신
  for (const side of [0, 1] as Side[]) {
    const sd = s.sides[side];
    sd.stage.forEach((u, i) => {
      if (u && u.hp <= 0) {
        ev.push({ t: 'ko', side, uid: u.uid });
        sd.fallen.push(u);
        sd.stage[i] = null;
        sd.ko++;
        gain(side, RULES.koMomentum);
        for (const a of [...sd.stage, sd.bench]) if (alive(a)) fire(side, a, 'allyDown');
      }
    });
    if (sd.bench && sd.bench.hp <= 0) {
      ev.push({ t: 'ko', side, uid: sd.bench.uid });
      sd.fallen.push(sd.bench);
      sd.bench = null;
      sd.ko++;
      gain(side, RULES.koMomentum);
    }
    for (let i = 0; i < RULES.stageSize; i++) {
      if (!sd.stage[i] && alive(sd.bench)) {
        sd.stage[i] = sd.bench;
        sd.bench = null;
        ev.push({ t: 'enter', side, slot: i, uid: sd.stage[i]!.uid });
        sd.stage[i]!.pendingEntry = true;
      }
    }
    if (alive(sd.bench) && sd.bench.hp < sd.bench.maxHp) {
      const amt = Math.min(RULES.benchHeal, sd.bench.maxHp - sd.bench.hp);
      sd.bench.hp += amt;
      ev.push({ t: 'rest', side, uid: sd.bench.uid, amount: amt });
    }
    for (const u of [...sd.stage, sd.bench]) {
      if (!u) continue;
      u.charged = f.focusing.has(u.uid) || (RULES.chargeKeeps && u.charged && !f.usedCharge.has(u.uid));
      u.guardStreak = f.guarded.has(u.uid) ? u.guardStreak + 1 : 0;
      u.bound = f.boundNext.has(u.uid);
    }
  }

  const lost: [boolean, boolean] = [s.sides[0].ko >= RULES.koToWin, s.sides[1].ko >= RULES.koToWin];
  const byHp = () => {
    const hp = [totalHp(s.sides[0]), totalHp(s.sides[1])];
    return hp[0] === hp[1] ? 'draw' : hp[0] > hp[1] ? 0 : 1;
  };
  if (lost[0] && lost[1]) {
    // 같은 라운드에 둘 다 3명째가 쓰러지면 남은 HP로 판정
    s.winner = byHp();
    s.endReason = 'hp';
  } else if (lost[0] || lost[1]) {
    s.winner = lost[0] ? 1 : 0;
    s.endReason = 'ko';
  } else if (s.round >= RULES.maxRounds) {
    s.winner = byHp();
    s.endReason = 'hp';
  }
  const report: RoundReport = { round: s.round, orders: [orders0, orders1], events: ev };
  s.reports = [...s.reports.slice(-9), report];
  if (s.winner === null) s.round++;
  return { state: s, report };
}

/** 남은 HP 합(판정용) */
export function totalHp(sd: SideState): number {
  return [...sd.stage, sd.bench].reduce((t, u) => t + (alive(u) ? u.hp : 0), 0);
}
