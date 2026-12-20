// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전 덱 저장(이 기기 localStorage)
import { useSyncExternalStore } from 'react';
import type { DeckEntry } from '../../summon/card';
import type { SummonAiLevel } from '../../summon/ai';

export interface SavedDeck {
  id: string;
  name: string;
  entries: DeckEntry[];
}
interface DeckState {
  decks: SavedDeck[];
  activeId: string | null;
  level: SummonAiLevel;
  /** 상대 덱: 'random'(샘플 중 무작위), 샘플 덱 id, 'mirror'(내 덱과 같은 덱) */
  foeDeck: string;
  /** 첫 대전 안내를 봤는지 */
  tutorialSeen: boolean;
  /** 초보자 힌트(추천 수) 켜짐 */
  hints: boolean;
}
const KEY = 'artforge.summonDecks.v1';
export const MAX_DECKS = 6;

function read(): DeckState {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && Array.isArray(v.decks))
      return {
        decks: v.decks, activeId: v.activeId ?? null,
        level: v.level === 'easy' || v.level === 'hard' ? v.level : 'normal',
        foeDeck: typeof v.foeDeck === 'string' ? v.foeDeck : 'random',
        tutorialSeen: !!v.tutorialSeen,
        hints: v.hints !== false,
      };
  } catch {
    /* 무시 */
  }
  return { ...EMPTY };
}
const EMPTY: DeckState = { decks: [], activeId: null, level: 'normal', foeDeck: 'random', tutorialSeen: false, hints: true };
let state: DeckState = typeof localStorage !== 'undefined' ? read() : { ...EMPTY };
const listeners = new Set<() => void>();
function commit(next: DeckState) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* 저장 공간 부족 등 */
  }
  listeners.forEach((l) => l());
}

export function useDecks(): DeckState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export const deckActions = {
  save(deck: SavedDeck) {
    const exists = state.decks.some((d) => d.id === deck.id);
    const decks = exists ? state.decks.map((d) => (d.id === deck.id ? deck : d)) : [...state.decks, deck].slice(-MAX_DECKS);
    commit({ ...state, decks, activeId: deck.id });
  },
  remove(id: string) {
    const decks = state.decks.filter((d) => d.id !== id);
    commit({ ...state, decks, activeId: state.activeId === id ? (decks[0]?.id ?? null) : state.activeId });
  },
  select(id: string) {
    commit({ ...state, activeId: id });
  },
  setLevel(level: SummonAiLevel) {
    commit({ ...state, level });
  },
  setFoeDeck(foeDeck: string) {
    commit({ ...state, foeDeck });
  },
  setHints(hints: boolean) {
    commit({ ...state, hints });
  },
  setTutorialSeen(tutorialSeen: boolean) {
    commit({ ...state, tutorialSeen });
  },
};

export const newDeckId = () => `d${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
