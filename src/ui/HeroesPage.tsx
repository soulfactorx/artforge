// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useRef, useState } from 'react';
import { reinterpretHero, runBatch } from '../forge/reinterpret';
import { actions, allHeroes, useApp } from '../store/store';
import { HeroCard } from './HeroCard';
import { HeroDetail } from './HeroDetail';
import { HeroFilter, useHeroQuery } from './HeroFilter';
import { TeamsView } from './TeamsView';

export function HeroesPage({ onForge, onPlay }: { onForge: () => void; onPlay?: () => void }) {
  const app = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const [teams, setTeams] = useState(false);
  const [picking, setPicking] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [aiProg, setAiProg] = useState<{ done: number; total: number } | null>(null);
  const aiStop = useRef(false);
  const model = app.models.find((m) => m.id === app.activeModelId) ?? null;
  const all = useMemo(() => allHeroes(app), [app]);
  const { query, setQuery, filtered: list } = useHeroQuery(all);
  const hero = open ? all.find((h) => h.id === open) : null;
  const mine = app.heroes.length;
  const activeTeam = app.teams.find((t) => t.id === app.activeTeamId);
  if (teams) return <TeamsView onClose={() => setTeams(false)} onPlay={onPlay} />;

  const toggleSel = (id: string) => setSel((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const stopPicking = () => {
    setPicking(false);
    setSel([]);
  };
  const selHeroes = sel.map((id) => all.find((h) => h.id === id)).filter((h) => !!h);
  const deletable = selHeroes.filter((h) => h!.source === 'photo');
  const removeSelected = () => {
    if (!deletable.length) return;
    const skipped = selHeroes.length - deletable.length;
    if (!confirm(`내 캐릭터 ${deletable.length}명을 삭제할까요?${skipped ? ` (샘플 ${skipped}명은 지울 수 없어서 빼요)` : ''} 팀에서도 빠져요.`)) return;
    actions.deleteHeroes(deletable.map((h) => h!.id));
    setNote(`${deletable.length}명을 삭제했어요.`);
    stopPicking();
  };
  const teamFromSelected = () => {
    if (!sel.length || sel.length > 6) return;
    actions.addTeam(sel);
    stopPicking();
    setTeams(true);
  };
  const aiTargets = selHeroes.filter((h) => h!.source === 'photo' && h!.art.kind === 'image');
  const aiSelected = async () => {
    if (!model || !aiTargets.length) return;
    if (!confirm(`${model.label}로 ${aiTargets.length}명을 다시 해석할까요? 이름·속성·역할·스탯이 바뀔 수 있어요.`)) return;
    aiStop.current = false;
    setAiProg({ done: 0, total: aiTargets.length });
    let ok = 0;
    const errors: string[] = [];
    await runBatch(
      aiTargets.map((h) => h!),
      async (h) => {
        try {
          actions.updateHero(await reinterpretHero(h, model));
          ok++;
        } catch (e) {
          errors.push(`${h.name}: ${(e as Error).message}`);
        }
      },
      { concurrency: 2, onProgress: (done, total) => setAiProg({ done, total }), stopped: () => aiStop.current },
    );
    setAiProg(null);
    setNote(`AI로 ${ok}명을 다시 해석했어요.${errors.length ? ` 실패 ${errors.length}명: ${errors.slice(0, 3).join(' / ')}` : ''}${aiStop.current ? ' (중간에 멈춤)' : ''}`);
    stopPicking();
  };
  const allIds = list.map((h) => h.id);
  const allOn = allIds.length > 0 && allIds.every((id) => sel.includes(id));
  return (
    <div className="page">
      <div className="row between">
        <h2>캐릭터 {all.length}</h2>
        <div className="row">
          <button className={picking ? 'on' : ''} onClick={() => (picking ? stopPicking() : setPicking(true))}>
            {picking ? '선택 끝' : '☑ 선택'}
          </button>
          <button onClick={() => setTeams(true)}>👥 팀 ({app.teams.length})</button>
          <button className="primary" onClick={onForge}>
            📷 사진으로
          </button>
        </div>
      </div>
      <HeroFilter query={query} onChange={setQuery} count={list.length} total={all.length} mine={mine} />
      {query.source === 'photo' && mine === 0 && <p className="muted">아직 내 캐릭터가 없어요. 사진을 올리면 캐릭터가 돼요.</p>}
      {list.length === 0 && !(query.source === 'photo' && mine === 0) && <p className="muted">조건에 맞는 캐릭터가 없어요.</p>}
      {note && !picking && (
        <p className="muted small">
          {note}{' '}
          <button className="link" onClick={() => setNote('')}>
            닫기
          </button>
        </p>
      )}
      {picking && <p className="muted small">카드를 눌러 여러 명을 고르세요. 고른 캐릭터를 한꺼번에 삭제하거나 새 팀으로 만들 수 있어요.</p>}
      <div className="grid six">
        {list.map((h) => {
          const at = sel.indexOf(h.id);
          return (
            <HeroCard
              key={h.id}
              hero={h}
              size="md"
              selected={picking && at >= 0}
              onClick={() => (picking ? toggleSel(h.id) : setOpen(h.id))}
              badge={picking ? <span className={`pick-mark ${at >= 0 ? 'on' : ''}`}>{at >= 0 ? at + 1 : ''}</span> : app.team.includes(h.id) ? <span className="order" title={activeTeam?.name}>⭐팀</span> : null}
            />
          );
        })}
      </div>
      {aiProg && (
        <div className="panel forge-progress sticky-top">
          <div className="row between">
            <b>
              AI 해석 중 {aiProg.done}/{aiProg.total}
            </b>
            <button onClick={() => (aiStop.current = true)}>멈추기</button>
          </div>
          <div className="hpbar big">
            <i style={{ width: `${(100 * aiProg.done) / aiProg.total}%` }} />
          </div>
        </div>
      )}
      {picking && (
        <div className="row sticky select-bar">
          <b className="sel-count">{sel.length}명</b>
          <button onClick={() => setSel(allOn ? sel.filter((id) => !allIds.includes(id)) : [...new Set([...sel, ...allIds])])}>{allOn ? '선택 해제' : '모두 선택'}</button>
          <button className="primary" disabled={!sel.length || sel.length > 6} onClick={teamFromSelected} title={sel.length > 6 ? '팀은 6명까지예요' : ''}>
            👥 새 팀{sel.length > 6 ? ' (6명까지)' : ''}
          </button>
          {model && (
            <button disabled={!aiTargets.length || !!aiProg} onClick={() => void aiSelected()} title="고른 내 캐릭터를 AI로 다시 해석">
              🤖{aiTargets.length ? ` ${aiTargets.length}` : ''}
            </button>
          )}
          <button className="danger" disabled={!deletable.length} onClick={removeSelected}>
            🗑 삭제{deletable.length ? ` ${deletable.length}` : ''}
          </button>
        </div>
      )}
      {hero && (
        <HeroDetail
          hero={hero}
          inTeam={app.team.includes(hero.id)}
          teamFull={app.team.length >= 6}
          onClose={() => setOpen(null)}
          onToggleTeam={() => actions.setTeam(app.team.includes(hero.id) ? app.team.filter((x) => x !== hero.id) : [...app.team, hero.id])}
          onRename={hero.source === 'photo' ? (name) => actions.updateHero({ ...hero, name }) : undefined}
          onSave={hero.source === 'photo' ? (h) => actions.updateHero(h) : undefined}
          onReinterpret={model && hero.source === 'photo' && hero.art.kind === 'image' ? async () => actions.updateHero(await reinterpretHero(hero, model)) : undefined}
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
