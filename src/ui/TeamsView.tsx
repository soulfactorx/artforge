// SPDX-License-Identifier: AGPL-3.0-or-later
// 여러 팀 만들기·고치기·고르기
import { useState } from 'react';
import { actions, allHeroes, heroById, useApp } from '../store/store';
import { HeroCard } from './HeroCard';
import { TeamPicker } from './TeamPicker';

export function TeamsView({ onClose, onPlay }: { onClose: () => void; onPlay?: () => void }) {
  const app = useApp();
  const [editing, setEditing] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const create = (id: string) => {
    setFresh(id);
    setEditing(id);
  };
  const team = editing ? app.teams.find((t) => t.id === editing) : null;

  if (team)
    return (
      <TeamPicker
        all={allHeroes(app)}
        initial={team.members}
        name={team.name}
        onDone={(members, name) => {
          actions.saveTeam(team.id, { members, name });
          setEditing(null);
          setFresh(null);
        }}
        onCancel={() => {
          if (fresh === team.id) actions.deleteTeam(team.id);
          setEditing(null);
          setFresh(null);
        }}
      />
    );

  return (
    <div className="page">
      <div className="row between">
        <h2>내 팀 {app.teams.length}</h2>
        <button onClick={onClose}>← 캐릭터 목록</button>
      </div>
      <p className="muted small">팀을 여러 개 만들어 두고, 대전할 팀을 골라요. ⭐ 표시가 대전에 나가는 팀이에요.</p>
      <div className="teams">
        {app.teams.map((t) => {
          const members = t.members.map((id) => heroById(id, app)).filter((h) => !!h);
          const active = t.id === app.activeTeamId;
          return (
            <div key={t.id} className={`team-card ${active ? 'active' : ''}`}>
              <div className="row between">
                <b>
                  {t.name}
                  {active && <span className="team-tag">⭐ 대전 팀</span>}
                </b>
                <span className={members.length === 6 ? 'muted small' : 'danger-text small'}>{members.length}/6</span>
              </div>
              <div className="fit-row" onClick={() => setEditing(t.id)}>
                {Array.from({ length: 6 }, (_, i) => (members[i] ? <HeroCard key={members[i]!.id} hero={members[i]!} size="sm" /> : <div key={i} className="slot empty">+</div>))}
              </div>
              <div className="row">
                <button className="primary" onClick={() => setEditing(t.id)}>
                  편집
                </button>
                {!active && <button onClick={() => actions.setActiveTeam(t.id)}>⭐ 대전 팀으로</button>}
                {active && onPlay && members.length === 6 && <button onClick={onPlay}>⚔ 대전하기</button>}
                {!active && onPlay && members.length === 6 && (
                  <button
                    title="내 대전 팀으로 이 팀을 쓰는 AI와 겨뤄요"
                    onClick={() => {
                      actions.setFoeTeam(t.id);
                      onPlay();
                    }}
                  >
                    🤖 이 팀과 대전
                  </button>
                )}
                <button onClick={() => create(actions.copyTeam(t.id))}>복사</button>
                {app.teams.length > 1 && (
                  <button
                    onClick={() => {
                      if (confirm(`${t.name}을(를) 삭제할까요? 캐릭터는 지워지지 않아요.`)) actions.deleteTeam(t.id);
                    }}
                  >
                    삭제
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="row sticky">
        <button className="primary big" onClick={() => create(actions.addTeam())}>
          ＋ 새 팀 만들기
        </button>
      </div>
    </div>
  );
}
