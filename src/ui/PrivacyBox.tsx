// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import {
  clearPrivate,
  markPrivate,
  PRIVACY_NOTE_MAX,
  PRIVACY_REASON_LABEL,
  PRIVACY_REASONS,
  privacyText,
  type PrivacyReason,
} from '../engine/privacy';
import type { Card } from '../engine/types';

type Value = Pick<Card, 'privateOnly' | 'privacy'>;

/** 개인용 표시: AI 판단 근거 보기, 확인 후 떼기, 직접 붙이기(사유 선택·직접 입력) */
export function PrivacyBox({ value, onChange, compact }: { value: Value; onChange?: (v: Value) => void; compact?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [reasons, setReasons] = useState<PrivacyReason[]>([]);
  const [note, setNote] = useState('');
  const p = value.privacy;
  const on = !!value.privateOnly;
  const ai = p?.ai;

  const startEdit = () => {
    setReasons(on ? (p?.reasons ?? []).filter((r) => r !== 'other' || !p?.note) : ai?.reasons.length ? ai.reasons : []);
    setNote(on ? p?.note ?? '' : '');
    setEditing(true);
    setConfirmClear(false);
  };
  const save = () => {
    if (!onChange) return;
    const r = markPrivate(value, reasons, note);
    onChange({ privateOnly: r.privateOnly, privacy: r.privacy });
    setEditing(false);
  };
  const canSave = reasons.length > 0 || note.trim().length > 0;

  return (
    <div className={`privacy-box ${on ? 'on' : ''} ${compact ? 'compact' : ''}`}>
      <div className="privacy-head">
        <b>{on ? '🔒 개인용 카드' : '🌐 개인용 아님'}</b>
        {on && <span className="privacy-who">{p?.by === 'user' ? '내가 표시함' : 'AI가 표시함'}</span>}
        {!on && p?.by === 'user' && ai?.flagged && <span className="privacy-who">AI 표시를 확인하고 뗌</span>}
      </div>
      {on && <p className="privacy-why">사유: {privacyText(p) || '기록 없음'}</p>}
      {ai ? (
        <div className="privacy-ai">
          <div>
            AI 판단{ai.model ? ` (${ai.model})` : ''}: <b>{ai.flagged ? '개인용으로 봄' : '해당 없음'}</b>
            {ai.flagged && ai.reasons.length > 0 && ` · ${ai.reasons.map((r) => PRIVACY_REASON_LABEL[r]).join(', ')}`}
          </div>
          {ai.note && <div className="privacy-note">근거: {ai.note}</div>}
        </div>
      ) : (
        on && p?.by !== 'user' && <p className="muted small">예전 버전에서 AI가 표시한 카드라 판단 근거가 기록되어 있지 않아요. 카드를 보고 직접 확인해 주세요.</p>
      )}
      {!compact && <p className="muted small">개인용 카드도 대전·덱·저장은 그대로 돼요. 파일로 내보낼 때 주의 안내가 붙고, 앞으로 생길 공개 공유·랭크전에서는 빠져요.</p>}
      {onChange && !editing && (
        <div className="row wrap">
          {on ? (
            <>
              {!confirmClear ? (
                <button onClick={() => setConfirmClear(true)}>표시 해제</button>
              ) : (
                <button
                  className="primary"
                  onClick={() => {
                    const r = clearPrivate(value);
                    onChange({ privateOnly: r.privateOnly, privacy: r.privacy });
                    setConfirmClear(false);
                  }}
                >
                  확인했어요, 해제하기
                </button>
              )}
              <button onClick={startEdit}>사유 고치기</button>
              {confirmClear && <span className="muted small">다른 사람의 얼굴·로고·작품이 없거나 사용 허락을 받았다면 해제하세요.</span>}
            </>
          ) : (
            <button onClick={startEdit}>🔒 개인용으로 표시</button>
          )}
        </div>
      )}
      {onChange && editing && (
        <div className="privacy-edit">
          <div className="privacy-reasons">
            {PRIVACY_REASONS.filter((r) => r !== 'other').map((r) => (
              <label key={r} className="check">
                <input type="checkbox" checked={reasons.includes(r)} onChange={(e) => setReasons(e.target.checked ? [...reasons, r] : reasons.filter((x) => x !== r))} />{' '}
                {PRIVACY_REASON_LABEL[r]}
              </label>
            ))}
          </div>
          <input
            className="privacy-input"
            value={note}
            maxLength={PRIVACY_NOTE_MAX}
            placeholder="직접 입력(선택) 예: 친구 사진이라 혼자만 쓸래요"
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="row">
            <button className="primary" disabled={!canSave} onClick={save}>
              {on ? '사유 저장' : '개인용으로 표시'}
            </button>
            <button onClick={() => setEditing(false)}>취소</button>
            {!canSave && <span className="muted small">사유를 하나 이상 고르거나 직접 적어 주세요.</span>}
          </div>
        </div>
      )}
    </div>
  );
}
