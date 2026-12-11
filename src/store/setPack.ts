// SPDX-License-Identifier: AGPL-3.0-or-later
// 전체 게임 세트(.artforge-set.json): 내 카드·덱·규칙·리더·플레이어·카드별 이펙트·배경·설정을 한 파일로.
// AI 모델 등록과 API 키는 절대 넣지 않습니다. 가져오는 파일은 플레이어 파일과 같은 수준으로 모두 검사합니다.
import { clampRules, RULE_FIELDS, STANDARD_RULES } from '../data/presets';
import { CATEGORIES, ELEMENTS, GAME_STYLES, type Card, type CardOrigin, type Deck, type Element, type LeaderDef, type MutatorId, type RulePreset, type Rules } from '../engine/types';
import type { Persona } from '../ai/personas';
import {
  cleanText,
  exportCard,
  id,
  int,
  KEYWORDS,
  list,
  obj,
  oneOf,
  PackError,
  sameCard,
  validateCard,
  validateLeader,
  validatePlayer,
  effectOrNull,
} from '../ai/playerPack';
import { EFFECT_IDS } from '../fx/effects';
import { sanitizeCustomDice, sanitizeModules } from '../engine/modules';
import { SOUND_IDS } from '../fx/sound';
import { BG_PRESETS } from '../ui/backgrounds';
import type { CardFx, CustomBackground } from './store';
import { DEFAULT_SETTINGS, type Settings } from './settings';

export const SET_FORMAT = 'artforge-set';
export const SET_VERSION = 1;
export const MAX_SET_BYTES = 300 * 1024 * 1024;
const MAX_BG_CHARS = 4_000_000; // 약 3MB
const MUTATORS: MutatorId[] = ['abundance', 'smallGiants', 'swap', 'revealHand', 'lastLight', 'doubleDraw', 'glassCannon'];
const LIMIT = { cards: 3000, decks: 300, presets: 100, leaders: 300, players: 300, backgrounds: 40 };

export interface SetPack {
  format: typeof SET_FORMAT;
  version: number;
  exportedAt: string;
  appVersion: string;
  cards: Card[];
  decks: Deck[];
  presets: RulePreset[];
  leaders: LeaderDef[];
  players: Persona[];
  cardFx: Record<string, CardFx>;
  backgrounds: CustomBackground[];
  settings: Settings | null;
}

export interface SetSource {
  cards: Card[];
  decks: Deck[];
  presets: RulePreset[];
  leaders: LeaderDef[];
  players: Persona[];
  cardFx: Record<string, CardFx>;
  backgrounds: CustomBackground[];
}

export interface SetExportOptions {
  /** 카드 생성 근거(파일 이름·카메라·촬영 시각이 들어 있을 수 있음). 기본 끔 */
  origin: boolean;
  backgrounds: boolean;
  settings: boolean;
}

export function buildSet(src: SetSource, settings: Settings, opt: SetExportOptions, appVersion: string): SetPack {
  const cards = src.cards.filter((c) => c.source === 'image').map((c) => {
    const out: Card = { ...exportCard(c), createdAt: c.createdAt };
    if (opt.origin && c.origin) out.origin = c.origin;
    return out;
  });
  return {
    format: SET_FORMAT,
    version: SET_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion,
    cards,
    decks: src.decks,
    presets: src.presets.filter((p) => !p.builtin),
    leaders: src.leaders.map((l) => ({ ...l, image: l.image ? { thumb: l.image.thumb, hash: l.image.hash } : undefined })),
    players: src.players.filter((p) => !p.builtin).map(({ builtin: _b, ...p }) => p),
    cardFx: src.cardFx,
    backgrounds: opt.backgrounds ? src.backgrounds : [],
    settings: opt.settings ? settings : null,
  };
}

// ───────── 가져오기 검증

function num(v: unknown, min: number, max: number, what: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new PackError(`${what}: ${min}~${max} 사이의 숫자여야 합니다`);
  return v;
}
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 4e12 ? Math.round(v) : Date.now());

function validateOrigin(v: unknown, what: string): CardOrigin | undefined {
  if (v === undefined || v === null) return undefined;
  const o = obj(v, what);
  // 다시 계산용 입력값(traits/opts)은 숫자·목록 범위만 확인해서 그대로 둡니다
  const origin: CardOrigin = {
    mode: oneOf(o.mode, ['formula', 'vision'] as const, `${what} 방식`),
    modelName: o.modelName === undefined ? undefined : cleanText(o.modelName, 60, `${what} 모델 이름`, false),
    notes: list(o.notes ?? [], 40, `${what} 메모`).map((n) => cleanText(n, 300, `${what} 메모`)),
    aggression: num(o.aggression ?? 0.5, 0, 1, `${what} 공격 성향`),
    baseCost: int(o.baseCost ?? 0, 0, 10, `${what} 기본 코스트`),
    keywordCandidates: list(o.keywordCandidates ?? [], 8, `${what} 키워드 후보`).map((k) => oneOf(k, KEYWORDS, `${what} 키워드 후보`)),
  };
  if (o.traits !== undefined) {
    const t = obj(o.traits, `${what} 입력값`);
    origin.traits = {
      seed: int(t.seed, 0, 2 ** 32, `${what} 시드`),
      category: oneOf(t.category, CATEGORIES, `${what} 카테고리`),
      element: oneOf(t.element, ELEMENTS, `${what} 속성`),
      presence: num(t.presence, 0, 1, `${what} 존재감`),
      aggression: num(t.aggression, 0, 1, `${what} 공격 성향`),
      uniqueness: num(t.uniqueness, 0, 1, `${what} 독특함`),
      keywordHints: list(t.keywordHints ?? [], 8, `${what} 키워드`).map((k) => oneOf(k, KEYWORDS, `${what} 키워드`)),
      count: int(t.count ?? 1, 0, 20, `${what} 개체 수`),
      tags: list(t.tags ?? [], 5, `${what} 태그`).map((x) => cleanText(x, 12, `${what} 태그`)).filter(Boolean),
      name: cleanText(t.name, 20, `${what} 이름`, false),
      flavor: cleanText(t.flavor, 60, `${what} 플레이버`, false),
    };
  }
  if (o.opts !== undefined) {
    const p = obj(o.opts, `${what} 조정값`);
    origin.opts = {};
    if (p.cost !== undefined) origin.opts.cost = int(p.cost, 0, 10, `${what} 코스트`);
    if (p.rarity !== undefined) origin.opts.rarity = oneOf(p.rarity, ['common', 'rare', 'epic', 'legendary'] as const, `${what} 희귀도`);
    if (p.aggression !== undefined) origin.opts.aggression = num(p.aggression, 0, 1, `${what} 공격 성향`);
    if (p.keywords !== undefined) origin.opts.keywords = list(p.keywords, 4, `${what} 키워드`).map((k) => oneOf(k, KEYWORDS, `${what} 키워드`));
  }
  return origin;
}

function validateRules(v: unknown, what: string): Rules {
  const o = obj(v, what);
  const r = { ...STANDARD_RULES } as Rules;
  for (const f of RULE_FIELDS) if (o[f.key] !== undefined) (r[f.key] as number) = num(o[f.key], -1e6, 1e6, `${what} ${f.label}`);
  r.enforceElements = bool(o.enforceElements, STANDARD_RULES.enforceElements);
  if (o.core === true) r.core = true;
  if (o.style !== undefined) r.style = oneOf(o.style, GAME_STYLES, `${what} 대전 방식`);
  if (o.statScale !== undefined) r.statScale = int(o.statScale, 1, 1000, `${what} 수치 배율`);
  if (o.bannedCategories !== undefined) r.bannedCategories = [...new Set(list(o.bannedCategories, 4, `${what} 금지 카테고리`).map((c) => oneOf(c, CATEGORIES, `${what} 금지 카테고리`)))];
  if (o.costMod !== undefined) {
    const m = obj(o.costMod, `${what} 코스트 보정`);
    r.costMod = {};
    for (const c of CATEGORIES) if (m[c] !== undefined) r.costMod[c] = int(m[c], -2, 2, `${what} 코스트 보정`);
  }
  if (o.mutators !== undefined) r.mutators = [...new Set(list(o.mutators, MUTATORS.length, `${what} 변이 규칙`).map((x) => oneOf(x, MUTATORS, `${what} 변이 규칙`)))];
  if (o.chaosEvery !== undefined) r.chaosEvery = int(o.chaosEvery, 0, 10, `${what} 변이 추가`);
  const dice = sanitizeCustomDice(o.customDice);
  if (dice?.length) r.customDice = dice;
  const mods = sanitizeModules(o.modules, effectOrNull, dice);
  if (mods?.length) r.modules = mods;
  return clampRules(r);
}

function validateBackground(v: unknown, i: number): CustomBackground {
  const what = `배경 ${i + 1}`;
  const o = obj(v, what);
  const dataUrl = o.dataUrl;
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_BG_CHARS || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(dataUrl))
    throw new PackError(`${what}: 그림은 JPEG/PNG/WebP data URL이어야 합니다(최대 약 3MB)`);
  return { id: id(o.id, what), name: cleanText(o.name, 30, `${what} 이름`, false) || '배경', dataUrl };
}

function validateSettings(v: unknown): Partial<Settings> {
  const o = obj(v, '설정');
  const s: Partial<Settings> = {};
  if (typeof o.background === 'string' && (BG_PRESETS.some((p) => p.id === o.background) || /^custom:[A-Za-z0-9_-]{1,64}$/.test(o.background))) s.background = o.background;
  if (o.bgDim !== undefined) s.bgDim = num(o.bgDim, 0, 0.9, '배경 어둡게');
  if (o.fxIntensity !== undefined) s.fxIntensity = num(o.fxIntensity, 0.5, 1.5, '이펙트 세기');
  if (o.volume !== undefined) s.volume = num(o.volume, 0, 1, '음량');
  for (const k of ['effects', 'screenShake', 'sound', 'debug', 'showTokenToast'] as const) if (typeof o[k] === 'boolean') s[k] = o[k] as boolean;
  return s;
}

export interface SetContext {
  /** 지금 있는 데이터(샘플·기본 포함) */
  cards: Map<string, Card>;
  leaders: Map<string, LeaderDef>;
  decks: Map<string, Deck>;
  presets: Map<string, RulePreset>;
  players: Map<string, Persona>;
  backgrounds: Map<string, CustomBackground>;
  /** 앱에 들어 있는 기본(샘플) id들: 바꿔 쓰지 않음 */
  builtinIds: Set<string>;
  newId: (prefix: string) => string;
  /** true면 지금 데이터를 지우고 파일 내용으로 바꿈(id 충돌 처리 없음) */
  replace: boolean;
}

export interface SetImport {
  cards: Card[];
  decks: Deck[];
  presets: RulePreset[];
  leaders: LeaderDef[];
  players: Persona[];
  cardFx: Record<string, CardFx>;
  backgrounds: CustomBackground[];
  settings: Partial<Settings> | null;
  notes: string[];
  counts: Record<'cards' | 'decks' | 'presets' | 'leaders' | 'players' | 'backgrounds' | 'cardFx', number>;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function parseSet(text: string, ctx: SetContext): SetImport {
  if (text.length > MAX_SET_BYTES) throw new PackError('파일이 너무 큽니다(최대 300MB)');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new PackError('JSON 파일이 아닙니다');
  }
  const o = obj(raw, '파일');
  if (o.format === 'artforge-player') throw new PackError('플레이어 파일입니다. “플레이어” 화면에서 가져오세요');
  if (o.format !== SET_FORMAT) throw new PackError('아트포지 전체 세트 파일이 아닙니다');
  if (typeof o.version !== 'number' || o.version > SET_VERSION) throw new PackError('더 새 버전의 앱에서 만든 파일입니다. 앱을 업데이트해 주세요');
  const notes: string[] = [];
  const existing = <T>(m: Map<string, T>, k: string) => (ctx.replace && !ctx.builtinIds.has(k) ? undefined : m.get(k));

  // 카드
  const cardMap = new Map<string, string>();
  const cards: Card[] = [];
  const seen = new Set<string>();
  list(o.cards ?? [], LIMIT.cards, '카드').forEach((v, i) => {
    const c = validateCard(v, i);
    const ro = v as Record<string, unknown>;
    c.createdAt = time(ro.createdAt);
    const origin = validateOrigin(ro.origin, `카드 ${i + 1} 생성 근거`);
    if (origin) c.origin = origin;
    const ex = existing(ctx.cards, c.id);
    if (ex && sameCard(ex, c)) return void cardMap.set(c.id, ex.id);
    const fresh = ex || seen.has(c.id) ? { ...c, id: ctx.newId('card') } : c;
    cardMap.set(c.id, fresh.id);
    seen.add(fresh.id);
    cards.push(fresh);
  });
  const cardId = (x: string) => cardMap.get(x) ?? (ctx.builtinIds.has(x) || (!ctx.replace && ctx.cards.has(x)) ? x : undefined);

  // 리더
  const leaderMap = new Map<string, string>();
  const leaders: LeaderDef[] = [];
  list(o.leaders ?? [], LIMIT.leaders, '리더').forEach((v) => {
    const l = validateLeader(v);
    const ex = existing(ctx.leaders, l.id);
    if (ex && same(ex, l)) return void leaderMap.set(l.id, ex.id);
    const fresh = ex || leaderMap.has(l.id) ? { ...l, id: ctx.newId('leader') } : l;
    leaderMap.set(l.id, fresh.id);
    leaders.push(fresh);
  });
  const leaderId = (x: string) => leaderMap.get(x) ?? (ctx.builtinIds.has(x) || (!ctx.replace && ctx.leaders.has(x)) ? x : undefined);

  // 규칙 프리셋
  const presetMap = new Map<string, string>();
  const presets: RulePreset[] = [];
  list(o.presets ?? [], LIMIT.presets, '규칙').forEach((v, i) => {
    const what = `규칙 ${i + 1}`;
    const po = obj(v, what);
    const p: RulePreset = {
      id: id(po.id, what),
      name: cleanText(po.name, 30, `${what} 이름`) || '이름 없는 규칙',
      description: cleanText(po.description, 200, `${what} 설명`, false),
      rules: validateRules(po.rules, what),
    };
    const ex = existing(ctx.presets, p.id);
    if (ex && same({ ...ex, builtin: undefined }, p)) return void presetMap.set(p.id, ex.id);
    const fresh = ex || presetMap.has(p.id) ? { ...p, id: ctx.newId('preset') } : p;
    presetMap.set(p.id, fresh.id);
    presets.push(fresh);
  });
  const presetId = (x: unknown) => (typeof x !== 'string' ? undefined : presetMap.get(x) ?? (ctx.builtinIds.has(x) || (!ctx.replace && ctx.presets.has(x)) ? x : undefined));

  // 덱
  const deckMap = new Map<string, string>();
  const decks: Deck[] = [];
  let missingCards = 0;
  let droppedDecks = 0;
  list(o.decks ?? [], LIMIT.decks, '덱').forEach((v, i) => {
    const what = `덱 ${i + 1}`;
    const d = obj(v, what);
    const lid = leaderId(id(d.leaderId, `${what} 리더`));
    if (!lid) return void droppedDecks++;
    const ids: string[] = [];
    for (const x of list(d.cardIds, 60, `${what} 카드`).map((x) => id(x, `${what} 카드`))) {
      const m = cardId(x);
      if (m) ids.push(m);
      else missingCards++;
    }
    const deck: Deck = {
      id: id(d.id, what),
      name: cleanText(d.name, 30, `${what} 이름`) || '이름 없는 덱',
      leaderId: lid,
      secondary: d.secondary === null || d.secondary === undefined ? null : (oneOf(d.secondary, ELEMENTS, `${what} 보조 속성`) as Element),
      cardIds: ids,
      updatedAt: time(d.updatedAt),
      presetId: presetId(d.presetId),
    };
    if (typeof d.aceId === 'string') {
      const ace = cardId(d.aceId);
      if (ace && ids.includes(ace)) deck.aceId = ace;
    }
    const ex = existing(ctx.decks, deck.id);
    if (ex && same(ex, deck)) return void deckMap.set(deck.id, ex.id);
    const fresh = ex || deckMap.has(deck.id) ? { ...deck, id: ctx.newId('deck') } : deck;
    deckMap.set(deck.id, fresh.id);
    decks.push(fresh);
  });
  if (missingCards) notes.push(`덱에서 찾을 수 없는 카드 ${missingCards}장을 뺐습니다.`);
  if (droppedDecks) notes.push(`리더를 찾을 수 없는 덱 ${droppedDecks}개는 건너뛰었습니다.`);

  // 플레이어
  const players: Persona[] = [];
  list(o.players ?? [], LIMIT.players, '플레이어').forEach((v, i) => {
    const po = obj(v, `플레이어 ${i + 1}`);
    const p = validatePlayer(po);
    const pid = id(po.id, `플레이어 ${i + 1}`);
    const deckRaw = typeof po.deckId === 'string' ? po.deckId : undefined;
    const deckId = deckRaw ? deckMap.get(deckRaw) ?? (ctx.builtinIds.has(deckRaw) || (!ctx.replace && ctx.decks.has(deckRaw)) ? deckRaw : undefined) : undefined;
    const player: Persona = { ...p, id: pid, deckId, createdAt: time(po.createdAt) };
    const ex = existing(ctx.players, pid);
    if (ex && same({ ...ex, builtin: undefined }, player)) return;
    players.push(ex || players.some((x) => x.id === pid) || ctx.builtinIds.has(pid) ? { ...player, id: ctx.newId('player') } : player);
  });

  // 배경
  const bgMap = new Map<string, string>();
  const backgrounds: CustomBackground[] = [];
  list(o.backgrounds ?? [], LIMIT.backgrounds, '배경').forEach((v, i) => {
    const b = validateBackground(v, i);
    const ex = existing(ctx.backgrounds, b.id);
    if (ex && ex.dataUrl === b.dataUrl) return void bgMap.set(b.id, ex.id);
    const fresh = ex || bgMap.has(b.id) ? { ...b, id: ctx.newId('bg') } : b;
    bgMap.set(b.id, fresh.id);
    backgrounds.push(fresh);
  });

  // 카드별 이펙트·사운드(카드 id가 바뀌었으면 따라감)
  const cardFx: Record<string, CardFx> = {};
  const fxIn = obj(o.cardFx ?? {}, '카드 이펙트');
  const fxKeys = Object.keys(fxIn);
  if (fxKeys.length > LIMIT.cards) throw new PackError('카드 이펙트 설정이 너무 많습니다');
  for (const k of fxKeys) {
    const target = cardId(id(k, '카드 이펙트'));
    if (!target) continue;
    const f = obj(fxIn[k], '카드 이펙트');
    const fx: CardFx = {};
    if (f.effect !== undefined) fx.effect = oneOf(f.effect, EFFECT_IDS, '카드 이펙트');
    if (f.sound !== undefined) fx.sound = oneOf(f.sound, SOUND_IDS, '카드 사운드');
    if (fx.effect || fx.sound) cardFx[target] = fx;
  }

  // 설정(배경이 사용자 그림이면 바뀐 id를 따라감)
  let settings: Partial<Settings> | null = null;
  if (o.settings) {
    settings = validateSettings(o.settings);
    if (settings.background?.startsWith('custom:')) {
      const bid = settings.background.slice(7);
      const m = bgMap.get(bid) ?? (!ctx.replace && ctx.backgrounds.has(bid) ? bid : undefined);
      settings.background = m ? `custom:${m}` : DEFAULT_SETTINGS.background;
    }
  }

  if (cards.some((c) => c.privateOnly)) notes.push('개인용 표시가 있는 카드가 들어 있습니다(공개 공유 제외 대상).');
  return {
    cards,
    decks,
    presets,
    leaders,
    players,
    cardFx,
    backgrounds,
    settings,
    notes,
    counts: { cards: cards.length, decks: decks.length, presets: presets.length, leaders: leaders.length, players: players.length, backgrounds: backgrounds.length, cardFx: Object.keys(cardFx).length },
  };
}
