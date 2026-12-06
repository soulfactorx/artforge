// 대전 설정: AI 상대의 성격·플레이 유형·난이도·두뇌(기본 AI 또는 등록한 모델)
import { DIFFICULTIES, DIFFICULTY_INFO, PLAY_STYLES, STYLE_INFO, type AiProfile, type Difficulty, type PlayStyle } from '../engine/aiBrain';
import { personaById, type Persona } from '../ai/personas';
import type { VisionModelConfig } from '../vision/providers';

export interface AiChoice {
  personaId: string; // 'random' 가능
  style: PlayStyle | 'persona' | 'random';
  difficulty: Difficulty | 'persona' | 'random';
  /** 'rule' = 기본 AI, 그 밖에는 등록한 모델 id */
  brain: string;
  /** 플레이어에게 정해진 덱이 있으면 그 덱으로 */
  useDeck: boolean;
}

export interface ResolvedAi {
  persona: Persona;
  profile: AiProfile;
  model: VisionModelConfig | null;
}

const KEY = 'artforge.aiChoice.v1';
export const DEFAULT_AI_CHOICE: AiChoice = { personaId: 'random', style: 'persona', difficulty: 'persona', brain: 'rule', useDeck: true };

export function loadAiChoice(): AiChoice {
  try {
    return { ...DEFAULT_AI_CHOICE, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULT_AI_CHOICE;
  }
}

export function saveAiChoice(c: AiChoice) {
  localStorage.setItem(KEY, JSON.stringify(c));
}

const pick = <T,>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)];

export function resolveAi(c: AiChoice, models: VisionModelConfig[], players: Persona[]): ResolvedAi {
  const persona = c.personaId === 'random' ? pick(players) : players.find((p) => p.id === c.personaId) ?? personaById(c.personaId);
  const style = c.style === 'persona' ? persona.style : c.style === 'random' ? pick(PLAY_STYLES) : c.style;
  const difficulty = c.difficulty === 'persona' ? persona.difficulty : c.difficulty === 'random' ? pick(DIFFICULTIES) : c.difficulty;
  const model = c.brain === 'rule' ? null : models.find((m) => m.id === c.brain) ?? null;
  return { persona, profile: { style, difficulty }, model };
}

export function AiOpponentSetup({
  value,
  onChange,
  models,
  players,
  deckName,
  goModels,
  goPlayers,
}: {
  value: AiChoice;
  onChange: (c: AiChoice) => void;
  models: VisionModelConfig[];
  players: Persona[];
  deckName: (id: string) => string | undefined;
  goModels: () => void;
  goPlayers: () => void;
}) {
  const set = (p: Partial<AiChoice>) => {
    const next = { ...value, ...p };
    saveAiChoice(next);
    onChange(next);
  };
  const persona = value.personaId === 'random' ? null : players.find((p) => p.id === value.personaId) ?? null;
  return (
    <div className="box ai-setup">
      <div className="row">
        <b>상대 플레이어</b>
        <button className="link" onClick={goPlayers}>플레이어 만들기·가져오기</button>
      </div>
      <div className="persona-grid">
        <button className={value.personaId === 'random' ? 'on' : ''} onClick={() => set({ personaId: 'random' })}>
          <span className="persona-emoji">🎲</span>
          <span>랜덤</span>
          <small>매판 다른 상대</small>
        </button>
        {players.map((p) => (
          <button key={p.id} className={value.personaId === p.id ? 'on' : ''} onClick={() => set({ personaId: p.id })} title={p.tone}>
            <span className="persona-emoji">{p.emoji}</span>
            <span>{p.name}</span>
            <small>{STYLE_INFO[p.style].name} · {DIFFICULTY_INFO[p.difficulty].name}</small>
          </button>
        ))}
      </div>
      {persona && (
        <p className="muted small">
          {persona.lines.greet[0] ? `“${persona.lines.greet[0]}” · ` : ''}
          {persona.tone}
        </p>
      )}
      <label className="check">
        <input type="checkbox" checked={value.useDeck} onChange={(e) => set({ useDeck: e.target.checked })} />
        플레이어의 덱 사용{' '}
        <small>
          {persona
            ? persona.deckId
              ? `(${deckName(persona.deckId) ?? '찾을 수 없는 덱'})`
              : '(정해진 덱이 없어 아래에서 고른 덱을 씁니다)'
            : '(랜덤이면 뽑힌 플레이어의 덱)'}
        </small>
      </label>
      <div className="row">
        <label>
          플레이 유형
          <select value={value.style} onChange={(e) => set({ style: e.target.value as AiChoice['style'] })}>
            <option value="persona">성격에 맞게</option>
            <option value="random">랜덤</option>
            {PLAY_STYLES.map((s) => (
              <option key={s} value={s}>{STYLE_INFO[s].name}</option>
            ))}
          </select>
        </label>
        <label>
          난이도
          <select value={value.difficulty} onChange={(e) => set({ difficulty: e.target.value as AiChoice['difficulty'] })}>
            <option value="persona">성격에 맞게</option>
            <option value="random">랜덤</option>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>{DIFFICULTY_INFO[d].name}</option>
            ))}
          </select>
        </label>
        <label>
          두뇌
          <select value={models.some((m) => m.id === value.brain) ? value.brain : 'rule'} onChange={(e) => set({ brain: e.target.value })}>
            <option value="rule">기본 AI (무료·바로)</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>AI 모델: {m.label}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted small">
        {value.style !== 'persona' && value.style !== 'random' ? `${STYLE_INFO[value.style].name}: ${STYLE_INFO[value.style].desc} ` : ''}
        {value.difficulty !== 'persona' && value.difficulty !== 'random' ? `${DIFFICULTY_INFO[value.difficulty].name}: ${DIFFICULTY_INFO[value.difficulty].desc}` : ''}
      </p>
      {value.brain !== 'rule' && models.some((m) => m.id === value.brain) ? (
        <p className="notice small">
          등록한 모델이 매 수마다 판을 보고 직접 고르고 대사를 합니다. 한 수에 몇 초씩 걸리고 API 사용료가 듭니다(한 판에 보통 수십 번 호출). 응답이 늦거나 이상하면 그 수는 기본 AI가 대신 둡니다.
        </p>
      ) : (
        models.length === 0 && (
          <p className="muted small">
            AI 모델을 상대로 쓰려면 <button className="link" onClick={goModels}>AI 모델 등록</button>을 먼저 해 주세요. 기본 AI도 성격·유형·난이도대로 둡니다.
          </p>
        )
      )}
    </div>
  );
}
