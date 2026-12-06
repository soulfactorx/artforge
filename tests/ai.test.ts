import { afterEach, describe, expect, it, vi } from 'vitest';
import { aiPlayTurn } from '../src/engine/ai';
import { DIFFICULTIES, legalActions, PLAY_STYLES, rankActions, type AiProfile } from '../src/engine/aiBrain';
import { autoComplete } from '../src/engine/deck';
import { applyAction, createGame, type GameState } from '../src/engine/game';
import { STANDARD_RULES } from '../src/data/presets';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../src/data/samples';
import { buildPrompt, candidates, llmNextAction, parseMove } from '../src/ai/llmOpponent';
import { PERSONAS } from '../src/ai/personas';
import type { VisionModelConfig } from '../src/vision/providers';

function newGame(seed: number): GameState {
  const la = SAMPLE_LEADERS[seed % 6];
  const lb = SAMPLE_LEADERS[(seed + 3) % 6];
  const da = autoComplete([], SAMPLE_CARDS, la, lb.element, STANDARD_RULES, seed);
  const db = autoComplete([], SAMPLE_CARDS, lb, la.element, STANDARD_RULES, seed + 50);
  return createGame(STANDARD_RULES, { name: 'A', leader: la, deck: da, isAI: true }, { name: 'B', leader: lb, deck: db, isAI: true }, seed);
}

function play(a: AiProfile, b: AiProfile, seed: number) {
  let s = newGame(seed);
  for (let t = 0; t < 200 && s.winner === null; t++) s = aiPlayTurn(s, 60, s.current === 0 ? a : b);
  return s.winner;
}

describe('성격 AI', () => {
  it('모든 플레이 유형·난이도가 게임을 끝까지 둔다', () => {
    for (const style of PLAY_STYLES)
      for (const difficulty of DIFFICULTIES) {
        expect(play({ style, difficulty }, { style: 'balanced', difficulty: 'normal' }, style.length * 7 + difficulty.length)).not.toBeNull();
      }
  }, 120_000);

  it('어려움이 쉬움을 더 많이 이긴다', () => {
    let hardWins = 0;
    const N = 30;
    for (let g = 0; g < N; g++) {
      // 선후공을 번갈아
      const hardFirst = g % 2 === 0;
      const hard: AiProfile = { style: 'balanced', difficulty: 'hard' };
      const easy: AiProfile = { style: 'balanced', difficulty: 'easy' };
      const w = hardFirst ? play(hard, easy, g + 1) : play(easy, hard, g + 1);
      if ((hardFirst && w === 0) || (!hardFirst && w === 1)) hardWins++;
    }
    console.log(`어려움 vs 쉬움: ${hardWins}/${N}`);
    expect(hardWins).toBeGreaterThan(N * 0.6);
  }, 120_000);

  it('가능한 행동 목록은 모두 엔진에서 합법이다', () => {
    let s = newGame(3);
    for (let i = 0; i < 40 && s.winner === null; i++) {
      for (const a of legalActions(s)) expect(() => applyAction(s, a)).not.toThrow();
      s = aiPlayTurn(s);
    }
  });
});

describe('AI 모델 상대', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('프롬프트에 성격·상황·번호 목록이 들어가고, 응답 번호를 검증한다', () => {
    const s = newGame(5);
    const opts = candidates(s, { style: 'aggro', difficulty: 'hard' });
    const { system, user } = buildPrompt(s, PERSONAS[0], { style: 'aggro', difficulty: 'hard' }, opts);
    expect(system).toContain(PERSONAS[0].name);
    expect(system).toContain('공격형');
    expect(user).toContain('지금 가능한 행동');
    expect(user).toContain(`${opts.length - 1}. 턴 종료`);
    expect(parseMove('```json\n{"choice": 0, "line": "가자!"}\n```', opts.length)).toEqual({ choice: 0, line: '가자!' });
    expect(() => parseMove('{"choice": 99, "line": ""}', opts.length)).toThrow();
    expect(() => parseMove('몰라요', opts.length)).toThrow();
  });

  it('OpenAI 호환 모델 응답(가짜 서버)으로 고른 행동을 돌려준다', async () => {
    const s = newGame(7);
    const calls: unknown[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"choice": 0, "line": "받아라!"}' } }] }), { status: 200 });
    });
    const cfg: VisionModelConfig = { id: 'm', label: '테스트', provider: 'openai', baseUrl: 'http://fake.local/v1', model: 'fake', apiKey: 'k', jsonMode: true };
    const r = await llmNextAction(cfg, s, PERSONAS[1], { style: 'control', difficulty: 'normal' });
    expect(calls).toHaveLength(1);
    expect(r.line).toBe('받아라!');
    expect(r.action).toEqual(candidates(s, { style: 'control', difficulty: 'normal' })[0].action);
    expect(() => applyAction(s, r.action)).not.toThrow();
  });
});

describe('되돌리기', () => {
  it('스냅샷으로 돌아가 같은 행동을 하면 드로우·무작위 결과가 똑같다', () => {
    let s = newGame(11);
    for (let i = 0; i < 6; i++) s = aiPlayTurn(s);
    const snap = s;
    const actions = [];
    let a = s;
    while (a.current === snap.current && a.winner === null && actions.length < 20) {
      const act = rankActions(a)[0].action;
      actions.push(act);
      a = applyAction(a, act);
    }
    let b = snap;
    for (const act of actions) b = applyAction(b, act);
    expect({ ...b, log: [] }).toEqual({ ...a, log: [] });
    expect(snap.players[0].hand.length).toBe(snap.players[0].hand.length);
  });
});
