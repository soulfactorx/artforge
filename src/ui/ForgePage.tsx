// SPDX-License-Identifier: AGPL-3.0-or-later
// 사진 → 캐릭터 만들기. 기본은 AI 없는 공식, 등록한 비전 모델이 있으면 AI 해석을 섞을 수 있어요.
import { useRef, useState } from 'react';
import { loadImageFile, type LoadedImage } from '../analysis/load';
import { heroFromPhoto } from '../forge/fromPhoto';
import { heroFromVision } from '../forge/fromVision';
import type { Hero } from '../game/types';
import { actions, useApp } from '../store/store';
import { analyzeWithVision } from '../vision/providers';
import { HeroCard } from './HeroCard';
import { StatShape } from './HeroDetail';

interface Draft {
  key: string;
  img: LoadedImage;
  hero: Hero;
  status: 'ready' | 'ai' | 'error';
  error?: string;
  aiUsed?: boolean;
}

export function ForgePage({ onDone }: { onDone: () => void }) {
  const app = useApp();
  const model = app.models.find((m) => m.id === app.activeModelId) ?? null;
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const patch = (key: string, p: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...p } : d)));

  const runAi = async (d: Draft) => {
    if (!model) return;
    patch(d.key, { status: 'ai', error: undefined });
    try {
      const v = await analyzeWithVision(model, d.img.visionImage);
      const base = heroFromPhoto({ features: d.img.features, meta: d.img.meta, hash: d.img.hash, thumb: d.img.thumb });
      patch(d.key, { hero: { ...heroFromVision(base, d.img.features, d.img.hash, v, model.label), id: d.hero.id }, status: 'ready', aiUsed: true });
    } catch (e) {
      patch(d.key, { status: 'error', error: (e as Error).message });
    }
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setMsg('');
    const made: Draft[] = [];
    for (const f of Array.from(files).slice(0, 20)) {
      try {
        const img = await loadImageFile(f);
        const hero = heroFromPhoto({ features: img.features, meta: img.meta, hash: img.hash, thumb: img.thumb });
        made.push({ key: hero.id, img, hero, status: 'ready' });
      } catch (e) {
        setMsg((m) => `${m}${(e as Error).message}\n`);
      }
    }
    setDrafts((ds) => [...made, ...ds]);
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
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
        <button className="primary big" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? '분석 중…' : '📷 사진 고르기'}
        </button>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => void onFiles(e.target.files)} />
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
      {msg && <pre className="msg">{msg}</pre>}
      <div className="drafts">
        {drafts.map((d) => (
          <div key={d.key} className="draft">
            <HeroCard hero={d.hero} size="md" />
            <div className="draft-info">
              <input value={d.hero.name} maxLength={14} onChange={(e) => patch(d.key, { hero: { ...d.hero, name: e.target.value } })} />
              <StatShape hero={d.hero} />
              <ul className="small muted">
                {(d.hero.notes ?? []).map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
              {d.error && <p className="small danger-text">AI 해석 실패: {d.error}</p>}
              <div className="row">
                {model && (
                  <button disabled={d.status === 'ai'} onClick={() => void runAi(d)}>
                    {d.status === 'ai' ? 'AI 해석 중…' : d.aiUsed ? 'AI로 다시 해석' : '🤖 AI로 해석'}
                  </button>
                )}
                <button onClick={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))}>빼기</button>
              </div>
            </div>
          </div>
        ))}
      </div>
      {drafts.length > 0 && (
        <div className="row sticky">
          <button className="primary" disabled={drafts.some((d) => d.status === 'ai')} onClick={save}>
            {drafts.length}명 저장
          </button>
          <button onClick={() => setDrafts([])}>모두 취소</button>
        </div>
      )}
    </div>
  );
}
