// 로컬 저장소: 카드·덱·프리셋·리더는 IndexedDB, 비전 모델 설정은 localStorage.
// 서버 없이 동작하므로 웹·Capacitor·Tauri 어디서든 같은 코드가 돕니다.
import { createStore, del, get, set } from 'idb-keyval';
import { useSyncExternalStore } from 'react';
import type { Card, Deck, LeaderDef, RulePreset } from '../engine/types';
import type { VisionModelConfig } from '../vision/providers';
import type { Persona } from '../ai/personas';

export interface CustomBackground {
  id: string;
  name: string;
  /** JPEG data URL(긴 변 1920px 이하) */
  dataUrl: string;
}

/** 카드별 이펙트·사운드(없으면 카드 종류·속성에 따른 기본값) */
export interface CardFx {
  effect?: string;
  sound?: string;
}

const idb = typeof indexedDB !== 'undefined' ? createStore('artforge', 'kv') : undefined;

export interface DeletedCards {
  cards: { card: Card; index: number }[];
  decks: Deck[];
  cardFx: Record<string, CardFx>;
}

export interface AppState {
  loaded: boolean;
  cards: Card[];
  decks: Deck[];
  presets: RulePreset[];
  leaders: LeaderDef[];
  /** 내가 만들거나 가져온 플레이어(AI 상대) */
  players: Persona[];
  backgrounds: CustomBackground[];
  cardFx: Record<string, CardFx>;
  models: VisionModelConfig[];
  activeModelId: string | null;
}

let state: AppState = { loaded: false, cards: [], decks: [], presets: [], leaders: [], players: [], backgrounds: [], cardFx: {}, models: [], activeModelId: null };
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function getState() {
  return state;
}

export function useApp(): AppState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

const MODELS_KEY = 'artforge.models.v1';
const ACTIVE_KEY = 'artforge.activeModel.v1';

export async function loadAll() {
  const [cards, decks, presets, leaders, players, backgrounds, cardFx] = idb
    ? await Promise.all([get('cards', idb), get('decks', idb), get('presets', idb), get('leaders', idb), get('players', idb), get('backgrounds', idb), get('cardFx', idb)])
    : [];
  let models: VisionModelConfig[] = [];
  try {
    models = JSON.parse(localStorage.getItem(MODELS_KEY) ?? '[]');
  } catch {
    models = [];
  }
  state = {
    loaded: true,
    cards: cards ?? [],
    decks: decks ?? [],
    presets: presets ?? [],
    leaders: leaders ?? [],
    players: players ?? [],
    backgrounds: backgrounds ?? [],
    cardFx: cardFx ?? {},
    models,
    activeModelId: localStorage.getItem(ACTIVE_KEY),
  };
  emit();
}

function update(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  emit();
  if (idb) {
    if (patch.cards) void set('cards', state.cards, idb);
    if (patch.decks) void set('decks', state.decks, idb);
    if (patch.presets) void set('presets', state.presets, idb);
    if (patch.leaders) void set('leaders', state.leaders, idb);
    if (patch.players) void set('players', state.players, idb);
    if (patch.backgrounds) void set('backgrounds', state.backgrounds, idb);
    if (patch.cardFx) void set('cardFx', state.cardFx, idb);
  }
  if (patch.models) localStorage.setItem(MODELS_KEY, JSON.stringify(state.models));
  if (patch.activeModelId !== undefined) {
    if (state.activeModelId) localStorage.setItem(ACTIVE_KEY, state.activeModelId);
    else localStorage.removeItem(ACTIVE_KEY);
  }
}

export const actions = {
  saveCard(card: Card) {
    const i = state.cards.findIndex((c) => c.id === card.id);
    const cards = [...state.cards];
    if (i >= 0) cards[i] = card;
    else cards.unshift(card);
    update({ cards });
  },
  deleteCard(id: string) {
    if (idb) void del(`src:${id}`, idb);
    update({
      cards: state.cards.filter((c) => c.id !== id),
      decks: state.decks.map((d) => ({ ...d, cardIds: d.cardIds.filter((x) => x !== id) })),
      ...(state.cardFx[id] ? { cardFx: Object.fromEntries(Object.entries(state.cardFx).filter(([k]) => k !== id)) } : {}),
    });
  },
  /** 여러 장 한꺼번에 고치기(이미 있는 카드만) */
  saveCards(list: Card[]) {
    const byId = new Map(list.map((c) => [c.id, c]));
    update({ cards: state.cards.map((c) => byId.get(c.id) ?? c) });
  },
  /** 여러 장 삭제. 되돌릴 수 있게 지운 내용을 돌려줍니다. 원본 사진은 purgeSources로 나중에 지웁니다 */
  deleteCards(ids: string[]): DeletedCards {
    const gone = new Set(ids);
    const snap: DeletedCards = {
      cards: state.cards.map((card, index) => ({ card, index })).filter((x) => gone.has(x.card.id)),
      decks: state.decks.filter((d) => d.cardIds.some((x) => gone.has(x))),
      cardFx: Object.fromEntries(Object.entries(state.cardFx).filter(([k]) => gone.has(k))),
    };
    update({
      cards: state.cards.filter((c) => !gone.has(c.id)),
      decks: state.decks.map((d) => (d.cardIds.some((x) => gone.has(x)) ? { ...d, cardIds: d.cardIds.filter((x) => !gone.has(x)) } : d)),
      ...(Object.keys(snap.cardFx).length ? { cardFx: Object.fromEntries(Object.entries(state.cardFx).filter(([k]) => !gone.has(k))) } : {}),
    });
    return snap;
  },
  restoreCards(snap: DeletedCards) {
    const cards = [...state.cards];
    for (const { card, index } of [...snap.cards].sort((a, b) => a.index - b.index)) {
      if (!cards.some((c) => c.id === card.id)) cards.splice(Math.min(index, cards.length), 0, card);
    }
    const old = new Map(snap.decks.map((d) => [d.id, d]));
    update({
      cards,
      decks: state.decks.map((d) => old.get(d.id) ?? d),
      ...(Object.keys(snap.cardFx).length ? { cardFx: { ...state.cardFx, ...snap.cardFx } } : {}),
    });
  },
  /** 삭제가 확정된 카드의 원본 사진 정리 */
  purgeSources(ids: string[]) {
    if (!idb) return;
    for (const id of ids) if (!state.cards.some((c) => c.id === id)) void del(`src:${id}`, idb);
  },
  saveDeck(deck: Deck) {
    const i = state.decks.findIndex((d) => d.id === deck.id);
    const decks = [...state.decks];
    if (i >= 0) decks[i] = deck;
    else decks.unshift(deck);
    update({ decks });
  },
  deleteDeck(id: string) {
    update({ decks: state.decks.filter((d) => d.id !== id) });
  },
  savePreset(p: RulePreset) {
    const i = state.presets.findIndex((x) => x.id === p.id);
    const presets = [...state.presets];
    if (i >= 0) presets[i] = p;
    else presets.push(p);
    update({ presets });
  },
  deletePreset(id: string) {
    update({ presets: state.presets.filter((p) => p.id !== id) });
  },
  saveLeader(l: LeaderDef) {
    const i = state.leaders.findIndex((x) => x.id === l.id);
    const leaders = [...state.leaders];
    if (i >= 0) leaders[i] = l;
    else leaders.push(l);
    update({ leaders });
  },
  deleteLeader(id: string) {
    update({ leaders: state.leaders.filter((l) => l.id !== id) });
  },
  savePlayer(p: Persona) {
    const i = state.players.findIndex((x) => x.id === p.id);
    const players = [...state.players];
    if (i >= 0) players[i] = p;
    else players.unshift(p);
    update({ players });
  },
  deletePlayer(id: string) {
    update({ players: state.players.filter((p) => p.id !== id) });
  },
  /** 가져오기: 카드·리더·덱·플레이어를 한 번에 저장 */
  importBundle(b: { cards: Card[]; leader: LeaderDef | null; deck: Deck | null; player: Persona }) {
    const known = new Set(state.cards.map((c) => c.id));
    update({
      cards: [...b.cards.filter((c) => !known.has(c.id)), ...state.cards],
      leaders: b.leader && !state.leaders.some((l) => l.id === b.leader!.id) ? [...state.leaders, b.leader] : state.leaders,
      decks: b.deck ? [b.deck, ...state.decks] : state.decks,
      players: [b.player, ...state.players],
    });
  },
  /** 전체 세트 가져오기. replace면 지금 내 데이터(카드·덱·규칙·리더·플레이어·배경·카드 이펙트)를 파일 내용으로 바꿉니다 */
  importSet(r: Pick<AppState, 'cards' | 'decks' | 'presets' | 'leaders' | 'players' | 'backgrounds' | 'cardFx'>, replace: boolean) {
    if (replace) {
      const keep = new Set(r.cards.map((c) => c.id));
      if (idb) for (const c of state.cards) if (!keep.has(c.id)) void del(`src:${c.id}`, idb);
      update({ cards: r.cards, decks: r.decks, presets: r.presets, leaders: r.leaders, players: r.players, backgrounds: r.backgrounds, cardFx: r.cardFx });
      return;
    }
    update({
      cards: [...r.cards, ...state.cards],
      decks: [...r.decks, ...state.decks],
      presets: [...state.presets, ...r.presets],
      leaders: [...state.leaders, ...r.leaders],
      players: [...r.players, ...state.players],
      backgrounds: [...state.backgrounds, ...r.backgrounds],
      cardFx: { ...state.cardFx, ...r.cardFx },
    });
  },
  addBackground(b: CustomBackground) {
    update({ backgrounds: [...state.backgrounds, b] });
  },
  deleteBackground(id: string) {
    update({ backgrounds: state.backgrounds.filter((b) => b.id !== id) });
  },
  setCardFx(cardId: string, fx: CardFx | null) {
    const cardFx = { ...state.cardFx };
    if (!fx || (!fx.effect && !fx.sound)) delete cardFx[cardId];
    else cardFx[cardId] = fx;
    update({ cardFx });
  },
  saveModel(m: VisionModelConfig) {
    const i = state.models.findIndex((x) => x.id === m.id);
    const models = [...state.models];
    if (i >= 0) models[i] = m;
    else models.push(m);
    update({ models, activeModelId: state.activeModelId ?? m.id });
  },
  deleteModel(id: string) {
    update({ models: state.models.filter((m) => m.id !== id), activeModelId: state.activeModelId === id ? null : state.activeModelId });
  },
  setActiveModel(id: string | null) {
    update({ activeModelId: id });
  },
};

/** 카드 그림 원본(긴 변 1600px, EXIF 제거). 다시 자르기용으로 기기 안에만 둡니다 */
export interface CardSource {
  blob: Blob;
  width: number;
  height: number;
}

export async function saveCardSource(cardId: string, src: CardSource) {
  if (idb) await set(`src:${cardId}`, src, idb);
}

export async function getCardSource(cardId: string): Promise<CardSource | undefined> {
  return idb ? get(`src:${cardId}`, idb) : undefined;
}
