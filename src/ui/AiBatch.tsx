// SPDX-License-Identifier: AGPL-3.0-or-later
// AI 해석 여러 장: 장마다 상태(대기·해석 중·완료·실패)를 한눈에 보여 주는 패널
import { useEffect, useRef, useState } from 'react';
import { runBatch } from '../forge/reinterpret';

export type JobStatus = 'wait' | 'run' | 'done' | 'fail' | 'skip';
export interface JobItem {
  id: string;
  name: string;
  thumb?: string;
}
export interface Job extends JobItem {
  status: JobStatus;
  error?: string;
  /** 해석 뒤 새 이름 */
  result?: string;
  ms?: number;
}
type Worker = (id: string, signal: AbortSignal) => Promise<string | void>;

export function useAiBatch(concurrency = 2) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [running, setRunning] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const stopRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const patch = (id: string, p: Partial<Job>) => setJobs((js) => js?.map((j) => (j.id === id ? { ...j, ...p } : j)) ?? js);

  const run = async (items: JobItem[], worker: Worker, keep: Job[] = []) => {
    if (!items.length) return;
    stopRef.current = false;
    abortRef.current = new AbortController();
    const signal = abortRef.current.signal;
    workerRef.current = worker;
    setJobs([...keep, ...items.map((i) => ({ ...i, status: 'wait' as const }))]);
    setStartedAt(Date.now());
    setRunning(true);
    await runBatch(
      items,
      async (it) => {
        const t0 = Date.now();
        patch(it.id, { status: 'run', error: undefined });
        try {
          if (signal.aborted) throw new DOMException('중단', 'AbortError');
          const r = await worker(it.id, signal);
          if (signal.aborted) throw new DOMException('중단', 'AbortError');
          patch(it.id, { status: 'done', result: r || undefined, ms: Date.now() - t0 });
        } catch (e) {
          if (signal.aborted) patch(it.id, { status: 'skip', error: undefined });
          else patch(it.id, { status: 'fail', error: (e as Error).message, ms: Date.now() - t0 });
        }
      },
      { concurrency, stopped: () => stopRef.current },
    );
    setJobs((js) => js?.map((j) => (j.status === 'wait' ? { ...j, status: 'skip' } : j)) ?? js);
    setRunning(false);
  };

  const retry = () => {
    if (!jobs || !workerRef.current) return;
    const again = jobs.filter((j) => j.status === 'fail' || j.status === 'skip');
    void run(again, workerRef.current, jobs.filter((j) => j.status === 'done'));
  };

  /** 즉시 중단: 진행 중인 요청도 취소하고, 남은 장은 '멈춤'으로 */
  const stop = () => {
    stopRef.current = true;
    abortRef.current?.abort();
  };
  return { jobs, running, startedAt, start: run, stop, stopping: () => stopRef.current, retry, clear: () => setJobs(null) };
}

const ICON: Record<JobStatus, string> = { wait: '⏳', run: '🔄', done: '✅', fail: '⚠️', skip: '⏸' };
const LABEL: Record<JobStatus, string> = { wait: '대기', run: '해석 중', done: '완료', fail: '실패', skip: '중단됨' };

export function AiBatchPanel({ batch, title = 'AI 해석' }: { batch: ReturnType<typeof useAiBatch>; title?: string }) {
  const { jobs, running, startedAt } = batch;
  const [open, setOpen] = useState(true);
  const [, tick] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  if (!jobs) return null;

  const count = (s: JobStatus) => jobs.filter((j) => j.status === s).length;
  const finished = count('done') + count('fail');
  const total = jobs.length;
  const elapsed = (Date.now() - startedAt) / 1000;
  const timed = jobs.filter((j) => j.ms !== undefined && j.status !== 'skip');
  const avg = timed.length ? timed.reduce((t, j) => t + j.ms!, 0) / timed.length / 1000 : 0;
  const left = count('wait') + count('run');
  const eta = running && avg ? Math.max(1, Math.round((left * avg) / 2)) : 0;
  const fmt = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}분 ${Math.round(s % 60)}초` : `${Math.round(s)}초`);
  const sel = picked ? jobs.find((j) => j.id === picked) : null;
  const fails = jobs.filter((j) => j.status === 'fail');

  return (
    <div className={`ai-batch ${open ? 'open' : ''}`}>
      <div className="ab-head" onClick={() => setOpen(!open)}>
        <b>
          🤖 {title} {finished}/{total}
        </b>
        <span className="ab-counts">
          {(['done', 'run', 'wait', 'fail', 'skip'] as JobStatus[]).map((s) =>
            count(s) ? (
              <span key={s} className={`ab-c ${s}`} title={LABEL[s]}>
                {ICON[s]}
                {count(s)}
              </span>
            ) : null,
          )}
        </span>
        <span className="muted small ab-time">{running ? (eta ? `약 ${fmt(eta)} 남음` : '시작 중…') : `끝 · ${fmt(elapsed)}`}</span>
        <span className="ab-toggle">{open ? '▾' : '▴'}</span>
      </div>
      <div className="ab-bar">
        <i className="done" style={{ width: `${(100 * count('done')) / total}%` }} />
        <i className="fail" style={{ width: `${(100 * count('fail')) / total}%` }} />
        <i className="run" style={{ width: `${(100 * count('run')) / total}%` }} />
      </div>
      {open && (
        <>
          <div className="ab-grid">
            {jobs.map((j) => (
              <button key={j.id} className={`ab-item ${j.status} ${picked === j.id ? 'picked' : ''}`} onClick={() => setPicked(picked === j.id ? null : j.id)} title={`${j.result ?? j.name}: ${LABEL[j.status]}${j.error ? ` — ${j.error}` : ''}`}>
                {j.thumb ? <img src={j.thumb} alt="" /> : <span className="ab-ph">{j.name.slice(0, 1)}</span>}
                <span className="ab-st">{ICON[j.status]}</span>
              </button>
            ))}
          </div>
          {sel && (
            <p className="small ab-detail">
              <b>{sel.result ?? sel.name}</b> · {LABEL[sel.status]}
              {sel.result && sel.result !== sel.name ? ` (전: ${sel.name})` : ''}
              {sel.ms !== undefined ? ` · ${(sel.ms / 1000).toFixed(1)}초` : ''}
              {sel.error && <span className="danger-text"> · {sel.error}</span>}
            </p>
          )}
          {!sel && fails.length > 0 && (
            <p className="small danger-text ab-detail">
              실패: {fails.slice(0, 3).map((f) => `${f.name}(${f.error})`).join(', ')}
              {fails.length > 3 ? ` 외 ${fails.length - 3}` : ''}
            </p>
          )}
          <div className="row tight">
            {running ? (
              <button onClick={batch.stop} disabled={batch.stopping()}>
                {batch.stopping() ? '중단하는 중…' : '⏹ 중단'}
              </button>
            ) : (
              <>
                {count('fail') + count('skip') > 0 && <button onClick={batch.retry}>🔁 남은 {count('fail') + count('skip')}장 다시</button>}
                <button onClick={batch.clear}>닫기</button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
