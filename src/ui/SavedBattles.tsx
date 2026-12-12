// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { clearAutosave, deleteSlot, loadSlot, readAutosave, renameSlot, useBattleSaves, MAX_SLOTS, type BattleSnapshot, type SaveMeta } from '../store/battleSave';

const when = (t: number) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export const line = (m: SaveMeta) => `${m.mode === 'ai' ? 'AI 대전' : '핫시트'} · 턴 ${Math.ceil(m.turn / 2)} · ${m.players[0]} ❤${m.hp[0]} vs ${m.players[1]} ❤${m.hp[1]} · ${when(m.savedAt)}`;

/** 대전 시작 화면 위쪽: 이어하기와 저장한 대전 */
export function SavedBattles({ onResume }: { onResume: (s: BattleSnapshot) => void }) {
  const { loaded, auto, slots } = useBattleSaves();
  const [confirmDrop, setConfirmDrop] = useState(false);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [err, setErr] = useState('');
  if (!loaded || (!auto && slots.length === 0)) return null;
  const open = (snap: BattleSnapshot | null) => {
    if (!snap) return setErr('저장된 대전을 읽지 못했어요.');
    setErr('');
    onResume(snap);
  };
  return (
    <div className="box saved-battles">
      {auto && (
        <div className="save-row resume">
          <div className="grow">
            <b>▶ 하던 대전 이어하기</b>
            <div className="save-line">{line(auto)}</div>
          </div>
          <button className="primary" onClick={() => void readAutosave().then(open)}>이어하기</button>
          {!confirmDrop ? (
            <button onClick={() => setConfirmDrop(true)}>버리기</button>
          ) : (
            <button className="danger" onClick={() => { void clearAutosave(); setConfirmDrop(false); }}>정말 버리기</button>
          )}
        </div>
      )}
      {slots.length > 0 && (
        <details open={!auto}>
          <summary>
            저장한 대전 {slots.length}/{MAX_SLOTS} <small className="muted">(가득 차면 가장 오래된 것부터 지워져요)</small>
          </summary>
          {slots.map((m) => (
            <div key={m.id} className="save-row">
              <div className="grow">
                {editing?.id === m.id ? (
                  <input
                    autoFocus
                    value={editing.name}
                    maxLength={40}
                    onChange={(e) => setEditing({ id: m.id, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { void renameSlot(m.id, editing.name); setEditing(null); }
                      if (e.key === 'Escape') setEditing(null);
                    }}
                    onBlur={() => { void renameSlot(m.id, editing.name); setEditing(null); }}
                  />
                ) : (
                  <b>{m.name}</b>
                )}
                <div className="save-line">{line(m)}</div>
              </div>
              <button onClick={() => open(loadSlot(m.id))}>불러오기</button>
              <button onClick={() => setEditing({ id: m.id, name: m.name })}>이름</button>
              {confirmDel !== m.id ? (
                <button onClick={() => setConfirmDel(m.id)}>삭제</button>
              ) : (
                <button className="danger" onClick={() => { void deleteSlot(m.id); setConfirmDel(null); }}>정말 삭제</button>
              )}
            </div>
          ))}
        </details>
      )}
      {err && <p className="error">{err}</p>}
    </div>
  );
}
