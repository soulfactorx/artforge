import { describe, expect, it } from 'vitest';
import { buildPack, parsePack, validateCard, type ImportContext } from '../src/ai/playerPack';
import { PERSONAS, type Persona } from '../src/ai/personas';
import { designCard } from '../src/engine/designer';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../src/data/samples';
import { BUILTIN_PRESETS } from '../src/data/presets';
import type { Card, Deck } from '../src/engine/types';

let n = 0;
const ctx = (cards: Card[] = []): ImportContext => ({
  cards: new Map([...SAMPLE_CARDS, ...cards].map((c) => [c.id, c])),
  leaders: new Map(SAMPLE_LEADERS.map((l) => [l.id, l])),
  presetIds: new Set(BUILTIN_PRESETS.map((p) => p.id)),
  newId: (p) => `${p}_t${++n}`,
});

const myCard = (): Card => {
  const c = designCard({ seed: 4242, category: 'beast', element: 'fire', presence: 0.3, aggression: 0.6, uniqueness: 0.5, keywordHints: [], count: 1, tags: ['불'], name: '내 불꽃 여우', flavor: '사진' }, {}, { id: 'card_mine1' });
  c.image = { thumb: 'data:image/jpeg;base64,/9j/AAAA', hash: '0123456789abcdef' };
  c.origin = { mode: 'formula', notes: ['카메라: 비밀 폰, 촬영 2024-01-01'], aggression: 0.6, baseCost: 3, keywordCandidates: [] };
  return c;
};

describe('플레이어 파일', () => {
  it('내보내고 다른 기기에서 가져오면 플레이어·덱·카드가 그대로 온다(생성 근거는 빠짐)', () => {
    const card = myCard();
    const deck: Deck = { id: 'deck_1', name: '여우 덱', leaderId: SAMPLE_LEADERS[0].id, secondary: null, cardIds: [card.id, card.id, ...SAMPLE_CARDS.slice(0, 5).map((c) => c.id)], updatedAt: 0, presetId: 'standard' };
    const player: Persona = { ...PERSONAS[0], id: 'player_x', builtin: undefined, deckId: deck.id, name: '여우 대장' };
    const pack = buildPack(player, deck, new Map([...SAMPLE_CARDS, card].map((c) => [c.id, c])), new Map(SAMPLE_LEADERS.map((l) => [l.id, l])));
    expect(pack.cards).toHaveLength(1);
    expect(JSON.stringify(pack)).not.toContain('비밀 폰');
    const r = parsePack(JSON.stringify(pack), ctx());
    expect(r.player.name).toBe('여우 대장');
    expect(r.cards).toHaveLength(1);
    expect(r.cards[0].image?.thumb).toBe(card.image!.thumb);
    expect(r.deck!.cardIds).toHaveLength(7);
    expect(r.player.deckId).toBe(r.deck!.id);
    // 같은 카드가 이미 있으면 새로 만들지 않고, id만 같은 다른 카드면 새 id
    const again = parsePack(JSON.stringify(pack), ctx([card]));
    expect(again.cards).toHaveLength(0);
    const other = { ...card, name: '다른 카드' };
    const clash = parsePack(JSON.stringify(pack), ctx([other]));
    expect(clash.cards[0].id).not.toBe(card.id);
    expect(clash.deck!.cardIds).toContain(clash.cards[0].id);
  });

  it('예산 공식을 어긴 카드, 이상한 값, 다른 형식 파일은 거절한다', () => {
    const card = myCard();
    expect(() => validateCard({ ...card, attack: 30 }, 0)).toThrow(/예산|한도/);
    expect(() => validateCard({ ...card, category: 'dragon' }, 0)).toThrow(/카테고리/);
    expect(() => validateCard({ ...card, effects: [{ trigger: 'play', condition: { type: 'none' }, action: 'nuke', target: 'none', amount: 1 }] }, 0)).toThrow(/행동/);
    expect(() => validateCard({ ...card, image: { thumb: 'javascript:alert(1)', hash: 'x' } }, 0)).toThrow(/그림/);
    expect(() => validateCard({ ...card, id: '../../x' }, 0)).toThrow(/id/);
    expect(() => parsePack('{"format":"something"}', ctx())).toThrow(/플레이어 파일이 아닙니다/);
    expect(() => parsePack('not json', ctx())).toThrow(/JSON/);
  });

  it('대사와 이름은 글자로만 정리된다(제어 문자 제거, 길이 제한)', () => {
    const pack = buildPack({ ...PERSONAS[1], id: 'p' }, null, new Map(), new Map());
    (pack.player as { name: string }).name = '<img src=x onerror=alert(1)>\u0000‮이름이아주아주아주아주아주아주긴플레이어';
    pack.player.lines.greet = ['안녕\u0007하세요', 'x'.repeat(500)];
    const r = parsePack(JSON.stringify(pack), ctx());
    expect([...r.player.name].length).toBeLessThanOrEqual(20);
    expect(r.player.name).not.toMatch(/[\u0000-\u001f‮]/);
    expect(r.player.lines.greet[0]).toBe('안녕 하세요');
    expect([...r.player.lines.greet[1]].length).toBe(60);
    expect(r.deck).toBeNull();
  });
});
