// AI 모델 토큰 사용량 기록. 호출할 때마다 한 줄씩 IndexedDB에 쌓고(최근 5000건), 화면 알림으로도 보여 줍니다.
import { createStore, get, set } from 'idb-keyval';
import { useSyncExternalStore } from 'react';

export type UsagePurpose = 'card' | 'battle' | 'adventure' | 'test';
export const PURPOSE_LABEL: Record<UsagePurpose, string> = { card: '카드 만들기', battle: 'AI 대전', adventure: '모험 사건', test: '연결 테스트' };

export interface UsageEntry {
  ts: number;
  purpose: UsagePurpose;
  modelId: string;
  modelLabel: string;
  provider: string;
  model: string;
  input: number;
  output: number;
  ms: number;
  ok: boolean;
  /** 응답에 토큰 수가 없어 알 수 없음 */
  unknown?: boolean;
  error?: string;
}

const MAX = 5000;
const idb = typeof indexedDB !== 'undefined' ? createStore('artforge', 'kv') : undefined;
let entries: UsageEntry[] = [];
let loaded = false;
let latest: UsageEntry | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export async function loadUsage() {
  if (loaded) return;
  loaded = true;
  entries = (idb ? await get<UsageEntry[]>('usage', idb) : undefined) ?? [];
  emit();
}

export function recordUsage(e: UsageEntry) {
  entries = [...entries, e].slice(-MAX);
  latest = e;
  emit();
  if (idb) void set('usage', entries, idb);
}

export function clearUsage() {
  entries = [];
  latest = null;
  emit();
  if (idb) void set('usage', entries, idb);
}

let snapshot: { entries: UsageEntry[]; latest: UsageEntry | null } = { entries, latest };
function snap() {
  if (snapshot.entries !== entries || snapshot.latest !== latest) snapshot = { entries, latest };
  return snapshot;
}

export function useUsage() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    snap,
  );
}

export function getUsageEntries() {
  return entries;
}

// ───── 집계(순수 함수)

export interface UsageBucket {
  key: string;
  calls: number;
  input: number;
  output: number;
  failures: number;
}

export function aggregate(list: UsageEntry[], keyOf: (e: UsageEntry) => string): UsageBucket[] {
  const m = new Map<string, UsageBucket>();
  for (const e of list) {
    const k = keyOf(e);
    const b = m.get(k) ?? { key: k, calls: 0, input: 0, output: 0, failures: 0 };
    b.calls += 1;
    b.input += e.input;
    b.output += e.output;
    if (!e.ok) b.failures += 1;
    m.set(k, b);
  }
  return [...m.values()];
}

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const hourKey = (ts: number) => `${pad(new Date(ts).getHours())}시`;

export function usageCsv(list: UsageEntry[]): string {
  const head = 'time,purpose,model_label,provider,model,input_tokens,output_tokens,ms,ok,error';
  // 스프레드시트 수식으로 해석되지 않도록 =,+,-,@ 로 시작하면 앞에 ' 를 붙입니다
  const q = (s: string) => `"${(/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"`;
  return [head, ...list.map((e) => [new Date(e.ts).toISOString(), e.purpose, q(e.modelLabel), e.provider, q(e.model), e.input, e.output, e.ms, e.ok, q(e.error ?? '')].join(','))].join('\n');
}
