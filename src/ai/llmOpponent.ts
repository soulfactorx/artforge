// 등록한 AI 모델이 직접 두는 상대. 매 수마다 판 상황과 "지금 가능한 행동 목록"을 보내고 번호 하나와 대사 한 줄을 받습니다.
// 모델은 목록 밖의 행동을 할 수 없고(엔진이 검증), 응답이 늦거나 이상하면 부르는 쪽이 기본 AI로 대신 둡니다.
import { isPass, rankActions, STYLE_INFO, DIFFICULTY_INFO, type AiProfile } from '../engine/aiBrain';
import { isUnit } from '../engine/budget';
import { cardEffectLines, CATEGORY_LABEL, KEYWORD_LABEL } from '../engine/labels';
import { actor, effectiveCost, findUnit, styleOf, units, type GameAction, type GameState, type PlayerId, type TargetRef, type Unit } from '../engine/game';
import type { Card } from '../engine/types';
import { chatJson, type VisionModelConfig } from '../vision/providers';
import type { Persona } from './personas';

export const MOVE_SCHEMA = {
  type: 'object',
  properties: {
    choice: { type: 'integer', description: '고른 행동 번호' },
    line: { type: 'string', description: '이 수를 두며 하는 한마디(40자 이내, 생략하려면 빈 문자열)' },
  },
  required: ['choice', 'line'],
  additionalProperties: false,
} as const;

const MAX_OPTIONS = 12;

function kw(list: string[]) {
  return list.length ? ` [${list.join(', ')}]` : '';
}

function cardBrief(c: Card, cost: number): string {
  const stats = isUnit(c.category) ? ` ${c.attack}/${c.health}` : c.category === 'equipment' ? ` +${c.attack}/+${c.health}` : '';
  const fx = cardEffectLines(c.effects, c.category === 'spell').join(' / ');
  return `${c.name}(${cost}코스트 ${CATEGORY_LABEL[c.category]}${stats}${kw(c.keywords.map((k) => KEYWORD_LABEL[k]))}${fx ? ` · ${fx}` : ''})`;
}

function unitBrief(u: Unit): string {
  return `${u.card.name} ${u.attack}/${u.health}${kw(u.keywords.map((k) => KEYWORD_LABEL[k]))}${u.barrier ? ' 방벽' : ''}`;
}

function targetName(s: GameState, t: TargetRef | undefined, me: PlayerId): string {
  if (!t) return '';
  if (t.kind === 'leader') return t.player === me ? '내 리더' : '상대 리더';
  const f = findUnit(s, t.uid);
  if (!f) return '?';
  return `${f.player.id === me ? '내' : '상대'} ${unitBrief(f.unit)}`;
}

export function describeAction(s: GameState, a: GameAction): string {
  const me = actor(s);
  const p = s.players[me];
  switch (a.type) {
    case 'play': {
      const hc = p.hand.find((h) => h.iid === a.iid);
      if (!hc) return '?';
      const where = a.slot ? ` → ${a.slot.row === 'front' ? '전열' : '후열'}` : '';
      const tgt = a.target ? ` (대상: ${targetName(s, a.target, me)})` : '';
      return `카드 내기: ${cardBrief(hc.card, effectiveCost(s, hc.card))}${where}${tgt}`;
    }
    case 'attack': {
      const f = findUnit(s, a.uid);
      return `공격: ${f ? unitBrief(f.unit) : '?'} → ${targetName(s, a.target, me)}`;
    }
    case 'skill':
      return `리더 스킬 ${p.leader.skillName}${a.target ? ` (대상: ${targetName(s, a.target, me)})` : ''}`;
    case 'move': {
      const f = findUnit(s, a.uid);
      return `이동: ${f ? unitBrief(f.unit) : '?'} → ${a.slot.row === 'front' ? '전열' : '후열'} (이번 턴에는 공격 못 함)`;
    }
    case 'evolve': {
      const f = findUnit(s, a.uid);
      return `진화(+2/+2): ${f ? unitBrief(f.unit) : '?'}`;
    }
    case 'set': {
      const hc = p.hand.find((h) => h.iid === a.iid);
      return `함정으로 덮어 두기: ${hc ? hc.card.name : '?'} (상대가 공격하면 발동)`;
    }
    case 'block': {
      if (!a.uid) return '막지 않기(리더가 맞음)';
      const f = findUnit(s, a.uid);
      return `막기: ${f ? unitBrief(f.unit) : '?'}`;
    }
    case 'endTurn':
      return '턴 종료';
  }
}

export function describeState(s: GameState): string {
  const me = actor(s);
  const P = s.players[me];
  const F = s.players[me === 0 ? 1 : 0];
  const row = (pl: typeof P, r: 'front' | 'back') => pl[r].map((u) => (u ? unitBrief(u) : '빈칸')).join(' | ');
  return [
    `턴 ${Math.ceil(s.turn / 2)}.`,
    `나(${P.leader.name}): 체력 ${P.hp}${P.armor ? ` 방어도 ${P.armor}` : ''}, 에테르 ${P.ether}/${P.maxEther}, 덱 ${P.deck.length}장`,
    `  내 전열: ${row(P, 'front')}`,
    `  내 후열: ${row(P, 'back')}`,
    `  내 손패: ${P.hand.map((h) => cardBrief(h.card, effectiveCost(s, h.card))).join('; ') || '없음'}`,
    `상대(${F.leader.name}): 체력 ${F.hp}${F.armor ? ` 방어도 ${F.armor}` : ''}, 손패 ${F.hand.length}장, 덱 ${F.deck.length}장`,
    `  상대 전열: ${row(F, 'front')}`,
    `  상대 후열: ${row(F, 'back')}`,
    `내 유닛 수 ${units(P).length}, 상대 유닛 수 ${units(F).length}.`,
    styleOf(s) === 'evolve' ? `내 진화 포인트 ${P.evo ?? 0}, 상대 ${F.evo ?? 0}.` : '',
    styleOf(s) === 'tribute' ? `내가 덮어 둔 함정 ${P.traps?.length ?? 0}장, 상대 함정 ${F.traps?.length ?? 0}장(공격하면 발동할 수 있음).` : '',
    styleOf(s) === 'land' ? `내 대지 ${P.lands ?? 0}장, 상대 대지 ${F.lands ?? 0}장.${s.pending ? ' 지금은 상대의 공격을 막을지 고르는 중이다.' : ''}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

const RULES_BRIEF =
  '아트포지 규칙: 상대 리더 체력을 0으로 만들면 승리. 상대 전열에 유닛이 있으면 근접 공격은 후열·리더를 못 친다(위장한 유닛은 전열을 막지 않는다). 후열의 근접 유닛은 공격하지 못하니 공격할 유닛은 전열에 낸다. 원거리는 반격을 받지 않는다. 수호가 있으면 그 유닛부터 공격해야 한다. 공격하면 서로 공격력만큼 피해를 주고받는다. 장비는 캐릭터에게만 장착한다.';

const STYLE_BRIEF: Record<string, string> = {
  growth: '대전 방식: 마나 성장형. 매 턴 에테르가 1씩 늘어난다.',
  evolve: '대전 방식: 진화형. 정해진 턴부터 진화 포인트로 한 턴에 한 번 유닛을 +2/+2 진화시킬 수 있고, 막 나온 유닛도 진화하면 유닛을 공격할 수 있다.',
  tribute: '대전 방식: 제물 소환형. 에테르가 없고 유닛 일반 소환은 한 턴에 한 번. 코스트 5~6은 내 유닛 1개, 7 이상은 2개를 제물로 바친다. 마법은 덮어 두면 상대가 공격할 때 함정으로 발동한다. 수치는 화면에서 500배로 보인다.',
  land: '대지 자원형. 대지 카드를 한 턴에 한 장 놓아 최대 에테르를 늘린다. 공격은 리더만 노리고 막는 쪽이 자기 유닛으로 막을지 정한다. 마법은 상대 공격 중에도 쓸 수 있다.',
};

export function buildPrompt(s: GameState, persona: Persona, profile: AiProfile, options: { action: GameAction; score: number }[]) {
  const showHints = profile.difficulty !== 'easy';
  const system = [
    `너는 카드 게임 "아트포지"의 AI 대전 상대 "${persona.name}"이다.`,
    `말투: ${persona.tone}`,
    `플레이 유형: ${STYLE_INFO[profile.style].name}(${STYLE_INFO[profile.style].desc})`,
    `난이도: ${DIFFICULTY_INFO[profile.difficulty].name}. ${
      profile.difficulty === 'easy' ? '초보처럼 가볍게 두고 가끔 아쉬운 수를 둬도 된다.' : profile.difficulty === 'hard' ? '이기기 위해 가장 좋은 수를 신중히 고른다.' : '대체로 좋은 수를 두되 성격대로 둔다.'
    }`,
    RULES_BRIEF,
    STYLE_BRIEF[styleOf(s)],
    '반드시 주어진 목록의 번호 중 하나만 고른다. line에는 성격에 맞는 짧은 한마디(40자 이내, 한국어)를 쓰고, 매번 말할 필요는 없다(빈 문자열 가능).',
    showHints ? '목록의 "엔진 평가"는 기본 엔진이 계산한 이득 추정치다. 참고만 하고 성격과 유형에 맞게 판단한다.' : '',
  ]
    .filter(Boolean)
    .join('\n');
  const list = options
    .map((o, i) => `${i}. ${describeAction(s, o.action)}${showHints && o.action.type !== 'endTurn' ? ` (엔진 평가 ${o.score >= 0 ? '+' : ''}${o.score.toFixed(1)})` : ''}`)
    .join('\n');
  const user = `${describeState(s)}\n\n지금 가능한 행동:\n${list}\n\nJSON으로 {"choice": 번호, "line": "한마디"}만 답해.`;
  return { system, user };
}

export function parseMove(text: string, n: number): { choice: number; line: string } {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('JSON이 없는 응답');
  const obj = JSON.parse(m[0]) as { choice?: unknown; line?: unknown };
  const choice = typeof obj.choice === 'number' ? Math.round(obj.choice) : Number.parseInt(String(obj.choice), 10);
  if (!Number.isInteger(choice) || choice < 0 || choice >= n) throw new Error(`목록에 없는 번호: ${String(obj.choice)}`);
  const line = typeof obj.line === 'string' ? obj.line.trim().slice(0, 60) : '';
  return { choice, line };
}

/** 후보를 추려(엔진 상위 12개 + 턴 종료) 모델에게 묻습니다 */
export function candidates(s: GameState, profile: AiProfile) {
  const ranked = rankActions(s, profile);
  const end = ranked.find((r) => isPass(r.action))!;
  const top = ranked.filter((r) => !isPass(r.action)).slice(0, MAX_OPTIONS);
  return [...top, end];
}

export async function llmNextAction(
  cfg: VisionModelConfig,
  s: GameState,
  persona: Persona,
  profile: AiProfile,
  signal?: AbortSignal,
): Promise<{ action: GameAction; line: string }> {
  const options = candidates(s, profile);
  if (options.length === 1) return { action: options[0].action, line: '' };
  const { system, user } = buildPrompt(s, persona, profile, options);
  const text = await chatJson(cfg, { system, user, schema: MOVE_SCHEMA as unknown as Record<string, unknown>, maxTokens: 2000 }, signal);
  const { choice, line } = parseMove(text, options.length);
  return { action: options[choice].action, line };
}
