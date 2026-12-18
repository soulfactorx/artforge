// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from 'react';
import { actions, allHeroes, useApp } from '../store/store';
import { HeroCard } from './HeroCard';
import { HeroDetail } from './HeroDetail';
import { HeroFilter, useHeroQuery } from './HeroFilter';
import { TeamsView } from './TeamsView';

export function HeroesPage({ onForge, onPlay }: { onForge: () => void; onPlay?: () => void }) {
  const app = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const [teams, setTeams] = useState(false);
  const all = useMemo(() => allHeroes(app), [app]);
  const { query, setQuery, filtered: list } = useHeroQuery(all);
  const hero = open ? all.find((h) => h.id === open) : null;
  const mine = app.heroes.length;
  const activeTeam = app.teams.find((t) => t.id === app.activeTeamId);
  if (teams) return <TeamsView onClose={() => setTeams(false)} onPlay={onPlay} />;
  return (
    <div className="page">
      <div className="row between">
        <h2>캐릭터 {all.length}</h2>
        <div className="row">
          <button onClick={() => setTeams(true)}>👥 팀 만들기 ({app.teams.length})</button>
          <button className="primary" onClick={onForge}>
            📷 사진으로
          </button>
        </div>
      </div>
      <HeroFilter query={query} onChange={setQuery} count={list.length} total={all.length} mine={mine} />
      {query.source === 'photo' && mine === 0 && <p className="muted">아직 내 캐릭터가 없어요. 사진을 올리면 캐릭터가 돼요.</p>}
      {list.length === 0 && !(query.source === 'photo' && mine === 0) && <p className="muted">조건에 맞는 캐릭터가 없어요.</p>}
      <div className="grid six">
        {list.map((h) => (
          <HeroCard key={h.id} hero={h} size="md" onClick={() => setOpen(h.id)} badge={app.team.includes(h.id) ? <span className="order" title={activeTeam?.name}>⭐팀</span> : null} />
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
