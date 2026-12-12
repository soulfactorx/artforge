import { BUILTIN_PRESETS } from '../data/presets';
import { autoAce } from '../engine/deck';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../data/samples';
import { SAMPLE_DECKS } from '../data/sampleDecks';
import type { Card, Deck, LeaderDef, RulePreset } from '../engine/types';
import type { AppState } from '../store/store';
import { getSettings } from '../store/settings';
import { CORE_SAMPLE_CARDS, STARTER_DECKS } from '../data/coreSamples';
import { CORE_PRESET_ID } from '../data/presets';

/** 실험실(확장 기능)을 켰는지 */
export const labOn = () => getSettings().lab;

/** 지금 쓰는 공식 샘플 카드(기본: 설계 2.0 샘플 60장, 실험실: 예전 샘플도) */
export function sampleCards(): Card[] {
  return labOn() ? [...CORE_SAMPLE_CARDS, ...SAMPLE_CARDS] : CORE_SAMPLE_CARDS;
}

/** 스타터 덱(+실험실이면 예전 샘플 덱) */
export function sampleDecks(): (Deck & { description: string; presetId?: string })[] {
  return labOn() ? [...STARTER_DECKS, ...SAMPLE_DECKS] : STARTER_DECKS;
}
import { PERSONAS, type Persona } from '../ai/personas';

export function allCards(app: AppState): Card[] {
  return [...app.cards, ...sampleCards()];
}

/** id로 찾기: 예전 샘플도 항상 포함(예전 덱이 깨지지 않도록) */
export function cardMap(app: AppState): Map<string, Card> {
  return new Map([...app.cards, ...CORE_SAMPLE_CARDS, ...SAMPLE_CARDS].map((c) => [c.id, c]));
}

export function allLeaders(app: AppState): LeaderDef[] {
  return [...SAMPLE_LEADERS, ...app.leaders];
}

/** 규칙 프리셋: 기본은 '아트포지 기본' 하나, 실험실이면 전부 */
export function allPresets(app: AppState): RulePreset[] {
  if (!labOn()) return BUILTIN_PRESETS.filter((p) => p.id === CORE_PRESET_ID);
  return [...BUILTIN_PRESETS, ...app.presets];
}

/** 내 덱 + 스타터·샘플 덱 */
export function allDecks(app: AppState): Deck[] {
  return [...app.decks, ...sampleDecks()];
}

/** 기본 플레이어(프리셋) + 내 플레이어 */
export function allPlayers(app: AppState): Persona[] {
  return [...PERSONAS, ...app.players];
}

/** 코어 규칙: 덱의 에이스 카드가 리더의 얼굴(사진·이모지)과 이름이 됩니다. 능력은 따로 없습니다 */
export function aceCard(cards: Card[], aceId: string | undefined): Card | undefined {
  const id = aceId && cards.some((c) => c.id === aceId) ? aceId : autoAce(cards);
  return id ? cards.find((c) => c.id === id) : undefined;
}
export function aceLeader(leader: LeaderDef, ace: Card | undefined, deckName?: string): LeaderDef {
  if (!ace) return deckName ? { ...leader, name: `${deckName} 덱` } : leader;
  return { ...leader, name: deckName ? `${ace.name} · ${deckName} 덱` : ace.name, emoji: ace.emoji ?? leader.emoji, image: ace.image ?? undefined, element: ace.element };
}

/** 덱 목록에 쓰는 리더 얼굴: 코어 덱은 에이스, 아니면 리더 */
export function deckFace(app: AppState, d: Deck): { emoji?: string; thumb?: string; title: string } {
  const leader = allLeaders(app).find((l) => l.id === d.leaderId);
  if (d.presetId === CORE_PRESET_ID) {
    const cm = cardMap(app);
    const cards = d.cardIds.map((id) => cm.get(id)).filter((c): c is Card => !!c);
    const ace = aceCard(cards, d.aceId);
    if (ace) return { emoji: ace.emoji, thumb: ace.image?.thumb, title: `에이스 ${ace.name}` };
  }
  return { emoji: leader?.emoji, thumb: leader?.image?.thumb, title: leader?.name ?? '' };
}
