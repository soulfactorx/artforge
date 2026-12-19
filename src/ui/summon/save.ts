// SPDX-License-Identifier: AGPL-3.0-or-later
// 중단한 소환 대전 이어하기: 행동이 끝날 때마다 판 상태와 기록을 이 기기에 저장합니다.
import type { SummonAiLevel } from '../../summon/ai';
import type { SummonState } from '../../summon/engine';

export interface LogLine {
  text: string;
  /** 누구의 행동인지(색 구분). null이면 공통 */
  side: 0 | 1 | null;
  kind: 'turn' | 'act' | 'sub' | 'end';
}

export interface SummonSave {
  v: 1;
  state: SummonState;
  log: LogLine[];
  level: SummonAiLevel;
  foeLabel: string;
  savedAt: number;
}

const KEY = 'artforge.summonSave.v1';

export function loadSummonSave(): SummonSave | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && v.v === 1 && v.state?.players?.length === 2 && v.state.phase !== 'over') return v as SummonSave;
  } catch {
    /* 무시 */
  }
  return null;
}

export function writeSummonSave(save: Omit<SummonSave, 'v' | 'savedAt'>) {
  try {
    if (save.state.phase === 'over') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify({ v: 1, savedAt: Date.now(), ...save }));
  } catch {
    /* 저장 공간 부족 등 */
  }
}

export function clearSummonSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* 무시 */
  }
}
