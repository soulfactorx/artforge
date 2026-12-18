// SPDX-License-Identifier: AGPL-3.0-or-later
// 사진 → 캐릭터 만들기. 기본은 AI 없는 공식, 등록한 비전 모델이 있으면 AI 해석을 섞을 수 있어요.
import { useEffect, useRef, useState } from 'react';
import { loadImageFile, MAX_FILE_BYTES, type LoadedImage } from '../analysis/load';
import { heroFromPhoto } from '../forge/fromPhoto';
import { heroFromVision } from '../forge/fromVision';
import type { Hero } from '../game/types';
import { actions, useApp } from '../store/store';
import { analyzeWithVision } from '../vision/providers';
import { AiBatchPanel, useAiBatch } from './AiBatch';
import { removeAi } from '../forge/reinterpret';
import { HeroCard } from './HeroCard';
import { closestPhoto, DUP_SAME } from '../forge/dupes';
import { StatShape } from './HeroDetail';

interface Draft {
  key: string;
  img: LoadedImage;
  hero: Hero;
  status: 'ready' | 'ai' | 'error';
  error?: string;
  aiUsed?: boolean;
  /** 이미 있는 카드(또는 앞서 고른 사진)와 같은 사진 */
  dupOf?: string;
}

interface Picked {
  key: string;
  file: File;
  url: string;
}

const fileKey = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;

export function ForgePage({ onDone }: { onDone: () => void }) {
  const app = useApp();
  const model = app.models.find((m) => m.id === app.activeModelId) ?? null;
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const stopRef = useRef(false);
  const busy = progress !== null;

  // 미리보기 주소 정리
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  useEffect(() => () => pickedRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const patch = (key: string, p: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...p } : d)));

  /** 한 장 AI 해석. 실패하면 카드에 표시하고 오류를 다시 던져요(여러 장 패널이 셀 수 있게) */
  const aiOne = async (d: Draft, signal?: AbortSignal): Promise<string> => {
    if (!model) throw new Error('AI 모델이 없어요');
    patch(d.key, { status: 'ai', error: undefined });
    try {
      const v = await analyzeWithVision(model, d.img.visionImage, signal);
      const base = heroFromPhoto({ features: d.img.features, meta: d.img.meta, hash: d.img.hash, thumb: d.img.thumb });
      const hero = { ...heroFromVision(base, d.img.features, d.img.hash, v, model.label), id: d.hero.id };
      patch(d.key, { hero, status: 'ready', aiUsed: true });
      return hero.name;
    } catch (e) {
      if (signal?.aborted) patch(d.key, { status: 'ready' });
      else patch(d.key, { status: 'error', error: (e as Error).message });
      throw e;
    }
  };
  const runAi = (d: Draft) => aiOne(d).catch(() => undefined);

  // AI 해석 여러 장: 2장씩 동시에
  const batch = useAiBatch(2);
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const aiTodo = drafts.filter((d) => !d.aiUsed && d.status !== 'ai');
  const runAiAll = () => {
    if (!model || !aiTodo.length) return;
    void batch.start(
      aiTodo.map((d) => ({ id: d.key, name: d.hero.name, thumb: d.img.thumb })),
      async (id, signal) => {
        const d = draftsRef.current.find((x) => x.key === id);
        if (!d) throw new Error('목록에서 빠졌어요');
        return aiOne(d, signal);
      },
    );
  };

  // 1) 사진 고르기: 바로 만들지 않고 확인 목록에 담아요
  const onFiles = (files: FileList | null) => {
    if (!files?.length) return;
    // FileList는 input을 비우면 같이 비워지므로 먼저 배열로 복사
    const chosen = Array.from(files);
    setMsg('');
    setPicked((cur) => {
      const have = new Set(cur.map((p) => p.key));
      const add: Picked[] = [];
      for (const f of chosen) {
        const key = fileKey(f);
        if (have.has(key)) continue;
        have.add(key);
        add.push({ key, file: f, url: URL.createObjectURL(f) });
      }
      return [...cur, ...add];
    });
    if (fileRef.current) fileRef.current.value = '';
  };

  const unpick = (key: string) =>
    setPicked((cur) => {
      const p = cur.find((x) => x.key === key);
      if (p) URL.revokeObjectURL(p.url);
      return cur.filter((x) => x.key !== key);
    });
  const clearPicked = () =>
    setPicked((cur) => {
      cur.forEach((p) => URL.revokeObjectURL(p.url));
      return [];
    });

  // 2) 확인 후 전부 분석해서 캐릭터 초안으로
  const build = async () => {
    const list = picked.filter((p) => p.file.size <= MAX_FILE_BYTES);
    const tooBig = picked.length - list.length;
    if (!list.length) return;
    stopRef.current = false;
    setProgress({ done: 0, total: list.length });
    const errors: string[] = [];
    let made = 0;
    let dups = 0;
    const made_: Draft[] = [];
    let batch: Draft[] = [];
    const flush = () => {
      const b = batch;
      batch = [];
      if (b.length) setDrafts((ds) => [...ds, ...b]);
    };
    for (let i = 0; i < list.length; i++) {
      if (stopRef.current) break;
      try {
        const img = await loadImageFile(list[i].file);
        const hero = heroFromPhoto({ features: img.features, meta: img.meta, hash: img.hash, thumb: img.thumb });
        const known = [...app.heroes, ...draftsRef.current.map((d) => d.hero), ...made_.map((d) => d.hero)];
        const dup = closestPhoto(img.hash, known, DUP_SAME);
        const d: Draft = { key: `${hero.id}_${list[i].key}`, img, hero, status: 'ready', dupOf: dup ? dup.hero.name : undefined };
        batch.push(d);
        made_.push(d);
        if (dup) dups++;
        made++;
      } catch (e) {
        errors.push((e as Error).message);
      }
      if (batch.length >= 8) flush();
      setProgress({ done: i + 1, total: list.length });
    }
    flush();
    const stopped = stopRef.current;
    clearPicked();
    setProgress(null);
    const lines = [`${made}명을 만들었어요.${stopped ? ' (중간에 멈춤)' : ''}`];
    if (dups) lines.push(`${dups}장은 이미 있는 사진과 같아요. 카드에 ⚠ 표시가 있어요.`);
    if (tooBig) lines.push(`10MB를 넘는 사진 ${tooBig}장은 뺐어요.`);
    if (errors.length) lines.push(`${errors.length}장은 열 수 없었어요:`, ...errors.slice(0, 10), ...(errors.length > 10 ? [`…외 ${errors.length - 10}장`] : []));
    setMsg(lines.join('\n'));
  };

  const save = () => {
    const ok = drafts.filter((d) => d.status !== 'ai').map((d) => d.hero);
    actions.addHeroes(ok);
    setDrafts([]);
    setMsg(`${ok.length}명을 저장했어요. 캐릭터 화면에서 팀에 넣을 수 있어요.`);
    onDone();
  };

  return (
    <div className="page">
      <h2>사진으로 캐릭터 만들기</h2>
      <p className="muted">
        사진의 색, 밝기, 구도를 읽어 속성, 역할, 스탯 모양을 정해요. 모든 캐릭터는 같은 예산(9포인트)을 받아서, 어떤 사진이든 강약은 같고 개성만 달라요. 같은 날 찍은 사진끼리는 인연 태그가 생겨요.
      </p>
      <div className="row">
        {picked.length === 0 && !busy && (
          <button className="primary big" onClick={() => fileRef.current?.click()}>
            📷 사진 고르기
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
      </div>
      <p className="muted small">
        {model ? (
          <>
            AI 모델 <b>{model.label}</b>을(를) 쓸 수 있어요. 카드마다 "AI로 해석"을 누르면 모델의 해석을 섞어요.
          </>
        ) : (
          <>AI 없이 공식으로 만들어요. 설정에서 비전 모델을 등록하면 AI 해석도 쓸 수 있어요.</>
        )}{' '}
        사진은 이 기기에만 저장돼요.
      </p>
      {picked.length > 0 && !busy && (
        <div className="picked panel">
          <div className="row between">
            <b>고른 사진 {picked.length}장</b>
            <span className="muted small">누르면 빠져요</span>
          </div>
          <div className="picked-grid">
            {picked.map((p) => {
              const big = p.file.size > MAX_FILE_BYTES;
              return (
                <button key={p.key} className={`picked-item ${big ? 'bad' : ''}`} onClick={() => unpick(p.key)} title={`${p.file.name} (누르면 빠져요)`}>
                  <img src={p.url} alt={p.file.name} loading="lazy" />
                  <span className="picked-x">✕</span>
                  {big && <span className="picked-warn">10MB 초과</span>}
                </button>
              );
            })}
          </div>
          <div className="row sticky nowrap">
            <button className="primary grow" onClick={() => void build()} disabled={!picked.some((p) => p.file.size <= MAX_FILE_BYTES)}>
              {picked.filter((p) => p.file.size <= MAX_FILE_BYTES).length}장 만들기
            </button>
            <button onClick={() => fileRef.current?.click()}>＋ 더 고르기</button>
            <button onClick={clearPicked}>취소</button>
          </div>
        </div>
      )}
      {progress && (
        <div className="panel forge-progress">
          <div className="row between">
            <b>
              분석 중 {progress.done}/{progress.total}
            </b>
            <button onClick={() => (stopRef.current = true)}>멈추기</button>
          </div>
          <div className="hpbar big">
            <i style={{ width: `${(100 * progress.done) / progress.total}%` }} />
          </div>
        </div>
      )}
      {msg && <pre className="msg">{msg}</pre>}
      <div className="drafts">
        {drafts.map((d) => (
          <div key={d.key} className="draft">
            <HeroCard hero={d.hero} size="md" showAi />
            <div className="draft-info">
              <input value={d.hero.name} maxLength={14} onChange={(e) => patch(d.key, { hero: { ...d.hero, name: e.target.value } })} />
              <StatShape hero={d.hero} />
              <ul className="small muted">
                {(d.hero.notes ?? []).map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
              {d.dupOf && <p className="draft-dup">⚠ 이미 있는 사진: {d.dupOf}</p>}
              {d.error && <p className="small danger-text">AI 해석 실패: {d.error}</p>}
              <div className="row">
                {model && (
                  <button disabled={d.status === 'ai'} onClick={() => void runAi(d)}>
                    {d.status === 'ai' ? 'AI 해석 중…' : d.aiUsed ? 'AI로 다시 해석' : '🤖 AI로 해석'}
                  </button>
                )}
                {d.aiUsed && (
                  <button disabled={d.status === 'ai'} onClick={() => void removeAi(d.hero).then((h) => patch(d.key, { hero: h, aiUsed: false }))}>
                    📐 AI 지우기
                  </button>
                )}
                <button onClick={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))}>빼기</button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <AiBatchPanel batch={batch} />
      {drafts.length > 0 && !busy && picked.length === 0 && (
        <div className="row sticky">
          {drafts.some((d) => d.dupOf) && <button onClick={() => setDrafts((ds) => ds.filter((d) => !d.dupOf))}>⚠ 중복 {drafts.filter((d) => d.dupOf).length}장 빼기</button>}
          {model && !batch.running && aiTodo.length > 0 && <button onClick={runAiAll}>🤖 모두 AI 해석 ({aiTodo.length})</button>}
          <button className="primary" disabled={drafts.some((d) => d.status === 'ai')} onClick={save}>
            {drafts.length}명 저장
          </button>
          <button onClick={() => fileRef.current?.click()}>사진 더 고르기</button>
          <button onClick={() => setDrafts([])}>모두 취소</button>
        </div>
      )}
    </div>
  );
}
