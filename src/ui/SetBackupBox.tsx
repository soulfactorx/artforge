// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef, useState } from 'react';
import { isPackError } from '../ai/playerPack';
import { PERSONAS } from '../ai/personas';
import { BUILTIN_PRESETS } from '../data/presets';
import { SAMPLE_DECKS } from '../data/sampleDecks';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../data/samples';
import { newId } from '../engine/designer';
import { fmtBytes } from '../store/storage';
import { buildSet, parseSet, type SetImport } from '../store/setPack';
import { getSettings, updateSettings } from '../store/settings';
import { CORE_SAMPLE_CARDS, STARTER_DECKS } from '../data/coreSamples';
import { actions, useApp, type AppState } from '../store/store';

const BUILTIN_IDS = new Set<string>([
  ...SAMPLE_CARDS.map((c) => c.id),
  ...CORE_SAMPLE_CARDS.map((c) => c.id),
  ...STARTER_DECKS.map((d) => d.id),
  ...SAMPLE_LEADERS.map((l) => l.id),
  ...SAMPLE_DECKS.map((d) => d.id),
  ...BUILTIN_PRESETS.map((p) => p.id),
  ...PERSONAS.map((p) => p.id),
]);

function context(app: AppState, replace: boolean) {
  return {
    cards: new Map([...SAMPLE_CARDS, ...CORE_SAMPLE_CARDS, ...app.cards].map((c) => [c.id, c])),
    leaders: new Map([...SAMPLE_LEADERS, ...app.leaders].map((l) => [l.id, l])),
    decks: new Map([...SAMPLE_DECKS, ...STARTER_DECKS, ...app.decks].map((d) => [d.id, d])),
    presets: new Map([...BUILTIN_PRESETS, ...app.presets].map((p) => [p.id, p])),
    players: new Map([...PERSONAS, ...app.players].map((p) => [p.id, p])),
    backgrounds: new Map(app.backgrounds.map((b) => [b.id, b])),
    builtinIds: BUILTIN_IDS,
    newId,
    replace,
  };
}

const COUNT_LABEL: [keyof SetImport['counts'], string][] = [
  ['cards', '카드'],
  ['decks', '덱'],
  ['presets', '규칙'],
  ['leaders', '리더'],
  ['players', '플레이어'],
  ['backgrounds', '배경'],
  ['cardFx', '카드 이펙트 설정'],
];

/** 전체 게임 세트 내보내기·가져오기 */
export function SetBackupBox() {
  const app = useApp();
  const [opt, setOpt] = useState({ origin: false, backgrounds: true, settings: true });
  const [pending, setPending] = useState<{ text: string; name: string; size: number; preview: SetImport } | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const doExport = () => {
    const pack = buildSet(app, getSettings(), opt, __APP_VERSION__);
    const text = JSON.stringify(pack);
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    a.download = `artforge-set-${stamp}.artforge-set.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setMsg(`내보냈어요: 카드 ${pack.cards.length} · 덱 ${pack.decks.length} · 규칙 ${pack.presets.length} · 리더 ${pack.leaders.length} · 플레이어 ${pack.players.length} · 배경 ${pack.backgrounds.length} (${fmtBytes(blob.size)})`);
  };

  const pick = async (f: File) => {
    setErr('');
    setMsg('');
    setConfirmReplace(false);
    try {
      if (f.size > 300 * 1024 * 1024) throw new Error('파일이 너무 큽니다(최대 300MB)');
      const text = await f.text();
      const preview = parseSet(text, context(app, false));
      setPending({ text, name: f.name, size: f.size, preview });
    } catch (e) {
      setPending(null);
      setErr(isPackError(e) || e instanceof Error ? (e as Error).message : '파일을 읽지 못했습니다');
    }
  };

  const apply = (replace: boolean) => {
    if (!pending) return;
    try {
      const r = replace ? parseSet(pending.text, context(app, true)) : pending.preview;
      actions.importSet(r, replace);
      if (r.settings) updateSettings(r.settings);
      const summary = COUNT_LABEL.filter(([k]) => r.counts[k]).map(([k, l]) => `${l} ${r.counts[k]}`).join(' · ') || '새로 추가된 항목 없음(이미 모두 있음)';
      setMsg(`${replace ? '전부 바꿨어요' : '합쳤어요'}: ${summary}${r.notes.length ? ` · ${r.notes.join(' ')}` : ''}`);
      setPending(null);
      setConfirmReplace(false);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="box set-backup">
      <h3>전체 게임 세트 내보내기·가져오기</h3>
      <p className="muted small">
        내 카드(그림 포함)·덱·규칙·리더·플레이어·카드별 이펙트·배경·설정을 파일 하나로 백업하거나 다른 기기로 옮깁니다. AI 모델 등록과 API 키, 토큰 사용 기록은 넣지 않아요. 카드 만들 때 쓴 원본 사진도 넣지 않고 카드 그림만 담습니다.
      </p>
      <div className="row wrap">
        <label className="check">
          <input type="checkbox" checked={opt.backgrounds} onChange={(e) => setOpt({ ...opt, backgrounds: e.target.checked })} /> 내 배경 그림
        </label>
        <label className="check">
          <input type="checkbox" checked={opt.settings} onChange={(e) => setOpt({ ...opt, settings: e.target.checked })} /> 설정(배경·효과·음량)
        </label>
        <label className="check">
          <input type="checkbox" checked={opt.origin} onChange={(e) => setOpt({ ...opt, origin: e.target.checked })} /> 카드 생성 근거 <small>(파일 이름·촬영 정보가 들어 있을 수 있어 남에게 줄 때는 끄세요)</small>
        </label>
      </div>
      <div className="row">
        <button className="primary" onClick={doExport}>📦 전체 내보내기</button>
        <button onClick={() => fileRef.current?.click()}>📥 가져오기</button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void pick(f);
          }}
        />
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="notice small">{msg}</p>}
      {pending && (
        <div className="box inner set-preview">
          <b>
            {pending.name} <small className="muted">({fmtBytes(pending.size)}) · 검사 통과</small>
          </b>
          <p className="small">
            새로 들어올 항목: {COUNT_LABEL.map(([k, l]) => `${l} ${pending.preview.counts[k]}`).join(' · ')}
            {pending.preview.settings ? ' · 설정 포함' : ''}
          </p>
          {pending.preview.notes.map((n) => (
            <p key={n} className="muted small">{n}</p>
          ))}
          <p className="muted small">합치기는 지금 데이터를 그대로 두고 없는 것만 더합니다(이름이 같아도 내용이 다르면 둘 다 남깁니다).</p>
          <div className="row wrap">
            <button className="primary" onClick={() => apply(false)}>합치기</button>
            {!confirmReplace ? (
              <button className="danger" onClick={() => setConfirmReplace(true)}>전부 바꾸기…</button>
            ) : (
              <button className="danger" onClick={() => apply(true)}>정말 바꾸기: 지금 내 카드 {app.cards.length}장·덱 {app.decks.length}개 등을 지우고 파일 내용으로</button>
            )}
            <button onClick={() => { setPending(null); setConfirmReplace(false); }}>취소</button>
          </div>
        </div>
      )}
    </div>
  );
}
