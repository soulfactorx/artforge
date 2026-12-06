// 저장소 사용량 계산
import { createStore, entries } from 'idb-keyval';

const idb = typeof indexedDB !== 'undefined' ? createStore('artforge', 'kv') : undefined;

export interface StorageItem {
  key: string;
  label: string;
  bytes: number;
  count?: number;
}

const LABEL: Record<string, string> = {
  cards: '내 카드(썸네일 그림 포함)',
  decks: '덱',
  presets: '내 규칙',
  leaders: '내 리더',
  players: '플레이어',
  usage: '토큰 사용 기록',
  cardFx: '카드별 이펙트·사운드',
  backgrounds: '내 배경 그림',
  'battle.auto': '진행 중인 대전(이어하기)',
  'battle.saves': '저장한 대전',
};

function sizeOf(v: unknown): number {
  if (v instanceof Blob) return v.size;
  if (v && typeof v === 'object' && 'blob' in v && (v as { blob: unknown }).blob instanceof Blob) return (v as { blob: Blob }).blob.size;
  try {
    return new Blob([JSON.stringify(v)]).size;
  } catch {
    return 0;
  }
}

export async function storageReport(): Promise<{ items: StorageItem[]; total: number; quota?: number; usage?: number; persisted?: boolean }> {
  const items: StorageItem[] = [];
  if (idb) {
    let srcBytes = 0;
    let srcCount = 0;
    for (const [k, v] of await entries(idb)) {
      const key = String(k);
      if (key.startsWith('src:')) {
        srcBytes += sizeOf(v);
        srcCount++;
        continue;
      }
      items.push({ key, label: LABEL[key] ?? key, bytes: sizeOf(v), count: Array.isArray(v) ? v.length : undefined });
    }
    if (srcCount) items.push({ key: 'src', label: '카드 원본 그림(다시 자르기용)', bytes: srcBytes, count: srcCount });
  }
  let ls = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (k.startsWith('artforge.')) ls += (k.length + (localStorage.getItem(k)?.length ?? 0)) * 2;
  }
  items.push({ key: 'localStorage', label: '설정·AI 모델 등록(브라우저 로컬 저장소)', bytes: ls });
  items.sort((a, b) => b.bytes - a.bytes);
  const total = items.reduce((a, i) => a + i.bytes, 0);
  let quota: number | undefined;
  let usage: number | undefined;
  let persisted: boolean | undefined;
  try {
    const est = await navigator.storage?.estimate?.();
    quota = est?.quota;
    usage = est?.usage;
    persisted = await navigator.storage?.persisted?.();
  } catch {
    /* 지원하지 않는 브라우저 */
  }
  return { items, total, quota, usage, persisted };
}

export function fmtBytes(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}
