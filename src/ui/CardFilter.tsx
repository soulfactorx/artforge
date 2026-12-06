// 카드 검색창 + 속성·카테고리·코스트·희귀도·키워드 칩 필터 + 정렬
import { useState } from 'react';
import { CATEGORY_LABEL, ELEMENT_COLOR, ELEMENT_LABEL, KEYWORD_LABEL, RARITY_LABEL } from '../engine/labels';
import { CATEGORIES, ELEMENTS, RARITIES, type Element, type Keyword } from '../engine/types';
import { activeFilterCount, EMPTY_FILTER, type CardFilterState, type SortKey, type SourceFilter } from './cardFilter';

interface Props {
  value: CardFilterState;
  onChange: (f: CardFilterState) => void;
  /** 고를 수 있는 속성(덱 편집에서는 덱에 넣을 수 있는 속성만) */
  elements?: Element[];
  showSource?: boolean;
  total: number;
  shown: number;
}

const KEYWORDS = Object.keys(KEYWORD_LABEL) as Keyword[];
const COSTS = [0, 1, 2, 3, 4, 5, 6, 7];
const SORTS: [SortKey, string][] = [
  ['cost', '코스트순'],
  ['new', '최신순'],
  ['name', '이름순'],
  ['rarity', '희귀도순'],
  ['attack', '공격력 높은 순'],
  ['health', '체력 높은 순'],
];

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function CardFilter({ value: f, onChange, elements = ELEMENTS, showSource, total, shown }: Props) {
  const [more, setMore] = useState(false);
  const set = (p: Partial<CardFilterState>) => onChange({ ...f, ...p });
  const n = activeFilterCount(f);
  return (
    <div className="card-filter">
      <div className="row">
        <input
          type="search"
          className="filter-q"
          placeholder="🔍 이름·태그·효과·키워드 검색"
          value={f.q}
          onChange={(e) => set({ q: e.target.value })}
        />
        {showSource && (
          <select value={f.source} onChange={(e) => set({ source: e.target.value as SourceFilter })}>
            <option value="all">전체 카드</option>
            <option value="mine">내가 만든 카드</option>
            <option value="sample">샘플 카드</option>
          </select>
        )}
        <select value={f.sort} onChange={(e) => set({ sort: e.target.value as SortKey })}>
          {SORTS.map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
        </select>
        <span className="muted small">{shown} / {total}장</span>
        {n > 0 && (
          <button className="link" onClick={() => onChange({ ...EMPTY_FILTER, sort: f.sort, source: showSource ? 'all' : f.source })}>
            필터 지우기
          </button>
        )}
      </div>
      <div className="chips filter-chips">
        <span className="chip-label">카테고리</span>
        {CATEGORIES.map((c) => (
          <button key={c} className={f.categories.includes(c) ? 'on' : ''} onClick={() => set({ categories: toggle(f.categories, c) })}>
            {CATEGORY_LABEL[c]}
          </button>
        ))}
      </div>
      <div className="chips filter-chips">
        <span className="chip-label">속성</span>
        {elements.map((e) => (
          <button
            key={e}
            className={`el-chip ${f.elements.includes(e) ? 'on' : ''}`}
            style={{ ['--el' as string]: ELEMENT_COLOR[e] }}
            onClick={() => set({ elements: toggle(f.elements, e) })}
          >
            {ELEMENT_LABEL[e]}
          </button>
        ))}
      </div>
      <div className="chips filter-chips">
        <span className="chip-label">코스트</span>
        {COSTS.map((c) => (
          <button key={c} className={`cost-chip ${f.costs.includes(c) ? 'on' : ''}`} onClick={() => set({ costs: toggle(f.costs, c) })}>
            {c === 7 ? '7+' : c}
          </button>
        ))}
        <button className="link" onClick={() => setMore(!more)}>
          {more ? '접기' : '희귀도·키워드 ▾'}
        </button>
      </div>
      {more && (
        <>
          <div className="chips filter-chips">
            <span className="chip-label">희귀도</span>
            {RARITIES.map((r) => (
              <button key={r} className={f.rarities.includes(r) ? 'on' : ''} onClick={() => set({ rarities: toggle(f.rarities, r) })}>
                {RARITY_LABEL[r]}
              </button>
            ))}
          </div>
          <div className="chips filter-chips">
            <span className="chip-label">키워드</span>
            {KEYWORDS.map((k) => (
              <button key={k} className={f.keywords.includes(k) ? 'on' : ''} onClick={() => set({ keywords: toggle(f.keywords, k) })}>
                {KEYWORD_LABEL[k]}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
