// 이미 만든 카드 고치기. 능력치는 저장해 둔 공식 입력값으로 다시 계산하므로 예산 공식을 벗어나지 않습니다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_CROP, loadImageFile, type Crop } from '../analysis/load';
import { checkBudget } from '../engine/budget';
import { designCard, type CardTraits, type DesignOptions } from '../engine/designer';
import type { Card } from '../engine/types';
import { actions, getCardSource, saveCardSource } from '../store/store';
import { CardTuner } from './CardTuner';
import { CardView } from './CardView';
import { CropEditor } from './CropEditor';

interface Source {
  url: string;
  width: number;
  height: number;
  /** 새로 고른 그림이면 저장할 원본 */
  blob?: Blob;
  /** 원본이 없어 카드 썸네일로 대신 자르는 경우 */
  fromThumb?: boolean;
}

function sizeOf(url: string): Promise<{ width: number; height: number }> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = fail;
    img.src = url;
  });
}

export function CardEditor({ card: original, onDone }: { card: Card; onDone: (saved?: Card) => void }) {
  const stored = original.origin?.traits;
  const [traits, setTraits] = useState<CardTraits | null>(stored ?? null);
  const [opts, setOpts] = useState<DesignOptions>(original.origin?.opts ?? {});
  const [name, setName] = useState(original.name);
  const [flavor, setFlavor] = useState(original.flavor);
  const [thumb, setThumb] = useState(original.image?.thumb);
  const [crop, setCrop] = useState<Crop>(original.image?.crop ?? DEFAULT_CROP);
  const [source, setSource] = useState<Source | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // 다시 자르기용 원본: 저장된 원본 → 없으면(0.4 이전 카드) 카드 그림 자체
  useEffect(() => {
    let url: string | undefined;
    let cancelled = false;
    void (async () => {
      const src = await getCardSource(original.id).catch(() => undefined);
      if (cancelled) return;
      if (src) {
        url = URL.createObjectURL(src.blob);
        setSource({ url, width: src.width, height: src.height });
      } else if (original.image) {
        const s = await sizeOf(original.image.thumb);
        if (!cancelled) {
          setSource({ url: original.image.thumb, ...s, fromThumb: true });
          setCrop(DEFAULT_CROP);
        }
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [original.id]);

  const card: Card = useMemo(() => {
    const image = original.image ? { ...original.image, thumb: thumb ?? original.image.thumb, crop } : undefined;
    if (!traits) return { ...original, name: name.trim() || original.name, flavor, image };
    const c = designCard(traits, opts, {
      id: original.id,
      source: original.source,
      image,
      emoji: original.emoji,
      createdAt: original.createdAt,
      origin: { ...original.origin!, traits, opts },
    });
    c.privateOnly = original.privateOnly;
    if (original.privacy) c.privacy = original.privacy;
    return c;
  }, [traits, opts, name, flavor, thumb, crop, original]);

  const check = checkBudget(card);

  async function replaceImage(file: File) {
    setError('');
    setBusy(true);
    try {
      const l = await loadImageFile(file);
      setSource({ url: l.sourceUrl, width: l.sourceWidth, height: l.sourceHeight, blob: l.sourceBlob });
      setCrop(DEFAULT_CROP);
      setThumb(l.thumb);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function save() {
    actions.saveCard(card);
    if (source?.blob) void saveCardSource(card.id, { blob: source.blob, width: source.width, height: source.height });
    onDone(card);
  }

  return (
    <div className="modal-body card-editor">
      <div className="forge-preview">
        <CardView card={card} size="lg" />
        {source && (
          <CropEditor
            key={source.url}
            src={source.url}
            width={source.width}
            height={source.height}
            value={crop}
            onChange={(c, t) => {
              setCrop(c);
              setThumb(t);
            }}
          />
        )}
        {source?.fromThumb && <small className="muted">예전 카드라 원본 사진이 없어 카드 그림으로 자릅니다. 선명하게 하려면 그림을 다시 골라 주세요.</small>}
        <button disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? '불러오는 중…' : '🖼️ 그림 바꾸기 (능력치는 그대로)'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*,.heic,.heif"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void replaceImage(f);
            e.target.value = '';
          }}
        />
        {error && <div className="error">{error}</div>}
      </div>
      <div className="modal-side">
        <h3>카드 고치기</h3>
        {traits ? (
          <CardTuner
            card={card}
            traits={traits}
            opts={opts}
            onChange={(p) => {
              if (p.traits) setTraits(p.traits);
              if (p.opts) setOpts(p.opts);
            }}
          />
        ) : (
          <>
            <p className="muted small">v0.5 이전에 만든 카드는 공식 입력값이 저장되어 있지 않아 이름·플레이버·그림만 고칠 수 있습니다.</p>
            <label>
              이름 <small>(20자)</small>
              <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              플레이버
              <input value={flavor} maxLength={60} onChange={(e) => setFlavor(e.target.value)} />
            </label>
          </>
        )}
        <div className={`budget ${check.ok ? 'ok' : 'bad'}`}>
          예산 {check.spent.toFixed(1)} / {check.budget} {check.ok ? '✓' : check.problems.join(', ')}
        </div>
        <p className="muted small">능력치는 직접 적지 않고 같은 예산 공식으로 다시 계산합니다. 이 카드를 넣은 덱에도 바로 반영됩니다.</p>
        <div className="row">
          <button className="primary" disabled={!check.ok || busy} onClick={save}>
            저장
          </button>
          <button onClick={() => onDone()}>취소</button>
        </div>
      </div>
    </div>
  );
}
