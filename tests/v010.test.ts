import { describe, expect, it } from 'vitest';
import { autoComplete } from '../src/engine/deck';
import { createGame, type GameState } from '../src/engine/game';
import { applyDebug } from '../src/engine/debug';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../src/data/samples';
import { SAMPLE_DECKS } from '../src/data/sampleDecks';
import { BUILTIN_PRESETS, STANDARD_RULES } from '../src/data/presets';
import { PERSONAS } from '../src/ai/personas';
import { designCard } from '../src/engine/designer';
import { aggregate, dayKey, usageCsv, type UsageEntry } from '../src/store/usage';
import { buildSet, parseSet, type SetContext } from '../src/store/setPack';
import { DEFAULT_SETTINGS } from '../src/store/settings';
import { defaultFx, resolveFx } from '../src/fx/battleFx';
import type { Card, Deck } from '../src/engine/types';

function game(seed = 3): GameState {
  const la = SAMPLE_LEADERS[0];
  const lb = SAMPLE_LEADERS[3];
  const da = autoComplete([], SAMPLE_CARDS, la, lb.element, STANDARD_RULES, seed);
  const db = autoComplete([], SAMPLE_CARDS, lb, la.element, STANDARD_RULES, seed + 9);
  return createGame(STANDARD_RULES, { name: 'A', leader: la, deck: da }, { name: 'B', leader: lb, deck: db, isAI: true }, seed);
}

describe('토큰 사용량 집계', () => {
  const t0 = new Date(2026, 11, 6, 9, 30).getTime();
  const e = (ts: number, purpose: UsageEntry['purpose'], input: number, output: number, ok = true): UsageEntry => ({
    ts, purpose, modelId: 'm', modelLabel: '=HYPERLINK("x")', provider: 'openai', model: 'gpt', input, output, ms: 100, ok, unknown: false,
  });
  const list = [e(t0, 'battle', 100, 10), e(t0 + 3600e3, 'battle', 200, 20), e(t0 + 86400e3, 'card', 1000, 50, false)];
  it('일자·용도별로 합친다', () => {
    const byDay = aggregate(list, (x) => dayKey(x.ts));
    expect(byDay).toHaveLength(2);
    expect(byDay[0]).toMatchObject({ key: '2026-12-06', calls: 2, input: 300, output: 30 });
    const byPurpose = aggregate(list, (x) => x.purpose);
    expect(byPurpose.find((b) => b.key === 'card')).toMatchObject({ calls: 1, failures: 1 });
  });
  it('CSV는 수식으로 해석되지 않는다', () => {
    expect(usageCsv(list)).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

describe('디버그 명령', () => {
  it('원래 상태는 건드리지 않고 새 상태를 돌려준다', () => {
    const s = game();
    const hp = s.players[1].hp;
    const n = applyDebug(s, 0, 'hurtFoe');
    expect(s.players[1].hp).toBe(hp);
    expect(n.players[1].hp).toBeLessThan(hp);
    const d = applyDebug(s, 0, 'draw');
    expect(d.players[0].hand.length).toBe(s.players[0].hand.length + 1);
    expect(applyDebug(s, 0, 'ether').players[0].ether).toBeGreaterThanOrEqual(s.players[0].ether);
  });
});

describe('카드 이펙트 기본값', () => {
  it('카드 종류·속성으로 정하고, 카드별 설정이 이긴다', () => {
    const ch = SAMPLE_CARDS.find((c) => c.category === 'character')!;
    const be = SAMPLE_CARDS.find((c) => c.category === 'beast')!;
    const sp = SAMPLE_CARDS.find((c) => c.category === 'spell' && c.element === 'fire');
    expect(defaultFx(ch).effect).toBe('slash');
    expect(defaultFx(be).effect).toBe('claw');
    if (sp) expect(defaultFx(sp).effect).toBe('fire');
    expect(resolveFx(ch, { [ch.id]: { effect: 'quake', sound: 'boom' } })).toEqual({ effect: 'quake', sound: 'boom' });
    // 모르는 값은 무시하고 기본값
    expect(resolveFx(ch, { [ch.id]: { effect: '<img>' } }).effect).toBe('slash');
  });
});

describe('전체 세트 파일', () => {
  let n = 0;
  const mine = (): Card => {
    const c = designCard({ seed: 77, category: 'character', element: 'water', presence: 0.4, aggression: 0.5, uniqueness: 0.4, keywordHints: [], count: 1, tags: ['물'], name: '내 물개', flavor: '바다' }, {}, { id: 'card_set1' });
    c.image = { thumb: 'data:image/jpeg;base64,/9j/AAAA', hash: '0123456789abcdef' };
    c.origin = { mode: 'formula', notes: ['카메라: 비밀 폰'], aggression: 0.5, baseCost: 3, keywordCandidates: [] };
    return c;
  };
  const ctx = (over: Partial<SetContext> = {}): SetContext => ({
    cards: new Map(SAMPLE_CARDS.map((c) => [c.id, c])),
    leaders: new Map(SAMPLE_LEADERS.map((l) => [l.id, l])),
    decks: new Map(SAMPLE_DECKS.map((d) => [d.id, d])),
    presets: new Map(BUILTIN_PRESETS.map((p) => [p.id, p])),
    players: new Map(PERSONAS.map((p) => [p.id, p])),
    backgrounds: new Map(),
    builtinIds: new Set([...SAMPLE_CARDS, ...SAMPLE_LEADERS, ...SAMPLE_DECKS, ...BUILTIN_PRESETS, ...PERSONAS].map((x) => x.id)),
    newId: (p) => `${p}_n${++n}`,
    replace: false,
    ...over,
  });
  const source = () => {
    const card = mine();
    const deck: Deck = { id: 'deck_s1', name: '물개 덱', leaderId: SAMPLE_LEADERS[1].id, secondary: null, cardIds: [card.id, ...SAMPLE_CARDS.slice(0, 4).map((c) => c.id)], updatedAt: 1, presetId: 'standard' };
    return {
      cards: [card, ...SAMPLE_CARDS.slice(0, 2)],
      decks: [deck],
      presets: [{ id: 'preset_x', name: '빠른 판', description: '짧게', rules: { ...STANDARD_RULES, leaderHp: 20 } }],
      leaders: [],
      players: [{ ...PERSONAS[0], id: 'player_s1', builtin: undefined, deckId: deck.id, name: '물개 대장' }],
      cardFx: { [card.id]: { effect: 'ice', sound: 'ice' } },
      backgrounds: [{ id: 'bg_1', name: '바다', dataUrl: 'data:image/jpeg;base64,/9j/BBBB' }],
    };
  };
  it('룰 모듈·커스텀 주사위가 있는 규칙도 그대로 주고받는다', () => {
    const src = source();
    const die = { id: 'die_abc', name: '내 주사위', kind: 'custom' as const, faces: [{ value: 1, symbol: 'sword' as const }, { value: 2, symbol: 'shield' as const }] };
    const arena = BUILTIN_PRESETS.find((p) => p.id === 'boardgameNight')!.rules;
    src.presets = [{ id: 'preset_d', name: '주사위 판', description: '', rules: { ...arena, customDice: [die], modules: [...arena.modules!, { id: 'combat-dice', dice: '2d[die_abc]', read: { type: 'symbol', symbol: 'sword' }, table: [{ min: 2, max: 2, effect: { kind: 'damage', value: 2 } }] }] } }];
    const r = parseSet(JSON.stringify(buildSet(src, DEFAULT_SETTINGS, { origin: false, backgrounds: false, settings: false }, '0.17.0')), ctx());
    expect(r.presets[0].rules.modules).toEqual(src.presets[0].rules.modules);
    expect(r.presets[0].rules.customDice).toEqual([die]);
  });
  it('내보내기에는 API 키·모델·생성 근거(기본)가 없고, 가져오면 그대로 돌아온다', () => {
    const src = source();
    const pack = buildSet(src, { ...DEFAULT_SETTINGS, background: 'custom:bg_1' }, { origin: false, backgrounds: true, settings: true }, '0.10.0');
    const text = JSON.stringify(pack);
    expect(text).not.toContain('비밀 폰');
    expect(text).not.toMatch(/apiKey|models/);
    expect(pack.cards).toHaveLength(1); // 샘플 카드는 빼고 내 카드만
    const r = parseSet(text, ctx());
    expect(r.counts).toMatchObject({ cards: 1, decks: 1, presets: 1, players: 1, backgrounds: 1, cardFx: 1 });
    expect(r.decks[0].cardIds).toHaveLength(5);
    expect(r.players[0].deckId).toBe(r.decks[0].id);
    expect(r.cardFx[r.cards[0].id]).toEqual({ effect: 'ice', sound: 'ice' });
    expect(r.settings?.background).toBe('custom:bg_1');
    expect(r.presets[0].rules.leaderHp).toBe(20);
  });
  it('이미 있는 같은 데이터는 다시 넣지 않고, id만 같은 다른 데이터는 새 id로 둘 다 남긴다', () => {
    const src = source();
    const text = JSON.stringify(buildSet(src, DEFAULT_SETTINGS, { origin: true, backgrounds: true, settings: false }, '0.10.0'));
    const first = parseSet(text, ctx());
    const c2 = ctx({
      cards: new Map([...SAMPLE_CARDS, ...first.cards].map((c) => [c.id, c])),
      decks: new Map([...SAMPLE_DECKS, ...first.decks].map((d) => [d.id, d])),
      backgrounds: new Map(first.backgrounds.map((b) => [b.id, b])),
    });
    const again = parseSet(text, c2);
    expect(again.counts.cards).toBe(0);
    expect(again.counts.decks).toBe(0);
    expect(again.counts.backgrounds).toBe(0);
    expect(first.cards[0].origin?.notes[0]).toContain('비밀 폰'); // 켜고 내보낸 경우에만
    const other = { ...src.cards[0], attack: src.cards[0].attack, name: '다른 물개' };
    const c3 = ctx({ cards: new Map([...SAMPLE_CARDS, other].map((c) => [c.id, c])) });
    const r3 = parseSet(text, c3);
    expect(r3.cards[0].id).not.toBe('card_set1');
    expect(r3.decks[0].cardIds[0]).toBe(r3.cards[0].id);
    expect(Object.keys(r3.cardFx)[0]).toBe(r3.cards[0].id);
  });
  it('위험하거나 잘못된 파일은 거절한다', () => {
    const base = JSON.parse(JSON.stringify(buildSet(source(), DEFAULT_SETTINGS, { origin: false, backgrounds: true, settings: true }, '0.10.0')));
    const bad = (mut: (o: any) => void) => {
      const o = structuredClone(base);
      mut(o);
      return () => parseSet(JSON.stringify(o), ctx());
    };
    expect(() => parseSet('nope', ctx())).toThrow(/JSON/);
    expect(bad((o) => (o.format = 'artforge-player'))).toThrow(/플레이어 파일/);
    expect(bad((o) => (o.version = 99))).toThrow(/새 버전/);
    expect(bad((o) => (o.cards[0].attack = 30))).toThrow(/예산/);
    expect(bad((o) => (o.backgrounds[0].dataUrl = 'javascript:alert(1)'))).toThrow(/data URL/);
    expect(bad((o) => (o.cardFx = { card_set1: { effect: 'x' } }))).toThrow(/허용되지 않는/);
    expect(bad((o) => (o.decks[0].id = '../../x'))).toThrow(/id 형식/);
    expect(bad((o) => (o.settings.volume = 50))).toThrow(/음량/);
    // 규칙 숫자는 허용 범위로 잘라 넣음
    const clamp = parseSet(JSON.stringify({ ...base, presets: [{ ...base.presets[0], rules: { ...base.presets[0].rules, leaderHp: 9999 } }] }), ctx());
    expect(clamp.presets[0].rules.leaderHp).toBeLessThanOrEqual(100);
    // 제어 문자·양방향 문자는 지움
    const t = parseSet(JSON.stringify({ ...base, players: [{ ...base.players[0], name: 'a‮b\u0000c' }] }), ctx());
    expect(t.players[0].name).toBe('a b c');
  });
  it('전부 바꾸기 모드에서는 내 데이터 id와 충돌을 따지지 않는다', () => {
    const src = source();
    const text = JSON.stringify(buildSet(src, DEFAULT_SETTINGS, { origin: false, backgrounds: false, settings: false }, '0.10.0'));
    const other = { ...src.cards[0], name: '다른 카드' };
    const r = parseSet(text, ctx({ cards: new Map([...SAMPLE_CARDS, other].map((c) => [c.id, c])), replace: true }));
    expect(r.cards[0].id).toBe('card_set1');
    expect(r.backgrounds).toHaveLength(0);
  });
});
