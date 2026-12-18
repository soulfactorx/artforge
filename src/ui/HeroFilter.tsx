// SPDX-License-Identifier: AGPL-3.0-or-later
// 캐릭터 목록 검색·필터·정렬 (캐릭터 목록과 팀 고르기에서 함께 씀)
import { useMemo, useState } from 'react';
import { ELEMENT_INFO, ROLE_INFO } from '../game/hero';
import { SKILLS } from '../game/skills';
import type { Element, Hero, Role } from '../game/types';

export type SortKey = 'default' | 'name' | 'pow' | 'spd' | 'hp';
export interface HeroQuery {
  q: string;
  source: 'all' | 'photo' | 'sample';
  role: Role | 'all';
  element: Element | 'all';
  ai: 'all' | 'ai' | 'plain';
  sort: SortKey;
}
export const EMPTY_QUERY: HeroQuery = { q: '', source: 'all', role: 'all', element: 'all', ai: 'all', sort: 'default' };

const SORTS: Record<SortKey, string> = { default: '기본 순', name: '이름 순', pow: '⚔ 힘 순', spd: '💨 속도 순', hp: '❤ 체력 순' };

/** 이름, 소개, 태그, 역할, 속성, 필살기 이름으로 찾기 */
function matches(h: Hero, q: string): boolean {
  if (!q) return true;
  const hay = [h.name, h.flavor, ...h.tags, ROLE_INFO[h.role].name, ELEMENT_INFO[h.element].name, SKILLS[h.skill].name].join(' ').toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

export function applyQuery(list: Hero[], f: HeroQuery): Hero[] {
  const out = list.filter((h) => (f.source === 'all' || h.source === f.source) && (f.role === 'all' || h.role === f.role) && (f.element === 'all' || h.element === f.element) && (f.ai === 'all' || (f.ai === 'ai') === !!h.aiModel) && matches(h, f.q.trim()));
  if (f.sort === 'name') out.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  else if (f.sort !== 'default') {
    const k = f.sort;
    out.sort((a, b) => b[k] - a[k]);
  }
  return out;
}

export function useHeroQuery(list: Hero[]) {
  const [query, setQuery] = useState<HeroQuery>(EMPTY_QUERY);
  const filtered = useMemo(() => applyQuery(list, query), [list, query]);
  return { query, setQuery, filtered };
}

export function HeroFilter({ query, onChange, count, total, mine, compact }: { query: HeroQuery; onChange: (q: HeroQuery) => void; count: number; total: number; mine?: number; compact?: boolean }) {
  const set = (p: Partial<HeroQuery>) => onChange({ ...query, ...p });
  const active = query.q || query.source !== 'all' || query.role !== 'all' || query.element !== 'all' || query.ai !== 'all';
  return (
    <div className="hero-filter">
      <div className="hf-row">
        <input type="search" placeholder="🔍 이름, 태그, 필살기로 찾기" value={query.q} onChange={(e) => set({ q: e.target.value })} aria-label="캐릭터 검색" />
        <select value={query.ai} onChange={(e) => set({ ai: e.target.value as HeroQuery['ai'] })} aria-label="AI 해석 여부">
          <option value="all">🤖 전체</option>
          <option value="ai">🤖 AI 해석</option>
          <option value="plain">📐 공식만</option>
        </select>
        <select value={query.sort} onChange={(e) => set({ sort: e.target.value as SortKey })} aria-label="정렬">
          {(Object.keys(SORTS) as SortKey[]).map((k) => (
            <option key={k} value={k}>
              {SORTS[k]}
            </option>
          ))}
        </select>
      </div>
      <div className="hf-row chips">
        {(['all', 'photo', 'sample'] as const).map((s) => (
          <button key={s} className={query.source === s ? 'on' : ''} onClick={() => set({ source: s })}>
            {s === 'all' ? '전체' : s === 'photo' ? `내 것${mine !== undefined ? ` ${mine}` : ''}` : '샘플'}
          </button>
        ))}
        <span className="hf-sep" />
        {(Object.keys(ROLE_INFO) as Role[]).map((r) => (
          <button key={r} className={query.role === r ? 'on' : ''} onClick={() => set({ role: query.role === r ? 'all' : r })} title={ROLE_INFO[r].name}>
            {ROLE_INFO[r].icon}
            <span className="hf-label">{ROLE_INFO[r].name}</span>
          </button>
        ))}
        <select className="hf-el" value={query.element} onChange={(e) => set({ element: e.target.value as Element | 'all' })} aria-label="속성">
          <option value="all">속성</option>
          {(Object.keys(ELEMENT_INFO) as Element[]).map((el) => (
            <option key={el} value={el}>
              {ELEMENT_INFO[el].icon} {ELEMENT_INFO[el].name}
            </option>
          ))}
        </select>
      </div>
      {active && !compact && (
        <div className="hf-status muted small">
          {count}/{total}명{' '}
          <button className="link" onClick={() => onChange({ ...EMPTY_QUERY, sort: query.sort })}>
            필터 지우기
          </button>
        </div>
      )}
    </div>
  );
}
