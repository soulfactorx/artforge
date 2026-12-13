// SPDX-License-Identifier: AGPL-3.0-or-later
// 모험 모드(설계서 9.5 첫 버전): 갈림길 지도를 따라 전투·사건·상점·모닥불을 지나 보스를 쓰러뜨립니다.
// 리더 체력은 모험 내내 이어지고, 강화·유물은 이 모험 안에서만 쓰입니다. 저장은 이 기기에만 합니다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useBack } from './back';
import { useApp } from '../store/store';
import { SAMPLE_CARDS } from '../data/samples';
import { STANDARD_RULES } from '../data/presets';
import { autoComplete } from '../engine/deck';
import { ELEMENT_LABEL } from '../engine/labels';
import type { Card } from '../engine/types';
import type { GameState } from '../engine/game';
import { PERSONAS } from '../ai/personas';
import { allDecks, allLeaders, cardMap } from './lookup';
import { CardView } from './CardView';
import { Board } from './BattlePage';
import type { Page } from './App';
import { clearRun, flushBattle, loadRun, saveBattle, saveRun } from '../store/adventureSave';
import { RELICS, STAT_HELP, STAT_ICON, STAT_IDS, STAT_LABEL, TRAITS, type StatId } from '../adventure/data';
import {
  buyCard, buyRelic, campRest, campUpgrade, checkBonus, chooseEvent, DECK_START, enter, eventContinue, eventDef, finishBattle,
  finishLevelUp, leave, levelReward, newRun, NODE_ICON, NODE_LABEL, pickReward, reachable, removeCard, restartRegion, spendPoint,
  upgradeCard, xpNeed, type BattleSave, type MapNode, type Run,
} from '../adventure/run';
import { narrateEvent } from '../adventure/narrate';

const MODEL_KEY = 'artforge.adv.model';

export function AdventurePage({ go }: { go: (p: Page) => void }) {
  const [run, setRun] = useState<Run | null>(null);
  const [loading, setLoading] = useState(true);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    void loadRun().then((r) => {
      setRun(r);
      setLoading(false);
      if (r?.screen.kind === 'battle') setPaused(true);
    });
  }, []);
  const update = (r: Run | null) => {
    setRun(r);
    if (r) void saveRun(r).catch(() => undefined);
    else void clearRun();
  };

  if (loading) return <div className="page center">모험을 불러오는 중…</div>;
  if (!run) return <AdvStart onStart={(r) => { update(r); setPaused(false); }} go={go} />;

  if (run.screen.kind === 'battle' && run.battle && !paused)
    return <AdvBattle run={run} onUpdate={update} onPause={() => setPaused(true)} />;

  return <AdvMain run={run} onUpdate={update} onResumeBattle={() => setPaused(false)} go={go} />;
}

// ───────── 시작 화면
function AdvStart({ onStart, go }: { onStart: (r: Run) => void; go: (p: Page) => void }) {
  const app = useApp();
  const leaders = allLeaders(app);
  const [leaderId, setLeaderId] = useState(leaders[0].id);
  const myDecks = app.decks;
  const [deckSrc, setDeckSrc] = useState<string>('auto');
  const [modelId, setModelId] = useState(() => localStorage.getItem(MODEL_KEY) ?? '');
  const leader = leaders.find((l) => l.id === leaderId) ?? leaders[0];
  const pool = useMemo(() => [...app.cards, ...SAMPLE_CARDS].filter((c) => !c.land), [app.cards]);
  const deckOf = (seed: number): Card[] => {
    const rules = { ...STANDARD_RULES, deckSize: DECK_START };
    if (deckSrc !== 'auto') {
      const d = allDecks(app).find((x) => x.id === deckSrc);
      if (d) {
        const map = cardMap(app);
        const base = d.cardIds.map((id) => map.get(id)).filter((c): c is Card => !!c && !c.land).slice(0, DECK_START);
        return base.length >= DECK_START ? base : autoComplete(base, pool, leader, d.secondary, rules, seed);
      }
    }
    // 내 카드를 먼저 쓰고, 모자라면 샘플로 채웁니다
    const mine = autoComplete([], app.cards.filter((c) => !c.land), leader, null, rules, seed);
    return mine.length >= DECK_START ? mine : autoComplete(mine, pool, leader, null, rules, seed);
  };
  const [preview, setPreview] = useState<Card[]>(() => []);
  useEffect(() => setPreview(deckOf(7)), [leaderId, deckSrc, pool.length]);
  const start = () => {
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    localStorage.setItem(MODEL_KEY, modelId);
    onStart(newRun({ leader, deck: deckOf(seed), pool, seed }));
  };
  const usable = myDecks.filter((d) => d.leaderId === leaderId);
  return (
    <div className="page adv-start">
      <h1>🧭 모험</h1>
      <p>
        갈림길 지도를 따라 전투·사건·상점·모닥불을 지나 지역의 보스를 쓰러뜨리세요. 리더 체력은 모험 내내 이어지고, 이기면 카드와 골드와 경험치를 얻습니다.
        지면 지역 처음부터 다시 도전할 수 있어요. 카드 강화와 유물은 이 모험 안에서만 쓰입니다.
      </p>
      <div className="adv-setup">
        <label>
          리더
          <select value={leaderId} onChange={(e) => { setLeaderId(e.target.value); setDeckSrc('auto'); }}>
            {leaders.map((l) => (
              <option key={l.id} value={l.id}>
                {l.emoji} {l.name} · {ELEMENT_LABEL[l.element]}
              </option>
            ))}
          </select>
        </label>
        <label>
          시작 덱(15장)
          <select value={deckSrc} onChange={(e) => setDeckSrc(e.target.value)}>
            <option value="auto">자동: 내 카드 우선, 모자라면 샘플 카드로</option>
            {usable.map((d) => (
              <option key={d.id} value={d.id}>
                내 덱: {d.name}(앞 15장)
              </option>
            ))}
          </select>
        </label>
        <label>
          사건 글
          <select value={modelId} onChange={(e) => setModelId(e.target.value)}>
            <option value="">기본 글(내 카드 태그를 넣은 템플릿)</option>
            {app.models.map((m) => (
              <option key={m.id} value={m.id}>
                AI 모델 {m.label}이(가) 내 태그로 다시 쓰기
              </option>
            ))}
          </select>
        </label>
        {!app.models.length && (
          <p className="muted small">
            AI 모델을 등록하면 사건 글을 내 카드 태그로 새로 써 줍니다. <button className="link" onClick={() => go('models')}>AI 모델 등록</button>
          </p>
        )}
      </div>
      <div className="adv-deck-preview">
        {preview.map((c, i) => (
          <CardView key={i} card={c} size="sm" />
        ))}
      </div>
      <button className="primary big" onClick={start} disabled={preview.length < 8}>
        모험 시작
      </button>
    </div>
  );
}

// ───────── 전투
function AdvBattle({ run, onUpdate, onPause }: { run: Run; onUpdate: (r: Run) => void; onPause: () => void }) {
  const b = run.battle!;
  const latest = useRef<BattleSave>(b);
  const persona = useMemo(() => {
    const p = PERSONAS[b.personaIdx % PERSONAS.length];
    const foe = b.state.players[1];
    return { ...p, name: foe.leader.name, emoji: foe.leader.emoji ?? p.emoji };
  }, [b.personaIdx, b.state.players]);
  const node = run.map.find((n) => n.id === b.node);
  const label = b.fromEvent ? '사건 전투' : node ? NODE_LABEL[node.kind] : '전투';
  return (
    <Board
      key={`${b.node}-${run.stats2?.battles ?? 0}`}
      initial={b.state}
      mode="ai"
      ai={{ persona, profile: b.profile, model: null }}
      allowUndo={false}
      resume={{ history: b.history, turnStarts: b.turnStarts }}
      note={`모험 · ${label} · 리더 체력이 다음 칸으로 이어집니다`}
      persist={(snap) => {
        latest.current = { ...latest.current, ...snap, history: [], turnStarts: [] };
        saveBattle(latest.current);
      }}
      finishLabel="모험으로"
      onFinish={(s: GameState) => {
        flushBattle();
        onUpdate(finishBattle({ ...run, battle: latest.current }, s));
      }}
      onExit={() => {
        flushBattle();
        onUpdate({ ...run, battle: latest.current });
        onPause();
      }}
    />
  );
}

// ───────── 지도와 각 화면
function AdvMain({ run, onUpdate, onResumeBattle, go }: { run: Run; onUpdate: (r: Run | null) => void; onResumeBattle: () => void; go: (p: Page) => void }) {
  const [showDeck, setShowDeck] = useState(false);
  const [giveUp, setGiveUp] = useState(false);
  useBack(giveUp, () => setGiveUp(false));
  const sc = run.screen;
  return (
    <div className="page adv">
      <aside className="adv-side">
        <div className="adv-leader">
          <span className="adv-emoji">{run.leader.emoji ?? '🧭'}</span>
          <div>
            <b>{run.leader.name}</b>
            <div className="muted small">{run.regionName} · Lv {run.level}</div>
          </div>
        </div>
        <Bar label="❤️ 체력" value={run.hp} max={run.maxHp} kind="hp" />
        <Bar label="✨ 경험치" value={run.xp} max={xpNeed(run.level)} kind="xp" />
        <div className="adv-gold">💰 {run.gold} 골드</div>
        <div className="adv-stats">
          {STAT_IDS.map((k) => (
            <span key={k} title={STAT_HELP[k]}>
              {STAT_ICON[k]} {STAT_LABEL[k]} <b>{run.stats[k]}</b>
            </span>
          ))}
        </div>
        {run.relics.length > 0 && (
          <div className="adv-relics">
            {run.relics.map((r) => (
              <span key={r} className="relic" title={`${RELICS[r].name}: ${RELICS[r].text}`}>
                {RELICS[r].emoji}
              </span>
            ))}
          </div>
        )}
        {run.traits.length > 0 && (
          <div className="adv-traits">
            {run.traits.map((t) => (
              <span key={t} className="tag" title={TRAITS[t].text}>
                {TRAITS[t].name}
              </span>
            ))}
          </div>
        )}
        <button onClick={() => setShowDeck(true)}>🃏 덱 보기 ({run.deck.length}장)</button>
        <ul className="adv-log">
          {run.log.slice(-6).map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
        {sc.kind !== 'won' && sc.kind !== 'lost' && (
          giveUp ? (
            <div className="row">
              <button className="danger" onClick={() => onUpdate(null)}>정말 포기</button>
              <button onClick={() => setGiveUp(false)}>취소</button>
            </div>
          ) : (
            <button className="ghost small" onClick={() => setGiveUp(true)}>모험 포기</button>
          )
        )}
      </aside>
      <section className="adv-main">
        {sc.kind === 'map' && <MapView run={run} onPick={(id) => onUpdate(enter(run, id))} />}
        {sc.kind === 'battle' && (
          <div className="adv-panel center">
            <h2>⚔️ 전투 중</h2>
            <p>전투가 저장돼 있어요. 이어서 싸우세요.</p>
            <button className="primary big" onClick={onResumeBattle}>전투 계속</button>
            <MapView run={run} />
          </div>
        )}
        {sc.kind === 'reward' && <RewardView run={run} onUpdate={onUpdate} />}
        {sc.kind === 'event' && <EventView run={run} onUpdate={onUpdate} />}
        {sc.kind === 'shop' && <ShopView run={run} onUpdate={onUpdate} />}
        {sc.kind === 'camp' && <CampView run={run} onUpdate={onUpdate} />}
        {sc.kind === 'levelup' && <LevelUpView run={run} onUpdate={onUpdate} />}
        {sc.kind === 'won' && (
          <div className="adv-panel center">
            <h2>🏆 지역 정복!</h2>
            <p>
              {run.leader.name}이(가) 보스를 쓰러뜨렸어요. 전투 {run.stats2?.wins ?? 0}승, 사건 {run.stats2?.events ?? 0}번, 레벨 {run.level}, 덱 {run.deck.length}장, 유물 {run.relics.length}개.
            </p>
            <p className="muted small">다음 버전에서 다음 지역과 도전 모드가 열립니다.</p>
            <div className="row center">
              <button className="primary big" onClick={() => onUpdate(null)}>새 모험</button>
              <button onClick={() => go('home')}>홈으로</button>
            </div>
          </div>
        )}
        {sc.kind === 'lost' && (
          <div className="adv-panel center">
            <h2>💀 쓰러졌어요</h2>
            <p>캠페인 모드라서 이 지역을 처음 들어왔을 때 상태로 다시 도전할 수 있어요.</p>
            <div className="row center">
              <button className="primary big" onClick={() => onUpdate(restartRegion(run))}>지역 처음부터 다시</button>
              <button onClick={() => onUpdate(null)}>포기하고 새 모험</button>
            </div>
          </div>
        )}
      </section>
      {showDeck && (
        <div className="modal-bg" onClick={() => setShowDeck(false)}>
          <div className="modal wide" onClick={(e) => e.stopPropagation()}>
            <h2>덱 {run.deck.length}장</h2>
            <p className="muted small">★ 표시는 강화된 카드예요. 강화는 이 모험 안에서만 적용됩니다.</p>
            <div className="adv-deck-grid">
              {run.deck.map((d) => (
                <CardView key={d.uid} card={d.card} size="sm" highlight={d.upgraded} />
              ))}
            </div>
            <button onClick={() => setShowDeck(false)}>닫기</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Bar({ label, value, max, kind }: { label: string; value: number; max: number; kind: string }) {
  return (
    <div className={`adv-bar ${kind}`}>
      <div className="adv-bar-label">
        {label} <b>{value}</b>/{max}
      </div>
      <div className="adv-bar-track">
        <div style={{ width: `${Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100))}%` }} />
      </div>
    </div>
  );
}

// ───────── 지도: 아래에서 위로 올라가는 갈림길
function MapView({ run, onPick }: { run: Run; onPick?: (id: string) => void }) {
  const rows = Math.max(...run.map.map((n) => n.row)) + 1;
  const perRow = (row: number) => run.map.filter((n) => n.row === row).length;
  const pos = (n: MapNode) => ({ x: ((n.col + 0.5) / perRow(n.row)) * 100, y: 100 - ((n.row + 0.5) / rows) * 100 });
  const can = onPick ? reachable(run) : [];
  return (
    <div className="adv-map" style={{ ['--rows' as string]: rows }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {run.map.flatMap((n) =>
          n.next.map((id) => {
            const m = run.map.find((x) => x.id === id)!;
            const a = pos(n);
            const b = pos(m);
            const walked = (run.cleared.includes(n.id) || run.at === n.id) && (run.cleared.includes(id) || run.at === id);
            const open = run.at === n.id && can.includes(id);
            return <line key={n.id + id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={walked ? 'walked' : open ? 'open' : ''} vectorEffect="non-scaling-stroke" />;
          }),
        )}
      </svg>
      {run.map.map((n) => {
        const p = pos(n);
        const state = run.at === n.id ? 'here' : run.cleared.includes(n.id) ? 'cleared' : can.includes(n.id) ? 'open' : 'locked';
        return (
          <button
            key={n.id}
            className={`adv-node k-${n.kind} ${state}`}
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
            disabled={state !== 'open'}
            onClick={() => onPick?.(n.id)}
            title={NODE_LABEL[n.kind]}
          >
            <span>{NODE_ICON[n.kind]}</span>
            <small>{NODE_LABEL[n.kind]}</small>
          </button>
        );
      })}
      {onPick && <div className="adv-map-hint">{run.at ? '빛나는 칸으로 나아가세요' : '아래쪽 칸에서 출발합니다'}</div>}
    </div>
  );
}

function RewardView({ run, onUpdate }: { run: Run; onUpdate: (r: Run) => void }) {
  if (run.screen.kind !== 'reward') return null;
  const sc = run.screen;
  return (
    <div className="adv-panel">
      <h2>🎉 승리!</h2>
      {sc.note && <p className="muted small">{sc.note}</p>}
      <div className="adv-gains">
        <span>💰 골드 +{sc.gold}</span>
        <span>✨ 경험치 +{sc.xp}</span>
        {sc.relic && (
          <span title={RELICS[sc.relic].text}>
            {RELICS[sc.relic].emoji} 유물 {RELICS[sc.relic].name}: {RELICS[sc.relic].text}
          </span>
        )}
      </div>
      <h3>카드 1장을 골라 덱에 넣으세요</h3>
      <div className="adv-choices">
        {sc.cards.map((c, i) => (
          <CardView key={i} card={c} size="md" onClick={() => onUpdate(pickReward(run, i))} />
        ))}
      </div>
      <button onClick={() => onUpdate(pickReward(run, null))}>넣지 않고 넘어가기</button>
    </div>
  );
}

/** 1d20 + 보너스 ≥ dc 확률(20은 성공, 1은 실패) */
function chanceOf(bonus: number, dc: number) {
  let ok = 0;
  for (let r = 1; r <= 20; r++) if (r === 20 || (r !== 1 && r + bonus >= dc)) ok++;
  return ok / 20;
}

function EventView({ run, onUpdate }: { run: Run; onUpdate: (r: Run) => void }) {
  const app = useApp();
  const runRef = useRef(run);
  runRef.current = run;
  const sc = run.screen.kind === 'event' ? run.screen : null;
  const [writing, setWriting] = useState(false);
  // 등록한 모델이 있으면 사건 글을 한 번 다시 씁니다(실패하면 템플릿 그대로)
  useEffect(() => {
    if (!sc || sc.event.narrated || sc.event.result) return;
    const model = app.models.find((m) => m.id === localStorage.getItem(MODEL_KEY));
    const mark = (patch: { title?: string; text?: string; narrated: 'ai' | 'template' }) => {
      const cur = runRef.current;
      if (cur.screen.kind !== 'event' || cur.screen.node !== sc.node) return;
      onUpdate({ ...cur, screen: { ...cur.screen, event: { ...cur.screen.event, ...patch } } });
    };
    if (!model) {
      mark({ narrated: 'template' });
      return;
    }
    const ctrl = new AbortController();
    setWriting(true);
    const tags = [...new Set(run.deck.flatMap((d) => d.card.tags))];
    narrateEvent(model, eventDef(sc.event.id), { title: sc.event.title, text: sc.event.text }, { tag: sc.event.tag, tags, leader: run.leader.name }, ctrl.signal)
      .then((r) => mark(r ? { ...r, narrated: 'ai' } : { narrated: 'template' }))
      .catch(() => !ctrl.signal.aborted && mark({ narrated: 'template' }))
      .finally(() => setWriting(false));
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sc?.node, sc?.event.narrated]);
  if (!sc) return null;
  const ev = sc.event;
  const def = eventDef(ev.id);
  const res = ev.result;
  return (
    <div className="adv-panel adv-event">
      <h2>❓ {ev.title}</h2>
      <p className="adv-story">{writing ? '✍️ 사건 글을 쓰는 중…' : ev.text}</p>
      {ev.narrated === 'ai' && <p className="muted small">AI 모델이 내 카드 태그 「{ev.tag}」로 쓴 글</p>}
      {!res && (
        <div className="adv-event-choices">
          {def.choices.map((c, i) => {
            const bonus = c.stat ? run.stats[c.stat] + checkBonus(run) : 0;
            const poor = !!c.cost && run.gold < c.cost;
            return (
              <button key={i} disabled={poor || writing} onClick={() => onUpdate(chooseEvent(run, i))}>
                <b>{c.label}</b>
                {c.stat && c.dc ? (
                  <small>
                    🎲 1d20 + {STAT_ICON[c.stat]} {STAT_LABEL[c.stat]} {bonus} ≥ {c.dc} · 성공 {Math.round(chanceOf(bonus, c.dc) * 100)}%
                  </small>
                ) : (
                  <small>판정 없음</small>
                )}
                {c.cost ? <small>💰 {c.cost} 골드 필요</small> : null}
              </button>
            );
          })}
        </div>
      )}
      {res && (
        <div className={`adv-result ${res.ok ? 'ok' : 'bad'} ${res.crit ?? ''}`}>
          {res.roll !== undefined && (
            <div className="adv-d20">
              <span className="d20">{res.roll}</span>
              <span>
                {res.total !== res.roll ? `+ ${res.total! - res.roll} = ${res.total}` : ''} vs {res.dc}
              </span>
              <b>{res.crit === 'success' ? '대성공! 보상 2배' : res.crit === 'fail' ? '대실패! 체력 −3' : res.ok ? '성공' : '실패'}</b>
            </div>
          )}
          <p>{res.text}</p>
          {res.changes.length > 0 && (
            <ul>
              {res.changes.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          )}
          <button className="primary" onClick={() => onUpdate(eventContinue(run))}>
            계속
          </button>
        </div>
      )}
    </div>
  );
}

function ShopView({ run, onUpdate }: { run: Run; onUpdate: (r: Run) => void }) {
  const [removing, setRemoving] = useState(false);
  useBack(removing, () => setRemoving(false));
  if (run.screen.kind !== 'shop') return null;
  const shop = run.screen.shop;
  return (
    <div className="adv-panel">
      <h2>🛒 떠돌이 상점</h2>
      <p className="muted">가진 골드 💰 {run.gold}</p>
      <h3>카드</h3>
      <div className="adv-choices">
        {shop.cards.map((it, i) => (
          <div key={i} className={`adv-ware ${it.sold ? 'sold' : ''}`}>
            <CardView card={it.card} size="sm" dim={it.sold} />
            <button disabled={it.sold || run.gold < it.price} onClick={() => onUpdate(buyCard(run, i))}>
              {it.sold ? '팔림' : `💰 ${it.price}`}
            </button>
          </div>
        ))}
      </div>
      <h3>유물</h3>
      <div className="adv-relic-shop">
        {shop.relics.map((it, i) => (
          <div key={i} className={`adv-ware relic-ware ${it.sold ? 'sold' : ''}`}>
            <span className="relic big">{RELICS[it.id].emoji}</span>
            <div>
              <b>{RELICS[it.id].name}</b>
              <div className="small">{RELICS[it.id].text}</div>
            </div>
            <button disabled={it.sold || run.gold < it.price} onClick={() => onUpdate(buyRelic(run, i))}>
              {it.sold ? '팔림' : `💰 ${it.price}`}
            </button>
          </div>
        ))}
      </div>
      <h3>카드 빼기</h3>
      {shop.removed ? (
        <p className="muted small">이번 상점에서는 이미 한 장 뺐어요.</p>
      ) : removing ? (
        <>
          <p className="small">뺄 카드를 누르세요(💰 {shop.removePrice}).</p>
          <div className="adv-deck-grid">
            {run.deck.map((d) => (
              <CardView key={d.uid} card={d.card} size="sm" onClick={() => { onUpdate(removeCard(run, d.uid)); setRemoving(false); }} />
            ))}
          </div>
          <button onClick={() => setRemoving(false)}>취소</button>
        </>
      ) : (
        <button disabled={run.gold < shop.removePrice || run.deck.length <= 8} onClick={() => setRemoving(true)}>
          덱에서 1장 빼기 💰 {shop.removePrice}
        </button>
      )}
      <div className="row">
        <button className="primary" onClick={() => onUpdate(leave(run))}>상점 떠나기</button>
      </div>
    </div>
  );
}

function CampView({ run, onUpdate }: { run: Run; onUpdate: (r: Run) => void }) {
  const [upgrading, setUpgrading] = useState(false);
  useBack(upgrading, () => setUpgrading(false));
  const [hover, setHover] = useState<string | null>(null);
  if (run.screen.kind !== 'camp') return null;
  const sc = run.screen;
  const heal = Math.round(run.maxHp * (run.relics.includes('herbs') ? 0.45 : 0.3));
  const hovered = run.deck.find((d) => d.uid === hover);
  return (
    <div className="adv-panel">
      <h2>🔥 모닥불</h2>
      {sc.done ? (
        <p>{sc.done}했어요.</p>
      ) : upgrading ? (
        <>
          <p className="small">강화할 카드를 누르세요. 유닛·장비는 +1/+1, 마법은 효과가 커지거나 코스트가 줄어요.</p>
          <div className="adv-upgrade">
            <div className="adv-deck-grid">
              {run.deck.map((d) => (
                <div key={d.uid} onMouseEnter={() => setHover(d.uid)}>
                  <CardView card={d.card} size="sm" dim={d.upgraded} onClick={d.upgraded ? undefined : () => { onUpdate(campUpgrade(run, d.uid)); setUpgrading(false); }} />
                </div>
              ))}
            </div>
            {hovered && !hovered.upgraded && (
              <div className="adv-upgrade-preview">
                <CardView card={hovered.card} size="sm" />
                <span>→</span>
                <CardView card={upgradeCard(hovered.card)} size="sm" />
              </div>
            )}
          </div>
          <button onClick={() => setUpgrading(false)}>취소</button>
        </>
      ) : (
        <div className="adv-event-choices">
          <button onClick={() => onUpdate(campRest(run))} disabled={run.hp >= run.maxHp}>
            <b>쉬기</b>
            <small>체력 {heal} 회복({run.hp} → {Math.min(run.maxHp, run.hp + heal)})</small>
          </button>
          <button onClick={() => setUpgrading(true)} disabled={run.deck.every((d) => d.upgraded)}>
            <b>카드 강화</b>
            <small>1장을 골라 강화(★)</small>
          </button>
        </div>
      )}
      <div className="row">
        <button className={sc.done ? 'primary' : ''} onClick={() => onUpdate(leave(run))}>
          {sc.done ? '길을 떠나기' : '그냥 떠나기'}
        </button>
      </div>
    </div>
  );
}

function LevelUpView({ run, onUpdate }: { run: Run; onUpdate: (r: Run) => void }) {
  if (run.screen.kind !== 'levelup') return null;
  const sc = run.screen;
  return (
    <div className="adv-panel">
      <h2>⬆️ 레벨 {run.level}!</h2>
      <h3>능력치 {sc.points}점 남음</h3>
      <div className="adv-stat-pick">
        {STAT_IDS.map((k: StatId) => (
          <button key={k} disabled={sc.points <= 0} onClick={() => onUpdate(spendPoint(run, k))} title={STAT_HELP[k]}>
            {STAT_ICON[k]} {STAT_LABEL[k]} <b>{run.stats[k]}</b> +1
            <small>{STAT_HELP[k]}</small>
          </button>
        ))}
      </div>
      <h3>보상 하나</h3>
      <div className="adv-event-choices">
        <button disabled={sc.rewarded} onClick={() => onUpdate(levelReward(run, 'hp'))}>
          <b>❤️ 최대 체력 +3</b>
          <small>체력도 3 회복</small>
        </button>
        {sc.offers.map((t) => (
          <button key={t} disabled={sc.rewarded} onClick={() => onUpdate(levelReward(run, t))}>
            <b>특성: {TRAITS[t].name}</b>
            <small>{TRAITS[t].text}</small>
          </button>
        ))}
      </div>
      <button className="primary" disabled={sc.points > 0 || !sc.rewarded} onClick={() => onUpdate(finishLevelUp(run))}>
        완료
      </button>
    </div>
  );
}

