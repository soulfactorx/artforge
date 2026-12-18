// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import type { Hero } from '../game/types';
import { HeroCard } from './HeroCard';

export function TeamPicker({ all, initial, onDone, onCancel }: { all: Hero[]; initial: string[]; onDone: (ids: string[]) => void; onCancel: () => void }) {
  const [ids, setIds] = useState(initial.filter((id) => all.some((h) => h.id === id)));
  const [filter, setFilter] = useState<'all' | 'photo' | 'sample'>('all');
  const toggle = (id: string) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 6 ? cur : [...cur, id]));
  const list = all.filter((h) => filter === 'all' || h.source === filter);
  const PER = 9;
  const pages = Math.max(1, Math.ceil(list.length / PER));
  const [page, setPage] = useState(0);
  const pg = Math.min(page, pages - 1);
  const shown = list.slice(pg * PER, pg * PER + PER);
  const team = ids.map((id) => all.find((h) => h.id === id)).filter((h): h is Hero => !!h);
  useEffect(() => {
    document.body.classList.add('in-battle');
    return () => document.body.classList.remove('in-battle');
  }, []);
  return (
    <div className="fit-screen">
      <div className="row between fit-head">
        <h2 className="fit-title">팀 고르기 {ids.length}/6</h2>
        <div className="tabs small">
          {(['all', 'photo', 'sample'] as const).map((f) => (
            <button
              key={f}
              className={filter === f ? 'on' : ''}
              onClick={() => {
                setFilter(f);
                setPage(0);
              }}
            >
              {f === 'all' ? '전체' : f === 'photo' ? '내 캐릭터' : '샘플'}
            </button>
          ))}
        </div>
      </div>
      <div className="fit-row">
        {Array.from({ length: 6 }, (_, i) =>
          team[i] ? <HeroCard key={team[i].id} hero={team[i]} size="sm" onClick={() => toggle(team[i].id)} badge={<span className="order">{i + 1}</span>} /> : <div key={i} className="slot empty">{i + 1}</div>,
        )}
      </div>
      <div className="fit-grid nine">
        {shown.map((h) => {
          const at = ids.indexOf(h.id);
          return <HeroCard key={h.id} hero={h} size="md" selected={at >= 0} dim={at < 0 && ids.length >= 6} onClick={() => toggle(h.id)} badge={at >= 0 ? <span className="order">{at + 1}</span> : null} />;
        })}
      </div>
      {pages > 1 && (
        <div className="row tight center-row pager">
          <button disabled={pg === 0} onClick={() => setPage(pg - 1)}>
            ◀
          </button>
          <span className="muted">
            {pg + 1} / {pages}
          </span>
          <button disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>
            ▶
          </button>
        </div>
      )}
      <div className="row tight">
        <button className="primary grow" disabled={ids.length !== 6} onClick={() => onDone(ids)}>
          완료
        </button>
        <button onClick={() => setIds([])}>모두 빼기</button>
        <button onClick={onCancel}>취소</button>
      </div>
    </div>
  );
}
