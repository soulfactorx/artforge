// SPDX-License-Identifier: AGPL-3.0-or-later
// 앱 상태: 내 캐릭터(IndexedDB), 내 팀·AI 모델·설정(localStorage). 모든 데이터는 이 기기에만 저장됩니다.
import { createStore, del, get, set } from 'idb-keyval';
import { useSyncExternalStore } from 'react';
import type { AiLevel } from '../game/ai';
import { makeHero } from '../game/hero';
import { seedFrom } from '../game/rng';
import { SAMPLE_HEROES } from '../game/samples';
import { SKILL_IDS } from '../game/skills';
import { ELEMENTS, type Element, type Hero, type Role } from '../game/types';
import type { VisionModelConfig } from '../vision/providers';

const idb = typeof indexedDB !== 'undefined' ? createStore('artforge', 'kv') : undefined;

export interface AppState {
  loaded: boolean;
  heroes: Hero[];
  /** 내 팀 6명(캐릭터 id) */
  team: string[];
  aiLevel: AiLevel;
  models: VisionModelConfig[];
  activeModelId: string | null;
  /** 예전 버전 사진 카드에서 옮겨 온 수(한 번만 알림) */
  migrated: number;
}

const TEAM_KEY = 'artforge.team.v2';
const LEVEL_KEY = 'artforge.aiLevel.v2';
const MODELS_KEY = 'artforge.models.v1';
const ACTIVE_KEY = 'artforge.activeModel.v1';
const DEFAULT_TEAM = ['s_ember-fox', 's_nurse', 's_diver', 's_sprout', 's_cat', 's_sunflower'];

let state: AppState = { loaded: false, heroes: [], team: DEFAULT_TEAM, aiLevel: 'normal', models: [], activeModelId: null, migrated: 0 };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useApp(): AppState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
export const getState = () => state;

function readJson<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** 예전 버전(카드 배틀)의 사진 카드 → 새 캐릭터. 그림·이름·속성·태그만 가져오고 스탯은 새 규칙으로 */
interface OldCard {
  id: string;
  name: string;
  category?: string;
  element?: string;
  tags?: string[];
  flavor?: string;
  source?: string;
  image?: { thumb?: string; hash?: string };
  createdAt?: number;
}
export function migrateOldCards(cards: OldCard[]): Hero[] {
  const out: Hero[] = [];
  for (const c of cards) {
    if (c.source !== 'image' || !c.image?.thumb) continue;
    const hash = c.image.hash ?? c.id;
    const u = (s: string) => (seedFrom(hash + ':' + s) % 1000) / 1000;
    const roleByCat: Record<string, Role> = { beast: 'striker', equipment: 'guardian', spell: 'tactician' };
    const role = roleByCat[c.category ?? ''] ?? (['striker', 'guardian', 'tactician'] as Role[])[seedFrom(hash) % 3];
    const element = ELEMENTS.includes(c.element as Element) ? (c.element as Element) : 'neutral';
    out.push(
      makeHero({
        id: `p_old_${c.id}`,
        name: c.name.slice(0, 14),
        art: { kind: 'image', url: c.image.thumb },
        role,
        element,
        skill: SKILL_IDS[seedFrom(hash + ':skill') % SKILL_IDS.length],
        weights: { hp: 0.4 + u('hp'), pow: 0.4 + u('pow'), spd: 0.4 + u('spd') },
        tags: (c.tags ?? []).slice(0, 3),
        flavor: c.flavor ?? '',
        source: 'photo',
        createdAt: c.createdAt ?? Date.now(),
        notes: ['예전 버전의 사진 카드에서 옮겨 왔어요. 스탯은 새 규칙(같은 예산)으로 다시 정했어요.'],
      }),
    );
  }
  return out;
}

export async function loadAll() {
  let heroes: Hero[] = [];
  let migrated = 0;
  if (idb) {
    heroes = ((await get('heroes', idb)) as Hero[] | undefined) ?? [];
    if (!(await get('heroes.migrated', idb))) {
      const old = ((await get('cards', idb)) as OldCard[] | undefined) ?? [];
      const moved = migrateOldCards(old).filter((m) => !heroes.some((h) => h.id === m.id));
      heroes = [...heroes, ...moved];
      migrated = moved.length;
      await set('heroes', heroes, idb);
      await set('heroes.migrated', true, idb);
    }
  }
  state = {
    loaded: true,
    heroes,
    team: readJson<string[]>(TEAM_KEY, DEFAULT_TEAM),
    aiLevel: readJson<AiLevel>(LEVEL_KEY, 'normal'),
    models: readJson<VisionModelConfig[]>(MODELS_KEY, []),
    activeModelId: localStorage.getItem(ACTIVE_KEY),
    migrated,
  };
  emit();
}

function update(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  emit();
  if (patch.heroes && idb) void set('heroes', state.heroes, idb);
  if (patch.team) localStorage.setItem(TEAM_KEY, JSON.stringify(state.team));
  if (patch.aiLevel) localStorage.setItem(LEVEL_KEY, JSON.stringify(state.aiLevel));
  if (patch.models) localStorage.setItem(MODELS_KEY, JSON.stringify(state.models));
  if ('activeModelId' in patch) {
    if (state.activeModelId) localStorage.setItem(ACTIVE_KEY, state.activeModelId);
    else localStorage.removeItem(ACTIVE_KEY);
  }
}

/** 샘플 + 내 캐릭터 */
export function allHeroes(s: AppState = state): Hero[] {
  return [...s.heroes, ...SAMPLE_HEROES];
}
export function heroById(id: string, s: AppState = state): Hero | undefined {
  return allHeroes(s).find((h) => h.id === id);
}

export const actions = {
  addHeroes(hs: Hero[]) {
    update({ heroes: [...hs, ...state.heroes] });
  },
  updateHero(h: Hero) {
    update({ heroes: state.heroes.map((x) => (x.id === h.id ? h : x)) });
  },
  deleteHero(id: string) {
    update({ heroes: state.heroes.filter((h) => h.id !== id), team: state.team.filter((t) => t !== id) });
  },
  setTeam(team: string[]) {
    update({ team });
  },
  setAiLevel(aiLevel: AiLevel) {
    update({ aiLevel });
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
  dismissMigrated() {
    update({ migrated: 0 });
  },
  async clearOldData() {
    if (idb) for (const k of ['cards', 'decks', 'presets', 'leaders', 'players', 'backgrounds', 'cardFx', 'battle.auto', 'battle.saves']) await del(k, idb);
  },
};
