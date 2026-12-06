import { useRef, useState } from 'react';
import { traitsFromFormula } from '../analysis/formula';
import { DEFAULT_CROP, loadImageFile, type Crop, type LoadedImage } from '../analysis/load';
import { CropEditor } from './CropEditor';
import { checkBudget } from '../engine/budget';
import { designCard, newId, type CardTraits, type DesignOptions } from '../engine/designer';
import { CATEGORY_LABEL, ELEMENT_LABEL, KEYWORD_LABEL, RARITY_LABEL } from '../engine/labels';
import { CATEGORIES, type Card, type Keyword } from '../engine/types';
import { actions, useApp } from '../store/store';
import { analyzeWithVision } from '../vision/providers';
import { traitsFromVision } from '../vision/merge';
import { CardView } from './CardView';
import type { Page } from './App';

type Mode = 'formula' | 'vision';

interface Item {
  key: string;
  fileName: string;
  status: 'analyzing' | 'ready' | 'error' | 'saved';
  error?: string;
  loaded?: LoadedImage;
  traits?: CardTraits;
  notes?: string[];
  names?: string[];
  opts: DesignOptions;
  card?: Card;
  privateOnly?: boolean;
  modelName?: string;
  mode: Mode;
  crop: Crop;
}

const MAX_BATCH = 10;

function buildCard(item: Item): Card | undefined {
  if (!item.traits || !item.loaded) return undefined;
  const base: Partial<Card> = {
    id: item.card?.id ?? newId('card'),
    source: 'image',
    image: { thumb: item.loaded.thumb, hash: item.loaded.hash },
    createdAt: item.card?.createdAt,
    origin: {
      mode: item.mode,
      modelName: item.modelName,
      notes: item.notes ?? [],
      aggression: item.traits.aggression,
      baseCost: 0,
      keywordCandidates: [],
    },
  };
  const card = designCard(item.traits, item.opts, base);
  card.privateOnly = item.privateOnly;
  return card;
}

export function ForgePage({ go }: { go: (p: Page) => void }) {
  const app = useApp();
  const activeModel = app.models.find((m) => m.id === app.activeModelId) ?? null;
  const [mode, setMode] = useState<Mode>(activeModel ? 'vision' : 'formula');
  const [items, setItems] = useState<Item[]>([]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const patch = (key: string, p: Partial<Item>) =>
    setItems((list) =>
      list.map((it) => {
        if (it.key !== key) return it;
        const next = { ...it, ...p };
        if (p.traits || p.opts || p.loaded) next.card = buildCard(next);
        return next;
      }),
    );

  async function handleFiles(files: FileList | File[]) {
    const list = [...files].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name)).slice(0, MAX_BATCH);
    const useVision = mode === 'vision' && activeModel;
    const fresh: Item[] = list.map((f) => ({ key: newId('up'), fileName: f.name, status: 'analyzing', opts: {}, mode: useVision ? 'vision' : 'formula', crop: DEFAULT_CROP }));
    setItems((cur) => [...fresh, ...cur]);
    if (fresh[0]) setOpenKey(fresh[0].key);
    await Promise.all(
      list.map(async (file, i) => {
        const key = fresh[i].key;
        try {
          const loaded = await loadImageFile(file);
          const formula = traitsFromFormula(loaded.features, loaded.meta, loaded.hash);
          let traits = formula.traits;
          let notes = formula.notes;
          let names: string[] | undefined;
          let privateOnly = false;
          let modelName: string | undefined;
          if (useVision) {
            try {
              const v = await analyzeWithVision(activeModel, loaded.visionImage);
              const merged = traitsFromVision(formula.traits, v);
              traits = merged.traits;
              notes = [...merged.notes, '— 공식 모드 참고값 —', ...formula.notes];
              names = v.names;
              privateOnly = v.private_only;
              modelName = `${activeModel.label} (${activeModel.model})`;
            } catch (e) {
              notes = [`AI 분석 실패로 공식 모드로 만들었습니다: ${(e as Error).message}`, ...formula.notes];
            }
          }
          setItems((cur) =>
            cur.map((it) => {
              if (it.key !== key) return it;
              const next: Item = { ...it, status: 'ready', loaded, traits, notes, names, privateOnly, modelName, mode: modelName ? 'vision' : 'formula' };
              next.card = buildCard(next);
              return next;
            }),
          );
        } catch (e) {
          patch(key, { status: 'error', error: (e as Error).message });
        }
      }),
    );
  }

  function save(item: Item) {
    if (!item.card) return;
    actions.saveCard(item.card);
    patch(item.key, { status: 'saved' });
  }

  const open = items.find((i) => i.key === openKey) ?? null;

  return (
    <div className="page">
      <h2>카드 만들기</h2>
      <div className="mode-switch">
        <button className={mode === 'formula' ? 'on' : ''} onClick={() => setMode('formula')}>
          공식 모드 <small>AI 없음 · 픽셀 + 메타정보</small>
        </button>
        <button className={mode === 'vision' ? 'on' : ''} onClick={() => setMode('vision')}>
          AI 비전 모드 <small>{activeModel ? `${activeModel.label}` : '등록된 모델 없음'}</small>
        </button>
      </div>
      {mode === 'vision' && !activeModel && (
        <p className="notice">
          AI 비전 모드를 쓰려면 먼저 모델을 등록해 주세요. <button className="link" onClick={() => go('models')}>AI 모델 등록하기</button>
        </p>
      )}
      <div
        className={`dropzone ${drag ? 'drag' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
      >
        <div className="dropzone-icon">🖼️</div>
        <div>사진이나 그림을 끌어다 놓거나 눌러서 고르세요 (한 번에 최대 {MAX_BATCH}장, 장당 10MB)</div>
        <small>JPG · PNG · WebP (HEIC는 Safari에서만). 같은 사진은 언제나 같은 카드가 됩니다. 위치(GPS) 좌표는 저장하지 않습니다.</small>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,.heic,.heif"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {items.length > 0 && (
        <div className="forge-strip">
          {items.map((it) => (
            <div key={it.key} className={`forge-thumb ${openKey === it.key ? 'on' : ''}`} onClick={() => setOpenKey(it.key)}>
              {it.card ? <CardView card={it.card} size="sm" /> : <div className="forge-wait">{it.status === 'error' ? '⚠️' : '분석 중…'}</div>}
              <div className="forge-status">{{ analyzing: '분석 중', ready: '미리보기', error: '실패', saved: '저장됨 ✓' }[it.status]}</div>
            </div>
          ))}
          {items.some((i) => i.status === 'ready') && (
            <button className="primary" onClick={() => items.filter((i) => i.status === 'ready').forEach(save)}>
              모두 저장
            </button>
          )}
        </div>
      )}

      {open && open.status === 'error' && <p className="error">{open.fileName}: {open.error}</p>}
      {open && open.card && open.traits && <Editor item={open} patch={(p) => patch(open.key, p)} onSave={() => save(open)} />}
    </div>
  );
}

function Editor({ item, patch, onSave }: { item: Item; patch: (p: Partial<Item>) => void; onSave: () => void }) {
  const card = item.card!;
  const traits = item.traits!;
  const baseCost = card.origin?.baseCost ?? card.cost;
  const check = checkBudget(card);
  const candidates = card.origin?.keywordCandidates ?? [];
  const slots = card.rarity === 'common' || card.rarity === 'rare' ? 1 : 2;
  const meta = item.loaded!.meta;
  const f = item.loaded!.features;

  const setOpts = (o: Partial<DesignOptions>) => patch({ opts: { ...item.opts, ...o } });
  const setTraits = (t: Partial<CardTraits>) => patch({ traits: { ...traits, ...t } });

  const toggleKw = (k: Keyword) => {
    const cur = item.opts.keywords ?? card.keywords;
    const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k].slice(-slots);
    setOpts({ keywords: next });
  };

  return (
    <div className="forge-editor">
      <div className="forge-preview">
        <CardView card={card} size="lg" />
        <CropEditor
          src={item.loaded!.sourceUrl}
          width={item.loaded!.sourceWidth}
          height={item.loaded!.sourceHeight}
          value={item.crop}
          onChange={(crop, thumb) => patch({ crop, loaded: { ...item.loaded!, thumb } })}
        />
        <div className={`budget ${check.ok ? 'ok' : 'bad'}`}>
          예산 {check.spent.toFixed(1)} / {check.budget} {check.ok ? '✓' : check.problems.join(', ')}
        </div>
        <button className="primary" disabled={item.status === 'saved'} onClick={onSave}>
          {item.status === 'saved' ? '컬렉션에 저장됨' : '컬렉션에 저장'}
        </button>
      </div>
      <div className="forge-form">
        <label>
          이름 <small>(20자)</small>
          <input value={traits.name} maxLength={20} onChange={(e) => setTraits({ name: e.target.value })} />
        </label>
        {item.names && item.names.length > 1 && (
          <div className="chips">
            {item.names.map((n) => (
              <button key={n} className={n === traits.name ? 'on' : ''} onClick={() => setTraits({ name: n })}>
                {n}
              </button>
            ))}
          </div>
        )}
        <label>
          플레이버
          <input value={traits.flavor} maxLength={60} onChange={(e) => setTraits({ flavor: e.target.value })} />
        </label>
        <label>
          카테고리 <small>(바꾸면 그 카테고리 예산으로 다시 계산)</small>
          <select value={traits.category} onChange={(e) => patch({ traits: { ...traits, category: e.target.value as CardTraits['category'] }, opts: { ...item.opts, keywords: undefined, cost: undefined } })}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </label>
        <label>
          코스트 {card.cost} <small>(원래 {baseCost}, ±2까지)</small>
          <input
            type="range"
            min={Math.max(traits.category === 'spell' ? 1 : 0, baseCost - 2)}
            max={Math.min(10, baseCost + 2)}
            value={card.cost}
            onChange={(e) => setOpts({ cost: Number(e.target.value) })}
          />
        </label>
        {card.category !== 'spell' && (
          <label>
            공격 ↔ 체력 배분 <small>{card.attack} / {card.health}</small>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round((item.opts.aggression ?? traits.aggression) * 100)}
              onChange={(e) => setOpts({ aggression: Number(e.target.value) / 100 })}
            />
          </label>
        )}
        {card.category !== 'spell' && candidates.length > 0 && (
          <div>
            키워드 <small>(후보 중 최대 {slots}개, {RARITY_LABEL[card.rarity]})</small>
            <div className="chips">
              {candidates.map((k) => (
                <button key={k} className={card.keywords.includes(k) ? 'on' : ''} onClick={() => toggleKw(k)}>
                  {KEYWORD_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
        )}
        <details open>
          <summary>왜 이런 카드가 되었나요? ({item.mode === 'vision' ? `AI: ${item.modelName}` : '공식 모드'})</summary>
          <ul className="notes">
            {(item.notes ?? []).map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </details>
        <details>
          <summary>분석 원자료</summary>
          <table className="kv">
            <tbody>
              <tr><th>파일</th><td>{meta.fileName} · {(meta.fileSize / 1024).toFixed(0)}KB · {meta.mimeType}</td></tr>
              <tr><th>해상도</th><td>{meta.width}×{meta.height} ({((meta.width * meta.height) / 1e6).toFixed(1)}MP)</td></tr>
              <tr><th>파일 날짜</th><td>{new Date(meta.lastModified).toLocaleString()}</td></tr>
              {meta.exif ? (
                <>
                  <tr><th>카메라</th><td>{[meta.exif.make, meta.exif.model].filter(Boolean).join(' ') || '-'} {meta.exif.lens ? `· ${meta.exif.lens}` : ''}</td></tr>
                  <tr><th>촬영</th><td>{meta.exif.dateTaken ? new Date(meta.exif.dateTaken).toLocaleString() : '-'}</td></tr>
                  <tr><th>노출</th><td>
                    {meta.exif.exposureTime ? `1/${Math.round(1 / meta.exif.exposureTime)}s ` : ''}
                    {meta.exif.fNumber ? `f/${meta.exif.fNumber} ` : ''}
                    {meta.exif.iso ? `ISO ${meta.exif.iso} ` : ''}
                    {meta.exif.focalLength ? `${meta.exif.focalLength}mm ` : ''}
                    {meta.exif.flashFired ? '플래시' : ''}
                  </td></tr>
                  <tr><th>GPS</th><td>{meta.exif.hasGps ? '있음 (좌표는 저장하지 않음)' : '없음'}</td></tr>
                </>
              ) : (
                <tr><th>EXIF</th><td>없음</td></tr>
              )}
              <tr><th>밝기 · 대비</th><td>{(f.brightness * 100).toFixed(0)}% · {(f.contrast * 100).toFixed(0)}%</td></tr>
              <tr><th>채도 · 다채로움</th><td>{(f.saturation * 100).toFixed(0)}% · {(f.colorfulness * 100).toFixed(0)}%</td></tr>
              <tr><th>날카로움 · 집중</th><td>{(f.edgeDensity * 100).toFixed(0)}% · {(f.centerFocus * 100).toFixed(0)}%</td></tr>
              <tr><th>복잡도 · 따뜻함</th><td>{(f.entropy * 100).toFixed(0)}% · {(f.warmth * 100).toFixed(0)}</td></tr>
              <tr><th>주요 색</th><td>{f.palette.map((p) => <span key={p.hex} className="swatch" style={{ background: p.hex }} title={`${p.hex} ${(p.share * 100).toFixed(0)}%`} />)}</td></tr>
              <tr><th>지각 해시</th><td><code>{item.loaded!.hash}</code></td></tr>
              <tr><th>속성</th><td>{ELEMENT_LABEL[card.element]}</td></tr>
            </tbody>
          </table>
        </details>
      </div>
    </div>
  );
}
