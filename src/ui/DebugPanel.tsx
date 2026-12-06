// 대전 디버그 패널: 상태 요약, AI가 보는 수 점수, 치트 버튼
import { useState } from 'react';
import { describeAction } from '../ai/llmOpponent';
import { rankActions, type AiProfile } from '../engine/aiBrain';
import { applyDebug, DEBUG_LABEL, type DebugCmd } from '../engine/debug';
import { type GameAction, type GameState, type PlayerId } from '../engine/game';
import { aiNextAction } from '../engine/ai';

export function DebugPanel({ s, me, profile, setS, onAiStep }: { s: GameState; me: PlayerId; profile?: AiProfile; setS: (s: GameState) => void; onAiStep: (a: GameAction) => void }) {
  const [showJson, setShowJson] = useState(false);
  let ranked: ReturnType<typeof rankActions> = [];
  try {
    ranked = s.winner === null ? rankActions(s, profile).slice(0, 8) : [];
  } catch {
    ranked = [];
  }
  const P = s.players[me];
  const F = s.players[me === 0 ? 1 : 0];
  return (
    <div className="debug-panel">
      <b>🐞 디버그</b>
      <div className="small">
        턴 {s.turn} · 차례 {s.players[s.current].name} · 난수 상태 {s.rng >>> 0} · seq {s.seq}
        <br />
        내 덱 다음 카드: {P.deck.slice(0, 3).map((c) => c.card.name).join(', ') || '없음'}
        <br />
        상대 손패: {F.hand.map((h) => h.card.name).join(', ') || '없음'}
      </div>
      <div className="small">
        <b>지금 차례({s.players[s.current].name})의 수 점수</b> <small>(엔진 평가, 턴 종료 = 0 기준)</small>
        <ol className="debug-rank">
          {ranked.map((r, i) => (
            <li key={i} className={r.score > 0 ? 'pos' : 'neg'}>
              {r.score >= 0 ? '+' : ''}{r.score.toFixed(1)} · {describeAction(s, r.action)}
            </li>
          ))}
        </ol>
      </div>
      <div className="chips">
        {(Object.keys(DEBUG_LABEL) as DebugCmd[]).map((c) => (
          <button key={c} onClick={() => setS(applyDebug(s, me, c))}>{DEBUG_LABEL[c]}</button>
        ))}
        <button disabled={s.winner !== null} onClick={() => onAiStep(aiNextAction(s, profile))}>AI가 내 대신 한 수</button>
        <button onClick={() => setShowJson(!showJson)}>상태 JSON</button>
        <button onClick={() => void navigator.clipboard?.writeText(JSON.stringify(s))}>JSON 복사</button>
      </div>
      {showJson && <pre className="debug-json">{JSON.stringify({ ...s, log: s.log.slice(-20) }, null, 1)}</pre>}
    </div>
  );
}
