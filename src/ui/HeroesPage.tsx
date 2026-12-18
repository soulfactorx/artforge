// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from 'react';
import { reinterpretHero, removeAi } from '../forge/reinterpret';
import { getState } from '../store/store';
import { AiBatchPanel, useAiBatch } from './AiBatch';
import { actions, allHeroes, useApp } from '../store/store';
import { HeroCard } from './HeroCard';
import { HeroDetail } from './HeroDetail';
import { HeroFilter, useHeroQuery } from './HeroFilter';
import { TeamsView } from './TeamsView';
import { DupesView } from './DupesView';
import { DUP_SAME, findDupGroups } from '../forge/dupes';

export function HeroesPage({ onForge, onPlay }: { onForge: () => void; onPlay?: () => void }) {
  const app = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const [teams, setTeams] = useState(false);
  const [dupes, setDupes] = useState(false);
  const [picking, setPicking] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const batch = useAiBatch(2);
  const [batchTitle, setBatchTitle] = useState('AI 재해석');
  const model = app.models.find((m) => m.id === app.activeModelId) ?? null;
  const all = useMemo(() => allHeroes(app), [app]);
  const { query, setQuery, filtered: list } = useHeroQuery(all);
  const hero = open ? all.find((h) => h.id === open) : null;
  const mine = app.heroes.length;
  const activeTeam = app.teams.find((t) => t.id === app.activeTeamId);
  const dupCount = useMemo(() => findDupGroups(app.heroes, DUP_SAME).reduce((n, g) => n + g.heroes.length - 1, 0), [app.heroes]);
  if (dupes) return <DupesView onClose={() => setDupes(false)} />;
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
  const aiSelected = () => {
    if (!model || !aiTargets.length) return;
    if (!confirm(`${model.label}로 ${aiTargets.length}명을 다시 해석할까요? 이름·속성·역할·스탯이 바뀔 수 있어요.`)) return;
    const targets = aiTargets.map((h) => h!);
    stopPicking();
    setBatchTitle('AI 재해석');
    void batch.start(
      targets.map((h) => ({ id: h.id, name: h.name, thumb: h.art.kind === 'image' ? h.art.url : undefined })),
      async (id, signal) => {
        const h = getState().heroes.find((x) => x.id === id);
        if (!h) throw new Error('캐릭터가 지워졌어요');
        const next = await reinterpretHero(h, model, signal);
        actions.updateHero(next);
        return next.name;
      },
    );
  };
  const aiUsedSel = selHeroes.filter((h) => !!h!.aiModel);
  const removeAiSelected = () => {
    if (!aiUsedSel.length || !confirm(`${aiUsedSel.length}명의 AI 해석을 지우고 공식으로 만든 모습으로 되돌릴까요?`)) return;
    const targets = aiUsedSel.map((h) => h!);
    stopPicking();
    setBatchTitle('AI 해석 지우기');
    void batch.start(
      targets.map((h) => ({ id: h.id, name: h.name, thumb: h.art.kind === 'image' ? h.art.url : undefined })),
      async (id) => {
        const h = getState().heroes.find((x) => x.id === id);
        if (!h) throw new Error('캐릭터가 지워졌어요');
        const next = await removeAi(h);
        actions.updateHero(next);
        return next.name;
      },
    );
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
          {mine > 1 && (
            <button onClick={() => setDupes(true)} title="중복 사진 찾기·정리">
              🧹{dupCount ? ` 중복 ${dupCount}` : ''}
            </button>
          )}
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
              showAi
              selected={picking && at >= 0}
              onClick={() => (picking ? toggleSel(h.id) : setOpen(h.id))}
              badge={picking ? <span className={`pick-mark ${at >= 0 ? 'on' : ''}`}>{at >= 0 ? at + 1 : ''}</span> : app.team.includes(h.id) ? <span className="order" title={activeTeam?.name}>⭐팀</span> : null}
            />
          );
        })}
      </div>
      <AiBatchPanel batch={batch} title={batchTitle} />
      {picking && (
        <div className="row sticky select-bar">
          <b className="sel-count">{sel.length}명</b>
          <button onClick={() => setSel(allOn ? sel.filter((id) => !allIds.includes(id)) : [...new Set([...sel, ...allIds])])}>{allOn ? '선택 해제' : '모두 선택'}</button>
          <button className="primary" disabled={!sel.length || sel.length > 6} onClick={teamFromSelected} title={sel.length > 6 ? '팀은 6명까지예요' : ''}>
            👥 새 팀{sel.length > 6 ? ' (6명까지)' : ''}
          </button>
          {model && (
            <button disabled={!aiTargets.length || batch.running} onClick={aiSelected} title="고른 내 캐릭터를 AI로 다시 해석">
              🤖{aiTargets.length ? ` ${aiTargets.length}` : ''}
            </button>
          )}
          {aiUsedSel.length > 0 && (
            <button disabled={batch.running} onClick={removeAiSelected} title="고른 캐릭터의 AI 해석 지우기">
              📐 {aiUsedSel.length}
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
          onRemoveAi={hero.aiModel ? async () => actions.updateHero(await removeAi(hero)) : undefined}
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
