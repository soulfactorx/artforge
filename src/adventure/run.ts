// SPDX-License-Identifier: AGPL-3.0-or-later
// 모험 모드 엔진(설계서 9.5 첫 버전): 캠페인 방식, 지역 1개(갈림길 지도 15칸), 보스 1명.
// 모든 결정은 시드 난수라서 같은 선택이면 같은 결과가 나옵니다. 화면과 무관한 순수 함수 모음입니다.
import { STANDARD_RULES } from '../data/presets';
import { defaultModule, MULT_TABLES } from '../engine/modules';
import { autoComplete } from '../engine/deck';
import { createGame, type GameState } from '../engine/game';
import { nextRandom } from '../engine/rng';
import type { Card, Element, LeaderDef, Rules } from '../engine/types';
import type { AiProfile } from '../engine/aiBrain';
import { BASE_STATS, EVENTS, RELIC_IDS, RELICS, STAT_IDS, TRAIT_IDS, type EventChoice, type Outcome, type RelicId, type StatId, type Stats, type TraitId } from './data';

export type NodeKind = 'battle' | 'elite' | 'event' | 'shop' | 'camp' | 'boss';
export const NODE_LABEL: Record<NodeKind, string> = { battle: '전투', elite: '정예', event: '사건', shop: '상점', camp: '모닥불', boss: '보스' };
export const NODE_ICON: Record<NodeKind, string> = { battle: '⚔️', elite: '💀', event: '❓', shop: '🛒', camp: '🔥', boss: '👑' };

export interface MapNode {
  id: string;
  row: number;
  col: number;
  kind: NodeKind;
  next: string[];
}

export interface AdvCard {
  uid: string;
  card: Card;
  upgraded?: boolean;
}

export interface EventState {
  id: string;
  /** 화면에 보이는 문장(AI가 다시 쓴 문장 또는 템플릿) */
  text: string;
  title: string;
  tag: string;
  /** AI 모델이 글을 다시 썼는지(한 번만 시도) */
  narrated?: 'ai' | 'template';
  result?: { choice: number; roll?: number; total?: number; dc?: number; ok: boolean; crit?: 'success' | 'fail'; text: string; changes: string[] };
}

export interface ShopState {
  cards: { card: Card; price: number; sold?: boolean }[];
  relics: { id: RelicId; price: number; sold?: boolean }[];
  removePrice: number;
  removed?: boolean;
}

export type Screen =
  | { kind: 'map' }
  | { kind: 'battle'; node: string }
  | { kind: 'reward'; node: string; cards: Card[]; gold: number; xp: number; relic?: RelicId; picked?: boolean; note?: string }
  | { kind: 'event'; node: string; event: EventState }
  | { kind: 'shop'; node: string; shop: ShopState }
  | { kind: 'camp'; node: string; done?: string }
  | { kind: 'levelup'; offers: TraitId[]; points: number; rewarded?: boolean }
  | { kind: 'won' }
  | { kind: 'lost' };

export interface BattleSave {
  state: GameState;
  history: GameState[];
  turnStarts: GameState[];
  profile: AiProfile;
  personaIdx: number;
  node: string;
  /** 사건에서 생긴 전투면 끝나고 지도로 */
  fromEvent?: boolean;
}

export interface Run {
  v: 1;
  id: string;
  seed: number;
  rng: number;
  createdAt: number;
  region: number;
  regionName: string;
  leader: LeaderDef;
  hp: number;
  maxHp: number;
  gold: number;
  xp: number;
  level: number;
  stats: Stats;
  traits: TraitId[];
  relics: RelicId[];
  dollUsed?: boolean;
  deck: AdvCard[];
  /** 보상·상점에 나오는 카드 후보(내 카드 + 샘플) */
  pool: Card[];
  map: MapNode[];
  at: string | null;
  cleared: string[];
  screen: Screen;
  /** 끝나고 돌아갈 화면(레벨업이 끼어들 때) */
  after?: Screen;
  battle?: BattleSave;
  /** 캠페인: 지역 시작 때의 상태(지면 여기서 다시) */
  checkpoint?: Omit<Run, 'checkpoint'>;
  log: string[];
  stats2?: { battles: number; wins: number; events: number };
}

export const START_GOLD = 80;
export const START_HP = 50;
export const DECK_START = 15;
export const XP_PER_LEVEL = 12;
const ROWS = [2, 3, 2, 3, 2, 2, 1];

// ───────── 난수
function rnd(run: Run): number {
  const [v, n] = nextRandom(run.rng);
  run.rng = n;
  return v;
}
const pick = <T,>(run: Run, arr: readonly T[]): T => arr[Math.floor(rnd(run) * arr.length) % arr.length];
function shuffle<T>(run: Run, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd(run) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const say = (run: Run, t: string) => {
  run.log.push(t);
  if (run.log.length > 120) run.log.shift();
};

// ───────── 지도: 7줄(2·3·2·3·2·2·1 = 15칸), 갈림길로 이어짐. 한 번 지나가면 7칸
export function makeMap(run: Run): MapNode[] {
  const nodes: MapNode[] = [];
  const kinds: NodeKind[][] = [
    ['battle', 'battle'],
    shuffle(run, ['battle', 'event', 'event']),
    shuffle(run, ['shop', 'elite']),
    shuffle(run, ['event', 'battle', 'elite']),
    shuffle(run, ['battle', 'event']),
    shuffle(run, ['camp', pick(run, ['camp', 'shop'] as NodeKind[])]),
    ['boss'],
  ];
  ROWS.forEach((n, row) => {
    for (let col = 0; col < n; col++) nodes.push({ id: `n${row}-${col}`, row, col, kind: kinds[row][col], next: [] });
  });
  for (let row = 0; row < ROWS.length - 1; row++) {
    const cur = nodes.filter((x) => x.row === row);
    const nxt = nodes.filter((x) => x.row === row + 1);
    for (const c of cur) {
      // 비율로 가까운 칸 1개 + 가끔 옆 칸 1개
      const pos = ((c.col + 0.5) / cur.length) * nxt.length - 0.5;
      const a = Math.max(0, Math.min(nxt.length - 1, Math.round(pos)));
      c.next = [nxt[a].id];
      const b = a + (rnd(run) < 0.5 ? -1 : 1);
      if (b >= 0 && b < nxt.length && rnd(run) < 0.6) c.next.push(nxt[b].id);
    }
    // 들어오는 길이 없는 칸 이어 주기
    for (const n of nxt) {
      if (!cur.some((c) => c.next.includes(n.id))) {
        const near = cur.reduce((best, c) => (Math.abs(c.col / cur.length - n.col / nxt.length) < Math.abs(best.col / cur.length - n.col / nxt.length) ? c : best));
        near.next.push(n.id);
      }
    }
  }
  return nodes;
}

export function reachable(run: Run): string[] {
  if (run.screen.kind !== 'map') return [];
  if (!run.at) return run.map.filter((n) => n.row === 0).map((n) => n.id);
  return run.map.find((n) => n.id === run.at)?.next ?? [];
}

// ───────── 시작
export function newRun(opts: { leader: LeaderDef; deck: Card[]; pool: Card[]; seed: number; regionName?: string }): Run {
  const run: Run = {
    v: 1,
    id: `adv_${opts.seed.toString(36)}`,
    seed: opts.seed,
    rng: opts.seed >>> 0,
    createdAt: Date.now(),
    region: 1,
    regionName: opts.regionName ?? '첫 번째 지역',
    leader: opts.leader,
    hp: START_HP,
    maxHp: START_HP,
    gold: START_GOLD,
    xp: 0,
    level: 1,
    stats: { ...BASE_STATS[opts.leader.element] },
    traits: [],
    relics: [],
    deck: opts.deck.slice(0, DECK_START).map((card, i) => ({ uid: `c${i}`, card })),
    pool: opts.pool.filter((c) => !c.land),
    map: [],
    at: null,
    cleared: [],
    screen: { kind: 'map' },
    log: [],
    stats2: { battles: 0, wins: 0, events: 0 },
  };
  run.map = makeMap(run);
  say(run, `${run.leader.name}의 모험이 시작됐어요. 리더 체력 ${run.hp}, 골드 ${run.gold}.`);
  run.checkpoint = snapshot(run);
  return run;
}

function snapshot(run: Run): Omit<Run, 'checkpoint'> {
  const { checkpoint: _c, ...rest } = run;
  void _c;
  return structuredClone(rest);
}

/** 캠페인: 지면 지역 처음부터 다시 */
export function restartRegion(run: Run): Run {
  if (!run.checkpoint) return run;
  const next: Run = { ...structuredClone(run.checkpoint), checkpoint: run.checkpoint };
  next.log = [...next.log, '지역 처음부터 다시 시작했어요.'];
  return next;
}

// ───────── 칸으로 들어가기
export function enter(prev: Run, nodeId: string): Run {
  const run = structuredClone(prev);
  if (!reachable(run).includes(nodeId)) throw new Error('갈 수 없는 칸');
  const node = run.map.find((n) => n.id === nodeId)!;
  run.at = nodeId;
  switch (node.kind) {
    case 'battle':
    case 'elite':
    case 'boss':
      run.screen = { kind: 'battle', node: nodeId };
      run.battle = makeBattle(run, node.kind, nodeId);
      break;
    case 'event':
      run.screen = { kind: 'event', node: nodeId, event: makeEvent(run) };
      break;
    case 'shop':
      run.screen = { kind: 'shop', node: nodeId, shop: makeShop(run) };
      break;
    case 'camp':
      run.screen = { kind: 'camp', node: nodeId };
      break;
  }
  return run;
}

function done(run: Run, nodeId: string) {
  if (!run.cleared.includes(nodeId)) run.cleared.push(nodeId);
}

/** 지도로 돌아가기(레벨업이 있으면 먼저) */
function toMap(run: Run) {
  const node = run.map.find((n) => n.id === run.at);
  if (node) done(run, node.id);
  run.screen = { kind: 'map' };
  levelCheck(run);
}

// ───────── 전투
const ENEMY = {
  battle: { hp: 14, deck: 10, difficulty: 'easy', gold: 25, xp: 6 },
  elite: { hp: 22, deck: 13, difficulty: 'normal', gold: 45, xp: 12 },
  boss: { hp: 30, deck: 16, difficulty: 'hard', gold: 100, xp: 20 },
} as const;

/** 보스 룰: 극적 배율 + 턴 사건표 */
export function bossRules(): Rules {
  return {
    ...STANDARD_RULES,
    turnSeconds: 0,
    enforceElements: false,
    modules: [{ ...defaultModule('mult-dice'), mode: 'dramatic', table: structuredClone(MULT_TABLES.dramatic) }, defaultModule('event-table')],
  };
}

export function adventureRules(kind: 'battle' | 'elite' | 'boss'): Rules {
  return kind === 'boss' ? bossRules() : { ...STANDARD_RULES, turnSeconds: 0, enforceElements: false };
}

/** 유물·특성으로 바뀐 전투용 카드 */
export function battleCard(run: Run, c: Card): Card {
  let card = c;
  const sharp = (run.traits.includes('sharp') ? 1 : 0) + (run.relics.includes('whetstone') ? 1 : 0);
  const tough = (run.traits.includes('beastKin') ? 1 : 0) + (run.relics.includes('gloves') ? 1 : 0);
  if (card.category === 'character' && sharp) card = { ...card, attack: card.attack + sharp };
  if (card.category === 'beast' && tough) card = { ...card, health: card.health + tough };
  return card;
}

export function makeBattle(run: Run, kind: 'battle' | 'elite' | 'boss', node: string, fromEvent = false): BattleSave {
  const e = ENEMY[kind];
  const rules = adventureRules(kind);
  const seed = Math.floor(rnd(run) * 2 ** 31);
  const leaders = enemyLeaders();
  const foeLeader = kind === 'boss' ? bossLeader() : leaders[Math.floor(rnd(run) * leaders.length)];
  const foeDeck = autoComplete([], run.pool, foeLeader, null, { ...rules, deckSize: e.deck }, seed);
  const mine = run.deck.map((d) => battleCard(run, d.card));
  let s = createGame(rules, { name: '나', leader: run.leader, deck: mine }, { name: kind === 'boss' ? `👑 ${foeLeader.name}` : foeLeader.name, leader: foeLeader, deck: foeDeck, isAI: true }, seed);
  s = applyBonuses(run, s, e.hp);
  return { state: s, history: [], turnStarts: [], profile: { style: kind === 'boss' ? 'aggro' : 'balanced', difficulty: e.difficulty }, personaIdx: Math.floor(rnd(run) * 1000), node, fromEvent };
}

/** 리더 체력 이어 붙이기, 적 체력, 능력치·특성·유물 전투 보너스 */
export function applyBonuses(run: Run, s0: GameState, foeHp: number): GameState {
  const s = structuredClone(s0);
  const me = s.players[0];
  const foe = s.players[1];
  me.hp = run.hp;
  me.maxHp = run.maxHp;
  foe.hp = foeHp;
  foe.maxHp = foeHp;
  me.armor += Math.floor(run.stats.str / 2) + (run.traits.includes('thickSkin') ? 3 : 0) + (run.relics.includes('oldShield') ? 4 : 0);
  const ether = (run.stats.wis >= 6 ? 1 : 0) + (run.traits.includes('etherStart') ? 1 : 0) + (run.relics.includes('etherCrystal') ? 1 : 0);
  if (ether) {
    me.maxEther += ether;
    if (s.current === 0) me.ether += ether;
  }
  const extra = (run.stats.agi >= 6 ? 1 : 0) + (run.traits.includes('quickHands') ? 1 : 0) + (run.relics.includes('backpack') ? 1 : 0);
  for (let i = 0; i < extra && me.deck.length; i++) me.hand.push(me.deck.shift()!);
  return s;
}

function enemyLeaders(): LeaderDef[] {
  return ENEMY_LEADERS;
}

/** 이기면 보상 화면, 지면 캠페인 재시작 화면 */
export function finishBattle(prev: Run, s: GameState): Run {
  const run = structuredClone(prev);
  const b = run.battle;
  if (!b) return run;
  const node = run.map.find((n) => n.id === b.node)!;
  const kind = b.fromEvent ? 'battle' : (node.kind as 'battle' | 'elite' | 'boss');
  run.battle = undefined;
  run.stats2 = run.stats2 ?? { battles: 0, wins: 0, events: 0 };
  run.stats2.battles += 1;
  let hp = Math.max(0, s.players[0].hp);
  const won = s.winner === 0;
  if (!won && run.relics.includes('doll') && !run.dollUsed) {
    run.dollUsed = true;
    run.hp = 10;
    say(run, '🧸 수호 인형이 대신 쓰러지고 체력 10으로 버텼어요.');
    if (kind === 'boss') {
      run.screen = { kind: 'lost' };
      say(run, '보스를 쓰러뜨리지 못했어요.');
      return run;
    }
    toMap(run);
    return run;
  }
  if (!won) {
    run.hp = 0;
    run.screen = { kind: 'lost' };
    say(run, `${node ? NODE_LABEL[node.kind] : '전투'}에서 쓰러졌어요.`);
    return run;
  }
  run.stats2.wins += 1;
  if (run.relics.includes('feather')) hp += 4;
  if (run.traits.includes('medic')) hp += 3;
  run.hp = Math.min(run.maxHp, Math.max(1, hp));
  if (kind === 'boss') {
    run.screen = { kind: 'won' };
    run.gold += goldGain(run, ENEMY.boss.gold + (run.relics.includes('orb') ? 30 : 0));
    say(run, `👑 보스를 쓰러뜨렸어요! 모험 완료.`);
    return run;
  }
  const e = ENEMY[kind];
  const gold = goldGain(run, e.gold + (kind === 'elite' && run.relics.includes('orb') ? 30 : 0));
  const cards = rewardCards(run, run.relics.includes('mirror') ? 4 : 3);
  const relic = kind === 'elite' ? randomRelic(run) : undefined;
  run.screen = { kind: 'reward', node: b.node, cards, gold, xp: e.xp, relic };
  run.gold += gold;
  run.xp += e.xp;
  if (relic) gainRelic(run, relic);
  say(run, `승리! 골드 +${gold}, 경험치 +${e.xp}${relic ? `, 유물 ${RELICS[relic].name}` : ''}`);
  if (b.fromEvent) (run.screen as { note?: string }).note = '사건에서 벌어진 전투';
  return run;
}

function goldGain(run: Run, base: number): number {
  let g = base * (1 + run.stats.luck * 0.05);
  if (run.relics.includes('mapPiece')) g *= 1.25;
  if (run.traits.includes('scholar')) g += 10;
  return Math.round(g);
}

function rewardCards(run: Run, n: number): Card[] {
  const el = run.leader.element;
  const pool = run.pool.filter((c) => !c.land);
  const near = pool.filter((c) => c.element === el || c.element === 'neutral');
  const out: Card[] = [];
  for (let i = 0; i < n * 4 && out.length < n; i++) {
    const src = rnd(run) < 0.6 && near.length ? near : pool;
    const c = pick(run, src);
    if (!out.some((x) => x.id === c.id)) out.push(c);
  }
  return out;
}

export function pickReward(prev: Run, idx: number | null): Run {
  const run = structuredClone(prev);
  if (run.screen.kind !== 'reward' || run.screen.picked) return run;
  if (idx !== null) {
    const c = run.screen.cards[idx];
    if (c) addCard(run, c);
  }
  run.screen.picked = true;
  toMap(run);
  return run;
}

function addCard(run: Run, c: Card) {
  run.deck.push({ uid: `c${Math.floor(rnd(run) * 2 ** 31).toString(36)}`, card: c });
  say(run, `덱에 ${c.name} 추가(${run.deck.length}장)`);
}

// ───────── 강화: 예산 +2
export function upgradeCard(c: Card): Card {
  const out: Card = structuredClone(c);
  out.name = c.name.endsWith('★') ? c.name : `${c.name} ★`;
  if (c.category === 'character' || c.category === 'beast') {
    out.attack += 1;
    out.health += 1;
    return out;
  }
  if (c.category === 'equipment') {
    out.attack += 1;
    out.health += 1;
    return out;
  }
  // 마법: 수치가 있는 효과 하나를 키우거나, 없으면 코스트 −1(최소 1)
  const e = out.effects.find((x) => ['damage', 'heal', 'armor', 'buff', 'draw', 'summon', 'debuff', 'gainEther', 'rollDamage'].includes(x.action));
  if (e) {
    if (e.action === 'rollDamage') e.amount2 = Math.min(20, (e.amount2 ?? 6) + 2);
    else if (e.action === 'heal' || e.action === 'armor') e.amount += 3;
    else if (e.action === 'draw' || e.action === 'gainEther' || e.action === 'summon') {
      if (out.cost > 1) out.cost -= 1;
      else e.amount += 1;
    } else e.amount += 1;
  } else out.cost = Math.max(1, out.cost - 1);
  return out;
}

export function upgradeInDeck(prev: Run, uid: string): Run {
  const run = structuredClone(prev);
  const d = run.deck.find((x) => x.uid === uid);
  if (!d || d.upgraded) return run;
  d.card = upgradeCard(d.card);
  d.upgraded = true;
  say(run, `${d.card.name} 강화`);
  return run;
}

// ───────── 모닥불
export function campRest(prev: Run): Run {
  const run = structuredClone(prev);
  if (run.screen.kind !== 'camp' || run.screen.done) return run;
  const heal = Math.round(run.maxHp * (run.relics.includes('herbs') ? 0.45 : 0.3));
  run.hp = Math.min(run.maxHp, run.hp + heal);
  run.screen.done = `체력 ${heal} 회복`;
  say(run, `🔥 모닥불에서 쉬어 체력 ${heal} 회복`);
  return run;
}
export function campUpgrade(prev: Run, uid: string): Run {
  if (prev.screen.kind !== 'camp' || prev.screen.done) return prev;
  const run = upgradeInDeck(prev, uid);
  if (run.screen.kind === 'camp') run.screen.done = `${run.deck.find((d) => d.uid === uid)?.card.name ?? '카드'} 강화`;
  return run;
}
export function leave(prev: Run): Run {
  const run = structuredClone(prev);
  toMap(run);
  return run;
}

// ───────── 상점
function makeShop(run: Run): ShopState {
  const disc = run.relics.includes('scale') ? 0.8 : 1;
  const price = (c: Card) => Math.round((c.rarity === 'legendary' ? 130 : c.rarity === 'epic' ? 95 : c.rarity === 'rare' ? 70 : 50) * disc);
  const cards = rewardCards(run, 4).map((card) => ({ card, price: price(card) }));
  const relics: ShopState['relics'] = [];
  for (let i = 0; i < 2; i++) {
    const r = randomRelic(run, relics.map((x) => x.id));
    if (r) relics.push({ id: r, price: Math.round(140 * disc) });
  }
  return { cards, relics, removePrice: Math.round(70 * disc) };
}

export function buyCard(prev: Run, i: number): Run {
  const run = structuredClone(prev);
  if (run.screen.kind !== 'shop') return run;
  const it = run.screen.shop.cards[i];
  if (!it || it.sold || run.gold < it.price) return run;
  run.gold -= it.price;
  it.sold = true;
  addCard(run, it.card);
  return run;
}
export function buyRelic(prev: Run, i: number): Run {
  const run = structuredClone(prev);
  if (run.screen.kind !== 'shop') return run;
  const it = run.screen.shop.relics[i];
  if (!it || it.sold || run.gold < it.price) return run;
  run.gold -= it.price;
  it.sold = true;
  gainRelic(run, it.id);
  return run;
}
export function removeCard(prev: Run, uid: string): Run {
  const run = structuredClone(prev);
  if (run.screen.kind !== 'shop' || run.screen.shop.removed || run.gold < run.screen.shop.removePrice || run.deck.length <= 8) return run;
  const i = run.deck.findIndex((d) => d.uid === uid);
  if (i < 0) return run;
  run.gold -= run.screen.shop.removePrice;
  const [d] = run.deck.splice(i, 1);
  run.screen.shop.removed = true;
  say(run, `덱에서 ${d.card.name} 제거(${run.deck.length}장)`);
  return run;
}

// ───────── 유물
function randomRelic(run: Run, except: RelicId[] = []): RelicId | undefined {
  const left = RELIC_IDS.filter((r) => !run.relics.includes(r) && !except.includes(r));
  return left.length ? pick(run, left) : undefined;
}

function gainRelic(run: Run, r: RelicId) {
  if (run.relics.includes(r)) return;
  run.relics.push(r);
  say(run, `유물 획득: ${RELICS[r].emoji} ${RELICS[r].name}`);
  if (r === 'coinPouch') run.gold += 60;
  if (r === 'boots') run.stats.agi += 2;
  if (r === 'book') run.stats.wis += 2;
  if (r === 'bracelet') run.stats.str += 2;
  if (r === 'hammer') {
    const cand = run.deck.filter((d) => !d.upgraded);
    if (cand.length) {
      const d = pick(run, cand);
      d.card = upgradeCard(d.card);
      d.upgraded = true;
      say(run, `🔨 ${d.card.name} 강화`);
    }
  }
}

// ───────── 사건
function makeEvent(run: Run): EventState {
  const seen = new Set(run.log.filter((l) => l.startsWith('사건:')).map((l) => l.slice(3).trim()));
  const fresh = EVENTS.filter((e) => !seen.has(e.title));
  const def = pick(run, fresh.length ? fresh : EVENTS);
  const tags = [...new Set(run.deck.flatMap((d) => d.card.tags))];
  const tag = tags.length ? pick(run, tags) : '나그네';
  run.stats2 = run.stats2 ?? { battles: 0, wins: 0, events: 0 };
  run.stats2.events += 1;
  say(run, `사건: ${def.title}`);
  return { id: def.id, title: def.title.replace(/\{tag\}/g, tag), text: fillEvent(def.text, tag, run.leader.name), tag };
}

export function fillEvent(t: string, tag: string, leader: string) {
  return t.replace(/\{tag\}/g, tag).replace(/\{leader\}/g, leader);
}

export function eventDef(id: string) {
  return EVENTS.find((e) => e.id === id)!;
}

export const checkBonus = (run: Run) => (run.traits.includes('fortune') ? 1 : 0) + (run.relics.includes('charm') ? 2 : 0);

/** 선택지 고르기: 판정이 있으면 1d20 + 능력치 ≥ 난이도. 20 대성공(보상 2배), 1 대실패 */
export function chooseEvent(prev: Run, choiceIdx: number): Run {
  const run = structuredClone(prev);
  if (run.screen.kind !== 'event' || run.screen.event.result) return run;
  const ev = run.screen.event;
  const def = eventDef(ev.id);
  const ch: EventChoice | undefined = def.choices[choiceIdx];
  if (!ch) return run;
  if (ch.cost && run.gold < ch.cost) return run;
  let ok = true;
  let roll: number | undefined;
  let total: number | undefined;
  let crit: 'success' | 'fail' | undefined;
  if (ch.stat && ch.dc) {
    roll = 1 + Math.floor(rnd(run) * 20);
    if (roll === 1 && run.relics.includes('luckyCoin')) {
      say(run, '🪙 행운의 동전으로 다시 굴림');
      roll = 1 + Math.floor(rnd(run) * 20);
    }
    total = roll + run.stats[ch.stat] + checkBonus(run);
    crit = roll === 20 ? 'success' : roll === 1 ? 'fail' : undefined;
    ok = crit === 'success' || (crit !== 'fail' && total >= ch.dc);
  }
  const out = ok ? ch.success : ch.fail ?? { text: '아무 일도 없었다.' };
  const changes = applyOutcome(run, out, crit === 'success' ? 2 : 1, crit === 'fail');
  ev.result = { choice: choiceIdx, roll, total, dc: ch.dc, ok, crit, text: out.text, changes };
  say(run, `${def.title.replace(/\{tag\}/g, ev.tag)}: ${ch.label} → ${ok ? '성공' : '실패'}${roll ? ` (🎲${roll}${total !== roll ? ` = ${total}` : ''} vs ${ch.dc})` : ''}`);
  return run;
}

/** 사건 결과 적용. 대성공은 좋은 것만 2배, 대실패는 체력 −3 더 */
function applyOutcome(run: Run, o: Outcome, mult: number, critFail: boolean): string[] {
  const ch: string[] = [];
  const good = (n: number) => (n > 0 ? n * mult : n);
  if (o.maxHp) {
    run.maxHp += good(o.maxHp);
    ch.push(`최대 체력 ${o.maxHp > 0 ? '+' : ''}${good(o.maxHp)}`);
  }
  const hp = (o.hp ?? 0) ? good(o.hp!) : 0;
  const hpTotal = hp - (critFail ? 3 : 0);
  if (hpTotal) {
    run.hp = Math.max(0, Math.min(run.maxHp, run.hp + hpTotal));
    ch.push(`체력 ${hpTotal > 0 ? '+' : ''}${hpTotal}`);
  }
  if (o.gold) {
    const g = o.gold > 0 ? goldGain(run, good(o.gold)) - (run.traits.includes('scholar') ? 10 : 0) : o.gold;
    run.gold = Math.max(0, run.gold + g);
    ch.push(`골드 ${g > 0 ? '+' : ''}${g}`);
  }
  if (o.xp) {
    run.xp += good(o.xp);
    ch.push(`경험치 +${good(o.xp)}`);
  }
  for (let i = 0; i < (o.card ? (o.card === 'lose' ? 1 : mult) : 0); i++) {
    if (o.card === 'gain') {
      const c = rewardCards(run, 1)[0];
      if (c) {
        addCard(run, c);
        ch.push(`카드 ${c.name} 얻음`);
      }
    } else if (o.card === 'upgrade') {
      const cand = run.deck.filter((d) => !d.upgraded);
      if (cand.length) {
        const d = pick(run, cand);
        d.card = upgradeCard(d.card);
        d.upgraded = true;
        ch.push(`${d.card.name} 강화`);
      }
    } else if (o.card === 'lose' && run.deck.length > 8) {
      const i2 = Math.floor(rnd(run) * run.deck.length);
      const [d] = run.deck.splice(i2, 1);
      ch.push(`${d.card.name} 잃음`);
    }
  }
  if (o.relic) {
    for (let i = 0; i < mult; i++) {
      const r = randomRelic(run);
      if (r) {
        gainRelic(run, r);
        ch.push(`유물 ${RELICS[r].name}`);
      }
    }
  }
  if (o.stat) {
    run.stats[o.stat] += 1;
    ch.push(`능력치 +1`);
  }
  if (o.battle) ch.push('전투 발생!');
  return ch;
}

/** 사건 결과를 확인하고 계속(전투가 생기면 전투로) */
export function eventContinue(prev: Run): Run {
  const run = structuredClone(prev);
  if (run.screen.kind !== 'event' || !run.screen.event.result) return run;
  const def = eventDef(run.screen.event.id);
  const ch = def.choices[run.screen.event.result.choice];
  const out = run.screen.event.result.ok ? ch.success : ch.fail;
  if (run.hp <= 0) {
    run.screen = { kind: 'lost' };
    say(run, '사건에서 쓰러졌어요.');
    return run;
  }
  if (out?.battle) {
    const node = run.screen.node;
    run.screen = { kind: 'battle', node };
    run.battle = makeBattle(run, 'battle', node, true);
    return run;
  }
  toMap(run);
  return run;
}

// ───────── 레벨업: 능력치 1점(별 조각이면 2점) + 최대 체력 +3 또는 특성
export const xpNeed = (level: number) => XP_PER_LEVEL * level;

function levelCheck(run: Run) {
  if (run.screen.kind !== 'map') return;
  if (run.xp >= xpNeed(run.level)) {
    run.xp -= xpNeed(run.level);
    run.level += 1;
    const offers = shuffle(run, TRAIT_IDS.filter((t) => !run.traits.includes(t))).slice(0, 2);
    run.screen = { kind: 'levelup', offers, points: 1 + (run.relics.includes('starShard') ? 1 : 0) };
    say(run, `레벨 ${run.level}!`);
  }
}

export function spendPoint(prev: Run, stat: StatId): Run {
  const run = structuredClone(prev);
  if (run.screen.kind !== 'levelup' || run.screen.points <= 0) return run;
  run.stats[stat] += 1;
  run.screen.points -= 1;
  return run;
}

export function levelReward(prev: Run, choice: 'hp' | TraitId): Run {
  const run = structuredClone(prev);
  if (run.screen.kind !== 'levelup' || run.screen.rewarded) return run;
  if (choice === 'hp') {
    run.maxHp += 3;
    run.hp += 3;
    say(run, '최대 체력 +3');
  } else if (run.screen.offers.includes(choice)) {
    run.traits.push(choice);
    say(run, `특성 획득: ${choice}`);
  } else return run;
  run.screen.rewarded = true;
  return run;
}

export function finishLevelUp(prev: Run): Run {
  const run = structuredClone(prev);
  if (run.screen.kind !== 'levelup' || run.screen.points > 0 || !run.screen.rewarded) return run;
  run.screen = { kind: 'map' };
  levelCheck(run);
  return run;
}

// ───────── 적 리더(모험 전용 이름, 리더 스킬은 기본 효과)
const L = (id: string, name: string, element: Element, emoji: string, amount = 2): LeaderDef => ({
  id,
  name,
  element,
  emoji,
  skillName: '거친 일격',
  skill: { trigger: 'play', condition: { type: 'none' }, action: 'damage', target: 'randomEnemy', amount },
});
const ENEMY_LEADERS: LeaderDef[] = [
  L('adv_bandit', '길목 산적', 'fire', '🗡️'),
  L('adv_slime', '숲 점액', 'forest', '🟢'),
  L('adv_crow', '까마귀 정찰병', 'shadow', '🐦‍⬛'),
  L('adv_golem', '녹슨 골렘', 'steel', '🗿'),
  L('adv_sprite', '물안개 요정', 'water', '💧'),
  L('adv_knight', '떠돌이 기사', 'light', '🛡️'),
];
export function bossLeader(): LeaderDef {
  return { ...L('adv_boss', '폭풍의 군주', 'shadow', '🌩️', 3), skillName: '폭풍 낙뢰' };
}

export const STATS_TOTAL = (s: Stats) => STAT_IDS.reduce((a, k) => a + s[k], 0);
