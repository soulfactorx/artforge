// 로컬 저장소: 카드·덱·프리셋·리더는 IndexedDB, 비전 모델 설정은 localStorage.
// 서버 없이 동작하므로 웹·Capacitor·Tauri 어디서든 같은 코드가 돕니다.
import { createStore, del, get, set } from 'idb-keyval';
import { useSyncExternalStore } from 'react';
import type { Card, Deck, LeaderDef, RulePreset } from '../engine/types';
import type { VisionModelConfig } from '../vision/providers';

const idb = typeof indexedDB !== 'undefined' ? createStore('artforge', 'kv') : undefined;

export interface AppState {
  loaded: boolean;
  cards: Card[];
  decks: Deck[];
  presets: RulePreset[];
  leaders: LeaderDef[];
  models: VisionModelConfig[];
  activeModelId: string | null;
}

let state: AppState = { loaded: false, cards: [], decks: [], presets: [], leaders: [], models: [], activeModelId: null };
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
  const [cards, decks, presets, leaders] = idb
    ? await Promise.all([get('cards', idb), get('decks', idb), get('presets', idb), get('leaders', idb)])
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
    });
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
