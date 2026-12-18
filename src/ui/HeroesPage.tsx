// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { actions, allHeroes, useApp } from '../store/store';
import { HeroCard } from './HeroCard';
import { HeroDetail } from './HeroDetail';

export function HeroesPage({ onForge }: { onForge: () => void }) {
  const app = useApp();
  const [filter, setFilter] = useState<'all' | 'photo' | 'sample'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const list = allHeroes(app).filter((h) => filter === 'all' || h.source === filter);
  const hero = open ? allHeroes(app).find((h) => h.id === open) : null;
  const mine = app.heroes.length;
  return (
    <div className="page">
      <div className="row between">
        <h2>캐릭터 {list.length}</h2>
        <button className="primary" onClick={onForge}>
          📷 사진으로 만들기
        </button>
      </div>
      <div className="tabs small">
        {(['all', 'photo', 'sample'] as const).map((f) => (
          <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
            {f === 'all' ? '전체' : f === 'photo' ? `내 캐릭터 ${mine}` : '샘플 24'}
          </button>
        ))}
      </div>
      {filter === 'photo' && mine === 0 && <p className="muted">아직 내 캐릭터가 없어요. 사진을 올리면 캐릭터가 돼요.</p>}
      <div className="grid six">
        {list.map((h) => (
          <HeroCard key={h.id} hero={h} size="md" onClick={() => setOpen(h.id)} badge={app.team.includes(h.id) ? <span className="order">팀</span> : null} />
        ))}
      </div>
      {hero && (
        <HeroDetail
          hero={hero}
          inTeam={app.team.includes(hero.id)}
          teamFull={app.team.length >= 6}
          onClose={() => setOpen(null)}
          onToggleTeam={() => actions.setTeam(app.team.includes(hero.id) ? app.team.filter((x) => x !== hero.id) : [...app.team, hero.id])}
          onRename={hero.source === 'photo' ? (name) => actions.updateHero({ ...hero, name }) : undefined}
          onDelete={
            hero.source === 'photo'
              ? () => {
                  if (confirm(`${hero.name}을(를) 삭제할까요?`)) {
                    actions.deleteHero(hero.id);
                    setOpen(null);
                  }
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
