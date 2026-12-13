import { useEffect, useMemo, useRef, useState } from 'react';
import { useBack } from './back';
import { CLEAN_LABEL, suggestCleanup, type CleanHit } from '../analysis/cleanup';
import { traitsFromFormula } from '../analysis/formula';
import { DEFAULT_CROP, loadImageFile, type Crop, type LoadedImage } from '../analysis/load';
import { CropEditor } from './CropEditor';
import { checkBudget } from '../engine/budget';
import { designCard, newId, type CardTraits, type DesignOptions } from '../engine/designer';
import { ELEMENT_LABEL } from '../engine/labels';
import type { Card } from '../engine/types';
import { actions, saveCardSource, useApp } from '../store/store';
import { analyzeWithVision } from '../vision/providers';
import { traitsFromVision } from '../vision/merge';
import { CardView } from './CardView';
import { CardTuner } from './CardTuner';
import { PrivacyBox } from './PrivacyBox';
import { privacyFromVision, type CardPrivacy } from '../engine/privacy';
import type { Page } from './App';
import { albumDeck } from '../engine/deck';
import { CORE_RULES } from '../data/presets';
import { CORE_SAMPLE_CARDS, STARTER_DECKS } from '../data/coreSamples';
import { isUnit } from '../engine/budget';
import { allLeaders } from './lookup';
import { useSettings } from '../store/settings';
import { playSound } from '../fx/sound';

type Mode = 'formula' | 'vision';

interface Item {
  key: string;
  fileName: string;
  status: 'queued' | 'analyzing' | 'ready' | 'error' | 'saved';
  /** 다시 분석(되살리기)용 원본 파일. 저장하지 않고 이 화면에서만 씁니다 */
  file?: File;
  error?: string;
  loaded?: LoadedImage;
  traits?: CardTraits;
  notes?: string[];
  names?: string[];
  opts: DesignOptions;
  card?: Card;
  privateOnly?: boolean;
  privacy?: CardPrivacy;
  modelName?: string;
  mode: Mode;
  crop: Crop;
}

const MAX_BATCH = 100;
const CONCURRENCY = 4;
const STATUS_LABEL: Record<Item['status'], string> = { queued: '대기', analyzing: '분석 중', ready: '완료', error: '실패', saved: '저장됨 ✓' };

function buildCard(item: Item): Card | undefined {
  if (!item.traits || !item.loaded) return undefined;
  const base: Partial<Card> = {
    id: item.card?.id ?? newId('card'),
    source: 'image',
    image: { thumb: item.loaded.thumb, hash: item.loaded.hash, crop: item.crop },
    createdAt: item.card?.createdAt,
    origin: {
      mode: item.mode,
      modelName: item.modelName,
      notes: item.notes ?? [],
      aggression: item.traits.aggression,
      baseCost: 0,
      keywordCandidates: [],
      traits: item.traits,
      opts: item.opts,
    },
  };
  const card = designCard(item.traits, item.opts, base);
  card.privateOnly = item.privateOnly;
  if (item.privacy) card.privacy = item.privacy;
  return card;
}

export function ForgePage({ go }: { go: (p: Page) => void }) {
  const app = useApp();
  const activeModel = app.models.find((m) => m.id === app.activeModelId) ?? null;
  const [mode, setMode] = useState<Mode>(activeModel ? 'vision' : 'formula');
  const [items, setItems] = useState<Item[]>([]);
  // 비동기 작업에서 최신 목록을 읽기 위한 참조
  const itemsRef = useRef<Item[]>([]);
  itemsRef.current = items;
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const patch = (key: string, p: Partial<Item>) =>
    setItems((list) =>
      list.map((it) => {
        if (it.key !== key) return it;
        const next = { ...it, ...p };
        if (p.traits || p.opts || p.loaded || 'privacy' in p) next.card = buildCard(next);
        return next;
      }),
    );

  // 분석 대기열: 한 번에 몇 장씩만 분석하고, 제거한 항목은 분석을 취소합니다
  const files = useRef(new Map<string, File>());
  const aborts = useRef(new Map<string, AbortController>());
  const running = useRef(0);
  const queue = useRef<string[]>([]);
  const alive = useRef(new Set<string>());

  async function analyze(key: string, file: File, useVision: boolean) {
    const ctrl = new AbortController();
    aborts.current.set(key, ctrl);
    patch(key, { status: 'analyzing' });
    try {
      const loaded = await loadImageFile(file);
      if (ctrl.signal.aborted) return;
      const formula = traitsFromFormula(loaded.features, loaded.meta, loaded.hash);
      let traits = formula.traits;
      let notes = formula.notes;
      let names: string[] | undefined;
      let privateOnly = false;
      let privacy: CardPrivacy | undefined;
      let modelName: string | undefined;
      if (useVision && activeModel) {
        try {
          const v = await analyzeWithVision(activeModel, loaded.visionImage, ctrl.signal);
          const merged = traitsFromVision(formula.traits, v);
          traits = merged.traits;
          notes = [...merged.notes, '— 공식 모드 참고값 —', ...formula.notes];
          names = v.names;
          privateOnly = v.private_only;
          modelName = `${activeModel.label} (${activeModel.model})`;
          privacy = privacyFromVision(v.private_only, v.private_reasons, v.private_note, modelName);
        } catch (e) {
          if (ctrl.signal.aborted) return;
          notes = [`AI 분석 실패로 공식 모드로 만들었습니다: ${(e as Error).message}`, ...formula.notes];
        }
      }
      if (ctrl.signal.aborted) return;
      setItems((cur) =>
        cur.map((it) => {
          if (it.key !== key) return it;
          const next: Item = { ...it, status: 'ready', loaded, traits, notes, names, privateOnly, privacy, modelName, mode: modelName ? 'vision' : 'formula' };
          next.card = buildCard(next);
          return next;
        }),
      );
    } catch (e) {
      if (!ctrl.signal.aborted) patch(key, { status: 'error', error: (e as Error).message });
    } finally {
      aborts.current.delete(key);
    }
  }

  function pump() {
    while (running.current < CONCURRENCY && queue.current.length) {
      const key = queue.current.shift()!;
      const file = files.current.get(key);
      if (!file || !alive.current.has(key)) continue;
      running.current++;
      const useVision = itemsRef.current.find((i) => i.key === key)?.mode === 'vision';
      void analyze(key, file, useVision).finally(() => {
        running.current--;
        pump();
      });
    }
  }

  function enqueue(keys: string[]) {
    queue.current.push(...keys);
    pump();
  }

  async function handleFiles(input: FileList | File[]) {
    const all = [...input].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    const list = all.slice(0, MAX_BATCH);
    if (all.length > MAX_BATCH) setNotice(`한 번에 ${MAX_BATCH}장까지 올릴 수 있어 앞의 ${MAX_BATCH}장만 추가했어요.`);
    const useVision = mode === 'vision' && !!activeModel;
    const fresh: Item[] = list.map((f) => ({ key: newId('up'), fileName: f.name, status: 'queued', opts: {}, mode: useVision ? 'vision' : 'formula', crop: DEFAULT_CROP }));
    fresh.forEach((it, i) => {
      files.current.set(it.key, list[i]);
      alive.current.add(it.key);
    });
    setItems((cur) => [...fresh, ...cur]);
    itemsRef.current = [...fresh, ...itemsRef.current];
    if (fresh[0]) setOpenKey(fresh[0].key);
    enqueue(fresh.map((f) => f.key));
  }

  // ───── 제거·되살리기
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  useBack(selectMode, () => {
    setSelectMode(false);
    setSelected(new Set());
  });
  const lastPick = useRef<string | null>(null);
  const [recent, setRecent] = useState<{ item: Item; index: number; at: number }[]>([]);
  const [undo, setUndo] = useState<{ keys: string[]; n: number } | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(t);
  }, [undo]);

  function remove(keys: string[]) {
    const set = new Set(keys);
    const cur = itemsRef.current;
    const gone = cur.map((item, index) => ({ item, index })).filter((x) => set.has(x.item.key));
    if (!gone.length) return;
    for (const { item } of gone) {
      aborts.current.get(item.key)?.abort();
      alive.current.delete(item.key);
    }
    queue.current = queue.current.filter((k) => !set.has(k));
    const rest = cur.filter((it) => !set.has(it.key));
    itemsRef.current = rest;
    setItems((c) => c.filter((it) => !set.has(it.key)));
    const now = Date.now();
    setRecent((r) => [...gone.map((g) => ({ ...g, at: now })), ...r].slice(0, 200));
    setUndo({ keys: gone.map((g) => g.item.key), n: gone.length });
    setSelected((sel) => new Set([...sel].filter((k) => !set.has(k))));
    if (openKey && set.has(openKey)) setOpenKey(rest.find((it) => it.status !== 'saved')?.key ?? rest[0]?.key ?? null);
  }

  function restore(keys: string[]) {
    const set = new Set(keys);
    const back = recent.filter((r) => set.has(r.item.key)).sort((a, b) => a.index - b.index);
    if (!back.length) return;
    setRecent((r) => r.filter((x) => !set.has(x.item.key)));
    const again: string[] = [];
    const restoredList = back.map(({ item, index }) => {
      // 분석 중에 지웠던 항목은 다시 분석
      const restored: Item = item.status === 'queued' || item.status === 'analyzing' ? { ...item, status: 'queued' } : item;
      if (restored.status === 'queued') again.push(item.key);
      alive.current.add(item.key);
      return { restored, index };
    });
    const insert = (cur: Item[]) => {
      const list = [...cur];
      for (const { restored, index } of restoredList) list.splice(Math.min(index, list.length), 0, restored);
      return list;
    };
    itemsRef.current = insert(itemsRef.current);
    setItems(insert);
    setUndo(null);
    enqueue(again);
  }

  const toggle = (key: string, shift: boolean) => {
    const prev = lastPick.current;
    setSelected((sel) => {
      const next = new Set(sel);
      if (shift && prev) {
        const keys = itemsRef.current.map((i) => i.key);
        const a = keys.indexOf(prev);
        const b = keys.indexOf(key);
        if (a >= 0 && b >= 0) {
          for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(keys[i]);
          return next;
        }
      }
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    lastPick.current = key;
  };

  // Delete 키: 고른 것들(없으면 지금 보고 있는 것) 제거
  const removeRef = useRef(remove);
  removeRef.current = remove;
  const keyState = useRef({ selected, openKey });
  keyState.current = { selected, openKey };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const { selected, openKey } = keyState.current;
      const keys = selected.size ? [...selected] : openKey ? [openKey] : [];
      if (keys.length) {
        e.preventDefault();
        removeRef.current(keys);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 정리 제안(AI 없이 계산)
  const suggestions = useMemo(() => {
    const owned = app.cards.map((c) => c.image?.hash).filter((h): h is string => !!h);
    const map = suggestCleanup(
      items.map((it) => ({
        key: it.key,
        status: it.status === 'queued' ? 'analyzing' : it.status,
        hash: it.loaded?.hash,
        width: it.loaded?.meta.width,
        height: it.loaded?.meta.height,
        brightness: it.loaded?.features.brightness,
        sharpness: it.loaded?.features.sharpness,
        takenAt: it.loaded?.meta.exif?.dateTaken ? Date.parse(it.loaded.meta.exif.dateTaken) || undefined : undefined,
      })),
      owned,
    );
    for (const k of dismissed) map.delete(k);
    return map;
  }, [items, app.cards, dismissed]);

  function save(item: Item) {
    if (!item.card) return;
    if (app.cards.length === 0 && !firstCard) setFirstCard(item.card);
    actions.saveCard(item.card);
    const l = item.loaded;
    if (l?.sourceBlob) void saveCardSource(item.card.id, { blob: l.sourceBlob, width: l.sourceWidth, height: l.sourceHeight });
    patch(item.key, { status: 'saved' });
  }

  const open = items.find((i) => i.key === openKey) ?? null;

  // ───── 카드 공개 연출: 처음 펼쳐 보는 카드만 뒤집히며 등급 빛을 냅니다
  const settings = useSettings();
  const revealed = useRef(new Set<string>());
  const fresh = !!open?.card && !revealed.current.has(open.key);
  useEffect(() => {
    if (!open?.card || revealed.current.has(open.key)) return;
    revealed.current.add(open.key);
    if (settings.sound) playSound(open.card.rarity === 'legendary' ? 'win' : open.card.rarity === 'rare' ? 'turn' : 'play', settings.volume);
  }, [open?.key, !!open?.card]);

  // ───── 앨범으로 덱 만들기: 사진 카드 최대 10장 × 2장 + 기본 카드로 20장
  const made = items.filter((i) => i.card && (i.status === 'ready' || i.status === 'saved'));
  // 첫 카드: 스타터 덱에 넣고 에이스로
  const [firstCard, setFirstCard] = useState<Card | null>(null);
  const [firstDone, setFirstDone] = useState('');
  function makeFirstDeck(card: Card) {
    const base = STARTER_DECKS[0];
    const ids = [...base.cardIds];
    // 에이스가 아닌 코스트 2 카드 한 쌍을 빼고 내 카드를 넣습니다(레전드면 1장)
    const out = ids.find((id) => id !== base.aceId && ids.filter((x) => x === id).length === 2 && CORE_SAMPLE_CARDS.find((c) => c.id === id)?.cost === 2) ?? ids[0];
    let removed = 0;
    const kept = ids.filter((id) => (id === out && removed < 2 ? (removed++, false) : true));
    const mine = card.rarity === 'legendary' ? [card.id] : [card.id, card.id];
    const cardIds = [...kept, ...mine];
    if (card.rarity === 'legendary') {
      const legend = cardIds.findIndex((id) => CORE_SAMPLE_CARDS.find((c) => c.id === id)?.rarity === 'legendary');
      if (legend >= 0) cardIds.splice(legend, 1, out);
    }
    const name = `${card.name}와 동물 친구들`;
    actions.saveDeck({ id: newId('deck'), name, leaderId: base.leaderId, secondary: null, cardIds: cardIds.slice(0, 20), updatedAt: Date.now(), presetId: 'core', aceId: isUnit(card.category) ? card.id : base.aceId });
    setFirstDone(name);
  }
  const [albumDone, setAlbumDone] = useState<{ name: string; n: number; ace?: string } | null>(null);
  function makeAlbumDeck() {
    const picked = made.slice(0, 10);
    picked.filter((i) => i.status === 'ready').forEach(save);
    const leaders = allLeaders(app);
    const leader = leaders.find((l) => l.id === 'leader_gardener') ?? leaders[0];
    const r = albumDeck(picked.map((i) => i.card!), CORE_SAMPLE_CARDS, leader, CORE_RULES, Date.now() % 100000);
    const name = `내 앨범 ${new Date().toLocaleDateString('ko-KR')}`;
    actions.saveDeck({ id: newId('deck'), name, leaderId: leader.id, secondary: null, cardIds: r.cards.map((c) => c.id), updatedAt: Date.now(), presetId: 'core', aceId: r.aceId });
    setAlbumDone({ name, n: r.used.length, ace: r.cards.find((c) => c.id === r.aceId)?.name });
  }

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

      {notice && <p className="notice small">{notice}</p>}
      {items.length > 0 && (
        <div className="forge-tray">
          <div className="tray-bar row wrap">
            <b>
              올린 이미지 {items.length}장
              <small className="muted"> · 완료 {items.filter((i) => i.status === 'ready').length} · 저장 {items.filter((i) => i.status === 'saved').length}
                {items.some((i) => i.status === 'queued' || i.status === 'analyzing') ? ` · 분석 중 ${items.filter((i) => i.status === 'queued' || i.status === 'analyzing').length}` : ''}</small>
            </b>
            <button className={selectMode ? 'on' : ''} onClick={() => { setSelectMode(!selectMode); setSelected(new Set()); }}>
              {selectMode ? '선택 끝내기' : '☑ 여러 장 선택'}
            </button>
            {selectMode && (
              <>
                <button onClick={() => setSelected(new Set(items.map((i) => i.key)))}>전체 선택</button>
                <button onClick={() => setSelected(new Set(items.filter((i) => !selected.has(i.key)).map((i) => i.key)))}>선택 반전</button>
                <button className="danger" disabled={!selected.size} onClick={() => remove([...selected])}>
                  선택한 {selected.size}장 제거
                </button>
              </>
            )}
            {items.some((i) => i.status === 'error') && (
              <button onClick={() => remove(items.filter((i) => i.status === 'error').map((i) => i.key))}>실패 모두 제거</button>
            )}
            {items.some((i) => i.status === 'saved') && (
              <button onClick={() => remove(items.filter((i) => i.status === 'saved').map((i) => i.key))}>저장한 항목 비우기</button>
            )}
            {items.some((i) => i.status === 'ready') && (
              <button className="primary" onClick={() => items.filter((i) => i.status === 'ready').forEach(save)}>
                모두 저장
              </button>
            )}
          </div>
          {firstCard && (
            <div className="album-box row wrap" role="status">
              {firstDone ? (
                <>
                  <span className="grow">✓ <b>{firstDone}</b> 덱을 만들었어요.{isUnit(firstCard.category) ? ` 에이스는 ${firstCard.name}!` : ''}</span>
                  <button onClick={() => go('decks')}>덱 보기</button>
                  <button className="primary" onClick={() => go('battle')}>바로 대전</button>
                </>
              ) : (
                <>
                  <span className="grow">🎉 <b>첫 카드를 만들었어요!</b> <small className="muted">스타터 덱 '동물 친구들'에 넣어{isUnit(firstCard.category) ? ' 에이스로 정해' : ''} 바로 써 볼까요?</small></span>
                  <button className="primary" onClick={() => makeFirstDeck(firstCard)}>{isUnit(firstCard.category) ? '에이스로 넣기' : '덱에 넣기'}</button>
                  <button onClick={() => setFirstCard(null)}>괜찮아요</button>
                </>
              )}
            </div>
          )}
          {made.length >= 5 && (
            <div className="album-box row wrap">
              <span className="grow">
                📒 <b>앨범으로 덱 만들기</b> <small className="muted">만든 카드 {Math.min(10, made.length)}장을 2장씩 넣고, 모자란 칸은 기본 카드로 채워 20장 덱을 만들어요. 에이스는 가장 비싼 유닛.</small>
              </span>
              <button className="primary" onClick={makeAlbumDeck}>덱 만들기</button>
            </div>
          )}
          {albumDone && (
            <div className="album-box done row wrap" role="status">
              <span className="grow">
                ✓ <b>{albumDone.name}</b> 덱을 만들었어요. 사진 카드 {albumDone.n}종{albumDone.ace ? ` · 에이스 ${albumDone.ace}` : ''}
              </span>
              <button onClick={() => go('decks')}>덱 보기</button>
              <button className="primary" onClick={() => go('battle')}>바로 대전</button>
            </div>
          )}
          {suggestions.size > 0 && (
            <div className="clean-box">
              <div className="row wrap">
                <b>🧹 정리 제안 {suggestions.size}장</b>
                <small className="muted">AI 없이 계산했어요. 남기고 싶은 건 “남기기”를 누르세요.</small>
                <button className="danger" onClick={() => remove([...suggestions.keys()])}>제안 모두 제거</button>
                <button onClick={() => setDismissed(new Set([...dismissed, ...suggestions.keys()]))}>모두 남기기</button>
              </div>
              <div className="clean-list">
                {[...suggestions.entries()].map(([key, hit]) => {
                  const it = items.find((i) => i.key === key);
                  if (!it) return null;
                  return (
                    <div key={key} className="clean-row">
                      {it.loaded ? <img src={it.loaded.thumb} alt="" /> : <span className="clean-ph">⚠️</span>}
                      <div className="grow">
                        <span className={`tag clean-${hit.reason}`}>{CLEAN_LABEL[hit.reason]}</span> <small>{it.fileName}</small>
                        <div className="muted small">{hitText(hit, items)}</div>
                      </div>
                      <button onClick={() => setOpenKey(key)}>보기</button>
                      <button onClick={() => setDismissed(new Set([...dismissed, key]))}>남기기</button>
                      <button className="danger" onClick={() => remove([key])}>제거</button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="forge-grid">
            {items.map((it) => (
              <Thumb
                key={it.key}
                item={it}
                on={openKey === it.key}
                selectMode={selectMode}
                checked={selected.has(it.key)}
                flagged={suggestions.get(it.key)}
                onOpen={(shift) => (selectMode ? toggle(it.key, shift) : setOpenKey(it.key))}
                onCheck={(shift) => toggle(it.key, shift)}
                onRemove={() => remove([it.key])}
                onLongPress={() => {
                  setSelectMode(true);
                  toggle(it.key, false);
                }}
              />
            ))}
          </div>
          <p className="muted small">
            × 버튼이나 Delete 키로 지우고, Shift를 누른 채 고르면 범위로 선택돼요. 휴대폰에서는 길게 눌러 선택 모드, 옆으로 밀어 제거. 저장하지 않은 이미지는 지워도 아무 비용이 없어요.
          </p>
          {recent.length > 0 && (
            <details className="recent-removed">
              <summary>최근 제거 {recent.length}장</summary>
              <div className="row wrap">
                <button onClick={() => restore(recent.map((r) => r.item.key))}>모두 되살리기</button>
              </div>
              <div className="clean-list">
                {recent.map(({ item }) => (
                  <div key={item.key} className="clean-row">
                    {item.loaded ? <img src={item.loaded.thumb} alt="" /> : <span className="clean-ph">🖼️</span>}
                    <div className="grow small">{item.fileName} <span className="muted">({STATUS_LABEL[item.status]})</span></div>
                    <button onClick={() => restore([item.key])}>되살리기</button>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
      {undo && (
        <div className="save-toast undo-toast" role="status">
          {undo.n}장 제거했어요 <button className="link" onClick={() => restore(undo.keys)}>실행 취소</button>
        </div>
      )}

      {open && open.status === 'error' && <p className="error">{open.fileName}: {open.error}</p>}
      {open && open.card && open.traits && <Editor item={open} reveal={fresh} patch={(p) => patch(open.key, p)} onSave={() => save(open)} />}
    </div>
  );
}

function hitText(hit: CleanHit, items: Item[]): string {
  const keep = hit.keepKey ? items.find((i) => i.key === hit.keepKey) : undefined;
  return keep ? `${hit.detail} · 남길 것: ${keep.fileName}` : hit.detail;
}

function Thumb({
  item: it,
  on,
  selectMode,
  checked,
  flagged,
  onOpen,
  onCheck,
  onRemove,
  onLongPress,
}: {
  item: Item;
  on: boolean;
  selectMode: boolean;
  checked: boolean;
  flagged?: CleanHit;
  onOpen: (shift: boolean) => void;
  onCheck: (shift: boolean) => void;
  onRemove: () => void;
  onLongPress: () => void;
}) {
  // 휴대폰: 길게 누르면 선택 모드, 옆으로 밀면 제거
  const touch = useRef<{ x: number; y: number; t: ReturnType<typeof setTimeout> | null; long: boolean } | null>(null);
  const [dx, setDx] = useState(0);
  return (
    <div
      className={`forge-thumb ${on ? 'on' : ''} ${checked ? 'checked' : ''} ${flagged ? 'flagged' : ''}`}
      style={dx ? { transform: `translateX(${dx}px)`, opacity: Math.max(0.3, 1 - Math.abs(dx) / 160) } : undefined}
      onClick={(e) => {
        if (touch.current?.long) return;
        onOpen(e.shiftKey);
      }}
      onTouchStart={(e) => {
        const p = e.touches[0];
        const t = setTimeout(() => {
          if (touch.current) touch.current.long = true;
          onLongPress();
        }, 550);
        touch.current = { x: p.clientX, y: p.clientY, t, long: false };
      }}
      onTouchMove={(e) => {
        const st = touch.current;
        if (!st) return;
        const p = e.touches[0];
        const mx = p.clientX - st.x;
        const my = p.clientY - st.y;
        if (Math.abs(mx) > 8 || Math.abs(my) > 8) {
          if (st.t) clearTimeout(st.t);
          st.t = null;
        }
        if (Math.abs(mx) > Math.abs(my)) setDx(mx);
      }}
      onTouchEnd={() => {
        const st = touch.current;
        if (st?.t) clearTimeout(st.t);
        const moved = dx;
        setDx(0);
        if (Math.abs(moved) > 80) onRemove();
        setTimeout(() => (touch.current = null), 0);
      }}
    >
      {selectMode && (
        <input
          type="checkbox"
          className="thumb-check"
          checked={checked}
          onClick={(e) => {
            e.stopPropagation();
            onCheck(e.shiftKey);
          }}
          onChange={() => undefined}
          aria-label={`${it.fileName} 선택`}
        />
      )}
      <button
        className="thumb-x"
        aria-label={`${it.fileName} 제거`}
        title="제거 (Delete)"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
      >
        ×
      </button>
      {it.card ? <CardView card={it.card} size="sm" /> : <div className="forge-wait">{it.status === 'error' ? '⚠️' : it.status === 'queued' ? '대기 중…' : '분석 중…'}</div>}
      <div className="forge-status">
        {flagged ? <span className="flag">🧹 {CLEAN_LABEL[flagged.reason]}</span> : STATUS_LABEL[it.status]}
      </div>
    </div>
  );
}

function Editor({ item, reveal, patch, onSave }: { item: Item; reveal: boolean; patch: (p: Partial<Item>) => void; onSave: () => void }) {
  const card = item.card!;
  const traits = item.traits!;
  const check = checkBudget(card);
  const meta = item.loaded!.meta;
  const f = item.loaded!.features;

  return (
    <div className="forge-editor">
      <div className="forge-preview">
        <div key={item.key} className={reveal ? `reveal r-${card.rarity}` : ''}>
          <CardView card={card} size="lg" />
        </div>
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
        <PrivacyBox value={item} onChange={(v) => patch(v)} compact />
        <button className="primary" disabled={item.status === 'saved'} onClick={onSave}>
          {item.status === 'saved' ? '컬렉션에 저장됨' : '컬렉션에 저장'}
        </button>
      </div>
      <div className="forge-form">
        <CardTuner card={card} traits={traits} opts={item.opts} names={item.names} onChange={(p) => patch(p)} />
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
