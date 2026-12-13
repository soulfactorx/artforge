// 플레이어(AI 상대) 만들기·편집·내보내기·가져오기
import { useEffect, useRef, useState } from 'react';
import { useBack } from './back';
import { buildPack, isPackError, parsePack, MAX_PACK_BYTES } from '../ai/playerPack';
import { LINE_EVENT_LABEL, LINE_EVENTS, PERSONAS, type LineEvent, type Persona } from '../ai/personas';
import { DIFFICULTIES, DIFFICULTY_INFO, PLAY_STYLES, STYLE_INFO } from '../engine/aiBrain';
import { newId } from '../engine/designer';
import { ELEMENT_LABEL } from '../engine/labels';
import { actions, useApp } from '../store/store';
import { allDecks, allLeaders, allPlayers, allPresets, cardMap } from './lookup';
import type { Page } from './App';

const emptyLines = () => Object.fromEntries(LINE_EVENTS.map((e) => [e, [] as string[]])) as Record<LineEvent, string[]>;

export function PlayersPage({ go }: { go: (p: Page) => void }) {
  const app = useApp();
  const players = allPlayers(app);
  const decks = allDecks(app);
  const [edit, setEdit] = useState<Persona | null>(null);
  useBack(!!edit, () => setEdit(null));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const editId = edit?.id;
  // 편집 화면을 열거나 닫으면 맨 위부터 보이게
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [editId]);

  const deckName = (id?: string) => (id ? decks.find((d) => d.id === id)?.name ?? '(없는 덱)' : '대전 설정에서 고른 덱');

  const exportPlayer = (p: Persona) => {
    const deck = p.deckId ? decks.find((d) => d.id === p.deckId) ?? null : null;
    const pack = buildPack(p, deck, cardMap(app), new Map(allLeaders(app).map((l) => [l.id, l])));
    const blob = new Blob([JSON.stringify(pack)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${p.name.replace(/[\\/:*?"<>|]/g, '_')}.artforge-player.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    const priv = pack.cards.filter((c) => c.privateOnly).length;
    setMsg({
      ok: true,
      text: `"${p.name}" 파일을 저장했습니다. 카드 ${pack.cards.length}장(그림 포함)${pack.leader ? ', 리더 1명' : ''}이 들어 있습니다. 카드의 촬영 정보·파일 이름 같은 생성 근거는 빼고 내보냈어요.${priv ? ` 개인용 표시 카드 ${priv}장이 들어 있으니 공유할 때 주의하세요.` : ''}`,
    });
  };

  const importFile = async (f: File) => {
    setMsg(null);
    if (f.size > MAX_PACK_BYTES) return setMsg({ ok: false, text: '파일이 너무 큽니다(최대 20MB)' });
    try {
      const r = parsePack(await f.text(), {
        cards: cardMap(app),
        leaders: new Map(allLeaders(app).map((l) => [l.id, l])),
        presetIds: new Set(allPresets(app).map((p) => p.id)),
        newId,
      });
      actions.importBundle(r);
      setMsg({
        ok: true,
        text: `"${r.player.name}"을(를) 가져왔습니다. 새 카드 ${r.cards.length}장${r.deck ? `, 덱 "${r.deck.name}"(${r.deck.cardIds.length}장)` : ''}${r.leader ? `, 리더 ${r.leader.name}` : ''}. ${r.notes.join(' ')}`,
      });
    } catch (e) {
      setMsg({ ok: false, text: `가져오지 못했습니다: ${isPackError(e) ? e.message : (e as Error).message}` });
    }
  };

  const newPlayer = () =>
    setEdit({ id: newId('player'), name: '새 플레이어', emoji: '🙂', style: 'balanced', difficulty: 'normal', tone: '', lines: emptyLines(), createdAt: Date.now() });
  const copyPlayer = (p: Persona) =>
    setEdit({ ...structuredClone(p), id: newId('player'), name: `${p.name} (복사)`.slice(0, 20), builtin: undefined, createdAt: Date.now() });

  // 새로 만들기·편집은 목록 아래가 아니라 별도 화면으로(뒤로 가기·← 목록으로 돌아감)
  if (edit)
    return (
      <div className="page">
        <div className="row">
          <button onClick={() => setEdit(null)}>← 목록</button>
          <h2 style={{ margin: 0 }}>{app.players.some((p) => p.id === edit.id) ? '플레이어 편집' : '새 플레이어'}</h2>
        </div>
          <div className="box player-editor">
          <div className="row">
            <label style={{ width: 80 }}>
              이모지
              <input value={edit.emoji} maxLength={4} onChange={(e) => setEdit({ ...edit, emoji: e.target.value })} />
            </label>
            <label style={{ flex: 1 }}>
              이름 <small>(20자)</small>
              <input value={edit.name} maxLength={20} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </label>
          </div>
          <label>
            말투·성격 <small>(AI 모델이 대사를 지을 때 참고합니다. 200자)</small>
            <textarea rows={2} maxLength={200} value={edit.tone} onChange={(e) => setEdit({ ...edit, tone: e.target.value })} placeholder="예: 반말, 자신감 넘치는 해적 선장. 말끝에 '이다!'를 붙인다." />
          </label>
          <div className="row">
            <label>
              기본 플레이 유형
              <select value={edit.style} onChange={(e) => setEdit({ ...edit, style: e.target.value as Persona['style'] })}>
                {PLAY_STYLES.map((s) => (
                  <option key={s} value={s}>{STYLE_INFO[s].name}</option>
                ))}
              </select>
            </label>
            <label>
              기본 난이도
              <select value={edit.difficulty} onChange={(e) => setEdit({ ...edit, difficulty: e.target.value as Persona['difficulty'] })}>
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>{DIFFICULTY_INFO[d].name}</option>
                ))}
              </select>
            </label>
            <label>
              쓰는 덱
              <select value={edit.deckId ?? ''} onChange={(e) => setEdit({ ...edit, deckId: e.target.value || undefined })}>
                <option value="">대전 설정에서 고른 덱</option>
                <optgroup label="내 덱">
                  {app.decks.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </optgroup>
                <optgroup label="샘플 덱">
                  {decks
                    .filter((d) => !app.decks.includes(d))
                    .map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                </optgroup>
              </select>
            </label>
          </div>
          <p className="muted small">{STYLE_INFO[edit.style].desc} 난이도와 두뇌(기본 AI·AI 모델)는 대전을 시작할 때 바꿀 수 있어요.</p>
          {edit.deckId && (() => {
            const d = decks.find((x) => x.id === edit.deckId);
            const l = d && allLeaders(app).find((x) => x.id === d.leaderId);
            return d ? <p className="small">덱: {d.name} · {d.cardIds.length}장 · 리더 {l?.name ?? '?'}({l ? ELEMENT_LABEL[l.element] : ''})</p> : null;
          })()}
          <h4>상황별 대사 <small>(한 줄에 하나, 최대 10개·60자. 여러 개면 무작위로 골라 말합니다)</small></h4>
          <div className="lines-grid">
            {LINE_EVENTS.map((ev) => (
              <label key={ev}>
                {LINE_EVENT_LABEL[ev]}
                <textarea
                  rows={2}
                  value={edit.lines[ev].join('\n')}
                  onChange={(e) =>
                    setEdit({ ...edit, lines: { ...edit.lines, [ev]: e.target.value.split('\n').slice(0, 10).map((l) => l.slice(0, 60)) } })
                  }
                />
              </label>
            ))}
          </div>
          <div className="row">
            <button
              className="primary"
              disabled={!edit.name.trim()}
              onClick={() => {
                const clean = Object.fromEntries(LINE_EVENTS.map((ev) => [ev, edit.lines[ev].map((l) => l.trim()).filter(Boolean)])) as Record<LineEvent, string[]>;
                actions.savePlayer({ ...edit, name: edit.name.trim(), emoji: edit.emoji.trim() || '🙂', lines: clean, builtin: undefined });
                setMsg({ ok: true, text: `"${edit.name.trim()}" 저장했습니다. 대전 설정의 상대 목록에 나옵니다.` });
                setEdit(null);
              }}
            >
              저장
            </button>
            <button onClick={() => setEdit({ ...edit, lines: structuredClone(PERSONAS.find((p) => p.style === edit.style)?.lines ?? emptyLines()) })}>
              비슷한 프리셋 대사 채우기
            </button>
            <button onClick={() => setEdit(null)}>취소</button>
          </div>
        </div>
      </div>
    );

  return (
    <div className="page">
      <h2>플레이어</h2>
      <p className="muted">
        대전에서 만날 AI 상대입니다. 이름, 말투, 상황별 대사, 플레이 유형, 난이도, 쓰는 덱을 정해 나만의 플레이어를 만들고, 파일로 내보내 친구와 주고받을 수 있어요. 덱에 든 내 카드와 그림도 함께 담깁니다.
      </p>
      <div className="row">
        <button className="primary" onClick={newPlayer}>＋ 새 플레이어</button>
        <button onClick={() => fileRef.current?.click()}>📥 파일에서 가져오기</button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importFile(f);
            e.target.value = '';
          }}
        />
        <button className="link" onClick={() => go('battle')}>대전하러 가기 →</button>
      </div>
      {msg && <p className={msg.ok ? 'notice' : 'error'}>{msg.text}</p>}

      <div className="player-list">
        {players.map((p) => (
          <div key={p.id} className="player-row">
            <span className="persona-emoji">{p.emoji}</span>
            <div className="player-body">
              <b>{p.name}</b> {p.builtin ? <span className="tag">프리셋</span> : <span className="tag">내 플레이어</span>}
              <div className="small muted">
                {STYLE_INFO[p.style].name} · {DIFFICULTY_INFO[p.difficulty].name} · 덱: {deckName(p.deckId)}
              </div>
              {p.lines.greet[0] && <div className="small">“{p.lines.greet[0]}”</div>}
            </div>
            <div className="row">
              {!p.builtin && <button onClick={() => setEdit(structuredClone(p))}>편집</button>}
              <button onClick={() => copyPlayer(p)}>복사해서 만들기</button>
              <button onClick={() => exportPlayer(p)}>📤 내보내기</button>
              {!p.builtin && (
                <button className="danger" onClick={() => actions.deletePlayer(p.id)}>
                  삭제
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

    </div>
  );
}
