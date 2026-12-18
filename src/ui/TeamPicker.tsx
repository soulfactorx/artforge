// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import type { Hero } from '../game/types';
import { HeroCard } from './HeroCard';

export function TeamPicker({ all, initial, onDone, onCancel }: { all: Hero[]; initial: string[]; onDone: (ids: string[]) => void; onCancel: () => void }) {
  const [ids, setIds] = useState(initial.filter((id) => all.some((h) => h.id === id)));
  const [filter, setFilter] = useState<'all' | 'photo' | 'sample'>('all');
  const toggle = (id: string) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 6 ? cur : [...cur, id]));
  const list = all.filter((h) => filter === 'all' || h.source === filter);
  return (
    <div className="page">
      <h2>팀 고르기 {ids.length}/6</h2>
      <p className="muted">6명을 골라요. 같은 태그(촬영일, 장소, 소재)를 가진 캐릭터끼리는 이웃해서 같은 적을 때릴 때 인연 보너스가 붙어요.</p>
      <div className="tabs small">
        {(['all', 'photo', 'sample'] as const).map((f) => (
          <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
            {f === 'all' ? '전체' : f === 'photo' ? '내 캐릭터' : '샘플'}
          </button>
        ))}
      </div>
      <div className="grid six">
        {list.map((h) => {
          const at = ids.indexOf(h.id);
          return <HeroCard key={h.id} hero={h} size="md" selected={at >= 0} dim={at < 0 && ids.length >= 6} onClick={() => toggle(h.id)} badge={at >= 0 ? <span className="order">{at + 1}</span> : null} />;
        })}
      </div>
      <div className="row sticky">
        <button className="primary" disabled={ids.length !== 6} onClick={() => onDone(ids)}>
          완료
        </button>
        <button onClick={() => setIds([])}>모두 빼기</button>
        <button onClick={onCancel}>취소</button>
      </div>
    </div>
  );
}
