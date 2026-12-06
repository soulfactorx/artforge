import { describe, expect, it } from 'vitest';
import { autoComplete } from '../src/engine/deck';
import { applyAction, createGame } from '../src/engine/game';
import { legalActions } from '../src/engine/aiBrain';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../src/data/samples';
import { STANDARD_RULES } from '../src/data/presets';
import { metaOf, packSnapshot, unpackSnapshot } from '../src/store/battleSave';

describe('대전 저장', () => {
  it('그림은 한 번만 담고, 불러오면 같은 상태·같은 난수로 이어진다', () => {
    const cards = SAMPLE_CARDS.map((c, i) => (i < 30 ? { ...c, image: { thumb: `data:image/jpeg;base64,${'A'.repeat(5000)}${i}`, hash: '0123456789abcdef' } } : c));
    const la = { ...SAMPLE_LEADERS[0], image: { thumb: 'data:image/jpeg;base64,LEADER', hash: '0123456789abcdef' } };
    const lb = SAMPLE_LEADERS[3];
    const da = autoComplete([], cards, la, lb.element, STANDARD_RULES, 5);
    const db = autoComplete([], cards, lb, la.element, STANDARD_RULES, 6);
    let s = createGame(STANDARD_RULES, { name: '나', leader: la, deck: da }, { name: 'AI', leader: lb, deck: db, isAI: true }, 77);
    const history = [s];
    for (let i = 0; i < 6; i++) {
      s = applyAction(s, legalActions(s)[0]);
      history.push(s);
    }
    const packed = packSnapshot({ mode: 'ai', state: s, history, turnStarts: [history[0]], ai: null, allowUndo: true }, metaOf(s, 'ai', 't', 'x'));
    const raw = JSON.stringify(packed);
    // 상태 7개에 같은 그림이 반복되지 않음
    expect(raw.split('base64,AAAA').length - 1).toBeLessThanOrEqual(30);
    expect(raw.length).toBeLessThan(30 * 5100 + 400_000);
    const back = unpackSnapshot(JSON.parse(raw));
    expect(back.state).toEqual(s);
    expect(back.history).toHaveLength(7);
    expect(back.state.players[0].leader.image?.thumb).toBe('data:image/jpeg;base64,LEADER');
    // 같은 행동 → 같은 결과(난수 상태까지 복원)
    const a = legalActions(s).at(-1)!;
    expect(applyAction(back.state, a)).toEqual(applyAction(s, a));
  });
});
