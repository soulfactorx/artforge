// 플레이어 파일(.artforge-player.json): 플레이어 + 덱 + 그 덱의 커스텀 카드·리더(그림 포함)를 한 파일로.
// 가져오는 파일은 남이 만든 신뢰할 수 없는 데이터라서 크기·형식·값 범위·예산 공식을 모두 검사합니다.
import { sanitizePrivacy } from '../engine/privacy';
import { checkBudget } from '../engine/budget';
import { DIFFICULTIES, PLAY_STYLES } from '../engine/aiBrain';
import {
  CATEGORIES,
  ELEMENTS,
  RARITIES,
  type Action,
  type Card,
  type Deck,
  type Effect,
  type Element,
  type Keyword,
  type LeaderDef,
  type TargetKind,
  type Trigger,
} from '../engine/types';
import { LINE_EVENTS, type LineEvent, type Persona } from './personas';

export const PACK_FORMAT = 'artforge-player';
export const PACK_VERSION = 1;
export const MAX_PACK_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_CHARS = 1_200_000; // 약 900KB
const MAX_CARDS = 60;

export const KEYWORDS: Keyword[] = ['guard', 'charge', 'rush', 'ranged', 'barrier', 'lifesteal', 'stealth', 'growth'];
const TRIGGERS: Trigger[] = ['play', 'death', 'turnStart', 'turnEnd'];
const ACTIONS: Action[] = ['damage', 'heal', 'draw', 'buff', 'debuff', 'summon', 'freeze', 'grantBarrier', 'bounce', 'destroy', 'gainEther', 'armor', 'rollDamage'];
const TARGETS: TargetKind[] = [
  'self',
  'chosenEnemy',
  'chosenEnemyUnit',
  'chosenAllyUnit',
  'randomEnemy',
  'randomEnemyUnit',
  'randomAllyUnit',
  'enemyLeader',
  'myLeader',
  'allEnemyUnits',
  'allAllyUnits',
  'allyTagUnits',
  'none',
];

export interface PlayerPack {
  format: typeof PACK_FORMAT;
  version: number;
  exportedAt: string;
  player: Omit<Persona, 'id' | 'builtin' | 'deckId' | 'createdAt'>;
  deck: Omit<Deck, 'id' | 'updatedAt'> | null;
  cards: Card[];
  leader: LeaderDef | null;
}

// ───────── 내보내기

/** 내보낼 때는 카드의 생성 근거(파일 이름·카메라·촬영 시각 등이 들어 있음)를 빼고 그림과 능력치만 담습니다 */
export function exportCard(c: Card): Card {
  return {
    id: c.id,
    name: c.name,
    category: c.category,
    element: c.element,
    cost: c.cost,
    attack: c.attack,
    health: c.health,
    rarity: c.rarity,
    keywords: c.keywords,
    effects: c.effects,
    tags: c.tags,
    flavor: c.flavor,
    source: 'image',
    emoji: c.emoji,
    image: c.image ? { thumb: c.image.thumb, hash: c.image.hash } : undefined,
    privateOnly: c.privateOnly,
    privacy: c.privacy,
  };
}

export function buildPack(player: Persona, deck: Deck | null, cardById: Map<string, Card>, leaderById: Map<string, LeaderDef>): PlayerPack {
  const cards: Card[] = [];
  let leader: LeaderDef | null = null;
  if (deck) {
    for (const id of new Set(deck.cardIds)) {
      const c = cardById.get(id);
      if (c && c.source === 'image') cards.push(exportCard(c));
    }
    const l = leaderById.get(deck.leaderId);
    if (l && !l.id.startsWith('leader_')) leader = { ...l, image: l.image ? { thumb: l.image.thumb, hash: l.image.hash } : undefined };
  }
  return {
    format: PACK_FORMAT,
    version: PACK_VERSION,
    exportedAt: new Date().toISOString(),
    player: { name: player.name, emoji: player.emoji, style: player.style, difficulty: player.difficulty, tone: player.tone, lines: player.lines },
    deck: deck ? { name: deck.name, leaderId: deck.leaderId, secondary: deck.secondary, cardIds: deck.cardIds, presetId: deck.presetId } : null,
    cards,
    leader,
  };
}

// ───────── 가져오기 검증

export class PackError extends Error {}

export function obj(v: unknown, what: string): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new PackError(`${what}: 형식이 올바르지 않습니다`);
  return v as Record<string, unknown>;
}

/** 제어 문자를 지우고 길이를 자릅니다. 화면에는 항상 글자로만 표시됩니다(HTML로 해석하지 않음) */
export function cleanText(v: unknown, max: number, what: string, required = true): string {
  if (v === undefined || v === null) {
    if (required) throw new PackError(`${what}: 값이 없습니다`);
    return '';
  }
  if (typeof v !== 'string') throw new PackError(`${what}: 글자가 아닙니다`);
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  return [...t].slice(0, max).join('');
}

export function int(v: unknown, min: number, max: number, what: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new PackError(`${what}: ${min}~${max} 사이의 정수여야 합니다`);
  return v;
}

export function oneOf<T extends string>(v: unknown, list: readonly T[], what: string): T {
  if (typeof v !== 'string' || !list.includes(v as T)) throw new PackError(`${what}: 허용되지 않는 값(${String(v).slice(0, 20)})`);
  return v as T;
}

export function id(v: unknown, what: string): string {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(v)) throw new PackError(`${what}: id 형식이 올바르지 않습니다`);
  return v;
}

export function image(v: unknown, what: string) {
  if (v === undefined || v === null) return undefined;
  const o = obj(v, what);
  const thumb = o.thumb;
  if (typeof thumb !== 'string' || thumb.length > MAX_IMAGE_CHARS || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(thumb))
    throw new PackError(`${what}: 그림은 JPEG/PNG/WebP data URL이어야 합니다(최대 약 900KB)`);
  const hash = typeof o.hash === 'string' && /^[0-9a-f]{16}$/.test(o.hash) ? o.hash : '0000000000000000';
  return { thumb, hash };
}

function effect(v: unknown, what: string): Effect {
  const o = obj(v, what);
  const cond = obj(o.condition ?? { type: 'none' }, `${what} 조건`);
  const condition: Effect['condition'] =
    cond.type === 'allyTag' ? { type: 'allyTag', tag: cleanText(cond.tag, 12, `${what} 조건 태그`) } : (oneOf(cond.type, ['none'] as const, `${what} 조건`), { type: 'none' });
  const e: Effect = {
    trigger: oneOf(o.trigger, TRIGGERS, `${what} 트리거`),
    condition,
    action: oneOf(o.action, ACTIONS, `${what} 행동`),
    target: oneOf(o.target, TARGETS, `${what} 대상`),
    amount: int(o.amount, 0, 20, `${what} 수치`),
  };
  if (o.amount2 !== undefined) e.amount2 = int(o.amount2, 0, 20, `${what} 수치2`);
  if (o.amount3 !== undefined) e.amount3 = int(o.amount3, 0, 20, `${what} 수치3`);
  if (o.tag !== undefined) e.tag = cleanText(o.tag, 12, `${what} 태그`);
  if (e.action === 'rollDamage') {
    if (e.amount < 1 || e.amount > 3) throw new PackError(`${what}: 주사위는 1~3개까지입니다`);
    if (![4, 6, 8, 10, 12, 20].includes(e.amount2 ?? 6)) throw new PackError(`${what}: 주사위 면 수는 4·6·8·10·12·20 중 하나여야 합니다`);
  }
  return e;
}

/** 규칙 모듈의 사건표처럼 틀린 효과를 버려야 할 때 쓰는 검사(예외 대신 null) */
export function effectOrNull(v: unknown): Effect | null {
  try {
    return effect(v, '효과');
  } catch {
    return null;
  }
}

export function list(v: unknown, max: number, what: string): unknown[] {
  if (!Array.isArray(v)) throw new PackError(`${what}: 목록이 아닙니다`);
  if (v.length > max) throw new PackError(`${what}: 최대 ${max}개까지입니다`);
  return v;
}

export function validateCard(v: unknown, i: number): Card {
  const what = `카드 ${i + 1}`;
  const o = obj(v, what);
  const name = cleanText(o.name, 20, `${what} 이름`);
  const card: Card = {
    id: id(o.id, what),
    name: name || '이름 없는 카드',
    category: oneOf(o.category, CATEGORIES, `${what} 카테고리`),
    element: oneOf(o.element, ELEMENTS, `${what} 속성`),
    cost: int(o.cost, 0, 10, `${what} 코스트`),
    attack: int(o.attack, 0, 30, `${what} 공격력`),
    health: int(o.health, 0, 40, `${what} 체력`),
    rarity: oneOf(o.rarity, RARITIES, `${what} 희귀도`),
    keywords: [...new Set(list(o.keywords ?? [], 4, `${what} 키워드`).map((k) => oneOf(k, KEYWORDS, `${what} 키워드`)))],
    effects: list(o.effects ?? [], 3, `${what} 효과`).map((e, j) => effect(e, `${what} 효과 ${j + 1}`)),
    tags: list(o.tags ?? [], 5, `${what} 태그`).map((t) => cleanText(t, 12, `${what} 태그`)).filter(Boolean),
    flavor: cleanText(o.flavor, 60, `${what} 플레이버`, false),
    source: 'image',
    image: image(o.image, `${what} 그림`),
    privateOnly: o.privateOnly === true ? true : undefined,
    privacy: sanitizePrivacy(o.privacy, o.privateOnly === true),
    createdAt: Date.now(),
  };
  if (!card.privacy) delete card.privacy;
  if (typeof o.emoji === 'string') card.emoji = cleanText(o.emoji, 4, `${what} 이모지`, false) || undefined;
  const check = checkBudget(card);
  if (!check.ok) throw new PackError(`${what}(${card.name}): 예산 공식에 맞지 않습니다 — ${check.problems.join(', ')}`);
  return card;
}

export function validateLeader(v: unknown): LeaderDef {
  const o = obj(v, '리더');
  return {
    id: id(o.id, '리더'),
    name: cleanText(o.name, 20, '리더 이름') || '이름 없는 리더',
    element: oneOf(o.element, ELEMENTS, '리더 속성'),
    emoji: typeof o.emoji === 'string' ? cleanText(o.emoji, 4, '리더 이모지', false) || undefined : undefined,
    image: image(o.image, '리더 그림'),
    skillName: cleanText(o.skillName, 20, '리더 스킬 이름') || '스킬',
    skill: effect(o.skill, '리더 스킬'),
  };
}

export function validatePlayer(v: unknown): PlayerPack['player'] {
  const o = obj(v, '플레이어');
  const linesIn = obj(o.lines ?? {}, '대사');
  const lines = {} as Record<LineEvent, string[]>;
  for (const ev of LINE_EVENTS) {
    lines[ev] = list(linesIn[ev] ?? [], 10, `대사(${ev})`)
      .map((l) => cleanText(l, 60, `대사(${ev})`))
      .filter(Boolean);
  }
  return {
    name: cleanText(o.name, 20, '플레이어 이름') || '이름 없는 플레이어',
    emoji: cleanText(o.emoji, 4, '이모지', false) || '🙂',
    style: oneOf(o.style, PLAY_STYLES, '플레이 유형'),
    difficulty: oneOf(o.difficulty, DIFFICULTIES, '난이도'),
    tone: cleanText(o.tone, 200, '말투', false),
    lines,
  };
}

export interface ImportResult {
  player: Persona;
  deck: Deck | null;
  cards: Card[];
  leader: LeaderDef | null;
  notes: string[];
}

export interface ImportContext {
  /** 이미 있는 카드(샘플 포함) */
  cards: Map<string, Card>;
  leaders: Map<string, LeaderDef>;
  presetIds: Set<string>;
  newId: (prefix: string) => string;
}

export const sameCard = (a: Card, b: Card) =>
  a.name === b.name && a.category === b.category && a.cost === b.cost && a.attack === b.attack && a.health === b.health && a.image?.hash === b.image?.hash;

/** 파일 내용(문자열)을 검사해 저장할 수 있는 형태로 바꿉니다. 문제가 있으면 이유와 함께 예외 */
export function parsePack(text: string, ctx: ImportContext): ImportResult {
  if (text.length > MAX_PACK_BYTES) throw new PackError('파일이 너무 큽니다(최대 20MB)');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new PackError('JSON 파일이 아닙니다');
  }
  const o = obj(raw, '파일');
  if (o.format !== PACK_FORMAT) throw new PackError('아트포지 플레이어 파일이 아닙니다');
  if (typeof o.version !== 'number' || o.version > PACK_VERSION) throw new PackError('더 새 버전의 앱에서 만든 파일입니다. 앱을 업데이트해 주세요');
  const notes: string[] = [];
  const p = validatePlayer(o.player);

  // 카드: id가 겹치면 같은 카드는 그대로 쓰고, 다른 카드면 새 id를 붙입니다
  const remap = new Map<string, string>();
  const cards: Card[] = [];
  list(o.cards ?? [], MAX_CARDS, '카드').forEach((v, i) => {
    const c = validateCard(v, i);
    const existing = ctx.cards.get(c.id);
    if (existing && sameCard(existing, c)) {
      remap.set(c.id, existing.id);
      return;
    }
    const fresh = existing ? { ...c, id: ctx.newId('card') } : c;
    remap.set(c.id, fresh.id);
    cards.push(fresh);
  });
  if (cards.some((c) => c.privateOnly)) notes.push('개인용 표시가 있는 카드가 들어 있습니다(공개 공유·랭크전 제외 대상).');

  let leader: LeaderDef | null = null;
  const leaderRemap = new Map<string, string>();
  if (o.leader) {
    const l = validateLeader(o.leader);
    const existing = ctx.leaders.get(l.id);
    if (existing && existing.name === l.name && existing.element === l.element) leaderRemap.set(l.id, existing.id);
    else {
      leader = existing ? { ...l, id: ctx.newId('leader') } : l;
      leaderRemap.set(l.id, leader.id);
    }
  }

  let deck: Deck | null = null;
  if (o.deck) {
    const d = obj(o.deck, '덱');
    const ids = list(d.cardIds, 60, '덱 카드').map((x) => id(x, '덱 카드'));
    const cardIds: string[] = [];
    let missing = 0;
    for (const x of ids) {
      const mapped = remap.get(x) ?? (ctx.cards.has(x) ? x : undefined);
      if (mapped) cardIds.push(mapped);
      else missing++;
    }
    if (missing) notes.push(`덱에서 찾을 수 없는 카드 ${missing}장을 뺐습니다.`);
    const leaderIdRaw = id(d.leaderId, '덱 리더');
    const leaderId = leaderRemap.get(leaderIdRaw) ?? (ctx.leaders.has(leaderIdRaw) ? leaderIdRaw : undefined);
    if (!leaderId) throw new PackError('덱의 리더를 찾을 수 없습니다');
    const presetId = typeof d.presetId === 'string' && ctx.presetIds.has(d.presetId) ? d.presetId : undefined;
    deck = {
      id: ctx.newId('deck'),
      name: cleanText(d.name, 30, '덱 이름') || `${p.name}의 덱`,
      leaderId,
      secondary: d.secondary === null || d.secondary === undefined ? null : oneOf(d.secondary, ELEMENTS, '보조 속성') as Element,
      cardIds,
      updatedAt: Date.now(),
      presetId,
    };
  }

  const player: Persona = { ...p, id: ctx.newId('player'), deckId: deck?.id, createdAt: Date.now() };
  return { player, deck, cards, leader, notes };
}

export function isPackError(e: unknown): e is Error {
  return e instanceof PackError;
}
