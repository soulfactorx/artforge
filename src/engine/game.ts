// 규칙 엔진: 턴 진행, 효과 해석, 승패 판정. 순수 함수 + 시드 난수로 결정론적입니다.
// 모든 액션은 새 상태를 돌려주므로 리플레이와 이후 서버 판정에 그대로 쓸 수 있습니다.
import { isUnit } from './budget';
import { needsChoice } from './designer';
import { ELEMENT_LABEL } from './labels';
import { nextRandom } from './rng';
import type { Card, Effect, Keyword, LeaderDef, MutatorId, Rules, TargetKind } from './types';
import { DAWN_STONE } from '../data/samples';
import { MUTATOR_IDS, MUTATORS } from '../data/mutators';

export type PlayerId = 0 | 1;
export type Row = 'front' | 'back';

export interface HandCard {
  iid: string;
  card: Card;
}

export interface Unit {
  uid: string;
  owner: PlayerId;
  card: Card;
  attack: number;
  health: number;
  maxHealth: number;
  keywords: Keyword[];
  barrier: boolean;
  frozenUntil: number;
  summonedTurn: number;
  attacksUsed: number;
  movedTurn: number;
  growthLeft: number;
  tags: string[];
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  isAI: boolean;
  leader: LeaderDef;
  hp: number;
  maxHp: number;
  armor: number;
  deck: HandCard[];
  hand: HandCard[];
  front: (Unit | null)[];
  back: (Unit | null)[];
  ether: number;
  maxEther: number;
  skillUsedTurn: number;
  fatigue: number;
  graveyard: Card[];
}

export interface GameState {
  rules: Rules;
  players: [PlayerState, PlayerState];
  current: PlayerId;
  /** 전체 턴 번호(양쪽 합산, 1부터) */
  turn: number;
  rng: number;
  seq: number;
  winner: PlayerId | 'draw' | null;
  log: string[];
  /** 지금 켜져 있는 변이 규칙 */
  mutators: MutatorId[];
}

export type TargetRef = { kind: 'leader'; player: PlayerId } | { kind: 'unit'; uid: string };

export type GameAction =
  | { type: 'play'; iid: string; slot?: { row: Row; index: number }; target?: TargetRef }
  | { type: 'attack'; uid: string; target: TargetRef }
  | { type: 'move'; uid: string; slot: { row: Row; index: number } }
  | { type: 'skill'; target?: TargetRef }
  | { type: 'endTurn' };

export interface PlayerSetup {
  name: string;
  leader: LeaderDef;
  deck: Card[];
  isAI?: boolean;
}

// ───────────────────────── 유틸

function rand(s: GameState): number {
  const [v, n] = nextRandom(s.rng);
  s.rng = n;
  return v;
}

function uid(s: GameState, p: string) {
  s.seq += 1;
  return `${p}${s.seq}`;
}

const other = (p: PlayerId): PlayerId => (p === 0 ? 1 : 0);

export function units(p: PlayerState): Unit[] {
  return [...p.front, ...p.back].filter((u): u is Unit => !!u);
}

export function findUnit(s: GameState, id: string): { unit: Unit; player: PlayerState; row: Row; index: number } | null {
  for (const player of s.players) {
    for (const row of ['front', 'back'] as Row[]) {
      const idx = player[row].findIndex((u) => u?.uid === id);
      if (idx >= 0) return { unit: player[row][idx]!, player, row, index: idx };
    }
  }
  return null;
}

function log(s: GameState, msg: string) {
  s.log.push(msg);
  if (s.log.length > 200) s.log.shift();
}

const has = (u: Unit, k: Keyword) => u.keywords.includes(k);

function capHealth(s: GameState, u: Unit) {
  if (!s.mutators.includes('smallGiants')) return;
  u.maxHealth = Math.min(5, u.maxHealth);
  u.health = Math.min(u.maxHealth, u.health);
}

// ───────────────────────── 시작

export function createGame(rules: Rules, a: PlayerSetup, b: PlayerSetup, seed: number): GameState {
  const s: GameState = {
    rules,
    players: [null as unknown as PlayerState, null as unknown as PlayerState],
    current: 0,
    turn: 0,
    rng: seed >>> 0,
    seq: 0,
    winner: null,
    log: [],
    mutators: [...(rules.mutators ?? [])],
  };
  const mk = (id: PlayerId, setup: PlayerSetup): PlayerState => ({
    id,
    name: setup.name,
    isAI: !!setup.isAI,
    leader: setup.leader,
    hp: rules.leaderHp,
    maxHp: rules.leaderHp,
    armor: 0,
    deck: setup.deck.map((card) => ({ iid: uid(s, 'h'), card })),
    hand: [],
    front: Array(rules.frontSlots).fill(null),
    back: Array(rules.backSlots).fill(null),
    ether: 0,
    maxEther: Math.max(0, rules.startEther - rules.etherPerTurn),
    skillUsedTurn: -1,
    fatigue: 0,
    graveyard: [],
  });
  s.players = [mk(0, a), mk(1, b)];
  for (const p of s.players) {
    for (let i = p.deck.length - 1; i > 0; i--) {
      const j = Math.floor(rand(s) * (i + 1));
      [p.deck[i], p.deck[j]] = [p.deck[j], p.deck[i]];
    }
  }
  // 선공은 무작위
  s.current = rand(s) < 0.5 ? 0 : 1;
  const first = s.players[s.current];
  const second = s.players[other(s.current)];
  for (let i = 0; i < rules.startHandFirst; i++) draw(s, first);
  for (let i = 0; i < rules.startHandSecond; i++) draw(s, second);
  second.hand.push({ iid: uid(s, 'h'), card: DAWN_STONE });
  log(s, `${first.name} 선공, ${second.name} 후공(여명석 지급)`);
  startTurn(s);
  return s;
}

function draw(s: GameState, p: PlayerState) {
  const c = p.deck.shift();
  if (!c) {
    p.fatigue += 1;
    log(s, `${p.name}: 덱 소진, 피해 ${p.fatigue}`);
    damageLeader(s, p, p.fatigue);
    return;
  }
  if (p.hand.length >= s.rules.handLimit) {
    log(s, `${p.name}: 손패가 가득 차 ${c.card.name} 소멸`);
    p.graveyard.push(c.card);
    return;
  }
  p.hand.push(c);
}

function startTurn(s: GameState) {
  s.turn += 1;
  const p = s.players[s.current];
  const chaos = s.rules.chaosEvery ?? 0;
  if (chaos > 0 && s.turn > 1 && (s.turn - 1) % (chaos * 2) === 0) {
    const left = MUTATOR_IDS.filter((m) => !s.mutators.includes(m));
    if (left.length) {
      const m = left[Math.floor(rand(s) * left.length)];
      s.mutators.push(m);
      log(s, `변이 규칙 추가: ${MUTATORS[m].name} (${MUTATORS[m].rule})`);
    }
  }
  p.maxEther = Math.min(s.rules.maxEther, p.maxEther + s.rules.etherPerTurn);
  p.ether = p.maxEther + (s.mutators.includes('abundance') ? 1 : 0);
  const draws = s.rules.drawPerTurn + (s.mutators.includes('doubleDraw') ? 1 : 0);
  for (let i = 0; i < draws; i++) draw(s, p);
  for (const u of units(p)) u.attacksUsed = 0;
  for (const u of units(p)) for (const e of u.card.effects) if (e.trigger === 'turnStart') resolveEffect(s, p.id, e, u);
  checkWinner(s);
}

function endTurn(s: GameState) {
  const p = s.players[s.current];
  for (const u of units(p)) {
    if (has(u, 'growth') && u.growthLeft > 0) {
      u.growthLeft -= 1;
      u.attack += 1;
      u.health += 1;
      u.maxHealth += 1;
      capHealth(s, u);
    }
    for (const e of u.card.effects) if (e.trigger === 'turnEnd') resolveEffect(s, p.id, e, u);
  }
  s.current = other(s.current);
  if (!checkWinner(s)) startTurn(s);
}

// ───────────────────────── 판정 도우미

function checkWinner(s: GameState): boolean {
  const [a, b] = s.players;
  if (a.hp <= 0 && b.hp <= 0) s.winner = 'draw';
  else if (a.hp <= 0) s.winner = 1;
  else if (b.hp <= 0) s.winner = 0;
  if (s.winner !== null) log(s, s.winner === 'draw' ? '무승부!' : `${s.players[s.winner].name} 승리!`);
  return s.winner !== null;
}

function damageLeader(s: GameState, p: PlayerState, n: number): number {
  if (n <= 0) return 0;
  const absorbed = Math.min(p.armor, n);
  p.armor -= absorbed;
  p.hp -= n - absorbed;
  return n;
}

function damageUnit(s: GameState, u: Unit, n: number): number {
  if (n <= 0) return 0;
  if (u.barrier) {
    u.barrier = false;
    log(s, `${u.card.name}의 방벽이 피해를 막음`);
    return 0;
  }
  u.health -= n;
  return n;
}

function cleanupDead(s: GameState) {
  let any = true;
  while (any) {
    any = false;
    for (const p of s.players) {
      for (const row of ['front', 'back'] as Row[]) {
        p[row].forEach((u, i) => {
          if (u && u.health <= 0) {
            any = true;
            p[row][i] = null;
            if (u.card.source !== 'token') p.graveyard.push(u.card);
            log(s, `${u.card.name} 파괴`);
            for (const e of u.card.effects) if (e.trigger === 'death') resolveEffect(s, p.id, e, u);
          }
        });
      }
    }
  }
}

function emptySlots(p: PlayerState): { row: Row; index: number }[] {
  const out: { row: Row; index: number }[] = [];
  p.front.forEach((u, i) => !u && out.push({ row: 'front', index: i }));
  p.back.forEach((u, i) => !u && out.push({ row: 'back', index: i }));
  return out;
}

function makeUnit(s: GameState, owner: PlayerId, card: Card): Unit {
  let attack = card.attack;
  let health = card.health;
  if (s.mutators.includes('swap')) [attack, health] = [health, Math.max(1, attack)];
  if (s.mutators.includes('glassCannon')) {
    attack += 1;
    health = Math.max(1, health - 1);
  }
  if (s.mutators.includes('smallGiants')) health = Math.min(5, health);
  return {
    uid: uid(s, 'u'),
    owner,
    card,
    attack,
    health,
    maxHealth: health,
    keywords: [...card.keywords],
    barrier: card.keywords.includes('barrier'),
    frozenUntil: 0,
    summonedTurn: s.turn,
    attacksUsed: 0,
    movedTurn: -1,
    growthLeft: card.keywords.includes('growth') ? 3 : 0,
    tags: card.tags,
  };
}

/** 대상 지정 가능한(위장 제외) 적 */
function targetableEnemyUnits(s: GameState, me: PlayerId): Unit[] {
  return units(s.players[other(me)]).filter((u) => !has(u, 'stealth'));
}

/** 효과/스킬에서 플레이어가 골라야 하는 대상 목록 */
export function equipTargets(s: GameState, me: PlayerId): TargetRef[] {
  return units(s.players[me])
    .filter((u) => u.card.category === 'character')
    .map((u) => ({ kind: 'unit', uid: u.uid }));
}

export function choiceTargets(s: GameState, me: PlayerId, target: TargetKind, self?: Unit): TargetRef[] {
  const enemyUnits = targetableEnemyUnits(s, me).map((u) => ({ kind: 'unit', uid: u.uid }) as TargetRef);
  switch (target) {
    case 'chosenEnemy':
      return [...enemyUnits, { kind: 'leader', player: other(me) }];
    case 'chosenEnemyUnit':
      return enemyUnits;
    case 'chosenAllyUnit':
      return units(s.players[me])
        .filter((u) => u !== self)
        .map((u) => ({ kind: 'unit', uid: u.uid }));
    default:
      return [];
  }
}

function sameTarget(a: TargetRef, b: TargetRef) {
  return a.kind === b.kind && (a.kind === 'leader' ? a.player === (b as { player: PlayerId }).player : a.uid === (b as { uid: string }).uid);
}

// ───────────────────────── 효과 해석

function resolveEffect(s: GameState, me: PlayerId, e: Effect, self?: Unit, chosen?: TargetRef) {
  const mine = s.players[me];
  const foe = s.players[other(me)];
  let repeat = 1;
  if (e.condition.type === 'allyTag') {
    const tag = e.condition.tag;
    const ok = units(mine).some((u) => u !== self && u.tags.includes(tag));
    if (!ok) return;
    if (s.rules.tagSynergy <= 0) return;
    repeat = Math.max(1, Math.round(s.rules.tagSynergy));
  }
  for (let r = 0; r < repeat; r++) applyOnce(s, me, e, mine, foe, self, chosen);
  cleanupDead(s);
}

type Hit = { unit?: Unit; leader?: PlayerState };

function resolveTargets(s: GameState, me: PlayerId, e: Effect, mine: PlayerState, foe: PlayerState, self?: Unit, chosen?: TargetRef): Hit[] {
  const fromRef = (t: TargetRef): Hit | null => {
    if (t.kind === 'leader') return { leader: s.players[t.player] };
    const f = findUnit(s, t.uid);
    return f ? { unit: f.unit } : null;
  };
  const pickRandom = <T,>(arr: T[]): T[] => (arr.length ? [arr[Math.floor(rand(s) * arr.length)]] : []);
  switch (e.target) {
    case 'self':
      return self ? [{ unit: self }] : [];
    case 'chosenEnemy':
    case 'chosenEnemyUnit':
    case 'chosenAllyUnit': {
      const valid = choiceTargets(s, me, e.target, self);
      const t = chosen && valid.some((v) => sameTarget(v, chosen)) ? chosen : valid[0];
      if (!t) return [];
      const h = fromRef(t);
      return h ? [h] : [];
    }
    case 'randomEnemy':
      return pickRandom([...units(foe).map((u) => ({ unit: u }) as Hit), { leader: foe }]);
    case 'randomEnemyUnit':
      return pickRandom(units(foe).map((u) => ({ unit: u })));
    case 'randomAllyUnit':
      return pickRandom(units(mine).filter((u) => u !== self || e.trigger === 'death').filter((u) => u.health > 0).map((u) => ({ unit: u })));
    case 'enemyLeader':
      return [{ leader: foe }];
    case 'myLeader':
      return [{ leader: mine }];
    case 'allEnemyUnits':
      return units(foe).map((u) => ({ unit: u }));
    case 'allAllyUnits':
      return units(mine).map((u) => ({ unit: u }));
    case 'allyTagUnits':
      return units(mine)
        .filter((u) => (e.tag ? u.tags.includes(e.tag) : true))
        .map((u) => ({ unit: u }));
    case 'none':
      return [];
  }
}

function applyOnce(s: GameState, me: PlayerId, e: Effect, mine: PlayerState, foe: PlayerState, self?: Unit, chosen?: TargetRef) {
  const hits = resolveTargets(s, me, e, mine, foe, self, chosen);
  const name = (h: Hit) => (h.unit ? h.unit.card.name : `${h.leader!.name} 리더`);
  switch (e.action) {
    case 'damage':
      for (const h of hits) {
        if (h.unit) damageUnit(s, h.unit, e.amount);
        else if (h.leader) damageLeader(s, h.leader, e.amount);
        log(s, `${name(h)}에게 피해 ${e.amount}`);
      }
      break;
    case 'heal':
      for (const h of hits) {
        if (h.unit) h.unit.health = Math.min(h.unit.maxHealth, h.unit.health + e.amount);
        else if (h.leader) h.leader.hp = Math.min(h.leader.maxHp, h.leader.hp + e.amount);
        log(s, `${name(h)} 체력 ${e.amount} 회복`);
      }
      break;
    case 'draw':
      for (let i = 0; i < e.amount; i++) draw(s, mine);
      log(s, `${mine.name}: 카드 ${e.amount}장 드로우`);
      break;
    case 'buff':
      for (const h of hits) {
        if (!h.unit) continue;
        h.unit.attack += e.amount;
        h.unit.health += e.amount2 ?? 0;
        h.unit.maxHealth += e.amount2 ?? 0;
        capHealth(s, h.unit);
        log(s, `${name(h)} +${e.amount}/+${e.amount2 ?? 0}`);
      }
      break;
    case 'debuff':
      for (const h of hits) {
        if (!h.unit) continue;
        h.unit.attack = Math.max(0, h.unit.attack - e.amount);
        log(s, `${name(h)} 공격력 -${e.amount}`);
      }
      break;
    case 'summon': {
      const token: Card = {
        id: `token_${e.amount2 ?? 1}_${e.amount3 ?? 1}`,
        name: '토큰',
        category: 'beast',
        element: self?.card.element ?? mine.leader.element,
        cost: 0,
        attack: e.amount2 ?? 1,
        health: e.amount3 ?? 1,
        rarity: 'common',
        keywords: [],
        effects: [],
        tags: self?.card.tags.slice(0, 1) ?? [],
        flavor: '',
        source: 'token',
        emoji: self?.card.emoji ?? '✨',
        image: self?.card.image,
      };
      token.name = `${self ? self.card.name : ELEMENT_LABEL[token.element]}의 분신`;
      for (let i = 0; i < e.amount; i++) {
        const slot = emptySlots(mine)[0];
        if (!slot) break;
        mine[slot.row][slot.index] = makeUnit(s, me, token);
      }
      log(s, `${mine.name}: ${token.attack}/${token.health} 토큰 소환`);
      break;
    }
    case 'freeze':
      for (const h of hits) {
        if (!h.unit) continue;
        // 소유자의 다음 턴이 끝날 때까지 공격 불가
        h.unit.frozenUntil = h.unit.owner === s.current ? s.turn + 2 : s.turn + 1;
        log(s, `${name(h)} 빙결`);
      }
      break;
    case 'grantBarrier':
      for (const h of hits) {
        if (!h.unit) continue;
        h.unit.barrier = true;
        log(s, `${name(h)}에게 방벽`);
      }
      break;
    case 'bounce':
      for (const h of hits) {
        if (!h.unit) continue;
        const f = findUnit(s, h.unit.uid);
        if (!f) continue;
        f.player[f.row][f.index] = null;
        if (h.unit.card.source !== 'token' && f.player.hand.length < s.rules.handLimit) f.player.hand.push({ iid: uid(s, 'h'), card: h.unit.card });
        log(s, `${name(h)}을(를) 손으로 되돌림`);
      }
      break;
    case 'destroy':
      for (const h of hits) {
        if (!h.unit) continue;
        h.unit.health = 0;
        h.unit.barrier = false;
        log(s, `${name(h)} 파괴 효과`);
      }
      break;
    case 'gainEther':
      mine.ether += e.amount;
      log(s, `${mine.name}: 에테르 +${e.amount}`);
      break;
    case 'armor':
      mine.armor += e.amount;
      log(s, `${mine.name}: 방어도 +${e.amount}`);
      break;
  }
}

// ───────────────────────── 공격 규칙

export function canAttack(s: GameState, u: Unit): boolean {
  if (u.owner !== s.current || s.winner !== null) return false;
  if (u.attack <= 0) return false;
  if (u.frozenUntil >= s.turn) return false;
  if (u.movedTurn === s.turn) return false;
  const f = findUnit(s, u.uid);
  if (!f) return false;
  if (f.row === 'back' && !has(u, 'ranged')) return false;
  if (u.attacksUsed >= 1) return false;
  return attackTargets(s, u).length > 0;
}

export function attackTargets(s: GameState, u: Unit): TargetRef[] {
  const foe = s.players[other(u.owner)];
  const fresh = u.summonedTurn === s.turn;
  if (fresh && !has(u, 'charge') && !has(u, 'rush')) return [];
  const ranged = has(u, 'ranged');
  const frontUnits = foe.front.filter((x): x is Unit => !!x);
  let cands: Unit[];
  let leaderOk: boolean;
  if (ranged) {
    cands = units(foe);
    leaderOk = true;
  } else if (frontUnits.length > 0) {
    cands = frontUnits;
    leaderOk = false;
  } else {
    cands = units(foe);
    leaderOk = true;
  }
  cands = cands.filter((x) => !has(x, 'stealth'));
  const guards = cands.filter((x) => has(x, 'guard'));
  if (guards.length) {
    cands = guards;
    leaderOk = false;
  }
  if (fresh && !has(u, 'charge')) leaderOk = false; // 기습: 유닛만
  const out: TargetRef[] = cands.map((x) => ({ kind: 'unit', uid: x.uid }));
  if (leaderOk) out.push({ kind: 'leader', player: foe.id });
  return out;
}

// ───────────────────────── 카드 사용

/** 규칙(카테고리 보정)과 변이 규칙(마지막 빛)을 반영한 실제 코스트 */
export function effectiveCost(s: GameState, card: Card, player: PlayerId = s.current): number {
  if (card.source === 'token') return card.cost;
  let c = card.cost + (s.rules.costMod?.[card.category] ?? 0);
  if (s.mutators.includes('lastLight') && s.players[player].hp <= 10) c -= 1;
  return Math.max(card.category === 'spell' && card.cost > 0 ? 1 : 0, c);
}

export function playableSlots(s: GameState, card: Card): { row: Row; index: number }[] {
  if (!isUnit(card.category)) return [];
  return emptySlots(s.players[s.current]);
}

/** 카드를 낼 때 골라야 하는 대상(없으면 빈 배열) */
export function playTargets(s: GameState, card: Card): TargetRef[] {
  const me = s.current;
  // 장비는 캐릭터에게만 장착합니다(키우는 영웅)
  if (card.category === 'equipment') return equipTargets(s, me);
  const choice = card.effects.find((e) => e.trigger === 'play' && needsChoice(e));
  if (!choice) return [];
  return choiceTargets(s, me, choice.target);
}

export function canPlay(s: GameState, hc: HandCard): boolean {
  const p = s.players[s.current];
  if (s.winner !== null || effectiveCost(s, hc.card) > p.ether) return false;
  if (isUnit(hc.card.category)) return playableSlots(s, hc.card).length > 0;
  if (hc.card.category === 'equipment') return equipTargets(s, s.current).length > 0;
  // 대상 지정 마법은 대상이 있어야 함
  const choice = hc.card.effects.find((e) => needsChoice(e));
  if (choice && hc.card.category === 'spell') return choiceTargets(s, s.current, choice.target).length > 0;
  return true;
}

export function canUseSkill(s: GameState): boolean {
  const p = s.players[s.current];
  if (s.winner !== null || p.skillUsedTurn === s.turn || p.ether < s.rules.skillCost) return false;
  if (needsChoice(p.leader.skill)) return choiceTargets(s, s.current, p.leader.skill.target).length > 0;
  return true;
}

// ───────────────────────── 액션 적용

export class IllegalAction extends Error {}

export function applyAction(prev: GameState, action: GameAction): GameState {
  if (prev.winner !== null) throw new IllegalAction('게임이 끝났습니다');
  const s: GameState = structuredClone(prev);
  const me = s.current;
  const p = s.players[me];

  switch (action.type) {
    case 'endTurn':
      log(s, `${p.name} 턴 종료`);
      endTurn(s);
      return s;

    case 'play': {
      const idx = p.hand.findIndex((h) => h.iid === action.iid);
      if (idx < 0) throw new IllegalAction('손패에 없는 카드');
      const hc = p.hand[idx];
      if (!canPlay(s, hc)) throw new IllegalAction('낼 수 없는 카드');
      const card = hc.card;
      if (isUnit(card.category)) {
        const slot = action.slot ?? playableSlots(s, card)[0];
        if (!slot || p[slot.row][slot.index]) throw new IllegalAction('빈 칸이 아님');
        p.ether -= effectiveCost(s, card);
        p.hand.splice(idx, 1);
        const u = makeUnit(s, me, card);
        p[slot.row][slot.index] = u;
        log(s, `${p.name}: ${card.name} 소환(${slot.row === 'front' ? '전열' : '후열'})`);
        for (const e of card.effects) if (e.trigger === 'play') resolveEffect(s, me, e, u, action.target);
      } else if (card.category === 'equipment') {
        const targets = playTargets(s, card);
        const t = action.target && targets.some((x) => sameTarget(x, action.target!)) ? action.target : targets[0];
        if (!t || t.kind !== 'unit') throw new IllegalAction('장착할 캐릭터가 필요');
        const f = findUnit(s, t.uid)!;
        p.ether -= effectiveCost(s, card);
        p.hand.splice(idx, 1);
        f.unit.attack += card.attack;
        f.unit.health += card.health;
        f.unit.maxHealth += card.health;
        capHealth(s, f.unit);
        for (const k of card.keywords) {
          if (!f.unit.keywords.includes(k)) f.unit.keywords.push(k);
          if (k === 'barrier') f.unit.barrier = true;
        }
        p.graveyard.push(card);
        log(s, `${p.name}: ${f.unit.card.name}에게 ${card.name} 장착`);
      } else {
        p.ether -= effectiveCost(s, card);
        p.hand.splice(idx, 1);
        log(s, `${p.name}: ${card.name} 사용`);
        for (const e of card.effects) resolveEffect(s, me, e, undefined, action.target);
        if (card.source !== 'token') p.graveyard.push(card);
      }
      checkWinner(s);
      return s;
    }

    case 'attack': {
      const f = findUnit(s, action.uid);
      if (!f || f.unit.owner !== me) throw new IllegalAction('내 유닛이 아님');
      const u = f.unit;
      if (!canAttack(s, u)) throw new IllegalAction('공격할 수 없음');
      const legal = attackTargets(s, u);
      if (!legal.some((t) => sameTarget(t, action.target))) throw new IllegalAction('공격할 수 없는 대상');
      u.attacksUsed += 1;
      if (has(u, 'stealth')) u.keywords = u.keywords.filter((k) => k !== 'stealth');
      let dealt = 0;
      if (action.target.kind === 'leader') {
        const foe = s.players[action.target.player];
        dealt = damageLeader(s, foe, u.attack);
        log(s, `${u.card.name} → ${foe.name} 리더 ${u.attack} 피해`);
      } else {
        const t = findUnit(s, action.target.uid)!.unit;
        dealt = damageUnit(s, t, u.attack);
        if (!has(u, 'ranged')) damageUnit(s, u, t.attack);
        log(s, `${u.card.name} → ${t.card.name} 공격`);
      }
      if (has(u, 'lifesteal') && dealt > 0) p.hp = Math.min(p.maxHp, p.hp + dealt);
      cleanupDead(s);
      checkWinner(s);
      return s;
    }

    case 'move': {
      const f = findUnit(s, action.uid);
      if (!f || f.unit.owner !== me) throw new IllegalAction('내 유닛이 아님');
      if (p.ether < s.rules.moveCost) throw new IllegalAction('에테르 부족');
      if (f.row === action.slot.row) throw new IllegalAction('다른 열로만 이동');
      if (f.unit.attacksUsed > 0) throw new IllegalAction('공격한 유닛은 이동 불가');
      if (p[action.slot.row][action.slot.index]) throw new IllegalAction('빈 칸이 아님');
      p.ether -= s.rules.moveCost;
      p[f.row][f.index] = null;
      p[action.slot.row][action.slot.index] = f.unit;
      f.unit.movedTurn = s.turn;
      log(s, `${f.unit.card.name} ${action.slot.row === 'front' ? '전열' : '후열'}로 이동`);
      return s;
    }

    case 'skill': {
      if (!canUseSkill(s)) throw new IllegalAction('리더 스킬 사용 불가');
      p.ether -= s.rules.skillCost;
      p.skillUsedTurn = s.turn;
      log(s, `${p.name}: 리더 스킬 ${p.leader.skillName}`);
      resolveEffect(s, me, p.leader.skill, undefined, action.target);
      checkWinner(s);
      return s;
    }
  }
}
