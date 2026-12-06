// SPDX-License-Identifier: AGPL-3.0-or-later
// 대전 저장: 자동 저장(행동마다, 튕기거나 나가도 이어하기) + 수동 저장 슬롯.
// 상태 전체(난수 상태 포함)와 되돌리기 기록, 상대 성격·두뇌 설정을 함께 저장합니다.
// 카드 그림은 상태마다 반복되므로 한 번만 따로 담아 용량을 줄입니다. API 키는 저장하지 않습니다(모델은 id만).
import { createStore, del, get, set } from 'idb-keyval';
import { useSyncExternalStore } from 'react';
import type { AiProfile } from '../engine/aiBrain';
import type { GameState } from '../engine/game';
import type { Persona } from '../ai/personas';

const idb = typeof indexedDB !== 'undefined' ? createStore('artforge', 'kv') : undefined;
const AUTO_KEY = 'battle.auto';
const SLOTS_KEY = 'battle.saves';
export const MAX_SLOTS = 12;
const MAX_HISTORY = 80;
const MAX_TURN_STARTS = 40;

export interface BattleSnapshot {
  mode: 'ai' | 'hotseat';
  state: GameState;
  history: GameState[];
  turnStarts: GameState[];
  ai: { persona: Persona; profile: AiProfile; modelId: string | null } | null;
  allowUndo: boolean;
}

export interface SaveMeta {
  id: string;
  name: string;
  savedAt: number;
  mode: 'ai' | 'hotseat';
  turn: number;
  players: [string, string];
  hp: [number, number];
}

interface Stored {
  v: 1;
  meta: SaveMeta;
  images: Record<string, unknown>;
  mode: BattleSnapshot['mode'];
  state: unknown;
  history: unknown[];
  turnStarts: unknown[];
  ai: BattleSnapshot['ai'];
  allowUndo: boolean;
}

// ───────── 그림 분리/복원

type Json = unknown;
function strip(v: Json, imgs: Record<string, unknown>): Json {
  if (Array.isArray(v)) return v.map((x) => strip(x, imgs));
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(o)) {
      const val = o[k];
      if (k === 'image' && val && typeof val === 'object' && typeof (val as { thumb?: unknown }).thumb === 'string' && typeof o.id === 'string') {
        // 토큰은 id가 같아도 그림이 다를 수 있어 그림 내용 일부를 키에 섞습니다
        const th = (val as { thumb: string }).thumb;
        const key = `${o.id}|${th.length}|${th.slice(-24)}`;
        imgs[key] = val;
        out[k] = { ref: key };
      } else out[k] = strip(val, imgs);
    }
    return out;
  }
  return v;
}

function unstrip(v: Json, imgs: Record<string, unknown>): Json {
  if (Array.isArray(v)) return v.map((x) => unstrip(x, imgs));
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(o)) {
      const val = o[k];
      if (k === 'image' && val && typeof val === 'object' && typeof (val as { ref?: unknown }).ref === 'string') out[k] = imgs[(val as { ref: string }).ref];
      else out[k] = unstrip(val, imgs);
    }
    return out;
  }
  return v;
}

export function metaOf(s: GameState, mode: BattleSnapshot['mode'], name: string, id: string): SaveMeta {
  return {
    id,
    name,
    savedAt: Date.now(),
    mode,
    turn: s.turn,
    players: [s.players[0].name, s.players[1].name],
    hp: [s.players[0].hp, s.players[1].hp],
  };
}

export function packSnapshot(snap: BattleSnapshot, meta: SaveMeta): Stored {
  const images: Record<string, unknown> = {};
  return {
    v: 1,
    meta,
    images,
    mode: snap.mode,
    state: strip(snap.state, images),
    history: snap.history.slice(-MAX_HISTORY).map((h) => strip(h, images)),
    turnStarts: snap.turnStarts.slice(-MAX_TURN_STARTS).map((h) => strip(h, images)),
    ai: snap.ai,
    allowUndo: snap.allowUndo,
  };
}

export function unpackSnapshot(st: Stored): BattleSnapshot {
  return {
    mode: st.mode,
    state: unstrip(st.state, st.images) as GameState,
    history: st.history.map((h) => unstrip(h, st.images) as GameState),
    turnStarts: st.turnStarts.map((h) => unstrip(h, st.images) as GameState),
    ai: st.ai,
    allowUndo: st.allowUndo,
  };
}

// ───────── 목록 상태(화면에서 구독)

let snapshot: { loaded: boolean; auto: SaveMeta | null; slots: SaveMeta[] } = { loaded: false, auto: null, slots: [] };
const listeners = new Set<() => void>();
const emit = (patch: Partial<typeof snapshot>) => {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((l) => l());
};
export function useBattleSaves() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
}

let slotCache: Stored[] = [];
export async function loadBattleSaves() {
  if (!idb) return emit({ loaded: true });
  const [auto, slots] = await Promise.all([get<Stored>(AUTO_KEY, idb), get<Stored[]>(SLOTS_KEY, idb)]);
  slotCache = Array.isArray(slots) ? slots.filter((x) => x?.v === 1) : [];
  emit({ loaded: true, auto: auto?.v === 1 ? auto.meta : null, slots: slotCache.map((x) => x.meta) });
}

// ───────── 자동 저장

let pending: ReturnType<typeof setTimeout> | null = null;
/** 행동마다 부르면 됩니다(짧게 모아서 한 번 씀). 끝난 대전이면 기록을 지웁니다 */
export function autosave(snap: BattleSnapshot) {
  if (pending) clearTimeout(pending);
  const s = snap.state;
  if (s.winner !== null) {
    pending = null;
    void clearAutosave();
    return;
  }
  pending = setTimeout(() => {
    pending = null;
    const packed = packSnapshot(snap, metaOf(s, snap.mode, '이어하기', 'auto'));
    emit({ auto: packed.meta });
    if (idb) void set(AUTO_KEY, packed, idb).catch(() => undefined);
  }, 250);
}

/** 화면을 닫기 직전 등 바로 써야 할 때 */
export function flushAutosave(snap: BattleSnapshot) {
  if (pending) clearTimeout(pending);
  pending = null;
  if (snap.state.winner !== null) return void clearAutosave();
  const packed = packSnapshot(snap, metaOf(snap.state, snap.mode, '이어하기', 'auto'));
  emit({ auto: packed.meta });
  if (idb) void set(AUTO_KEY, packed, idb).catch(() => undefined);
}

export async function readAutosave(): Promise<BattleSnapshot | null> {
  if (!idb) return null;
  const st = await get<Stored>(AUTO_KEY, idb);
  return st?.v === 1 ? unpackSnapshot(st) : null;
}

export async function clearAutosave() {
  if (pending) clearTimeout(pending);
  pending = null;
  emit({ auto: null });
  if (idb) await del(AUTO_KEY, idb);
}

// ───────── 수동 저장 슬롯

export async function saveSlot(snap: BattleSnapshot, name?: string): Promise<SaveMeta> {
  const id = `save_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const s = snap.state;
  const label = name?.trim() || `턴 ${s.turn} · ${s.players[0].name} ${s.players[0].hp} vs ${s.players[1].name} ${s.players[1].hp}`;
  const packed = packSnapshot(snap, metaOf(s, snap.mode, label, id));
  // 가장 오래된 것부터 밀어냄
  slotCache = [packed, ...slotCache].slice(0, MAX_SLOTS);
  emit({ slots: slotCache.map((x) => x.meta) });
  if (idb) await set(SLOTS_KEY, slotCache, idb);
  return packed.meta;
}

export function loadSlot(id: string): BattleSnapshot | null {
  const st = slotCache.find((x) => x.meta.id === id);
  return st ? unpackSnapshot(st) : null;
}

export async function deleteSlot(id: string) {
  slotCache = slotCache.filter((x) => x.meta.id !== id);
  emit({ slots: slotCache.map((x) => x.meta) });
  if (idb) await set(SLOTS_KEY, slotCache, idb);
}

export async function renameSlot(id: string, name: string) {
  const n = name.trim().slice(0, 40);
  if (!n) return;
  slotCache = slotCache.map((x) => (x.meta.id === id ? { ...x, meta: { ...x.meta, name: n } } : x));
  emit({ slots: slotCache.map((x) => x.meta) });
  if (idb) await set(SLOTS_KEY, slotCache, idb);
}

