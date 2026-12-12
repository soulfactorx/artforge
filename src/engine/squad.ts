// SPDX-License-Identifier: AGPL-3.0-or-later
// 진형 대전(실험): 리더 없이 캐릭터가 곧 목숨인 3줄 진형 규칙.
// 기본 규칙 엔진(game.ts)과 완전히 따로 돌아가므로 기본 대전에는 영향이 없습니다.
//
// 규칙 요약
// - 내 앞 3줄(전열·중열·후열), 줄마다 slotsPerRow칸. 앞줄이 비면 뒷줄이 자동으로 당겨집니다.
// - 시작 파티: 덱에서 고른 캐릭터 partySize명이 깔린 채 시작(코스트 합 partyCostCap 이하).
// - 내 필드에 캐릭터가 하나도 없으면 패배(소환수는 세지 않음). 동시에 전멸하면 무승부.
// - 근접: 내 전열에서만, 상대 전열만. 원거리: 내 전열·중열에서, 상대 중열만(한 줄 건너).
//   마법: 어디서든 어디든. 수호가 있는 줄은 수호부터.
// - 반격: 맞은 유닛이 같은 규칙으로 공격자를 칠 수 있을 때만.
// - 마법 카드는 내 캐릭터 한 명이 시전(그 캐릭터는 이번 턴 공격 불가). 장비·아군 지정 효과는 캐릭터에게만.
// - 소환수는 자기 능력만: 장비·버프 대상이 될 수 없고 마법을 시전하지 못합니다.
import { isUnit } from './budget';
import { needsChoice } from './designer';
import { nextRandom } from './rng';
import type { Card, Effect, Keyword } from './types';
import { DAWN_STONE } from '../data/samples';

export type Stance = 'melee' | 'ranged' | 'magic';
export const STANCE_LABEL: Record<Stance, string> = { melee: '근접', ranged: '원거리', magic: '마법' };
export const STANCE_ICON: Record<Stance, string> = { melee: '⚔️', ranged: '🏹', magic: '🔮' };
export const ROW_LABEL = ['전열', '중열', '후열'] as const;

export interface SquadRules {
  /** mixed: 캐릭터·소환수·장비·마법을 섞는 덱. characters: 덱 전체가 캐릭터(합체로 진화) */
  deckMode: 'mixed' | 'characters';
  /** 합체: 필드의 내 캐릭터 위에 손패 캐릭터를 겹쳐 냄 */
  merge: boolean;
  /** 에테르 없음: 코스트와 상관없이 낼 수 있고, 대신 턴당 낼 수 있는 장수로 조절 */
  noEther: boolean;
  /** noEther일 때 내 턴에 낼 수 있는 카드 장수(소환·합체·장비·마법 모두 포함) */
  playsPerTurn: number;
  /** noEther일 때 이 코스트 이상 캐릭터는 빈칸에 못 내고 합체로만 나옴(0이면 끔) */
  mergeOnlyCost: number;
  /** 합체하면 체력을 모두 회복 */
  mergeHeal: boolean;
  /** noEther일 때 합체는 턴당 장수에 세지 않음 */
  mergeFree: boolean;
  /** 합체할 때 코스트 할인(최소 1) */
  mergeDiscount: number;
  /** 겹친 카드 스탯을 더하는 비율 */
  mergeStatRate: number;
  /** 최대 합체 단계(1 진화, 2 각성) */
  mergeMaxStage: number;
  /** 각성(마지막 단계)할 때 추가 공격력/체력 */
  awakenBonus: number;
  /** 겹치는 카드 코스트가 아래 카드 이상이어야 함 */
  mergeAscending: boolean;
  /** 합체 후 키워드 최대 개수 */
  mergeKeywordCap: number;
  /** empty: 빈 전장에서 시작(첫 캐릭터를 낸 뒤 필드 캐릭터 0명이면 패배). party: 시작 파티가 깔린 채 시작 */
  startMode: 'empty' | 'party';
  /** empty: 시작 손패에 보장하는 캐릭터 수 */
  openingChars: number;
  /** empty: 내 N번째 턴이 끝날 때까지 캐릭터를 한 번도 안 냈으면 패배(0이면 끔) */
  fieldDeadline: number;
  /** immediate: 캐릭터가 0명이 되는 즉시 패배. endOfTurn: 내 턴이 끝날 때 0명이면 패배(내 턴에 다시 낼 기회) */
  lossCheck: 'immediate' | 'endOfTurn';
  /** 낼 수 있는 캐릭터를 손에 든 채 턴을 마치면 그 카드가 지침: 체력과 공격력이 번갈아 N씩 줄어듦(체력부터, 체력 최소 1·공격력 최소 0). 0이면 끔 */
  holdPenalty: number;
  slotsPerRow: number;
  deckSize: number;
  copies: number;
  minCharacters: number;
  partySize: number;
  partyCostCap: number;
  /** 시작 파티 캐릭터 한 명의 최대 코스트 */
  partyMaxCost: number;
  startHandFirst: number;
  startHandSecond: number;
  startEther: number;
  maxEther: number;
  handLimit: number;
  /** 공격하는 쪽 위치도 따짐(근접은 내 전열에서만, 원거리는 전열·중열에서만). false면 대상 줄만 따짐 */
  attackerRowMatters: boolean;
  /** 마법 유닛도 반격함 */
  magicCounters: boolean;
  /** 원거리: 상대 중열이 비었으면 전열을 칠 수 있음 */
  rangedFallback: boolean;
  /** 마법 공격 피해 보정(음수면 약해짐, 최소 1) */
  magicPenalty: number;
  /** 마법 카드를 시전한 캐릭터는 그 턴에 공격하지 못함 */
  castUsesAction: boolean;
  /** 선공은 첫 턴에 공격하지 못함 */
  firstNoAttack: boolean;
  /** 캐릭터 체력 보정: 체력 × charHealthMult + charHealthBonus (캐릭터가 곧 목숨이라 튼튼하게) */
  charHealthMult: number;
  /** '내 리더 회복' 효과를 캐릭터 회복으로 바꿀 때 배율(캐릭터 체력이 곧 목숨이라 회복 가치가 커짐) */
  leaderHealRate: number;
  /** 시작 파티 캐릭터에게만 더하는 체력 */
  partyHealthBonus: number;
  charHealthBonus: number;
  /** 이 전체 턴부터 턴 시작마다 내 캐릭터 전원이 피해(점점 커짐). 0이면 끔 */
  suddenDeathTurn: number;
}

export const SQUAD_RULES: SquadRules = {
  deckMode: 'mixed',
  merge: false,
  noEther: false,
  playsPerTurn: 1,
  mergeOnlyCost: 0,
  mergeFree: false,
  mergeHeal: false,
  mergeDiscount: 0,
  mergeStatRate: 1,
  mergeMaxStage: 2,
  awakenBonus: 1,
  mergeAscending: true,
  mergeKeywordCap: 3,
  startMode: 'empty',
  openingChars: 2,
  fieldDeadline: 3,
  lossCheck: 'immediate',
  holdPenalty: 1,
  slotsPerRow: 2,
  deckSize: 20,
  copies: 2,
  minCharacters: 6,
  partySize: 3,
  partyCostCap: 9,
  partyMaxCost: 3,
  startHandFirst: 3,
  startHandSecond: 4,
  startEther: 1,
  maxEther: 8,
  handLimit: 8,
  attackerRowMatters: false,
  magicCounters: false,
  rangedFallback: true,
  magicPenalty: -1,
  castUsesAction: true,
  firstNoAttack: true,
  suddenDeathTurn: 30,
  charHealthMult: 1,
  leaderHealRate: 1,
  partyHealthBonus: 0,
  charHealthBonus: 5,
};

/** 카드의 공격 유형. 카드에 정해 둔 값이 없으면 키워드·태그·속성으로 정합니다 */
export function stanceOf(card: Card): Stance {
  if (card.stance) return card.stance;
  if (card.keywords.includes('ranged') || card.tags.some((t) => t === '새' || t === '하늘')) return 'ranged';
  if (card.category === 'character' && (card.element === 'light' || card.element === 'shadow')) return 'magic';
  return 'melee';
}

/** 캐릭터 덱 + 합체 규칙: 에테르 없이 턴당 2장, 캐릭터 체력 +2, 손패 지침 없음 */
export const SQUAD_CHAR_RULES: SquadRules = {
  ...SQUAD_RULES,
  deckMode: 'characters',
  merge: true,
  noEther: true,
  playsPerTurn: 2,
  charHealthBonus: 2,
  holdPenalty: 0,
  mergeHeal: true,
};

export type SquadPlayerId = 0 | 1;

export interface SquadUnit {
  uid: string;
  owner: SquadPlayerId;
  card: Card;
  stance: Stance;
  isChar: boolean;
  attack: number;
  health: number;
  maxHealth: number;
  keywords: Keyword[];
  barrier: boolean;
  frozenUntil: number;
  summonedTurn: number;
  /** 이번 턴에 공격 또는 시전을 했음(턴 번호) */
  actedTurn: number;
  growthLeft: number;
  /** 시작 파티: 등장 효과를 내 첫 턴 시작에 발동 */
  party?: boolean;
  /** 합체 단계(0 기본, 1 진화, 2 각성)와 아래에 겹쳐진 카드들 */
  stage?: number;
  stack?: Card[];
}

export interface SquadHand {
  iid: string;
  card: Card;
  /** 손에서 기다리다 지친 횟수(체력부터 번갈아 줄어듦) */
  wear?: number;
}

export interface SquadPlayer {
  id: SquadPlayerId;
  name: string;
  isAI: boolean;
  deck: SquadHand[];
  hand: SquadHand[];
  /** rows[0] = 전열, rows[2] = 후열 */
  rows: (SquadUnit | null)[][];
  ether: number;
  maxEther: number;
  fatigue: number;
  graveyard: Card[];
  /** 캐릭터를 한 번이라도 필드에 냈음 */
  fielded: boolean;
  /** 지금까지 시작한 내 턴 수 */
  turns: number;
  /** 이번 턴에 낸 카드 장수(에테르 없음 규칙) */
  plays?: number;
}

export interface SquadStats {
  /** 공격 유형별 공격 횟수와 준 피해 */
  attacks: Record<Stance, number>;
  damage: Record<Stance, number>;
  spellsCast: number;
  merges?: number;
  /** 공격할 수 있는 유닛이었는데 닿는 대상이 없던 횟수(턴 시작 기준) */
  noReach: number;
  suddenDeath: boolean;
}

export interface SquadState {
  rules: SquadRules;
  players: [SquadPlayer, SquadPlayer];
  current: SquadPlayerId;
  first: SquadPlayerId;
  turn: number;
  rng: number;
  seq: number;
  winner: SquadPlayerId | 'draw' | null;
  log: string[];
  stats: SquadStats;
}

export type SquadTarget = { uid: string };
export type SquadSlot = { row: number; index: number };

export type SquadAction =
  | { type: 'play'; iid: string; slot?: SquadSlot; target?: string; caster?: string }
  | { type: 'attack'; uid: string; target: string }
  /** 합체: 손패 캐릭터(iid)를 필드의 내 캐릭터(onto) 위에 겹쳐 냄 */
  | { type: 'merge'; iid: string; onto: string; target?: string }
  | { type: 'endTurn' };

export interface SquadSetup {
  name: string;
  deck: Card[];
  isAI?: boolean;
  /** 시작 파티 카드 id(덱 안의 캐릭터). 없으면 자동으로 고릅니다 */
  party?: string[];
}

export class SquadIllegal extends Error {}

const other = (p: SquadPlayerId): SquadPlayerId => (p === 0 ? 1 : 0);
const has = (u: SquadUnit, k: Keyword) => u.keywords.includes(k);

function rand(s: SquadState): number {
  const [v, n] = nextRandom(s.rng);
  s.rng = n;
  return v;
}
function nid(s: SquadState, p: string) {
  s.seq += 1;
  return `${p}${s.seq}`;
}
function log(s: SquadState, msg: string) {
  s.log.push(msg);
  if (s.log.length > 200) s.log.shift();
}

export function squadUnits(p: SquadPlayer): SquadUnit[] {
  return p.rows.flat().filter((u): u is SquadUnit => !!u);
}
export const characters = (p: SquadPlayer) => squadUnits(p).filter((u) => u.isChar);

export function locate(s: SquadState, uid: string): { unit: SquadUnit; player: SquadPlayer; row: number; index: number } | null {
  for (const player of s.players)
    for (let r = 0; r < player.rows.length; r++) {
      const i = player.rows[r].findIndex((u) => u?.uid === uid);
      if (i >= 0) return { unit: player.rows[r][i]!, player, row: r, index: i };
    }
  return null;
}

// ───────────────────────── 덱과 파티

export function validateSquadDeck(cards: Card[], rules: SquadRules = SQUAD_RULES): string[] {
  const out: string[] = [];
  if (cards.length !== rules.deckSize) out.push(`덱은 ${rules.deckSize}장이어야 해요 (지금 ${cards.length}장)`);
  const chars = cards.filter((c) => c.category === 'character').length;
  if (rules.deckMode === 'characters' && chars < cards.length) out.push('캐릭터 덱에는 캐릭터 카드만 넣을 수 있어요');
  else if (chars < rules.minCharacters) out.push(`캐릭터가 ${rules.minCharacters}장 이상 필요해요 (지금 ${chars}장)`);
  const count = new Map<string, number>();
  for (const c of cards) count.set(c.id, (count.get(c.id) ?? 0) + 1);
  for (const [id, n] of count) if (n > rules.copies) out.push(`${cards.find((c) => c.id === id)!.name}은(는) ${rules.copies}장까지`);
  if (cards.filter((c) => c.rarity === 'legendary').length > 1) out.push('레전드는 1장까지');
  return out;
}

/** 시작 파티 자동 선택: 코스트 합 한도 안에서 가장 강한 조합, 공격 유형이 겹치지 않으면 가산점 */
export function autoParty(deck: Card[], rules: SquadRules = SQUAD_RULES): Card[] {
  const chars = deck.filter((c) => c.category === 'character' && c.cost <= rules.partyMaxCost);
  const n = Math.min(rules.partySize, chars.length);
  let best: Card[] = chars.slice(0, n);
  let bestScore = -Infinity;
  const pick = (start: number, cur: Card[]) => {
    if (cur.length === n) {
      const cost = cur.reduce((a, c) => a + c.cost, 0);
      if (cost > rules.partyCostCap) return;
      const stances = new Set(cur.map(stanceOf)).size;
      const score = cur.reduce((a, c) => a + c.attack + c.health + c.cost, 0) + stances * 2;
      if (score > bestScore) {
        bestScore = score;
        best = [...cur];
      }
      return;
    }
    for (let i = start; i < chars.length; i++) pick(i + 1, [...cur, chars[i]]);
  };
  pick(0, []);
  return best;
}

/** 유닛을 놓기 좋은 줄: 근접·소환수 앞, 원거리 가운데, 마법 뒤 */
export function preferredRow(card: Card): number {
  const st = stanceOf(card);
  if (card.keywords.includes('guard')) return 0;
  return st === 'melee' ? 0 : st === 'ranged' ? 1 : 2;
}

// ───────────────────────── 시작

function makeUnit(s: SquadState, owner: SquadPlayerId, card: Card): SquadUnit {
  const isChar = card.category === 'character';
  const health = isChar ? Math.round(card.health * s.rules.charHealthMult) + s.rules.charHealthBonus : card.health;
  return {
    uid: nid(s, 'u'),
    owner,
    card,
    stance: stanceOf(card),
    isChar,
    attack: card.attack,
    health,
    maxHealth: health,
    keywords: [...card.keywords],
    barrier: card.keywords.includes('barrier'),
    frozenUntil: 0,
    summonedTurn: s.turn,
    actedTurn: -1,
    growthLeft: card.keywords.includes('growth') ? 2 : 0,
  };
}

/** 원하는 줄부터 가까운 빈칸 */
function slotNear(p: SquadPlayer, row: number): SquadSlot | null {
  const order = [row, row + 1, row - 1, row + 2, row - 2].filter((r) => r >= 0 && r < p.rows.length);
  for (const r of order) {
    const i = p.rows[r].findIndex((u) => !u);
    if (i >= 0) return { row: r, index: i };
  }
  return null;
}

export function createSquadGame(rules: SquadRules, a: SquadSetup, b: SquadSetup, seed: number): SquadState {
  const s: SquadState = {
    rules,
    players: [null as unknown as SquadPlayer, null as unknown as SquadPlayer],
    current: 0,
    first: 0,
    turn: 0,
    rng: seed >>> 0,
    seq: 0,
    winner: null,
    log: [],
    stats: { attacks: { melee: 0, ranged: 0, magic: 0 }, damage: { melee: 0, ranged: 0, magic: 0 }, spellsCast: 0, noReach: 0, suddenDeath: false },
  };
  const mk = (id: SquadPlayerId, setup: SquadSetup): SquadPlayer => ({
    id,
    name: setup.name,
    isAI: !!setup.isAI,
    deck: [],
    hand: [],
    rows: [0, 1, 2].map(() => Array(rules.slotsPerRow).fill(null)),
    ether: 0,
    maxEther: Math.max(0, rules.startEther - 1),
    fatigue: 0,
    graveyard: [],
    fielded: false,
    turns: 0,
  });
  s.players = [mk(0, a), mk(1, b)];
  const setups = [a, b];
  for (const p of s.players) {
    const setup = setups[p.id];
    const deck = [...setup.deck];
    let party: Card[];
    if (setup.party?.length) {
      party = [];
      for (const id of setup.party) {
        const i = deck.findIndex((c, k) => c.id === id && c.category === 'character' && !party.includes(deck[k]));
        if (i >= 0) party.push(deck[i]);
      }
    } else party = rules.startMode === 'party' ? autoParty(deck, rules) : [];
    if (rules.startMode !== 'party') party = [];
    if (party.length) p.fielded = true;
    for (const c of party) deck.splice(deck.indexOf(c), 1);
    // 파티 배치: 근접 앞, 원거리 가운데, 마법 뒤
    for (const c of [...party].sort((x, y) => preferredRow(x) - preferredRow(y))) {
      const slot = slotNear(p, preferredRow(c));
      if (slot) {
        const u = makeUnit(s, p.id, c);
        u.party = true;
        u.health += rules.partyHealthBonus;
        u.maxHealth += rules.partyHealthBonus;
        p.rows[slot.row][slot.index] = u;
      }
    }
    p.deck = deck.map((card) => ({ iid: nid(s, 'h'), card }));
    for (let i = p.deck.length - 1; i > 0; i--) {
      const j = Math.floor(rand(s) * (i + 1));
      [p.deck[i], p.deck[j]] = [p.deck[j], p.deck[i]];
    }
    compact(p);
  }
  s.current = rand(s) < 0.5 ? 0 : 1;
  s.first = s.current;
  const first = s.players[s.current];
  const second = s.players[other(s.current)];
  for (let i = 0; i < rules.startHandFirst; i++) draw(s, first);
  for (let i = 0; i < rules.startHandSecond; i++) draw(s, second);
  if (rules.startMode === 'empty') {
    // 시작 손패에 캐릭터를 보장: 캐릭터가 아닌 카드를 덱의 캐릭터와 바꿉니다
    for (const p of [first, second]) {
      let have = p.hand.filter((h) => h.card.category === 'character').length;
      for (let i = p.hand.length - 1; i >= 0 && have < rules.openingChars; i--) {
        if (p.hand[i].card.category === 'character') continue;
        const j = p.deck.findIndex((h) => h.card.category === 'character');
        if (j < 0) break;
        [p.hand[i], p.deck[j]] = [p.deck[j], p.hand[i]];
        have++;
      }
    }
  }
  second.hand.push({ iid: nid(s, 'h'), card: DAWN_STONE });
  log(s, `${first.name} 선공, ${second.name} 후공(여명석 지급)`);
  startTurn(s);
  return s;
}

function draw(s: SquadState, p: SquadPlayer) {
  const c = p.deck.shift();
  if (!c) {
    p.fatigue += 1;
    log(s, `${p.name}: 덱 소진, 캐릭터 전원 피해 ${p.fatigue}`);
    for (const u of characters(p)) hurt(s, u, p.fatigue);
    return;
  }
  if (p.hand.length >= s.rules.handLimit) {
    log(s, `${p.name}: 손패가 가득 차 ${c.card.name} 소멸`);
    p.graveyard.push(c.card);
    return;
  }
  p.hand.push(c);
}

function startTurn(s: SquadState) {
  s.turn += 1;
  const p = s.players[s.current];
  p.turns += 1;
  p.plays = 0;
  p.maxEther = Math.min(s.rules.maxEther, p.maxEther + 1);
  p.ether = p.maxEther;
  if (s.turn > 1) draw(s, p);
  const sd = s.rules.suddenDeathTurn;
  // 결전: 라운드마다(선공 턴 시작) 양쪽 캐릭터 전원이 같은 피해(선후공 공평하게)
  if (sd > 0 && s.turn >= sd && s.current === s.first) {
    const n = 1 + Math.floor((s.turn - sd) / 2);
    s.stats.suddenDeath = true;
    log(s, `결전: 양쪽 캐릭터 전원 피해 ${n}`);
    for (const q of s.players) for (const u of characters(q)) hurt(s, u, n);
  }
  // 시작 파티의 등장 효과는 내 첫 턴 시작에 발동(대상은 무작위)
  for (const u of squadUnits(p)) {
    if (!u.party) continue;
    u.party = false;
    for (const e of u.card.effects) {
      if (e.trigger !== 'play') continue;
      const ids = squadChoiceTargets(s, p.id, e, u);
      resolveEffect(s, p.id, e, u, ids.length ? ids[Math.floor(rand(s) * ids.length)] : undefined);
    }
  }
  for (const u of squadUnits(p)) for (const e of u.card.effects) if (e.trigger === 'turnStart') resolveEffect(s, p.id, e, u);
  cleanup(s);
  // 통계: 공격할 수 있었는데 닿는 대상이 없던 유닛
  for (const u of squadUnits(p)) if (canAttackBase(s, u) && reachTargets(s, u).length === 0) s.stats.noReach += 1;
}

function endTurn(s: SquadState) {
  const p = s.players[s.current];
  for (const u of squadUnits(p)) {
    if (has(u, 'growth') && u.growthLeft > 0) {
      u.growthLeft -= 1;
      u.attack += 1;
      u.health += 1;
      u.maxHealth += 1;
    }
    for (const e of u.card.effects) if (e.trigger === 'turnEnd') resolveEffect(s, p.id, e, u);
  }
  cleanup(s);
  if (s.winner !== null) return;
  // 낼 수 있는 캐릭터를 아껴 두면 지침
  if (s.rules.holdPenalty > 0 && emptySlots(p).length) {
    for (const h of p.hand) {
      if (h.card.category !== 'character' || (s.rules.noEther ? playsLeft(s, p) <= 0 : h.card.cost > p.maxEther)) continue;
      h.wear = (h.wear ?? 0) + 1;
      const w = wearOf(s, h);
      log(s, `${p.name}: 손에서 기다린 ${h.card.name}이(가) 지침(공격력 -${w.attack}, 체력 -${w.health})`);
    }
  }
  // 내 턴 끝 판정: 캐릭터 0명으로 턴을 마침, 또는 기한까지 캐릭터를 한 번도 안 냄
  const dl = s.rules.fieldDeadline;
  if ((s.rules.lossCheck === 'endOfTurn' && p.fielded && characters(p).length === 0) || (dl > 0 && !p.fielded && p.turns >= dl)) {
    s.winner = other(p.id);
    log(s, !p.fielded ? `${p.name}: ${dl}번째 턴까지 캐릭터를 내지 않아 패배` : `${p.name}: 캐릭터 없이 턴을 마쳐 패배`);
    log(s, `${s.players[s.winner].name} 승리!`);
    return;
  }
  s.current = other(s.current);
  startTurn(s);
}

// ───────────────────────── 줄 정리와 승패

/** 빈 줄을 없애고 뒷줄을 앞으로 당깁니다 */
function compact(p: SquadPlayer) {
  const filled = p.rows.filter((r) => r.some((u) => u));
  while (filled.length < p.rows.length) filled.push(Array(p.rows[0].length).fill(null));
  p.rows = filled;
}

function hurt(s: SquadState, u: SquadUnit, n: number): number {
  if (n <= 0) return 0;
  if (u.barrier) {
    u.barrier = false;
    log(s, `${u.card.name}의 방벽이 피해를 막음`);
    return 0;
  }
  u.health -= n;
  return n;
}

function cleanup(s: SquadState) {
  let any = true;
  while (any) {
    any = false;
    for (const p of s.players) {
      for (const row of p.rows)
        row.forEach((u, i) => {
          if (u && u.health <= 0) {
            any = true;
            row[i] = null;
            if (u.card.source !== 'token') p.graveyard.push(u.card);
            log(s, `${u.card.name} 쓰러짐`);
            for (const e of u.card.effects) if (e.trigger === 'death') resolveEffect(s, p.id, e, u, undefined, true);
          }
        });
    }
  }
  for (const p of s.players) compact(p);
  checkWinner(s);
}

function checkWinner(s: SquadState) {
  if (s.winner !== null) return;
  for (const p of s.players) if (characters(p).length) p.fielded = true;
  if (s.rules.lossCheck === 'endOfTurn') return;
  const dead = s.players.map((p) => p.fielded && characters(p).length === 0);
  if (dead[0] && dead[1]) s.winner = 'draw';
  else if (dead[0]) s.winner = 1;
  else if (dead[1]) s.winner = 0;
  if (s.winner !== null) log(s, s.winner === 'draw' ? '양쪽 캐릭터가 모두 쓰러져 무승부!' : `${s.players[s.winner].name} 승리! 상대 캐릭터 전멸`);
}

// ───────────────────────── 공격 범위

/** 그 줄에 수호가 있으면 수호만 */
function guarded(row: (SquadUnit | null)[]): SquadUnit[] {
  const list = row.filter((u): u is SquadUnit => !!u && !has(u, 'stealth'));
  const g = list.filter((u) => has(u, 'guard'));
  return g.length ? g : list;
}

/** 공격 유형과 위치만 따져서 닿는 적(행동 여부는 안 봄). 반격 판정에도 씁니다 */
export function reachTargets(s: SquadState, u: SquadUnit): SquadUnit[] {
  const me = locate(s, u.uid);
  if (!me) return [];
  const foe = s.players[other(u.owner)];
  const posOk = !s.rules.attackerRowMatters;
  if (u.stance === 'melee') return posOk || me.row === 0 ? guarded(foe.rows[0]) : [];
  if (u.stance === 'ranged') {
    if (!posOk && me.row > 1) return [];
    const mid = guarded(foe.rows[1]);
    if (mid.length) return mid;
    return s.rules.rangedFallback ? guarded(foe.rows[0]) : [];
  }
  return foe.rows.flatMap((r) => guarded(r));
}

function canAttackBase(s: SquadState, u: SquadUnit): boolean {
  if (u.owner !== s.current || s.winner !== null) return false;
  if (s.rules.firstNoAttack && s.turn === 1) return false;
  if (u.attack <= 0 || u.frozenUntil >= s.turn || u.actedTurn === s.turn) return false;
  if (u.summonedTurn === s.turn && !has(u, 'charge') && !has(u, 'rush')) return false;
  return true;
}

export function canSquadAttack(s: SquadState, u: SquadUnit): boolean {
  return canAttackBase(s, u) && reachTargets(s, u).length > 0;
}

export function squadAttackTargets(s: SquadState, u: SquadUnit): SquadUnit[] {
  return canAttackBase(s, u) ? reachTargets(s, u) : [];
}

const strikePower = (s: SquadState, u: SquadUnit) => (u.stance === 'magic' ? Math.max(1, u.attack + s.rules.magicPenalty) : u.attack);

/** 위치만 보고 a가 b에게 닿는지(수호·위장 무시). 반격 판정용 */
function canReach(s: SquadState, a: SquadUnit, b: SquadUnit): boolean {
  const fa = locate(s, a.uid);
  const fb = locate(s, b.uid);
  if (!fa || !fb) return false;
  const posOk = !s.rules.attackerRowMatters;
  if (a.stance === 'magic') return s.rules.magicCounters;
  if (a.stance === 'melee') return (posOk || fa.row === 0) && fb.row === 0;
  if (!posOk && fa.row > 1) return false;
  if (fb.row === 1) return true;
  return fb.row === 0 && s.rules.rangedFallback && !fb.player.rows[1].some((x) => x);
}

function strike(s: SquadState, u: SquadUnit, t: SquadUnit) {
  const counter = canReach(s, t, u);
  const power = strikePower(s, u);
  const dealt = hurt(s, t, power);
  s.stats.attacks[u.stance] += 1;
  s.stats.damage[u.stance] += dealt;
  let back = 0;
  if (counter && t.attack > 0) back = hurt(s, u, strikePower(s, t));
  if (has(u, 'lifesteal') && dealt > 0) u.health = Math.min(u.maxHealth, u.health + dealt);
  log(s, `${STANCE_ICON[u.stance]} ${u.card.name} → ${t.card.name} 피해 ${power}${counter && t.attack > 0 ? `, 반격 ${back}` : ''}`);
}

// ───────────────────────── 효과(기존 카드를 진형 규칙으로 바꿔 읽기)

function enemyTargetable(s: SquadState, me: SquadPlayerId): SquadUnit[] {
  return squadUnits(s.players[other(me)]).filter((u) => !has(u, 'stealth'));
}

/** 카드를 낼 때 고를 수 있는 대상 uid */
export function squadChoiceTargets(s: SquadState, me: SquadPlayerId, e: Effect, self?: SquadUnit): string[] {
  if (e.target === 'chosenEnemy' || e.target === 'chosenEnemyUnit') return enemyTargetable(s, me).map((u) => u.uid);
  if (e.target === 'chosenAllyUnit') return characters(s.players[me]).filter((u) => u !== self).map((u) => u.uid);
  return [];
}

function lowestChar(p: SquadPlayer): SquadUnit | undefined {
  return [...characters(p)].sort((a, b) => a.health - a.maxHealth - (b.health - b.maxHealth) || a.health - b.health)[0];
}

function resolveEffect(s: SquadState, me: SquadPlayerId, e: Effect, self?: SquadUnit, chosen?: string, dying = false) {
  const mine = s.players[me];
  const foe = s.players[other(me)];
  if (e.condition.type === 'allyTag') {
    const tag = e.condition.tag;
    if (!squadUnits(mine).some((u) => u !== self && u.card.tags.includes(tag))) return;
  }
  const pick = <T,>(arr: T[]): T[] => (arr.length ? [arr[Math.floor(rand(s) * arr.length)]] : []);
  let hits: SquadUnit[] = [];
  switch (e.target) {
    case 'self':
      hits = self && !dying ? [self] : [];
      break;
    case 'chosenEnemy':
    case 'chosenEnemyUnit':
    case 'chosenAllyUnit': {
      const valid = squadChoiceTargets(s, me, e, self);
      const id = chosen && valid.includes(chosen) ? chosen : valid[0];
      const f = id ? locate(s, id) : null;
      hits = f ? [f.unit] : [];
      break;
    }
    case 'randomEnemy':
    case 'randomEnemyUnit':
      hits = pick(enemyTargetable(s, me));
      break;
    case 'enemyLeader': {
      // 리더 대신 무작위 적 캐릭터
      const cs = characters(foe).filter((u) => !has(u, 'stealth'));
      hits = pick(cs.length ? cs : enemyTargetable(s, me));
      break;
    }
    case 'myLeader': {
      const l = e.action === 'armor' && self && !dying ? self : lowestChar(mine);
      hits = l ? [l] : [];
      break;
    }
    case 'randomAllyUnit':
      hits = pick(squadUnits(mine).filter((u) => u !== self || dying).filter((u) => u.health > 0));
      break;
    case 'allEnemyUnits':
      hits = squadUnits(foe);
      break;
    case 'allAllyUnits':
      hits = squadUnits(mine);
      break;
    case 'allyTagUnits':
      hits = squadUnits(mine).filter((u) => (e.tag ? u.card.tags.includes(e.tag) : true));
      break;
    case 'none':
      hits = [];
  }
  switch (e.action) {
    case 'damage':
    case 'rollDamage':
      for (const h of hits) {
        const n = e.action === 'damage' ? e.amount : Array.from({ length: e.amount }, () => 1 + Math.floor(rand(s) * (e.amount2 ?? 6))).reduce((a, b) => a + b, 0);
        hurt(s, h, n);
        log(s, `${h.card.name}에게 피해 ${n}`);
      }
      break;
    case 'heal': {
      const n = e.target === 'myLeader' ? Math.max(1, Math.round(e.amount * s.rules.leaderHealRate)) : e.amount;
      for (const h of hits) {
        h.health = Math.min(h.maxHealth, h.health + n);
        log(s, `${h.card.name} 체력 ${n} 회복`);
      }
      break;
    }
    case 'armor':
      for (const h of hits) {
        h.health += e.amount;
        h.maxHealth += e.amount;
        log(s, `${h.card.name} 체력 +${e.amount}`);
      }
      break;
    case 'draw':
      for (let i = 0; i < e.amount; i++) draw(s, mine);
      log(s, `${mine.name}: 카드 ${e.amount}장 드로우`);
      break;
    case 'buff':
      for (const h of hits) {
        h.attack += e.amount;
        h.health += e.amount2 ?? 0;
        h.maxHealth += e.amount2 ?? 0;
        log(s, `${h.card.name} +${e.amount}/+${e.amount2 ?? 0}`);
      }
      break;
    case 'debuff':
      for (const h of hits) h.attack = Math.max(0, h.attack - e.amount);
      break;
    case 'summon': {
      const token: Card = {
        id: `token_${e.amount2 ?? 1}_${e.amount3 ?? 1}`,
        name: `${self ? self.card.name : '빛'}의 분신`,
        category: 'beast',
        element: self?.card.element ?? 'neutral',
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
        stance: 'melee',
      };
      for (let i = 0; i < e.amount; i++) {
        const slot = slotNear(mine, 0);
        if (!slot) break;
        mine.rows[slot.row][slot.index] = makeUnit(s, me, token);
      }
      log(s, `${mine.name}: ${token.attack}/${token.health} 분신 소환`);
      break;
    }
    case 'freeze':
      for (const h of hits) {
        h.frozenUntil = h.owner === s.current ? s.turn + 2 : s.turn + 1;
        log(s, `${h.card.name} 빙결`);
      }
      break;
    case 'grantBarrier':
      for (const h of hits) h.barrier = true;
      break;
    case 'bounce':
      for (const h of hits) {
        const f = locate(s, h.uid);
        if (!f) continue;
        // 마지막 캐릭터는 되돌리지 않음(스스로 패배 방지)
        if (h.isChar && characters(f.player).length <= 1) continue;
        f.player.rows[f.row][f.index] = null;
        if (h.card.source !== 'token' && f.player.hand.length < s.rules.handLimit) f.player.hand.push({ iid: nid(s, 'h'), card: h.card });
        log(s, `${h.card.name}을(를) 손으로 되돌림`);
      }
      break;
    case 'destroy':
      for (const h of hits) {
        h.health = 0;
        h.barrier = false;
      }
      break;
    case 'gainEther':
      mine.ether += e.amount;
      break;
  }
}

// ───────────────────────── 카드 사용

/** 마법 카드를 시전할 수 있는 내 캐릭터 */
export function casters(s: SquadState, me: SquadPlayerId): SquadUnit[] {
  return characters(s.players[me]).filter((u) => !s.rules.castUsesAction || u.actedTurn !== s.turn);
}

/** 손에서 지친 정도: 체력 → 공격력 → 체력… 순서로 holdPenalty씩 */
export function wearOf(s: SquadState, h: SquadHand): { attack: number; health: number } {
  const n = h.wear ?? 0;
  return { health: Math.ceil(n / 2) * s.rules.holdPenalty, attack: Math.floor(n / 2) * s.rules.holdPenalty };
}

export function emptySlots(p: SquadPlayer): SquadSlot[] {
  const out: SquadSlot[] = [];
  p.rows.forEach((r, row) => r.forEach((u, index) => !u && out.push({ row, index })));
  return out;
}

/** 이 카드를 낼 때 고를 대상(장비는 내 캐릭터) */
export function squadPlayTargets(s: SquadState, card: Card): string[] {
  const me = s.current;
  if (card.category === 'equipment') return characters(s.players[me]).map((u) => u.uid);
  const e = card.effects.find((x) => x.trigger === 'play' && needsChoice(x));
  return e ? squadChoiceTargets(s, me, e) : [];
}

export function canSquadPlay(s: SquadState, h: SquadHand): boolean {
  const p = s.players[s.current];
  if (s.winner !== null || payCost(s, h.card) > p.ether) return false;
  if (h.card.source !== 'token' && playsLeft(s, p) <= 0) return false;
  if (isUnit(h.card.category)) return emptySlots(p).length > 0 && !(s.rules.noEther && s.rules.mergeOnlyCost > 0 && h.card.category === 'character' && h.card.cost >= s.rules.mergeOnlyCost);
  if (h.card.category === 'equipment') return characters(p).length > 0;
  // 마법: 시전할 캐릭터가 있어야 하고(여명석 같은 토큰은 예외), 대상 지정이면 대상이 있어야 함
  if (h.card.source !== 'token' && casters(s, s.current).length === 0) return false;
  const e = h.card.effects.find((x) => needsChoice(x));
  if (e) return squadChoiceTargets(s, s.current, e).length > 0;
  return true;
}

// ───────────────────────── 합체

/** 흔해서 합체 조건으로 치지 않는 태그 */
const COMMON_TAGS = new Set(['사람']);

/** 두 카드가 합체할 수 있는 짝인지: 같은 속성, 한쪽이 무색, 또는 (흔한 태그 말고) 같은 태그 */
export function mergeMatch(base: Card, top: Card): boolean {
  if (base.element === top.element || base.element === 'neutral' || top.element === 'neutral') return true;
  return base.tags.some((t) => !COMMON_TAGS.has(t) && top.tags.includes(t));
}

export const mergeCost = (s: SquadState, card: Card) => (s.rules.noEther ? 0 : Math.max(1, card.cost - s.rules.mergeDiscount));

/** 에테르 없음 규칙: 이번 턴에 더 낼 수 있는지 */
export const playsLeft = (s: SquadState, p: SquadPlayer) => (s.rules.noEther ? s.rules.playsPerTurn - (p.plays ?? 0) : Infinity);
/** 실제로 내는 데 드는 에테르 */
export const payCost = (s: SquadState, card: Card) => (s.rules.noEther ? 0 : card.cost);

/** 이 손패 카드를 겹칠 수 있는 내 캐릭터 */
export function mergeTargets(s: SquadState, h: SquadHand): SquadUnit[] {
  if (!s.rules.merge || s.winner !== null || h.card.category !== 'character') return [];
  const p = s.players[s.current];
  if (mergeCost(s, h.card) > p.ether || (!s.rules.mergeFree && playsLeft(s, p) <= 0)) return [];
  return characters(p).filter((u) => {
    if ((u.stage ?? 0) >= s.rules.mergeMaxStage) return false;
    const base = u.stack?.length ? u.stack[u.stack.length - 1] : u.card;
    if (s.rules.mergeAscending && h.card.cost < base.cost) return false;
    return mergeMatch(base, h.card);
  });
}

export const STAGE_LABEL = ['', '진화', '각성'];

function doMerge(s: SquadState, me: SquadPlayerId, idx: number, u: SquadUnit, target?: string) {
  const p = s.players[me];
  const h = p.hand[idx];
  const top = h.card;
  p.ether -= mergeCost(s, top);
  if (!s.rules.mergeFree) p.plays = (p.plays ?? 0) + 1;
  p.hand.splice(idx, 1);
  const rate = s.rules.mergeStatRate;
  const w = wearOf(s, h);
  const addA = Math.max(0, Math.round(top.attack * rate) - w.attack);
  const addH = Math.max(0, Math.round(top.health * rate) - w.health);
  const prev = u.card;
  u.stack = [...(u.stack ?? [prev]), top];
  u.stage = (u.stage ?? 0) + 1;
  u.attack += addA;
  u.maxHealth += addH;
  u.health = s.rules.mergeHeal ? u.maxHealth : u.health + addH;
  for (const k of top.keywords) {
    if (u.keywords.includes(k) || u.keywords.length >= s.rules.mergeKeywordCap) continue;
    u.keywords.push(k);
    if (k === 'barrier') u.barrier = true;
  }
  u.stance = stanceOf(top);
  // 겹친 카드가 새 얼굴: 이름·그림은 위 카드, 능력은 두 카드 것을 모두
  const label = STAGE_LABEL[Math.min(u.stage, STAGE_LABEL.length - 1)];
  u.card = {
    ...top,
    id: `merge_${u.uid}_${u.stage}`,
    name: `${top.name}(${label})`,
    keywords: [...u.keywords],
    effects: [...prev.effects.filter((e) => e.trigger !== 'play'), ...top.effects],
    tags: [...new Set([...prev.tags, ...top.tags])],
    attack: u.attack,
    health: u.maxHealth,
    flavor: `${u.stack.map((c) => c.name).join(' + ')}`,
  };
  log(s, `${p.name}: ${prev.name} + ${top.name} 합체 → ${label}! +${addA}/+${addH}`);
  if (u.stage >= s.rules.mergeMaxStage && s.rules.awakenBonus) {
    u.attack += s.rules.awakenBonus;
    u.health += s.rules.awakenBonus;
    u.maxHealth += s.rules.awakenBonus;
    log(s, `✨ ${top.name} 각성! +${s.rules.awakenBonus}/+${s.rules.awakenBonus}`);
  }
  s.stats.merges = (s.stats.merges ?? 0) + 1;
  for (const e of top.effects) if (e.trigger === 'play') resolveEffect(s, me, e, u, target);
}

export function applySquad(prev: SquadState, a: SquadAction): SquadState {
  if (prev.winner !== null) throw new SquadIllegal('게임이 끝났습니다');
  const s: SquadState = structuredClone(prev);
  const me = s.current;
  const p = s.players[me];
  if (a.type === 'endTurn') {
    log(s, `${p.name} 턴 종료`);
    endTurn(s);
    return s;
  }
  if (a.type === 'attack') {
    const f = locate(s, a.uid);
    if (!f || f.unit.owner !== me) throw new SquadIllegal('내 유닛이 아님');
    const u = f.unit;
    const t = squadAttackTargets(s, u).find((x) => x.uid === a.target);
    if (!t) throw new SquadIllegal('공격할 수 없는 대상');
    u.actedTurn = s.turn;
    if (has(u, 'stealth')) u.keywords = u.keywords.filter((k) => k !== 'stealth');
    strike(s, u, t);
    cleanup(s);
    return s;
  }
  if (a.type === 'merge') {
    const idx = p.hand.findIndex((h) => h.iid === a.iid);
    if (idx < 0) throw new SquadIllegal('손패에 없는 카드');
    const u = mergeTargets(s, p.hand[idx]).find((x) => x.uid === a.onto);
    if (!u) throw new SquadIllegal('합체할 수 없는 짝');
    doMerge(s, me, idx, u, a.target);
    cleanup(s);
    return s;
  }
  const idx = p.hand.findIndex((h) => h.iid === a.iid);
  if (idx < 0) throw new SquadIllegal('손패에 없는 카드');
  const h = p.hand[idx];
  if (!canSquadPlay(s, h)) throw new SquadIllegal('낼 수 없는 카드');
  const card = h.card;
  if (isUnit(card.category)) {
    const free = emptySlots(p);
    const slot = a.slot && free.some((x) => x.row === a.slot!.row && x.index === a.slot!.index) ? a.slot : slotNear(p, preferredRow(card));
    if (!slot) throw new SquadIllegal('놓을 칸이 없음');
    p.ether -= payCost(s, card);
    if (card.source !== 'token') p.plays = (p.plays ?? 0) + 1;
    p.hand.splice(idx, 1);
    const u = makeUnit(s, me, card);
    if (h.wear) {
      const w = wearOf(s, h);
      u.attack = Math.max(0, u.attack - w.attack);
      u.health = Math.max(1, u.health - w.health);
      u.maxHealth = Math.max(1, u.maxHealth - w.health);
    }
    p.rows[slot.row][slot.index] = u;
    log(s, `${p.name}: ${card.name}(${STANCE_LABEL[u.stance]}) ${ROW_LABEL[slot.row]}에 소환`);
    compact(p);
    for (const e of card.effects) if (e.trigger === 'play') resolveEffect(s, me, e, u, a.target);
  } else if (card.category === 'equipment') {
    const list = squadPlayTargets(s, card);
    const tid = a.target && list.includes(a.target) ? a.target : list[0];
    const f = tid ? locate(s, tid) : null;
    if (!f) throw new SquadIllegal('장착할 캐릭터가 필요');
    p.ether -= payCost(s, card);
    if (card.source !== 'token') p.plays = (p.plays ?? 0) + 1;
    p.hand.splice(idx, 1);
    f.unit.attack += card.attack;
    f.unit.health += card.health;
    f.unit.maxHealth += card.health;
    for (const k of card.keywords) {
      if (!f.unit.keywords.includes(k)) f.unit.keywords.push(k);
      if (k === 'barrier') f.unit.barrier = true;
    }
    for (const e of card.effects) resolveEffect(s, me, e, f.unit, undefined);
    p.graveyard.push(card);
    log(s, `${p.name}: ${f.unit.card.name}에게 ${card.name} 장착`);
  } else {
    let caster: SquadUnit | undefined;
    if (card.source !== 'token') {
      const cs = casters(s, me);
      caster = cs.find((u) => u.uid === a.caster) ?? cs[0];
      if (!caster) throw new SquadIllegal('시전할 캐릭터가 필요');
      if (s.rules.castUsesAction) caster.actedTurn = s.turn;
      s.stats.spellsCast += 1;
    }
    p.ether -= payCost(s, card);
    if (card.source !== 'token') p.plays = (p.plays ?? 0) + 1;
    p.hand.splice(idx, 1);
    log(s, `${p.name}: ${caster ? `${caster.card.name}이(가) ` : ''}${card.name} 시전`);
    for (const e of card.effects) resolveEffect(s, me, e, caster, a.target);
    if (card.source !== 'token') p.graveyard.push(card);
  }
  cleanup(s);
  return s;
}

// ───────────────────────── AI

export function squadLegalActions(s: SquadState): SquadAction[] {
  const out: SquadAction[] = [];
  if (s.winner !== null) return out;
  const p = s.players[s.current];
  const seen = new Set<string>();
  for (const h of p.hand) {
    if (!canSquadPlay(s, h) || seen.has(h.card.id)) continue;
    seen.add(h.card.id);
    const targets = squadPlayTargets(s, h.card);
    const tl: (string | undefined)[] = targets.length ? targets : [undefined];
    if (isUnit(h.card.category)) {
      // 줄마다 빈칸 하나씩만 후보로
      const rows = new Map<number, SquadSlot>();
      for (const sl of emptySlots(p)) if (!rows.has(sl.row)) rows.set(sl.row, sl);
      for (const slot of rows.values()) for (const target of tl) out.push({ type: 'play', iid: h.iid, slot, target });
    } else if (h.card.category === 'spell' && h.card.source !== 'token') {
      const cs = casters(s, s.current);
      // 시전자는 공격을 못 하게 되므로, 이미 공격할 수 없는 캐릭터를 먼저 쓰는 두 후보만
      const ranked = [...cs].sort((a, b) => Number(canSquadAttack(s, a)) - Number(canSquadAttack(s, b)) || a.attack - b.attack).slice(0, 2);
      for (const c of ranked) for (const target of tl) out.push({ type: 'play', iid: h.iid, target, caster: c.uid });
    } else for (const target of tl) out.push({ type: 'play', iid: h.iid, target });
  }
  const mseen = new Set<string>();
  for (const h of p.hand) {
    if (mseen.has(h.card.id)) continue;
    mseen.add(h.card.id);
    const e = h.card.effects.find((x) => x.trigger === 'play' && needsChoice(x));
    const tl: (string | undefined)[] = e ? squadChoiceTargets(s, s.current, e) : [];
    for (const u of mergeTargets(s, h)) for (const target of tl.length ? tl : [undefined]) out.push({ type: 'merge', iid: h.iid, onto: u.uid, target });
  }
  for (const u of squadUnits(p)) for (const t of squadAttackTargets(s, u)) out.push({ type: 'attack', uid: u.uid, target: t.uid });
  out.push({ type: 'endTurn' });
  return out;
}

function unitScore(s: SquadState, u: SquadUnit, row: number): number {
  let v = u.attack * 1.2 + u.health + (u.barrier ? 1.5 : 0) + (has(u, 'guard') ? 1 : 0);
  if (u.isChar) v += 6 + u.health * 0.5;
  // 자리: 유형에 맞는 줄이면 가산, 캐릭터가 앞에서 맞고 있으면 감산
  if (s.rules.attackerRowMatters) {
    if (u.stance === 'melee' && row === 0) v += 1;
    if (u.stance === 'ranged' && row <= 1) v += 1;
  }
  // 뒷줄일수록 덜 맞음: 캐릭터는 뒤로, 소환수·수호는 앞으로
  if (u.isChar) v += row * 0.8;
  else if (row === 0) v += 0.5 + (has(u, 'guard') ? 1 : 0);
  return v;
}

export function squadEval(s: SquadState, me: SquadPlayerId): number {
  if (s.winner !== null) return s.winner === me ? 1e6 : s.winner === 'draw' ? 0 : -1e6;
  let score = 0;
  for (const p of s.players) {
    let v = 0;
    p.rows.forEach((r, row) => r.forEach((u) => u && (v += unitScore(s, u, row))));
    v += characters(p).length * 5;
    v += p.hand.length * 1.2 - p.hand.reduce((a, h) => a + (h.wear ?? 0) * 0.5, 0);
    score += p.id === me ? v : -v;
  }
  return score;
}

/** 탐욕 AI: 가능한 수를 하나씩 해 보고 평가가 가장 좋아지는 수를 고릅니다(더 나아지는 수가 없으면 턴 종료) */
export function squadAiStep(s: SquadState, allow: (a: SquadAction) => boolean = () => true): SquadAction {
  const me = s.current;
  const base = squadEval(s, me);
  let best: SquadAction = { type: 'endTurn' };
  let bestScore = base + 0.01;
  for (const a of squadLegalActions(s)) {
    if (a.type === 'endTurn' || !allow(a)) continue;
    let v: number;
    try {
      v = squadEval(applySquad(s, a), me);
    } catch {
      continue;
    }
    if ((a.type === 'play' || a.type === 'merge') && v > -1e5) v += 0.5; // 에테르를 남기지 않게 약간 가산
    if (v > bestScore) {
      bestScore = v;
      best = a;
    }
  }
  return best;
}

export function squadAiTurn(s: SquadState, maxSteps = 40, allow?: (a: SquadAction) => boolean): SquadState {
  const who = s.current;
  for (let i = 0; i < maxSteps && s.winner === null && s.current === who; i++) s = applySquad(s, squadAiStep(s, allow));
  if (s.winner === null && s.current === who) s = applySquad(s, { type: 'endTurn' });
  return s;
}
