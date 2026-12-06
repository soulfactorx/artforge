// 토큰 사용량 집계: 일자별·시간별·용도별·모델별 + 최근 로그 + CSV
import { useMemo, useState } from 'react';
import { aggregate, clearUsage, dayKey, hourKey, PURPOSE_LABEL, usageCsv, useUsage, type UsageBucket, type UsageEntry } from '../store/usage';

type View = 'day' | 'hour' | 'purpose' | 'model' | 'log';
const VIEWS: [View, string][] = [
  ['day', '일자별'],
  ['hour', '시간별'],
  ['purpose', '용도별'],
  ['model', '모델별'],
  ['log', '로그'],
];
const fmt = (n: number) => n.toLocaleString();

function Table({ rows, label }: { rows: UsageBucket[]; label: string }) {
  if (!rows.length) return <p className="muted">기록이 없습니다.</p>;
  const total = rows.reduce((a, r) => ({ calls: a.calls + r.calls, input: a.input + r.input, output: a.output + r.output, failures: a.failures + r.failures }), { calls: 0, input: 0, output: 0, failures: 0 });
  return (
    <table className="kv usage-table">
      <thead>
        <tr><th>{label}</th><th>호출</th><th>입력 토큰</th><th>출력 토큰</th><th>합계</th><th>실패</th></tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <td>{r.key}</td><td>{fmt(r.calls)}</td><td>{fmt(r.input)}</td><td>{fmt(r.output)}</td><td><b>{fmt(r.input + r.output)}</b></td><td>{r.failures || ''}</td>
          </tr>
        ))}
        <tr className="total">
          <td>합계</td><td>{fmt(total.calls)}</td><td>{fmt(total.input)}</td><td>{fmt(total.output)}</td><td><b>{fmt(total.input + total.output)}</b></td><td>{total.failures || ''}</td>
        </tr>
      </tbody>
    </table>
  );
}

export function UsagePanel() {
  const { entries } = useUsage();
  const [view, setView] = useState<View>('day');
  const [day, setDay] = useState(() => dayKey(Date.now()));
  const [confirmClear, setConfirmClear] = useState(false);
  const days = useMemo(() => [...new Set(entries.map((e) => dayKey(e.ts)))].sort().reverse(), [entries]);

  const rows = useMemo(() => {
    const by = (f: (e: UsageEntry) => string, list = entries) => aggregate(list, f);
    if (view === 'day') return by((e) => dayKey(e.ts)).sort((a, b) => b.key.localeCompare(a.key));
    if (view === 'hour') return by((e) => hourKey(e.ts), entries.filter((e) => dayKey(e.ts) === day)).sort((a, b) => a.key.localeCompare(b.key));
    if (view === 'purpose') return by((e) => PURPOSE_LABEL[e.purpose] ?? e.purpose).sort((a, b) => b.input + b.output - (a.input + a.output));
    return by((e) => `${e.modelLabel} (${e.model})`).sort((a, b) => b.input + b.output - (a.input + a.output));
  }, [entries, view, day]);

  const download = () => {
    const blob = new Blob(['﻿' + usageCsv(entries)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `artforge-token-usage-${dayKey(Date.now())}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  return (
    <div className="box">
      <h3>토큰 사용량 <small>이 기기에서 부른 AI 모델 호출 {fmt(entries.length)}건(최근 5000건 보관)</small></h3>
      <div className="chips">
        {VIEWS.map(([v, l]) => (
          <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{l}</button>
        ))}
      </div>
      {view === 'hour' && (
        <label>
          날짜
          <select value={day} onChange={(e) => setDay(e.target.value)}>
            {(days.includes(day) ? days : [day, ...days]).map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>
      )}
      {view !== 'log' ? (
        <Table rows={rows} label={VIEWS.find((v) => v[0] === view)![1].replace('별', '')} />
      ) : entries.length === 0 ? (
        <p className="muted">기록이 없습니다.</p>
      ) : (
        <div className="usage-log">
          <table className="kv">
            <thead>
              <tr><th>시각</th><th>용도</th><th>모델</th><th>입력</th><th>출력</th><th>시간</th><th>결과</th></tr>
            </thead>
            <tbody>
              {[...entries].reverse().slice(0, 300).map((e, i) => (
                <tr key={i}>
                  <td>{new Date(e.ts).toLocaleString()}</td>
                  <td>{PURPOSE_LABEL[e.purpose]}</td>
                  <td>{e.modelLabel}</td>
                  <td>{e.unknown ? '?' : fmt(e.input)}</td>
                  <td>{e.unknown ? '?' : fmt(e.output)}</td>
                  <td>{(e.ms / 1000).toFixed(1)}초</td>
                  <td className={e.ok ? '' : 'error'} title={e.error}>{e.ok ? '성공' : `실패: ${e.error ?? ''}`.slice(0, 60)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">토큰 수는 각 서비스가 응답에 돌려준 값입니다. 요금은 서비스·모델마다 달라 계산하지 않았어요. 정확한 청구액은 각 서비스의 사용량 화면에서 확인하세요.</p>
      <div className="row">
        <button onClick={download} disabled={!entries.length}>CSV로 내려받기</button>
        {confirmClear ? (
          <>
            <button className="danger" onClick={() => { clearUsage(); setConfirmClear(false); }}>정말 모두 지우기</button>
            <button onClick={() => setConfirmClear(false)}>취소</button>
          </>
        ) : (
          <button onClick={() => setConfirmClear(true)} disabled={!entries.length}>기록 지우기</button>
        )}
      </div>
    </div>
  );
}
