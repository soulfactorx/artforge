// 규칙 엔진: 턴 진행, 효과 해석, 승패 판정. 순수 함수 + 시드 난수로 결정론적입니다.
// 모든 액션은 새 상태를 돌려주므로 리플레이와 이후 서버 판정에 그대로 쓸 수 있습니다.
import { isUnit } from './budget';
import { needsChoice } from './designer';
import { ELEMENT_LABEL } from './labels';
import { nextRandom } from './rng';
import { roll, type DiceSpec, type DieFace, type ReadMode } from './dice';
import { comebackLow, comebackGap, comebackMult, COMEBACK_HP_GAP, effectLabel, isBadEffect, moduleOf, multFor, RAW_HEALTH_MULT, rowFor, scaledPower, specOf, type ModuleConfig, type TableRow } from './modules';
import { distribution, valueRange } from './dice';
import type { Card, Effect, Element, GameStyle, Keyword, LeaderDef, MutatorId, Rules, TargetKind } from './types';
import { DAWN_STONE } from '../data/samples';
import { MUTATOR_IDS, MUTATORS } from '../data/mutators';

export type PlayerId = 0 | 1;
/** 성장: 내 턴이 끝날 때 +1/+1을 몇 번 받는지 */
export const GROWTH_TURNS = 2;
/** 전장 칸 묶음. 전장은 한 줄이고 칸 위치는 효과가 없습니다(back은 예전 전열/후열 저장·규칙과의 호환용) */
export type Row = 'front' | 'back';

export interface HandCard {
  iid: string;
  card: Card;
  /** 에이스 카드 */
  ace?: boolean;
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
  /** 진화형: 진화했는지 */
  evolved?: boolean;
  /** 진화형: 이 턴에는 막 나왔어도 유닛을 공격할 수 있음 */
  rushTurn?: number;
  /** 대지 자원형: 이 턴에 막은 적이 있음 */
  blockedTurn?: number;
  /** 에이스: 각성했는지 */
  ace?: boolean;
  awakened?: boolean;
}

/** 제물 소환형: 덮어 둔 함정 */
export interface SetTrap {
  iid: string;
  card: Card;
  setTurn: number;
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
  /** 진화형: 남은 진화 포인트, 쓸 수 있게 되는 턴, 마지막으로 진화한 턴 */
  evo?: number;
  evoFrom?: number;
  evolvedTurn?: number;
  /** 제물 소환형: 이번 턴 일반 소환을 했는지(턴 번호), 덮어 둔 함정 */
  summonTurn?: number;
  traps?: SetTrap[];
  /** 대지 자원형: 깔아 둔 대지 수, 마지막으로 대지를 놓은 턴 */
  lands?: number;
  landTurn?: number;
  /** 행운 토큰: 남은 다시 굴리기, 최솟값 연속 횟수, 다음 굴림 보정 */
  luck?: number;
  lowStreak?: number;
  rollBonus?: number;
  /** 주사위 승리: 모은 토큰 */
  victoryTokens?: number;
  /** 코어 규칙: 멀리건을 아직 할 수 있음(첫 내 턴, 아무 행동 전) */
  mulligan?: boolean;
  /** 에이스가 이미 각성했음(한 판에 1번) */
  aceAwakened?: boolean;
}

/** 화면에 보여 줄 마지막 굴림 */
export interface LastRoll {
  seq: number;
  who: PlayerId;
  label: string;
  faces: DieFace[];
  value: number;
  text: string;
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
  /** 대지 자원형: 공격 선언 후 막는 쪽의 결정을 기다리는 중 */
  pending?: { kind: 'block'; attacker: string; defender: PlayerId } | null;
  /** 주사위: 마지막 굴림, 통계(굴린 횟수, 굴림이 바꾼 양, 기본 피해량) */
  lastRoll?: LastRoll;
  /** 최근 굴림들(화면에서 동시에 굴린 주사위를 함께 보여 줌) */
  rollFeed?: LastRoll[];
  /** 동시 굴림 배율: 마지막 전투에서 각 유닛에 뜬 배율 */
  lastClash?: { seq: number; hits: { uid: string; mult: number; power: number }[]; comeback?: { by: string; victim: string; barrier: boolean } };
  diceStats?: { rolls: number; swing: number; base: number };
  /** 에이스 각성 연출(화면이 seq가 바뀔 때 한 번 보여 줌) */
  awaken?: { seq: number; uid: string; player: PlayerId; name: string };
  /** 튜토리얼 번호(1~3). 판 안 도움을 항상 켭니다 */
  tutorial?: number;
}

export type TargetRef = { kind: 'leader'; player: PlayerId } | { kind: 'unit'; uid: string };

export type GameAction =
  | { type: 'play'; iid: string; slot?: { row: Row; index: number }; target?: TargetRef }
  | { type: 'attack'; uid: string; target: TargetRef }
  | { type: 'skill'; target?: TargetRef }
  | { type: 'evolve'; uid: string }
  | { type: 'set'; iid: string }
  | { type: 'block'; uid?: string }
  /** 코어 규칙: 첫 턴에 손패 일부를 덱에 넣고 같은 수만큼 다시 뽑기(1회) */
  | { type: 'mulligan'; iids: string[] }
  | { type: 'endTurn' };

export const styleOf = (s: GameState): GameStyle => s.rules.style ?? 'growth';
/** 지금 결정해야 하는 사람(막기 선택 중이면 막는 쪽) */
export const actor = (s: GameState): PlayerId => (s.pending ? s.pending.defender : s.current);
/** 화면 표시용 수치(제물 소환형은 배율을 곱함) */
export const shown = (s: GameState, n: number) => n * (s.rules.statScale ?? 1);
/** 제물 소환형: 코스트에 따른 필요한 제물 수 */
export const tributesNeeded = (cost: number) => (cost >= 7 ? 2 : cost >= 5 ? 1 : 0);

const LAND_NAME: Record<Element, string> = { fire: '화산 대지', water: '물가 대지', forest: '숲 대지', light: '빛의 평원', shadow: '그늘 늪', steel: '광맥 대지', neutral: '빈 들판' };
const LAND_EMOJI: Record<Element, string> = { fire: '🌋', water: '🏝️', forest: '🌲', light: '🌄', shadow: '🌫️', steel: '⛰️', neutral: '🌾' };
export function landCard(el: Element): Card {
  return {
    id: `land_${el}`,
    name: LAND_NAME[el],
    category: 'spell',
    element: el,
    cost: 0,
    attack: 0,
    health: 0,
    rarity: 'common',
    keywords: [],
    effects: [],
    tags: ['대지'],
    flavor: '한 턴에 한 장. 놓으면 최대 에테르 +1.',
    source: 'token',
    emoji: LAND_EMOJI[el],
    land: true,
  };
}

export interface PlayerSetup {
  name: string;
  leader: LeaderDef;
  deck: Card[];
  isAI?: boolean;
  /** 에이스 카드 id(코어 규칙) */
  ace?: string;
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
  const aces = [a.ace, b.ace];
  const style = rules.style ?? 'growth';
  if (style === 'land') {
    // 덱 두 장에 한 장꼴로 리더 속성의 대지를 섞습니다
    for (const p of s.players) {
      const n = Math.round(p.deck.length / 2);
      for (let i = 0; i < n; i++) p.deck.push({ iid: uid(s, 'h'), card: landCard(p.leader.element) });
      p.lands = 0;
      p.landTurn = -1;
    }
  }
  for (const p of s.players) {
    for (let i = p.deck.length - 1; i > 0; i--) {
      const j = Math.floor(rand(s) * (i + 1));
      [p.deck[i], p.deck[j]] = [p.deck[j], p.deck[i]];
    }
    // 에이스: 덱 위쪽 5장 안에 섞습니다
    const aceId = aces[p.id];
    const ai = aceId ? p.deck.findIndex((h) => h.card.id === aceId && isUnit(h.card.category)) : -1;
    if (ai >= 0) {
      const [h] = p.deck.splice(ai, 1);
      h.ace = true;
      p.deck.splice(Math.floor(rand(s) * Math.min(5, p.deck.length + 1)), 0, h);
    }
  }
  if (rules.core) for (const p of s.players) p.mulligan = true;
  const mods = rules.modules ?? [];
  if (mods.length) s.diceStats = { rolls: 0, swing: 0, base: 0 };
  const luck = moduleOf(rules, 'luck-token');
  if (luck) for (const p of s.players) p.luck = luck.n ?? 2;
  if (moduleOf(rules, 'dice-victory')) for (const p of s.players) p.victoryTokens = 0;
  // 선공은 무작위(선공 대결 모듈이면 주사위가 높은 쪽)
  const ini = moduleOf(rules, 'initiative');
  if (ini) {
    let decided = false;
    for (let i = 0; i < 6 && !decided; i++) {
      const a = rollDice(s, 0, specOf(ini), ini.read, '선공 대결').value;
      const b = rollDice(s, 1, specOf(ini), ini.read, '선공 대결').value;
      if (a !== b) {
        s.current = a > b ? 0 : 1;
        decided = true;
      }
    }
    if (!decided) s.current = rand(s) < 0.5 ? 0 : 1;
  } else s.current = rand(s) < 0.5 ? 0 : 1;
  const first = s.players[s.current];
  const second = s.players[other(s.current)];
  for (let i = 0; i < rules.startHandFirst; i++) draw(s, first);
  for (let i = 0; i < rules.startHandSecond; i++) draw(s, second);
  if (style === 'land') {
    // 첫 손패에 대지가 2장은 있도록 덱의 대지와 바꿔 줍니다
    for (const p of s.players) {
      let lands = p.hand.filter((h) => h.card.land).length;
      for (let i = 0; i < p.hand.length && lands < 2; i++) {
        if (p.hand[i].card.land) continue;
        const j = p.deck.findIndex((h) => h.card.land);
        if (j < 0) break;
        [p.hand[i], p.deck[j]] = [p.deck[j], p.hand[i]];
        lands++;
      }
    }
  }
  if (style === 'evolve') {
    first.evo = 2;
    first.evoFrom = 9; // 선공은 자기 5번째 턴부터
    second.evo = 3;
    second.evoFrom = 8; // 후공은 자기 4번째 턴부터
    first.evolvedTurn = second.evolvedTurn = -1;
  }
  if (style === 'tribute') {
    first.traps = [];
    second.traps = [];
    first.summonTurn = second.summonTurn = -1;
  }
  if (style === 'growth' || style === 'evolve') {
    second.hand.push({ iid: uid(s, 'h'), card: DAWN_STONE });
    log(s, `${first.name} 선공, ${second.name} 후공(여명석 지급)`);
  } else log(s, `${first.name} 선공, ${second.name} 후공`);
  startTurn(s);
  return s;
}

function draw(s: GameState, p: PlayerState) {
  const c = p.deck.shift();
  if (!c) {
    p.fatigue += 1;
    log(s, `${p.name}: 덱 소진, 피해 ${shown(s, p.fatigue)}`);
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
  const style = styleOf(s);
  if (style === 'tribute') {
    // 자원이 없는 방식: 에테르 제한이 없다고 보고 소환 횟수·제물로 조절합니다
    p.maxEther = 99;
    p.ether = 99;
  } else {
    if (style !== 'land') {
      let gain = s.rules.etherPerTurn;
      const de = moduleOf(s.rules, 'dice-ether');
      // 첫 턴은 시작 에테르 그대로, 그다음부터 주사위로 늘어나는 양을 정합니다
      if (de && p.maxEther >= s.rules.startEther) {
        const row = tableRoll(s, p.id, de, '주사위 에테르');
        gain = row?.effect?.kind === 'ether' ? row.effect.value : 0;
        swing(s, Math.abs(gain - s.rules.etherPerTurn));
      }
      p.maxEther = Math.min(s.rules.maxEther, p.maxEther + gain);
    }
    p.ether = p.maxEther + (s.mutators.includes('abundance') ? 1 : 0);
  }
  // 선공의 첫 턴은 드로우 없음(선공 이점 보정)
  const draws = s.turn === 1 ? 0 : s.rules.drawPerTurn + (s.mutators.includes('doubleDraw') ? 1 : 0);
  for (let i = 0; i < draws; i++) draw(s, p);
  turnStartModules(s, p);
  if (s.winner !== null) return;
  for (const u of units(p)) u.attacksUsed = 0;
  // 에이스 각성: 내 턴 시작에 보드에 살아 있으면 +2/+2(한 판에 1번)
  if (!p.aceAwakened) {
    const ace = units(p).find((u) => u.ace && !u.awakened);
    if (ace) {
      ace.awakened = true;
      p.aceAwakened = true;
      ace.attack += 2;
      ace.health += 2;
      ace.maxHealth += 2;
      s.awaken = { seq: s.seq + 1, uid: ace.uid, player: p.id, name: ace.card.name };
      s.seq += 1;
      log(s, `✨ ${p.name}의 에이스 ${ace.card.name} 각성! +2/+2`);
    }
  }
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
  // 동시 굴림 배율(원값): 공격력에 눈을 그대로 곱하므로 체력을 1d6 기대값만큼 올립니다
  if (moduleOf(s.rules, 'mult-dice')?.mode === 'raw') health = Math.max(1, Math.round(health * RAW_HEALTH_MULT));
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
    growthLeft: card.keywords.includes('growth') ? GROWTH_TURNS : 0,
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
        log(s, `${name(h)}에게 피해 ${shown(s, e.amount)}`);
      }
      break;
    case 'rollDamage':
      for (const h of hits) {
        const sides = e.amount2 ?? 6;
        const r = rollDice(s, me, { terms: [{ die: sides, count: e.amount }], bonus: 0 }, { type: 'sum' }, `${e.amount}d${sides}`);
        if (h.unit) damageUnit(s, h.unit, r.value);
        else if (h.leader) damageLeader(s, h.leader, r.value);
        log(s, `${name(h)}에게 피해 ${shown(s, r.value)}`);
      }
      break;
    case 'heal':
      for (const h of hits) {
        if (h.unit) h.unit.health = Math.min(h.unit.maxHealth, h.unit.health + e.amount);
        else if (h.leader) h.leader.hp = Math.min(h.leader.maxHp, h.leader.hp + e.amount);
        log(s, `${name(h)} 체력 ${shown(s, e.amount)} 회복`);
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
        log(s, `${name(h)} +${shown(s, e.amount)}/+${shown(s, e.amount2 ?? 0)}`);
      }
      break;
    case 'debuff':
      for (const h of hits) {
        if (!h.unit) continue;
        h.unit.attack = Math.max(0, h.unit.attack - e.amount);
        log(s, `${name(h)} 공격력 -${shown(s, e.amount)}`);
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
      log(s, `${mine.name}: ${shown(s, token.attack)}/${shown(s, token.health)} 토큰 소환`);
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
      log(s, `${mine.name}: 방어도 +${shown(s, e.amount)}`);
      break;
  }
}

// ───────────────────────── 공격 규칙

export function canAttack(s: GameState, u: Unit): boolean {
  if (u.owner !== s.current || s.winner !== null || s.pending) return false;
  if (styleOf(s) === 'tribute' && s.turn === 1) return false; // 첫 턴 선공은 공격 불가
  if (u.attack <= 0) return false;
  if (u.frozenUntil >= s.turn) return false;
  if (!findUnit(s, u.uid)) return false;
  if (u.attacksUsed >= 1) return false;
  return attackTargets(s, u).length > 0;
}

export function attackTargets(s: GameState, u: Unit): TargetRef[] {
  const foe = s.players[other(u.owner)];
  const style = styleOf(s);
  // 제물 소환형은 소환한 턴에도 바로 공격, 진화형은 진화하면 그 턴에 유닛 공격 가능
  const fresh = style !== 'tribute' && u.summonedTurn === s.turn;
  const rushNow = has(u, 'rush') || u.rushTurn === s.turn;
  if (style === 'land') {
    // 대지 자원형: 리더만 공격하고, 막을지는 상대가 정함. 기습도 돌격처럼 바로 공격
    if (fresh && !has(u, 'charge') && !has(u, 'rush')) return [];
    return [{ kind: 'leader', player: foe.id }];
  }
  if (fresh && !has(u, 'charge') && !rushNow) return [];
  // 전장은 한 줄: 위장하지 않은 적 유닛과 리더를 모두 칠 수 있고, 수호가 있으면 수호부터
  let cands = units(foe).filter((x) => !has(x, 'stealth'));
  let leaderOk = true;
  const guards = cands.filter((x) => has(x, 'guard'));
  if (guards.length) {
    cands = guards;
    leaderOk = false;
  }
  if (fresh && !has(u, 'charge')) leaderOk = false; // 기습·진화: 유닛만
  const out: TargetRef[] = cands.map((x) => ({ kind: 'unit', uid: x.uid }));
  if (leaderOk) out.push({ kind: 'leader', player: foe.id });
  return out;
}

/** 대지 자원형: 지금 공격을 막을 수 있는 유닛(빙결 아님, 이번 턴에 아직 안 막음. 수호는 몇 번이든) */
export function blockers(s: GameState): Unit[] {
  if (!s.pending) return [];
  const d = s.players[s.pending.defender];
  return units(d).filter((x) => x.frozenUntil < s.turn && (x.blockedTurn !== s.turn || has(x, 'guard')));
}

// ───────────────────────── 진화

export function canEvolve(s: GameState, u: Unit): boolean {
  if (styleOf(s) !== 'evolve' || s.winner !== null || s.pending) return false;
  const p = s.players[s.current];
  return u.owner === s.current && !u.evolved && (p.evo ?? 0) > 0 && s.turn >= (p.evoFrom ?? Infinity) && p.evolvedTurn !== s.turn;
}

/** 진화까지 남은 내 턴 수(0이면 지금 가능, 포인트가 없으면 null) */
export function evolveWait(s: GameState, p: PlayerId): number | null {
  const P = s.players[p];
  if ((P.evo ?? 0) <= 0 || P.evoFrom === undefined) return null;
  return Math.max(0, Math.ceil((P.evoFrom - s.turn) / 2));
}

// ───────────────────────── 카드 사용

/** 규칙(카테고리 보정)과 변이 규칙(마지막 빛)을 반영한 실제 코스트 */
export function effectiveCost(s: GameState, card: Card, player: PlayerId = s.current): number {
  if (card.source === 'token') return card.cost;
  if (styleOf(s) === 'tribute') return 0;
  let c = card.cost + (s.rules.costMod?.[card.category] ?? 0);
  if (s.mutators.includes('lastLight') && s.players[player].hp <= 10) c -= 1;
  return Math.max(card.category === 'spell' && card.cost > 0 ? 1 : 0, c);
}

/** 제물 소환형: 자동으로 고를 제물(가장 약한 유닛부터) */
export function autoTributes(s: GameState, card: Card): Unit[] | null {
  const need = tributesNeeded(card.cost);
  if (need === 0) return [];
  const mine = units(s.players[s.current]).sort((a, b) => a.attack + a.health - (b.attack + b.health));
  return mine.length >= need ? mine.slice(0, need) : null;
}

export function playableSlots(s: GameState, card: Card): { row: Row; index: number }[] {
  if (!isUnit(card.category) || s.pending) return [];
  const p = s.players[s.current];
  if (styleOf(s) === 'tribute') {
    if (p.summonTurn === s.turn) return [];
    const trib = autoTributes(s, card);
    if (!trib) return [];
    const freed = trib.map((u) => findUnit(s, u.uid)!).map((f) => ({ row: f.row, index: f.index }));
    return [...emptySlots(p), ...freed];
  }
  return emptySlots(p);
}

/** 카드를 낼 때 골라야 하는 대상(없으면 빈 배열) */
export function playTargets(s: GameState, card: Card): TargetRef[] {
  const me = actor(s);
  if (card.land) return [];
  // 장비는 캐릭터에게만 장착합니다(키우는 영웅)
  if (card.category === 'equipment') return equipTargets(s, me);
  const choice = card.effects.find((e) => e.trigger === 'play' && needsChoice(e));
  if (!choice) return [];
  return choiceTargets(s, me, choice.target);
}

export function canPlay(s: GameState, hc: HandCard): boolean {
  const me = actor(s);
  const p = s.players[me];
  if (s.winner !== null) return false;
  if (hc.card.land) return !s.pending && styleOf(s) === 'land' && p.landTurn !== s.turn;
  // 상대 턴(막기 선택 중)에는 마법만 즉시 쓸 수 있음
  if (s.pending && hc.card.category !== 'spell') return false;
  if (effectiveCost(s, hc.card, me) > p.ether) return false;
  if (isUnit(hc.card.category)) return playableSlots(s, hc.card).length > 0;
  if (hc.card.category === 'equipment') return equipTargets(s, me).length > 0;
  // 대상 지정 마법은 대상이 있어야 함
  const choice = hc.card.effects.find((e) => needsChoice(e));
  if (choice && hc.card.category === 'spell') return choiceTargets(s, me, choice.target).length > 0;
  return true;
}

/** 제물 소환형: 마법을 함정으로 덮어 둘 수 있는지 */
export function canSet(s: GameState, hc: HandCard): boolean {
  if (styleOf(s) !== 'tribute' || s.winner !== null || s.pending) return false;
  return hc.card.category === 'spell' && !hc.card.land && (s.players[s.current].traps?.length ?? 0) < 3;
}

export function canUseSkill(s: GameState): boolean {
  if (s.pending || s.rules.core) return false;
  const p = s.players[s.current];
  const cost = styleOf(s) === 'tribute' ? 0 : s.rules.skillCost;
  if (s.winner !== null || p.skillUsedTurn === s.turn || p.ether < cost) return false;
  if (needsChoice(p.leader.skill)) return choiceTargets(s, s.current, p.leader.skill.target).length > 0;
  return true;
}

// ───────────────────────── 액션 적용

export class IllegalAction extends Error {}

/** 공격하는 유닛과 맞는 유닛(또는 리더) 사이의 피해 처리 */
function strike(s: GameState, u: Unit, target: TargetRef, retaliate = true) {
  const p = s.players[u.owner];
  let dealt = 0;
  if (moduleOf(s.rules, 'no-counter')) retaliate = false;
  const mm = moduleOf(s.rules, 'mult-dice');
  let power: number;
  let counter: number | undefined;
  if (mm) {
    // 동시 굴림 배율: 유닛끼리 맞붙으면 양쪽이 함께 굴림. 원거리·리더 공격은 공격자만
    const tu = target.kind === 'unit' ? findUnit(s, target.uid)?.unit : undefined;
    const cb = mm.comeback ?? 'normal';
    const dA = tu ? tu.card.cost - u.card.cost : 0;
    const a = multRoll(s, u.owner, mm, u.card.name, dA);
    power = scaledPower(u.attack, a.mult);
    const hits = [{ uid: u.uid, mult: a.mult, power }];
    let d: ReturnType<typeof multRoll> | undefined;
    if (tu && retaliate) {
      d = multRoll(s, tu.owner, mm, tu.card.name, -dA);
      counter = scaledPower(tu.attack, d.mult);
      hits.push({ uid: tu.uid, mult: d.mult, power: counter });
      swing(s, Math.abs(counter - tu.attack));
      if (s.diceStats) s.diceStats.base += tu.attack;
    }
    swing(s, Math.abs(power - u.attack));
    s.lastClash = { seq: (s.lastClash?.seq ?? 0) + 1, hits };
    log(s, `배율: ${u.card.name} ×${a.mult} → ${shown(s, power)}${tu && d ? ` / ${tu.card.name} ×${d.mult} → ${shown(s, counter!)}` : ''}`);
    // 역전 일격: 코스트가 크게 낮은 쪽이 최대 눈, 강한 쪽이 낮은 눈이면 강한 유닛을 바로 파괴(방벽이면 방벽만)
    if (tu && d && cb !== 'off') {
      const gap = comebackGap(cb);
      const low = comebackLow(cb);
      const upset = (w: Unit, wr: ReturnType<typeof multRoll>, l: Unit, lr: ReturnType<typeof multRoll>, delta: number) =>
        w.card.cost > 0 && delta >= gap && wr.value >= wr.top && lr.value <= low;
      const winner = upset(u, a, tu, d, dA) ? u : upset(tu, d, u, a, -dA) ? tu : null;
      if (winner) {
        const victim = winner === u ? tu : u;
        const barrier = victim.barrier;
        if (barrier) victim.barrier = false;
        else victim.health = 0;
        s.lastClash.comeback = { by: winner.uid, victim: victim.uid, barrier };
        swing(s, 6);
        log(s, `⚡ 역전 일격! ${winner.card.name}이(가) ${victim.card.name}${barrier ? '의 방벽을 깨뜨림' : '을(를) 쓰러뜨림'}`);
        return;
      }
    }
  } else power = Math.max(0, u.attack + combatMod(s, u, target));
  if (s.diceStats) s.diceStats.base += u.attack;
  if (target.kind === 'leader') {
    const foe = s.players[target.player];
    dealt = damageLeader(s, foe, power);
    log(s, `${u.card.name} → ${foe.name} 리더 ${shown(s, power)} 피해`);
  } else {
    const t = findUnit(s, target.uid)!.unit;
    dealt = damageUnit(s, t, power);
    if (retaliate) damageUnit(s, u, counter ?? t.attack);
    log(s, `${u.card.name} → ${t.card.name} 공격${power !== u.attack ? ` (피해 ${shown(s, power)})` : ''}`);
  }
  if (has(u, 'lifesteal') && dealt > 0) p.hp = Math.min(p.maxHp, p.hp + dealt);
}

/** 제물 소환형: 공격받는 쪽에 덮어 둔 함정이 있으면 발동. 공격이 막혔으면 true */
function springTrap(s: GameState, attacker: Unit): boolean {
  const foe = s.players[other(attacker.owner)];
  const i = (foe.traps ?? []).findIndex((t) => t.setTurn < s.turn);
  if (i < 0) return false;
  const [trap] = foe.traps!.splice(i, 1);
  log(s, `${foe.name}: 함정 발동! ${trap.card.name}`);
  const ref: TargetRef = { kind: 'unit', uid: attacker.uid };
  for (const e of trap.card.effects) {
    const aimAtAttacker = e.target === 'chosenEnemy' || e.target === 'chosenEnemyUnit';
    resolveEffect(s, foe.id, e, undefined, aimAtAttacker ? ref : undefined);
  }
  foe.graveyard.push(trap.card);
  const f = findUnit(s, attacker.uid);
  if (!f || f.unit.frozenUntil >= s.turn || f.unit.attack <= 0) {
    log(s, '함정에 걸려 공격이 멈췄습니다');
    return true;
  }
  return false;
}

// ───────────────────────── 룰 모듈·주사위(8.5)

/** 주사위 굴리기: 게임 시드로 계산, 기록하고 화면용 마지막 굴림을 남깁니다 */
function rollDice(s: GameState, who: PlayerId, spec: DiceSpec, read: ReadMode, label: string) {
  const p = s.players[who];
  const r = roll(spec, read, () => rand(s), s.rules.customDice);
  let value = r.value;
  let text = r.text;
  if (p.rollBonus) {
    value += p.rollBonus;
    text += ` +${p.rollBonus}(행운 보정) = ${value}`;
    p.rollBonus = 0;
  }
  if (p.luck !== undefined) {
    // 최솟값이 2번 연속 나오면 다음 굴림 +1
    const allLow = r.faces.length > 0 && r.faces.every((f) => f.value <= 1);
    p.lowStreak = allLow ? (p.lowStreak ?? 0) + 1 : 0;
    if (p.lowStreak >= 2) {
      p.rollBonus = 1;
      p.lowStreak = 0;
    }
  }
  if (s.diceStats) s.diceStats.rolls += 1;
  s.lastRoll = { seq: (s.lastRoll?.seq ?? 0) + 1, who, label, faces: r.faces, value, text };
  s.rollFeed = [...(s.rollFeed ?? []), s.lastRoll].slice(-8);
  log(s, `🎲 ${p.name} ${label}: ${text}`);
  return { ...r, value, text };
}

function swing(s: GameState, n: number) {
  if (s.diceStats) s.diceStats.swing += Math.abs(n);
}

/** 모듈 주사위를 굴려 결과표 한 칸을 고릅니다. 나쁜 결과면 행운 토큰으로 자동 다시 굴림 */
function tableRoll(s: GameState, who: PlayerId, m: ModuleConfig, label: string): TableRow | undefined {
  const p = s.players[who];
  let row = rowFor(m, rollDice(s, who, specOf(m), m.read, label).value);
  if (isBadEffect(row?.effect, m.id) && (p.luck ?? 0) > 0) {
    p.luck! -= 1;
    log(s, `🍀 ${p.name}: 행운 토큰으로 다시 굴림(남은 ${p.luck})`);
    row = rowFor(m, rollDice(s, who, specOf(m), m.read, label).value);
  }
  if (row && (row.effect || row.label)) log(s, `→ ${row.label ? `${row.label}: ` : ''}${effectLabel(row.effect)}`);
  return row;
}

/** 동시 굴림 배율: 자기 주사위를 굴려 배율을 정합니다. 배율 1 미만이면 행운 토큰으로 자기 주사위만 다시 굴림 */
function multRoll(s: GameState, who: PlayerId, m: ModuleConfig, name: string, delta: number): { value: number; mult: number; top: number } {
  const p = s.players[who];
  const foe = s.players[other(who)];
  const cb = m.comeback ?? 'normal';
  const top = valueRange(distribution(specOf(m), m.read, s.rules.customDice))[1];
  // 역전 주사위: 내 리더 체력이 상대보다 10 이상 낮으면 두 번 굴려 높은 값
  const behind = cb !== 'off' && p.hp <= foe.hp - COMEBACK_HP_GAP;
  const once = () => {
    let v = rollDice(s, who, specOf(m), m.read, `배율 주사위(${name})`).value;
    if (behind) {
      const v2 = rollDice(s, who, specOf(m), m.read, `역전 주사위(${name})`).value;
      v = Math.max(v, v2);
    }
    const base = multFor(m, v);
    return { value: v, mult: m.mode === 'raw' ? base : comebackMult(base, v, top, delta, cb), top };
  };
  let r = once();
  if (r.mult < 1 && (p.luck ?? 0) > 0) {
    p.luck! -= 1;
    log(s, `🍀 ${p.name}: 행운 토큰으로 자기 주사위를 다시 굴림(남은 ${p.luck})`);
    r = once();
  }
  return r;
}

/** 턴 시작 모듈: 주사위 드로우, 턴 사건표, 주사위 승리 */
function turnStartModules(s: GameState, p: PlayerState) {
  const dd = moduleOf(s.rules, 'dice-draw');
  if (dd) {
    const row = tableRoll(s, p.id, dd, '주사위 드로우');
    const n = row?.effect?.kind === 'draw' ? row.effect.value : 0;
    for (let i = 0; i < n; i++) draw(s, p);
    swing(s, n * 2);
  }
  const ev = moduleOf(s.rules, 'event-table');
  if (ev) {
    const row = tableRoll(s, p.id, ev, '턴 사건');
    const e = row?.effect;
    if (e?.kind === 'card') {
      resolveEffect(s, p.id, e.effect);
      swing(s, 2);
    } else if (e?.kind === 'draw') {
      for (let i = 0; i < e.value; i++) draw(s, p);
      swing(s, e.value * 2);
    } else if (e?.kind === 'ether') {
      p.ether += e.value;
      swing(s, e.value);
    }
    cleanupDead(s);
    if (checkWinner(s)) return;
  }
  const dv = moduleOf(s.rules, 'dice-victory');
  if (dv) {
    const row = tableRoll(s, p.id, dv, '주사위 승리');
    if (row?.effect?.kind === 'token' && row.effect.value) {
      p.victoryTokens = Math.max(0, (p.victoryTokens ?? 0) + row.effect.value);
      log(s, `${p.name}: 승리 토큰 ${p.victoryTokens}/${dv.n ?? 3}`);
      swing(s, 3);
      if (p.victoryTokens >= (dv.n ?? 3)) {
        s.winner = p.id;
        log(s, `${p.name} 주사위 승리!`);
      }
    }
  }
}

/** 피해 계산 모듈: 전투 주사위, 공방 대결 */
function combatMod(s: GameState, u: Unit, target: TargetRef): number {
  const cd = moduleOf(s.rules, 'combat-dice');
  if (cd) {
    const row = tableRoll(s, u.owner, cd, `전투 주사위(${u.card.name})`);
    const v = row?.effect?.kind === 'damage' ? row.effect.value : 0;
    swing(s, v);
    return v;
  }
  const du = moduleOf(s.rules, 'duel');
  if (du) {
    const att = s.players[u.owner];
    const defId = other(u.owner);
    const def = s.players[defId];
    const t = target.kind === 'unit' ? findUnit(s, target.uid)?.unit : undefined;
    const guard = t ? Math.floor(t.health / 2) : Math.floor(def.armor / 2);
    let a = rollDice(s, u.owner, specOf(du), du.read, `공방 대결 공격(${u.card.name})`).value + u.attack;
    let d = rollDice(s, defId, specOf(du), du.read, `공방 대결 방어(${t ? t.card.name : '리더'})`).value + guard;
    let row = rowFor(du, a - d);
    const bad = (r: TableRow | undefined) => r?.effect?.kind === 'damage' ? r.effect.value : 0;
    if (bad(row) < 0 && (att.luck ?? 0) > 0) {
      att.luck! -= 1;
      log(s, `🍀 ${att.name}: 행운 토큰으로 다시 굴림(남은 ${att.luck})`);
      a = rollDice(s, u.owner, specOf(du), du.read, '공방 대결 공격').value + u.attack;
      row = rowFor(du, a - d);
    } else if (bad(row) > 0 && (def.luck ?? 0) > 0) {
      def.luck! -= 1;
      log(s, `🍀 ${def.name}: 행운 토큰으로 다시 굴림(남은 ${def.luck})`);
      d = rollDice(s, defId, specOf(du), du.read, '공방 대결 방어').value + guard;
      row = rowFor(du, a - d);
    }
    const v = bad(row);
    log(s, `공방 대결 ${a} vs ${d} → ${row?.label ? `${row.label}: ` : ''}${effectLabel(row?.effect ?? null)}`);
    swing(s, v);
    return v;
  }
  return 0;
}

export function applyAction(prev: GameState, action: GameAction): GameState {
  if (prev.winner !== null) throw new IllegalAction('게임이 끝났습니다');
  const s: GameState = structuredClone(prev);
  const me = actor(s);
  const p = s.players[me];
  const style = styleOf(s);
  if (s.pending && action.type !== 'block' && action.type !== 'play') throw new IllegalAction('상대 공격을 막을지 먼저 정하세요');

  if (action.type === 'mulligan') {
    if (!p.mulligan) throw new IllegalAction('멀리건은 첫 턴 시작에 한 번만');
    p.mulligan = false;
    const back = p.hand.filter((h) => action.iids.includes(h.iid) && h.card.id !== DAWN_STONE.id);
    p.hand = p.hand.filter((h) => !back.includes(h));
    // 새로 뽑은 뒤 돌려놓은 카드를 덱에 섞습니다(같은 카드를 다시 뽑지 않도록)
    for (let i = 0; i < back.length; i++) {
      const c = p.deck.shift();
      if (c) p.hand.push(c);
    }
    for (const h of back) p.deck.splice(Math.floor(rand(s) * (p.deck.length + 1)), 0, h);
    log(s, back.length ? `${p.name}: 카드 ${back.length}장 바꿈` : `${p.name}: 손패 그대로`);
    return s;
  }
  // 다른 행동을 하면 멀리건 기회는 사라집니다
  p.mulligan = false;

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
      if (card.land) {
        p.hand.splice(idx, 1);
        p.lands = (p.lands ?? 0) + 1;
        p.landTurn = s.turn;
        p.maxEther = Math.min(s.rules.maxEther, p.maxEther + 1);
        p.ether += 1;
        log(s, `${p.name}: ${card.name} 놓음(최대 에테르 ${p.maxEther})`);
        return s;
      }
      if (isUnit(card.category)) {
        const legal = playableSlots(s, card);
        const slot = action.slot && legal.some((x) => x.row === action.slot!.row && x.index === action.slot!.index) ? action.slot : legal[0];
        if (!slot) throw new IllegalAction('놓을 칸이 없음');
        if (style === 'tribute') {
          const trib = autoTributes(s, card) ?? [];
          for (const t of trib) {
            const f = findUnit(s, t.uid)!;
            p[f.row][f.index] = null;
            if (t.card.source !== 'token') p.graveyard.push(t.card);
          }
          if (trib.length) log(s, `${p.name}: ${trib.map((t) => t.card.name).join(', ')}을(를) 제물로 바침`);
          p.summonTurn = s.turn;
        }
        if (p[slot.row][slot.index]) throw new IllegalAction('빈 칸이 아님');
        p.ether -= effectiveCost(s, card);
        p.hand.splice(idx, 1);
        const u = makeUnit(s, me, card);
        if (hc.ace) u.ace = true;
        p[slot.row][slot.index] = u;
        log(s, `${p.name}: ${card.name} 소환`);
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
        p.ether -= effectiveCost(s, card, me);
        p.hand.splice(idx, 1);
        log(s, `${p.name}: ${card.name} 사용${s.pending ? '(즉시)' : ''}`);
        for (const e of card.effects) resolveEffect(s, me, e, undefined, action.target);
        if (card.source !== 'token') p.graveyard.push(card);
        // 막기 선택 중에 공격 유닛이 사라졌으면 공격은 무효
        if (s.pending && !findUnit(s, s.pending.attacker)) {
          log(s, '공격하던 유닛이 사라져 공격이 무효가 됐습니다');
          s.pending = null;
        }
      }
      checkWinner(s);
      return s;
    }

    case 'set': {
      const idx = p.hand.findIndex((h) => h.iid === action.iid);
      if (idx < 0) throw new IllegalAction('손패에 없는 카드');
      if (!canSet(s, p.hand[idx])) throw new IllegalAction('덮어 둘 수 없는 카드');
      const [hc] = p.hand.splice(idx, 1);
      (p.traps ??= []).push({ iid: hc.iid, card: hc.card, setTurn: s.turn });
      log(s, `${p.name}: 카드 한 장을 덮어 둠`);
      return s;
    }

    case 'evolve': {
      const f = findUnit(s, action.uid);
      if (!f || !canEvolve(s, f.unit)) throw new IllegalAction('진화할 수 없음');
      const u = f.unit;
      p.evo = (p.evo ?? 0) - 1;
      p.evolvedTurn = s.turn;
      u.evolved = true;
      u.attack += 2;
      u.health += 2;
      u.maxHealth += 2;
      capHealth(s, u);
      if (u.summonedTurn === s.turn) u.rushTurn = s.turn;
      log(s, `${p.name}: ${u.card.name} 진화! +2/+2 (남은 진화 ${p.evo})`);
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
      const sneaky = has(u, 'stealth');
      if (sneaky) u.keywords = u.keywords.filter((k) => k !== 'stealth');
      if (style === 'tribute' && springTrap(s, u)) {
        cleanupDead(s);
        checkWinner(s);
        return s;
      }
      if (style === 'land') {
        // 위장한 유닛의 공격은 막을 수 없음
        s.pending = { kind: 'block', attacker: u.uid, defender: other(me) };
        if (sneaky || blockers(s).length === 0) {
          s.pending = null;
          strike(s, u, action.target);
        } else {
          log(s, `${u.card.name} 공격 선언 → ${s.players[other(me)].name}이(가) 막을지 고릅니다`);
          return s;
        }
      } else strike(s, u, action.target, !has(u, 'ranged'));
      cleanupDead(s);
      checkWinner(s);
      return s;
    }

    case 'block': {
      if (!s.pending) throw new IllegalAction('막을 공격이 없음');
      const att = findUnit(s, s.pending.attacker)?.unit;
      const def = s.players[s.pending.defender];
      if (!att) {
        s.pending = null;
        return s;
      }
      if (action.uid) {
        if (!blockers(s).some((b) => b.uid === action.uid)) throw new IllegalAction('막을 수 없는 유닛');
        const b = findUnit(s, action.uid)!.unit;
        b.blockedTurn = s.turn;
        s.pending = null;
        log(s, `${b.card.name}이(가) 막음`);
        strike(s, att, { kind: 'unit', uid: b.uid });
      } else {
        s.pending = null;
        strike(s, att, { kind: 'leader', player: def.id });
      }
      cleanupDead(s);
      checkWinner(s);
      return s;
    }

    case 'skill': {
      if (!canUseSkill(s)) throw new IllegalAction('리더 스킬 사용 불가');
      if (style !== 'tribute') p.ether -= s.rules.skillCost;
      p.skillUsedTurn = s.turn;
      log(s, `${p.name}: 리더 스킬 ${p.leader.skillName}`);
      resolveEffect(s, me, p.leader.skill, undefined, action.target);
      checkWinner(s);
      return s;
    }
  }
}
