import { ruleTerms } from '../engine/terms';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { useBack } from './back';
import { aiNextAction } from '../engine/ai';
import { llmNextAction } from '../ai/llmOpponent';
import { DIFFICULTY_INFO, STYLE_INFO, type AiProfile } from '../engine/aiBrain';
import { pickLine, type LineEvent } from '../ai/personas';
import { AiOpponentSetup, loadAiChoice, resolveAi, type AiChoice, type ResolvedAi } from './AiOpponentSetup';
import type { Page } from './App';
import { DebugPanel } from './DebugPanel';
import { SavedBattles } from './SavedBattles';
import { autosave, flushAutosave, saveSlot, type BattleSnapshot } from '../store/battleSave';
import { captureRects, playBattleFx, type Rects } from '../fx/battleFx';
import { playSound } from '../fx/sound';
import { backgroundCss, BG_PRESETS } from './backgrounds';
import { updateSettings } from '../store/settings';
import { useSettings } from '../store/settings';
import { useUsage } from '../store/usage';
import { isUnit } from '../engine/budget';
import { autoAce, autoComplete, validateDeck } from '../engine/deck';
import { needsChoice } from '../engine/designer';
import {
  actor,
  applyAction,
  attackTargets,
  autoTributes,
  blockers,
  canAttack,
  canEvolve,
  canSet,
  evolveWait,
  styleOf,
  tributesNeeded,
  canPlay,
  canUseSkill,
  choiceTargets,
  createGame,
  effectiveCost,
  findUnit,
  playableSlots,
  playTargets,
  type GameAction,
  type GameState,
  type PlayerId,
  type PlayerSetup,
  type Row,
  type TargetRef,
  type Unit,
  units,
} from '../engine/game';
import { effectText, ELEMENT_COLOR, ELEMENT_LABEL } from '../engine/labels';
import { faceText } from '../engine/dice';
import { seedFrom } from '../engine/rng';
import type { Card, Element } from '../engine/types';
import { SAMPLE_LEADERS } from '../data/samples';
import { useApp } from '../store/store';
import { CardView } from './CardView';
import { HandFan, type HandItem } from './HandFan';
import { aceCard, aceLeader, allCards, allDecks, allLeaders, allPlayers, allPresets, cardMap, sampleCards, sampleDecks } from './lookup';
import { STARTER_DECKS } from '../data/coreSamples';
import { TUTORIALS, tutorialGame } from '../data/tutorials';
import { MUTATORS } from '../data/mutators';
import { ruleSummary } from './RulesPage';

type DeckChoice = { kind: 'deck'; deckId: string } | { kind: 'sample'; leaderId: string };

interface Seat {
  name: string;
  choice: DeckChoice;
}

/** 이름 끝 글자에 맞는 '이/가' */
function josaIGa(name: string): string {
  const c = name.trim().charCodeAt(name.trim().length - 1);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 ? '이' : '가';
  return '이(가)';
}

export function BattlePage({ go }: { go: (p: Page) => void }) {
  const app = useApp();
  const [aiChoice, setAiChoice] = useState<AiChoice>(loadAiChoice);
  const [ai, setAi] = useState<ResolvedAi | null>(null);
  const [startError, setStartError] = useState('');
  const settingsTop = useSettings();
  const [tutGame, setTutGame] = useState<GameState | null>(null);
  const [gameNo, setGameNo] = useState(0);
  const [allowUndo, setAllowUndo] = useState(() => localStorage.getItem('artforge.undo.v1') === '1');
  const presets = allPresets(app);
  const leaders = allLeaders(app);
  const [mode, setMode] = useState<'ai' | 'hotseat'>('ai');
  const [presetId, setPresetId] = useState(presets[0].id);
  const [seats, setSeats0] = useState<[Seat, Seat]>(() => {
    // 마지막에 고른 내 덱을 기억합니다(지워진 덱이면 첫 덱)
    let mine: DeckChoice = app.decks[0] ? { kind: 'deck', deckId: app.decks[0].id } : { kind: 'deck', deckId: STARTER_DECKS[0].id };
    try {
      const saved = JSON.parse(localStorage.getItem('artforge.myDeck.v1') ?? 'null') as DeckChoice | null;
      if (saved?.kind === 'deck' && allDecks(app).some((d) => d.id === saved.deckId)) mine = saved;
    } catch {
      /* 무시 */
    }
    // 상대는 내 덱과 다른 스타터 덱
    const others = STARTER_DECKS.filter((d) => mine.kind !== 'deck' || d.id !== mine.deckId);
    const foeDeck = others[Math.floor(Math.random() * others.length)] ?? STARTER_DECKS[0];
    return [
      { name: '나', choice: mine },
      { name: 'AI', choice: { kind: 'deck', deckId: foeDeck.id } },
    ];
  });
  const setSeats = (next: [Seat, Seat]) => {
    setSeats0(next);
    localStorage.setItem('artforge.myDeck.v1', JSON.stringify(next[0].choice));
  };
  const [game, setGame] = useState<GameState | null>(null);
  // 이어하기·불러오기로 시작한 대전: 되돌리기 기록과 되돌리기 허용 여부를 저장한 그대로
  const [session, setSession] = useState<{ allowUndo: boolean; history: GameState[]; turnStarts: GameState[] } | null>(null);
  const [resumeNote, setResumeNote] = useState('');
  const rules = presets.find((p) => p.id === presetId)!.rules;

  const resolveSeat = (s: Seat, salt: number): { setup?: PlayerSetup; errors: string[] } => {
    if (s.choice.kind === 'sample') {
      const choice = s.choice;
      const leader = leaders.find((l) => l.id === choice.leaderId) ?? SAMPLE_LEADERS[0];
      const second = pickSecondary(leader.element, salt);
      const deck = autoComplete([], sampleCards(), leader, rules.core ? null : second, rules, salt);
      return { setup: { name: s.name, leader, deck, ace: rules.core ? autoAce(deck) : undefined }, errors: validateDeck(deck, leader, second, rules).errors };
    }
    const choice = s.choice;
    const deck = allDecks(app).find((d) => d.id === choice.deckId);
    if (!deck) return { errors: ['덱을 찾을 수 없습니다'] };
    const leader = leaders.find((l) => l.id === deck.leaderId) ?? SAMPLE_LEADERS[0];
    const map = cardMap(app);
    const cards = deck.cardIds.map((id) => map.get(id)).filter((c): c is Card => !!c);
    const rep = validateDeck(cards, leader, deck.secondary, rules);
    const ace = rules.core ? (deck.aceId && cards.some((c) => c.id === deck.aceId) ? deck.aceId : autoAce(cards)) : undefined;
    return { setup: { name: s.name, leader, deck: cards, ace }, errors: rep.errors };
  };

  const r0 = resolveSeat(seats[0], 11);
  const r1 = resolveSeat(seats[1], 29);

  const pickedPlayer = aiChoice.personaId === 'random' ? null : allPlayers(app).find((p) => p.id === aiChoice.personaId);
  const overrideDeck =
    mode === 'ai' && aiChoice.useDeck && pickedPlayer?.deckId ? allDecks(app).find((d) => d.id === pickedPlayer.deckId) : undefined;
  // 기억된 상대(새로고침 후 등)도 자기 덱에 맞는 규칙으로 맞춰 줍니다
  const overridePreset = overrideDeck?.presetId;
  useEffect(() => {
    if (overridePreset && presets.some((p) => p.id === overridePreset)) setPresetId(overridePreset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overridePreset]);
  if (tutGame)
    return (
      <Board
        key={tutGame.tutorial}
        initial={tutGame}
        mode="ai"
        aiProfile={TUTORIALS.find((t) => t.n === tutGame.tutorial)?.profile}
        onExit={() => setTutGame(null)}
        persist={() => {}}
        finishLabel={tutGame.tutorial! < 3 ? '다음 튜토리얼' : '끝내기'}
        onFinish={(st) => {
          const n = st.tutorial ?? 1;
          if (st.winner === 0 && n < 3) setTutGame(tutorialGame(TUTORIALS[n], seats[0].name || '나'));
          else if (st.winner !== 0) setTutGame(tutorialGame(TUTORIALS[n - 1], seats[0].name || '나'));
          else setTutGame(null);
        }}
      />
    );
  if (game)
    return (
      <Board
        key={gameNo}
        initial={game}
        onRematch={session ? undefined : startBattle}
        mode={mode}
        ai={mode === 'ai' ? ai ?? undefined : undefined}
        allowUndo={session ? session.allowUndo : allowUndo}
        resume={session ?? undefined}
        note={resumeNote}
        onExit={() => {
          setGame(null);
          setSession(null);
          setResumeNote('');
        }}
      />
    );

  const resumeFrom = (snap: BattleSnapshot) => {
    setMode(snap.mode);
    let note = '';
    if (snap.mode === 'ai' && snap.ai) {
      const model = snap.ai.modelId ? app.models.find((m) => m.id === snap.ai!.modelId) ?? null : null;
      if (snap.ai.modelId && !model) note = '저장할 때 쓰던 AI 모델이 이 기기에 없어 기본 AI로 이어 갑니다.';
      setAi({ persona: snap.ai.persona, profile: snap.ai.profile, model });
    } else setAi(null);
    setSession({ allowUndo: snap.allowUndo, history: snap.history, turnStarts: snap.turnStarts });
    setResumeNote(note);
    setGame(snap.state);
  };

  const canStart = !!r0.setup && !!r1.setup && r0.errors.length === 0 && r1.errors.length === 0;
  function startBattle() {
          const a = { ...r0.setup!, isAI: false };
          const b = { ...r1.setup!, isAI: mode === 'ai' };
          let foe = b;
          if (mode === 'ai') {
            // 랜덤 상대는 지금 규칙에 맞는 덱을 가진(또는 덱이 없는) 플레이어 중에서 고릅니다
            const pool =
              aiChoice.personaId === 'random' && aiChoice.useDeck
                ? allPlayers(app).filter((p) => !p.deckId || !allDecks(app).some((d) => d.id === p.deckId) || resolveSeat({ name: '', choice: { kind: 'deck', deckId: p.deckId } }, 29).errors.length === 0)
                : allPlayers(app);
            const resolved = resolveAi(aiChoice, app.models, pool.length ? pool : allPlayers(app));
            const ownDeck = aiChoice.useDeck && resolved.persona.deckId && allDecks(app).some((d) => d.id === resolved.persona.deckId);
            if (ownDeck) {
              const r = resolveSeat({ name: seats[1].name, choice: { kind: 'deck', deckId: resolved.persona.deckId! } }, 29);
              if (!r.setup || r.errors.length) {
                setStartError(`${resolved.persona.name}의 덱이 지금 규칙에 맞지 않습니다: ${r.errors.join(', ')} · 다른 규칙을 고르거나 "플레이어의 덱 사용"을 끄세요.`);
                return;
              }
              foe = { ...r.setup, isAI: true };
            }
            setAi(resolved);
            foe.name = `${resolved.persona.emoji} ${resolved.persona.name}`;
          }
          // 코어: 리더 칸 작은 글씨는 덱 이름으로(상대 이름과 리더 이름이 달라 헷갈리지 않게)
          if (rules.core) {
            const dn = (i: 0 | 1) => (seats[i].choice.kind === 'deck' ? allDecks(app).find((d) => d.id === (seats[i].choice as { deckId: string }).deckId)?.name : undefined);
            // 에이스 카드가 리더의 얼굴과 이름이 됩니다(능력은 없음)
            const n0 = dn(0);
            const n1 = foe === b ? dn(1) : undefined;
            a.leader = aceLeader(a.leader, aceCard(a.deck, a.ace), n0);
            const foeAce = aceCard(foe.deck, foe.ace);
            foe.leader = aceLeader(foe.leader, foeAce, n1);
            if (mode === 'ai' && !foeAce) foe.leader = { ...foe.leader, emoji: foe.name.split(' ')[0] };
          }
          setStartError('');
          setSession(null);
          setResumeNote('');
          setGame(createGame(rules, a, foe, seedFrom(String(Date.now()))));
          setGameNo((x) => x + 1);
  }
  const deckSelect = (i: 0 | 1) => (
    <select
      value={seats[i].choice.kind === 'deck' ? `deck:${seats[i].choice.deckId}` : `sample:${seats[i].choice.leaderId}`}
      onChange={(e) => {
        const [k, id] = e.target.value.split(':');
        const choice: DeckChoice = k === 'deck' ? { kind: 'deck', deckId: id } : { kind: 'sample', leaderId: id };
        const next: [Seat, Seat] = [...seats] as [Seat, Seat];
        next[i] = { ...seats[i], choice };
        setSeats(next);
        // 샘플 덱에는 어울리는 규칙이 있으니 같이 맞춰 줍니다
        const picked = k === 'deck' ? allDecks(app).find((d) => d.id === id) : undefined;
        if (picked?.presetId && presets.some((p) => p.id === picked.presetId)) setPresetId(picked.presetId);
      }}
    >
      <optgroup label="내 덱">
        {app.decks.map((d) => (
          <option key={d.id} value={`deck:${d.id}`}>{d.name}</option>
        ))}
      </optgroup>
      <optgroup label="스타터·샘플 덱">
        {sampleDecks().map((d) => (
          <option key={d.id} value={`deck:${d.id}`}>
            {d.name} ({presets.find((p) => p.id === d.presetId)?.name ?? ''})
          </option>
        ))}
      </optgroup>
{!rules.core && (
            <optgroup label="리더별 자동 구성 (현재 규칙에 맞춰)">
        {leaders.map((l) => (
          <option key={l.id} value={`sample:${l.id}`}>{l.name} ({ELEMENT_LABEL[l.element]})</option>
        ))}
      </optgroup>
      )}
    </select>
  );
  const seatEditor = (i: 0 | 1, r: { errors: string[] }) => (
    <div className="box seat">
      {i === 1 && overrideDeck && <p className="notice small">{pickedPlayer!.name}은(는) 자기 덱 “{overrideDeck.name}”을 씁니다. 아래 덱은 “플레이어의 덱 사용”을 끄면 씁니다.</p>}
      {i === 1 && mode === 'ai' && aiChoice.useDeck && aiChoice.personaId === 'random' && <p className="muted small">랜덤 상대는 자기 덱이 있으면 그 덱을 씁니다.</p>}
      <label>
        이름
        <input value={seats[i].name} onChange={(e) => setSeats(i === 0 ? [{ ...seats[0], name: e.target.value }, seats[1]] : [seats[0], { ...seats[1], name: e.target.value }])} />
      </label>
      <label>
        덱
        {deckSelect(i)}
      </label>
      {r.errors.map((e) => (
        <div key={e} className="error">{e}</div>
      ))}
    </div>
  );

  return (
    <div className="page">
      <h2>대전</h2>
      <div className={`tut-box ${settingsTop.tutorialDone >= 3 ? 'done' : ''}`}>
        <b>🎓 튜토리얼</b>
        <small className="muted">
          {settingsTop.tutorialDone >= 3 ? ' 모두 마쳤어요.' : ' 처음이라면 세 판으로 규칙을 익혀 보세요. 한 판에 3~5분.'}
        </small>
        <div className="row wrap">
          {TUTORIALS.map((t) => (
            <button
              key={t.n}
              className={t.n === settingsTop.tutorialDone + 1 ? 'primary' : ''}
              onClick={() => setTutGame(tutorialGame(t, seats[0].name || '나'))}
            >
              {settingsTop.tutorialDone >= t.n ? '✓ ' : ''}{t.n}. {t.title}
            </button>
          ))}
        </div>
      </div>
      <SavedBattles onResume={resumeFrom} />
      <div className="quick-start box">
        <div className="mode-switch">
          <button className={mode === 'ai' ? 'on' : ''} onClick={() => setMode('ai')}>AI 대전 <small>성격·난이도 선택</small></button>
          <button className={mode === 'hotseat' ? 'on' : ''} onClick={() => setMode('hotseat')}>핫시트 2인 <small>한 기기에서 번갈아</small></button>
        </div>
        <div className="quick-row">
          <label>
            내 덱
            {deckSelect(0)}
          </label>
          <span className="quick-vs">VS</span>
          {mode === 'ai' ? (
            <span className="quick-foe">{aiChoice.personaId === 'random' ? '🎲 랜덤 상대' : (() => { const pl = allPlayers(app).find((p) => p.id === aiChoice.personaId); return pl ? `${pl.emoji} ${pl.name}` : '상대'; })()}<small>{overrideDeck ? ` · ${overrideDeck.name}` : ''}</small></span>
          ) : (
            <label>
              상대 덱
              {deckSelect(1)}
            </label>
          )}
        </div>
        {[...r0.errors, ...r1.errors].map((e) => (
          <div key={e} className="error small">{e}</div>
        ))}
        {startError && <p className="error">{startError}</p>}
        <button className="primary big" disabled={!canStart} onClick={startBattle}>
          대전 시작
        </button>
      </div>
      <details className="more-setup">
        <summary>대전 설정 더 보기 <small className="muted">상대 고르기 · 이름 · 배경 · 되돌리기</small></summary>
      <div className="row">
        {presets.length > 1 && <label>
          규칙
          <select value={presetId} onChange={(e) => setPresetId(e.target.value)}>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>}
      </div>
      <label>
        배경
        <select value={settingsTop.background} onChange={(e) => updateSettings({ background: e.target.value })}>
          {BG_PRESETS.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
          {app.backgrounds.map((b) => (
            <option key={b.id} value={`custom:${b.id}`}>내 그림: {b.name}</option>
          ))}
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={allowUndo}
          onChange={(e) => {
            setAllowUndo(e.target.checked);
            localStorage.setItem('artforge.undo.v1', e.target.checked ? '1' : '0');
          }}
        />
        되돌리기 허용 <small>(연습용: 방금 한 수 또는 지난 턴으로. 드로우·무작위 결과는 그대로 다시 나옵니다)</small>
      </label>
      <p className="muted">{presets.find((p) => p.id === presetId)!.description}</p>
      <p className="small">{ruleSummary(rules)}</p>
      {mode === 'ai' && (
        <AiOpponentSetup
          value={aiChoice}
          onChange={(c) => {
            // 플레이어 덱에 어울리는 규칙이 있으면 같이 맞춰 줍니다
            const pl = allPlayers(app).find((p) => p.id === c.personaId);
            const d = c.useDeck && pl?.deckId ? allDecks(app).find((x) => x.id === pl.deckId) : undefined;
            if (d?.presetId && presets.some((p) => p.id === d.presetId)) setPresetId(d.presetId);
            setAiChoice(c);
          }}
          models={app.models}
          players={allPlayers(app)}
          deckName={(id) => allDecks(app).find((d) => d.id === id)?.name}
          goModels={() => go('models')}
          goPlayers={() => go('players')}
        />
      )}
      <div className="seats">
        {seatEditor(0, r0)}
        <div className="vs">VS</div>
        {seatEditor(1, r1)}
      </div>
        <p className="muted small">온라인 친구 대전(방 코드)은 대전 서버가 필요해 다음 단계에서 추가됩니다. 카드 수: 내 카드 {app.cards.length}장 + 샘플 {allCards(app).length - app.cards.length}장</p>
      </details>
    </div>
  );
}

function pickSecondary(el: Element, salt: number): Element | null {
  const order: Element[] = ['fire', 'water', 'forest', 'light', 'shadow', 'steel'];
  const others = order.filter((x) => x !== el);
  return others[salt % others.length];
}

// ───────────────────────── 전장

type Sel =
  | { kind: 'hand'; iid: string; slot?: { row: Row; index: number } }
  | { kind: 'unit'; uid: string }
  | { kind: 'skill' }
  | null;

const key = (t: TargetRef) => (t.kind === 'leader' ? `L${t.player}` : `U${t.uid}`);

export function Board({
  initial,
  mode,
  ai,
  allowUndo,
  resume,
  note,
  onExit,
  persist,
  onFinish,
  finishLabel,
  aiProfile,
  onRematch,
}: {
  initial: GameState;
  mode: 'ai' | 'hotseat';
  ai?: ResolvedAi;
  allowUndo?: boolean;
  resume?: { history: GameState[]; turnStarts: GameState[] };
  note?: string;
  onExit: () => void;
  /** 주면 대전 자동 저장 대신 이 함수로 저장(모험 모드). 수동 저장 버튼도 숨김 */
  persist?: (snap: { state: GameState; history: GameState[]; turnStarts: GameState[] }) => void;
  /** 승패가 나면 결과 창 버튼이 이 함수를 부름 */
  onFinish?: (s: GameState) => void;
  finishLabel?: string;
  /** 모델 없는 기본 AI의 성향·난이도(튜토리얼) */
  aiProfile?: AiProfile;
  /** 결과 창의 '다시 하기': 같은 덱·상대로 새 판 */
  onRematch?: () => void;
}) {
  const [s, setS] = useState(initial);
  const [sel, setSel] = useState<Sel>(null);
  const [err, setErr] = useState('');
  const [handoff, setHandoff] = useState(mode === 'hotseat');
  // AI 대전은 시간 제한 없이 천천히 둘 수 있게 합니다(사람끼리 대전에서만 턴 타이머)
  const turnSec = s.players.some((p) => p.isAI) ? 0 : s.rules.turnSeconds;
  const [left, setLeft] = useState(turnSec);
  const logRef = useRef<HTMLDivElement>(null);
  const mobile = useMedia('(max-width: 800px), (max-height: 520px), (orientation: portrait) and (max-width: 1100px)');
  const land = useMedia('(orientation: landscape) and (max-height: 520px)');
  const [peek, setPeek] = useState<Card | null>(null);
  // 플레이 기록 한 줄에 나온 카드들(여럿이면 탭으로 바꿔 봄)
  const [peekMore, setPeekMore] = useState<Card[]>([]);
  const settings = useSettings();
  const gameStart = useRef(Date.now());
  const { entries: usageEntries } = useUsage();
  const gameTokens = useMemo(() => {
    const list = usageEntries.filter((e) => e.ts >= gameStart.current && e.purpose === 'battle');
    return { calls: list.length, input: list.reduce((a, e) => a + e.input, 0), output: list.reduce((a, e) => a + e.output, 0) };
  }, [usageEntries]);
  const app = useApp();
  const bgStyle = { background: `linear-gradient(rgba(0,0,0,${settings.bgDim}), rgba(0,0,0,${settings.bgDim})), ${backgroundCss(settings.background, app.backgrounds)}` };
  const tokenLine = ai?.model ? `이번 대전 AI 모델: ${gameTokens.calls}회 호출 · 입력 ${gameTokens.input.toLocaleString()} · 출력 ${gameTokens.output.toLocaleString()} 토큰` : '';
  const [menu, setMenu] = useState(false);

  // 모바일 대전 중에는 상단 메뉴·바닥글을 숨기고 화면 전체를 씁니다
  useEffect(() => {
    document.body.classList.add('in-battle');
    return () => document.body.classList.remove('in-battle');
  }, []);

  const human = (p: PlayerId) => !s.players[p].isAI;
  // 시점: 핫시트면 지금 차례인 사람, AI 대전이면 0번(사람)
  const who = actor(s); // 막기 선택 중이면 막는 쪽
  const style = styleOf(s);
  const k = s.rules.statScale ?? 1;
  const me: PlayerId = mode === 'hotseat' ? who : 0;
  const foe: PlayerId = me === 0 ? 1 : 0;
  const myTurn = who === me && human(who) && s.winner === null;
  const core = !!s.rules.core;

  // ───── 코어 규칙: 멀리건(첫 내 턴에 한 번), 에이스 각성 연출
  const [mullSel, setMullSel] = useState<string[]>([]);
  const awakenSeq = useRef(initial.awaken?.seq ?? 0);
  const [awaken, setAwaken] = useState<{ card: Card; name: string; mine: boolean } | null>(null);
  // 각성 연출이 떠 있는 동안에는 AI가 다음 행동을 하지 않습니다(같은 렌더에서 바로 알 수 있게 ref로도 표시)
  const awakenShowing = useRef(false);
  useEffect(() => {
    const a = s.awaken;
    if (!a || a.seq <= awakenSeq.current) return;
    awakenSeq.current = a.seq;
    const u = findUnit(s, a.uid)?.unit;
    if (!u) return;
    awakenShowing.current = true;
    setAwaken({ card: u.card, name: s.players[a.player].name, mine: a.player === me || mode === 'hotseat' });
    if (settings.sound) playSound('light', settings.volume);
    const t = setTimeout(() => closeAwaken(), 2400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.awaken?.seq]);

  function closeAwaken() {
    awakenShowing.current = false;
    setAwaken(null);
  }

  const act = (a: GameAction) => {
    if (!timerFiring.current && !s.players[actor(s)].isAI) timeouts.current = 0;
    try {
      const next = applyAction(s, a);
      lastAction.current = a;
      fxAction.current = { from: s, action: a };
      if (allowUndo) history.current.push(s);
      setS(next);
      setSel(null);
      setErr('');
      if (mode === 'hotseat' && next.winner === null && (a.type === 'endTurn' || actor(next) !== actor(s))) setHandoff(true);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  // ───── AI 상대: 대사와 차례 진행
  const [bubble, setBubble] = useState<{ text: string; n: number } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const aiState = useRef({ turn: -1, calls: 0, failures: 0, useModel: !!ai?.model, spoke: false, lowSaid: false });
  const lastAction = useRef<GameAction | null>(null);
  const prevState = useRef<GameState>(initial);
  const say = (text: string) => setBubble((b) => ({ text, n: (b?.n ?? 0) + 1 }));
  useEffect(() => {
    if (!bubble) return;
    const t = setTimeout(() => setBubble(null), 3800);
    return () => clearTimeout(t);
  }, [bubble]);
  useEffect(() => {
    if (ai) say(pickLine(ai.persona, 'greet', Math.random()));
  }, []);

  // ───── 타격감: 상태가 바뀔 때마다 이펙트·사운드
  const boardRef = useRef<HTMLDivElement>(null);
  // ───── 주사위: 새로 굴린 결과를 잠깐 보여 줍니다(결과는 게임 시드로 이미 정해져 있고, 화면은 보여 주기만)
  const [dice, setDice] = useState<{ seq: number; lines: string[]; rolls: NonNullable<GameState['rollFeed']>; upset?: string } | null>(null);
  const [clash, setClash] = useState<{ seq: number; tags: { x: number; y: number; text: string; cls: string }[] } | null>(null);
  const clashSeq = useRef(initial.lastClash?.seq ?? 0);
  // 동시 굴림 배율: 각 유닛 위에 배율을 띄웁니다
  useEffect(() => {
    const c = s.lastClash;
    const seq = c?.seq ?? 0;
    const fresh = seq > clashSeq.current;
    clashSeq.current = seq;
    if (!fresh || !c) return;
    const root = boardRef.current;
    const tags: { x: number; y: number; text: string; cls: string }[] = [];
    const place = (uid: string, text: string, cls: string) => {
      const el = root?.querySelector(`[data-uid="${uid}"]`) ?? fxRects.current.get(`U${uid}`);
      const r = el instanceof Element ? el.getBoundingClientRect() : (el as DOMRect | undefined);
      if (r) tags.push({ x: r.left + r.width / 2, y: r.top + r.height * 0.3, text, cls });
    };
    for (const h of c.hits) place(h.uid, `×${h.mult}`, h.mult > 1 ? 'up' : h.mult < 1 ? 'down' : '');
    if (c.comeback) place(c.comeback.victim, c.comeback.barrier ? '방벽 파괴!' : '역전 일격!', 'upset');
    setClash({ seq, tags });
    const t = setTimeout(() => setClash((x) => (x?.seq === seq ? null : x)), 1800);
    return () => clearTimeout(t);
  }, [s]);
  const clashTags = clash && (
    <div className="clash-tags" key={clash.seq} aria-hidden>
      {clash.tags.map((t, i) => (
        <span key={i} className={`clash-tag ${t.cls}`} style={{ left: t.x, top: t.y }}>
          {t.text}
        </span>
      ))}
    </div>
  );
  const diceSeq = useRef(initial.lastRoll?.seq ?? 0);
  useEffect(() => {
    const seq = s.lastRoll?.seq ?? 0;
    const fresh = seq - diceSeq.current;
    diceSeq.current = seq;
    if (fresh <= 0) return;
    const lines: string[] = [];
    let found = 0;
    for (let i = s.log.length - 1; i >= 0 && found < fresh; i--) {
      const l = s.log[i];
      if (l.startsWith('🎲')) found++;
      if (l.startsWith('🎲') || l.startsWith('🍀') || l.startsWith('→') || l.startsWith('공방 대결') || l.startsWith('배율:') || l.startsWith('⚡') || l.includes('승리 토큰')) lines.unshift(l);
    }
    const prevSeq = seq - fresh;
    const rolls = (s.rollFeed ?? []).filter((r) => r.seq > prevSeq).slice(-4);
    setDice({ seq, lines: lines.slice(-6), rolls, upset: lines.find((l) => l.startsWith('⚡')) });
    const t = setTimeout(() => setDice((d) => (d?.seq === seq ? null : d)), 2800);
    return () => clearTimeout(t);
  }, [s]);
  const diceToast = dice && (
    <div key={dice.seq} className="dice-toast" role="status" onClick={() => setDice(null)}>
      {dice.upset && <div className="upset-banner">⚡ 역전 일격!</div>}
      <div className="dice-groups">
        {(dice.rolls.length ? dice.rolls : s.lastRoll ? [s.lastRoll] : []).map((r) => (
          <div key={r.seq} className={`dice-group ${r.who === me ? 'mine' : 'theirs'}`}>
            <div className="dice-faces">
              {r.faces.slice(0, 10).map((f, i) => (
                <span key={i} className="die-face">{faceText(f)}</span>
              ))}
            </div>
            <small>{s.players[r.who].name}</small>
          </div>
        ))}
      </div>
      {dice.lines.filter((l) => !l.startsWith('🎲')).map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  );

  const fxPrev = useRef<GameState>(initial);
  const fxAction = useRef<{ from: GameState; action: GameAction } | null>(null);
  const fxSkip = useRef(false);
  const fxRects = useRef<Rects>(new Map());
  const fxSettings = useRef(settings);
  fxSettings.current = settings;
  const cardFxRef = useRef(app.cardFx);
  cardFxRef.current = app.cardFx;
  useEffect(() => {
    const prev = fxPrev.current;
    fxPrev.current = s;
    if (prev !== s && !fxSkip.current) {
      const fa = fxAction.current;
      try {
        playBattleFx(prev, s, fa && fa.from === prev ? fa.action : undefined, { root: boardRef.current, rects: fxRects.current, settings: fxSettings.current, cardFx: cardFxRef.current, me, scale: s.rules.statScale ?? 1 });
      } catch (e) {
        console.warn('fx', e);
      }
    }
    fxSkip.current = false;
    fxRects.current = new Map();
    captureRects(boardRef.current, fxRects.current);
  }, [s, mobile, land]);

  // 방금 일어난 일에 성격대로 반응(모델이 이미 말했으면 생략)
  useEffect(() => {
    const prev = prevState.current;
    prevState.current = s;
    if (!ai || prev === s) return;
    const st = aiState.current;
    if (st.spoke) {
      st.spoke = false;
      return;
    }
    const aiId = s.players.findIndex((p) => p.isAI) as PlayerId;
    if (aiId < 0) return;
    const A = s.players[aiId];
    const a = lastAction.current;
    const actor = prev.current;
    const roll = Math.random();
    let ev: LineEvent | null = null;
    let chance = 1;
    if (s.winner !== null) ev = s.winner === aiId ? 'win' : 'lose';
    else if (A.hp <= 10 && !st.lowSaid) {
      ev = 'low';
      st.lowSaid = true;
    } else if (actor !== aiId) {
      if (prev.players[aiId].hp + prev.players[aiId].armor - (A.hp + A.armor) >= 4) [ev, chance] = ['hurt', 0.7];
    } else if (a?.type === 'play') {
      const hc = prev.players[aiId].hand.find((h) => h.iid === a.iid);
      if (hc && hc.card.cost >= 6) ev = 'big';
      else [ev, chance] = ['play', 0.25];
    } else if (a?.type === 'attack') {
      if (a.target.kind === 'leader') [ev, chance] = ['face', 0.35];
      else if (!findUnit(s, a.target.uid)) [ev, chance] = ['kill', 0.45];
    } else if (a?.type === 'skill') [ev, chance] = ['skill', 0.5];
    else if (a?.type === 'endTurn') [ev, chance] = ['endTurn', 0.2];
    if (ev && roll < chance) say(pickLine(ai.persona, ev, Math.random()));
  }, [s]);

  // ───── 되돌리기: 행동 직전 상태를 통째로 저장해 두었다가 돌아갑니다(난수 상태도 함께라 다시 굴려지지 않음)
  const history = useRef<GameState[]>(resume?.history ?? []);
  const turnStarts = useRef<GameState[]>(resume?.turnStarts ?? []);

  // ───── PC 화면: 브라우저 높이에 맞춰 카드 크기를 정해 스크롤 없이 한 화면에
  useEffect(() => {
    if (mobile) return;
    let raf = 0;
    const fit = (round = 0) => {
      const el = boardRef.current;
      const main = el?.querySelector<HTMLElement>('.battle-main');
      if (!el || !main) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.height = `${Math.max(360, window.innerHeight - top)}px`;
      const cur = parseFloat(el.style.getPropertyValue('--uh')) || 144;
      const kids = Array.from(main.children) as HTMLElement[];
      const bottom = kids.reduce((m, k) => Math.max(m, k.getBoundingClientRect().bottom), 0);
      const over = bottom - (el.getBoundingClientRect().bottom - 8);
      let next = cur;
      if (over > 0) next = cur - over / 5.4 - 1;
      else if (over < -10 && cur < 210) next = Math.min(210, cur + -over / 5.4 - 1);
      // 폭도 맞춥니다(태블릿 세로처럼 좁고 긴 화면에서 전장이 옆으로 넘치지 않게)
      const field = main.querySelector<HTMLElement>('.board-row.field');
      if (field) {
        const cols = field.children.length || 5;
        next = Math.min(next, Math.floor((main.clientWidth - 16 - 6 * (cols - 1)) / (cols * 0.667)));
      }
      next = Math.max(64, Math.min(210, Math.floor(next)));
      // 아주 낮은 창: 최소 크기로도 넘치면 잘리지 않게 세로 스크롤 허용
      el.classList.toggle('fit-scroll', cur <= 64 && over > 0);
      if (next !== cur || round === 0) {
        el.style.setProperty('--uh', `${next}px`);
        if (round < 4) raf = requestAnimationFrame(() => fit(round + 1));
      }
    };
    fit();
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => fit());
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [mobile, s.players[0].hand.length, s.players[1].hand.length, sel, s.pending, err, settings.debug]);

  // ───── 저장: 행동마다 자동 저장(튕기거나 나가도 이어하기), 수동 저장 슬롯
  const snap = (): BattleSnapshot => ({
    mode,
    state: s,
    history: history.current,
    turnStarts: turnStarts.current,
    ai: ai ? { persona: ai.persona, profile: ai.profile, modelId: ai.model?.id ?? null } : null,
    allowUndo: !!allowUndo,
  });
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const persistRef = useRef(persist);
  persistRef.current = persist;
  useEffect(() => {
    if (persistRef.current) persistRef.current({ state: s, history: history.current, turnStarts: turnStarts.current });
    else autosave(snap());
  }, [s]);
  useEffect(() => {
    const flush = () => {
      if (persistRef.current) {
        const sn = snapRef.current();
        persistRef.current({ state: sn.state, history: sn.history, turnStarts: sn.turnStarts });
      } else flushAutosave(snapRef.current());
    };
    const onVis = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVis);
      flush();
    };
  }, []);
  const [saveMsg, setSaveMsg] = useState(note ?? '');
  useEffect(() => {
    if (!saveMsg) return;
    const t = setTimeout(() => setSaveMsg(''), 4000);
    return () => clearTimeout(t);
  }, [saveMsg]);
  const saveNow = () =>
    void saveSlot(snap())
      .then((m) => setSaveMsg(`저장했어요: ${m.name}`))
      .catch(() => setSaveMsg('저장하지 못했어요(저장 공간을 확인해 주세요)'));
  useEffect(() => {
    if (!allowUndo || s.winner !== null || !human(s.current)) return;
    const last = turnStarts.current[turnStarts.current.length - 1];
    if (!last || last.turn !== s.turn) turnStarts.current.push(s);
  }, [s]);
  const canUndoAction = !!allowUndo && myTurn && !s.pending && history.current.length > 0 && history.current[history.current.length - 1].turn === s.turn;
  const prevTurnStart = (() => {
    const list = turnStarts.current.filter((x) => x.current === s.current || mode === 'ai');
    // 지금 턴의 시작이 아닌, 그 전 내 턴의 시작
    const earlier = list.filter((x) => x.turn < s.turn);
    return earlier[earlier.length - 1];
  })();
  const canUndoTurn = !!allowUndo && myTurn && !s.pending && !!prevTurnStart;
  const restore = (target: GameState) => {
    aiState.current.spoke = true; // 되돌린 변화에는 대사로 반응하지 않음
    fxSkip.current = true; // 되돌리기는 연출 없이
    turnStarts.current = turnStarts.current.filter((t) => t.turn <= target.turn);
    setSel(null);
    setErr('');
    setS(target);
  };
  const undoAction = () => {
    if (!canUndoAction) return;
    restore(history.current.pop()!);
  };
  const undoTurn = () => {
    if (!canUndoTurn) return;
    history.current = history.current.filter((h) => h.turn < prevTurnStart!.turn);
    restore(prevTurnStart!);
  };

  // AI가 카드를 낼 때 그 카드를 잠깐 크게 보여 주고, 공격은 공격선을 먼저 그린 뒤 처리합니다
  const [foePlay, setFoePlay] = useState<{ card: Card; who: string; target: string; n: number } | null>(null);
  const aiLast = useRef<GameAction | null>(null);
  const targetName = (st: GameState, t: TargetRef | undefined): string => {
    if (!t) return '';
    if (t.kind === 'leader') return st.players[t.player].name + (t.player === me ? '(나)' : '');
    const f = findUnit(st, t.uid);
    return f ? f.unit.card.name + (f.unit.owner === me ? '(내 유닛)' : '') : '';
  };
  const centerOf = (sel: string) => {
    const el = boardRef.current?.querySelector<HTMLElement>(sel) ?? document.querySelector<HTMLElement>(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  };

  // AI 차례 진행: 등록한 모델이면 모델에게 묻고, 실패하면 기본 AI로
  useEffect(() => {
    if (s.winner !== null || human(actor(s))) return;
    if (awaken || awakenShowing.current) return;
    let cancelled = false;
    const ctrl = new AbortController();
    const st = aiState.current;
    if (st.turn !== s.turn) {
      st.turn = s.turn;
      st.calls = 0;
    }
    const finish = (action: GameAction, line: string) => {
      if (cancelled) return;
      let next: GameState;
      try {
        next = applyAction(s, action);
      } catch {
        action = aiNextAction(s, ai?.profile ?? aiProfile);
        next = applyAction(s, action);
      }
      lastAction.current = action;
      aiLast.current = action;
      fxAction.current = { from: s, action };
      if (line) {
        st.spoke = true;
        say(line);
      }
      setS(next);
    };
    // 보여 주고 나서 처리: 낸 카드는 1.4초 크게, 공격은 공격선 0.7초
    const timers: number[] = [];
    const present = (action: GameAction, line: string) => {
      if (cancelled) return;
      const aiId = actor(s);
      if (action.type === 'play') {
        const hc = s.players[aiId].hand.find((h) => h.iid === action.iid);
        if (hc) {
          setFoePlay({ card: hc.card, who: s.players[aiId].name, target: targetName(s, action.target), n: Date.now() });
          timers.push(window.setTimeout(() => {
            if (cancelled) return;
            setFoePlay(null);
            finish(action, line);
          }, 1400));
          return;
        }
      }
      if (action.type === 'attack') {
        const a = centerOf(`[data-uid="${action.uid}"]`);
        const b = action.target.kind === 'unit' ? centerOf(`[data-uid="${action.target.uid}"]`) : centerOf(`[data-leader="${action.target.player}"]`);
        if (a && b) {
          setAtkLine({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
          timers.push(window.setTimeout(() => {
            if (cancelled) return;
            setAtkLine(null);
            finish(action, line);
          }, 700));
          return;
        }
      }
      finish(action, line);
    };
    // 방금 낸 카드·공격의 이펙트가 끝까지 보이도록 다음 행동까지 기다립니다
    const lastType = aiLast.current?.type;
    const wait = lastType === 'play' || lastType === 'skill' ? 1300 : lastType === 'attack' ? 1100 : 650;
    if (ai?.model && st.useModel && st.calls < 12) {
      st.calls += 1;
      setThinking(true);
      const timer = setTimeout(() => ctrl.abort(), 30000);
      llmNextAction(ai.model, s, ai.persona, ai.profile, ctrl.signal)
        .then((r) => {
          st.failures = 0;
          setAiNotice('');
          present(r.action, r.line);
        })
        .catch((e: Error) => {
          if (cancelled) return;
          st.failures += 1;
          if (st.failures >= 3) st.useModel = false;
          setAiNotice(
            `AI 모델 응답 실패: ${ctrl.signal.aborted ? '30초 안에 답이 없음' : e.message.slice(0, 120)} → 기본 AI가 대신 둡니다${st.useModel ? '' : '(남은 대전은 기본 AI)'}`,
          );
          present(aiNextAction(s, ai.profile), '');
        })
        .finally(() => {
          clearTimeout(timer);
          if (!cancelled) setThinking(false);
        });
    } else {
      const t = setTimeout(() => present(aiNextAction(s, ai?.profile ?? aiProfile), ''), wait);
      return () => {
        cancelled = true;
        clearTimeout(t);
        timers.forEach(clearTimeout);
        setFoePlay(null);
        setAtkLine(null);
      };
    }
    return () => {
      cancelled = true;
      ctrl.abort();
      timers.forEach(clearTimeout);
      setFoePlay(null);
      setAtkLine(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, awaken]);

  // 턴 타이머
  useEffect(() => {
    setLeft(turnSec);
  }, [s.turn, turnSec]);
  // 시작 손패를 고르는 동안·자리 비움으로 멈춘 동안은 시간이 흐르지 않습니다
  const [afk, setAfk] = useState(false);
  const timeouts = useRef(0);
  const timerFiring = useRef(false);
  const choosingHand = !!s.players[me].mulligan && !!s.rules.core;
  useEffect(() => {
    if (!turnSec || !myTurn || handoff || s.pending || afk || choosingHand) return;
    if (left <= 0) {
      timeouts.current += 1;
      // 두 턴 연속 시간 초과면 자리를 비운 것으로 보고 멈춥니다(AI 대전)
      if (timeouts.current >= 2 && mode === 'ai') setAfk(true);
      timerFiring.current = true;
      act({ type: 'endTurn' });
      timerFiring.current = false;
      return;
    }
    const t = setTimeout(() => setLeft((x) => x - 1), 1000);
    return () => clearTimeout(t);
  }, [left, myTurn, handoff, afk, choosingHand]);

  useEffect(() => {
    logRef.current?.scrollTo(0, logRef.current.scrollHeight);
  }, [s.log.length, menu]);

  // 하이라이트 계산
  const { targets, slots } = useMemo(() => {
    const targets = new Set<string>();
    const slots = new Set<string>();
    if (myTurn && s.pending && !sel) {
      for (const b of blockers(s)) targets.add(`U${b.uid}`);
      return { targets, slots };
    }
    if (!myTurn || !sel) return { targets, slots };
    const P = s.players[me];
    if (sel.kind === 'hand') {
      const hc = P.hand.find((h) => h.iid === sel.iid);
      if (hc) {
        if (isUnit(hc.card.category) && !sel.slot) for (const sl of playableSlots(s, hc.card)) slots.add(`${sl.row}${sl.index}`);
        else for (const t of playTargets(s, hc.card)) targets.add(key(t));
      }
    } else if (sel.kind === 'unit') {
      const f = findUnit(s, sel.uid);
      if (f && canAttack(s, f.unit)) for (const t of attackTargets(s, f.unit)) targets.add(key(t));
    } else if (sel.kind === 'skill') {
      for (const t of choiceTargets(s, me, P.leader.skill.target)) targets.add(key(t));
    }
    return { targets, slots };
  }, [s, sel, me, myTurn]);

  // ───── 판 안 도움(코어): 낼 수 있는 카드 빛, 턴 종료 빛, 공격 결과 미리보기, 추천 수
  const tut = s.tutorial ?? 0;
  const tutInfo = TUTORIALS.find((t) => t.n === tut);
  const [introOpen, setIntroOpen] = useState(tut > 0 && s.turn <= 1);
  const helpOn = core && (tut > 0 || settings.hints);
  const recommendOn = core && (tut > 0 || (settings.hints && settings.gamesPlayed < 10));
  const meP = s.players[me];
  const canAct = helpOn && myTurn && !s.pending && !meP.mulligan && !handoff;
  const playable = new Set(canAct ? meP.hand.filter((h) => canPlay(s, h)).map((h) => h.iid) : []);
  const readyN = canAct ? units(meP).filter((u) => canAttack(s, u)).length : 0;
  const nothingLeft = canAct && playable.size === 0 && readyN === 0;
  const rec = useMemo<GameAction | null>(() => {
    if (!recommendOn || !myTurn || s.pending || s.players[me].mulligan || s.winner !== null) return null;
    try {
      return aiNextAction(s);
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, recommendOn, myTurn]);
  const recText = (() => {
    if (!rec || sel) return '';
    if (rec.type === 'play') {
      const h = meP.hand.find((x) => x.iid === rec.iid);
      return h ? `추천: ${h.card.name} 내기` : '';
    }
    if (rec.type === 'attack') {
      const u = findUnit(s, rec.uid)?.unit;
      const t = rec.target.kind === 'leader' ? '상대 리더' : findUnit(s, rec.target.uid)?.unit.card.name ?? '';
      return u ? `추천: ${u.card.name}(으)로 ${t} 공격` : '';
    }
    return rec.type === 'endTurn' ? '추천: 턴 종료' : '';
  })();
  const recHand = !sel && rec?.type === 'play' ? rec.iid : null;
  const recUnit = !sel && rec?.type === 'attack' ? rec.uid : null;
  const coachOn = core && (tut > 0 || (settings.hints && settings.gamesPlayed < 10));
  const coach = !coachOn || !myTurn || s.pending || meP.mulligan
    ? ''
    : sel?.kind === 'unit'
      ? '대상 위 숫자가 예상 결과예요.'
      : sel?.kind === 'hand'
        ? '다시 누르면 취소돼요.'
        : nothingLeft
          ? '더 할 수 있는 게 없어요. 빛나는 턴 종료를 누르세요.'
          : readyN > 0
            ? '초록 테두리 유닛을 누르고 상대를 눌러 공격할 수 있어요.'
            : playable.size > 0
              ? '빛나는 카드는 지금 낼 수 있어요.'
              : '';
  /** 공격 결과 미리보기: 실제 엔진으로 한 번 시뮬레이션합니다 */
  const preview = (t: TargetRef): { foe: string; mine: string } | null => {
    if (!helpOn || sel?.kind !== 'unit' || !targets.has(key(t))) return null;
    try {
      const next = applyAction(s, { type: 'attack', uid: sel.uid, target: t });
      const att = findUnit(s, sel.uid)!.unit;
      const attAfter = findUnit(next, sel.uid)?.unit;
      const mine = !attAfter ? '💀' : attAfter.health < att.health ? `-${(att.health - attAfter.health) * k}` : '';
      if (t.kind === 'leader') {
        const d = s.players[t.player].hp - next.players[t.player].hp;
        return { foe: next.winner === me ? '승리!' : `-${d * k}`, mine };
      }
      const before = findUnit(s, t.uid)!.unit;
      const after = findUnit(next, t.uid)?.unit;
      return { foe: !after ? '처치' : after.health < before.health ? `-${(before.health - after.health) * k}` : '막힘', mine };
    } catch {
      return null;
    }
  };

  // ───── 플레이 기록: 줄에 나온 카드 이름으로 그 판의 카드를 찾습니다(긴 이름부터, 겹치지 않게)
  const logNames = useMemo(() => {
    const m = new Map<string, Card>();
    const put = (c: Card) => {
      if (c.name && !m.has(c.name)) m.set(c.name, c);
    };
    for (const p of s.players) {
      for (const u of [...p.front, ...p.back]) if (u) put(u.card);
      p.hand.forEach((h) => put(h.card));
      p.graveyard.forEach(put);
      p.deck.forEach((h) => put(h.card));
    }
    return [...m.values()].sort((a, b) => b.name.length - a.name.length);
  }, [s]);
  const cardsInLine = (line: string): Card[] => {
    const found: { at: number; card: Card }[] = [];
    const taken: [number, number][] = [];
    for (const c of logNames) {
      let from = 0;
      for (;;) {
        const at = line.indexOf(c.name, from);
        if (at < 0) break;
        const end = at + c.name.length;
        from = end;
        if (taken.some(([a, b]) => at < b && end > a)) continue;
        taken.push([at, end]);
        if (!found.some((f) => f.card.name === c.name)) found.push({ at, card: c });
      }
    }
    return found.sort((a, b) => a.at - b.at).map((f) => f.card);
  };
  const logLines = s.log.map((l, i) => {
    const cards = cardsInLine(l);
    return cards.length ? (
      <div
        key={i}
        className="log-line has-card"
        role="button"
        tabIndex={0}
        title="눌러서 카드 보기"
        onClick={() => {
          setPeek(cards[0]);
          setPeekMore(cards);
        }}
      >
        {l} <span className="log-card-ico">🂠</span>
      </div>
    ) : (
      <div key={i} className="log-line">{l}</div>
    );
  });
  const closePeek = () => {
    setPeek(null);
    setPeekMore([]);
  };
  const peekTabs = peekMore.length > 1 && (
    <div className="peek-tabs" onClick={(e) => e.stopPropagation()}>
      {peekMore.map((c) => (
        <button key={c.id + c.name} className={peek?.name === c.name ? 'on' : ''} onClick={() => setPeek(c)}>
          {c.name}
        </button>
      ))}
    </div>
  );

  const handItems: HandItem[] = meP.hand.map((h) => ({
    key: h.iid,
    card: { ...h.card, cost: style === 'tribute' ? h.card.cost : effectiveCost(s, h.card, me) },
    dim: !myTurn || (!canPlay(s, h) && !canSet(s, h)),
    glow: playable.has(h.iid),
    hinted: recHand === h.iid,
    selected: sel?.kind === 'hand' && sel.iid === h.iid,
    badges: h.ace ? ['☆ 에이스'] : undefined,
  }));

  const clickTarget = (t: TargetRef) => {
    if (!myTurn || !sel || !targets.has(key(t))) return;
    if (sel.kind === 'hand') act({ type: 'play', iid: sel.iid, slot: sel.slot, target: t });
    else if (sel.kind === 'unit') act({ type: 'attack', uid: sel.uid, target: t });
    else if (sel.kind === 'skill') act({ type: 'skill', target: t });
  };

  const clickHand = (iid: string) => {
    const hc = s.players[me].hand.find((h) => h.iid === iid)!;
    // 모바일에서는 지금 낼 수 없는 카드를 누르면 설명을 크게 보여 줍니다
    if (mobile && (!myTurn || !canPlay(s, hc))) setPeek(hc.card);
    if (!myTurn) return;
    if (!canPlay(s, hc) && !canSet(s, hc)) return setErr(effectiveCost(s, hc.card, me) > s.players[me].ether ? '에테르가 부족합니다' : '지금은 낼 수 없습니다');
    if (sel?.kind === 'hand' && sel.iid === iid) return setSel(null);
    const c = hc.card;
    if (!isUnit(c.category) && c.category !== 'equipment' && playTargets(s, c).length === 0 && !canSet(s, hc)) {
      return act({ type: 'play', iid });
    }
    setSel({ kind: 'hand', iid });
  };

  // 대상 고르기 중(손패 효과·장비·스킬)인지: 화면에서 크게 안내
  const targeting = myTurn && !!sel && sel.kind !== 'unit' && targets.size > 0;
  useEffect(() => {
    document.body.classList.toggle('targeting', targeting);
    return () => document.body.classList.remove('targeting');
  }, [targeting]);

  /** 바로 쓰는 카드(대상·자리 고를 필요 없음)인지 */
  const instantCard = (iid: string) => {
    const hc = s.players[me].hand.find((h) => h.iid === iid);
    if (!hc) return false;
    const c = hc.card;
    return !isUnit(c.category) && c.category !== 'equipment' && playTargets(s, c).length === 0 && !canSet(s, hc);
  };

  // 손패를 끌어 전장에 놓기: 시작할 때 카드를 골라 둬서 놓을 자리·대상이 빛나게 합니다
  const dragHandStart = (iid: string) => {
    const hc = s.players[me].hand.find((h) => h.iid === iid);
    if (!myTurn || !hc) return false;
    if (!canPlay(s, hc)) {
      setErr(effectiveCost(s, hc.card, me) > s.players[me].ether ? '에테르가 부족합니다' : '지금은 낼 수 없습니다');
      return false;
    }
    if (!instantCard(iid) && !(sel?.kind === 'hand' && sel.iid === iid)) setSel({ kind: 'hand', iid });
    return true;
  };
  const dropHand = (iid: string, x: number, y: number) => {
    const hc = s.players[me].hand.find((h) => h.iid === iid);
    if (!myTurn || !hc) return;
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!el || el.closest('.hand-fan')) {
      if (sel?.kind === 'hand' && sel.iid === iid) setSel(null);
      return;
    }
    if (instantCard(iid)) return act({ type: 'play', iid });
    if (isUnit(hc.card.category)) {
      const slotEl = el.closest<HTMLElement>('[data-slot]');
      let row: Row | undefined;
      let index = -1;
      if (slotEl && slots.has(slotEl.dataset.slot!.replace(':', ''))) {
        const [r, i] = slotEl.dataset.slot!.split(':');
        row = r as Row;
        index = Number(i);
      } else {
        // 전장 아무 곳에나 놓으면 비어 있는 첫 자리에
        const first = playableSlots(s, hc.card)[0];
        if (first) {
          row = first.row;
          index = first.index;
        }
      }
      if (row === undefined) return setErr('놓을 자리가 없습니다');
      const choice = hc.card.effects.find((e) => e.trigger === 'play' && needsChoice(e));
      if (choice && choiceTargets(s, me, choice.target).length > 0) setSel({ kind: 'hand', iid, slot: { row, index } });
      else act({ type: 'play', iid, slot: { row, index } });
      return;
    }
    // 대상이 필요한 카드: 유닛이나 리더 위에 놓으면 그 대상에게 사용
    const uEl = el.closest<HTMLElement>('[data-uid]');
    const lEl = el.closest<HTMLElement>('[data-leader]');
    const t: TargetRef | null = uEl ? { kind: 'unit', uid: uEl.dataset.uid! } : lEl ? { kind: 'leader', player: Number(lEl.dataset.leader) as PlayerId } : null;
    if (t && playTargets(s, hc.card).some((p) => key(p) === key(t))) return act({ type: 'play', iid, target: t });
    // 대상 밖에 놓으면 고른 채로 두고 대상을 누르게 합니다
    if (!(sel?.kind === 'hand' && sel.iid === iid)) setSel({ kind: 'hand', iid });
    setErr('빛나는 대상 위에 놓거나 눌러 주세요');
  };

  // 전장 유닛을 끌어 상대 유닛·리더 위에 놓으면 공격합니다
  const atkDown = useRef<{ uid: string; x: number; y: number; on: boolean } | null>(null);
  const [atkLine, setAtkLine] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const atkLatest = useRef<{ drop: (uid: string, x: number, y: number) => void; start: (uid: string) => void }>({ drop: () => {}, start: () => {} });
  atkLatest.current = {
    start: (uid) => setSel({ kind: 'unit', uid }),
    drop: (uid, x, y) => {
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      const uEl = el?.closest<HTMLElement>('[data-uid]');
      const lEl = el?.closest<HTMLElement>('[data-leader]');
      const t: TargetRef | null = uEl && uEl.dataset.uid !== uid ? { kind: 'unit', uid: uEl.dataset.uid! } : lEl ? { kind: 'leader', player: Number(lEl.dataset.leader) as PlayerId } : null;
      const f = findUnit(s, uid);
      if (t && f && attackTargets(s, f.unit).some((a) => key(a) === key(t))) act({ type: 'attack', uid, target: t });
      else if (t) setErr('빛나는 대상 위에 놓아 주세요');
      else setSel(null);
    },
  };
  const unitPointerDown = (e: RPointerEvent, u: Unit) => {
    if (e.button !== 0 || !myTurn || s.pending || u.owner !== me || !canAttack(s, u)) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    atkDown.current = { uid: u.uid, x: e.clientX, y: e.clientY, on: false };
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const move = (ev: PointerEvent) => {
      const d = atkDown.current;
      if (!d) return;
      if (!d.on && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 10) {
        d.on = true;
        atkLatest.current.start(d.uid);
      }
      if (d.on) setAtkLine({ x1: cx, y1: cy, x2: ev.clientX, y2: ev.clientY });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const d = atkDown.current;
      atkDown.current = null;
      setAtkLine(null);
      if (!d?.on) return;
      // 끌기 끝에 따라오는 클릭은 무시
      const stop = (ce: Event) => {
        ce.stopPropagation();
        ce.preventDefault();
      };
      window.addEventListener('click', stop, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 50);
      if (ev.type === 'pointerup') atkLatest.current.drop(d.uid, ev.clientX, ev.clientY);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const clickSlot = (side: PlayerId, row: Row, index: number) => {
    if (!myTurn || !sel || side !== me) return;
    if (sel.kind === 'hand' && slots.has(`${row}${index}`)) {
      const hc = s.players[me].hand.find((h) => h.iid === sel.iid)!;
      const choice = hc.card.effects.find((e) => e.trigger === 'play' && needsChoice(e));
      if (choice && choiceTargets(s, me, choice.target).length > 0) setSel({ ...sel, slot: { row, index } });
      else act({ type: 'play', iid: sel.iid, slot: { row, index } });
    }
  };

  const clickUnit = (u: Unit) => {
    if (!myTurn) return;
    if (s.pending && !sel) {
      if (targets.has(`U${u.uid}`)) act({ type: 'block', uid: u.uid });
      return;
    }
    if (targets.has(`U${u.uid}`)) return clickTarget({ kind: 'unit', uid: u.uid });
    if (u.owner === me) setSel(sel?.kind === 'unit' && sel.uid === u.uid ? null : { kind: 'unit', uid: u.uid });
  };

  /** 한 줄 전장(예전 저장의 후열 칸도 같은 전장에 이어서 보여 줌) */
  const renderField = (side: PlayerId) => {
    const P = s.players[side];
    const cells = (['front', 'back'] as Row[]).flatMap((row) => P[row].map((u, i) => ({ row, i, u })));
    return (
      // 좁은 화면(모바일)은 두 줄로 나눠 보여 줌
      <div className="board-row field" style={{ '--cols': cells.length, '--mcols': cells.length > 4 ? Math.ceil(cells.length / 2) : cells.length } as CSSProperties}>
        {cells.map(({ row, i, u }) => {
          const slotKey = `${row}${i}`;
          const slotOn = side === me && slots.has(slotKey);
          if (!u)
            return (
              <div key={slotKey} data-slot={side === me ? `${row}:${i}` : undefined} className={`slot ${slotOn ? 'on' : ''}`} onClick={() => clickSlot(side, row, i)}>
                {slotOn ? '놓기' : ''}
              </div>
            );
          const badges: string[] = [];
          if (u.barrier) badges.push('🫧');
          if (u.frozenUntil >= s.turn) badges.push('❄');
          if (u.keywords.includes('stealth')) badges.push('👁‍🗨');
          if (side === s.current && style !== 'tribute' && u.summonedTurn === s.turn && !u.keywords.includes('charge') && !u.keywords.includes('rush') && u.rushTurn !== s.turn) badges.push('💤');
          if (u.evolved) badges.push('🌟');
          if (u.ace) badges.push(u.awakened ? '⭐' : '☆');
          if (s.pending?.attacker === u.uid) badges.push('⚔');
          const ready = side === me && myTurn && canAttack(s, u);
          const pv = side !== me ? preview({ kind: 'unit', uid: u.uid }) : null;
          return (
            <div key={slotKey} data-uid={u.uid} className={`unit ${ready ? 'ready' : ''} ${u.ace ? 'ace' : ''} ${u.awakened ? 'awakened' : ''} ${recUnit === u.uid ? 'hinted' : ''}`} onPointerDown={(e) => unitPointerDown(e, u)} onContextMenu={(e) => { e.preventDefault(); setPeek({ ...u.card, keywords: u.keywords, attack: u.attack, health: u.health }); }}>
              {pv && <span className="atk-pv">{pv.foe}{pv.mine && <small> · 반격 {pv.mine}</small>}</span>}
              <CardView
                card={{ ...u.card, keywords: u.keywords }}
                size="sm"
                attack={u.attack}
                health={u.health}
                maxHealth={u.maxHealth}
                scale={k}
                selected={sel?.kind === 'unit' && sel.uid === u.uid}
                highlight={targets.has(`U${u.uid}`)}
                onClick={() => clickUnit(u)}
                badges={badges}
              />
            </div>
          );
        })}
      </div>
    );
  };

  const renderLeader = (side: PlayerId) => {
    const P = s.players[side];
    const tgt = targets.has(`L${side}`);
    return (
      <div
        data-leader={side}
        className={`leader ${tgt ? 'highlight' : ''} ${s.current === side ? 'active' : ''}`}
        style={{ ['--el' as string]: ELEMENT_COLOR[P.leader.element] }}
        onClick={() => clickTarget({ kind: 'leader', player: side })}
      >
        {P.isAI && (thinking || bubble) && (
          <div key={bubble?.n ?? 'think'} className={`speech ${thinking && !bubble ? 'thinking' : ''}`}>
            {bubble ? bubble.text : '💭 생각 중…'}
          </div>
        )}
        {tgt && side !== me && (() => {
          const pv = preview({ kind: 'leader', player: side });
          return pv ? <span className="atk-pv leader-pv">{pv.foe}{pv.mine && <small> · 반격 {pv.mine}</small>}</span> : null;
        })()}
        <div className="leader-art">{P.leader.image ? <img src={P.leader.image.thumb} alt="" /> : P.leader.emoji ?? '👤'}</div>
        <div className="leader-info">
          <b>{P.name}</b> <small>{P.leader.name}</small>
          <div className="leader-stats">
            <span className="hp"><i>❤</i>{Math.max(0, P.hp) * k}</span>
            {P.armor > 0 && <span className="armor"><i>🛡</i>{P.armor * k}</span>}
            {style !== 'tribute' && <span className="ether"><i>💧</i>{P.ether}/{P.maxEther}</span>}
            {style === 'land' && <span title="깔아 둔 대지"><i>⛰</i>{P.lands ?? 0}</span>}
            {style === 'tribute' && <span title="이번 턴 일반 소환">{P.summonTurn === s.turn ? '🌀 소환함' : '🌀 소환 가능'}</span>}
            {style === 'tribute' && (P.traps?.length ?? 0) > 0 && <span title="덮어 둔 카드(함정)">🂠 함정 {P.traps!.length}</span>}
            {style === 'evolve' && (P.evo ?? 0) > 0 && (
              <span title="진화 포인트">🌟 {P.evo}{evolveWait(s, side) ? ` (${evolveWait(s, side)}턴 뒤)` : ''}</span>
            )}
            {P.luck !== undefined && <span title="행운 토큰: 나쁜 굴림을 자동으로 다시 굴림"><i>🍀</i>{P.luck}</span>}
            {P.victoryTokens !== undefined && <span title="주사위 승리 토큰">🏆 {P.victoryTokens}/{s.rules.modules?.find((m) => m.id === 'dice-victory')?.n ?? 3}</span>}
            <span title="남은 덱"><i>🂠</i>{P.deck.length}</span>
            <span title="손패"><i>✋</i>{P.hand.length}</span>
          </div>
        </div>
        {side === me && !core && (
          <button
            className={`skill ${sel?.kind === 'skill' ? 'on' : ''}`}
            disabled={!myTurn || !canUseSkill(s)}
            title={effectText(P.leader.skill, { bare: true })}
            onClick={(e) => {
              e.stopPropagation();
              if (needsChoice(P.leader.skill)) setSel(sel?.kind === 'skill' ? null : { kind: 'skill' });
              else act({ type: 'skill' });
            }}
          >
            {mobile ? (
              <>⚡ {P.leader.skillName} <b>{style === 'tribute' ? 0 : s.rules.skillCost}</b></>
            ) : (
              <>
                {P.leader.skillName} ({style === 'tribute' ? 0 : s.rules.skillCost})<br />
                <small>{effectText(P.leader.skill, { bare: true, scale: k })}</small>
              </>
            )}
          </button>
        )}
      </div>
    );
  };

  if (handoff && s.winner === null) {
    return (
      <div className="page center">
        <h2>{s.players[who].name} 차례입니다</h2>
        {s.pending && <p>상대의 공격을 막을지 정해 주세요.</p>}
        <p className="muted">상대는 화면을 보지 말아 주세요.</p>
        <button className="primary big" onClick={() => setHandoff(false)}>준비됐어요</button>
      </div>
    );
  }

  const P = s.players[me];
  const F = s.players[foe];
  const pendingHint0 =
    sel?.kind === 'hand'
      ? sel.slot
        ? '효과 대상을 고르세요'
        : (() => {
            const c = P.hand.find((h) => h.iid === sel.iid)?.card;
            return c && isUnit(c.category) ? '놓을 칸을 고르세요' : c?.category === 'equipment' ? '장착할 캐릭터를 고르세요' : '대상을 고르세요';
          })()
      : sel?.kind === 'unit'
        ? '공격할 대상(빨간 테두리)을 고르세요'
        : sel?.kind === 'skill'
          ? '스킬 대상을 고르세요'
          : '';

  // 대전 방식별 버튼: 진화, 함정 덮기, 마법 사용, 막지 않기
  const selUnit = sel?.kind === 'unit' ? findUnit(s, sel.uid)?.unit : undefined;
  const selHand = sel?.kind === 'hand' ? P.hand.find((h) => h.iid === sel.iid) : undefined;
  const styleButtons = myTurn ? (
    <>
      {s.pending && !sel && (
        <button className="primary" onClick={() => act({ type: 'block' })}>막지 않기</button>
      )}
      {selUnit && canEvolve(s, selUnit) && (
        <button className="primary" onClick={() => act({ type: 'evolve', uid: selUnit.uid })}>🌟 진화 +{2 * k}/+{2 * k}</button>
      )}
      {selHand && canSet(s, selHand) && <button onClick={() => act({ type: 'set', iid: selHand.iid })}>🂠 덮어 두기</button>}
      {selHand && style === 'tribute' && selHand.card.category === 'spell' && canPlay(s, selHand) && playTargets(s, selHand.card).length === 0 && (
        <button className="primary" onClick={() => act({ type: 'play', iid: selHand.iid })}>▶ 사용</button>
      )}
    </>
  ) : null;
  const pendingAttacker = s.pending ? findUnit(s, s.pending.attacker)?.unit : undefined;
  const blockHint =
    s.pending && pendingAttacker
      ? myTurn
        ? `${pendingAttacker.card.name}(공격 ${pendingAttacker.attack * k})의 공격! 막을 내 유닛을 누르거나, 마법을 쓰거나, 막지 않기`
        : `${s.players[s.pending.defender].name}이(가) 막을지 고르는 중…`
      : '';
  const tributeHint =
    selHand && style === 'tribute' && isUnit(selHand.card.category) && tributesNeeded(selHand.card.cost) > 0
      ? ` (제물 ${tributesNeeded(selHand.card.cost)}: ${(autoTributes(s, selHand.card) ?? []).map((u) => u.card.name).join(', ') || '부족'})`
      : '';

  const pendingHint = blockHint && !sel ? blockHint : pendingHint0 ? pendingHint0 + tributeHint : '';

  // 대상 고르기 중이면 크게 안내: 대상이 아닌 것은 흐리게, 대상은 반짝이게, 손패 위에 안내 띠
  const targetBanner = targeting ? (() => {
    if (sel?.kind === 'skill') return { title: `⚡ ${P.leader.skillName}`, sub: effectText(P.leader.skill, { bare: true, scale: k }), ask: '스킬을 쓸 대상을 누르세요' };
    const c = selHand?.card;
    if (!c) return null;
    const eff = sel?.kind === 'hand' && sel.slot ? c.effects.find((e) => e.trigger === 'play' && needsChoice(e)) : undefined;
    return {
      title: `🎯 ${c.name}`,
      sub: eff ? effectText(eff, { scale: k }) : c.category === 'equipment' ? '장착할 캐릭터를 고르세요' : c.effects.map((e) => effectText(e, { scale: k })).join(' · '),
      ask: eff ? '효과를 줄 대상을 누르세요' : c.category === 'equipment' ? '빛나는 내 캐릭터를 누르세요' : '빛나는 대상을 누르세요',
    };
  })() : null;
  const foePlayEl = foePlay && (
    <div className="foe-play" key={foePlay.n} aria-live="polite">
      <small>{foePlay.who}{josaIGa(foePlay.who)} 사용</small>
      <CardView card={foePlay.card} size="lg" scale={k} />
      {foePlay.target && <span className="fp-target">🎯 {foePlay.target}</span>}
    </div>
  );
  const bannerEl = targetBanner && (
    <div className="target-banner" role="status">
      <b>{targetBanner.title}</b>
      {targetBanner.sub && <span className="tb-sub">{targetBanner.sub}</span>}
      <span className="tb-ask">👆 {targetBanner.ask}</span>
      <button onClick={() => setSel(null)}>취소</button>
    </div>
  );
  const selectedCard =
    sel?.kind === 'hand' ? P.hand.find((h) => h.iid === sel.iid)?.card : sel?.kind === 'unit' ? findUnit(s, sel.uid)?.unit.card : undefined;
  const mullOpen = core && myTurn && !handoff && !!s.players[me].mulligan && !s.pending;
  const coreOverlays = (
    <>
      {afk && s.winner === null && (
        <div className="modal-bg" style={{ zIndex: 75 }}>
          <div className="modal center">
            <h2>⏸ 잠시 멈췄어요</h2>
            <p>두 턴 연속으로 시간이 다 돼서 판을 멈췄어요. 자리를 비운 동안 지지 않게요.</p>
            <button className="primary big" onClick={() => { timeouts.current = 0; setAfk(false); setLeft(turnSec); }}>계속하기</button>
          </div>
        </div>
      )}
      {introOpen && tutInfo && (
        <div className="modal-bg tut-bg">
          <div className="modal center tut-intro">
            <small className="muted">튜토리얼 {tutInfo.n} / 3</small>
            <h2>{tutInfo.title}</h2>
            <p><b>목표:</b> {tutInfo.goal}</p>
            <ul>
              {tutInfo.intro.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
            <button className="primary big" onClick={() => setIntroOpen(false)}>시작</button>
          </div>
        </div>
      )}
      {mullOpen && !introOpen && (
        <div className="modal-bg">
          <div className="modal center mulligan">
            <h2>시작 손패</h2>
            <p className="small">바꾸고 싶은 카드를 누르세요. 한 번만 바꿀 수 있어요. {s.players[me].hand.some((h) => h.ace) && '☆ 표시는 에이스 카드예요.'}</p>
            <div className="mull-hand" style={{ '--all': s.players[me].hand.length, '--n': s.players[me].hand.length > 3 ? Math.ceil(s.players[me].hand.length / 2) : s.players[me].hand.length, '--rows': s.players[me].hand.length > 3 ? 2 : 1 } as CSSProperties}>
              {s.players[me].hand.map((h) => (
                <div key={h.iid} className={`mull-card ${mullSel.includes(h.iid) ? 'out' : ''}`}>
                  <CardView
                    card={h.card}
                    size="md"
                    onClick={h.card.id === 'token_dawnstone' ? undefined : () => setMullSel((x) => (x.includes(h.iid) ? x.filter((y) => y !== h.iid) : [...x, h.iid]))}
                    badges={h.ace ? ['☆ 에이스'] : undefined}
                  />
                  {mullSel.includes(h.iid) && <span className="mull-x">바꾸기</span>}
                </div>
              ))}
            </div>
            <div className="row center">
              <button className="primary big" onClick={() => { act({ type: 'mulligan', iids: mullSel }); setMullSel([]); }}>
                {mullSel.length ? `${mullSel.length}장 바꾸기` : '이대로 시작'}
              </button>
            </div>
          </div>
        </div>
      )}
      {awaken && (
        <div className={`awaken ${awaken.mine ? 'mine' : 'foe'}`} onClick={() => closeAwaken()}>
          <div className="awaken-rays" />
          <div className="awaken-art">{awaken.card.image ? <img src={awaken.card.image.thumb} alt="" /> : <span>{awaken.card.emoji ?? '✨'}</span>}</div>
          <div className="awaken-text">
            <small>{awaken.name}의 에이스</small>
            <b>{awaken.card.name}</b>
            <span>각성! +2/+2</span>
          </div>
        </div>
      )}
    </>
  );
  // 스마트폰 뒤로 가기: 각성 연출 닫기 → 공격 끌기·대상 고르기 취소 → (모바일) 메뉴 열기 / (PC) 나가기
  // 떠 있는 창(카드 보기·메뉴·결과 창)은 back.ts가 먼저 닫습니다
  useBack(true, () => {
    if (awaken) return void closeAwaken();
    if (atkDown.current || atkLine) {
      atkDown.current = null;
      setAtkLine(null);
      setSel(null);
      return;
    }
    if (sel) return void setSel(null);
    if (mobile) return void setMenu(true);
    onExit();
  });
  // 판 수 기록(추천 수는 처음 10판만), 튜토리얼 완료 기록
  const counted = useRef(initial.winner !== null);
  useEffect(() => {
    if (s.winner === null || counted.current) return;
    counted.current = true;
    if (tut > 0) {
      if (s.winner === me) updateSettings({ tutorialDone: Math.max(settings.tutorialDone, tut) });
    } else if (core) updateSettings({ gamesPlayed: settings.gamesPlayed + 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.winner]);

  const winnerModal = s.winner !== null && (
    <div className="modal-bg">
      <div className="modal center">
        <h2>{s.winner === 'draw' ? '무승부!' : `${s.players[s.winner].name} 승리!`}</h2>
        {tut > 0 && (s.winner === me ? <p>튜토리얼 {tut} 완료! {tut < 3 ? '다음 튜토리얼로 넘어가 보세요.' : '이제 내 사진으로 카드를 만들어 보세요.'}</p> : <p>아쉬워요. 한 번 더 해 볼까요?</p>)}
        {(() => {
          const mine = s.players[me];
          const them = s.players[foe];
          const played = s.log.filter((l) => l.startsWith(`${mine.name}: `) && /소환|사용|장착/.test(l)).length;
          return (
            <div className="result-stats">
              <span>⏱ {Math.ceil(s.turn / 2)}턴</span>
              <span>🃏 낸 카드 {played}장</span>
              <span>⚔ 상대 리더에게 {Math.max(0, them.maxHp - Math.max(0, them.hp)) * k} 피해</span>
              <span>❤ 내 체력 {Math.max(0, mine.hp) * k}/{mine.maxHp * k}</span>
            </div>
          );
        })()}
        <div className="row center wrap">
          {onRematch && tut === 0 && <button className="primary big" onClick={onRematch}>🔁 같은 덱·상대로 다시 하기</button>}
          <button data-back className={onRematch && tut === 0 ? 'big' : 'primary big'} onClick={() => (onFinish ? onFinish(s) : onExit())}>{finishLabel ?? '대전 화면으로'}</button>
        </div>
      </div>
    </div>
  );

  if (mobile) {
    const midM = (
          <div className="midline-m">
            <div className="mid-info">
              <span className="mid-turn">
                턴 {Math.ceil(s.turn / 2)} · {s.players[s.current].name}
                {turnSec > 0 && myTurn && <span className={left <= 15 ? 'warn' : ''}> ⏱{left}</span>}
              </span>
              {err ? (
                <span className="error">{err}</span>
              ) : aiNotice && !myTurn ? (
                <span className="notice" onClick={() => setMenu(true)}>{aiNotice}</span>
              ) : pendingHint ? (
                <span className="hint">{pendingHint}</span>
              ) : coach || recText ? (
                <span className="coach">💡 {recText || coach}</span>
              ) : null}
            </div>
            {selectedCard && <button onClick={() => setPeek(selectedCard)} aria-label="카드 자세히">ⓘ</button>}
            {styleButtons}
            {sel && <button onClick={() => setSel(null)}>취소</button>}
            {allowUndo && (
              <button disabled={!canUndoAction} onClick={undoAction} aria-label="한 수 되돌리기">↶</button>
            )}
            <button onClick={() => setMenu(true)} aria-label="메뉴">☰{s.mutators.length > 0 ? ` ${s.mutators.length}` : ''}</button>
            <button className={`primary end-turn ${nothingLeft || rec?.type === 'endTurn' ? 'glow' : ''}`} disabled={!myTurn || !!s.pending} onClick={() => act({ type: 'endTurn' })}>
              턴 종료
            </button>
          </div>
    );
    const handM = (
      <HandFan className="hand-m" items={handItems} size="sm" scale={k} onTap={clickHand} onPeek={setPeek} onDragStart={dragHandStart} onDrop={dropHand} extraTerms={ruleTerms(s.rules)} />
    );
    const overlaysM = (
      <>
        {bannerEl}
        {foePlayEl}
        {atkLine && (
          <svg className="atk-drag" aria-hidden>
            <line x1={atkLine.x1} y1={atkLine.y1} x2={atkLine.x2} y2={atkLine.y2} />
            <circle cx={atkLine.x2} cy={atkLine.y2} r="14" />
          </svg>
        )}
        {peek && (
          <div className="modal-bg peek-bg" onClick={closePeek}>
            <div className="peek">
              {peekTabs}
              <CardView card={peek} size="lg" scale={k} extraTerms={ruleTerms(s.rules)} />
              <small className="muted">아무 곳이나 누르면 닫힙니다</small>
            </div>
          </div>
        )}
        {menu && (
          <div className="modal-bg" onClick={() => setMenu(false)}>
            <div className="modal menu-m" onClick={(e) => e.stopPropagation()}>
              <div className="menu-ctl">
              {s.mutators.length > 0 && (
                <>
                  <h4>변이 규칙</h4>
                  <ul className="notes">
                    {s.mutators.map((m) => (
                      <li key={m}><b>{MUTATORS[m].name}</b>: {MUTATORS[m].rule}</li>
                    ))}
                  </ul>
                </>
              )}
              {aiNotice && <p className="notice small">{aiNotice}</p>}
              {ai && (
                <p className="small">
                  상대: {ai.persona.emoji} {ai.persona.name} · {STYLE_INFO[ai.profile.style].name} · {DIFFICULTY_INFO[ai.profile.difficulty].name} · {ai.model ? `AI 모델 ${ai.model.label}` : '기본 AI'}
                </p>
              )}
              {tokenLine && <p className="small">🔢 {tokenLine}</p>}
              {settings.debug && <DebugPanel s={s} me={me} profile={ai?.profile} setS={setS} onAiStep={(a) => { act(a); setMenu(false); }} />}
              {!core && (
                <>
                  <h4>리더 스킬</h4>
                  <p className="small">{P.leader.skillName} ({s.rules.skillCost} 에테르): {effectText(P.leader.skill, { bare: true })}</p>
                </>
              )}
              {allowUndo && (
                <div className="row">
                  <button disabled={!canUndoAction} onClick={() => { undoAction(); setMenu(false); }}>↶ 한 수 되돌리기</button>
                  <button disabled={!canUndoTurn} onClick={() => { undoTurn(); setMenu(false); }}>⏮ 지난 턴으로</button>
                </div>
              )}
              <div className="row">
                {!persist && <button disabled={s.winner !== null} onClick={() => { saveNow(); setMenu(false); }}>💾 저장</button>}
                <button onClick={() => setMenu(false)}>계속하기</button>
                <button className="danger" onClick={onExit}>{tut > 0 ? '튜토리얼 나가기' : persist ? '지도로(전투는 저장)' : '대전 나가기'}</button>
              </div>
              <p className="muted small">나가도 자동 저장돼서 “이어하기”로 돌아올 수 있어요. 카드를 길게 누르거나 기록 줄을 누르면 카드를 크게 볼 수 있어요.</p>
              </div>
              <div className="menu-log">
              <h4>기록</h4>
              <div className="log" ref={logRef}>
                {logLines}
              </div>
              </div>
            </div>
          </div>
        )}
      </>
    );
    if (land)
      return (
        <div className="battle-m land" style={bgStyle} ref={boardRef}>
          <div className="l-lead foe">
            {renderLeader(foe)}
            {s.mutators.includes('revealHand') && (
              <div className="foe-hand-m">
                {F.hand.map((h) => (
                  <span key={h.iid} className="tag" onClick={() => setPeek(h.card)}>{effectiveCost(s, h.card, foe)} {h.card.name}</span>
                ))}
              </div>
            )}
          </div>
          <div className="l-field foe">{renderField(foe)}</div>
          <div className="l-tools">{midM}</div>
          <div className="l-lead me">{renderLeader(me)}</div>
          <div className="l-field me">{renderField(me)}</div>
          <div className="l-hand">{handM}</div>
          {overlaysM}
          {winnerModal}
          {coreOverlays}
          {saveMsg && <div className="save-toast" role="status">{saveMsg}</div>}
          {diceToast}
          {clashTags}
        </div>
      );
    return (
      <div className="battle-m" style={bgStyle} ref={boardRef}>
        {renderLeader(foe)}
        {s.mutators.includes('revealHand') && (
          <div className="foe-hand-m">
            {F.hand.map((h) => (
              <span key={h.iid} className="tag" onClick={() => setPeek(h.card)}>{effectiveCost(s, h.card, foe)} {h.card.name}</span>
            ))}
          </div>
        )}
        <div className="field-m">
          {renderField(foe)}
          {midM}
          {renderField(me)}
        </div>
        {renderLeader(me)}
        {handM}
        {overlaysM}
        {winnerModal}
          {coreOverlays}
      {saveMsg && <div className="save-toast" role="status">{saveMsg}</div>}
      {diceToast}
      {clashTags}
      </div>
    );
  }

  return (
    <div className="battle fit" style={bgStyle} ref={boardRef}>
      <div className="battle-main">
        {renderLeader(foe)}
        {s.mutators.includes('revealHand') ? (
          <div className="foe-hand revealed">
            {F.hand.map((h) => (
              <CardView key={h.iid} card={{ ...h.card, cost: style === 'tribute' ? h.card.cost : effectiveCost(s, h.card, foe) }} size="sm" scale={k} />
            ))}
          </div>
        ) : (
          <div className="foe-hand">{F.hand.map((h) => <span key={h.iid} className="card-back" />)}</div>
        )}
        {renderField(foe)}
        <div className="midline">
          <span>턴 {Math.ceil(s.turn / 2)} · {s.players[s.current].name} 차례</span>
          {turnSec > 0 && myTurn && <span className={left <= 15 ? 'warn' : ''}>⏱ {left}s</span>}
          {s.mutators.length > 0 && (
            <span className="mutators">
              {s.mutators.map((m) => (
                <span key={m} className="tag" title={MUTATORS[m].rule}>{MUTATORS[m].name}</span>
              ))}
            </span>
          )}
          {pendingHint && <span className="hint">{pendingHint}</span>}
          {styleButtons}
          {sel && <button onClick={() => setSel(null)}>취소</button>}
          {err && <span className="error">{err}</span>}
          {aiNotice && <span className="notice small">{aiNotice}</span>}
          {(coach || recText) && <span className="coach">💡 {recText ? <b>{recText}</b> : coach}</span>}
        </div>
        {renderField(me)}
        {renderLeader(me)}
        <HandFan className="hand" items={handItems} size="md" scale={k} onTap={clickHand} onPeek={setPeek} onDragStart={dragHandStart} onDrop={dropHand} extraTerms={ruleTerms(s.rules)} />
      </div>
      <div className="battle-side">
        <button className={`primary big end-turn ${nothingLeft || rec?.type === 'endTurn' ? 'glow' : ''}`} disabled={!myTurn || !!s.pending} onClick={() => act({ type: 'endTurn' })}>
          턴 종료
        </button>
        {allowUndo && (
          <div className="row">
            <button disabled={!canUndoAction} onClick={undoAction}>↶ 한 수 되돌리기</button>
            <button disabled={!canUndoTurn} onClick={undoTurn}>⏮ 지난 턴으로</button>
          </div>
        )}
        {ai && (
          <div className="small muted">
            상대: {ai.persona.emoji} {ai.persona.name}<br />
            {STYLE_INFO[ai.profile.style].name} · {DIFFICULTY_INFO[ai.profile.difficulty].name} · {ai.model ? `AI 모델 ${ai.model.label}` : '기본 AI'}
            {tokenLine && <><br />🔢 {tokenLine}</>}
          </div>
        )}
        {settings.debug && <DebugPanel s={s} me={me} profile={ai?.profile} setS={setS} onAiStep={(a) => act(a)} />}

        <div className="log" ref={logRef}>
          {logLines}
        </div>
        <p className="muted small side-tip">카드에 마우스를 올리면 크게 보이고, 위로 끌어 전장에 놓으면 내요. 내 유닛을 상대에게 끌어 놓으면 공격해요. 우클릭하면 상세를 열어요. 기록 줄을 누르면 그 카드를 봐요.</p>
        <div className="row">
          {!persist && <button disabled={s.winner !== null} onClick={saveNow}>💾 저장</button>}
          <button onClick={onExit} title="자동 저장돼서 나중에 이어할 수 있어요">{tut > 0 ? '나가기' : persist ? '지도로' : '나가기'}</button>
        </div>
      </div>
      {bannerEl}
      {foePlayEl}
      {atkLine && (
        <svg className="atk-drag" aria-hidden>
          <line x1={atkLine.x1} y1={atkLine.y1} x2={atkLine.x2} y2={atkLine.y2} />
          <circle cx={atkLine.x2} cy={atkLine.y2} r="14" />
        </svg>
      )}
      {peek && (
        <div className="modal-bg peek-bg" onClick={closePeek}>
          <div className="peek">
            {peekTabs}
            <CardView card={peek} size="lg" scale={k} extraTerms={ruleTerms(s.rules)} />
            <small className="muted">바깥을 누르면 닫힙니다</small>
          </div>
        </div>
      )}
      {winnerModal}
          {coreOverlays}
      {saveMsg && <div className="save-toast" role="status">{saveMsg}</div>}
      {diceToast}
      {clashTags}
    </div>
  );
}

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const f = () => setOn(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [query]);
  return on;
}

