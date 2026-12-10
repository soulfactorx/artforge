// SPDX-License-Identifier: AGPL-3.0-or-later
// 모험 저장: 진행 중인 모험 1개를 이 기기(IndexedDB)에만 저장합니다.
// 전투 중에는 행동마다 전투 부분만 따로 저장해서(모험 전체를 매번 쓰지 않도록) 가볍게 유지합니다.
import { createStore, del, get, set } from 'idb-keyval';
import type { BattleSave, Run } from '../adventure/run';

const idb = typeof indexedDB !== 'undefined' ? createStore('artforge', 'kv') : undefined;
const RUN_KEY = 'adventure.run';
const BATTLE_KEY = 'adventure.battle';

export async function loadRun(): Promise<Run | null> {
  if (!idb) return null;
  try {
    const run = (await get(RUN_KEY, idb)) as Run | undefined;
    if (!run || run.v !== 1 || !Array.isArray(run.map) || !run.screen) return null;
    if (run.screen.kind === 'battle') {
      const b = (await get(BATTLE_KEY, idb)) as BattleSave | undefined;
      if (b && b.node === run.screen.node) run.battle = b;
    }
    return run;
  } catch {
    return null;
  }
}

export async function saveRun(run: Run): Promise<void> {
  if (!idb) return;
  const { battle, ...rest } = run;
  await set(RUN_KEY, rest, idb);
  if (battle) await set(BATTLE_KEY, battle, idb);
  else await del(BATTLE_KEY, idb);
}

let timer: ReturnType<typeof setTimeout> | null = null;
let pending: BattleSave | null = null;
/** 전투 중 자동 저장(짧게 모아서) */
export function saveBattle(b: BattleSave) {
  pending = b;
  if (timer) return;
  timer = setTimeout(flushBattle, 400);
}
export function flushBattle() {
  if (timer) clearTimeout(timer);
  timer = null;
  const b = pending;
  pending = null;
  if (b && idb) void set(BATTLE_KEY, b, idb).catch(() => undefined);
}

export async function clearRun(): Promise<void> {
  if (!idb) return;
  await del(RUN_KEY, idb);
  await del(BATTLE_KEY, idb);
}
