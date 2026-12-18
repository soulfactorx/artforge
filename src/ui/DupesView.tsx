// SPDX-License-Identifier: AGPL-3.0-or-later
// 중복 사진 카드 찾기·정리
import { useMemo, useState } from 'react';
import { DUP_SAME, DUP_SIMILAR, findDupGroups, type DupGroup } from '../forge/dupes';
import { actions, useApp } from '../store/store';
import { HeroCard } from './HeroCard';

export function DupesView({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const [level, setLevel] = useState<'same' | 'similar'>('same');
  // 카드별로 사용자가 바꾼 표시(true = 지움). 없으면 추천대로
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState('');
  const inTeam = useMemo(() => {
    const s = new Set(app.teams.flatMap((t) => t.members));
    return (id: string) => s.has(id);
  }, [app.teams]);
  const groups = useMemo(() => findDupGroups(app.heroes, level === 'same' ? DUP_SAME : DUP_SIMILAR, inTeam), [app.heroes, level, inTeam]);

  const drops = (g: DupGroup) => g.heroes.filter((h) => marks[h.id] ?? h.id !== g.keepId);
  const keeperOf = (g: DupGroup) => {
    const kept = g.heroes.filter((h) => !(marks[h.id] ?? h.id !== g.keepId));
    return kept.find((h) => h.id === g.keepId) ?? kept[0];
  };
  const toggle = (g: DupGroup, id: string) => {
    const now = marks[id] ?? id !== g.keepId;
    // 한 묶음에 적어도 한 장은 남겨요
    if (!now && drops(g).length >= g.heroes.length - 1) return;
    setMarks((m) => ({ ...m, [id]: !now }));
  };
  const clean = (gs: DupGroup[]) => {
    const replace: Record<string, string> = {};
    for (const g of gs) {
      const keep = keeperOf(g);
      if (!keep) continue;
      for (const h of drops(g)) replace[h.id] = keep.id;
    }
    const n = Object.keys(replace).length;
    if (!n) return;
    if (!confirm(`중복 카드 ${n}장을 지울까요? 팀에 들어 있던 카드는 남기는 카드로 바뀌어요.`)) return;
    actions.removeDupes(replace);
    setMarks({});
    setNote(`${n}장을 지웠어요.`);
  };
  const total = groups.reduce((s, g) => s + drops(g).length, 0);

  return (
    <div className="page dupes">
      <div className="row between">
        <h2>중복 사진 정리</h2>
        <button onClick={onClose}>닫기</button>
      </div>
      <div className="row">
        <select value={level} onChange={(e) => (setLevel(e.target.value as 'same' | 'similar'), setMarks({}))} aria-label="찾는 범위">
          <option value="same">같은 사진만</option>
          <option value="similar">비슷한 사진까지</option>
        </select>
        <span className="muted small">
          {level === 'same' ? '크기만 다르거나 다시 저장한 같은 사진을 찾아요.' : '연속 촬영처럼 거의 같은 사진도 찾아요. 다른 사진이 섞일 수 있으니 확인하고 지우세요.'}
        </span>
      </div>
      {note && <p className="muted small">{note}</p>}
      {groups.length === 0 ? (
        <p className="muted">중복된 사진 카드가 없어요.</p>
      ) : (
        <p className="muted small">
          {groups.length}묶음을 찾았어요. 카드를 누르면 남김과 지움이 바뀌어요. 팀에 든 카드, AI 해석한 카드, 먼저 만든 카드 순으로 남기길 추천해요.
        </p>
      )}
      <div className="dup-groups">
        {groups.map((g) => {
          const d = drops(g);
          return (
            <div key={g.heroes.map((h) => h.id).join()} className="dup-group panel">
              <div className="row between">
                <b>
                  {g.heroes.length}장 {g.maxDist === 0 ? '· 똑같음' : g.maxDist <= DUP_SAME ? '· 같은 사진' : '· 비슷함'}
                </b>
                <button disabled={!d.length} onClick={() => clean([g])}>
                  {d.length}장 지우기
                </button>
              </div>
              <div className="dup-row">
                {g.heroes.map((h) => {
                  const drop = marks[h.id] ?? h.id !== g.keepId;
                  return (
                    <div key={h.id} className={`dup-item ${drop ? 'drop' : 'keep'}`}>
                      <HeroCard hero={h} size="sm" showAi dim={drop} onClick={() => toggle(g, h.id)} badge={<span className={`dup-mark ${drop ? 'drop' : 'keep'}`}>{drop ? '지움' : '남김'}</span>} />
                      <span className="small muted">
                        {inTeam(h.id) ? '⭐팀 ' : ''}
                        {h.createdAt ? new Date(h.createdAt).toLocaleDateString() : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {total > 0 && (
        <div className="row sticky">
          <button className="danger grow" onClick={() => clean(groups)}>
            🧹 모두 정리 ({total}장 지우기)
          </button>
        </div>
      )}
    </div>
  );
}
