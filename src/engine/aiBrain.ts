// 성격 있는 AI: 가능한 모든 행동을 한 수씩 둬 보고, 플레이 유형별 가중치로 판을 평가해 고릅니다.
// 난이도는 평가에 섞는 잡음과 실수 확률로 조절합니다. LLM 상대도 이 목록(legalActions)에서만 고릅니다.
import { isUnit } from './budget';
import { needsChoice } from './designer';
import {
  actor,
  applyAction,
  attackTargets,
  blockers,
  canAttack,
  canEvolve,
  canSet,
  styleOf,
  canPlay,
  canUseSkill,
  choiceTargets,
  effectiveCost,
  playableSlots,
  playTargets,
  units,
  type GameAction,
  type GameState,
  type PlayerId,
  type PlayerState,
  type Unit,
} from './game';
import { Rng } from './rng';

export type PlayStyle = 'balanced' | 'aggro' | 'control' | 'combo' | 'gambler';
export type Difficulty = 'easy' | 'normal' | 'hard';
export const PLAY_STYLES: PlayStyle[] = ['balanced', 'aggro', 'control', 'combo', 'gambler'];
export const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];

export const STYLE_INFO: Record<PlayStyle, { name: string; desc: string }> = {
  balanced: { name: '균형형', desc: '판을 고르게 보고 무난하게 둡니다.' },
  aggro: { name: '공격형', desc: '유닛 교환보다 리더 얼굴을 칩니다. 자기 체력은 덜 아낍니다.' },
  control: { name: '수비형', desc: '보드를 정리하고 체력을 지키며 길게 갑니다.' },
  combo: { name: '콤보형', desc: '같은 태그끼리 모아 동료 효과를 노리고 손패를 아낍니다.' },
  gambler: { name: '도박형', desc: '비싼 카드와 한 방을 좋아하고 가끔 엉뚱한 수를 둡니다.' },
};

export const DIFFICULTY_INFO: Record<Difficulty, { name: string; desc: string }> = {
  easy: { name: '쉬움', desc: '자주 실수하고 좋은 수를 놓칩니다.' },
  normal: { name: '보통', desc: '대체로 좋은 수를 두지만 가끔 흔들립니다.' },
  hard: { name: '어려움', desc: '매 수마다 가장 좋은 수를 고릅니다.' },
};

export interface AiProfile {
  style: PlayStyle;
  difficulty: Difficulty;
}

export const DEFAULT_PROFILE: AiProfile = { style: 'balanced', difficulty: 'normal' };

interface Weights {
  board: number;
  myHp: number;
  foeHp: number;
  hand: number;
  synergy: number;
  costLove: number;
}

const WEIGHTS: Record<PlayStyle, Weights> = {
  balanced: { board: 1, myHp: 1, foeHp: 1, hand: 1, synergy: 0.3, costLove: 0 },
  aggro: { board: 0.75, myHp: 0.5, foeHp: 2, hand: 0.6, synergy: 0.2, costLove: 0 },
  control: { board: 1.6, myHp: 1.4, foeHp: 0.7, hand: 1.2, synergy: 0.3, costLove: 0 },
  combo: { board: 1, myHp: 1, foeHp: 1, hand: 1.4, synergy: 1.5, costLove: 0 },
  gambler: { board: 1, myHp: 0.8, foeHp: 1.2, hand: 0.8, synergy: 0.3, costLove: 0.6 },
};

/** 난이도: 잡음 크기, 아무 수나 둘 확률, 좋은 수가 있는데 턴을 그냥 넘길 확률 */
const SKILL: Record<Difficulty, { noise: number; blunder: number; lazy: number }> = {
  easy: { noise: 4, blunder: 0.3, lazy: 0.15 },
  normal: { noise: 1, blunder: 0.05, lazy: 0 },
  hard: { noise: 0, blunder: 0, lazy: 0 },
};

/** 지금 둘 수 있는 행동 전부(이동 제외). 마지막은 항상 턴 종료 */
/** 아무것도 안 하는 수(턴 종료, 막기 중이면 '막지 않기') */
export const isPass = (a: GameAction) => a.type === 'endTurn' || (a.type === 'block' && !a.uid);

export function legalActions(s: GameState): GameAction[] {
  const out: GameAction[] = [];
  if (s.winner !== null) return out;
  if (s.pending) {
    // 막는 쪽: 즉시 마법, 막을 유닛, 막지 않기
    const d = s.players[actor(s)];
    const seen = new Set<string>();
    for (const hc of d.hand) {
      if (!canPlay(s, hc) || seen.has(hc.card.id)) continue;
      seen.add(hc.card.id);
      const targets = playTargets(s, hc.card);
      if (hc.card.effects.some((e) => needsChoice(e)) && !targets.length) continue;
      for (const target of targets.length ? targets : [undefined]) out.push({ type: 'play', iid: hc.iid, target });
    }
    for (const b of blockers(s)) out.push({ type: 'block', uid: b.uid });
    out.push({ type: 'block' });
    return out;
  }
  const p = s.players[s.current];
  const seen = new Set<string>();
  for (const hc of p.hand) {
    if (!canPlay(s, hc)) continue;
    // 같은 카드 두 장은 한 번만
    const sig = `${hc.card.id}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    const card = hc.card;
    const targets = playTargets(s, card);
    const tlist = targets.length ? targets : [undefined];
    if (isUnit(card.category)) {
      const slots = playableSlots(s, card);
      const rows = [slots.find((x) => x.row === 'front'), slots.find((x) => x.row === 'back')].filter((x) => !!x);
      for (const slot of rows) for (const target of tlist) out.push({ type: 'play', iid: hc.iid, slot, target });
    } else {
      if ((card.category === 'equipment' || card.effects.some((e) => needsChoice(e))) && !targets.length) continue;
      for (const target of tlist) out.push({ type: 'play', iid: hc.iid, target });
    }
  }
  for (const u of units(p)) {
    if (!canAttack(s, u)) continue;
    for (const target of attackTargets(s, u)) out.push({ type: 'attack', uid: u.uid, target });
  }
  for (const u of units(p)) if (canEvolve(s, u)) out.push({ type: 'evolve', uid: u.uid });
  // 후열에 갇힌 근접 유닛을 전열로 옮기기(후열에서는 공격하지 못하므로)
  const moveOk = styleOf(s) === 'tribute' || p.ether >= s.rules.moveCost;
  const freeFront = p.front.findIndex((x) => !x);
  if (moveOk && freeFront >= 0 && styleOf(s) !== 'land') {
    for (const u of p.back) {
      if (!u || u.attacksUsed > 0 || u.attack <= 0 || u.keywords.includes('ranged')) continue;
      out.push({ type: 'move', uid: u.uid, slot: { row: 'front', index: freeFront } });
    }
  }
  const setSeen = new Set<string>();
  for (const hc of p.hand) {
    if (!canSet(s, hc) || setSeen.has(hc.card.id)) continue;
    setSeen.add(hc.card.id);
    out.push({ type: 'set', iid: hc.iid });
  }
  if (canUseSkill(s)) {
    const sk = p.leader.skill;
    if (needsChoice(sk)) for (const target of choiceTargets(s, s.current, sk.target)) out.push({ type: 'skill', target });
    else out.push({ type: 'skill' });
  }
  out.push({ type: 'endTurn' });
  return out;
}

/** 후열 근접 유닛은 공격하지 못하므로 공격력의 가치를 깎습니다(대지 자원형은 열 구분 없음) */
const BACK_MELEE_ATTACK = 0.35;

function unitScore(u: Unit, back = false): number {
  const atk = back && !u.keywords.includes('ranged') ? u.attack * BACK_MELEE_ATTACK : u.attack;
  let v = atk * 1 + u.health * 0.8;
  const k = u.keywords;
  if (k.includes('guard')) v += 0.6;
  if (u.barrier) v += Math.min(2, u.attack * 0.5 + 0.5);
  if (k.includes('ranged')) v += 0.6;
  if (k.includes('lifesteal')) v += 0.4 * u.attack;
  if (k.includes('stealth')) v += 0.4;
  if (k.includes('growth')) v += 0.8;
  return v;
}

function hpValue(p: PlayerState): number {
  const hp = p.hp + p.armor;
  if (p.hp <= 0) return -1000;
  // 체력이 적을수록 1점의 가치가 커집니다
  return hp + (hp < 12 ? (hp - 12) * 0.6 : 0);
}

function synergy(p: PlayerState): number {
  const count = new Map<string, number>();
  for (const u of units(p)) for (const t of u.tags) count.set(t, (count.get(t) ?? 0) + 1);
  let v = 0;
  for (const n of count.values()) if (n >= 2) v += n - 1;
  return v;
}

/** me 입장에서 판의 점수 */
export function evaluate(s: GameState, me: PlayerId, w: Weights = WEIGHTS.balanced): number {
  if (s.winner === me) return 1e6;
  if (s.winner !== null && s.winner !== 'draw') return -1e6;
  const P = s.players[me];
  const F = s.players[me === 0 ? 1 : 0];
  const style = styleOf(s);
  const rows = style !== 'land';
  const side = (pl: PlayerState) => units(pl).reduce((a, u) => a + unitScore(u, rows && pl.back.includes(u)), 0);
  const board = side(P) - side(F);
  let extra = 0;
  if (style === 'land') extra += 1.6 * (P.maxEther - F.maxEther);
  if (style === 'tribute') extra += 1.4 * ((P.traps?.length ?? 0) - (F.traps?.length ?? 0));
  if (style === 'evolve') extra += 1.5 * ((P.evo ?? 0) - (F.evo ?? 0));
  return (
    w.board * board +
    w.myHp * hpValue(P) -
    w.foeHp * hpValue(F) +
    w.hand * (P.hand.length - 0.5 * F.hand.length) +
    w.synergy * (synergy(P) - synergy(F)) +
    extra
  );
}

/** 공격 선언으로 막기 선택이 생기면, 막는 쪽이 자기에게 가장 좋은 응답(막기/안 막기)을 한다고 보고 결과를 봅니다 */
function settle(next: GameState, me: PlayerId, w: Weights): GameState {
  if (!next.pending || next.pending.defender === me) return next;
  const d = next.pending.defender;
  let best: GameState | null = null;
  let bestScore = Infinity;
  for (const a of [...blockers(next).map((b) => ({ type: 'block', uid: b.uid }) as GameAction), { type: 'block' } as GameAction]) {
    try {
      const r = applyAction(next, a);
      const sc = -evaluate(r, d, WEIGHTS.balanced) + 0.001 * evaluate(r, me, w);
      if (sc < bestScore) {
        bestScore = sc;
        best = r;
      }
    } catch {
      /* 다음 */
    }
  }
  return best ?? next;
}

export interface ScoredAction {
  action: GameAction;
  score: number;
}

/** 모든 행동을 한 수씩 둬 보고 점수(턴 종료 대비 이득)를 매깁니다. 높은 순 */
export function rankActions(s: GameState, profile: AiProfile = DEFAULT_PROFILE): ScoredAction[] {
  const me = actor(s);
  const w = WEIGHTS[profile.style];
  // 기록(log)을 비운 복사본으로 시뮬레이션해 복제 비용을 줄입니다
  // 난수 상태를 섞어 둬서 AI가 앞으로 나올 주사위·무작위 결과를 미리 보지 못하게 합니다
  const lean: GameState = { ...s, log: [], rng: (s.rng ^ 0x9e3779b9) >>> 0 };
  const base = evaluate(lean, me, w);
  const out: ScoredAction[] = [];
  for (const action of legalActions(s)) {
    if (action.type === 'endTurn') {
      out.push({ action, score: 0 });
      continue;
    }
    let next: GameState;
    try {
      next = settle(applyAction(lean, action), me, w);
    } catch {
      continue;
    }
    let score = evaluate(next, me, w) - base;
    if (w.costLove && action.type === 'play') {
      const hc = s.players[me].hand.find((h) => h.iid === action.iid);
      if (hc) score += w.costLove * effectiveCost(s, hc.card);
    }
    out.push({ action, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** 성격(플레이 유형·난이도)에 따른 다음 한 수 */
export function profileNextAction(s: GameState, profile: AiProfile = DEFAULT_PROFILE): GameAction {
  const ranked = rankActions(s, profile);
  const sk = SKILL[profile.difficulty];
  const rng = new Rng((s.rng ^ Math.imul(s.seq + 1, 2654435761) ^ (s.turn << 8)) >>> 0);
  const noisy = ranked.map((r) => ({ ...r, score: r.score + (sk.noise ? (rng.next() * 2 - 1) * sk.noise : 0) })).sort((a, b) => b.score - a.score);
  const best = noisy[0];
  const pass: GameAction = s.pending ? { type: 'block' } : { type: 'endTurn' };
  if (s.pending) {
    // 막기 중에는 '막지 않기'와 비교(그 점수를 0으로 봄)
    const base = ranked.find((r) => isPass(r.action))?.score ?? 0;
    const adj = noisy.map((r) => ({ ...r, score: r.score - base })).sort((a, b) => b.score - a.score);
    return adj[0] && !isPass(adj[0].action) && adj[0].score > 0.05 ? adj[0].action : pass;
  }
  if (!best || isPass(best.action) || best.score <= 0.05) return pass;
  // 확실한 승리 수는 쉬움이어도 둡니다
  if (ranked[0].score > 1e5) return ranked[0].action;
  if (rng.next() < sk.lazy) return { type: 'endTurn' };
  if (rng.next() < sk.blunder) {
    const options = noisy.filter((r) => !isPass(r.action));
    return rng.pick(options).action;
  }
  return best.action;
}
