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
  /** 저장한 팀들 */
  teams: Team[];
  /** 대전에 쓰는 팀 */
  activeTeamId: string;
  /** 대전에 쓰는 팀의 6명(캐릭터 id). teams에서 계산 */
  team: string[];
  aiLevel: AiLevel;
  /** 상대 팀: 'random' 또는 AI가 쓸 내 팀 id */
  foeTeamId: string;
  models: VisionModelConfig[];
  activeModelId: string | null;
  /** 예전 버전 사진 카드에서 옮겨 온 수(한 번만 알림) */
  migrated: number;
}

export interface Team {
  id: string;
  name: string;
  members: string[];
}

const TEAM_KEY = 'artforge.team.v2';
const TEAMS_KEY = 'artforge.teams.v1';
const ACTIVE_TEAM_KEY = 'artforge.activeTeam.v1';
const LEVEL_KEY = 'artforge.aiLevel.v2';
const FOE_KEY = 'artforge.foeTeam.v1';
const MODELS_KEY = 'artforge.models.v1';
const ACTIVE_KEY = 'artforge.activeModel.v1';
const DEFAULT_TEAM = ['s_ember-fox', 's_nurse', 's_diver', 's_sprout', 's_cat', 's_sunflower'];

const firstTeam = (members: string[]): Team => ({ id: 't1', name: '팀 1', members });
let state: AppState = { loaded: false, heroes: [], teams: [firstTeam(DEFAULT_TEAM)], activeTeamId: 't1', team: DEFAULT_TEAM, aiLevel: 'normal', foeTeamId: 'random', models: [], activeModelId: null, migrated: 0 };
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
    // v0.34: 특성이 없던 캐릭터에 특성을 붙이고 새 예산에 맞춰 스탯을 다시 나눔
    // v0.36.1: 예전에 AI로 해석한 캐릭터 표시
    heroes = heroes.map((h) => {
      if (h.aiModel) return h;
      const n = h.notes?.find((x) => x.includes('이(가) 본 것:'));
      return n ? { ...h, aiModel: n.split('이(가) 본 것:')[0].trim() } : h;
    });
    if (heroes.some((h) => !h.trait)) {
      heroes = heroes.map((h) => (h.trait ? h : makeHero({ ...h, trait: undefined })));
      await set('heroes', heroes, idb);
    }
    if (!(await get('heroes.migrated', idb))) {
      const old = ((await get('cards', idb)) as OldCard[] | undefined) ?? [];
      const moved = migrateOldCards(old).filter((m) => !heroes.some((h) => h.id === m.id));
      heroes = [...heroes, ...moved];
      migrated = moved.length;
      await set('heroes', heroes, idb);
      await set('heroes.migrated', true, idb);
    }
  }
  // 예전 한 팀 → 여러 팀 목록의 첫 팀
  let teams = readJson<Team[] | null>(TEAMS_KEY, null);
  if (!teams?.length) teams = [firstTeam(readJson<string[]>(TEAM_KEY, DEFAULT_TEAM))];
  const savedActive = localStorage.getItem(ACTIVE_TEAM_KEY);
  const activeTeamId = teams.some((t) => t.id === savedActive) ? savedActive! : teams[0].id;
  state = {
    loaded: true,
    heroes,
    teams,
    activeTeamId,
    team: teams.find((t) => t.id === activeTeamId)!.members,
    aiLevel: readJson<AiLevel>(LEVEL_KEY, 'normal'),
    foeTeamId: localStorage.getItem(FOE_KEY) ?? 'random',
    models: readJson<VisionModelConfig[]>(MODELS_KEY, []),
    activeModelId: localStorage.getItem(ACTIVE_KEY),
    migrated,
  };
  emit();
}

/** 하던 대전(앱을 다시 열면 이어하기). 카드 그림이 커서 IndexedDB에 둬요 */
export const matchSave = {
  async load<T>(): Promise<T | null> {
    if (!idb) return null;
    try {
      return ((await get('match', idb)) as T | undefined) ?? null;
    } catch {
      return null;
    }
  },
  save(m: unknown) {
    if (idb) void set('match', m, idb).catch(() => undefined);
  },
  clear() {
    if (idb) void del('match', idb).catch(() => undefined);
  },
};

function update(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  if (patch.teams || patch.activeTeamId) state.team = state.teams.find((t) => t.id === state.activeTeamId)?.members ?? [];
  emit();
  if (patch.teams) localStorage.setItem(TEAMS_KEY, JSON.stringify(state.teams));
  if (patch.activeTeamId) localStorage.setItem(ACTIVE_TEAM_KEY, state.activeTeamId);
  if (patch.heroes && idb) void set('heroes', state.heroes, idb);
  if (patch.foeTeamId) localStorage.setItem(FOE_KEY, state.foeTeamId);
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
  deleteHeroes(ids: string[]) {
    const gone = new Set(ids);
    update({ heroes: state.heroes.filter((h) => !gone.has(h.id)), teams: state.teams.map((t) => ({ ...t, members: t.members.filter((m) => !gone.has(m)) })) });
  },
  /** 중복 정리: 지운 카드가 팀에 있으면 남긴 카드로 바꿔 넣어요(이미 팀에 있으면 그냥 빠져요) */
  removeDupes(replace: Record<string, string>) {
    const gone = new Set(Object.keys(replace));
    const teams = state.teams.map((t) => {
      const out: string[] = [];
      for (const m of t.members) {
        const id = gone.has(m) ? replace[m] : m;
        if (!out.includes(id)) out.push(id);
      }
      return { ...t, members: out };
    });
    update({ heroes: state.heroes.filter((h) => !gone.has(h.id)), teams });
  },
  deleteHero(id: string) {
    update({ heroes: state.heroes.filter((h) => h.id !== id), teams: state.teams.map((t) => ({ ...t, members: t.members.filter((m) => m !== id) })) });
  },
  /** 대전에 쓰는 팀의 구성원 바꾸기 */
  setTeam(team: string[]) {
    actions.saveTeam(state.activeTeamId, { members: team });
  },
  saveTeam(id: string, p: Partial<Omit<Team, 'id'>>) {
    update({ teams: state.teams.map((t) => (t.id === id ? { ...t, ...p } : t)) });
  },
  /** 새 팀을 만들고 id를 돌려줌 */
  addTeam(members: string[] = [], name?: string): string {
    let n = state.teams.length + 1;
    while (state.teams.some((t) => t.name === `팀 ${n}`)) n++;
    const id = `t${Date.now().toString(36)}`;
    update({ teams: [...state.teams, { id, name: name ?? `팀 ${n}`, members }] });
    return id;
  },
  copyTeam(id: string): string {
    const t = state.teams.find((x) => x.id === id);
    return actions.addTeam(t ? [...t.members] : [], t ? `${t.name} 복사` : undefined);
  },
  deleteTeam(id: string) {
    if (state.teams.length <= 1) return;
    const teams = state.teams.filter((t) => t.id !== id);
    update({ teams, activeTeamId: state.activeTeamId === id ? teams[0].id : state.activeTeamId });
  },
  setActiveTeam(id: string) {
    if (state.teams.some((t) => t.id === id)) update({ activeTeamId: id });
  },
  setFoeTeam(foeTeamId: string) {
    update({ foeTeamId });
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
